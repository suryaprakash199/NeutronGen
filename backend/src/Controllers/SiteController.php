<?php
declare(strict_types=1);

namespace App\Controllers;

use App\Core\{Database, HttpException, Request, Response, Validator};

/** Customer sites: a customer has many sites; each site holds generators. */
final class SiteController
{
    private const RULES = [
        'customer_id'    => 'required|int',
        'site_name'      => 'required|string|max:150',
        'address'        => 'string|max:255',
        'town'           => 'string|max:100',
        'maps_url'       => 'string|max:500',
        'contact_person' => 'string|max:120',
        'contact_phone'  => 'phone|max:30',
        'notes'          => 'string',
        // Optional: payment contact / collection place for this site (empty = same as the customer)
        'payment_contact_name'  => 'string|max:120',
        'payment_contact_phone' => 'phone|max:30',
        'payment_location'      => 'string|max:255',
    ];

    private const SELECT = "SELECT s.*, c.customer_name, c.company_name, c.phone_number AS customer_phone,
               (SELECT COUNT(*) FROM customer_generators g WHERE g.site_id = s.site_id) AS generator_count
          FROM customer_sites s JOIN customers c ON c.customer_id = s.customer_id";

    /** GET /api/sites?customer_id=&search= */
    public function index(Request $req): void
    {
        $w = [];
        $p = [];
        if ($v = $req->query('customer_id')) {
            $w[] = 's.customer_id = :c';
            $p['c'] = (int) $v;
        }
        if ($s = $req->query('search')) {
            $w[] = '(s.site_name LIKE :s1 OR s.town LIKE :s2 OR c.customer_name LIKE :s3)';
            $p += ['s1' => "%$s%", 's2' => "%$s%", 's3' => "%$s%"];
        }
        $where = $w ? 'WHERE ' . implode(' AND ', $w) : '';
        Response::json(Database::all(self::SELECT . " $where ORDER BY c.customer_name, s.site_name LIMIT 500", $p));
    }

    /** GET /api/sites/{id} -> site + its generators */
    public function show(Request $req): void
    {
        $site = $this->find($req->param('id'));
        $site['generators'] = Database::all('SELECT * FROM customer_generators WHERE site_id = ? ORDER BY generator_name', [$site['site_id']]);
        \App\Services\GeneratorFilters::attach($site['generators']);
        Response::json($site);
    }

    /** POST /api/sites */
    public function store(Request $req): void
    {
        $data = $this->validated($req->all());
        $data['created_by'] = $req->userId();
        $id = Database::insert('customer_sites', $data);
        Response::created($this->find($id));
    }

    /** PUT /api/sites/{id}  (customer cannot be changed) */
    public function update(Request $req): void
    {
        $id = $req->param('id');
        $old = $this->find($id);
        $req->requireOwner('sites', $old['created_by']);
        $data = $this->validated(['customer_id' => $old['customer_id']] + $req->all(), $id);
        $data['customer_id'] = (int) $old['customer_id'];
        Database::update('customer_sites', $data, 'site_id', $id);
        Response::json($this->find($id));
    }

    /** DELETE /api/sites/{id}  (Super Admin; only when it has no generators) */
    public function destroy(Request $req): void
    {
        $site = $this->find($req->param('id'));
        if ((int) $site['generator_count'] > 0) {
            throw new HttpException(409, 'This site still has generators. Move or delete them first');
        }
        Database::exec('UPDATE enquiries SET site_id = NULL WHERE site_id = ?', [$site['site_id']]);
        Database::exec('DELETE FROM customer_sites WHERE site_id = ?', [$site['site_id']]);
        Response::message("Site \"{$site['site_name']}\" deleted");
    }

    private function validated(array $input, int $exceptId = 0): array
    {
        $data = Validator::validate($input, self::RULES);
        if (!Database::scalar('SELECT COUNT(*) FROM customers WHERE customer_id = ?', [$data['customer_id']])) {
            throw new HttpException(422, 'Please correct the highlighted fields', ['customer_id' => 'Select a valid customer']);
        }
        if (!empty($data['maps_url']) && !preg_match('#^https?://#i', (string) $data['maps_url'])) {
            throw new HttpException(422, 'Please correct the highlighted fields', ['maps_url' => 'Paste a full link starting with https://']);
        }
        if (Database::scalar('SELECT COUNT(*) FROM customer_sites WHERE customer_id = ? AND site_name = ? AND site_id <> ?',
            [$data['customer_id'], $data['site_name'], $exceptId])) {
            throw new HttpException(409, 'This customer already has a site with that name', ['site_name' => 'Site name already used for this customer']);
        }
        foreach (['contact_phone', 'payment_contact_phone'] as $k) {
            if (!empty($data[$k])) {
                $data[$k] = CustomerController::normalisePhone((string) $data[$k]);
            }
        }
        return $data;
    }

    private function find(int $id): array
    {
        return Database::one(self::SELECT . ' WHERE s.site_id = ?', [$id]) ?? throw HttpException::notFound('Site');
    }
}
