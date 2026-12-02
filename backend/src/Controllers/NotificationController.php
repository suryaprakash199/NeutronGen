<?php
declare(strict_types=1);

namespace App\Controllers;

use App\Core\{Database, HttpException, Request, Response};
use App\Services\ReminderService;

final class NotificationController
{
    /** GET /api/notifications?unread=1&limit=50  -> { unread_count, data } */
    public function index(Request $req): void
    {
        ReminderService::processIfStale();
        $where = 'n.employee_id = :me' . ($req->query('unread') ? ' AND n.is_read = 0' : '');
        $limit = min(200, max(1, (int) $req->query('limit', 50)));
        Response::json([
            'unread_count' => (int) Database::scalar('SELECT COUNT(*) FROM notifications WHERE employee_id = ? AND is_read = 0', [$req->userId()]),
            'data' => Database::all(
                "SELECT n.*, e.enquiry_code FROM notifications n
                   LEFT JOIN enquiries e ON e.enquiry_id = n.enquiry_id
                  WHERE $where ORDER BY n.created_at DESC, n.notification_id DESC LIMIT $limit",
                ['me' => $req->userId()]
            ),
        ]);
    }

    /** PATCH /api/notifications/{id}/read */
    public function markRead(Request $req): void
    {
        $n = Database::exec(
            'UPDATE notifications SET is_read = 1, read_at = COALESCE(read_at, NOW()) WHERE notification_id = ? AND employee_id = ?',
            [$req->param('id'), $req->userId()]
        );
        if (!$n && !Database::scalar('SELECT COUNT(*) FROM notifications WHERE notification_id = ? AND employee_id = ?', [$req->param('id'), $req->userId()])) {
            throw HttpException::notFound('Notification');
        }
        Response::message('Marked as read');
    }

    /** PATCH /api/notifications/read-all */
    public function markAllRead(Request $req): void
    {
        Database::exec('UPDATE notifications SET is_read = 1, read_at = NOW() WHERE employee_id = ? AND is_read = 0', [$req->userId()]);
        Response::message('All notifications marked as read');
    }

    /** POST /api/notifications/process  (Admin/Manager) — run the reminder engine now */
    public function process(Request $req): void
    {
        Response::json(ReminderService::process());
    }
}
