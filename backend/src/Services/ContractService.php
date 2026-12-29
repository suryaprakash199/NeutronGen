<?php
declare(strict_types=1);

namespace App\Services;

use App\Core\Database;

/**
 * Annual service contracts (AMC).
 *
 *  - Plans the visits (every N months from the start date) and the billing schedule.
 *    When a visit is done, the later planned visits move to follow the actual date
 *    (done 7 Jan, every 3 months -> next 7 Apr, 7 Jul …). The number of visits is kept,
 *    so the last one may fall after the contract end date. A renewal continues the same way from
 *    the previous contract's last service, and moves again when that service is done.
 *  - One contract per generator. LEAD days before a planned visit, creates a Maintenance enquiry and a
 *    Service job card for the generator, and tells the managers (and the default engineer) — see scheduleDueVisits().
 *  - A visit is Done when all its job cards are approved.
 *  - Reminds managers about overdue visits, invoices due and contracts ending in 30 days.
 */
final class ContractService
{
    public const CYCLE_MONTHS = ['Yearly' => 12, 'Half-yearly' => 6, 'Quarterly' => 3, 'Monthly' => 1];
    public const RENEWAL_NOTICE_DAYS = 30;

    /** $date + $n months, keeping the day but clamping to the month end (31 Jan + 1 month = 28/29 Feb). */
    public static function addMonths(string $date, int $n): string
    {
        $d = new \DateTimeImmutable($date);
        $first = $d->modify('first day of this month')->modify("+$n months");
        $day = min((int) $d->format('j'), (int) $first->format('t'));
        return $first->setDate((int) $first->format('Y'), (int) $first->format('n'), $day)->format('Y-m-d');
    }

    /** One year minus a day: 1 Jan 2027 -> 31 Dec 2027. */
    public static function defaultEnd(string $start): string
    {
        return (new \DateTimeImmutable(self::addMonths($start, 12)))->modify('-1 day')->format('Y-m-d');
    }

    /** @return string[] planned visit dates from start, every $interval months, up to end */
    public static function visitDates(string $start, string $end, int $interval): array
    {
        $out = [];
        for ($i = 0; $i < 120; $i++) {
            $d = self::addMonths($start, $i * $interval);
            if ($d > $end) {
                break;
            }
            $out[] = $d;
        }
        return $out;
    }

    /** @return string[] billing due dates (start of each period) */
    public static function billingDates(string $start, string $end, string $cycle): array
    {
        return self::visitDates($start, $end, self::CYCLE_MONTHS[$cycle] ?? 12);
    }

    /**
     * (Re)build the visit plan. Visits already acted on (Scheduled / Done / Skipped) are kept and count towards
     * the number of visits; the remaining visits follow the last of them (its done date, or its planned date),
     * one interval apart. With nothing acted on yet, the plan starts at the contract start date.
     */
    public static function planVisits(int $contractId): void
    {
        $c = Database::one('SELECT * FROM contracts WHERE contract_id = ?', [$contractId]);
        $isNew = !Database::scalar('SELECT COUNT(*) FROM contract_visits WHERE contract_id = ?', [$contractId]);
        $kept = Database::all("SELECT * FROM contract_visits WHERE contract_id = ? AND status <> 'Planned' ORDER BY visit_no", [$contractId]);
        Database::exec("DELETE FROM contract_visits WHERE contract_id = ? AND status = 'Planned'", [$contractId]);
        $interval = (int) $c['interval_months'];
        $total = count(self::visitDates($c['start_date'], $c['end_date'], $interval));
        if (!$kept) {
            // A renewal continues from the last service of the previous contract (done date, or its planned date while still open)
            $anchor = self::predecessorAnchor($c);
            $first = $anchor ? self::addMonths($anchor, $interval) : null;
            if ($first && $first >= $c['start_date']) {
                $dates = [];
                for ($k = 1; $k <= $total; $k++) {
                    $dates[] = self::addMonths($anchor, $k * $interval);
                }
            } else {
                $dates = self::visitDates($c['start_date'], $c['end_date'], $interval);
            }
        } else {
            $last = end($kept);
            $anchor = $last['status'] === 'Done' && $last['done_date'] ? $last['done_date'] : $last['planned_date'];
            $dates = [];
            for ($k = 1; $k <= $total - count($kept); $k++) {
                $dates[] = self::addMonths($anchor, $k * $interval);
            }
        }
        Database::exec('UPDATE contract_visits SET visit_no = visit_no + 100 WHERE contract_id = ?', [$contractId]);
        $no = 0;
        foreach ($kept as $k) {
            Database::exec('UPDATE contract_visits SET visit_no = ? WHERE visit_id = ?', [++$no, $k['visit_id']]);
        }
        $today = date('Y-m-d');
        foreach ($dates as $d) {
            // A visit date already in the past is not scheduled automatically
            $past = $d < $today;
            Database::insert('contract_visits', [
                'contract_id' => $contractId, 'visit_no' => ++$no, 'planned_date' => $d,
                'status' => $past ? 'Skipped' : 'Planned',
                'notes' => $past ? ($isNew ? 'Before the contract was added to GenTrack.' : 'Date already past when the plan was changed.')
                    . ' Mark it done if it was carried out.' : null,
            ]);
        }
    }

    /** For a renewal: the date the previous contract's last service was done (or is planned, if still open). */
    public static function predecessorAnchor(array $c): ?string
    {
        if (empty($c['renewed_from_id'])) {
            return null;
        }
        $last = Database::one("SELECT status, planned_date, done_date FROM contract_visits
                                WHERE contract_id = ? AND status <> 'Skipped' ORDER BY visit_no DESC LIMIT 1", [$c['renewed_from_id']]);
        if (!$last) {
            return null;
        }
        return $last['status'] === 'Done' && $last['done_date'] ? $last['done_date'] : $last['planned_date'];
    }

    /** (Re)build the billing schedule. Rows already Invoiced/Paid are kept; the rest of the value is spread over the remaining periods. */
    public static function planBillings(int $contractId): void
    {
        $c = Database::one('SELECT * FROM contracts WHERE contract_id = ?', [$contractId]);
        $kept = Database::all("SELECT * FROM contract_billings WHERE contract_id = ? AND status <> 'Due' ORDER BY due_date", [$contractId]);
        Database::exec("DELETE FROM contract_billings WHERE contract_id = ? AND status = 'Due'", [$contractId]);
        $keptDates = array_column($kept, 'due_date');
        $dates = array_values(array_filter(self::billingDates($c['start_date'], $c['end_date'], $c['billing_cycle']),
            fn($d) => !in_array($d, $keptDates, true)));
        $left = round((float) $c['contract_value'] - array_sum(array_map('floatval', array_column($kept, 'amount'))), 2);
        $all = [];
        foreach ($kept as $k) {
            $all[] = ['date' => $k['due_date'], 'id' => (int) $k['billing_id'], 'amount' => null];
        }
        $n = count($dates);
        foreach ($dates as $i => $d) {
            $each = $n ? floor($left / $n * 100) / 100 : 0;
            $amount = $i === $n - 1 ? round($left - $each * ($n - 1), 2) : $each;
            $all[] = ['date' => $d, 'id' => null, 'amount' => max(0, $amount)];
        }
        usort($all, fn($a, $b) => strcmp($a['date'], $b['date']));
        Database::exec('UPDATE contract_billings SET bill_no = bill_no + 100 WHERE contract_id = ?', [$contractId]);
        foreach ($all as $i => $b) {
            if ($b['id']) {
                Database::exec('UPDATE contract_billings SET bill_no = ? WHERE billing_id = ?', [$i + 1, $b['id']]);
            } else {
                Database::insert('contract_billings', ['contract_id' => $contractId, 'bill_no' => $i + 1, 'due_date' => $b['date'], 'amount' => $b['amount']]);
            }
        }
    }

    /**
     * Create the enquiry + job cards for one visit (automatically, or when a manager presses "Create job card now").
     * @return array{enquiry_id:int, job_cards:int}
     */
    public static function createVisitJobs(int $visitId, ?int $byUser = null): array
    {
        return Database::transaction(function () use ($visitId, $byUser) {
            $v = Database::one(
                "SELECT v.*, c.contract_no, c.customer_id, c.default_employee_id, c.title,
                        (SELECT COUNT(*) FROM contract_visits x WHERE x.contract_id = c.contract_id) AS visit_count,
                        COALESCE(cu.company_name, cu.customer_name) AS customer
                   FROM contract_visits v JOIN contracts c ON c.contract_id = v.contract_id
                   JOIN customers cu ON cu.customer_id = c.customer_id
                  WHERE v.visit_id = ? FOR UPDATE", [$visitId]);
            if (!$v || !in_array($v['status'], ['Planned', 'Skipped'], true)) {
                throw new \App\Core\HttpException(409, 'Job cards were already created for this visit');
            }
            $gens = Database::all(
                "SELECT g.generator_id, g.generator_name, g.site_id, s.site_name
                   FROM contracts c JOIN customer_generators g ON g.generator_id = c.generator_id
                   LEFT JOIN customer_sites s ON s.site_id = g.site_id
                  WHERE c.contract_id = ? AND g.status <> 'Decommissioned'", [$v['contract_id']]);
            $emp = $v['default_employee_id'] && Database::scalar('SELECT is_active FROM employees WHERE employee_id = ?', [$v['default_employee_id']])
                ? (int) $v['default_employee_id'] : null;
            $label = "visit {$v['visit_no']} of {$v['visit_count']}";
            $sites = array_unique(array_column($gens, 'site_id'));
            $jobDate = max($v['planned_date'], date('Y-m-d'));

            $enqId = Database::insert('enquiries', [
                'enquiry_code' => 'TMP-' . bin2hex(random_bytes(4)),
                'customer_id' => $v['customer_id'],
                'site_id' => count($sites) === 1 ? $sites[0] : null,
                'generator_id' => count($gens) === 1 ? $gens[0]['generator_id'] : null,
                'call_datetime' => date('Y-m-d H:i:s'),
                'category' => 'Maintenance',
                'reason_for_call' => mb_substr("Contract service $label · {$v['contract_no']}", 0, 255),
                'description' => "Scheduled service under contract {$v['contract_no']} ({$v['title']}), planned for "
                    . date('d M Y', strtotime($v['planned_date'])) . ".\nGenerator: "
                    . ($gens ? $gens[0]['generator_name'] . ($gens[0]['site_name'] ? " ({$gens[0]['site_name']})" : '') : 'decommissioned'),
                'priority' => 'Medium',
                'assigned_employee_id' => $emp,
                'status' => $emp ? 'Assigned' : 'New',
                // already approved by the signed contract
                'approved_by_name' => mb_substr("Contract {$v['contract_no']}", 0, 120), 'approval_method' => 'Contract', 'approved_on' => date('Y-m-d'),
                'approval_recorded_at' => date('Y-m-d H:i:s'),
                'expected_completion_date' => $v['planned_date'],
                'created_by' => $byUser,
            ]);
            $code = sprintf('ENQ-%s-%05d', date('Y'), $enqId);
            Database::exec('UPDATE enquiries SET enquiry_code = ? WHERE enquiry_id = ?', [$code, $enqId]);
            HistoryService::log($enqId, 'Created', ($byUser ? 'Created' : 'Created automatically') . " for contract {$v['contract_no']}, $label", $byUser, null, $emp ? 'Assigned' : 'New');

            $jobs = [];
            foreach ($gens as $g) {
                $id = Database::insert('job_cards', [
                    'job_no' => 'TMP-' . bin2hex(random_bytes(4)),
                    'generator_id' => $g['generator_id'], 'site_id' => $g['site_id'], 'customer_id' => $v['customer_id'],
                    'enquiry_id' => $enqId, 'contract_visit_id' => $visitId,
                    'visit_type' => 'Service', 'job_date' => $jobDate, 'assigned_employee_id' => $emp,
                    'customer_complaint' => "Scheduled contract service ($label) under {$v['contract_no']}.",
                    'created_by' => $byUser,
                ]);
                $no = sprintf('JC-%s-%05d', date('Y'), $id);
                Database::exec('UPDATE job_cards SET job_no = ? WHERE job_card_id = ?', [$no, $id]);
                HistoryService::log($enqId, 'Job Card Created', "Job card $no for {$g['generator_name']}", $byUser);
                $jobs[] = ['id' => $id, 'no' => $no];
            }
            Database::exec("UPDATE contract_visits SET status = 'Scheduled', enquiry_id = ?, notes = NULL WHERE visit_id = ?", [$enqId, $visitId]);

            $when = date('d M Y', strtotime($v['planned_date']));
            $genName = $gens[0]['generator_name'] ?? 'generator';
            $msg = "{$v['customer']} · $genName: $label planned for $when. "
                . ($jobs ? 'Job card ' . $jobs[0]['no'] . ' created' . ($emp ? '.' : '; please assign an engineer.') : 'The generator is decommissioned, so no job card was made.');
            NotificationService::notifyManagers('Contract', "Contract service due · {$v['contract_no']}", $msg, $enqId, $byUser, "/contracts/{$v['contract_id']}");
            if ($emp && $emp !== $byUser) {
                NotificationService::notify($emp, 'JobCard', 'Contract service · ' . ($jobs[0]['no'] ?? $code),
                    "{$v['customer']}: scheduled service on $when.", $enqId, null, null, $jobs ? "/job-cards/{$jobs[0]['id']}" : "/enquiries/$enqId");
            }
            return ['enquiry_id' => $enqId, 'job_cards' => count($jobs)];
        });
    }

    /** Called when a job card is approved: the visit is Done once all its job cards are approved. */
    public static function jobCardApproved(array $jc): void
    {
        $visitId = (int) ($jc['contract_visit_id'] ?? 0);
        if (!$visitId) {
            return;
        }
        $open = (int) Database::scalar("SELECT COUNT(*) FROM job_cards WHERE contract_visit_id = ? AND status <> 'Approved'", [$visitId]);
        if ($open === 0) {
            $done = Database::scalar('SELECT MAX(DATE(COALESCE(completed_at, approved_at))) FROM job_cards WHERE contract_visit_id = ?', [$visitId]);
            $n = Database::exec("UPDATE contract_visits SET status = 'Done', done_date = ? WHERE visit_id = ? AND status <> 'Done'", [$done ?: date('Y-m-d'), $visitId]);
            if ($n) {
                self::shiftAfterDone($visitId);
            }
        }
    }

    /**
     * Re-time the visits after a done visit from its done date: visit k+n is planned n intervals after it.
     * Only visits still Planned move (those with job cards keep their date). The number of visits never changes.
     */
    public static function shiftAfterDone(int $visitId): int
    {
        $v = Database::one(
            'SELECT v.visit_id, v.visit_no, v.done_date, v.contract_id, c.interval_months
               FROM contract_visits v JOIN contracts c ON c.contract_id = v.contract_id WHERE v.visit_id = ?', [$visitId]);
        if (!$v || !$v['done_date']) {
            return 0;
        }
        $moved = 0;
        foreach (Database::all("SELECT visit_id, visit_no, planned_date FROM contract_visits
                                 WHERE contract_id = ? AND visit_no > ? AND status = 'Planned' ORDER BY visit_no", [$v['contract_id'], $v['visit_no']]) as $next) {
            $date = self::addMonths($v['done_date'], ((int) $next['visit_no'] - (int) $v['visit_no']) * (int) $v['interval_months']);
            if ($date !== $next['planned_date']) {
                Database::exec('UPDATE contract_visits SET planned_date = ?, overdue_notified_at = NULL WHERE visit_id = ?', [$date, $next['visit_id']]);
                $moved++;
            }
        }
        // The contract's last service: next year's contract (if renewed and not started on yet) follows it
        $isLast = !Database::scalar("SELECT COUNT(*) FROM contract_visits WHERE contract_id = ? AND visit_no > ? AND status <> 'Skipped'",
            [$v['contract_id'], $v['visit_no']]);
        if ($isLast) {
            $renewal = Database::scalar('SELECT contract_id FROM contracts WHERE renewed_from_id = ? AND status <> ? LIMIT 1', [$v['contract_id'], 'Cancelled']);
            if ($renewal && !Database::scalar("SELECT COUNT(*) FROM contract_visits WHERE contract_id = ? AND status IN ('Scheduled','Done')", [$renewal])) {
                self::planVisits((int) $renewal);
                $moved++;
            }
        }
        return $moved;
    }

    /** Scheduler step: create job cards LEAD days before each planned visit. */
    public static function scheduleDueVisits(): int
    {
        $ids = Database::all(
            "SELECT v.visit_id FROM contract_visits v JOIN contracts c ON c.contract_id = v.contract_id
              WHERE v.status = 'Planned' AND c.status IN ('Active','Renewed')
                AND v.planned_date <= DATE_ADD(CURDATE(), INTERVAL c.lead_days DAY)
              ORDER BY v.planned_date LIMIT 50");
        $n = 0;
        foreach ($ids as $r) {
            try {
                self::createVisitJobs((int) $r['visit_id']);
                $n++;
            } catch (\Throwable $e) {
                error_log('Contract visit ' . $r['visit_id'] . ': ' . $e->getMessage());
            }
        }
        return $n;
    }

    /** Scheduler step: overdue visits, invoices due, contracts ending soon. Each is notified once. */
    public static function reminders(): int
    {
        $n = 0;
        foreach (Database::all(
            "SELECT v.visit_id, v.visit_no, v.planned_date, v.enquiry_id, c.contract_id, c.contract_no, COALESCE(cu.company_name, cu.customer_name) AS customer
               FROM contract_visits v JOIN contracts c ON c.contract_id = v.contract_id JOIN customers cu ON cu.customer_id = c.customer_id
              WHERE v.status IN ('Planned','Scheduled') AND v.planned_date < CURDATE() AND v.overdue_notified_at IS NULL
                AND c.status IN ('Active','Renewed')") as $v) {
            NotificationService::notifyManagers('Contract', "Contract service overdue · {$v['contract_no']}",
                "{$v['customer']}: visit {$v['visit_no']} was planned for " . date('d M Y', strtotime($v['planned_date'])) . ' and is not done yet.',
                $v['enquiry_id'] ? (int) $v['enquiry_id'] : null, null, "/contracts/{$v['contract_id']}");
            Database::exec('UPDATE contract_visits SET overdue_notified_at = NOW() WHERE visit_id = ?', [$v['visit_id']]);
            $n++;
        }
        foreach (Database::all(
            "SELECT b.billing_id, b.bill_no, b.amount, b.due_date, c.contract_id, c.contract_no, c.currency, COALESCE(cu.company_name, cu.customer_name) AS customer
               FROM contract_billings b JOIN contracts c ON c.contract_id = b.contract_id JOIN customers cu ON cu.customer_id = c.customer_id
              WHERE b.status = 'Due' AND b.due_date <= CURDATE() AND b.notified_at IS NULL AND c.status <> 'Cancelled'") as $b) {
            NotificationService::notifyManagers('Contract', "Invoice due · {$b['contract_no']}",
                "{$b['customer']}: instalment {$b['bill_no']}, {$b['currency']} " . number_format((float) $b['amount'], 2) . ', due ' . date('d M Y', strtotime($b['due_date'])) . '.',
                null, null, "/contracts/{$b['contract_id']}");
            Database::exec('UPDATE contract_billings SET notified_at = NOW() WHERE billing_id = ?', [$b['billing_id']]);
            $n++;
        }
        foreach (Database::all(
            "SELECT c.contract_id, c.contract_no, c.end_date, COALESCE(cu.company_name, cu.customer_name) AS customer
               FROM contracts c JOIN customers cu ON cu.customer_id = c.customer_id
              WHERE c.status = 'Active' AND c.renewal_notified_at IS NULL
                AND c.end_date BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL " . self::RENEWAL_NOTICE_DAYS . ' DAY)') as $c) {
            NotificationService::notifyManagers('Contract', "Contract ending · {$c['contract_no']}",
                "{$c['customer']}: the contract ends on " . date('d M Y', strtotime($c['end_date'])) . '. Open it and press Renew to plan next year.',
                null, null, "/contracts/{$c['contract_id']}");
            Database::exec('UPDATE contracts SET renewal_notified_at = NOW() WHERE contract_id = ?', [$c['contract_id']]);
            $n++;
        }
        return $n;
    }
}
