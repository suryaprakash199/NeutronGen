<?php
declare(strict_types=1);

namespace App\Controllers;

use App\Core\{Database, HttpException, Request, Response, Validator};

final class ReminderController
{
    private const SELECT = "SELECT r.*, emp.full_name AS employee_name, e.enquiry_code, c.customer_name, t.title AS task_title
          FROM reminders r
          JOIN employees emp ON emp.employee_id = r.employee_id
          LEFT JOIN enquiries e ON e.enquiry_id = r.enquiry_id
          LEFT JOIN customers c ON c.customer_id = e.customer_id
          LEFT JOIN tasks t ON t.task_id = r.task_id";

    /** GET /api/reminders?scope=upcoming|today|history&mine=1 */
    public function index(Request $req): void
    {
        $w = [];
        $p = [];
        match ($req->query('scope', 'upcoming')) {
            'today'   => $w[] = "r.status = 'Scheduled' AND DATE(r.remind_at) = CURDATE()",
            'history' => $w[] = "r.status <> 'Scheduled'",
            default   => $w[] = "r.status = 'Scheduled'",
        };
        if ($req->query('mine')) {
            $w[] = 'r.employee_id = :me';
            $p['me'] = $req->userId();
        }
        $order = $req->query('scope') === 'history' ? 'COALESCE(r.sent_at, r.remind_at) DESC' : 'r.remind_at ASC';
        Response::json(Database::all(self::SELECT . ' WHERE ' . implode(' AND ', $w) . " ORDER BY $order LIMIT 200", $p));
    }

    /** POST /api/reminders  { enquiry_id?, task_id?, employee_id?, remind_at, message, reminder_type? } */
    public function store(Request $req): void
    {
        $data = Validator::validate($req->all(), [
            'enquiry_id'    => 'int',
            'task_id'       => 'int',
            'employee_id'   => 'int',
            'reminder_type' => 'in:Follow-up,Due Date,Custom',
            'remind_at'     => 'required|date',
            'message'       => 'required|string|max:255',
        ]);
        $data['employee_id'] ??= $req->userId();
        $data['reminder_type'] ??= 'Custom';
        if (!empty($data['task_id']) && empty($data['enquiry_id'])) {
            $data['enquiry_id'] = (int) Database::scalar('SELECT enquiry_id FROM tasks WHERE task_id = ?', [$data['task_id']]) ?: null;
        }
        $id = Database::insert('reminders', $data);
        Response::created(Database::one(self::SELECT . ' WHERE r.reminder_id = ?', [$id]));
    }

    /** PATCH /api/reminders/{id}/dismiss */
    public function dismiss(Request $req): void
    {
        $id = $req->param('id');
        if (!Database::exec("UPDATE reminders SET status = 'Dismissed' WHERE reminder_id = ? AND status = 'Scheduled'", [$id])) {
            throw new HttpException(404, 'Scheduled reminder not found');
        }
        Response::message('Reminder dismissed');
    }
}
