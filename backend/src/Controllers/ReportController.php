<?php
declare(strict_types=1);

namespace App\Controllers;

use App\Core\{Database, HttpException, Request, Response};
use App\Services\XlsxWriter;

final class ReportController
{
    /** GET /api/reports?period=daily|weekly|monthly&date=YYYY-MM-DD (+ any enquiry filters) */
    public function show(Request $req): void
    {
        Response::json($this->build($req));
    }

    /** GET /api/reports/export?period=...&date=... -> .xlsx */
    public function export(Request $req): void
    {
        $r = $this->build($req);
        $rows = array_map([EnquiryController::class, 'exportRow'], $r['enquiries']);
        $rows[] = array_fill(0, 14, '');
        $rows[] = ['SUMMARY', "{$r['label']}"] + array_fill(2, 12, '');
        foreach ($r['summary'] as $k => $v) {
            $rows[] = [ucwords(str_replace('_', ' ', $k)), $v] + array_fill(2, 12, '');
        }
        $rows[] = array_fill(0, 14, '');
        $rows[] = ['EMPLOYEE', 'Assigned', 'Completed', 'Open'] + array_fill(4, 10, '');
        foreach ($r['by_employee'] as $e) {
            $rows[] = [$e['label'], (int) $e['assigned'], (int) $e['completed'], (int) $e['open_count']] + array_fill(4, 10, '');
        }
        $name = sprintf('%s-report-%s.xlsx', $r['period'], $r['from']);
        XlsxWriter::download($name, ucfirst($r['period']) . ' report', EnquiryController::exportHeaders(), $rows);
    }

    private function build(Request $req): array
    {
        $period = $req->query('period', 'daily');
        $date = strtotime((string) $req->query('date', date('Y-m-d'))) ?: time();
        [$from, $to, $label] = match ($period) {
            'daily'   => [date('Y-m-d', $date), date('Y-m-d', $date), date('l, d M Y', $date)],
            'weekly'  => [date('Y-m-d', strtotime('monday this week', $date)), date('Y-m-d', strtotime('sunday this week', $date)),
                          'Week of ' . date('d M Y', strtotime('monday this week', $date))],
            'monthly' => [date('Y-m-01', $date), date('Y-m-t', $date), date('F Y', $date)],
            default   => throw new HttpException(422, 'Period must be daily, weekly or monthly'),
        };
        $req2 = new Request('GET', $req->path, ['from' => $from, 'to' => $to] + $req->query, [], []);
        [$where, $p] = EnquiryController::filters($req2);
        $base = "FROM enquiries e JOIN customers c ON c.customer_id = e.customer_id
                 LEFT JOIN employees emp ON emp.employee_id = e.assigned_employee_id $where";

        $summary = Database::one(
            "SELECT COUNT(*) AS total_enquiries,
                    SUM(e.status IN ('Completed','Closed')) AS completed,
                    SUM(e.status NOT IN ('Completed','Closed')) AS open_count,
                    SUM(e.priority IN ('High','Urgent')) AS high_or_urgent,
                    COUNT(DISTINCT e.customer_id) AS customers,
                    ROUND(AVG(CASE WHEN e.actual_completion_date IS NOT NULL
                          THEN TIMESTAMPDIFF(HOUR, e.call_datetime, e.actual_completion_date) END), 1) AS avg_hours_to_complete
             $base", $p);

        return [
            'period' => $period, 'from' => $from, 'to' => $to, 'label' => $label,
            'summary' => array_map(fn($v) => $v === null ? 0 : +$v, $summary),
            'by_category' => Database::all("SELECT e.category AS label, COUNT(*) AS value $base GROUP BY e.category ORDER BY value DESC", $p),
            'by_status'   => Database::all("SELECT e.status AS label, COUNT(*) AS value $base GROUP BY e.status ORDER BY value DESC", $p),
            'by_priority' => Database::all("SELECT e.priority AS label, COUNT(*) AS value $base GROUP BY e.priority
                                            ORDER BY FIELD(e.priority,'Urgent','High','Medium','Low')", $p),
            'by_employee' => Database::all(
                "SELECT COALESCE(emp.full_name,'Unassigned') AS label, COUNT(*) AS assigned,
                        SUM(e.status IN ('Completed','Closed')) AS completed,
                        SUM(e.status NOT IN ('Completed','Closed')) AS open_count
                 $base GROUP BY emp.full_name ORDER BY assigned DESC", $p),
            'enquiries' => Database::all(
                "SELECT e.*, c.customer_name, c.company_name, c.phone_number, emp.full_name AS assigned_employee,
                        (SELECT COUNT(*) FROM tasks t WHERE t.enquiry_id = e.enquiry_id) AS task_count,
                        (SELECT COUNT(*) FROM tasks t WHERE t.enquiry_id = e.enquiry_id AND t.status = 'Completed') AS tasks_completed
                 $base ORDER BY e.call_datetime DESC", $p),
        ];
    }
}
