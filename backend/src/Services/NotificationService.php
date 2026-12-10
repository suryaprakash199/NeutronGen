<?php
declare(strict_types=1);

namespace App\Services;

use App\Core\Database;

/** Creates in-app notifications (and optionally e-mails them). */
final class NotificationService
{
    public static function notify(
        int $employeeId,
        string $type,
        string $title,
        string $message,
        ?int $enquiryId = null,
        ?int $taskId = null,
        ?int $reminderId = null,
        ?string $link = null
    ): int {
        $emailSent = 0;
        if (MailService::enabled()) {
            $email = Database::scalar('SELECT email FROM employees WHERE employee_id = ?', [$employeeId]);
            $emailSent = MailService::send((string) $email, $title, $message) ? 1 : 0;
        }
        return Database::insert('notifications', [
            'employee_id' => $employeeId,
            'enquiry_id'  => $enquiryId,
            'task_id'     => $taskId,
            'reminder_id' => $reminderId,
            'link'        => $link,
            'type'        => $type,
            'title'       => mb_substr($title, 0, 150),
            'message'     => mb_substr($message, 0, 500),
            'email_sent'  => $emailSent,
        ]);
    }

    /** Notify every active Admin/Manager (e.g. on closure or escalation). */
    public static function notifyManagers(string $type, string $title, string $message, ?int $enquiryId = null, ?int $exceptId = null, ?string $link = null): void
    {
        $ids = Database::all("SELECT employee_id FROM employees WHERE is_active = 1 AND role IN ('Super Admin','Admin','Manager')");
        foreach ($ids as $row) {
            if ((int) $row['employee_id'] !== $exceptId) {
                self::notify((int) $row['employee_id'], $type, $title, $message, $enquiryId, null, null, $link);
            }
        }
    }
}
