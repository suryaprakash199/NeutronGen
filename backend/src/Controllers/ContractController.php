<?php
declare(strict_types=1);

namespace App\Controllers;

use App\Core\{Database, HttpException, Request, Response, Validator};
use App\Services\{ContractService, FileStorage};

/**
 * Annual service contracts, one per generator (Managers, Admin and Super Admin; only the Super Admin deletes).
 * A generator can't have two contracts for overlapping periods.
 * Numbered NEK/AMC/001/2027; a renewal keeps the number with the new year (NEK/AMC/001/2028).
 * Shown state: Upcoming / Active / Expiring (ends within 30 days) / Expired / Renewed / Cancelled.
 */
final class ContractController
{
    public const STATES = ['Upcoming', 'Active', 'Expiring', 'Expired', 'Renewed', 'Cancelled'];

    private const STATE = "CASE WHEN c.status <> 'Active' THEN c.status
            WHEN c.end_date < CURDATE() THEN 'Expired'
            WHEN c.start_date > CURDATE() THEN 'Upcoming'
            WHEN c.end_date <= DATE_ADD(CURDATE(), INTERVAL 30 DAY) THEN 'Expiring'
            ELSE 'Active' END";

    private const RULES = [
        'generator_id'        => 'required|int',
        'title'               => 'string|max:150',
        'start_date'          => 'required|date|dateonly',
        'end_date'            => 'date|dateonly',
        'interval_months'     => 'required|int|between:1,12',
        'lead_days'           => 'int|between:0,60',
        'currency'            => 'in:KES,USD',
        'contract_value'      => 'required|num',
        'vat_mode'            => 'in:Excluded,Included',
        'billing_cycle'       => 'in:Yearly,Half-yearly,Quarterly,Monthly',
        'default_employee_id' => 'int',
        'notes'               => 'string|max:2000',
    ];

    private function select(): string
    {
        return "SELECT c.*, " . self::STATE . " AS state,
                COALESCE(cu.company_name, cu.customer_name) AS customer, cu.customer_name, cu.company_name, cu.phone_number AS customer_phone,
                e.full_name AS default_employee_name, cr.full_name AS created_by_name,
                g.generator_name, g.brand, g.model, g.kva_rating, g.serial_number, g.status AS generator_status, s.site_name,
                (SELECT COUNT(*) FROM contract_visits v WHERE v.contract_id = c.contract_id) AS visit_count,
                (SELECT COUNT(*) FROM contract_visits v WHERE v.contract_id = c.contract_id AND v.status = 'Done') AS visits_done,
                (SELECT MIN(v.planned_date) FROM contract_visits v WHERE v.contract_id = c.contract_id AND v.status IN ('Planned','Scheduled')) AS next_visit,
                (SELECT COUNT(*) FROM contract_visits v WHERE v.contract_id = c.contract_id AND v.status IN ('Planned','Scheduled') AND v.planned_date < CURDATE()) AS overdue_visits,
                (SELECT r.contract_id FROM contracts r WHERE r.renewed_from_id = c.contract_id LIMIT 1) AS renewed_to_id,
                (SELECT r.contract_no FROM contracts r WHERE r.renewed_from_id = c.contract_id LIMIT 1) AS renewed_to_no,
                (SELECT p.contract_no FROM contracts p WHERE p.contract_id = c.renewed_from_id) AS renewed_from_no
           FROM contracts c
           JOIN customers cu ON cu.customer_id = c.customer_id
           LEFT JOIN customer_generators g ON g.generator_id = c.generator_id
           LEFT JOIN customer_sites s ON s.site_id = g.site_id
           LEFT JOIN employees e ON e.employee_id = c.default_employee_id
           LEFT JOIN employees cr ON cr.employee_id = c.created_by";
    }

    /** GET /api/contracts?state=&search=&customer_id=&page= */
    public function index(Request $req): void
    {
        $w = [];
        $p = [];
        if ($v = (int) $req->query('customer_id')) {
            $w[] = 'c.customer_id = :cid';
            $p['cid'] = $v;
        }
        if ($v = (int) $req->query('generator_id')) {
            $w[] = 'c.generator_id = :gid';
            $p['gid'] = $v;
        }
        if ($s = trim((string) $req->query('search'))) {
            $w[] = '(c.contract_no LIKE :s1 OR cu.customer_name LIKE :s2 OR cu.company_name LIKE :s3 OR c.title LIKE :s4 OR g.generator_name LIKE :s5)';
            for ($i = 1; $i <= 5; $i++) {
                $p["s$i"] = "%$s%";
            }
        }
        $base = $w ? 'WHERE ' . implode(' AND ', $w) : '';
        $from = 'FROM contracts c JOIN customers cu ON cu.customer_id = c.customer_id LEFT JOIN customer_generators g ON g.generator_id = c.generator_id';
        $counts = Database::all('SELECT ' . self::STATE . " AS label, COUNT(*) AS value $from $base GROUP BY label", $p);
        if (in_array($st = $req->query('state'), self::STATES, true)) {
            $w[] = self::STATE . ' = :st';
            $p['st'] = $st;
        } elseif ($st === 'Current') {
            $w[] = "c.status = 'Active' AND c.end_date >= CURDATE()";
        }
        $where = $w ? 'WHERE ' . implode(' AND ', $w) : '';
        $page = max(1, (int) $req->query('page', 1));
        $size = min(100, max(5, (int) $req->query('page_size', 20)));
        $total = (int) Database::scalar("SELECT COUNT(*) $from $where", $p);
        $rows = Database::all($this->select() . " $where ORDER BY (c.status = 'Active' AND c.end_date >= CURDATE()) DESC, c.end_date ASC, c.contract_id DESC
                               LIMIT $size OFFSET " . (($page - 1) * $size), $p);
        Response::json(['data' => $rows, 'total' => $total, 'page' => $page, 'page_size' => $size, 'counts' => $counts]);
    }

    /** GET /api/contracts/{id} */
    public function show(Request $req): void
    {
        Response::json($this->full($req->param('id')));
    }

    /** GET /api/contracts/visits?days=30  overdue + upcoming visits (dashboard) */
    public function upcomingVisits(Request $req): void
    {
        $days = min(120, max(1, (int) $req->query('days', 30)));
        $rows = Database::all(
            "SELECT v.visit_id, v.visit_no, v.planned_date, v.status, v.enquiry_id, c.contract_id, c.contract_no,
                    COALESCE(cu.company_name, cu.customer_name) AS customer, g.generator_name,
                    (SELECT COUNT(*) FROM contract_visits x WHERE x.contract_id = c.contract_id) AS visit_count,
                    (v.planned_date < CURDATE()) AS overdue
               FROM contract_visits v JOIN contracts c ON c.contract_id = v.contract_id JOIN customers cu ON cu.customer_id = c.customer_id
               LEFT JOIN customer_generators g ON g.generator_id = c.generator_id
              WHERE v.status IN ('Planned','Scheduled') AND c.status IN ('Active','Renewed')
                AND v.planned_date <= DATE_ADD(CURDATE(), INTERVAL $days DAY)
              ORDER BY v.planned_date LIMIT 50");
        Response::json($rows);
    }

    /** POST /api/contracts */
    public function store(Request $req): void
    {
        $customerId = (int) $req->input('customer_id');
        if (!$customerId || !Database::scalar('SELECT COUNT(*) FROM customers WHERE customer_id = ?', [$customerId])) {
            throw new HttpException(422, 'Please correct the highlighted fields', ['customer_id' => 'Select a customer']);
        }
        $data = $this->validated($req, $customerId);
        $id = Database::transaction(function () use ($data, $customerId, $req) {
            $seq = (int) Database::scalar('SELECT COALESCE(MAX(contract_seq), 0) + 1 FROM contracts');
            return $this->insert($data + ['customer_id' => $customerId, 'created_by' => $req->userId()], $seq);
        });
        Response::created($this->full($id));
    }

    /** PUT /api/contracts/{id}  (re-plans untouched visits and unpaid instalments) */
    public function update(Request $req): void
    {
        $c = $this->find($req->param('id'));
        if ($c['status'] === 'Cancelled') {
            throw new HttpException(409, 'A cancelled contract cannot be changed');
        }
        $data = $this->validated($req, (int) $c['customer_id'], (int) $c['contract_id']);
        if ((int) $data['generator_id'] !== (int) $c['generator_id'] && Database::scalar("SELECT COUNT(*) FROM contract_visits WHERE contract_id = ? AND status IN ('Scheduled','Done')", [$c['contract_id']])) {
            throw new HttpException(422, 'Please correct the highlighted fields', ['generator_id' => 'Job cards were already made for this generator; the generator cannot be changed']);
        }
        $year = (int) substr($data['start_date'], 0, 4);
        if ($year !== (int) $c['contract_year']
            && Database::scalar('SELECT COUNT(*) FROM contracts WHERE contract_seq = ? AND contract_year = ? AND contract_id <> ?', [$c['contract_seq'], $year, $c['contract_id']])) {
            throw new HttpException(422, 'Please correct the highlighted fields', ['start_date' => "Contract no. {$c['contract_seq']} already has a $year contract"]);
        }
        Database::transaction(function () use ($c, $data, $year) {
            $data['contract_year'] = $year;
            $data['contract_no'] = self::number((int) $c['contract_seq'], $year);
            if ($data['end_date'] !== $c['end_date']) {
                $data['renewal_notified_at'] = null;
            }
            Database::update('contracts', $data, 'contract_id', (int) $c['contract_id']);
            if ($data['start_date'] !== $c['start_date'] || $data['end_date'] !== $c['end_date'] || (int) $data['interval_months'] !== (int) $c['interval_months']) {
                ContractService::planVisits((int) $c['contract_id']);
            }
            if ($data['start_date'] !== $c['start_date'] || $data['end_date'] !== $c['end_date'] || $data['billing_cycle'] !== $c['billing_cycle']
                || round((float) $data['contract_value'], 2) !== round((float) $c['contract_value'], 2)) {
                ContractService::planBillings((int) $c['contract_id']);
            }
        });
        Response::json($this->full((int) $c['contract_id']));
    }

    /** POST /api/contracts/{id}/renew  body like create; defaults to the next year with the same terms */
    public function renew(Request $req): void
    {
        $old = $this->find($req->param('id'));
        if ($old['status'] === 'Cancelled') {
            throw new HttpException(409, 'A cancelled contract cannot be renewed');
        }
        if ($old['status'] === 'Renewed' || Database::scalar('SELECT COUNT(*) FROM contracts WHERE renewed_from_id = ?', [$old['contract_id']])) {
            throw new HttpException(409, 'This contract was already renewed');
        }
        $data = $this->validated($req, (int) $old['customer_id'], (int) $old['contract_id']);
        if ($data['start_date'] <= $old['start_date']) {
            throw new HttpException(422, 'Please correct the highlighted fields', ['start_date' => 'The renewal must start after ' . date('d M Y', strtotime($old['start_date']))]);
        }
        $year = (int) substr($data['start_date'], 0, 4);
        if (Database::scalar('SELECT COUNT(*) FROM contracts WHERE contract_seq = ? AND contract_year = ?', [$old['contract_seq'], $year])) {
            throw new HttpException(422, 'Please correct the highlighted fields', ['start_date' => "Contract no. {$old['contract_seq']} already has a $year contract; start the renewal in the next year"]);
        }
        $id = Database::transaction(function () use ($old, $data, $req) {
            $id = $this->insert($data + ['customer_id' => $old['customer_id'], 'renewed_from_id' => $old['contract_id'], 'created_by' => $req->userId()],
                (int) $old['contract_seq']);
            Database::exec("UPDATE contracts SET status = 'Renewed' WHERE contract_id = ?", [$old['contract_id']]);
            return $id;
        });
        Response::created($this->full($id));
    }

    /** POST /api/contracts/{id}/cancel { reason } */
    public function cancel(Request $req): void
    {
        $c = $this->find($req->param('id'));
        if ($c['status'] === 'Cancelled') {
            throw new HttpException(409, 'The contract is already cancelled');
        }
        $reason = mb_substr(trim((string) $req->input('reason', '')), 0, 200);
        Database::transaction(function () use ($c, $reason) {
            Database::exec("UPDATE contracts SET status = 'Cancelled', cancelled_at = NOW(),
                                   notes = CONCAT(COALESCE(notes, ''), IF(COALESCE(notes, '') = '', '', '\n'), ?) WHERE contract_id = ?",
                ['Cancelled ' . date('d M Y') . ($reason !== '' ? ": $reason" : ''), $c['contract_id']]);
            Database::exec("UPDATE contract_visits SET status = 'Skipped', notes = 'Contract cancelled' WHERE contract_id = ? AND status = 'Planned'", [$c['contract_id']]);
        });
        Response::json($this->full((int) $c['contract_id']));
    }

    /** DELETE /api/contracts/{id}  (Super Admin) */
    public function destroy(Request $req): void
    {
        $c = $this->find($req->param('id'));
        Database::transaction(function () use ($c) {
            Database::exec('UPDATE contracts SET renewed_from_id = NULL WHERE renewed_from_id = ?', [$c['contract_id']]);
            if ($c['renewed_from_id']) {
                Database::exec("UPDATE contracts SET status = 'Active' WHERE contract_id = ? AND status = 'Renewed'", [$c['renewed_from_id']]);
            }
            Database::exec('DELETE FROM contracts WHERE contract_id = ?', [$c['contract_id']]);
        });
        FileStorage::delete($c['document_path']);
        Response::message('Contract deleted');
    }

    /** POST /api/contracts/{id}/document  (multipart "file": PDF, JPG, PNG or WebP) */
    public function uploadDocument(Request $req): void
    {
        $c = $this->find($req->param('id'));
        $f = FileStorage::saveDocument('file', 'contracts');
        Database::update('contracts', ['document_path' => $f['file_path'], 'document_mime' => $f['mime'], 'document_name' => $f['name']],
            'contract_id', (int) $c['contract_id']);
        FileStorage::delete($c['document_path']);
        Response::json($this->full((int) $c['contract_id']));
    }

    /** GET /api/contracts/{id}/document  (?token= allowed, opens in a new tab) */
    public function document(Request $req): void
    {
        $c = $this->find($req->param('id'));
        if (!$c['document_path']) {
            throw HttpException::notFound('Document');
        }
        FileStorage::serve($c['document_path'], $c['document_mime'] ?: 'application/pdf', $c['document_name'] ?: 'contract');
    }

    /** DELETE /api/contracts/{id}/document */
    public function deleteDocument(Request $req): void
    {
        $c = $this->find($req->param('id'));
        Database::exec('UPDATE contracts SET document_path = NULL, document_mime = NULL, document_name = NULL WHERE contract_id = ?', [$c['contract_id']]);
        FileStorage::delete($c['document_path']);
        Response::json($this->full((int) $c['contract_id']));
    }

    /** POST /api/contract-visits/{id}/create-jobs  make the enquiry + job cards now */
    public function createVisitJobs(Request $req): void
    {
        $v = $this->visit($req->param('id'));
        $c = $this->find((int) $v['contract_id']);
        if ($c['status'] === 'Cancelled') {
            throw new HttpException(409, 'The contract is cancelled');
        }
        ContractService::createVisitJobs((int) $v['visit_id'], $req->userId());
        Response::json($this->full((int) $v['contract_id']));
    }

    /** POST /api/contract-visits/{id}/status { status: Done|Skipped|Planned, done_date, notes } */
    public function visitStatus(Request $req): void
    {
        $v = $this->visit($req->param('id'));
        $d = Validator::validate($req->all(), ['status' => 'required|in:Done,Skipped,Planned', 'done_date' => 'date|dateonly', 'notes' => 'string|max:255']);
        switch ($d['status']) {
            case 'Done':
                $date = $d['done_date'] ?? date('Y-m-d');
                if ($date > date('Y-m-d')) {
                    throw new HttpException(422, 'Please correct the highlighted fields', ['done_date' => 'The date cannot be in the future']);
                }
                Database::exec("UPDATE contract_visits SET status = 'Done', done_date = ?, notes = ? WHERE visit_id = ?", [$date, $d['notes'], $v['visit_id']]);
                ContractService::shiftAfterDone((int) $v['visit_id']);
                break;
            case 'Skipped':
                if ($v['status'] === 'Done') {
                    throw new HttpException(409, 'This visit is already done');
                }
                if (empty($d['notes'])) {
                    throw new HttpException(422, 'Please correct the highlighted fields', ['notes' => 'Give a reason']);
                }
                Database::exec("UPDATE contract_visits SET status = 'Skipped', notes = ? WHERE visit_id = ?", [$d['notes'], $v['visit_id']]);
                break;
            default: // back to Planned (undo a skip / a done set by hand)
                if ($v['enquiry_id']) {
                    $st = Database::scalar("SELECT COUNT(*) FROM job_cards WHERE contract_visit_id = ? AND status <> 'Approved'", [$v['visit_id']]) ? 'Scheduled' : 'Done';
                    Database::exec('UPDATE contract_visits SET status = ?, notes = NULL WHERE visit_id = ?', [$st, $v['visit_id']]);
                } else {
                    if ($v['planned_date'] < date('Y-m-d')) {
                        throw new HttpException(409, 'The planned date has passed; use "Create job card now" instead');
                    }
                    Database::exec("UPDATE contract_visits SET status = 'Planned', done_date = NULL, notes = NULL WHERE visit_id = ?", [$v['visit_id']]);
                }
        }
        Response::json($this->full((int) $v['contract_id']));
    }

    /** PUT /api/contract-billings/{id} { status: Due|Invoiced|Paid, invoice_ref, invoiced_at, paid_at } */
    public function billing(Request $req): void
    {
        $b = Database::one('SELECT * FROM contract_billings WHERE billing_id = ?', [$req->param('id')]) ?? throw HttpException::notFound('Instalment');
        $d = Validator::validate($req->all(), ['status' => 'required|in:Due,Invoiced,Paid', 'invoice_ref' => 'string|max:60',
            'invoiced_at' => 'date|dateonly', 'paid_at' => 'date|dateonly']);
        $row = ['status' => $d['status'], 'invoice_ref' => $d['invoice_ref'] ?? $b['invoice_ref']];
        $row['invoiced_at'] = $d['status'] === 'Due' ? null : ($d['invoiced_at'] ?? $b['invoiced_at'] ?? date('Y-m-d'));
        $row['paid_at'] = $d['status'] === 'Paid' ? ($d['paid_at'] ?? $b['paid_at'] ?? date('Y-m-d')) : null;
        Database::update('contract_billings', $row, 'billing_id', (int) $b['billing_id']);
        Response::json($this->full((int) $b['contract_id']));
    }

    // ------------------------------------------------------------------

    public static function number(int $seq, int $year): string
    {
        return sprintf('NEK/AMC/%03d/%d', $seq, $year);
    }

    /** $ignoreId: the contract being edited or renewed (its own period doesn't count as an overlap) */
    private function validated(Request $req, int $customerId, int $ignoreId = 0): array
    {
        $data = Validator::validate($req->all(), self::RULES);
        $data['end_date'] ??= ContractService::defaultEnd($data['start_date']);
        $errors = [];
        if ($data['end_date'] <= $data['start_date']) {
            $errors['end_date'] = 'The end date must be after the start date';
        } elseif ($data['end_date'] > ContractService::addMonths($data['start_date'], 36)) {
            $errors['end_date'] = 'A contract can run at most 3 years';
        }
        if (!empty($data['default_employee_id']) && !Database::scalar('SELECT COUNT(*) FROM employees WHERE employee_id = ? AND is_active = 1', [$data['default_employee_id']])) {
            $errors['default_employee_id'] = 'Select an active employee';
        }
        $gen = Database::one('SELECT generator_id, generator_name, customer_id FROM customer_generators WHERE generator_id = ?', [$data['generator_id']]);
        if (!$gen || (int) $gen['customer_id'] !== $customerId) {
            $errors['generator_id'] = Database::scalar('SELECT COUNT(*) FROM customer_generators WHERE customer_id = ?', [$customerId])
                ? "Select one of this customer's generators" : "This customer has no generators yet. Add them on the customer's page first";
        } else {
            $clash = Database::one(
                "SELECT contract_no FROM contracts WHERE generator_id = ? AND status <> 'Cancelled' AND contract_id <> ?
                    AND start_date <= ? AND end_date >= ? ORDER BY start_date LIMIT 1",
                [$gen['generator_id'], $ignoreId, $data['end_date'], $data['start_date']]);
            if ($clash) {
                $errors['generator_id'] = "{$gen['generator_name']} already has contract {$clash['contract_no']} for this period";
            }
        }
        if ($errors) {
            throw new HttpException(422, 'Please correct the highlighted fields', $errors);
        }
        $data['title'] = $data['title'] ?: 'Annual maintenance contract';
        $data['lead_days'] ??= 7;
        $data['currency'] ??= 'KES';
        $data['vat_mode'] ??= 'Excluded';
        $data['billing_cycle'] ??= 'Yearly';
        return $data;
    }

    private function insert(array $data, int $seq): int
    {
        $year = (int) substr($data['start_date'], 0, 4);
        $id = Database::insert('contracts', $data + ['contract_seq' => $seq, 'contract_year' => $year, 'contract_no' => self::number($seq, $year)]);
        ContractService::planVisits($id);
        ContractService::planBillings($id);
        return $id;
    }

    private function full(int $id): array
    {
        $c = Database::one($this->select() . ' WHERE c.contract_id = ?', [$id]) ?? throw HttpException::notFound('Contract');
        unset($c['document_path']);
        $c['visits'] = Database::all(
            "SELECT v.*, en.enquiry_code, (v.status IN ('Planned','Scheduled') AND v.planned_date < CURDATE()) AS overdue,
                    (v.planned_date > c.end_date) AS after_end
               FROM contract_visits v JOIN contracts c ON c.contract_id = v.contract_id LEFT JOIN enquiries en ON en.enquiry_id = v.enquiry_id
              WHERE v.contract_id = ? ORDER BY v.visit_no", [$id]);
        $jobs = Database::all(
            "SELECT j.job_card_id, j.job_no, j.status, j.job_date, j.contract_visit_id, g.generator_name, e.full_name AS engineer
               FROM job_cards j JOIN contract_visits v ON v.visit_id = j.contract_visit_id
               JOIN customer_generators g ON g.generator_id = j.generator_id
               LEFT JOIN employees e ON e.employee_id = j.assigned_employee_id
              WHERE v.contract_id = ? ORDER BY j.job_card_id", [$id]);
        foreach ($c['visits'] as &$v) {
            $v['job_cards'] = array_values(array_filter($jobs, fn($j) => (int) $j['contract_visit_id'] === (int) $v['visit_id']));
        }
        unset($v);
        $c['billings'] = Database::all('SELECT * FROM contract_billings WHERE contract_id = ? ORDER BY bill_no', [$id]);
        $c['has_document'] = (bool) Database::scalar('SELECT document_path IS NOT NULL FROM contracts WHERE contract_id = ?', [$id]);
        return $c;
    }

    private function find(int $id): array
    {
        return Database::one('SELECT * FROM contracts WHERE contract_id = ?', [$id]) ?? throw HttpException::notFound('Contract');
    }

    private function visit(int $id): array
    {
        return Database::one('SELECT * FROM contract_visits WHERE visit_id = ?', [$id]) ?? throw HttpException::notFound('Visit');
    }
}
