<?php
declare(strict_types=1);

namespace App\Controllers;

use App\Core\{Database, HttpException, Request, Response, Validator};
use App\Services\{FileStorage, NotificationService, XlsxWriter};

/**
 * Daily work updates. Employees post several updates a day; managers (and the author) can reply.
 * Staff see only their own updates; Admin/Manager see everyone's.
 * An update can be edited on the day it was posted, and cannot be deleted.
 */
final class DailyUpdateController
{
    private const RULES = [
        'work_date'     => 'date|dateonly',
        'sites_visited' => 'string',
        'work_done'     => 'required|string',
        'issues'        => 'string',
        'plan_tomorrow' => 'string',
    ];

    private const SELECT = "SELECT u.*, e.full_name AS employee_name, e.department, e.role,
               (u.photo_path IS NOT NULL) AS has_photo,
               (DATE(u.created_at) = CURDATE()) AS editable_today
          FROM daily_updates u JOIN employees e ON e.employee_id = u.employee_id";

    private function filters(Request $req): array
    {
        $w = [];
        $p = [];
        if (!$req->isManager()) {
            $w[] = 'u.employee_id = :me';
            $p['me'] = $req->userId();
        } elseif ($v = $req->query('employee_id')) {
            $w[] = 'u.employee_id = :emp';
            $p['emp'] = (int) $v;
        }
        if ($v = $req->query('from')) {
            $w[] = 'u.work_date >= :from';
            $p['from'] = date('Y-m-d', strtotime($v));
        }
        if ($v = $req->query('to')) {
            $w[] = 'u.work_date <= :to';
            $p['to'] = date('Y-m-d', strtotime($v));
        }
        if ($s = $req->query('search')) {
            $w[] = '(u.work_done LIKE :s1 OR u.sites_visited LIKE :s2 OR u.issues LIKE :s3 OR u.plan_tomorrow LIKE :s4)';
            for ($i = 1; $i <= 4; $i++) {
                $p["s$i"] = "%$s%";
            }
        }
        return [$w ? 'WHERE ' . implode(' AND ', $w) : '', $p];
    }

    /** GET /api/daily-updates?employee_id=&from=&to=&search=&page= */
    public function index(Request $req): void
    {
        [$where, $p] = $this->filters($req);
        $page = max(1, (int) $req->query('page', 1));
        $size = min(100, max(5, (int) $req->query('page_size', 20)));
        $total = (int) Database::scalar("SELECT COUNT(*) FROM daily_updates u $where", $p);
        $rows = Database::all(self::SELECT . " $where ORDER BY u.work_date DESC, u.created_at DESC LIMIT $size OFFSET " . (($page - 1) * $size), $p);
        $this->attachReplies($rows, $req);
        $today = Database::scalar('SELECT COUNT(*) FROM daily_updates WHERE employee_id = ? AND work_date = CURDATE()', [$req->userId()]);
        Response::json(['data' => $rows, 'total' => $total, 'page' => $page, 'page_size' => $size, 'posted_today' => (int) $today]);
    }

    /** POST /api/daily-updates  (JSON or multipart with optional `photo`) */
    public function store(Request $req): void
    {
        $data = Validator::validate($req->all(), self::RULES);
        $data['work_date'] ??= date('Y-m-d');
        if ($data['work_date'] > date('Y-m-d')) {
            throw new HttpException(422, 'Please correct the highlighted fields', ['work_date' => "You can't post an update for a future date"]);
        }
        if ($data['work_date'] < date('Y-m-d', strtotime('-7 days'))) {
            throw new HttpException(422, 'Please correct the highlighted fields', ['work_date' => 'Updates can be posted for the last 7 days only']);
        }
        if (!empty($_FILES['photo']) && ($_FILES['photo']['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_NO_FILE) {
            $data['photo_path'] = FileStorage::saveImage('photo', 'daily-updates')['file_path'];
        }
        $data['employee_id'] = $req->userId();
        $id = Database::insert('daily_updates', $data);
        Response::created($this->one($id, $req));
    }

    /** PUT /api/daily-updates/{id}  (author only, on the day it was posted) */
    public function update(Request $req): void
    {
        $u = $this->find($req->param('id'));
        if (!$req->owns($u['employee_id'])) {
            throw new HttpException(403, 'You can only edit your own updates');
        }
        if (!$req->isSuperAdmin() && !(int) $u['editable_today']) {
            throw new HttpException(409, 'Updates can only be edited on the day they were posted');
        }
        $data = Validator::validate($req->all(), self::RULES, true);
        unset($data['work_date']);
        Database::update('daily_updates', $data, 'update_id', (int) $u['update_id']);
        Response::json($this->one((int) $u['update_id'], $req));
    }

    /** DELETE /api/daily-updates/{id}  (Super Admin) */
    public function destroy(Request $req): void
    {
        $u = $this->find($req->param('id'));
        Database::exec('DELETE FROM daily_update_replies WHERE update_id = ?', [$u['update_id']]);
        Database::exec('DELETE FROM daily_updates WHERE update_id = ?', [$u['update_id']]);
        if ($u['photo_path']) {
            FileStorage::delete($u['photo_path']);
        }
        Response::message('Daily update deleted');
    }

    /** POST /api/daily-updates/{id}/replies { comment }  (managers, or the author) */
    public function reply(Request $req): void
    {
        $u = $this->find($req->param('id'));
        $isAuthor = (int) $u['employee_id'] === $req->userId();
        if (!$req->isManager() && !$isAuthor) {
            throw new HttpException(403, 'You cannot reply to this update');
        }
        $data = Validator::validate($req->all(), ['comment' => 'required|string']);
        Database::insert('daily_update_replies', ['update_id' => $u['update_id'], 'employee_id' => $req->userId(), 'comment' => $data['comment']]);

        // Notify the author and everyone else in the thread (not yourself)
        $people = array_map('intval', array_column(Database::all(
            'SELECT DISTINCT employee_id FROM daily_update_replies WHERE update_id = ?', [$u['update_id']]), 'employee_id'));
        $people[] = (int) $u['employee_id'];
        $date = date('d M', strtotime($u['work_date']));
        foreach (array_unique($people) as $pid) {
            if ($pid !== $req->userId()) {
                NotificationService::notify($pid, 'DailyUpdate', "New reply on daily update ($date)",
                    "{$req->user['full_name']}: " . mb_substr($data['comment'], 0, 200), null, null, null,
                    $pid === (int) $u['employee_id'] ? '/daily-work' : "/employees/{$u['employee_id']}");
            }
        }
        Response::created($this->one((int) $u['update_id'], $req));
    }

    /** GET /api/daily-updates/photos/{id} */
    public function photo(Request $req): void
    {
        $u = $this->find($req->param('id'));
        if (!$req->isManager() && (int) $u['employee_id'] !== $req->userId()) {
            throw new HttpException(403, 'You do not have access to this photo');
        }
        if (!$u['photo_path']) {
            throw HttpException::notFound('Photo');
        }
        $ext = strtolower(pathinfo($u['photo_path'], PATHINFO_EXTENSION));
        FileStorage::serve($u['photo_path'], ['png' => 'image/png', 'webp' => 'image/webp'][$ext] ?? 'image/jpeg');
    }

    /** GET /api/daily-updates/export -> .xlsx */
    public function export(Request $req): void
    {
        [$where, $p] = $this->filters($req);
        $rows = Database::all(self::SELECT . " $where ORDER BY u.work_date DESC, e.full_name, u.created_at", $p);
        $ids = array_column($rows, 'update_id');
        $replies = [];
        if ($ids) {
            $in = implode(',', array_map('intval', $ids));
            foreach (Database::all("SELECT r.update_id, r.comment, e.full_name FROM daily_update_replies r JOIN employees e ON e.employee_id = r.employee_id
                                    WHERE r.update_id IN ($in) ORDER BY r.created_at") as $r) {
                $replies[$r['update_id']][] = "{$r['full_name']}: {$r['comment']}";
            }
        }
        $out = array_map(fn($u) => [
            $u['work_date'], $u['employee_name'], $u['department'] ?? '', $u['sites_visited'] ?? '', $u['work_done'],
            $u['issues'] ?? '', $u['plan_tomorrow'] ?? '', implode(' | ', $replies[$u['update_id']] ?? []), $u['created_at'],
        ], $rows);
        XlsxWriter::download('daily-work-' . date('Ymd-His') . '.xlsx', 'Daily work',
            ['Date', 'Employee', 'Department', 'Sites visited', 'Work done', 'Issues', 'Plan for tomorrow', 'Replies', 'Posted at'], $out);
    }

    // ------------------------------------------------------------------

    private function attachReplies(array &$rows, Request $req): void
    {
        $ids = array_map('intval', array_column($rows, 'update_id'));
        $byUpdate = [];
        if ($ids) {
            $in = implode(',', $ids);
            foreach (Database::all("SELECT r.*, e.full_name, e.role FROM daily_update_replies r JOIN employees e ON e.employee_id = r.employee_id
                                    WHERE r.update_id IN ($in) ORDER BY r.created_at, r.reply_id") as $r) {
                $byUpdate[$r['update_id']][] = $r;
            }
        }
        foreach ($rows as &$row) {
            $row['replies'] = $byUpdate[$row['update_id']] ?? [];
            $row['can_edit'] = $req->isSuperAdmin() || ((int) $row['employee_id'] === $req->userId() && (int) $row['editable_today'] === 1);
            $row['can_delete'] = $req->isSuperAdmin();
            $row['can_reply'] = $req->isManager() || (int) $row['employee_id'] === $req->userId();
            unset($row['photo_path']);
        }
    }

    private function one(int $id, Request $req): array
    {
        $rows = [Database::one(self::SELECT . ' WHERE u.update_id = ?', [$id])];
        $this->attachReplies($rows, $req);
        return $rows[0];
    }

    private function find(int $id): array
    {
        return Database::one(self::SELECT . ' WHERE u.update_id = ?', [$id]) ?? throw HttpException::notFound('Daily update');
    }
}
