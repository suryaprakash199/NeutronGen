<?php
declare(strict_types=1);

namespace App\Controllers;

use App\Core\{Database, HttpException, Request, Response, Validator};
use App\Services\HistoryService;

/**
 * Quotations for an enquiry (Managers, Admin and Super Admin only).
 * Several quotations per enquiry are allowed (e.g. full vs partial overhaul), and a quotation can be
 * revised: NEK/Q290/2026 -> NEK/Q290R1/2026 -> NEK/Q290R2/2026 (older versions are kept).
 *
 * Status: Draft -> Sent -> Accepted | Rejected. A Sent quotation is locked; to change it, make a revision.
 * When a revision is marked Sent, the earlier versions become Superseded.
 */
final class QuotationController
{
    public const STATUSES = ['Draft', 'Sent', 'Accepted', 'Rejected', 'Superseded'];
    public const MAX_ITEMS = 120;
    private const TEXT_FIELDS = ['to_block', 'attn_name', 'attn_email', 'attn_phone', 'salutation', 'subject', 'notes_title', 'notes',
        'delivery', 'payment_terms', 'validity', 'exclusions', 'closing', 'signatory_name', 'signatory_title'];

    private const SELECT = "SELECT q.*, en.enquiry_code, en.category AS enquiry_category, en.reason_for_call,
            c.customer_type, c.customer_name, c.company_name, c.kra_pin, c.phone_number AS customer_phone, c.email AS customer_email,
            c.address AS customer_address, c.location AS customer_location,
            s.site_name, g.generator_name, g.brand, g.model, g.kva_rating, j.job_no, cr.full_name AS created_by_name
       FROM quotations q
       JOIN enquiries en ON en.enquiry_id = q.enquiry_id
       JOIN customers c ON c.customer_id = q.customer_id
       LEFT JOIN customer_sites s ON s.site_id = q.site_id
       LEFT JOIN customer_generators g ON g.generator_id = q.generator_id
       LEFT JOIN job_cards j ON j.job_card_id = q.job_card_id
       LEFT JOIN employees cr ON cr.employee_id = q.created_by";

    /** GET /api/quotations?status=&search=&enquiry_id=&customer_id=&from=&to=&page= */
    public function index(Request $req): void
    {
        $w = [];
        $p = [];
        foreach (['enquiry_id' => 'q.enquiry_id', 'customer_id' => 'q.customer_id'] as $k => $col) {
            if ($v = $req->query($k)) {
                $w[] = "$col = :$k";
                $p[$k] = (int) $v;
            }
        }
        if (in_array($v = $req->query('status'), self::STATUSES, true)) {
            $w[] = 'q.status = :st';
            $p['st'] = $v;
        } elseif (!$req->query('include_superseded')) {
            $w[] = "q.status <> 'Superseded'";
        }
        if ($v = $req->query('from')) {
            $w[] = 'q.quote_date >= :from';
            $p['from'] = date('Y-m-d', strtotime($v));
        }
        if ($v = $req->query('to')) {
            $w[] = 'q.quote_date <= :to';
            $p['to'] = date('Y-m-d', strtotime($v));
        }
        if ($s = $req->query('search')) {
            $w[] = '(q.quote_no LIKE :s1 OR c.customer_name LIKE :s2 OR c.company_name LIKE :s3 OR q.subject LIKE :s4 OR en.enquiry_code LIKE :s5)';
            for ($i = 1; $i <= 5; $i++) {
                $p["s$i"] = "%$s%";
            }
        }
        $where = $w ? 'WHERE ' . implode(' AND ', $w) : '';
        $from = 'FROM quotations q JOIN enquiries en ON en.enquiry_id = q.enquiry_id JOIN customers c ON c.customer_id = q.customer_id';
        $page = max(1, (int) $req->query('page', 1));
        $size = min(100, max(5, (int) $req->query('page_size', 20)));
        $total = (int) Database::scalar("SELECT COUNT(*) $from $where", $p);
        $counts = Database::all("SELECT q.status AS label, COUNT(*) AS value $from $where GROUP BY q.status", $p);
        $rows = Database::all(self::SELECT . " $where ORDER BY q.quote_date DESC, q.quote_year DESC, q.quote_seq DESC, q.revision DESC
                               LIMIT $size OFFSET " . (($page - 1) * $size), $p);
        Response::json(['data' => $rows, 'total' => $total, 'page' => $page, 'page_size' => $size, 'counts' => $counts]);
    }

    /** GET /api/quotations/{id} */
    public function show(Request $req): void
    {
        Response::json($this->full($this->find($req->param('id'))));
    }

    /**
     * POST /api/quotations { enquiry_id*, job_card_id, generator_id, subject, currency, vat_mode }
     * Creates a Draft pre-filled from the customer and the quotation defaults.
     */
    public function store(Request $req): void
    {
        $data = Validator::validate($req->all(), [
            'enquiry_id'   => 'required|int',
            'job_card_id'  => 'int',
            'generator_id' => 'int',
            'subject'      => 'string|max:255',
            'currency'     => 'in:KES,USD',
            'vat_mode'     => 'in:Excluded,Added',
        ]);
        $enq = Database::one('SELECT e.*, c.customer_type, c.customer_name, c.company_name, c.address, c.location, c.email, c.phone_number
                                FROM enquiries e JOIN customers c ON c.customer_id = e.customer_id WHERE e.enquiry_id = ?', [$data['enquiry_id']])
            ?? throw new HttpException(422, 'Please correct the highlighted fields', ['enquiry_id' => 'Select an enquiry']);

        $jobCard = null;
        if (!empty($data['job_card_id'])) {
            $jobCard = Database::one('SELECT job_card_id, customer_id, site_id, generator_id, visit_type FROM job_cards WHERE job_card_id = ?', [$data['job_card_id']]);
            if (!$jobCard || (int) $jobCard['customer_id'] !== (int) $enq['customer_id']) {
                throw new HttpException(422, 'Please correct the highlighted fields', ['job_card_id' => 'That job card is for a different customer']);
            }
        }
        $genId = $data['generator_id'] ?? $jobCard['generator_id'] ?? $enq['generator_id'] ?? null;
        $siteId = $jobCard['site_id'] ?? $enq['site_id'] ?? null;
        $gen = null;
        if ($genId) {
            $gen = Database::one('SELECT customer_id, site_id, kva_rating, brand, generator_name FROM customer_generators WHERE generator_id = ?', [$genId]);
            if (!$gen || (int) $gen['customer_id'] !== (int) $enq['customer_id']) {
                throw new HttpException(422, 'Please correct the highlighted fields', ['generator_id' => 'That generator belongs to another customer']);
            }
            $siteId = $gen['site_id'];
        }

        $settings = SettingsController::quotationDefaults();
        $isCo = $enq['customer_type'] === 'Company';
        $toLines = array_filter([
            $isCo ? ($enq['company_name'] ?: $enq['customer_name']) : $enq['customer_name'],
            $enq['address'] ?? null,
            trim(($enq['location'] ?? '') . (($enq['location'] ?? '') !== '' ? ', Kenya' : 'Kenya')),
        ], fn($x) => $x !== null && trim((string) $x) !== '');
        $subject = $data['subject'] ?? '';
        if ($subject === '') {
            $kva = $gen && $gen['kva_rating'] ? rtrim(rtrim((string) $gen['kva_rating'], '0'), '.') . 'KVA ' : '';
            $brand = $gen['brand'] ?? '';
            $subject = trim(($enq['category'] ?: 'Quotation') . ' of ' . $kva . $brand . ' Generator');
        }

        $id = Database::transaction(function () use ($data, $enq, $jobCard, $genId, $siteId, $settings, $isCo, $toLines, $subject, $req) {
            [$year, $seq] = $this->nextNumber();
            $id = Database::insert('quotations', [
                'quote_year' => $year, 'quote_seq' => $seq, 'revision' => 0, 'quote_no' => self::formatNo($year, $seq, 0),
                'enquiry_id' => $enq['enquiry_id'], 'job_card_id' => $jobCard['job_card_id'] ?? null,
                'customer_id' => $enq['customer_id'], 'site_id' => $siteId, 'generator_id' => $genId,
                'quote_date' => date('Y-m-d'), 'currency' => $data['currency'] ?? 'KES', 'vat_mode' => $data['vat_mode'] ?? 'Excluded',
                'to_block' => implode("\n", $toLines),
                'attn_name' => $isCo && $enq['customer_name'] !== $enq['company_name'] ? $enq['customer_name'] : ($isCo ? null : $enq['customer_name']),
                'attn_email' => $enq['email'] ?: null, 'attn_phone' => $enq['phone_number'] ?: null,
                'salutation' => 'Dear Sir/Madam', 'subject' => mb_substr($subject, 0, 255),
                'delivery' => $settings['quote_delivery'] ?: null, 'payment_terms' => $settings['quote_payment_terms'] ?: null,
                'validity' => $settings['quote_validity'] ?: null, 'exclusions' => $settings['quote_exclusions'] ?: null,
                'closing' => $settings['quote_closing'] ?: null,
                'signatory_name' => $settings['quote_signatory_name'] ?: null, 'signatory_title' => $settings['quote_signatory_title'] ?: null,
                'created_by' => $req->userId(),
            ]);
            HistoryService::log((int) $enq['enquiry_id'], 'Quotation', 'Quotation ' . self::formatNo($year, $seq, 0) . ' created', $req->userId());
            return $id;
        });
        Response::created($this->full($this->find($id)));
    }

    /** PUT /api/quotations/{id}  (Draft only) header/terms fields and items[] (replaces all lines) */
    public function update(Request $req): void
    {
        $q = $this->findEditable($req);
        $id = (int) $q['quotation_id'];
        $data = Validator::validate($req->all(), [
            'quote_date'      => 'date|dateonly',
            'currency'        => 'in:KES,USD',
            'vat_mode'        => 'in:Excluded,Added',
            'vat_rate'        => 'num|between:0,50',
            'to_block'        => 'string|max:600',
            'attn_name'       => 'string|max:120',
            'attn_email'      => 'email|max:150',
            'attn_phone'      => 'phone|max:30',
            'salutation'      => 'string|max:40',
            'subject'         => 'string|max:255',
            'notes_title'     => 'string|max:40',
            'notes'           => 'string',
            'delivery'        => 'string',
            'payment_terms'   => 'string',
            'validity'        => 'string',
            'exclusions'      => 'string',
            'closing'         => 'string',
            'signatory_name'  => 'string|max:120',
            'signatory_title' => 'string|max:120',
        ], true);
        if (array_key_exists('subject', $data) && trim((string) $data['subject']) === '') {
            throw new HttpException(422, 'Please correct the highlighted fields', ['subject' => 'Enter the subject']);
        }
        foreach (self::TEXT_FIELDS as $f) {
            if (array_key_exists($f, $data) && is_string($data[$f])) {
                $data[$f] = trim($data[$f]) === '' && $f !== 'subject' ? null : trim($data[$f]);
            }
        }
        $items = $req->has('items') ? $this->cleanItems($req->input('items')) : null;

        Database::transaction(function () use ($id, $data, $items) {
            if ($data) {
                Database::update('quotations', $data, 'quotation_id', $id);
            }
            if ($items !== null) {
                Database::exec('DELETE FROM quotation_items WHERE quotation_id = ?', [$id]);
                foreach ($items as $i => $it) {
                    Database::insert('quotation_items', $it + ['quotation_id' => $id, 'line_no' => $i + 1]);
                }
            }
            $this->recalc($id);
        });
        Response::json($this->full($this->find($id)));
    }

    /** POST /api/quotations/{id}/status { status: Sent|Accepted|Rejected|Draft, note } */
    public function setStatus(Request $req): void
    {
        $q = $this->find($req->param('id'));
        $data = Validator::validate($req->all(), ['status' => 'required|in:Draft,Sent,Accepted,Rejected', 'note' => 'string|max:255']);
        $to = $data['status'];
        $from = $q['status'];
        $id = (int) $q['quotation_id'];
        $allowed = [
            'Draft' => ['Sent'],
            'Sent' => ['Accepted', 'Rejected', 'Draft'],
            'Accepted' => ['Sent'],
            'Rejected' => ['Sent'],
        ];
        if (!in_array($to, $allowed[$from] ?? [], true)) {
            throw new HttpException(409, "A $from quotation can't be marked $to");
        }
        if ($to === 'Draft' && !$req->isSuperAdmin()) {
            throw new HttpException(403, 'Only the Super Admin can unlock a sent quotation. Make a revision instead');
        }
        if (!$req->owns($q['created_by']) && !in_array($to, ['Accepted', 'Rejected'], true)) {
            throw new HttpException(403, 'You can only send quotations you created. Ask the Super Admin');
        }
        if ($to === 'Sent' && $from === 'Draft') {
            $n = (int) Database::scalar('SELECT COUNT(*) FROM quotation_items WHERE quotation_id = ?', [$id]);
            if (!$n) {
                throw new HttpException(422, 'Add at least one line before marking the quotation as sent', ['items' => 'Add at least one line']);
            }
        }
        Database::transaction(function () use ($q, $id, $to, $from, $data, $req) {
            $set = ['status' => $to];
            if ($to === 'Sent' && $from === 'Draft') {
                $set['sent_at'] = date('Y-m-d H:i:s');
                // Earlier versions of this quotation number are replaced by this one
                Database::exec("UPDATE quotations SET status = 'Superseded' WHERE quote_year = ? AND quote_seq = ? AND revision < ? AND status IN ('Draft','Sent')",
                    [$q['quote_year'], $q['quote_seq'], $q['revision']]);
            }
            if (in_array($to, ['Accepted', 'Rejected'], true)) {
                $set['decided_at'] = date('Y-m-d H:i:s');
                $set['decision_note'] = $data['note'] ?? null;
            } elseif ($to === 'Sent' && $from !== 'Draft') {
                $set['decided_at'] = null;
                $set['decision_note'] = null;
            }
            if ($to === 'Draft') {
                $set['sent_at'] = null;
            }
            Database::update('quotations', $set, 'quotation_id', $id);
            $label = ['Sent' => 'sent to the customer', 'Accepted' => 'accepted by the customer', 'Rejected' => 'rejected by the customer', 'Draft' => 'unlocked for editing'][$to];
            HistoryService::log((int) $q['enquiry_id'], 'Quotation', "Quotation {$q['quote_no']} $label" . (!empty($data['note']) ? ": {$data['note']}" : ''), $req->userId());
        });
        Response::json($this->full($this->find($id)));
    }

    /** POST /api/quotations/{id}/revise  copy as the next revision (R1, R2 ...) in Draft */
    public function revise(Request $req): void
    {
        $q = $this->find($req->param('id'));
        $maxRev = (int) Database::scalar('SELECT MAX(revision) FROM quotations WHERE quote_year = ? AND quote_seq = ?', [$q['quote_year'], $q['quote_seq']]);
        $rev = $maxRev + 1;
        $id = $this->copy($q, (int) $q['quote_year'], (int) $q['quote_seq'], $rev, $q['parent_id'] ?: $q['quotation_id'], $req);
        HistoryService::log((int) $q['enquiry_id'], 'Quotation', 'Revision ' . self::formatNo((int) $q['quote_year'], (int) $q['quote_seq'], $rev) . " made from {$q['quote_no']}", $req->userId());
        Response::created($this->full($this->find($id)));
    }

    /** POST /api/quotations/{id}/duplicate  copy as a NEW quotation number (another option for the same enquiry) */
    public function duplicate(Request $req): void
    {
        $q = $this->find($req->param('id'));
        $id = Database::transaction(function () use ($q, $req) {
            [$year, $seq] = $this->nextNumber();
            return $this->copy($q, $year, $seq, 0, null, $req);
        });
        $new = $this->find($id);
        HistoryService::log((int) $q['enquiry_id'], 'Quotation', "Quotation {$new['quote_no']} created as a copy of {$q['quote_no']}", $req->userId());
        Response::created($this->full($new));
    }

    /** DELETE /api/quotations/{id}  (Super Admin) */
    public function destroy(Request $req): void
    {
        $q = $this->find($req->param('id'));
        Database::exec('UPDATE quotations SET parent_id = NULL WHERE parent_id = ?', [$q['quotation_id']]);
        Database::exec('DELETE FROM quotations WHERE quotation_id = ?', [$q['quotation_id']]);
        HistoryService::log((int) $q['enquiry_id'], 'Quotation', "Quotation {$q['quote_no']} deleted", $req->userId());
        Response::message("Quotation {$q['quote_no']} deleted");
    }

    // ------------------------------------------------------------------

    /** NEK/Q290/2026, revisions NEK/Q290R1/2026 */
    public static function formatNo(int $year, int $seq, int $rev): string
    {
        return sprintf('NEK/Q%03d%s/%d', $seq, $rev > 0 ? "R$rev" : '', $year);
    }

    /** Next free number for this year, never below the "start number" setting (to continue from paper quotations). */
    private function nextNumber(): array
    {
        $year = (int) date('Y');
        $start = max(1, (int) (Database::scalar("SELECT setting_value FROM app_settings WHERE setting_key = 'quote_start_seq'") ?: 1));
        $max = (int) Database::scalar('SELECT MAX(quote_seq) FROM quotations WHERE quote_year = ? FOR UPDATE', [$year]);
        return [$year, max($max + 1, $start)];
    }

    private function copy(array $q, int $year, int $seq, int $rev, mixed $parentId, Request $req): int
    {
        return Database::transaction(function () use ($q, $year, $seq, $rev, $parentId, $req) {
            $row = array_intersect_key($q, array_flip(array_merge(self::TEXT_FIELDS, [
                'enquiry_id', 'job_card_id', 'customer_id', 'site_id', 'generator_id', 'currency', 'vat_mode', 'vat_rate'])));
            $id = Database::insert('quotations', $row + [
                'quote_year' => $year, 'quote_seq' => $seq, 'revision' => $rev, 'quote_no' => self::formatNo($year, $seq, $rev),
                'parent_id' => $parentId, 'quote_date' => date('Y-m-d'), 'status' => 'Draft', 'created_by' => $req->userId(),
            ]);
            Database::exec('INSERT INTO quotation_items (quotation_id, line_no, description, quantity, unit, unit_price, line_total)
                            SELECT ?, line_no, description, quantity, unit, unit_price, line_total FROM quotation_items WHERE quotation_id = ? ORDER BY line_no',
                [$id, $q['quotation_id']]);
            $this->recalc($id);
            return $id;
        });
    }

    private function recalc(int $id): void
    {
        $q = Database::one('SELECT vat_mode, vat_rate FROM quotations WHERE quotation_id = ?', [$id]);
        $sub = (float) Database::scalar('SELECT COALESCE(SUM(line_total), 0) FROM quotation_items WHERE quotation_id = ?', [$id]);
        $vat = $q['vat_mode'] === 'Added' ? round($sub * (float) $q['vat_rate'] / 100, 2) : 0.0;
        Database::exec('UPDATE quotations SET subtotal = ?, vat_amount = ?, total = ? WHERE quotation_id = ?', [$sub, $vat, round($sub + $vat, 2), $id]);
    }

    private function cleanItems(mixed $in): array
    {
        if (!is_array($in)) {
            throw new HttpException(422, 'Please correct the highlighted fields', ['items' => 'Invalid list of lines']);
        }
        if (count($in) > self::MAX_ITEMS) {
            throw new HttpException(422, 'Please correct the highlighted fields', ['items' => 'Up to ' . self::MAX_ITEMS . ' lines per quotation']);
        }
        $out = [];
        $errors = [];
        foreach (array_values($in) as $i => $row) {
            if (!is_array($row)) {
                continue;
            }
            $desc = trim((string) ($row['description'] ?? ''));
            $priceRaw = $row['unit_price'] ?? '';
            if ($desc === '' && ($priceRaw === '' || $priceRaw === null || (float) $priceRaw == 0.0)) {
                continue; // blank line
            }
            $n = $i + 1;
            if ($desc === '') {
                $errors["items.$i.description"] = "Line $n: enter the description";
            }
            $qtyRaw = $row['quantity'] ?? '';
            $qty = $qtyRaw === '' || $qtyRaw === null ? null : (is_numeric($qtyRaw) ? round((float) $qtyRaw, 2) : -1);
            if ($qty !== null && ($qty < 0 || $qty > 9999999)) {
                $errors["items.$i.quantity"] = "Line $n: quantity must be a number";
            }
            $price = is_numeric($priceRaw) ? round((float) $priceRaw, 2) : ($priceRaw === '' || $priceRaw === null ? 0.0 : -1);
            if ($price < 0 || $price > 999999999999) {
                $errors["items.$i.unit_price"] = "Line $n: unit price must be a number";
            }
            $out[] = [
                'description' => mb_substr($desc, 0, 255),
                'quantity' => $qty,
                'unit' => mb_substr(trim((string) ($row['unit'] ?? '')), 0, 20) ?: null,
                'unit_price' => max(0, $price),
                'line_total' => round(($qty ?? 1) * max(0, $price), 2),
            ];
        }
        if ($errors) {
            throw new HttpException(422, 'Please correct the quotation lines', $errors);
        }
        return $out;
    }

    private function full(array $q): array
    {
        $q['items'] = Database::all('SELECT item_id, line_no, description, quantity, unit, unit_price, line_total FROM quotation_items WHERE quotation_id = ? ORDER BY line_no', [$q['quotation_id']]);
        $q['versions'] = Database::all('SELECT quotation_id, quote_no, revision, status, quote_date, total FROM quotations WHERE quote_year = ? AND quote_seq = ? ORDER BY revision',
            [$q['quote_year'], $q['quote_seq']]);
        $q['has_signature'] = SettingsController::hasImage('quote_signature_path');
        $q['has_stamp'] = SettingsController::hasImage('quote_stamp_path');
        return $q;
    }

    private function findEditable(Request $req): array
    {
        $q = $this->find($req->param('id'));
        if ($q['status'] !== 'Draft') {
            throw new HttpException(409, "This quotation is {$q['status']} and is locked. Use \"Revise\" to make a new version");
        }
        $req->requireOwner('quotations', $q['created_by']);
        return $q;
    }

    private function find(int $id): array
    {
        return Database::one(self::SELECT . ' WHERE q.quotation_id = ?', [$id]) ?? throw HttpException::notFound('Quotation');
    }
}
