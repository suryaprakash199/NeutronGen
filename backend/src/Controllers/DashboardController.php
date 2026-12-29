<?php
declare(strict_types=1);

namespace App\Controllers;

use App\Core\{Database, Request, Response};
use App\Services\ReminderService;

final class DashboardController
{
    /** Period windows used by the "Today / This Week / This Month / All Time" card selectors. */
    private const PERIODS = [
        'today' => 'CURDATE()',
        'week'  => 'DATE_SUB(CURDATE(), INTERVAL WEEKDAY(CURDATE()) DAY)',
        'month' => "DATE_FORMAT(CURDATE(), '%Y-%m-01')",
        'last_month' => "DATE_FORMAT(DATE_SUB(CURDATE(), INTERVAL 1 MONTH), '%Y-%m-01')",
        'all'   => "'1970-01-01'",
    ];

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
                    SUM(DATE(follow_up_date) = CURDATE() AND status NOT IN ('Completed','Closed')) AS today_followups,
                    SUM(status = 'Awaiting Approval')                                           AS awaiting_approval,
                    SUM(status = 'Declined')                                                    AS declined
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
            'summary'   => $summary,
            'periods'   => $this->periodCounts(),
            'by_category' => Database::all('SELECT category AS label, COUNT(*) AS value FROM enquiries GROUP BY category ORDER BY value DESC'),
            'by_status'   => Database::all("SELECT status AS label, COUNT(*) AS value FROM enquiries GROUP BY status
                                            ORDER BY FIELD(status,'New','Assigned','In Progress','Waiting for Customer','Pending','Completed','Closed')"),
            'trend' => Database::all(
                "SELECT DATE(call_datetime) AS day, COUNT(*) AS received,
                        SUM(status IN ('Completed','Closed')) AS completed
                   FROM enquiries WHERE call_datetime >= DATE_SUB(CURDATE(), INTERVAL 29 DAY)
                  GROUP BY DATE(call_datetime) ORDER BY day"),
            'trend_monthly' => Database::all(
                "SELECT DATE_FORMAT(call_datetime, '%Y-%m') AS month, COUNT(*) AS received,
                        SUM(status IN ('Completed','Closed')) AS completed
                   FROM enquiries
                  WHERE call_datetime >= DATE_SUB(DATE_FORMAT(CURDATE(), '%Y-%m-01'), INTERVAL 5 MONTH)
                  GROUP BY DATE_FORMAT(call_datetime, '%Y-%m') ORDER BY month"),
            'activities' => Database::all(
                "SELECT h.history_id, h.action, h.details, h.new_status, h.changed_at, h.enquiry_id,
                        e.enquiry_code, c.customer_name, emp.full_name AS actor
                   FROM enquiry_history h
                   JOIN enquiries e ON e.enquiry_id = h.enquiry_id
                   JOIN customers c ON c.customer_id = e.customer_id
                   LEFT JOIN employees emp ON emp.employee_id = h.changed_by
                  ORDER BY h.changed_at DESC, h.history_id DESC LIMIT 5"),
            'open_tasks' => Database::all(
                "SELECT t.task_id, t.title, t.deadline, t.priority, t.status, t.progress, t.enquiry_id,
                        e.enquiry_code, c.customer_name, emp.full_name AS assigned_employee,
                        CASE WHEN t.deadline < NOW() THEN 1 ELSE 0 END AS is_overdue
                   FROM tasks t JOIN enquiries e ON e.enquiry_id = t.enquiry_id
                   JOIN customers c ON c.customer_id = e.customer_id
                   LEFT JOIN employees emp ON emp.employee_id = t.assigned_employee_id
                  WHERE t.status IN ('Pending','In Progress','Overdue')
                  ORDER BY (t.assigned_employee_id = ?) DESC, (t.deadline < NOW()) DESC,
                           FIELD(t.priority,'Urgent','High','Medium','Low'), t.deadline
                  LIMIT 6", [$req->userId()]),
            'followups' => Database::all(
                "SELECT e.enquiry_id, e.enquiry_code, e.follow_up_date, e.reason_for_call, e.priority, e.category,
                        c.customer_name, c.phone_number, emp.full_name AS assigned_employee
                   FROM enquiries e JOIN customers c ON c.customer_id = e.customer_id
                   LEFT JOIN employees emp ON emp.employee_id = e.assigned_employee_id
                  WHERE e.follow_up_date >= CURDATE() AND e.status NOT IN ('Completed','Closed')
                  ORDER BY e.follow_up_date LIMIT 4"),
            'reviews' => Database::all(
                "SELECT e.enquiry_id, e.enquiry_code, e.customer_rating, e.customer_feedback, e.closed_at, e.category,
                        c.customer_name, c.company_name, emp.full_name AS assigned_employee
                   FROM enquiries e JOIN customers c ON c.customer_id = e.customer_id
                   LEFT JOIN employees emp ON emp.employee_id = e.assigned_employee_id
                  WHERE e.customer_rating IS NOT NULL
                  ORDER BY e.closed_at DESC LIMIT 3"),
            'rating' => Database::one(
                'SELECT ROUND(AVG(customer_rating), 1) AS average, COUNT(customer_rating) AS count FROM enquiries WHERE customer_rating IS NOT NULL'),
            // kept for API compatibility
            'recent_enquiries' => Database::all(
                "SELECT e.enquiry_id, e.enquiry_code, e.call_datetime, e.category, e.reason_for_call, e.priority, e.status,
                        c.customer_name, c.company_name, emp.full_name AS assigned_employee
                   FROM enquiries e JOIN customers c ON c.customer_id = e.customer_id
                   LEFT JOIN employees emp ON emp.employee_id = e.assigned_employee_id
                  ORDER BY e.call_datetime DESC LIMIT 6"),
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
        ]);
    }

    /**
     * Counts per period for the cards that have a period selector:
     * received enquiries, new customers, completed enquiries, closed with rating.
     */
    private function periodCounts(): array
    {
        $out = [];
        foreach (self::PERIODS as $key => $start) {
            $end = $key === 'last_month' ? "DATE_FORMAT(CURDATE(), '%Y-%m-01')" : 'DATE_ADD(CURDATE(), INTERVAL 1 DAY)';
            $row = Database::one(
                "SELECT
                   (SELECT COUNT(*) FROM enquiries WHERE call_datetime >= $start AND call_datetime < $end) AS received,
                   (SELECT COUNT(*) FROM customers WHERE created_at >= $start AND created_at < $end) AS new_customers,
                   (SELECT COUNT(*) FROM enquiries WHERE actual_completion_date >= $start AND actual_completion_date < $end) AS completed,
                   (SELECT COUNT(*) FROM enquiries WHERE closed_at >= $start AND closed_at < $end) AS closed"
            );
            $out[$key] = array_map('intval', $row ?? []);
        }
        return $out;
    }
}
