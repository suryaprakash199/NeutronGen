<?php
declare(strict_types=1);

namespace App\Controllers;

use App\Core\{Database, HttpException, Request, Response, Validator};
use App\Services\{FileStorage, HistoryService, NotificationService};

/**
 * Job cards = Field Service Report (part A) + Technical Service Checklist (part B),
 * filled by the serviceman on site, with photos and on-screen signatures.
 *
 * Status: Open -> In Progress -> Completed -> Approved   (manager can return Completed -> In Progress)
 */
final class JobCardController
{
    public const VISIT_TYPES = ['Service', 'Maintenance', 'Call-out', 'Repair', 'Installation', 'Inspection', 'Other'];
    /** Visit types for which the technical checklist must be fully answered before completion. */
    public const CHECKLIST_REQUIRED = ['Service', 'Maintenance'];
    public const MAX_WORK_PHOTOS = 10;
    public const MAX_STAMP_PHOTOS = 2;

    /** Technical Service Checklist (same sections and items as the paper form). */
    public const CHECKLIST = [
        ['key' => 'fuel', 'title' => 'Fuel Tank / Piping', 'items' => [
            'fuel_piping' => 'Check fuel piping for leakage',
            'fuel_filters' => 'Check fuel filters and change',
            'injector_piping' => 'Check injector piping for leakage',
            'fuel_base_tank' => 'Check fuel base tank for debris & contamination',
            'fuel_level' => 'Check fuel level and fill',
        ]],
        ['key' => 'cooling', 'title' => 'Cooling System / Aeration', 'items' => [
            'air_inlet_outlet' => 'Check air inlet/outlet in generator room',
            'radiator' => 'Check radiator core, tanks, caps',
            'coolant_piping' => 'Check coolant piping & accessories',
            'coolant_filter' => 'Check coolant filter',
            'clips_piping' => 'Check clips, piping and tighten, replace',
        ]],
        ['key' => 'engine_block', 'title' => 'Engine Block', 'items' => [
            'gaskets_leaks' => 'Check gaskets, joints, oil and fuel leakages',
        ]],
        ['key' => 'engine_protection', 'title' => 'Engine Protection', 'items' => [
            'oil_pressure_sensor' => 'Test oil pressure sensor/switch',
            'coolant_level_sensor' => 'Test coolant level sensor',
            'coolant_temp_sensor' => 'Test coolant temperature sensor',
        ]],
        ['key' => 'canopy', 'title' => 'Canopy', 'items' => [
            'hinges' => 'Check hinges',
            'lock_doors' => 'Check lock and doors',
            'painting' => 'Check the painting',
            'mountings' => 'Check the mountings',
            'acoustic' => 'Check acoustic material',
        ]],
        ['key' => 'air_exhaust', 'title' => 'Air Induction and Exhaust', 'items' => [
            'air_cleaner' => 'Check air cleaner units',
            'air_induction_piping' => 'Check air induction piping and connections',
            'turbo' => 'Check turbo charger',
            'exhaust_manifold' => 'Check exhaust manifold piping and connections',
            'exhaust_lagging' => 'Check exhaust lagging',
            'hood' => 'Check hood',
        ]],
        ['key' => 'ats', 'title' => 'Automatic Transfer Switch', 'items' => [
            'ats_function' => 'Test for proper functioning',
            'ats_terminations' => 'Check terminations for loose connections',
            'ats_uv_ov' => 'Check for UV, OV and timings',
        ]],
        ['key' => 'earthing', 'title' => 'Earthing', 'items' => [
            'earthing' => 'Check and test earthing',
        ]],
        ['key' => 'parts', 'title' => 'Parts Verification', 'items' => [
            'parts_verification' => 'Check that all serviceable parts are correct',
        ]],
        ['key' => 'battery', 'title' => 'Battery', 'items' => [
            'battery_electrolyte' => 'Check battery electrolyte level',
            'battery_terminals' => 'Check battery terminals',
            'battery_fuses' => 'Check battery fuses / isolator',
            'battery_sg_voltage' => 'Check battery specific gravity / voltage',
            'battery_cables' => 'Check battery cables and connections',
        ]],
    ];

    /** Numeric readings stored in the `readings` JSON column (part A + part B testing + load test). */
    public const READINGS = [
        'volts_ll', 'volts_ln', 'speed_rpm', 'frequency_hz', 'load_l1', 'load_l2', 'load_l3', 'oil_pressure_bar', 'coolant_temp_c',
        'v_l1l2', 'v_l1l3', 'v_l3l2', 'v_l1n', 'v_l2n', 'v_l3n', 'battery_vdc',
        'lt_l1_0', 'lt_l1_10', 'lt_l1_20', 'lt_l2_0', 'lt_l2_10', 'lt_l2_20', 'lt_l3_0', 'lt_l3_10', 'lt_l3_20',
    ];

    private const SELECT = "SELECT j.*, g.generator_name, g.brand, g.model, g.kva_rating, g.serial_number, g.engine_model,
               g.year_of_manufacture,
               g.running_hours AS generator_running_hours,
               c.customer_name, c.company_name, c.phone_number AS customer_phone, c.address AS customer_address, c.email AS customer_email,
               s.site_name, s.address AS site_address, s.town AS site_town, s.contact_person AS site_contact, s.contact_phone AS site_phone,
               e.enquiry_code, t.title AS task_title,
               emp.full_name AS assigned_employee, cr.full_name AS created_by_name, ap.full_name AS approved_by_name,
               (SELECT COUNT(*) FROM job_card_photos p WHERE p.job_card_id = j.job_card_id AND p.kind = 'Work') AS photo_count
          FROM job_cards j
          JOIN customer_generators g ON g.generator_id = j.generator_id
          JOIN customers c ON c.customer_id = j.customer_id
          LEFT JOIN customer_sites s ON s.site_id = j.site_id
          LEFT JOIN enquiries e ON e.enquiry_id = j.enquiry_id
          LEFT JOIN tasks t ON t.task_id = j.task_id
          LEFT JOIN employees emp ON emp.employee_id = j.assigned_employee_id
          LEFT JOIN employees cr ON cr.employee_id = j.created_by
          LEFT JOIN employees ap ON ap.employee_id = j.approved_by";

    /** GET /api/job-cards/template -> checklist definition + visit types (single source for the UI). */
    public function template(Request $req): void
    {
        Response::json([
            'visit_types' => self::VISIT_TYPES,
            'checklist_required_for' => self::CHECKLIST_REQUIRED,
            'max_work_photos' => self::MAX_WORK_PHOTOS,
            'checklist' => array_map(fn($sec) => [
                'key' => $sec['key'], 'title' => $sec['title'],
                'items' => array_map(fn($k, $v) => ['key' => $k, 'label' => $v], array_keys($sec['items']), $sec['items']),
            ], self::CHECKLIST),
        ]);
    }

    /** GET /api/job-cards?status=&employee_id=&generator_id=&site_id=&customer_id=&enquiry_id=&mine=1&search=&from=&to=&page= */
    public function index(Request $req): void
    {
        $w = [];
        $p = [];
        if (!$req->isManager()) {
            $w[] = '(j.assigned_employee_id = :me OR j.created_by = :me2)';
            $p += ['me' => $req->userId(), 'me2' => $req->userId()];
        } elseif ($req->query('mine')) {
            $w[] = 'j.assigned_employee_id = :me';
            $p['me'] = $req->userId();
        }
        foreach (['employee_id' => 'j.assigned_employee_id', 'generator_id' => 'j.generator_id', 'site_id' => 'j.site_id',
                  'customer_id' => 'j.customer_id', 'enquiry_id' => 'j.enquiry_id'] as $key => $col) {
            if ($v = $req->query($key)) {
                $w[] = "$col = :$key";
                $p[$key] = (int) $v;
            }
        }
        if ($v = $req->query('status')) {
            $w[] = 'j.status = :st';
            $p['st'] = $v;
        }
        if ($v = $req->query('from')) {
            $w[] = 'j.job_date >= :from';
            $p['from'] = date('Y-m-d', strtotime($v));
        }
        if ($v = $req->query('to')) {
            $w[] = 'j.job_date <= :to';
            $p['to'] = date('Y-m-d', strtotime($v));
        }
        if ($s = $req->query('search')) {
            $w[] = '(j.job_no LIKE :s1 OR c.customer_name LIKE :s2 OR g.generator_name LIKE :s3 OR g.serial_number LIKE :s4 OR s.site_name LIKE :s5)';
            for ($i = 1; $i <= 5; $i++) {
                $p["s$i"] = "%$s%";
            }
        }
        $where = $w ? 'WHERE ' . implode(' AND ', $w) : '';
        $page = max(1, (int) $req->query('page', 1));
        $size = min(100, max(5, (int) $req->query('page_size', 20)));
        $from = "FROM job_cards j JOIN customer_generators g ON g.generator_id = j.generator_id JOIN customers c ON c.customer_id = j.customer_id
                 LEFT JOIN customer_sites s ON s.site_id = j.site_id";
        $total = (int) Database::scalar("SELECT COUNT(*) $from $where", $p);
        $counts = Database::all("SELECT j.status AS label, COUNT(*) AS value $from $where GROUP BY j.status", $p);
        $rows = Database::all(self::SELECT . " $where ORDER BY FIELD(j.status,'Open','In Progress','Completed','Approved'), j.job_date DESC, j.job_card_id DESC
                                LIMIT $size OFFSET " . (($page - 1) * $size), $p);
        foreach ($rows as &$r) {
            unset($r['customer_signature'], $r['engineer_signature'], $r['readings'], $r['checklist']);
        }
        Response::json(['data' => $rows, 'total' => $total, 'page' => $page, 'page_size' => $size, 'counts' => $counts]);
    }

    /** GET /api/job-cards/{id} */
    public function show(Request $req): void
    {
        Response::json($this->full($this->findAllowed($req)));
    }

    /** POST /api/job-cards { generator_id*, visit_type, job_date, assigned_employee_id, customer_complaint, enquiry_id, task_id } */
    public function store(Request $req): void
    {
        $data = Validator::validate($req->all(), [
            'generator_id'         => 'required|int',
            'visit_type'           => 'in:' . implode(',', self::VISIT_TYPES),
            'job_date'             => 'date|dateonly',
            'assigned_employee_id' => 'int',
            'customer_complaint'   => 'string',
            'enquiry_id'           => 'int',
            'task_id'              => 'int',
        ]);
        $gen = Database::one('SELECT generator_id, customer_id, site_id, generator_name FROM customer_generators WHERE generator_id = ?', [$data['generator_id']])
            ?? throw new HttpException(422, 'Please correct the highlighted fields', ['generator_id' => 'Select a generator']);

        // Staff can only create job cards for themselves
        $assignee = $req->isManager() && !empty($data['assigned_employee_id']) ? (int) $data['assigned_employee_id'] : $req->userId();
        if (!Database::scalar('SELECT COUNT(*) FROM employees WHERE employee_id = ? AND is_active = 1', [$assignee])) {
            throw new HttpException(422, 'Please correct the highlighted fields', ['assigned_employee_id' => 'Select an active employee']);
        }
        if (!empty($data['task_id']) && empty($data['enquiry_id'])) {
            $data['enquiry_id'] = (int) Database::scalar('SELECT enquiry_id FROM tasks WHERE task_id = ?', [$data['task_id']]) ?: null;
        }
        EnquiryController::assertApproved(!empty($data['enquiry_id']) ? (int) $data['enquiry_id'] : null, 'job cards');
        if (!empty($data['enquiry_id'])) {
            $enqCustomer = Database::scalar('SELECT customer_id FROM enquiries WHERE enquiry_id = ?', [$data['enquiry_id']]);
            if ((int) $enqCustomer !== (int) $gen['customer_id']) {
                throw new HttpException(422, 'Please correct the highlighted fields', ['enquiry_id' => 'That enquiry is for a different customer']);
            }
        }
        if (!empty($data['task_id'])) {
            $taskEnq = Database::scalar('SELECT enquiry_id FROM tasks WHERE task_id = ?', [$data['task_id']]);
            if (!$taskEnq) {
                throw new HttpException(422, 'Please correct the highlighted fields', ['task_id' => 'Task not found']);
            }
            $data['enquiry_id'] ??= (int) $taskEnq;
        }

        $id = Database::transaction(function () use ($data, $gen, $assignee, $req) {
            $id = Database::insert('job_cards', [
                'job_no' => 'TMP-' . bin2hex(random_bytes(4)),
                'generator_id' => $gen['generator_id'], 'site_id' => $gen['site_id'], 'customer_id' => $gen['customer_id'],
                'enquiry_id' => $data['enquiry_id'] ?? null, 'task_id' => $data['task_id'] ?? null,
                'visit_type' => $data['visit_type'] ?? 'Service', 'job_date' => $data['job_date'] ?? date('Y-m-d'),
                'assigned_employee_id' => $assignee, 'customer_complaint' => $data['customer_complaint'] ?? null,
                'created_by' => $req->userId(),
            ]);
            $no = sprintf('JC-%s-%05d', date('Y'), $id);
            Database::exec('UPDATE job_cards SET job_no = ? WHERE job_card_id = ?', [$no, $id]);
            if (!empty($data['enquiry_id'])) {
                HistoryService::log((int) $data['enquiry_id'], 'Job Card Created', "Job card $no for {$gen['generator_name']}", $req->userId());
                // An enquiry taken before the generator was known: link it to this generator (and its site)
                $linked = Database::exec(
                    'UPDATE enquiries SET generator_id = ?, site_id = COALESCE(site_id, ?) WHERE enquiry_id = ? AND generator_id IS NULL AND customer_id = ?',
                    [$gen['generator_id'], $gen['site_id'], $data['enquiry_id'], $gen['customer_id']]);
                if ($linked) {
                    HistoryService::log((int) $data['enquiry_id'], 'Updated', "Generator {$gen['generator_name']} linked to the enquiry", $req->userId());
                }
            }
            if ($assignee !== $req->userId()) {
                NotificationService::notify($assignee, 'JobCard', "New job card · $no",
                    "{$req->user['full_name']} assigned you a job card for {$gen['generator_name']}.", $data['enquiry_id'] ?? null, null, null, "/job-cards/$id");
            }
            return $id;
        });
        Response::created($this->full($this->find($id)));
    }

    /** PUT /api/job-cards/{id}  save the form (partial). Allowed while Open / In Progress. */
    public function update(Request $req): void
    {
        $jc = $this->findAllowed($req, true);
        $data = Validator::validate($req->all(), [
            'visit_type'             => 'in:' . implode(',', self::VISIT_TYPES),
            'job_date'               => 'date|dateonly',
            'assigned_employee_id'   => 'int',
            'customer_complaint'     => 'string',
            'hours_run'              => 'int',
            'next_service_hours'     => 'int',
            'next_service_date'      => 'date|dateonly',
            'work_done'              => 'string',
            'technical_comments'     => 'string',
            'customer_comments'      => 'string',
            'customer_contact_name'  => 'string|max:120',
            'customer_contact_phone' => 'phone|max:30',
        ], true);
        if (isset($data['assigned_employee_id']) && !$req->isManager()) {
            unset($data['assigned_employee_id']);
        }
        if ($req->has('readings')) {
            $data['readings'] = json_encode($this->cleanReadings($req->input('readings')));
        }
        if ($req->has('checklist')) {
            $data['checklist'] = json_encode($this->cleanChecklist($req->input('checklist')));
        }
        foreach (['customer_signature', 'engineer_signature'] as $sig) {
            if ($req->has($sig)) {
                $val = $req->input($sig) ?: null;
                if (!FileStorage::validSignature($val)) {
                    throw new HttpException(422, 'The signature could not be read. Please sign again', [$sig => 'Invalid signature']);
                }
                $data[$sig] = $val;
            }
        }
        if ($jc['status'] === 'Open') {
            $data['status'] = 'In Progress';
        }
        if ($data) {
            Database::update('job_cards', $data, 'job_card_id', (int) $jc['job_card_id']);
        }
        Response::json($this->full($this->find((int) $jc['job_card_id'])));
    }

    /** POST /api/job-cards/{id}/photos  multipart: photo, kind (Work|Stamp), caption */
    public function uploadPhoto(Request $req): void
    {
        $jc = $this->findAllowed($req, true);
        $kind = ($_POST['kind'] ?? 'Work') === 'Stamp' ? 'Stamp' : 'Work';
        $limit = $kind === 'Stamp' ? self::MAX_STAMP_PHOTOS : self::MAX_WORK_PHOTOS;
        $have = (int) Database::scalar('SELECT COUNT(*) FROM job_card_photos WHERE job_card_id = ? AND kind = ?', [$jc['job_card_id'], $kind]);
        if ($have >= $limit) {
            throw new HttpException(422, "You can add up to $limit " . ($kind === 'Stamp' ? 'stamp photos' : 'work photos') . ' per job card');
        }
        $file = FileStorage::saveImage('photo', 'job-cards/' . $jc['job_card_id']);
        $id = Database::insert('job_card_photos', $file + [
            'job_card_id' => $jc['job_card_id'], 'kind' => $kind,
            'caption' => mb_substr(trim((string) ($_POST['caption'] ?? '')), 0, 150) ?: null,
            'uploaded_by' => $req->userId(),
        ]);
        if ($jc['status'] === 'Open') {
            Database::exec("UPDATE job_cards SET status = 'In Progress' WHERE job_card_id = ?", [$jc['job_card_id']]);
        }
        Response::created(Database::one('SELECT photo_id, kind, caption, width, height, size_bytes, created_at FROM job_card_photos WHERE photo_id = ?', [$id]));
    }

    /** DELETE /api/job-cards/{id}/photos/{photoId} */
    public function deletePhoto(Request $req): void
    {
        $jc = $this->findAllowed($req, true);
        $photo = Database::one('SELECT * FROM job_card_photos WHERE photo_id = ? AND job_card_id = ?', [$req->param('photoId'), $jc['job_card_id']])
            ?? throw HttpException::notFound('Photo');
        Database::exec('DELETE FROM job_card_photos WHERE photo_id = ?', [$photo['photo_id']]);
        FileStorage::delete($photo['file_path']);
        Response::message('Photo removed');
    }

    /** GET /api/job-cards/photos/{photoId}  (image; auth via header or ?token=) */
    public function photo(Request $req): void
    {
        $photo = Database::one('SELECT p.*, j.assigned_employee_id, j.created_by FROM job_card_photos p JOIN job_cards j ON j.job_card_id = p.job_card_id WHERE p.photo_id = ?',
            [$req->param('photoId')]) ?? throw HttpException::notFound('Photo');
        if (!$req->isManager() && !in_array($req->userId(), [(int) $photo['assigned_employee_id'], (int) $photo['created_by']], true)) {
            throw new HttpException(403, 'You do not have access to this photo');
        }
        FileStorage::serve($photo['file_path'], $photo['mime']);
    }

    /** POST /api/job-cards/{id}/complete */
    public function complete(Request $req): void
    {
        $jc = $this->findAllowed($req, true);
        $id = (int) $jc['job_card_id'];
        $errors = [];
        if (trim((string) $jc['work_done']) === '') {
            $errors['work_done'] = 'Describe the work done';
        }
        if (trim((string) $jc['customer_contact_name']) === '') {
            $errors['customer_contact_name'] = "Enter the customer's contact person";
        }
        $work = (int) Database::scalar("SELECT COUNT(*) FROM job_card_photos WHERE job_card_id = ? AND kind = 'Work'", [$id]);
        $stamp = (int) Database::scalar("SELECT COUNT(*) FROM job_card_photos WHERE job_card_id = ? AND kind = 'Stamp'", [$id]);
        if ($work < 1) {
            $errors['photos'] = 'Add at least one photo of the completed work';
        }
        if (empty($jc['engineer_signature'])) {
            $errors['engineer_signature'] = 'The engineer must sign';
        }
        if (empty($jc['customer_signature']) && $stamp < 1) {
            $errors['customer_signature'] = "Get the customer's signature or add a photo of their stamp";
        }
        if (in_array($jc['visit_type'], self::CHECKLIST_REQUIRED, true)) {
            $answered = json_decode((string) $jc['checklist'], true) ?: [];
            $missing = 0;
            foreach (self::CHECKLIST as $sec) {
                foreach (array_keys($sec['items']) as $k) {
                    if (empty($answered[$k])) {
                        $missing++;
                    }
                }
            }
            if ($missing) {
                $errors['checklist'] = "Answer all checklist items ($missing left) for a {$jc['visit_type']} visit";
            }
        }
        if ($errors) {
            throw new HttpException(422, 'The job card is not ready to complete', $errors);
        }

        Database::transaction(function () use ($jc, $id, $req) {
            Database::exec("UPDATE job_cards SET status = 'Completed', completed_at = NOW(), review_notes = NULL WHERE job_card_id = ?", [$id]);

            // Keep the generator record up to date
            $g = [];
            if ($jc['hours_run'] !== null && (int) $jc['hours_run'] >= (int) ($jc['generator_running_hours'] ?? 0)) {
                $g['running_hours'] = (int) $jc['hours_run'];
            }
            if (!empty($jc['next_service_date'])) {
                $g['next_service_date'] = $jc['next_service_date'];
            }
            if (in_array($jc['visit_type'], self::CHECKLIST_REQUIRED, true)) {
                $g['last_service_date'] = $jc['job_date'];
            }
            if ($g) {
                Database::update('customer_generators', $g, 'generator_id', (int) $jc['generator_id']);
            }

            // Complete the linked task
            if (!empty($jc['task_id'])) {
                $task = Database::one('SELECT status, enquiry_id, title FROM tasks WHERE task_id = ?', [$jc['task_id']]);
                if ($task && !in_array($task['status'], ['Completed', 'Cancelled'], true)) {
                    Database::exec("UPDATE tasks SET status = 'Completed', progress = 100, completed_at = NOW(), work_performed = ? WHERE task_id = ?",
                        [mb_substr((string) $jc['work_done'], 0, 60000) . " (Job card {$jc['job_no']})", $jc['task_id']]);
                    Database::exec("UPDATE reminders SET status = 'Dismissed' WHERE task_id = ? AND status = 'Scheduled'", [$jc['task_id']]);
                    HistoryService::log((int) $task['enquiry_id'], 'Task Progress', "Task \"{$task['title']}\" completed via job card {$jc['job_no']}", $req->userId());
                }
            }
            if (!empty($jc['enquiry_id'])) {
                HistoryService::log((int) $jc['enquiry_id'], 'Job Card Completed', "Job card {$jc['job_no']} completed, waiting for approval", $req->userId());
            }
            NotificationService::notifyManagers('JobCard', "Job card to approve · {$jc['job_no']}",
                "{$req->user['full_name']} completed {$jc['job_no']} ({$jc['customer_name']}, {$jc['generator_name']}).",
                $jc['enquiry_id'] ? (int) $jc['enquiry_id'] : null, $req->userId(), "/job-cards/$id");
        });
        Response::json($this->full($this->find($id)));
    }

    /** POST /api/job-cards/{id}/approve { notes }  (Admin/Manager) */
    public function approve(Request $req): void
    {
        $jc = $this->find($req->param('id'));
        if ($jc['status'] !== 'Completed') {
            throw new HttpException(409, 'Only completed job cards can be approved');
        }
        $notes = mb_substr(trim((string) $req->input('notes', '')), 0, 500) ?: null;
        Database::exec("UPDATE job_cards SET status = 'Approved', approved_at = NOW(), approved_by = ?, review_notes = ? WHERE job_card_id = ?",
            [$req->userId(), $notes, $jc['job_card_id']]);
        if ($jc['assigned_employee_id'] && (int) $jc['assigned_employee_id'] !== $req->userId()) {
            NotificationService::notify((int) $jc['assigned_employee_id'], 'JobCard', "Job card approved · {$jc['job_no']}",
                "{$req->user['full_name']} approved your job card" . ($notes ? ": $notes" : '.'), null, null, null, "/job-cards/{$jc['job_card_id']}");
        }
        if (!empty($jc['enquiry_id'])) {
            HistoryService::log((int) $jc['enquiry_id'], 'Job Card Approved', "Job card {$jc['job_no']} approved", $req->userId());
        }
        \App\Services\ContractService::jobCardApproved($jc);
        Response::json($this->full($this->find((int) $jc['job_card_id'])));
    }

    /** POST /api/job-cards/{id}/return { notes* }  (Admin/Manager) send back for correction */
    public function sendBack(Request $req): void
    {
        $jc = $this->find($req->param('id'));
        if (!in_array($jc['status'], ['Completed', 'Approved'], true)) {
            throw new HttpException(409, 'Only completed or approved job cards can be returned');
        }
        $data = Validator::validate($req->all(), ['notes' => 'required|string|max:500']);
        Database::exec("UPDATE job_cards SET status = 'In Progress', completed_at = NULL, approved_at = NULL, approved_by = NULL, review_notes = ? WHERE job_card_id = ?",
            [$data['notes'], $jc['job_card_id']]);
        if ($jc['assigned_employee_id']) {
            NotificationService::notify((int) $jc['assigned_employee_id'], 'JobCard', "Job card returned · {$jc['job_no']}",
                "{$req->user['full_name']}: {$data['notes']}", null, null, null, "/job-cards/{$jc['job_card_id']}");
        }
        Response::json($this->full($this->find((int) $jc['job_card_id'])));
    }

    /** DELETE /api/job-cards/{id}  (Admin/Manager) */
    public function destroy(Request $req): void
    {
        $jc = $this->find($req->param('id'));
        $files = Database::all('SELECT file_path FROM job_card_photos WHERE job_card_id = ?', [$jc['job_card_id']]);
        Database::exec('DELETE FROM job_cards WHERE job_card_id = ?', [$jc['job_card_id']]);
        foreach ($files as $f) {
            FileStorage::delete($f['file_path']);
        }
        Response::message("Job card {$jc['job_no']} deleted");
    }

    // ------------------------------------------------------------------

    private function cleanReadings(mixed $in): array
    {
        $out = [];
        $errors = [];
        foreach (self::READINGS as $k) {
            $v = is_array($in) ? ($in[$k] ?? null) : null;
            if ($v === null || $v === '') {
                continue;
            }
            if (!is_numeric($v)) {
                $errors["readings.$k"] = 'Enter a number';
                continue;
            }
            $out[$k] = round((float) $v, 2);
        }
        if ($errors) {
            throw new HttpException(422, 'Readings must be numbers', $errors);
        }
        return $out;
    }

    private function cleanChecklist(mixed $in): array
    {
        $valid = [];
        foreach (self::CHECKLIST as $sec) {
            foreach (array_keys($sec['items']) as $k) {
                $valid[$k] = true;
            }
        }
        $out = [];
        foreach (is_array($in) ? $in : [] as $k => $v) {
            if (isset($valid[$k]) && in_array($v, ['SAT', 'UNSAT', 'NA'], true)) {
                $out[$k] = $v;
            }
        }
        return $out;
    }

    private function full(array $jc): array
    {
        $jc['readings'] = json_decode((string) $jc['readings'], true) ?: new \stdClass();
        $jc['checklist'] = json_decode((string) $jc['checklist'], true) ?: new \stdClass();
        $jc['photos'] = Database::all(
            'SELECT p.photo_id, p.kind, p.caption, p.width, p.height, p.size_bytes, p.created_at, e.full_name AS uploaded_by_name
               FROM job_card_photos p LEFT JOIN employees e ON e.employee_id = p.uploaded_by
              WHERE p.job_card_id = ? ORDER BY p.kind DESC, p.photo_id', [$jc['job_card_id']]);
        $jc['filters'] = \App\Services\GeneratorFilters::of((int) $jc['generator_id']);
        $jc['contract'] = empty($jc['contract_visit_id']) ? null : Database::one(
            'SELECT c.contract_id, c.contract_no, v.visit_no, v.planned_date,
                    (SELECT COUNT(*) FROM contract_visits x WHERE x.contract_id = c.contract_id) AS visit_count
               FROM contract_visits v JOIN contracts c ON c.contract_id = v.contract_id WHERE v.visit_id = ?', [$jc['contract_visit_id']]);
        return $jc;
    }

    /** Load a job card the current user may see; $editable also requires it to be Open/In Progress. */
    private function findAllowed(Request $req, bool $editable = false): array
    {
        $jc = $this->find($req->param('id'));
        $mine = in_array($req->userId(), [(int) $jc['assigned_employee_id'], (int) $jc['created_by']], true);
        if (!$req->isManager() && !$mine) {
            throw new HttpException(403, 'This job card is assigned to someone else');
        }
        if ($editable && !$req->owns($jc['assigned_employee_id'], $jc['created_by'])) {
            throw new HttpException(403, 'Only the technician this job card is assigned to (or who created it) can change it');
        }
        if ($editable && !in_array($jc['status'], ['Open', 'In Progress'], true)) {
            throw new HttpException(409, "This job card is {$jc['status']} and can no longer be changed" . ($req->isManager() ? '. Use "Return for correction" to reopen it' : ''));
        }
        return $jc;
    }

    private function find(int $id): array
    {
        return Database::one(self::SELECT . ' WHERE j.job_card_id = ?', [$id]) ?? throw HttpException::notFound('Job card');
    }
}
