<?php
declare(strict_types=1);

namespace App\Controllers;

use App\Core\{Database, HttpException, Request, Response, Validator};
use App\Services\{HistoryService, NotificationService, XlsxWriter};

final class EnquiryController
{
    public const CATEGORIES = 'Generator Sales,Maintenance,Repair,Spare Parts,Installation,Technical Support,Other';
    public const PRIORITIES = 'Low,Medium,High,Urgent';
    /** Statuses that may be set through a normal update. Completed/Closed have dedicated endpoints. */
    private const EDITABLE_STATUSES = 'New,Assigned,In Progress,Waiting for Customer,Pending';
    /** No engineer, tasks, job cards or delivery notes until the customer approves */
    public const WAITING = ['Awaiting Approval', 'Declined'];
    public const APPROVAL_METHODS = ['Phone call', 'Email', 'WhatsApp', 'LPO', 'In person', 'Other'];

    private const RULES = [
        'customer_id'              => 'int',
        'site_id'                  => 'int',
        'generator_id'             => 'int',
        'call_datetime'            => 'date',
        'category'                 => 'required|in:' . self::CATEGORIES,
        'reason_for_call'          => 'required|string|max:255',
        'description'              => 'string',
        'priority'                 => 'required|in:' . self::PRIORITIES,
        'assigned_employee_id'     => 'int',
        'status'                   => 'in:' . self::EDITABLE_STATUSES,
        'expected_completion_date' => 'date|dateonly',
        'follow_up_date'           => 'date',
        'notes'                    => 'string',
    ];

    private const SELECT = "SELECT e.*, c.customer_name, c.company_name, c.phone_number, c.email AS customer_email, c.location,
               emp.full_name AS assigned_employee, st.site_name, gen.generator_name, gen.kva_rating AS generator_kva,
               (SELECT COUNT(*) FROM tasks t WHERE t.enquiry_id = e.enquiry_id) AS task_count,
               (SELECT COUNT(*) FROM tasks t WHERE t.enquiry_id = e.enquiry_id AND t.status = 'Completed') AS tasks_completed,
               (SELECT COUNT(*) FROM tasks t WHERE t.enquiry_id = e.enquiry_id AND t.status = 'Overdue') AS tasks_overdue
          FROM enquiries e
          JOIN customers c ON c.customer_id = e.customer_id
          LEFT JOIN customer_sites st ON st.site_id = e.site_id
          LEFT JOIN customer_generators gen ON gen.generator_id = e.generator_id
          LEFT JOIN employees emp ON emp.employee_id = e.assigned_employee_id";

    /** Shared filter builder for list, export and reports. */
    public static function filters(Request $req): array
    {
        $w = [];
        $p = [];
        if ($s = $req->query('search')) {
            $w[] = '(c.customer_name LIKE :s1 OR c.phone_number LIKE :s2 OR e.enquiry_code LIKE :s3 OR e.reason_for_call LIKE :s4)';
            $p += ['s1' => "%$s%", 's2' => CustomerController::phoneLike($s), 's3' => "%$s%", 's4' => "%$s%"];
        }
        foreach (['category' => 'e.category', 'status' => 'e.status', 'priority' => 'e.priority'] as $key => $col) {
            if ($v = $req->query($key)) {
                $w[] = "$col = :$key";
                $p[$key] = $v;
            }
        }
        if ($v = $req->query('employee_id')) {
            $w[] = 'e.assigned_employee_id = :emp';
            $p['emp'] = (int) $v;
        }
        if ($v = $req->query('customer_id')) {
            $w[] = 'e.customer_id = :cust';
            $p['cust'] = (int) $v;
        }
        if ($v = $req->query('from')) {
            $w[] = 'e.call_datetime >= :from';
            $p['from'] = date('Y-m-d 00:00:00', strtotime($v));
        }
        if ($v = $req->query('to')) {
            $w[] = 'e.call_datetime <= :to';
            $p['to'] = date('Y-m-d 23:59:59', strtotime($v));
        }
        if ($req->query('open')) {
            $w[] = "e.status NOT IN ('Completed','Closed')";
        }
        return [$w ? 'WHERE ' . implode(' AND ', $w) : '', $p];
    }

    /** GET /api/enquiries?search=&category=&status=&priority=&employee_id=&from=&to=&page=&page_size= */
    public function index(Request $req): void
    {
        [$where, $params] = self::filters($req);
        $page = max(1, (int) $req->query('page', 1));
        $size = min(100, max(5, (int) $req->query('page_size', 15)));
        $total = (int) Database::scalar("SELECT COUNT(*) FROM enquiries e JOIN customers c ON c.customer_id = e.customer_id $where", $params);
        $rows = Database::all(self::SELECT . " $where ORDER BY e.call_datetime DESC LIMIT $size OFFSET " . (($page - 1) * $size), $params);
        $waiting = $req->isManager() ? Database::one(
            "SELECT SUM(status = 'Awaiting Approval') AS awaiting, SUM(status = 'Declined') AS declined FROM enquiries") : null;
        Response::json(['data' => $rows, 'total' => $total, 'page' => $page, 'page_size' => $size,
            'awaiting_approval' => (int) ($waiting['awaiting'] ?? 0), 'declined' => (int) ($waiting['declined'] ?? 0)]);
    }

    /** GET /api/enquiries/export -> .xlsx of the filtered list */
    public function export(Request $req): void
    {
        [$where, $params] = self::filters($req);
        $rows = Database::all(self::SELECT . " $where ORDER BY e.call_datetime DESC", $params);
        XlsxWriter::download('enquiries-' . date('Ymd-His') . '.xlsx', 'Enquiries', self::exportHeaders(), array_map([self::class, 'exportRow'], $rows));
    }

    public static function exportHeaders(): array
    {
        return ['Enquiry ID', 'Call Date/Time', 'Customer', 'Company', 'Phone', 'Category', 'Reason for Call', 'Priority',
                'Status', 'Assigned To', 'Expected Completion', 'Follow-up', 'Tasks Done', 'Completed On'];
    }

    public static function exportRow(array $r): array
    {
        return [$r['enquiry_code'], $r['call_datetime'], $r['customer_name'], $r['company_name'] ?? '', $r['phone_number'],
                $r['category'], $r['reason_for_call'], $r['priority'], $r['status'], $r['assigned_employee'] ?? 'Unassigned',
                $r['expected_completion_date'] ?? '', $r['follow_up_date'] ?? '',
                $r['tasks_completed'] . '/' . $r['task_count'], $r['actual_completion_date'] ?? ''];
    }

    /** GET /api/enquiries/{id} -> enquiry + tasks + reminders + history */
    public function show(Request $req): void
    {
        $e = $this->find($req->param('id'));
        $id = $e['enquiry_id'];
        $e['tasks'] = Database::all(
            'SELECT t.*, emp.full_name AS assigned_employee FROM tasks t
               LEFT JOIN employees emp ON emp.employee_id = t.assigned_employee_id
              WHERE t.enquiry_id = ? ORDER BY t.deadline', [$id]);
        $e['reminders'] = Database::all(
            'SELECT r.*, emp.full_name AS employee_name FROM reminders r
               JOIN employees emp ON emp.employee_id = r.employee_id
              WHERE r.enquiry_id = ? ORDER BY r.remind_at DESC', [$id]);
        $e['quotations'] = $req->isManager() ? Database::all(
            "SELECT quotation_id, quote_no, revision, quote_date, subject, currency, vat_mode, total, status, created_by
               FROM quotations WHERE enquiry_id = ? ORDER BY quote_year DESC, quote_seq DESC, revision DESC", [$id]) : [];
        $e['delivery_notes'] = Database::all(
            'SELECT d.dn_id, d.dn_no, d.dn_date, d.status, d.received_by_name, d.delivered_by, d.created_by, em.full_name AS delivered_by_name,
                    (SELECT COUNT(*) FROM delivery_note_items i WHERE i.dn_id = d.dn_id) AS item_count
               FROM delivery_notes d LEFT JOIN employees em ON em.employee_id = d.delivered_by
              WHERE d.enquiry_id = ? ORDER BY d.dn_id DESC', [$id]);
        $e['job_cards'] = Database::all(
            'SELECT j.job_card_id, j.job_no, j.job_date, j.visit_type, j.status, g.generator_name, emp.full_name AS assigned_employee
               FROM job_cards j JOIN customer_generators g ON g.generator_id = j.generator_id
               LEFT JOIN employees emp ON emp.employee_id = j.assigned_employee_id
              WHERE j.enquiry_id = ? ORDER BY j.job_date DESC, j.job_card_id DESC', [$id]);
        $e['history'] = Database::all(
            'SELECT h.*, emp.full_name AS changed_by_name FROM enquiry_history h
               LEFT JOIN employees emp ON emp.employee_id = h.changed_by
              WHERE h.enquiry_id = ? ORDER BY h.changed_at DESC, h.history_id DESC', [$id]);
        Response::json($e);
    }

    /**
     * POST /api/enquiries
     * Body: enquiry fields + either customer_id (existing) or customer{...} (new; reused if phone exists).
     * Optional: create_task {title, description, deadline}
     */
    public function store(Request $req): void
    {
        $data = Validator::validate($req->all(), self::RULES);
        $newCustomer = $req->input('customer');
        if (empty($data['customer_id']) && !is_array($newCustomer)) {
            throw new HttpException(422, 'Please select an existing customer or register a new one', ['customer_id' => 'Customer is required']);
        }
        // The customer approves before work is assigned, unless they already approved on this call
        $approvedOnCall = filter_var($req->input('approved_on_call', false), FILTER_VALIDATE_BOOL);
        if (!$approvedOnCall && (!empty($data['assigned_employee_id']) || (is_array($req->input('create_task')) && !empty($req->input('create_task')['title'])))) {
            throw new HttpException(422, 'Please correct the highlighted fields',
                ['assigned_employee_id' => 'Assign an engineer after the customer approves, or tick "Customer already approved on this call"']);
        }
        $approvedBy = mb_substr(trim((string) $req->input('approved_by_name', '')), 0, 120);
        $taskInput = $req->input('create_task');
        $task = null;
        if (is_array($taskInput) && !empty($taskInput['title'])) {
            $task = Validator::validate($taskInput, [
                'title' => 'required|string|max:150', 'description' => 'string', 'deadline' => 'required|date',
            ]);
        }

        $id = Database::transaction(function () use ($data, $newCustomer, $task, $req, $approvedOnCall, $approvedBy) {
            $customerNote = '';
            if (empty($data['customer_id'])) {
                $c = CustomerController::validated($newCustomer);
                $existing = CustomerController::findByPhone($c['phone_number']);
                if ($existing) {
                    $data['customer_id'] = (int) $existing['customer_id'];
                    $customerNote = ' (existing customer reused by phone number)';
                } else {
                    $data['customer_id'] = Database::insert('customers', $c + ['created_by' => $req->userId()]);
                    $customerNote = ' (new customer registered)';
                }
            } elseif (!Database::scalar('SELECT COUNT(*) FROM customers WHERE customer_id = ?', [$data['customer_id']])) {
                throw new HttpException(422, 'Selected customer does not exist', ['customer_id' => 'Customer not found']);
            }
            $this->assertEmployee($data['assigned_employee_id'] ?? null);
            $data = self::resolveLinks($data, (int) $data['customer_id']);

            $data['call_datetime'] ??= date('Y-m-d H:i:s');
            if ($approvedOnCall) {
                $data['status'] = !empty($data['assigned_employee_id']) && in_array($data['status'] ?? 'New', ['New', null], true)
                    ? 'Assigned' : ($data['status'] ?? 'New');
                $data += [
                    'approved_by_name' => $approvedBy !== '' ? $approvedBy
                        : (string) Database::scalar('SELECT COALESCE(company_name, customer_name) FROM customers WHERE customer_id = ?', [$data['customer_id']]),
                    'approval_method' => 'Phone call', 'approved_on' => date('Y-m-d'),
                    'approval_recorded_by' => $req->userId(), 'approval_recorded_at' => date('Y-m-d H:i:s'),
                ];
            } else {
                $data['status'] = 'Awaiting Approval';
            }
            $data['enquiry_code'] = 'TMP-' . bin2hex(random_bytes(4));
            $data['created_by'] = $req->userId();

            $id = Database::insert('enquiries', $data);
            $code = sprintf('ENQ-%s-%05d', date('Y'), $id);
            Database::exec('UPDATE enquiries SET enquiry_code = ? WHERE enquiry_id = ?', [$code, $id]);
            HistoryService::log($id, 'Created', "Enquiry logged from incoming call$customerNote", $req->userId(), null, $data['status']);
            HistoryService::log($id, $approvedOnCall ? 'Approved' : 'Awaiting Approval', $approvedOnCall
                ? "Customer approved on the call ({$data['approved_by_name']})"
                : "Waiting for the customer's approval before an engineer is assigned", $req->userId());

            if (!empty($data['assigned_employee_id'])) {
                $this->onAssigned($id, $code, (int) $data['assigned_employee_id'], $data['reason_for_call'], $req->userId());
            }
            if (!empty($data['follow_up_date'])) {
                $this->scheduleFollowUp($id, $code, $data['follow_up_date'], (int) ($data['assigned_employee_id'] ?: $req->userId()), $data['reason_for_call']);
            }
            if ($task) {
                TaskController::createTask($id, $task + [
                    'assigned_employee_id' => $data['assigned_employee_id'] ?? null,
                    'priority' => $data['priority'],
                ], $req->userId());
            }
            return $id;
        });
        Response::created($this->find($id));
    }

    /** PUT /api/enquiries/{id} */
    public function update(Request $req): void
    {
        $id = $req->param('id');
        $old = $this->find($id);
        $req->requireOwner('enquiries', $old['created_by'], $old['assigned_employee_id']);
        if ($old['status'] === 'Closed') {
            throw new HttpException(409, 'This enquiry is closed. A manager must reopen it before it can be edited');
        }
        $rules = self::RULES;
        unset($rules['customer_id']);
        $data = Validator::validate($req->all(), $rules, true);
        if (in_array($old['status'], self::WAITING, true)) {
            if (!empty($data['assigned_employee_id'])) {
                throw new HttpException(422, 'Please correct the highlighted fields',
                    ['assigned_employee_id' => "Record the customer's approval first, then assign an engineer"]);
            }
            if (isset($data['status']) && $data['status'] !== $old['status']) {
                throw new HttpException(422, 'Please correct the highlighted fields',
                    ['status' => "Use Record approval or Customer declined to change this enquiry's status"]);
            }
            unset($data['status']);
        }
        if (array_key_exists('assigned_employee_id', $data)) {
            $this->assertEmployee($data['assigned_employee_id']);
        }
        if (array_key_exists('site_id', $data) || array_key_exists('generator_id', $data)) {
            $data = self::resolveLinks($data + ['site_id' => $old['site_id'], 'generator_id' => $old['generator_id']], (int) $old['customer_id']);
        }

        Database::transaction(function () use ($id, $old, $data, $req) {
            $newEmp = $data['assigned_employee_id'] ?? null;
            $reassigned = array_key_exists('assigned_employee_id', $data) && (int) $newEmp !== (int) $old['assigned_employee_id'];
            if ($reassigned && $newEmp && $old['status'] === 'New' && !isset($data['status'])) {
                $data['status'] = 'Assigned';
            }
            Database::update('enquiries', $data, 'enquiry_id', $id);

            $changes = [];
            foreach ($data as $k => $v) {
                if ((string) ($old[$k] ?? '') !== (string) ($v ?? '') && !in_array($k, ['status', 'assigned_employee_id'], true)) {
                    $changes[] = str_replace('_', ' ', $k);
                }
            }
            if (isset($data['status']) && $data['status'] !== $old['status']) {
                HistoryService::log($id, 'Status Changed', "Status changed to {$data['status']}", $req->userId(), $old['status'], $data['status']);
            }
            if ($reassigned) {
                $name = $newEmp ? Database::scalar('SELECT full_name FROM employees WHERE employee_id = ?', [$newEmp]) : 'nobody';
                HistoryService::log($id, 'Reassigned', "Assigned to $name", $req->userId());
                if ($newEmp) {
                    $this->onAssigned($id, $old['enquiry_code'], (int) $newEmp, $data['reason_for_call'] ?? $old['reason_for_call'], $req->userId(), false);
                }
            }
            if (array_key_exists('follow_up_date', $data) && $data['follow_up_date'] && $data['follow_up_date'] !== $old['follow_up_date']) {
                $this->scheduleFollowUp($id, $old['enquiry_code'], $data['follow_up_date'],
                    (int) (($newEmp ?? $old['assigned_employee_id']) ?: $req->userId()), $data['reason_for_call'] ?? $old['reason_for_call']);
            }
            if ($changes) {
                HistoryService::log($id, 'Updated', 'Updated: ' . implode(', ', $changes), $req->userId());
            }
        });
        Response::json($this->find($id));
    }

    /** POST /api/enquiries/{id}/complete  { work_performed, completion_notes, actual_completion_date } */
    public function complete(Request $req): void
    {
        $id = $req->param('id');
        $e = $this->find($id);
        if (in_array($e['status'], ['Completed', 'Closed'], true)) {
            throw new HttpException(409, "Enquiry is already {$e['status']}");
        }
        $data = Validator::validate($req->all(), [
            'work_performed'         => 'required|string',
            'completion_notes'       => 'string',
            'actual_completion_date' => 'date',
        ]);
        $open = (int) Database::scalar("SELECT COUNT(*) FROM tasks WHERE enquiry_id = ? AND status IN ('Pending','In Progress','Overdue')", [$id]);
        if ($open > 0) {
            throw new HttpException(409, "$open task(s) are still open. Complete or cancel them before completing the enquiry");
        }
        $data['actual_completion_date'] ??= date('Y-m-d H:i:s');
        $data['status'] = 'Completed';
        Database::update('enquiries', $data, 'enquiry_id', $id);
        Database::exec("UPDATE reminders SET status = 'Dismissed' WHERE enquiry_id = ? AND status = 'Scheduled'", [$id]);
        HistoryService::log($id, 'Completed', 'Work performed: ' . $data['work_performed'], $req->userId(), $e['status'], 'Completed');
        NotificationService::notifyManagers('Status', 'Enquiry completed · ' . $e['enquiry_code'],
            "{$e['enquiry_code']} for {$e['customer_name']} is completed and awaiting closure confirmation.", $id, $req->userId());
        Response::json($this->find($id));
    }

    /** POST /api/enquiries/{id}/close  { confirm: true, notes? } — only after completion */
    public function close(Request $req): void
    {
        $id = $req->param('id');
        $e = $this->find($id);
        if ($e['status'] !== 'Completed') {
            throw new HttpException(409, 'Only completed enquiries can be closed. Record the completion first');
        }
        if ($req->input('confirm') !== true) {
            throw new HttpException(422, 'Please confirm that the work has been completed', ['confirm' => 'Completion confirmation is required']);
        }
        $fb = Validator::validate($req->all(), [
            'customer_rating'   => 'int|between:1,5',
            'customer_feedback' => 'string|max:500',
        ]);
        Database::exec(
            "UPDATE enquiries SET status = 'Closed', completion_confirmed = 1, closed_at = NOW(), closed_by = ?,
                    customer_rating = ?, customer_feedback = ? WHERE enquiry_id = ?",
            [$req->userId(), $fb['customer_rating'], $fb['customer_feedback'], $id]
        );
        $note = trim((string) $req->input('notes', ''));
        $rating = $fb['customer_rating'] ? " Customer rating {$fb['customer_rating']}/5." : '';
        HistoryService::log($id, 'Closed', 'Completion confirmed and enquiry closed.' . $rating . ($note ? " $note" : ''), $req->userId(), 'Completed', 'Closed');
        Response::json($this->find($id));
    }

    /** POST /api/enquiries/{id}/reopen  { reason }  (Admin/Manager only) */
    public function reopen(Request $req): void
    {
        $id = $req->param('id');
        $e = $this->find($id);
        if (!in_array($e['status'], ['Closed', 'Completed'], true)) {
            throw new HttpException(409, 'Only completed or closed enquiries can be reopened');
        }
        $data = Validator::validate($req->all(), ['reason' => 'required|string|max:500']);
        $status = $e['assigned_employee_id'] ? 'Assigned' : 'New';
        Database::exec(
            'UPDATE enquiries SET status = ?, completion_confirmed = 0, closed_at = NULL, closed_by = NULL, actual_completion_date = NULL, customer_rating = NULL, customer_feedback = NULL WHERE enquiry_id = ?',
            [$status, $id]
        );
        HistoryService::log($id, 'Reopened', 'Reason: ' . $data['reason'], $req->userId(), $e['status'], $status);
        if ($e['assigned_employee_id']) {
            NotificationService::notify((int) $e['assigned_employee_id'], 'Status', 'Enquiry reopened · ' . $e['enquiry_code'],
                "{$req->user['full_name']} reopened {$e['enquiry_code']}: {$data['reason']}", $id);
        }
        Response::json($this->find($id));
    }

    /**
     * DELETE /api/enquiries/{id}  { confirm_code }   (Admin/Manager only)
     * Permanently removes the enquiry with its tasks, reminders, notifications and history.
     * The caller must send the enquiry code back as confirmation. The customer record is kept.
     */
    public function destroy(Request $req): void
    {
        $e = $this->find($req->param('id'));
        if (trim((string) $req->input('confirm_code', '')) !== $e['enquiry_code']) {
            throw new HttpException(422, 'Type the enquiry ID to confirm deletion',
                ['confirm_code' => "Type {$e['enquiry_code']} to confirm"]);
        }
        Database::transaction(function () use ($e, $req) {
            Database::exec('DELETE FROM enquiries WHERE enquiry_id = ?', [$e['enquiry_id']]);
            $msg = "{$req->user['full_name']} deleted enquiry {$e['enquiry_code']} ({$e['customer_name']} — {$e['reason_for_call']}).";
            if ($e['assigned_employee_id'] && (int) $e['assigned_employee_id'] !== $req->userId()) {
                NotificationService::notify((int) $e['assigned_employee_id'], 'Status', 'Enquiry deleted · ' . $e['enquiry_code'], $msg);
            }
            NotificationService::notifyManagers('Status', 'Enquiry deleted · ' . $e['enquiry_code'], $msg, null, $req->userId());
        });
        error_log("[NeutronGen] Enquiry {$e['enquiry_code']} (id {$e['enquiry_id']}) deleted by employee {$req->userId()}");
        Response::message("Enquiry {$e['enquiry_code']} deleted");
    }

    /** GET /api/enquiries/{id}/history */
    /** POST /api/enquiries/{id}/approve  (multipart or JSON) { approved_by_name*, approval_method*, approved_on*, lpo_number, approval_note, assigned_employee_id, file } */
    public function approve(Request $req): void
    {
        $id = $req->param('id');
        $e = $this->find($id);
        if (!in_array($e['status'], self::WAITING, true)) {
            throw new HttpException(409, 'This enquiry is not waiting for approval');
        }
        $d = Validator::validate($req->all(), [
            'approved_by_name'     => 'required|string|max:120',
            'approval_method'      => 'required|in:' . implode(',', self::APPROVAL_METHODS),
            'approved_on'          => 'required|date|dateonly',
            'lpo_number'           => 'string|max:60',
            'approval_note'        => 'string|max:255',
            'assigned_employee_id' => 'int',
        ]);
        if ($d['approved_on'] > date('Y-m-d')) {
            throw new HttpException(422, 'Please correct the highlighted fields', ['approved_on' => 'The date cannot be in the future']);
        }
        if ($d['approval_method'] === 'LPO' && empty($d['lpo_number']) && empty($_FILES['file']['name'])) {
            throw new HttpException(422, 'Please correct the highlighted fields', ['lpo_number' => 'Enter the LPO number or attach the LPO']);
        }
        $emp = !empty($d['assigned_employee_id']) ? (int) $d['assigned_employee_id'] : null;
        $this->assertEmployee($emp);
        $file = !empty($_FILES['file']['name']) ? \App\Services\FileStorage::saveDocument('file', 'approvals') : null;
        Database::transaction(function () use ($id, $e, $d, $emp, $file, $req) {
            $status = $emp ? 'Assigned' : ($e['assigned_employee_id'] ? 'Assigned' : 'New');
            $row = [
                'status' => $status, 'approved_by_name' => $d['approved_by_name'], 'approval_method' => $d['approval_method'],
                'approved_on' => $d['approved_on'], 'lpo_number' => $d['lpo_number'] ?? null, 'approval_note' => $d['approval_note'] ?? null,
                'approval_recorded_by' => $req->userId(), 'approval_recorded_at' => date('Y-m-d H:i:s'),
            ];
            if ($emp) {
                $row['assigned_employee_id'] = $emp;
            }
            if ($e['status'] === 'Declined') {
                $row['follow_up_date'] = null;   // the "call again" date is done with
            }
            if ($file) {
                $row += ['approval_file_path' => $file['file_path'], 'approval_file_mime' => $file['mime'], 'approval_file_name' => $file['name']];
            }
            Database::update('enquiries', $row, 'enquiry_id', $id);
            // the "call the customer again" reminder from a decline is no longer needed
            Database::exec("UPDATE reminders SET status = 'Dismissed' WHERE enquiry_id = ? AND reminder_type = 'Follow-up' AND status = 'Scheduled'", [$id]);
            HistoryService::log($id, 'Approved', "Customer approved: {$d['approved_by_name']} by " . strtolower($d['approval_method'])
                . ' on ' . date('d M Y', strtotime($d['approved_on'])) . (!empty($d['lpo_number']) ? ", LPO {$d['lpo_number']}" : '')
                . (!empty($d['approval_note']) ? ". {$d['approval_note']}" : ''), $req->userId(), $e['status'], $status);
            if ($emp) {
                $this->onAssigned($id, $e['enquiry_code'], $emp, $e['reason_for_call'], $req->userId());
            }
        });
        if ($file && $e['approval_file_path']) {
            \App\Services\FileStorage::delete($e['approval_file_path']);
        }
        Response::json($this->find($id));
    }

    /** POST /api/enquiries/{id}/decline { reason*, follow_up_date* } — stays open with a follow-up call */
    public function decline(Request $req): void
    {
        $id = $req->param('id');
        $e = $this->find($id);
        if ($e['status'] !== 'Awaiting Approval' && $e['status'] !== 'Declined') {
            throw new HttpException(409, 'Only an enquiry waiting for approval can be marked declined');
        }
        $d = Validator::validate($req->all(), ['reason' => 'required|string|max:255', 'follow_up_date' => 'required|date']);
        $when = strlen($d['follow_up_date']) <= 10 ? $d['follow_up_date'] . ' 09:00:00' : $d['follow_up_date'];
        if ($when < date('Y-m-d H:i:s')) {
            throw new HttpException(422, 'Please correct the highlighted fields', ['follow_up_date' => 'Choose a date from today on']);
        }
        Database::transaction(function () use ($id, $e, $d, $when, $req) {
            Database::update('enquiries', ['status' => 'Declined', 'declined_reason' => $d['reason'], 'declined_at' => date('Y-m-d H:i:s'),
                'follow_up_date' => $when], 'enquiry_id', $id);
            $this->scheduleFollowUp($id, $e['enquiry_code'], $when, $req->userId(), "Customer declined ({$d['reason']}). Call again.");
            HistoryService::log($id, 'Declined', "Customer declined: {$d['reason']}. Follow-up call on " . date('d M Y', strtotime($when)),
                $req->userId(), $e['status'], 'Declined');
        });
        Response::json($this->find($id));
    }

    /** GET /api/enquiries/{id}/approval-file  (?token= allowed) */
    public function approvalFile(Request $req): void
    {
        $e = Database::one('SELECT approval_file_path, approval_file_mime, approval_file_name FROM enquiries WHERE enquiry_id = ?', [$req->param('id')])
            ?? throw HttpException::notFound('Enquiry');
        if (!$e['approval_file_path']) {
            throw HttpException::notFound('Approval file');
        }
        \App\Services\FileStorage::serve($e['approval_file_path'], $e['approval_file_mime'] ?: 'application/pdf', $e['approval_file_name'] ?: 'approval');
    }

    /** Throws 409 while the enquiry still waits for the customer's approval (used by tasks, job cards, delivery notes). */
    public static function assertApproved(?int $enquiryId, string $what): void
    {
        if (!$enquiryId) {
            return;
        }
        $st = Database::scalar('SELECT status FROM enquiries WHERE enquiry_id = ?', [$enquiryId]);
        if (in_array($st, self::WAITING, true)) {
            throw new HttpException(409, $st === 'Declined'
                ? "The customer declined this enquiry. Record their approval before adding $what"
                : "This enquiry is waiting for the customer's approval. Record the approval before adding $what");
        }
    }

    public function history(Request $req): void
    {
        $this->find($req->param('id'));
        Response::json(Database::all(
            'SELECT h.*, emp.full_name AS changed_by_name FROM enquiry_history h
               LEFT JOIN employees emp ON emp.employee_id = h.changed_by
              WHERE h.enquiry_id = ? ORDER BY h.changed_at DESC, h.history_id DESC', [$req->param('id')]));
    }

    // ------------------------------------------------------------------

    private function onAssigned(int $id, string $code, int $employeeId, string $reason, int $by, bool $log = true): void
    {
        if ($log) {
            $name = Database::scalar('SELECT full_name FROM employees WHERE employee_id = ?', [$employeeId]);
            HistoryService::log($id, 'Assigned', "Assigned to $name", $by);
        }
        if ($employeeId !== $by) {
            NotificationService::notify($employeeId, 'Assignment', "New enquiry assigned · $code", $reason, $id);
        }
    }

    private function scheduleFollowUp(int $id, string $code, string $at, int $employeeId, string $reason): void
    {
        Database::exec("UPDATE reminders SET status = 'Dismissed' WHERE enquiry_id = ? AND reminder_type = 'Follow-up' AND status = 'Scheduled'", [$id]);
        Database::insert('reminders', [
            'enquiry_id'    => $id,
            'employee_id'   => $employeeId,
            'reminder_type' => 'Follow-up',
            'remind_at'     => $at,
            'message'       => "Follow up with customer on $code: $reason",
        ]);
    }

    /**
     * Site and generator must belong to the enquiry's customer; a generator implies its site.
     */
    public static function resolveLinks(array $data, int $customerId): array
    {
        $siteId = !empty($data['site_id']) ? (int) $data['site_id'] : null;
        $genId = !empty($data['generator_id']) ? (int) $data['generator_id'] : null;
        if ($genId) {
            $g = Database::one('SELECT customer_id, site_id FROM customer_generators WHERE generator_id = ?', [$genId]);
            if (!$g || (int) $g['customer_id'] !== $customerId) {
                throw new HttpException(422, 'Please correct the highlighted fields', ['generator_id' => 'That generator belongs to a different customer']);
            }
            if ($siteId && $g['site_id'] && (int) $g['site_id'] !== $siteId) {
                throw new HttpException(422, 'Please correct the highlighted fields', ['generator_id' => 'That generator is at a different site']);
            }
            $siteId = $g['site_id'] ? (int) $g['site_id'] : $siteId;
        }
        if ($siteId && (int) Database::scalar('SELECT customer_id FROM customer_sites WHERE site_id = ?', [$siteId]) !== $customerId) {
            throw new HttpException(422, 'Please correct the highlighted fields', ['site_id' => 'That site belongs to a different customer']);
        }
        $data['site_id'] = $siteId;
        $data['generator_id'] = $genId;
        return $data;
    }

    private function assertEmployee(?int $id): void
    {
        if ($id && !Database::scalar('SELECT COUNT(*) FROM employees WHERE employee_id = ? AND is_active = 1', [$id])) {
            throw new HttpException(422, 'Selected employee is not active', ['assigned_employee_id' => 'Employee not found']);
        }
    }

    private function find(int $id): array
    {
        $e = Database::one(self::SELECT . ' WHERE e.enquiry_id = ?', [$id]) ?? throw HttpException::notFound('Enquiry');
        $e['has_approval_file'] = !empty($e['approval_file_path']);
        $e['approval_recorded_by_name'] = $e['approval_recorded_by'] ? Database::scalar('SELECT full_name FROM employees WHERE employee_id = ?', [$e['approval_recorded_by']]) : null;
        return $e;
    }
}
