<?php
declare(strict_types=1);

namespace App\Controllers;

use App\Core\{Database, HttpException, Request, Response, Validator};
use App\Services\{FileStorage, HistoryService, NotificationService};

/**
 * Delivery notes: parts handed to the customer for an enquiry (service, maintenance, repair, ...).
 * No prices. Status: Draft -> Delivered (after the customer and employee sign). Delivered notes are
 * locked; only the Super Admin can reopen or delete one.
 */
final class DeliveryNoteController
{
    public const UNITS = ['pcs', 'set', 'pair', 'litres', 'kg', 'metres', 'box', 'roll', 'can', 'drum'];
    public const MAX_ITEMS = 60;

    private const SELECT = "SELECT d.*, en.enquiry_code, en.category AS enquiry_category, en.reason_for_call,
            c.customer_type, c.customer_name, c.company_name, c.kra_pin, c.phone_number AS customer_phone, c.address AS customer_address, c.location AS customer_location,
            s.site_name, s.address AS site_address, s.town AS site_town,
            g.generator_name, g.brand, g.model, g.kva_rating, g.serial_number,
            j.job_no, de.full_name AS delivered_by_name, cr.full_name AS created_by_name
       FROM delivery_notes d
       JOIN enquiries en ON en.enquiry_id = d.enquiry_id
       JOIN customers c ON c.customer_id = d.customer_id
       LEFT JOIN customer_sites s ON s.site_id = d.site_id
       LEFT JOIN customer_generators g ON g.generator_id = d.generator_id
       LEFT JOIN job_cards j ON j.job_card_id = d.job_card_id
       LEFT JOIN employees de ON de.employee_id = d.delivered_by
       LEFT JOIN employees cr ON cr.employee_id = d.created_by";

    /** GET /api/delivery-notes?status=&search=&enquiry_id=&employee_id=&from=&to=&page= */
    public function index(Request $req): void
    {
        $w = [];
        $p = [];
        if (!$req->isManager()) {
            $w[] = '(d.delivered_by = :me OR d.created_by = :me2)';
            $p += ['me' => $req->userId(), 'me2' => $req->userId()];
        }
        foreach (['enquiry_id' => 'd.enquiry_id', 'employee_id' => 'd.delivered_by', 'customer_id' => 'd.customer_id', 'job_card_id' => 'd.job_card_id'] as $k => $col) {
            if ($v = $req->query($k)) {
                $w[] = "$col = :$k";
                $p[$k] = (int) $v;
            }
        }
        if (in_array($v = $req->query('status'), ['Draft', 'Delivered'], true)) {
            $w[] = 'd.status = :st';
            $p['st'] = $v;
        }
        if ($v = $req->query('from')) {
            $w[] = 'd.dn_date >= :from';
            $p['from'] = date('Y-m-d', strtotime($v));
        }
        if ($v = $req->query('to')) {
            $w[] = 'd.dn_date <= :to';
            $p['to'] = date('Y-m-d', strtotime($v));
        }
        if ($s = $req->query('search')) {
            $w[] = '(d.dn_no LIKE :s1 OR c.customer_name LIKE :s2 OR c.company_name LIKE :s3 OR en.enquiry_code LIKE :s4 OR d.received_by_name LIKE :s5)';
            for ($i = 1; $i <= 5; $i++) {
                $p["s$i"] = "%$s%";
            }
        }
        $where = $w ? 'WHERE ' . implode(' AND ', $w) : '';
        $from = 'FROM delivery_notes d JOIN enquiries en ON en.enquiry_id = d.enquiry_id JOIN customers c ON c.customer_id = d.customer_id';
        $page = max(1, (int) $req->query('page', 1));
        $size = min(100, max(5, (int) $req->query('page_size', 20)));
        $total = (int) Database::scalar("SELECT COUNT(*) $from $where", $p);
        $counts = Database::all("SELECT d.status AS label, COUNT(*) AS value $from $where GROUP BY d.status", $p);
        $rows = Database::all(self::SELECT . " $where ORDER BY FIELD(d.status,'Draft','Delivered'), d.dn_date DESC, d.dn_id DESC
                               LIMIT $size OFFSET " . (($page - 1) * $size), $p);
        foreach ($rows as &$r) {
            unset($r['customer_signature'], $r['employee_signature']);
            $r['item_count'] = (int) Database::scalar('SELECT COUNT(*) FROM delivery_note_items WHERE dn_id = ?', [$r['dn_id']]);
        }
        Response::json(['data' => $rows, 'total' => $total, 'page' => $page, 'page_size' => $size, 'counts' => $counts]);
    }

    /**
     * GET /api/delivery-notes/enquiry-options?search=
     * Enquiries a delivery note can be created for: managers see recent/all (search), employees
     * only enquiries assigned to them or where they have a task or job card.
     */
    public function enquiryOptions(Request $req): void
    {
        $w = ['1=1'];
        $p = [];
        if (!$req->isManager()) {
            $w[] = '(e.assigned_employee_id = :me1 OR e.created_by = :me2
                     OR EXISTS (SELECT 1 FROM tasks t WHERE t.enquiry_id = e.enquiry_id AND t.assigned_employee_id = :me3)
                     OR EXISTS (SELECT 1 FROM job_cards j WHERE j.enquiry_id = e.enquiry_id AND j.assigned_employee_id = :me4))';
            $me = $req->userId();
            $p += ['me1' => $me, 'me2' => $me, 'me3' => $me, 'me4' => $me];
        }
        if ($s = $req->query('search')) {
            $w[] = '(e.enquiry_code LIKE :s1 OR c.customer_name LIKE :s2 OR c.company_name LIKE :s3 OR e.reason_for_call LIKE :s4)';
            for ($i = 1; $i <= 4; $i++) {
                $p["s$i"] = "%$s%";
            }
        } else {
            $w[] = "(e.status <> 'Closed' OR e.call_datetime >= (NOW() - INTERVAL 60 DAY))";
        }
        $rows = Database::all(
            "SELECT e.enquiry_id, e.enquiry_code, e.category, e.reason_for_call, e.status, e.customer_id, e.site_id, e.generator_id,
                    c.customer_name, c.company_name, c.customer_type, s.site_name, g.generator_name
               FROM enquiries e JOIN customers c ON c.customer_id = e.customer_id
               LEFT JOIN customer_sites s ON s.site_id = e.site_id
               LEFT JOIN customer_generators g ON g.generator_id = e.generator_id
              WHERE " . implode(' AND ', $w) . "
              ORDER BY (e.status = 'Closed'), e.call_datetime DESC LIMIT 30", $p);
        Response::json($rows);
    }

    /** GET /api/delivery-notes/{id} */
    public function show(Request $req): void
    {
        Response::json($this->full($this->findAllowed($req)));
    }

    /** POST /api/delivery-notes { enquiry_id*, job_card_id, generator_id, dn_date, delivered_by, vehicle_no } */
    public function store(Request $req): void
    {
        $data = Validator::validate($req->all(), [
            'enquiry_id'   => 'required|int',
            'job_card_id'  => 'int',
            'generator_id' => 'int',
            'dn_date'      => 'date|dateonly',
            'delivered_by' => 'int',
            'vehicle_no'   => 'string|max:30',
        ]);
        $enq = Database::one('SELECT enquiry_id, enquiry_code, customer_id, site_id, generator_id FROM enquiries WHERE enquiry_id = ?', [$data['enquiry_id']])
            ?? throw new HttpException(422, 'Please correct the highlighted fields', ['enquiry_id' => 'Select an enquiry']);

        $jobCard = null;
        if (!empty($data['job_card_id'])) {
            $jobCard = Database::one('SELECT job_card_id, customer_id, site_id, generator_id FROM job_cards WHERE job_card_id = ?', [$data['job_card_id']]);
            if (!$jobCard || (int) $jobCard['customer_id'] !== (int) $enq['customer_id']) {
                throw new HttpException(422, 'Please correct the highlighted fields', ['job_card_id' => 'That job card is for a different customer']);
            }
        }
        $genId = $data['generator_id'] ?? $jobCard['generator_id'] ?? $enq['generator_id'] ?? null;
        $siteId = $jobCard['site_id'] ?? $enq['site_id'] ?? null;
        if ($genId) {
            $g = Database::one('SELECT customer_id, site_id FROM customer_generators WHERE generator_id = ?', [$genId]);
            if (!$g || (int) $g['customer_id'] !== (int) $enq['customer_id']) {
                throw new HttpException(422, 'Please correct the highlighted fields', ['generator_id' => 'That generator belongs to another customer']);
            }
            $siteId = $g['site_id'];
        }

        // Employees create delivery notes for themselves
        $by = $req->isManager() && !empty($data['delivered_by']) ? (int) $data['delivered_by'] : $req->userId();
        if (!Database::scalar('SELECT COUNT(*) FROM employees WHERE employee_id = ? AND is_active = 1', [$by])) {
            throw new HttpException(422, 'Please correct the highlighted fields', ['delivered_by' => 'Select an active employee']);
        }

        $id = Database::transaction(function () use ($data, $enq, $genId, $siteId, $by, $req) {
            $id = Database::insert('delivery_notes', [
                'dn_no' => 'TMP-' . bin2hex(random_bytes(4)),
                'enquiry_id' => $enq['enquiry_id'], 'job_card_id' => $data['job_card_id'] ?? null,
                'customer_id' => $enq['customer_id'], 'site_id' => $siteId, 'generator_id' => $genId,
                'dn_date' => $data['dn_date'] ?? date('Y-m-d'), 'delivered_by' => $by,
                'vehicle_no' => $data['vehicle_no'] ?? null, 'created_by' => $req->userId(),
            ]);
            $no = sprintf('DN-%s-%05d', date('Y'), $id);
            Database::exec('UPDATE delivery_notes SET dn_no = ? WHERE dn_id = ?', [$no, $id]);
            HistoryService::log((int) $enq['enquiry_id'], 'Delivery Note', "Delivery note $no created", $req->userId());
            if ($by !== $req->userId()) {
                NotificationService::notify($by, 'DeliveryNote', "Delivery note to deliver · $no",
                    "{$req->user['full_name']} created delivery note $no for {$enq['enquiry_code']}.", (int) $enq['enquiry_id'], null, null, "/delivery-notes/$id");
            }
            return $id;
        });
        Response::created($this->full($this->find($id)));
    }

    /** PUT /api/delivery-notes/{id}  (Draft only) header fields, items[] (replaces all lines), signatures */
    public function update(Request $req): void
    {
        $dn = $this->findAllowed($req, true);
        $id = (int) $dn['dn_id'];
        $data = Validator::validate($req->all(), [
            'dn_date'           => 'date|dateonly',
            'delivered_by'      => 'int',
            'vehicle_no'        => 'string|max:30',
            'received_by_name'  => 'string|max:120',
            'received_by_phone' => 'phone|max:30',
            'notes'             => 'string',
        ], true);
        if (isset($data['delivered_by'])) {
            if (!$req->isManager()) {
                unset($data['delivered_by']);
            } elseif (!Database::scalar('SELECT COUNT(*) FROM employees WHERE employee_id = ? AND is_active = 1', [$data['delivered_by']])) {
                throw new HttpException(422, 'Please correct the highlighted fields', ['delivered_by' => 'Select an active employee']);
            }
        }
        if (!empty($data['received_by_phone'])) {
            $data['received_by_phone'] = CustomerController::normalisePhone((string) $data['received_by_phone']);
        }
        foreach (['customer_signature', 'employee_signature'] as $sig) {
            if ($req->has($sig)) {
                $val = $req->input($sig) ?: null;
                if (!FileStorage::validSignature($val)) {
                    throw new HttpException(422, 'The signature could not be read. Please sign again', [$sig => 'Invalid signature']);
                }
                $data[$sig] = $val;
            }
        }
        $items = $req->has('items') ? $this->cleanItems($req->input('items')) : null;

        Database::transaction(function () use ($id, $data, $items) {
            if ($data) {
                Database::update('delivery_notes', $data, 'dn_id', $id);
            }
            if ($items !== null) {
                Database::exec('DELETE FROM delivery_note_items WHERE dn_id = ?', [$id]);
                foreach ($items as $i => $it) {
                    Database::insert('delivery_note_items', $it + ['dn_id' => $id, 'line_no' => $i + 1]);
                }
            }
        });
        Response::json($this->full($this->find($id)));
    }

    /** POST /api/delivery-notes/{id}/deliver  needs items, receiver name and both signatures */
    public function deliver(Request $req): void
    {
        $dn = $this->findAllowed($req, true);
        $id = (int) $dn['dn_id'];
        $errors = [];
        if (!(int) Database::scalar('SELECT COUNT(*) FROM delivery_note_items WHERE dn_id = ?', [$id])) {
            $errors['items'] = 'Add at least one part';
        }
        if (!trim((string) $dn['received_by_name'])) {
            $errors['received_by_name'] = 'Enter the name of the person receiving the parts';
        }
        if (!$dn['customer_signature']) {
            $errors['customer_signature'] = 'The customer must sign';
        }
        if (!$dn['employee_signature']) {
            $errors['employee_signature'] = 'The employee must sign';
        }
        if ($errors) {
            throw new HttpException(422, 'The delivery note is not complete yet', $errors);
        }
        Database::exec("UPDATE delivery_notes SET status = 'Delivered', delivered_at = NOW() WHERE dn_id = ?", [$id]);
        HistoryService::log((int) $dn['enquiry_id'], 'Delivery Note', "Delivery note {$dn['dn_no']} delivered and signed by {$dn['received_by_name']}", $req->userId());
        NotificationService::notifyManagers('DeliveryNote', "Parts delivered · {$dn['dn_no']}",
            "{$req->user['full_name']} delivered parts to {$dn['customer_name']} ({$dn['enquiry_code']}).",
            (int) $dn['enquiry_id'], $req->userId(), "/delivery-notes/$id");
        Response::json($this->full($this->find($id)));
    }

    /** POST /api/delivery-notes/{id}/reopen  (Super Admin) back to Draft to correct it; signatures are cleared */
    public function reopen(Request $req): void
    {
        $dn = $this->find($req->param('id'));
        if ($dn['status'] !== 'Delivered') {
            throw new HttpException(409, 'This delivery note is not delivered yet');
        }
        Database::exec("UPDATE delivery_notes SET status = 'Draft', delivered_at = NULL, customer_signature = NULL, employee_signature = NULL WHERE dn_id = ?", [$dn['dn_id']]);
        HistoryService::log((int) $dn['enquiry_id'], 'Delivery Note', "Delivery note {$dn['dn_no']} reopened for correction (signatures cleared)", $req->userId());
        Response::json($this->full($this->find((int) $dn['dn_id'])));
    }

    /** POST /api/delivery-notes/{id}/stamp  multipart: photo (customer stamp, optional) */
    public function uploadStamp(Request $req): void
    {
        $dn = $this->findAllowed($req, true);
        $file = FileStorage::saveImage('photo', 'delivery-notes/' . $dn['dn_id']);
        if ($dn['stamp_path']) {
            FileStorage::delete($dn['stamp_path']);
        }
        Database::exec('UPDATE delivery_notes SET stamp_path = ? WHERE dn_id = ?', [$file['file_path'], $dn['dn_id']]);
        Response::json($this->full($this->find((int) $dn['dn_id'])));
    }

    /** DELETE /api/delivery-notes/{id}/stamp */
    public function deleteStamp(Request $req): void
    {
        $dn = $this->findAllowed($req, true);
        FileStorage::delete($dn['stamp_path']);
        Database::exec('UPDATE delivery_notes SET stamp_path = NULL WHERE dn_id = ?', [$dn['dn_id']]);
        Response::json($this->full($this->find((int) $dn['dn_id'])));
    }

    /** GET /api/delivery-notes/{id}/stamp  (image; ?token= allowed) */
    public function stamp(Request $req): void
    {
        $dn = $this->findAllowed($req);
        if (!$dn['stamp_path']) {
            throw HttpException::notFound('Stamp photo');
        }
        $ext = strtolower(pathinfo((string) $dn['stamp_path'], PATHINFO_EXTENSION));
        FileStorage::serve($dn['stamp_path'], ['png' => 'image/png', 'webp' => 'image/webp'][$ext] ?? 'image/jpeg');
    }

    /** DELETE /api/delivery-notes/{id}  (Super Admin) */
    public function destroy(Request $req): void
    {
        $dn = $this->find($req->param('id'));
        Database::exec('DELETE FROM delivery_notes WHERE dn_id = ?', [$dn['dn_id']]);
        if ($dn['stamp_path']) {
            FileStorage::delete($dn['stamp_path']);
        }
        HistoryService::log((int) $dn['enquiry_id'], 'Delivery Note', "Delivery note {$dn['dn_no']} deleted", $req->userId());
        Response::message("Delivery note {$dn['dn_no']} deleted");
    }

    // ------------------------------------------------------------------

    private function cleanItems(mixed $in): array
    {
        if (!is_array($in)) {
            throw new HttpException(422, 'Please correct the highlighted fields', ['items' => 'Invalid parts list']);
        }
        if (count($in) > self::MAX_ITEMS) {
            throw new HttpException(422, 'Please correct the highlighted fields', ['items' => 'Up to ' . self::MAX_ITEMS . ' lines per delivery note']);
        }
        $out = [];
        $errors = [];
        foreach (array_values($in) as $i => $row) {
            if (!is_array($row)) {
                continue;
            }
            $desc = trim((string) ($row['description'] ?? ''));
            $part = trim((string) ($row['part_number'] ?? ''));
            $qtyRaw = $row['quantity'] ?? '';
            if ($desc === '' && $part === '') {
                continue; // blank line (quantity alone does not count)
            }
            $n = $i + 1;
            if ($desc === '') {
                $errors["items.$i.description"] = "Line $n: enter the part description";
            }
            $qty = is_numeric($qtyRaw) ? round((float) $qtyRaw, 2) : 0;
            if ($qty <= 0 || $qty > 99999) {
                $errors["items.$i.quantity"] = "Line $n: enter a quantity above 0";
            }
            $unit = trim((string) ($row['unit'] ?? 'pcs')) ?: 'pcs';
            $out[] = [
                'description' => mb_substr($desc, 0, 200),
                'part_number' => $part !== '' ? mb_substr($part, 0, 60) : null,
                'quantity' => $qty,
                'unit' => mb_substr($unit, 0, 20),
                'remarks' => mb_substr(trim((string) ($row['remarks'] ?? '')), 0, 200) ?: null,
            ];
        }
        if ($errors) {
            throw new HttpException(422, 'Please correct the parts list', $errors);
        }
        return $out;
    }

    private function full(array $dn): array
    {
        $dn['items'] = Database::all('SELECT item_id, line_no, description, part_number, quantity, unit, remarks FROM delivery_note_items WHERE dn_id = ? ORDER BY line_no', [$dn['dn_id']]);
        $dn['has_stamp'] = !empty($dn['stamp_path']);
        unset($dn['stamp_path']);
        $dn['suggestions'] = [];
        if ($dn['generator_id']) {
            $g = Database::one('SELECT air_filter_part_no, oil_filter_part_no, fuel_filter_part_no, fuel_water_separator_part_no FROM customer_generators WHERE generator_id = ?', [$dn['generator_id']]);
            foreach (['oil_filter_part_no' => 'Oil filter', 'fuel_filter_part_no' => 'Fuel filter', 'air_filter_part_no' => 'Air filter',
                      'fuel_water_separator_part_no' => 'Fuel water separator'] as $col => $label) {
                if (!empty($g[$col])) {
                    $dn['suggestions'][] = ['description' => $label, 'part_number' => $g[$col], 'unit' => 'pcs'];
                }
            }
        }
        return $dn;
    }

    /** Load a delivery note the user may see; $editable also requires Draft and that the user owns it. */
    private function findAllowed(Request $req, bool $editable = false): array
    {
        $dn = $this->find($req->param('id'));
        $mine = in_array($req->userId(), [(int) $dn['delivered_by'], (int) $dn['created_by']], true);
        if (!$req->isManager() && !$mine) {
            throw new HttpException(403, 'This delivery note belongs to someone else');
        }
        if ($editable && !$req->owns($dn['delivered_by'], $dn['created_by'])) {
            throw new HttpException(403, 'Only the employee delivering (or who created it) can change this delivery note');
        }
        if ($editable && $dn['status'] !== 'Draft') {
            throw new HttpException(409, 'This delivery note is signed and delivered, so it can no longer be changed' . ($req->isSuperAdmin() ? '. Use "Reopen" to correct it' : ''));
        }
        return $dn;
    }

    private function find(int $id): array
    {
        return Database::one(self::SELECT . ' WHERE d.dn_id = ?', [$id]) ?? throw HttpException::notFound('Delivery note');
    }
}
