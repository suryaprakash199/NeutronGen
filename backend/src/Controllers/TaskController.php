<?php
declare(strict_types=1);

namespace App\Controllers;

use App\Core\{Database, HttpException, Request, Response, Validator};
use App\Services\{HistoryService, NotificationService};

final class TaskController
{
    private const SELECT = "SELECT t.*, emp.full_name AS assigned_employee, e.enquiry_code, e.category, e.status AS enquiry_status,
               c.customer_name, c.phone_number,
               CASE WHEN t.status NOT IN ('Completed','Cancelled') AND t.deadline < NOW() THEN 1 ELSE 0 END AS is_overdue
          FROM tasks t
          JOIN enquiries e ON e.enquiry_id = t.enquiry_id
          JOIN customers c ON c.customer_id = e.customer_id
          LEFT JOIN employees emp ON emp.employee_id = t.assigned_employee_id";

    private const RULES = [
        'title'                => 'required|string|max:150',
        'description'          => 'string',
        'assigned_employee_id' => 'int',
        'priority'             => 'in:' . EnquiryController::PRIORITIES,
        'deadline'             => 'required|date',
        'follow_up_at'         => 'date',
        'notes'                => 'string',
    ];

    /** GET /api/tasks?status=&employee_id=&enquiry_id=&mine=1&due=today|week|overdue */
    public function index(Request $req): void
    {
        $w = [];
        $p = [];
        if ($v = $req->query('status')) {
            $w[] = 't.status = :st';
            $p['st'] = $v;
        }
        if ($req->query('mine')) {
            $w[] = 't.assigned_employee_id = :me';
            $p['me'] = $req->userId();
        } elseif ($v = $req->query('employee_id')) {
            $w[] = 't.assigned_employee_id = :emp';
            $p['emp'] = (int) $v;
        }
        if ($v = $req->query('enquiry_id')) {
            $w[] = 't.enquiry_id = :enq';
            $p['enq'] = (int) $v;
        }
        if ($s = $req->query('search')) {
            $w[] = '(t.title LIKE :s1 OR c.customer_name LIKE :s2 OR e.enquiry_code LIKE :s3)';
            $p += ['s1' => "%$s%", 's2' => "%$s%", 's3' => "%$s%"];
        }
        match ($req->query('due')) {
            'today'   => $w[] = 'DATE(t.deadline) = CURDATE()',
            'week'    => $w[] = 't.deadline BETWEEN NOW() AND DATE_ADD(NOW(), INTERVAL 7 DAY)',
            'overdue' => $w[] = "(t.status = 'Overdue' OR (t.status IN ('Pending','In Progress') AND t.deadline < NOW()))",
            'open'    => $w[] = "t.status IN ('Pending','In Progress','Overdue')",
            default   => null,
        };
        $where = $w ? 'WHERE ' . implode(' AND ', $w) : '';
        Response::json(Database::all(self::SELECT . " $where
            ORDER BY FIELD(t.status,'Overdue','In Progress','Pending','Completed','Cancelled'), t.deadline LIMIT 500", $p));
    }

    /** POST /api/tasks  { enquiry_id, title, deadline, ... } */
    public function store(Request $req): void
    {
        $enquiryId = (int) $req->input('enquiry_id');
        $enq = Database::one('SELECT status FROM enquiries WHERE enquiry_id = ?', [$enquiryId]) ?? throw HttpException::notFound('Enquiry');
        if (in_array($enq['status'], ['Completed', 'Closed'], true)) {
            throw new HttpException(409, "Cannot add tasks to a {$enq['status']} enquiry");
        }
        EnquiryController::assertApproved($enquiryId, 'tasks');
        $data = Validator::validate($req->all(), self::RULES);
        $id = Database::transaction(fn() => self::createTask($enquiryId, $data, $req->userId()));
        Response::created($this->find($id));
    }

    /** Shared by EnquiryController when a task is created together with the enquiry. */
    public static function createTask(int $enquiryId, array $data, int $by): int
    {
        $data['enquiry_id'] = $enquiryId;
        $data['created_by'] = $by ?: null;
        $data['priority'] ??= 'Medium';
        $data['status'] = strtotime($data['deadline']) < time() ? 'Overdue' : 'Pending';
        $id = Database::insert('tasks', $data);
        $code = Database::scalar('SELECT enquiry_code FROM enquiries WHERE enquiry_id = ?', [$enquiryId]);
        HistoryService::log($enquiryId, 'Task Created', "Task \"{$data['title']}\" due " . date('d M Y H:i', strtotime($data['deadline'])), $by);

        if (!empty($data['assigned_employee_id'])) {
            $emp = (int) $data['assigned_employee_id'];
            if ($emp !== $by) {
                NotificationService::notify($emp, 'Assignment', "New task · $code", $data['title'], $enquiryId, $id);
            }
            // Due-date reminder 2 hours before the deadline (if that is still in the future)
            $remindAt = strtotime($data['deadline']) - 7200;
            if ($remindAt > time()) {
                Database::insert('reminders', [
                    'enquiry_id' => $enquiryId, 'task_id' => $id, 'employee_id' => $emp, 'reminder_type' => 'Due Date',
                    'remind_at' => date('Y-m-d H:i:s', $remindAt), 'message' => "Task \"{$data['title']}\" ($code) is due in 2 hours",
                ]);
            }
            if (!empty($data['follow_up_at'])) {
                Database::insert('reminders', [
                    'enquiry_id' => $enquiryId, 'task_id' => $id, 'employee_id' => $emp, 'reminder_type' => 'Follow-up',
                    'remind_at' => $data['follow_up_at'], 'message' => "Follow up on task \"{$data['title']}\" ($code)",
                ]);
            }
        }
        // Moving an enquiry into work once a task exists
        Database::exec("UPDATE enquiries SET status = 'In Progress' WHERE enquiry_id = ? AND status IN ('New','Assigned')", [$enquiryId]);
        return $id;
    }

    /** PUT /api/tasks/{id} — edit details (title, deadline, assignee...) */
    public function update(Request $req): void
    {
        $id = $req->param('id');
        $old = $this->find($id);
        $req->requireOwner('tasks', $old['created_by']);
        $data = Validator::validate($req->all(), self::RULES, true);
        if (isset($data['deadline']) && $old['status'] === 'Overdue' && strtotime($data['deadline']) > time()) {
            $data['status'] = 'Pending';           // deadline extended
            $data['overdue_notified_at'] = null;
        }
        Database::update('tasks', $data, 'task_id', $id);
        if (isset($data['assigned_employee_id']) && (int) $data['assigned_employee_id'] !== (int) $old['assigned_employee_id'] && $data['assigned_employee_id'] !== $req->userId()) {
            NotificationService::notify((int) $data['assigned_employee_id'], 'Assignment', "Task assigned · {$old['enquiry_code']}", $old['title'], (int) $old['enquiry_id'], $id);
        }
        HistoryService::log((int) $old['enquiry_id'], 'Task Updated', "Task \"{$old['title']}\" updated", $req->userId());
        Response::json($this->find($id));
    }

    /** PATCH /api/tasks/{id}/progress  { progress, status, notes, work_performed } */
    public function progress(Request $req): void
    {
        $id = $req->param('id');
        $old = $this->find($id);
        if (!$req->owns($old['created_by'], $old['assigned_employee_id'])) {
            throw new HttpException(403, 'Only the person this task is assigned to (or who created it) can update its progress');
        }
        $data = Validator::validate($req->all(), [
            'progress'       => 'int|between:0,100',
            'status'         => 'in:Pending,In Progress,Completed,Cancelled',
            'notes'          => 'string',
            'work_performed' => 'string',
        ], true);

        if (($data['status'] ?? null) === 'Completed' || ($data['progress'] ?? 0) === 100) {
            if (empty($data['work_performed']) && empty($old['work_performed'])) {
                throw new HttpException(422, 'Please record the work performed before completing the task', ['work_performed' => 'Work performed is required']);
            }
            $data['status'] = 'Completed';
            $data['progress'] = 100;
            $data['completed_at'] = date('Y-m-d H:i:s');
        } elseif (isset($data['status']) && $old['status'] === 'Overdue' && $data['status'] !== 'Cancelled' && strtotime($old['deadline']) < time()) {
            $data['status'] = 'Overdue';           // stays overdue until done or deadline moved
        } elseif (!isset($data['status']) && ($data['progress'] ?? 0) > 0 && $old['status'] === 'Pending') {
            $data['status'] = 'In Progress';
        }

        Database::update('tasks', $data, 'task_id', $id);
        if (in_array($data['status'] ?? '', ['Completed', 'Cancelled'], true)) {
            Database::exec("UPDATE reminders SET status = 'Dismissed' WHERE task_id = ? AND status = 'Scheduled'", [$id]);
        }
        $msg = sprintf('Task "%s": %s, %d%%%s', $old['title'], $data['status'] ?? $old['status'], $data['progress'] ?? $old['progress'],
            !empty($data['work_performed']) ? ' — ' . $data['work_performed'] : '');
        HistoryService::log((int) $old['enquiry_id'], 'Task Progress', $msg, $req->userId());
        Response::json($this->find($id));
    }

    /** DELETE /api/tasks/{id}  (Super Admin) */
    public function destroy(Request $req): void
    {
        $t = $this->find($req->param('id'));
        Database::exec('DELETE FROM tasks WHERE task_id = ?', [$t['task_id']]);
        HistoryService::log((int) $t['enquiry_id'], 'Task Deleted', "Task \"{$t['title']}\" deleted", $req->userId());
        Response::message('Task deleted');
    }

    private function find(int $id): array
    {
        return Database::one(self::SELECT . ' WHERE t.task_id = ?', [$id]) ?? throw HttpException::notFound('Task');
    }
}
