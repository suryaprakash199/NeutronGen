<?php
declare(strict_types=1);

namespace App\Controllers;

use App\Core\{Database, Request, Response};
use App\Services\ReminderService;

final class DashboardController
{
    /** GET /api/dashboard */
    public function index(Request $req): void
    {
        ReminderService::processIfStale();

        $s = Database::one(
            "SELECT COUNT(*) AS total_enquiries,
                    SUM(DATE(call_datetime) = CURDATE())                                        AS today_new,
                    SUM(status IN ('New','Assigned','Pending','Waiting for Customer'))          AS pending,
                    SUM(status = 'In Progress')                                                 AS in_progress_enquiries,
                    SUM(status IN ('Completed','Closed'))                                       AS completed,
                    SUM(DATE(follow_up_date) = CURDATE() AND status NOT IN ('Completed','Closed')) AS today_followups
               FROM enquiries"
        );
        $t = Database::one(
            "SELECT SUM(status = 'In Progress') AS in_progress_tasks,
                    SUM(status = 'Overdue' OR (status IN ('Pending','In Progress') AND deadline < NOW())) AS overdue_tasks
               FROM tasks"
        );
        $summary = array_map('intval', array_merge($s ?? [], $t ?? [])) + [
            'upcoming_reminders' => (int) Database::scalar("SELECT COUNT(*) FROM reminders WHERE status = 'Scheduled' AND remind_at <= DATE_ADD(NOW(), INTERVAL 7 DAY)"),
            'total_customers'    => (int) Database::scalar('SELECT COUNT(*) FROM customers'),
        ];

        Response::json([
            'summary' => $summary,
            'by_category' => Database::all('SELECT category AS label, COUNT(*) AS value FROM enquiries GROUP BY category ORDER BY value DESC'),
            'by_status'   => Database::all("SELECT status AS label, COUNT(*) AS value FROM enquiries GROUP BY status
                                            ORDER BY FIELD(status,'New','Assigned','In Progress','Waiting for Customer','Pending','Completed','Closed')"),
            'trend' => Database::all(
                "SELECT DATE(call_datetime) AS day, COUNT(*) AS received,
                        SUM(status IN ('Completed','Closed')) AS completed
                   FROM enquiries WHERE call_datetime >= DATE_SUB(CURDATE(), INTERVAL 13 DAY)
                  GROUP BY DATE(call_datetime) ORDER BY day"),
            'recent_enquiries' => Database::all(
                "SELECT e.enquiry_id, e.enquiry_code, e.call_datetime, e.category, e.reason_for_call, e.priority, e.status,
                        c.customer_name, c.company_name, emp.full_name AS assigned_employee
                   FROM enquiries e JOIN customers c ON c.customer_id = e.customer_id
                   LEFT JOIN employees emp ON emp.employee_id = e.assigned_employee_id
                  ORDER BY e.call_datetime DESC LIMIT 6"),
            'todays_followups' => Database::all(
                "SELECT e.enquiry_id, e.enquiry_code, e.follow_up_date, e.reason_for_call, e.priority, c.customer_name, c.phone_number,
                        emp.full_name AS assigned_employee
                   FROM enquiries e JOIN customers c ON c.customer_id = e.customer_id
                   LEFT JOIN employees emp ON emp.employee_id = e.assigned_employee_id
                  WHERE DATE(e.follow_up_date) = CURDATE() AND e.status NOT IN ('Completed','Closed')
                  ORDER BY e.follow_up_date"),
            'upcoming_reminders' => Database::all(
                "SELECT r.reminder_id, r.reminder_type, r.remind_at, r.message, r.enquiry_id, e.enquiry_code, emp.full_name AS employee_name
                   FROM reminders r JOIN employees emp ON emp.employee_id = r.employee_id
                   LEFT JOIN enquiries e ON e.enquiry_id = r.enquiry_id
                  WHERE r.status = 'Scheduled' ORDER BY r.remind_at LIMIT 6"),
            'overdue_tasks' => Database::all(
                "SELECT t.task_id, t.title, t.deadline, t.priority, t.enquiry_id, e.enquiry_code, c.customer_name, emp.full_name AS assigned_employee,
                        TIMESTAMPDIFF(HOUR, t.deadline, NOW()) AS hours_overdue
                   FROM tasks t JOIN enquiries e ON e.enquiry_id = t.enquiry_id
                   JOIN customers c ON c.customer_id = e.customer_id
                   LEFT JOIN employees emp ON emp.employee_id = t.assigned_employee_id
                  WHERE t.status = 'Overdue' OR (t.status IN ('Pending','In Progress') AND t.deadline < NOW())
                  ORDER BY t.deadline LIMIT 8"),
            'my_tasks' => Database::all(
                "SELECT t.task_id, t.title, t.deadline, t.priority, t.status, t.progress, t.enquiry_id, e.enquiry_code
                   FROM tasks t JOIN enquiries e ON e.enquiry_id = t.enquiry_id
                  WHERE t.assigned_employee_id = ? AND t.status IN ('Pending','In Progress','Overdue')
                  ORDER BY t.deadline LIMIT 6", [$req->userId()]),
        ]);
    }
}
