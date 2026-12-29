<?php
declare(strict_types=1);

namespace App\Controllers;

use App\Core\{Database, Request, Response};

/**
 * Service status overview: open enquiries counted by stage, with how many days each has been in its stage.
 * Managers see everything; an engineer sees only the enquiries assigned to them.
 */
final class ServiceStatusController
{
    /** Days in a stage after which it shows red ("over") */
    public const LATE_DAYS = 3;

    private const STAGES = [
        ['key' => 'awaiting',    'label' => 'Awaiting approval',      'status' => 'Awaiting Approval',    'manager' => true],
        ['key' => 'approved',    'label' => 'Approved, not assigned', 'status' => 'New',                  'manager' => true],
        ['key' => 'assigned',    'label' => 'Assigned',               'status' => 'Assigned',             'manager' => false],
        ['key' => 'in_progress', 'label' => 'In progress',            'status' => 'In Progress',          'manager' => false],
        ['key' => 'waiting',     'label' => 'Waiting for customer',   'status' => 'Waiting for Customer', 'manager' => false],
        ['key' => 'pending',     'label' => 'Pending',                'status' => 'Pending',              'manager' => false],
    ];

    /** GET /api/service-status */
    public function index(Request $req): void
    {
        $manager = $req->isManager();
        $stages = array_values(array_filter(self::STAGES, fn($s) => $manager || !$s['manager']));
        $statuses = array_column($stages, 'status');
        $in = implode(',', array_fill(0, count($statuses), '?'));
        $params = $statuses;
        $mine = '';
        if (!$manager) {
            // Their own: assigned to them, or they have a task on it
            $mine = ' AND (e.assigned_employee_id = ? OR EXISTS (SELECT 1 FROM tasks t WHERE t.enquiry_id = e.enquiry_id AND t.assigned_employee_id = ?))';
            $params[] = $req->userId();
            $params[] = $req->userId();
        }
        // In this stage since: the last time the enquiry moved into its current status (or when it was logged)
        $rows = Database::all(
            "SELECT e.enquiry_id, e.enquiry_code, e.status, e.category, e.priority, e.reason_for_call, e.follow_up_date,
                    COALESCE(c.company_name, c.customer_name) AS customer, c.phone_number,
                    emp.full_name AS engineer,
                    COALESCE((SELECT MAX(h.changed_at) FROM enquiry_history h WHERE h.enquiry_id = e.enquiry_id AND h.new_status = e.status),
                             e.created_at, e.call_datetime) AS stage_since
               FROM enquiries e
               JOIN customers c ON c.customer_id = e.customer_id
               LEFT JOIN employees emp ON emp.employee_id = e.assigned_employee_id
              WHERE e.status IN ($in)$mine
              ORDER BY stage_since ASC
              LIMIT 1000", $params);
        $now = time();
        foreach ($rows as &$r) {
            $r['days'] = max(0, intdiv($now - strtotime((string) $r['stage_since']), 86400));
            $r['stage'] = self::keyOf($r['status']);
        }
        unset($r);
        $out = [];
        foreach ($stages as $s) {
            $list = array_filter($rows, fn($r) => $r['status'] === $s['status']);
            $out[] = ['key' => $s['key'], 'label' => $s['label'], 'status' => $s['status'], 'count' => count($list),
                'late' => count(array_filter($list, fn($r) => $r['days'] > self::LATE_DAYS))];
        }
        Response::json(['stages' => $out, 'rows' => $rows, 'late_days' => self::LATE_DAYS, 'scope' => $manager ? 'all' : 'mine']);
    }

    private static function keyOf(string $status): string
    {
        foreach (self::STAGES as $s) {
            if ($s['status'] === $status) {
                return $s['key'];
            }
        }
        return '';
    }
}
