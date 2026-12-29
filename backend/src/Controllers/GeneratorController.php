<?php
declare(strict_types=1);

namespace App\Controllers;

use App\Core\{Database, HttpException, Request, Response, Validator};
use App\Services\{GeneratorFilters, XlsxWriter};

/** Customer generator register: equipment details, filter list (part numbers, equivalents, quantities), capacities, service dates. */
final class GeneratorController
{
    public const STATUSES = 'Active,Standby,Under Repair,Decommissioned';

    private const RULES = [
        'site_id'                      => 'required|int',
        'customer_id'                  => 'int',
        'generator_name'               => 'required|string|max:120',
        'brand'                        => 'string|max:80',
        'model'                        => 'string|max:80',
        'kva_rating'                   => 'num',
        'serial_number'                => 'string|max:80',
        'engine_model'                 => 'string|max:80',
        'year_of_manufacture'          => 'int',
        'oil_capacity_litres'          => 'num',
        'coolant_capacity_litres'      => 'num',
        'fuel_tank_capacity_litres'    => 'num',
        'battery_spec'                 => 'string|max:60',
        'site_location'                => 'string|max:150',
        'installation_date'            => 'date|dateonly',
        'running_hours'                => 'int',
        'last_service_date'            => 'date|dateonly',
        'next_service_date'            => 'date|dateonly',
        'warranty_expiry'              => 'date|dateonly',
        'status'                       => 'in:' . self::STATUSES,
        'notes'                        => 'string',
    ];

    private const SELECT = "SELECT g.*, c.customer_name, c.company_name, c.phone_number, c.location AS customer_location,
               s.site_name, s.town AS site_town, s.address AS site_address, s.contact_person AS site_contact, s.contact_phone AS site_phone,
               (SELECT COUNT(*) FROM job_cards j WHERE j.generator_id = g.generator_id) AS job_card_count,
               CASE WHEN g.next_service_date IS NOT NULL AND g.next_service_date < CURDATE() AND g.status <> 'Decommissioned' THEN 1 ELSE 0 END AS service_overdue,
               CASE WHEN g.next_service_date BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL 30 DAY) AND g.status <> 'Decommissioned' THEN 1 ELSE 0 END AS service_due_soon
          FROM customer_generators g
          JOIN customers c ON c.customer_id = g.customer_id
          LEFT JOIN customer_sites s ON s.site_id = g.site_id";

    private function filters(Request $req): array
    {
        $w = [];
        $p = [];
        if ($s = $req->query('search')) {
            // Name, serial, brand/model, customer, or any filter part number
            $w[] = '(g.generator_name LIKE :s1 OR g.serial_number LIKE :s2 OR g.brand LIKE :s3 OR g.model LIKE :s4
                     OR c.customer_name LIKE :s5 OR c.company_name LIKE :s6 OR s.site_name LIKE :s7
                     OR EXISTS (SELECT 1 FROM generator_filters f WHERE f.generator_id = g.generator_id AND (f.part_no LIKE :s8 OR f.equivalents LIKE :s9)))';
            for ($i = 1; $i <= 9; $i++) {
                $p["s$i"] = "%$s%";
            }
        }
        if ($v = $req->query('site_id')) {
            $w[] = 'g.site_id = :site';
            $p['site'] = (int) $v;
        }
        if ($v = $req->query('customer_id')) {
            $w[] = 'g.customer_id = :cust';
            $p['cust'] = (int) $v;
        }
        if ($v = $req->query('status')) {
            $w[] = 'g.status = :st';
            $p['st'] = $v;
        }
        if ($v = $req->query('brand')) {
            $w[] = 'g.brand = :brand';
            $p['brand'] = $v;
        }
        match ($req->query('service')) {
            'overdue' => $w[] = "g.next_service_date < CURDATE() AND g.status <> 'Decommissioned'",
            'due30'   => $w[] = "g.next_service_date BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL 30 DAY) AND g.status <> 'Decommissioned'",
            default   => null,
        };
        return [$w ? 'WHERE ' . implode(' AND ', $w) : '', $p];
    }

    /** GET /api/generators?search=&customer_id=&status=&brand=&service=overdue|due30&page=&page_size= */
    public function index(Request $req): void
    {
        [$where, $p] = $this->filters($req);
        $page = max(1, (int) $req->query('page', 1));
        $size = min(200, max(5, (int) $req->query('page_size', 20)));
        $total = (int) Database::scalar("SELECT COUNT(*) FROM customer_generators g JOIN customers c ON c.customer_id = g.customer_id LEFT JOIN customer_sites s ON s.site_id = g.site_id $where", $p);
        $rows = Database::all(self::SELECT . " $where ORDER BY c.customer_name, g.generator_name LIMIT $size OFFSET " . (($page - 1) * $size), $p);
        GeneratorFilters::attach($rows);
        $stats = Database::one(
            "SELECT COUNT(*) AS total, SUM(status = 'Active') AS active, SUM(status = 'Under Repair') AS under_repair,
                    SUM(next_service_date < CURDATE() AND status <> 'Decommissioned') AS service_overdue,
                    SUM(next_service_date BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL 30 DAY) AND status <> 'Decommissioned') AS service_due_30
               FROM customer_generators"
        );
        Response::json([
            'data' => $rows, 'total' => $total, 'page' => $page, 'page_size' => $size,
            'stats' => array_map('intval', $stats ?? []),
            'brands' => array_column(Database::all("SELECT DISTINCT brand FROM customer_generators WHERE brand IS NOT NULL AND brand <> '' ORDER BY brand"), 'brand'),
        ]);
    }

    /** GET /api/generators/{id} */
    public function show(Request $req): void
    {
        Response::json($this->find($req->param('id')));
    }

    /** POST /api/generators */
    public function store(Request $req): void
    {
        $data = $this->validated($req->all());
        $filters = GeneratorFilters::validate($req->input('filters'));
        $data['created_by'] = $req->userId();
        $data['status'] ??= 'Active';
        $id = Database::transaction(function () use ($data, $filters) {
            $id = Database::insert('customer_generators', $data);
            GeneratorFilters::save($id, $filters);
            return $id;
        });
        Response::created($this->find($id));
    }

    /** PUT /api/generators/{id} */
    public function update(Request $req): void
    {
        $id = $req->param('id');
        $old = $this->find($id);
        $req->requireOwner('generators', $old['created_by']);
        $data = $this->validated($req->all(), $id);
        $filters = array_key_exists('filters', $req->all()) ? GeneratorFilters::validate($req->input('filters')) : null;
        $data['status'] ??= 'Active';
        Database::transaction(function () use ($data, $filters, $id) {
            Database::update('customer_generators', $data, 'generator_id', $id);
            if ($filters !== null) {   // a request without "filters" leaves the list as it is
                GeneratorFilters::save($id, $filters);
            }
        });
        Response::json($this->find($id));
    }

    /** DELETE /api/generators/{id}  (Super Admin) */
    public function destroy(Request $req): void
    {
        $g = $this->find($req->param('id'));
        if ((int) $g['job_card_count'] > 0) {
            throw new HttpException(409, "This generator has {$g['job_card_count']} job card(s) and can't be deleted. Set its status to Decommissioned instead");
        }
        Database::exec('UPDATE enquiries SET generator_id = NULL WHERE generator_id = ?', [$g['generator_id']]);
        Database::exec('DELETE FROM customer_generators WHERE generator_id = ?', [$g['generator_id']]);
        Response::message("Generator \"{$g['generator_name']}\" deleted");
    }

    /** GET /api/generators/export -> .xlsx */
    public function export(Request $req): void
    {
        [$where, $p] = $this->filters($req);
        $rows = Database::all(self::SELECT . " $where ORDER BY c.customer_name, g.generator_name", $p);
        GeneratorFilters::attach($rows);
        $headers = ['Customer', 'Company', 'Phone', 'Site', 'Town', 'Generator', 'Brand', 'Model', 'kVA', 'Serial No.', 'Engine', 'YOM',
            'Filters (part no., equivalents, quantity)', 'Oil (L)', 'Coolant (L)', 'Fuel Tank (L)',
            'Battery', 'Installed', 'Running Hrs', 'Last Service', 'Next Service', 'Warranty Expiry', 'Status', 'Notes'];
        $out = array_map(fn($g) => [
            $g['customer_name'], $g['company_name'] ?? '', $g['phone_number'], $g['site_name'] ?? '', $g['site_town'] ?? '',
            $g['generator_name'], $g['brand'] ?? '', $g['model'] ?? '',
            $g['kva_rating'] ?? '', $g['serial_number'] ?? '', $g['engine_model'] ?? '', $g['year_of_manufacture'] ?? '',
            GeneratorFilters::text($g['filters']),
            $g['oil_capacity_litres'] ?? '', $g['coolant_capacity_litres'] ?? '', $g['fuel_tank_capacity_litres'] ?? '',
            $g['battery_spec'] ?? '', $g['installation_date'] ?? '', $g['running_hours'] ?? '',
            $g['last_service_date'] ?? '', $g['next_service_date'] ?? '', $g['warranty_expiry'] ?? '', $g['status'], $g['notes'] ?? '',
        ], $rows);
        XlsxWriter::download('generators-' . date('Ymd-His') . '.xlsx', 'Generators', $headers, $out);
    }

    private function validated(array $input, int $exceptId = 0): array
    {
        $data = Validator::validate($input, self::RULES);
        // The site decides the customer
        $site = Database::one('SELECT site_id, customer_id, site_name FROM customer_sites WHERE site_id = ?', [$data['site_id']]);
        if (!$site) {
            throw new HttpException(422, 'Please correct the highlighted fields', ['site_id' => 'Select the site where this generator is installed']);
        }
        if (!empty($data['customer_id']) && (int) $data['customer_id'] !== (int) $site['customer_id']) {
            throw new HttpException(422, 'Please correct the highlighted fields', ['site_id' => 'That site belongs to a different customer']);
        }
        $data['customer_id'] = (int) $site['customer_id'];
        $data['site_location'] = $site['site_name'];   // kept in sync for older exports
        if (!empty($data['year_of_manufacture']) && ($data['year_of_manufacture'] < 1950 || $data['year_of_manufacture'] > (int) date('Y') + 1)) {
            throw new HttpException(422, 'Please correct the highlighted fields', ['year_of_manufacture' => 'Enter a year between 1950 and ' . ((int) date('Y') + 1)]);
        }
        if (!empty($data['serial_number'])) {
            $data['serial_number'] = strtoupper(trim((string) $data['serial_number']));
            $dup = Database::one(
                'SELECT g.generator_id, c.customer_name FROM customer_generators g JOIN customers c ON c.customer_id = g.customer_id
                  WHERE g.serial_number = ? AND g.generator_id <> ?', [$data['serial_number'], $exceptId]);
            if ($dup) {
                throw new HttpException(409, 'This serial number is already registered',
                    ['serial_number' => "Serial number already registered to {$dup['customer_name']}"]);
            }
        }
        if (!empty($data['last_service_date']) && !empty($data['next_service_date']) && $data['next_service_date'] < $data['last_service_date']) {
            throw new HttpException(422, 'Please correct the highlighted fields', ['next_service_date' => 'Next service must be after the last service']);
        }
        return $data;
    }

    private function find(int $id): array
    {
        $g = Database::one(self::SELECT . ' WHERE g.generator_id = ?', [$id]) ?? throw HttpException::notFound('Generator');
        $one = [$g];
        GeneratorFilters::attach($one);
        return $one[0];
    }
}
