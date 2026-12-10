<?php
declare(strict_types=1);

namespace App\Controllers;

use App\Core\{Database, HttpException, Request, Response, Validator};

final class EmployeeController
{
    private const RULES = [
        'full_name'  => 'required|string|max:120',
        'email'      => 'required|email|max:150',
        'phone'      => 'phone|max:30',
        'department' => 'string|max:80',
        'role'       => 'required|in:Super Admin,Admin,Manager,Employee',
        'is_active'  => 'bool',
    ];

    /** GET /api/employees?active=1 */
    public function index(Request $req): void
    {
        $sql = "SELECT e.employee_id, e.full_name, e.email, e.phone, e.department, e.role, e.is_active, e.created_at,
                       (SELECT COUNT(*) FROM tasks t WHERE t.assigned_employee_id = e.employee_id
                           AND t.status IN ('Pending','In Progress','Overdue')) AS open_tasks
                  FROM employees e";
        if ($req->query('active')) {
            $sql .= ' WHERE e.is_active = 1';
        }
        Response::json(Database::all($sql . ' ORDER BY e.full_name'));
    }

    /** POST /api/employees  (Super Admin: any role; Admin: Manager/Employee) */
    public function store(Request $req): void
    {
        $data = Validator::validate($req->all(), self::RULES + ['password' => 'required|string|max:100']);
        if (mb_strlen((string) $data['password']) < 8) {
            throw new HttpException(422, 'Please correct the highlighted fields', ['password' => 'Password must be at least 8 characters']);
        }
        $this->assertCanManage($req, $data['role']);
        if (isset($data['is_active']) && !(int) $data['is_active'] && !$req->isSuperAdmin()) {
            unset($data['is_active']);
        }
        $this->ensureUniqueEmail($data['email']);
        $data['password_hash'] = password_hash((string) $data['password'], PASSWORD_DEFAULT);
        unset($data['password']);
        $data['is_active'] ??= 1;
        $id = Database::insert('employees', $data);
        Response::created($this->find($id));
    }

    /** PUT /api/employees/{id}  (Super Admin: anyone; Admin: Managers/Employees; only Super Admin (de)activates) */
    public function update(Request $req): void
    {
        $id = $req->param('id');
        $old = $this->find($id);
        $data = Validator::validate($req->all(), self::RULES + ['password' => 'string|max:100'], true);
        $this->assertCanManage($req, $old['role']);
        if (isset($data['role'])) {
            $this->assertCanManage($req, $data['role']);
        }
        if (isset($data['is_active']) && (int) $data['is_active'] !== (int) $old['is_active'] && !$req->isSuperAdmin()) {
            throw new HttpException(403, 'Only the Super Admin can activate or deactivate users');
        }
        // Never lock everyone out: keep at least one active Super Admin
        $losesSuper = $old['role'] === 'Super Admin' && (($data['role'] ?? 'Super Admin') !== 'Super Admin' || (isset($data['is_active']) && !(int) $data['is_active']));
        if ($losesSuper && (int) Database::scalar("SELECT COUNT(*) FROM employees WHERE role = 'Super Admin' AND is_active = 1 AND employee_id <> ?", [$id]) === 0) {
            throw new HttpException(409, 'There must always be at least one active Super Admin');
        }
        if (isset($data['email'])) {
            $this->ensureUniqueEmail($data['email'], $id);
        }
        if (!empty($data['password'])) {
            $data['password_hash'] = password_hash((string) $data['password'], PASSWORD_DEFAULT);
        }
        unset($data['password']);
        Database::update('employees', $data, 'employee_id', $id);
        Response::json($this->find($id));
    }

    /**
     * Super Admin manages every user; Admin manages Managers and Employees only.
     */
    private function assertCanManage(Request $req, string $role): void
    {
        if ($req->isSuperAdmin()) {
            return;
        }
        if (!$req->isAdmin() || in_array($role, ['Super Admin', 'Admin'], true)) {
            throw new HttpException(403, 'Only the Super Admin can add or change Super Admin and Admin users');
        }
    }

    /** GET /api/employees/{id}/profile  (the employee themself, or Admin/Manager) */
    public function profile(Request $req): void
    {
        $id = $req->param('id');
        if (!$req->isManager() && $id !== $req->userId()) {
            throw new HttpException(403, 'You can only view your own work profile');
        }
        $e = $this->find($id);
        $e['stats'] = array_map('intval', Database::one(
            "SELECT
               (SELECT COUNT(*) FROM daily_updates WHERE employee_id = :a AND work_date >= DATE_FORMAT(CURDATE(), '%Y-%m-01')) AS updates_this_month,
               (SELECT COUNT(DISTINCT work_date) FROM daily_updates WHERE employee_id = :b AND work_date >= DATE_FORMAT(CURDATE(), '%Y-%m-01')) AS days_reported_this_month,
               (SELECT COUNT(*) FROM daily_updates WHERE employee_id = :c AND work_date = CURDATE()) AS updates_today,
               (SELECT COUNT(*) FROM job_cards WHERE assigned_employee_id = :d AND status IN ('Open','In Progress')) AS job_cards_open,
               (SELECT COUNT(*) FROM job_cards WHERE assigned_employee_id = :e AND status = 'Completed') AS job_cards_awaiting_approval,
               (SELECT COUNT(*) FROM job_cards WHERE assigned_employee_id = :f AND status IN ('Completed','Approved')
                   AND completed_at >= DATE_FORMAT(CURDATE(), '%Y-%m-01')) AS job_cards_done_this_month,
               (SELECT COUNT(*) FROM tasks WHERE assigned_employee_id = :g AND status IN ('Pending','In Progress','Overdue')) AS tasks_open,
               (SELECT COUNT(*) FROM tasks WHERE assigned_employee_id = :h AND (status = 'Overdue' OR (status IN ('Pending','In Progress') AND deadline < NOW()))) AS tasks_overdue",
            ['a' => $id, 'b' => $id, 'c' => $id, 'd' => $id, 'e' => $id, 'f' => $id, 'g' => $id, 'h' => $id]) ?? []);
        $e['last_update_at'] = Database::scalar('SELECT MAX(created_at) FROM daily_updates WHERE employee_id = ?', [$id]) ?: null;
        Response::json($e);
    }

    private function find(int $id): array
    {
        $e = Database::one('SELECT employee_id, full_name, email, phone, department, role, is_active, created_at FROM employees WHERE employee_id = ?', [$id]);
        return $e ?? throw HttpException::notFound('Employee');
    }

    private function ensureUniqueEmail(string $email, int $exceptId = 0): void
    {
        if (Database::scalar('SELECT COUNT(*) FROM employees WHERE email = ? AND employee_id <> ?', [$email, $exceptId])) {
            throw new HttpException(409, 'An employee with this email already exists', ['email' => 'Email already in use']);
        }
    }
}
