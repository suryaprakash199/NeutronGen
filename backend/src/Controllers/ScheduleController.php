<?php
declare(strict_types=1);

namespace App\Controllers;

use App\Core\{Database, HttpException, Request, Response};

/**
 * Calendar of what is planned (Managers, Admin and Super Admin):
 * contract service visits (done visits on the day they were done), enquiry follow-ups and task deadlines.
 */
final class ScheduleController
{
    /** GET /api/schedule?from=2027-01-01&to=2027-02-07&types=visit,followup,task */
    public function index(Request $req): void
    {
        $from = (string) $req->query('from', '');
        $to = (string) $req->query('to', '');
        if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $from) || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $to) || $to < $from) {
            throw new HttpException(422, 'Give a valid from and to date (YYYY-MM-DD)');
        }
        if ((strtotime($to) - strtotime($from)) / 86400 > 62) {
            throw new HttpException(422, 'Ask for at most 62 days at a time');
        }
        $types = array_intersect(explode(',', (string) $req->query('types', 'visit,followup,task')), ['visit', 'followup', 'task']);
        $events = [];

        if (in_array('visit', $types, true)) {
            $rows = Database::all(
                "SELECT v.visit_id, v.visit_no, v.planned_date, v.done_date, v.status, v.enquiry_id, c.contract_id, c.contract_no, c.end_date,
                        COALESCE(cu.company_name, cu.customer_name) AS customer, g.generator_name,
                        (SELECT COUNT(*) FROM contract_visits x WHERE x.contract_id = c.contract_id) AS visit_count,
                        (SELECT GROUP_CONCAT(DISTINCT e.full_name SEPARATOR ', ') FROM job_cards j JOIN employees e ON e.employee_id = j.assigned_employee_id
                          WHERE j.contract_visit_id = v.visit_id) AS engineers
                   FROM contract_visits v JOIN contracts c ON c.contract_id = v.contract_id JOIN customers cu ON cu.customer_id = c.customer_id
                   LEFT JOIN customer_generators g ON g.generator_id = c.generator_id
                  WHERE v.status <> 'Skipped' AND c.status <> 'Cancelled'
                    AND COALESCE(IF(v.status = 'Done', v.done_date, NULL), v.planned_date) BETWEEN :f AND :t",
                ['f' => $from, 't' => $to]);
            $today = date('Y-m-d');
            foreach ($rows as $r) {
                $done = $r['status'] === 'Done';
                $state = $done ? 'done' : ($r['planned_date'] < $today ? 'overdue' : strtolower($r['status']));
                $events[] = [
                    'type' => 'visit', 'id' => (int) $r['visit_id'],
                    'date' => $done && $r['done_date'] ? $r['done_date'] : $r['planned_date'], 'time' => null,
                    'title' => $r['customer'] . ' · ' . ($r['generator_name'] ?? 'generator') . ' · ' . $r['visit_no'] . '/' . $r['visit_count'],
                    'sub' => $r['contract_no'] . ($done ? ' · done' : ' · planned ' . date('d M', strtotime($r['planned_date'])))
                        . ($r['engineers'] ? ' · ' . $r['engineers'] : '')
                        . (!$done && $r['planned_date'] > $r['end_date'] ? ' · after contract end' : ''),
                    'state' => $state,
                    'link' => '/contracts/' . $r['contract_id'],
                ];
            }
        }

        if (in_array('followup', $types, true)) {
            $rows = Database::all(
                "SELECT e.enquiry_id, e.enquiry_code, e.follow_up_date, e.category, e.reason_for_call, c.customer_name, em.full_name AS assigned
                   FROM enquiries e JOIN customers c ON c.customer_id = e.customer_id LEFT JOIN employees em ON em.employee_id = e.assigned_employee_id
                  WHERE e.follow_up_date IS NOT NULL AND DATE(e.follow_up_date) BETWEEN :f AND :t AND e.status NOT IN ('Completed','Closed')",
                ['f' => $from, 't' => $to]);
            foreach ($rows as $r) {
                $events[] = [
                    'type' => 'followup', 'id' => (int) $r['enquiry_id'],
                    'date' => substr($r['follow_up_date'], 0, 10), 'time' => substr($r['follow_up_date'], 11, 5),
                    'title' => 'Follow-up · ' . $r['customer_name'],
                    'sub' => $r['enquiry_code'] . ' · ' . $r['category'] . ($r['assigned'] ? ' · ' . $r['assigned'] : ''),
                    'state' => $r['follow_up_date'] < date('Y-m-d H:i:s') ? 'overdue' : 'planned',
                    'link' => '/enquiries/' . $r['enquiry_id'],
                ];
            }
        }

        if (in_array('task', $types, true)) {
            $rows = Database::all(
                "SELECT t.task_id, t.title, t.deadline, t.status, t.enquiry_id, e.enquiry_code, em.full_name AS assigned
                   FROM tasks t JOIN enquiries e ON e.enquiry_id = t.enquiry_id LEFT JOIN employees em ON em.employee_id = t.assigned_employee_id
                  WHERE DATE(t.deadline) BETWEEN :f AND :t AND t.status NOT IN ('Completed','Cancelled')",
                ['f' => $from, 't' => $to]);
            foreach ($rows as $r) {
                $events[] = [
                    'type' => 'task', 'id' => (int) $r['task_id'],
                    'date' => substr($r['deadline'], 0, 10), 'time' => substr($r['deadline'], 11, 5),
                    'title' => 'Task · ' . $r['title'],
                    'sub' => $r['enquiry_code'] . ($r['assigned'] ? ' · ' . $r['assigned'] : ' · unassigned'),
                    'state' => $r['status'] === 'Overdue' || $r['deadline'] < date('Y-m-d H:i:s') ? 'overdue' : 'planned',
                    'link' => '/enquiries/' . $r['enquiry_id'],
                ];
            }
        }

        $order = ['visit' => 0, 'followup' => 1, 'task' => 2];
        usort($events, fn($a, $b) => [$a['date'], $order[$a['type']], $a['time'] ?? '', $a['title']] <=> [$b['date'], $order[$b['type']], $b['time'] ?? '', $b['title']]);
        Response::json(['from' => $from, 'to' => $to, 'events' => $events]);
    }
}
