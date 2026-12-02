<?php
declare(strict_types=1);

namespace App\Services;

use App\Core\Database;

/**
 * The reminder engine. Run it every few minutes (cron/process_reminders.php) —
 * it is also triggered lightly on dashboard/notification requests so the app
 * works even before cron is configured.
 *
 *  1. Fires due reminders -> in-app notification, reminder marked Sent.
 *  2. Sends "due soon" alerts for tasks due in the next 24 h (once per task).
 *  3. Marks tasks past their deadline as Overdue (never closes them) and
 *     notifies the assignee + managers once.
 */
final class ReminderService
{
    public static function process(): array
    {
        $fired = self::fireDueReminders();
        $dueSoon = self::dueSoonAlerts();
        $overdue = self::flagOverdueTasks();
        return ['reminders_sent' => $fired, 'due_soon_alerts' => $dueSoon, 'tasks_marked_overdue' => $overdue];
    }

    /** Throttled variant for use inside web requests (max once per minute). */
    public static function processIfStale(): void
    {
        $flag = sys_get_temp_dir() . '/neutrongen_reminders.last';
        if (is_file($flag) && time() - (int) @file_get_contents($flag) < 60) {
            return;
        }
        @file_put_contents($flag, (string) time());
        self::process();
    }

    private static function fireDueReminders(): int
    {
        $due = Database::all(
            "SELECT r.*, e.enquiry_code
               FROM reminders r LEFT JOIN enquiries e ON e.enquiry_id = r.enquiry_id
              WHERE r.status = 'Scheduled' AND r.remind_at <= NOW()"
        );
        foreach ($due as $r) {
            $type = $r['reminder_type'] === 'Follow-up' ? 'Follow-up' : 'Reminder';
            $title = ($r['reminder_type'] === 'Follow-up' ? 'Follow-up due' : 'Reminder')
                . ($r['enquiry_code'] ? ' · ' . $r['enquiry_code'] : '');
            NotificationService::notify(
                (int) $r['employee_id'], $type, $title, $r['message'],
                $r['enquiry_id'] ? (int) $r['enquiry_id'] : null,
                $r['task_id'] ? (int) $r['task_id'] : null,
                (int) $r['reminder_id']
            );
            Database::exec("UPDATE reminders SET status = 'Sent', sent_at = NOW() WHERE reminder_id = ?", [$r['reminder_id']]);
        }
        return count($due);
    }

    private static function dueSoonAlerts(): int
    {
        $tasks = Database::all(
            "SELECT t.task_id, t.title, t.deadline, t.enquiry_id, t.assigned_employee_id
               FROM tasks t
              WHERE t.status IN ('Pending','In Progress')
                AND t.assigned_employee_id IS NOT NULL
                AND t.deadline BETWEEN NOW() AND DATE_ADD(NOW(), INTERVAL 24 HOUR)
                AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.task_id = t.task_id AND n.type = 'Due')"
        );
        foreach ($tasks as $t) {
            NotificationService::notify(
                (int) $t['assigned_employee_id'], 'Due', 'Task due soon',
                sprintf('"%s" is due on %s.', $t['title'], date('d M Y H:i', strtotime($t['deadline']))),
                (int) $t['enquiry_id'], (int) $t['task_id']
            );
        }
        return count($tasks);
    }

    private static function flagOverdueTasks(): int
    {
        $tasks = Database::all(
            "SELECT t.task_id, t.title, t.deadline, t.enquiry_id, t.assigned_employee_id, e.enquiry_code
               FROM tasks t JOIN enquiries e ON e.enquiry_id = t.enquiry_id
              WHERE t.status IN ('Pending','In Progress') AND t.deadline < NOW()"
        );
        foreach ($tasks as $t) {
            Database::exec(
                "UPDATE tasks SET status = 'Overdue', overdue_notified_at = NOW() WHERE task_id = ?",
                [$t['task_id']]
            );
            $msg = sprintf('Task "%s" (%s) missed its deadline of %s and is still incomplete.',
                $t['title'], $t['enquiry_code'], date('d M Y H:i', strtotime($t['deadline'])));
            if ($t['assigned_employee_id']) {
                NotificationService::notify((int) $t['assigned_employee_id'], 'Overdue', 'Task overdue', $msg,
                    (int) $t['enquiry_id'], (int) $t['task_id']);
            }
            NotificationService::notifyManagers('Overdue', 'Overdue task · ' . $t['enquiry_code'], $msg,
                (int) $t['enquiry_id'], $t['assigned_employee_id'] ? (int) $t['assigned_employee_id'] : null);
            HistoryService::log((int) $t['enquiry_id'], 'Task Overdue', $msg);
        }
        return count($tasks);
    }
}
