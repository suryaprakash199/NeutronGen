<?php
declare(strict_types=1);

/**
 * Demo data. Run AFTER schema.sql:
 *   php backend/database/seed.php
 * Creates employees (password for all: Password@123), customers, enquiries,
 * tasks and reminders with dates relative to today so the dashboard is populated.
 */

require dirname(__DIR__) . '/src/autoload.php';

use App\Core\Database;
use App\Services\ReminderService;

if (\App\Core\Env::get('APP_ENV', 'development') === 'production' && !in_array('--force', $argv ?? [], true)) {
    fwrite(STDERR, "Refusing to run: APP_ENV=production. seed.php DELETES ALL DATA and loads demo records.\n"
        . "Use database/create_admin.php on a live server. (Override with --force only if you really mean it.)\n");
    exit(1);
}

$pdo = Database::pdo();
foreach (['generator_filters', 'contract_billings', 'contract_visits', 'contracts', 'document_emails', 'quotation_items', 'quotations', 'delivery_note_items', 'delivery_notes', 'daily_update_replies', 'daily_updates', 'job_card_photos', 'job_cards', 'customer_generators', 'customer_sites', 'notifications', 'reminders', 'enquiry_history', 'tasks', 'enquiries', 'customers', 'auth_tokens', 'employees'] as $t) {
    $pdo->exec("DELETE FROM $t");
    $pdo->exec("ALTER TABLE $t AUTO_INCREMENT = 1");
}

$hash = password_hash('Password@123', PASSWORD_DEFAULT);
$employees = [
    ['Surya Prakash',   'admin@neutrongen.com',   'Management',  'Super Admin'],
    ['Grace Wanjiru',   'manager@neutrongen.com', 'Operations',  'Manager'],
    ['Brian Otieno',    'brian@neutrongen.com',   'Service',     'Employee'],
    ['Faith Achieng',   'faith@neutrongen.com',   'Sales',       'Employee'],
    ['Kevin Mwangi',    'kevin@neutrongen.com',   'Technical',   'Employee'],
    ['Peter Kamau',     'office@neutrongen.com',  'Administration', 'Admin'],
];
foreach ($employees as $i => [$name, $email, $dept, $role]) {
    Database::insert('employees', [
        'full_name' => $name, 'email' => $email, 'department' => $dept, 'role' => $role,
        'phone' => '+2547000000' . ($i + 10), 'password_hash' => $hash,
    ]);
}

$customers = [
    ['James Kariuki',  'Kariuki Hardware Ltd',     '+254712345601', 'james@kariukihardware.co.ke', 'Nairobi',  'Moi Avenue, Nairobi'],
    ['Mary Njeri',     'Sunrise Hospital',          '+254712345602', 'facilities@sunrisehosp.co.ke', 'Kiambu',  'Thika Road, Kiambu'],
    ['Peter Omondi',   'Lakeview Hotel',            '+254712345603', 'peter@lakeviewhotel.co.ke',    'Kisumu',  'Oginga Odinga St, Kisumu'],
    ['Aisha Hassan',   'Coastline Cold Storage',    '+254712345604', 'aisha@coastcold.co.ke',        'Mombasa', 'Nyali Road, Mombasa'],
    ['David Kiptoo',   'Eldoret Flour Mills',       '+254712345605', 'd.kiptoo@eldoretmills.co.ke',  'Eldoret', 'Uganda Road, Eldoret'],
    ['Lucy Wambui',    null,                         '+254712345606', 'lucy.wambui@gmail.com',        'Nakuru',  'Milimani Estate, Nakuru'],
    ['Samuel Mutua',   'Mutua Construction',        '+254712345607', 'sam@mutuaconstruction.co.ke',  'Machakos','Mlolongo, Machakos'],
    ['Esther Chebet',  'GreenLeaf Supermarket',     '+254712345608', 'esther@greenleaf.co.ke',       'Nairobi', 'Ngong Road, Nairobi'],
];
foreach ($customers as $ci => [$n, $co, $ph, $em, $loc, $addr]) {
    $isCo = $co !== null && $co !== '';
    Database::insert('customers', ['customer_type' => $isCo ? 'Company' : 'Private', 'customer_name' => $n, 'company_name' => $co ?: null,
        'kra_pin' => sprintf('%s%09d%s', $isCo ? 'P' : 'A', 51234000 + $ci * 7311, chr(65 + ($ci * 5) % 26)),
        'phone_number' => $ph, 'email' => $em, 'location' => $loc, 'address' => $addr,
        'payment_contact_name' => $isCo ? 'Accounts office' : $n, 'payment_contact_phone' => $ph,
        'payment_location' => $isCo ? "$co accounts office, $loc" : "$loc (pay on site)",
        'created_at' => date('Y-m-d H:i:s', strtotime('-' . rand(10, 60) . ' days'))]);
}

$at = fn(string $rel) => date('Y-m-d H:i:s', strtotime($rel));
// [customer, daysAgo/time, category, reason, priority, employee, status, expected, follow-up, tasks[[title, deadlineRel, status, progress]]]
$enquiries = [
    [1, '-12 days 09:15', 'Generator Sales',   'Quote for 100 kVA diesel generator', 'High',   4, 'Closed',      '-5 days',  null,
        [['Send formal quotation', '-10 days 17:00', 'Completed', 100], ['Site visit for sizing', '-8 days 12:00', 'Completed', 100]]],
    [2, '-9 days 11:40',  'Maintenance',       'Quarterly service for 250 kVA standby unit', 'Medium', 3, 'Completed', '-2 days', null,
        [['Oil, filter and coolant service', '-3 days 16:00', 'Completed', 100]]],
    [3, '-6 days 08:20',  'Repair',            'Generator fails to start after power outage', 'Urgent', 5, 'In Progress', '+1 day', '+0 days 16:00',
        [['Diagnose starter motor fault', '-2 days 17:00', 'Overdue', 40], ['Order replacement starter', '+1 day 12:00', 'Pending', 0]]],
    [4, '-4 days 14:05',  'Spare Parts',       'Needs AVR and fuel filters for 60 kVA Perkins', 'Medium', 4, 'Waiting for Customer', '+3 days', '+1 day 10:00',
        [['Confirm part numbers with customer', '+1 day 10:00', 'In Progress', 50]]],
    [5, '-3 days 10:30',  'Installation',      'Install 500 kVA generator with ATS at the mill', 'High', 5, 'In Progress', '+10 days', '+2 days 09:00',
        [['Prepare installation plan', '-1 day 17:00', 'Overdue', 70], ['Deliver generator to site', '+5 days 09:00', 'Pending', 0]]],
    [6, '-1 day 16:45',   'Technical Support', 'Home generator surging under load', 'Low', 3, 'Assigned', '+2 days', '+0 days 18:00',
        [['Call customer with troubleshooting steps', '+0 days 18:30', 'Pending', 0]]],
    [7, '-0 days 09:10',  'Generator Sales',   'Rental vs purchase options for site power', 'Medium', 4, 'New', '+5 days', '+1 day 11:00', []],
    [8, '-0 days 11:25',  'Maintenance',       'Annual maintenance contract enquiry', 'Medium', null, 'New', '+7 days', null, []],
    [1, '-0 days 13:50',  'Repair',            'Oil leak noticed on the 100 kVA unit', 'High', 3, 'In Progress', '+1 day', '+0 days 17:30',
        [['Inspect gasket and seals', '+0 days 17:00', 'In Progress', 30]]],
    [3, '-20 days 10:00', 'Maintenance',       'Load bank testing request', 'Low', 5, 'Closed', '-15 days', null,
        [['Run load bank test', '-17 days 12:00', 'Completed', 100]]],
    [2, '-15 days 15:00', 'Other',             'Request for noise compliance certificate', 'Low', 2, 'Pending', '-1 day', null, []],
];

foreach ($enquiries as $n => [$cust, $when, $cat, $reason, $prio, $emp, $status, $expected, $follow, $tasks]) {
    $done = in_array($status, ['Completed', 'Closed'], true);
    $id = Database::insert('enquiries', [
        'enquiry_code' => 'TMP' . $n, 'customer_id' => $cust, 'call_datetime' => $at($when), 'category' => $cat,
        'reason_for_call' => $reason, 'description' => "Customer called regarding: $reason.",
        'priority' => $prio, 'assigned_employee_id' => $emp, 'status' => $status,
        'expected_completion_date' => date('Y-m-d', strtotime($expected)),
        'follow_up_date' => $follow ? $at($follow) : null,
        'work_performed' => $done ? 'Work carried out as requested and tested with the customer.' : null,
        'actual_completion_date' => $done ? $at($expected . ' 15:00') : null,
        'completion_confirmed' => $status === 'Closed' ? 1 : 0,
        'closed_at' => $status === 'Closed' ? $at($expected . ' 16:00') : null,
        'closed_by' => $status === 'Closed' ? 2 : null,
        'created_by' => [1, 2, 2, 5][$n % 4], 'created_at' => $at($when),
    ]);
    $code = sprintf('ENQ-%s-%05d', date('Y', strtotime($when)), $id);
    Database::exec('UPDATE enquiries SET enquiry_code = ? WHERE enquiry_id = ?', [$code, $id]);
    Database::insert('enquiry_history', ['enquiry_id' => $id, 'action' => 'Created', 'new_status' => 'New',
        'details' => 'Enquiry logged from incoming call', 'changed_by' => 1, 'changed_at' => $at($when)]);
    if ($emp) {
        Database::insert('enquiry_history', ['enquiry_id' => $id, 'action' => 'Assigned', 'old_status' => 'New', 'new_status' => 'Assigned',
            'details' => 'Assigned to ' . $employees[$emp - 1][0], 'changed_by' => 1, 'changed_at' => $at($when . ' +5 minutes')]);
    }
    foreach ($tasks as [$title, $deadline, $tStatus, $progress]) {
        $tid = Database::insert('tasks', [
            'enquiry_id' => $id, 'title' => $title, 'description' => "$title for $code", 'assigned_employee_id' => $emp,
            'priority' => $prio, 'status' => $tStatus, 'progress' => $progress, 'deadline' => $at($deadline),
            'work_performed' => $tStatus === 'Completed' ? 'Done and verified.' : null,
            'completed_at' => $tStatus === 'Completed' ? $at($deadline . ' -2 hours') : null,
            'overdue_notified_at' => $tStatus === 'Overdue' ? $at($deadline . ' +1 hour') : null,
            'created_by' => [1, 2, 2, 5][$n % 4], 'created_at' => $at($when),
        ]);
        if ($tStatus === 'Overdue') {
            Database::insert('notifications', ['employee_id' => $emp, 'enquiry_id' => $id, 'task_id' => $tid, 'type' => 'Overdue',
                'title' => 'Task overdue', 'message' => "Task \"$title\" ($code) missed its deadline and is still incomplete.",
                'created_at' => $at($deadline . ' +1 hour')]);
        }
    }
    if ($done) {
        Database::insert('enquiry_history', ['enquiry_id' => $id, 'action' => 'Completed', 'old_status' => 'In Progress', 'new_status' => 'Completed',
            'details' => 'Work performed: Work carried out as requested and tested with the customer.', 'changed_by' => $emp, 'changed_at' => $at($expected . ' 15:00')]);
    }
    if ($status === 'Closed') {
        Database::insert('enquiry_history', ['enquiry_id' => $id, 'action' => 'Closed', 'old_status' => 'Completed', 'new_status' => 'Closed',
            'details' => 'Completion confirmed and enquiry closed', 'changed_by' => 2, 'changed_at' => $at($expected . ' 16:00')]);
    }
    if ($follow && !$done) {
        Database::insert('reminders', ['enquiry_id' => $id, 'employee_id' => $emp ?: 1, 'reminder_type' => 'Follow-up',
            'remind_at' => $at($follow), 'message' => "Follow up with customer on $code: $reason"]);
    }
}

// Customer ratings for the closed demo enquiries
Database::exec("UPDATE enquiries SET customer_rating = 5, customer_feedback = ? WHERE enquiry_id = 1",
    ['Quotation was clear and the site visit was on time. Very professional team.']);
Database::exec("UPDATE enquiries SET customer_rating = 4, customer_feedback = ? WHERE enquiry_id = 10",
    ['Load bank test done quickly. Report could have come a day earlier.']);

// ---- Six months of history so the trend chart and reports have shape ----------
$reasons = [
    ['Generator Sales', 'Quote for 30 kVA silent generator'], ['Maintenance', 'Scheduled 500-hour service'],
    ['Repair', 'Low oil pressure alarm'], ['Spare Parts', 'Air and fuel filter set'],
    ['Installation', 'ATS panel installation'], ['Technical Support', 'Controller showing fault code'],
    ['Maintenance', 'Battery and coolant check'], ['Repair', 'Alternator not charging'],
];
$feedback = [
    5 => ['Excellent service, technician explained everything.', 'Fast response and the generator runs perfectly now.', 'Great team, will use again for our other sites.'],
    4 => ['Good work, arrived a little late but fixed the issue.', 'Happy with the service and fair pricing.'],
    3 => ['Job done but took two visits to sort out.'],
];
mt_srand(42);
$perMonth = [3, 5, 4, 6, 8];               // 5 months ago .. 1 month ago
foreach ($perMonth as $i => $count) {
    $monthsAgo = 5 - $i;
    for ($k = 0; $k < $count; $k++) {
        [$cat, $reason] = $reasons[mt_rand(0, count($reasons) - 1)];
        $day = mt_rand(1, 26);
        $when = date('Y-m-d H:i:s', strtotime(date('Y-m-01', strtotime("-$monthsAgo months")) . " +" . ($day - 1) . " days " . mt_rand(8, 16) . ':' . str_pad((string) mt_rand(0, 59), 2, '0', STR_PAD_LEFT)));
        $doneAt = date('Y-m-d H:i:s', strtotime($when . ' +' . mt_rand(1, 4) . ' days'));
        $rating = [5, 5, 4, 5, 4, 3][mt_rand(0, 5)];
        $emp = mt_rand(3, 5);
        $id = Database::insert('enquiries', [
            'enquiry_code' => 'H' . $monthsAgo . '-' . $k, 'customer_id' => mt_rand(1, 8), 'call_datetime' => $when,
            'category' => $cat, 'reason_for_call' => $reason, 'priority' => ['Low', 'Medium', 'Medium', 'High'][mt_rand(0, 3)],
            'assigned_employee_id' => $emp, 'status' => 'Closed', 'expected_completion_date' => date('Y-m-d', strtotime($doneAt)),
            'work_performed' => 'Work completed and tested with the customer.', 'actual_completion_date' => $doneAt,
            'completion_confirmed' => 1, 'closed_at' => $doneAt, 'closed_by' => 2,
            'customer_rating' => $rating, 'customer_feedback' => $feedback[$rating][mt_rand(0, count($feedback[$rating]) - 1)],
            'created_by' => 1, 'created_at' => $when,
        ]);
        Database::exec('UPDATE enquiries SET enquiry_code = ? WHERE enquiry_id = ?', [sprintf('ENQ-%s-%05d', date('Y', strtotime($when)), $id), $id]);
        Database::insert('enquiry_history', ['enquiry_id' => $id, 'action' => 'Created', 'new_status' => 'New',
            'details' => 'Enquiry logged from incoming call', 'changed_by' => 1, 'changed_at' => $when]);
        Database::insert('enquiry_history', ['enquiry_id' => $id, 'action' => 'Closed', 'old_status' => 'Completed', 'new_status' => 'Closed',
            'details' => "Completion confirmed and enquiry closed. Customer rating $rating/5.", 'changed_by' => 2, 'changed_at' => $doneAt]);
    }
}

// ---- Customer generators -------------------------------------------------------
$d = fn(string $rel) => date('Y-m-d', strtotime($rel));
$gens = [
    // customer, name, brand, model, kVA, serial, engine, air, oil, fuel, sep, oilL, coolL, tankL, battery, site, installed, hrs, last, next, warranty, status
    [1, 'Main standby unit', 'Perkins', 'P110-3', 100, 'PK110-23-0412', 'Perkins 1104C-44TAG2', 'CH11217', '2654407', '26560201', '130306380', 13.6, 21, 230, '12V 100Ah', 'Moi Avenue warehouse', '-3 years', 6120, '-2 months', '+1 month', '-2 months', 'Active'],
    [2, 'Hospital standby A', 'Cummins', 'C250 D5', 250, 'CM250-21-7781', 'Cummins 6CTAA8.3-G2', 'AH1135', 'LF9009', 'FF5052', 'FS1280', 27.6, 39, 500, '24V 2x120Ah', 'Main theatre block', '-5 years', 11840, '-20 days', '+70 days', '-1 year', 'Active'],
    [2, 'Hospital standby B', 'Cummins', 'C150 D5', 150, 'CM150-22-1032', 'Cummins 6BTAA5.9-G2', 'AH1141', 'LF3349', 'FF5488', 'FS1280', 16.4, 25, 350, '24V 2x100Ah', 'Outpatient wing', '-4 years', 8030, '-4 months', '-1 week', '-2 years', 'Active'],
    [3, 'Hotel prime power', 'FG Wilson', 'P200-3', 200, 'FGW200-20-5590', 'Perkins 1106A-70TAG3', 'CH11558', '2654408', '4461492', '130306380', 18, 30, 400, '24V 2x100Ah', 'Back of house plant room', '-6 years', 15200, '-10 days', '+80 days', '-3 years', 'Under Repair'],
    [4, 'Cold room backup', 'Caterpillar', 'DE110E2', 110, 'CAT110-19-3307', 'C4.4', '2463685', '1R-0739', '360-8960', '326-1641', 11.5, 19, 260, '12V 120Ah', 'Cold room 2', '-7 years', 17650, '-1 month', '+2 months', '-4 years', 'Active'],
    [5, 'Mill line generator', 'Perkins', 'P500-5', 500, 'PK500-24-0091', 'Perkins 2506A-E15TAG2', 'CH10930', '2654403', '26560145', '4461376', 63, 79, 900, '24V 2x200Ah', 'Mill floor substation', '-1 week', 0, null, '+3 months', '+2 years', 'Standby'],
    [6, 'Home generator', 'Honda', 'EP6500', 6.5, 'HON65-22-4410', 'GX390', '17210-ZE3-505', '15400-PLM-A02', '16900-ZE2-W02', null, 1.1, null, 27, null, 'Home, Milimani', '-2 years', 780, '-6 months', '-3 weeks', '-1 month', 'Active'],
    [7, 'Site power unit', 'Atlas Copco', 'QAS 60', 60, 'AC60-21-8820', 'Kubota V3800DI-T', 'R7-1206', 'HH164-32430', '1G311-43560', null, 13.2, 14, 165, '12V 100Ah', 'Mlolongo site yard', '-3 years', 9040, '-3 months', '+10 days', '-1 year', 'Active'],
];
foreach ($gens as [$cu, $nm, $br, $mo, $kva, $sn, $en, $af, $of, $ff, $ws, $oil, $cool, $tank, $bat, $site, $inst, $hrs, $last, $next, $war, $st]) {
    $gid = Database::insert('customer_generators', [
        'customer_id' => $cu, 'generator_name' => $nm, 'brand' => $br, 'model' => $mo, 'kva_rating' => $kva, 'serial_number' => $sn,
        'engine_model' => $en, 'oil_capacity_litres' => $oil, 'coolant_capacity_litres' => $cool,
        'fuel_tank_capacity_litres' => $tank, 'battery_spec' => $bat, 'site_location' => $site, 'installation_date' => $d($inst),
        'running_hours' => $hrs, 'last_service_date' => $last ? $d($last) : null, 'next_service_date' => $d($next),
        'warranty_expiry' => $d($war), 'status' => $st, 'created_by' => 1,
    ]);
    $rows = [];
    foreach (['Air' => $af, 'Oil' => $of, 'Fuel' => $ff, 'Fuel/water separator' => $ws] as $type => $pn) {
        if ($pn) {
            $rows[] = ['filter_type' => $type, 'part_no' => $pn, 'quantity' => 1];
        }
    }
    App\Services\GeneratorFilters::save($gid, $rows);
}
// Big engines: several filters of a type, with equivalent part numbers
App\Services\GeneratorFilters::save(2, [
    ['filter_type' => 'Air', 'part_no' => 'AH1135', 'equivalents' => 'P181052, AF25139M', 'quantity' => 2],
    ['filter_type' => 'Air', 'part_no' => 'AH1141', 'equivalents' => 'P532966', 'quantity' => 2],
    ['filter_type' => 'Oil', 'part_no' => 'LF9009', 'equivalents' => 'B7577, P553000', 'quantity' => 6],
    ['filter_type' => 'Bypass oil', 'part_no' => 'LF777', 'equivalents' => 'BD7155', 'quantity' => 1],
    ['filter_type' => 'Fuel', 'part_no' => 'FF5052', 'equivalents' => 'BF7587, P550440', 'quantity' => 2],
    ['filter_type' => 'Fuel/water separator', 'part_no' => 'FS1280', 'equivalents' => 'BF1259', 'quantity' => 1],
    ['filter_type' => 'Coolant', 'part_no' => 'WF2071', 'equivalents' => 'BW5074, P552071', 'quantity' => 1],
    ['filter_type' => 'Crankcase breather', 'part_no' => 'CV50633', 'quantity' => 1],
]);

// ---- Sites: one per distinct generator location, then link generators -------
Database::exec("INSERT IGNORE INTO customer_sites (customer_id, site_name)
                SELECT DISTINCT customer_id, COALESCE(NULLIF(TRIM(site_location), ''), 'Main Site') FROM customer_generators");
Database::exec("UPDATE customer_generators g JOIN customer_sites s ON s.customer_id = g.customer_id
                   AND s.site_name = COALESCE(NULLIF(TRIM(g.site_location), ''), 'Main Site') SET g.site_id = s.site_id");
$siteInfo = [
    'Moi Avenue warehouse' => ['Moi Avenue', 'Nairobi', 'Joseph (storekeeper)', '+254711000201'],
    'Main theatre block' => ['Thika Road', 'Kiambu', 'Eng. Wairimu', '+254711000202'],
    'Outpatient wing' => ['Thika Road', 'Kiambu', 'Eng. Wairimu', '+254711000202'],
    'Back of house plant room' => ['Oginga Odinga St', 'Kisumu', 'Otieno (maintenance)', '+254711000203'],
    'Cold room 2' => ['Nyali Road', 'Mombasa', 'Hassan', '+254711000204'],
    'Mill floor substation' => ['Uganda Road', 'Eldoret', 'Kiprop', '+254711000205'],
    'Home, Milimani' => ['Milimani Estate', 'Nakuru', 'Lucy Wambui', '+254712345606'],
    'Mlolongo site yard' => ['Mombasa Road, Mlolongo', 'Machakos', 'Site foreman', '+254711000207'],
];
foreach ($siteInfo as $name => [$addr, $town, $contact, $phone]) {
    Database::exec('UPDATE customer_sites SET address = ?, town = ?, contact_person = ?, contact_phone = ? WHERE site_name = ?',
        [$addr, $town, $contact, $phone, $name]);
}
// A second site for Kariuki Hardware with its own generator
$ruiru = Database::insert('customer_sites', ['customer_id' => 1, 'site_name' => 'Ruiru branch', 'address' => 'Kamiti Road', 'town' => 'Ruiru',
    'contact_person' => 'Branch manager', 'contact_phone' => '+254711000208', 'maps_url' => 'https://maps.google.com/?q=Ruiru']);
Database::insert('customer_generators', ['customer_id' => 1, 'site_id' => $ruiru, 'generator_name' => 'Branch backup', 'brand' => 'Perkins',
    'model' => 'P33-3', 'kva_rating' => 33, 'serial_number' => 'PK33-22-1188', 'engine_model' => 'Perkins 1103A-33TG1', 'year_of_manufacture' => 2022,
    'oil_capacity_litres' => 8.3,
    'coolant_capacity_litres' => 10.5, 'site_location' => 'Ruiru branch', 'running_hours' => 1420, 'next_service_date' => $d('+45 days'), 'status' => 'Active', 'created_by' => 1]);
App\Services\GeneratorFilters::save((int) Database::scalar("SELECT generator_id FROM customer_generators WHERE serial_number = 'PK33-22-1188'"), [
    ['filter_type' => 'Air', 'part_no' => 'CV20946', 'quantity' => 1], ['filter_type' => 'Oil', 'part_no' => '2654403', 'quantity' => 1],
    ['filter_type' => 'Fuel', 'part_no' => '26560201', 'quantity' => 1]]);
Database::exec("UPDATE customer_generators SET year_of_manufacture = 2012 WHERE generator_id = 4");

// ---- Record creators (for edit permissions): customer = whoever logged its first enquiry ----
Database::exec("UPDATE customers c SET created_by = (SELECT e.created_by FROM enquiries e WHERE e.customer_id = c.customer_id ORDER BY e.enquiry_id LIMIT 1)");
Database::exec("UPDATE customer_sites s JOIN customers c ON c.customer_id = s.customer_id SET s.created_by = c.created_by");
Database::exec("UPDATE customer_generators g JOIN customers c ON c.customer_id = g.customer_id SET g.created_by = c.created_by");
Database::exec("UPDATE customer_generators SET year_of_manufacture = YEAR(installation_date) WHERE year_of_manufacture IS NULL AND installation_date IS NOT NULL");

// ---- Job cards (open and in progress; completed ones need real photos) -------
$jc1 = Database::insert('job_cards', ['job_no' => 'TMP1', 'generator_id' => 4, 'site_id' => Database::scalar('SELECT site_id FROM customer_generators WHERE generator_id = 4'),
    'customer_id' => 3, 'enquiry_id' => 3, 'visit_type' => 'Repair', 'status' => 'In Progress', 'assigned_employee_id' => 5, 'job_date' => $d('today'),
    'customer_complaint' => 'Generator fails to start after power outage',
    'readings' => json_encode(['volts_ll' => 415, 'volts_ln' => 240, 'speed_rpm' => 1500, 'frequency_hz' => 50, 'oil_pressure_bar' => 5.6, 'coolant_temp_c' => 78]),
    'hours_run' => 15210, 'work_done' => "- Checked starter motor and battery\n- Starter solenoid faulty, replacement ordered",
    'created_by' => 2]);
$jc2 = Database::insert('job_cards', ['job_no' => 'TMP2', 'generator_id' => 7, 'site_id' => Database::scalar('SELECT site_id FROM customer_generators WHERE generator_id = 7'),
    'customer_id' => 7, 'visit_type' => 'Service', 'status' => 'Open', 'assigned_employee_id' => 3, 'job_date' => $d('+1 day'),
    'customer_complaint' => 'Scheduled 500-hour service', 'created_by' => 2]);
foreach ([$jc1, $jc2] as $j) {
    Database::exec('UPDATE job_cards SET job_no = ? WHERE job_card_id = ?', [sprintf('JC-%s-%05d', date('Y'), $j), $j]);
}

// ---- Daily work updates with a manager reply ------------------------------------
$du = [
    [3, '-1 day', 'Sunrise Hospital (Thika Rd)', "Quarterly service on 250 kVA unit: oil, filters, coolant top-up. Load tested OK.", 'Coolant hose clip worn on standby B', 'Replace clip at Sunrise, then Lakeview follow-up'],
    [5, '-1 day', 'Lakeview Hotel, Kisumu', 'Diagnosed no-start: starter solenoid faulty. Ordered replacement.', 'Part arrives in 2 days', 'Mill installation planning with Kiprop'],
    [3, 'today', 'Sunrise Hospital', 'Replaced coolant hose clip on standby B. Ran 20 min test.', null, 'Lakeview Hotel call-out'],
];
foreach ($du as [$emp, $when, $sites, $work, $issues, $plan]) {
    $uid = Database::insert('daily_updates', ['employee_id' => $emp, 'work_date' => $d($when), 'sites_visited' => $sites, 'work_done' => $work,
        'issues' => $issues, 'plan_tomorrow' => $plan, 'created_at' => $at($when . ' 17:30')]);
    if ($emp === 5) {
        Database::insert('daily_update_replies', ['update_id' => $uid, 'employee_id' => 2, 'comment' => 'Thanks Kevin. Call the customer once the solenoid arrives.',
            'created_at' => $at($when . ' 18:05')]);
    }
}

// A couple of already-sent reminders for history, and welcome notifications
Database::insert('reminders', ['enquiry_id' => 2, 'employee_id' => 3, 'reminder_type' => 'Due Date', 'remind_at' => $at('-4 days 14:00'),
    'message' => 'Service visit due tomorrow', 'status' => 'Sent', 'sent_at' => $at('-4 days 14:00')]);
foreach ([1, 2, 3, 4, 5] as $e) {
    Database::insert('notifications', ['employee_id' => $e, 'type' => 'System', 'title' => 'Welcome to NeutronGen',
        'message' => 'Your enquiry & follow-up workspace is ready.', 'is_read' => 1, 'read_at' => $at('-1 day'), 'created_at' => $at('-13 days')]);
}
Database::insert('notifications', ['employee_id' => 1, 'enquiry_id' => 7, 'type' => 'Assignment', 'title' => 'New enquiry logged',
    'message' => 'Samuel Mutua asked about rental vs purchase options.', 'created_at' => $at('-0 days 09:12')]);

echo "Seeded. Run reminders: " . json_encode(ReminderService::process()) . PHP_EOL;
echo "Login with admin@neutrongen.com / Password@123 (Super Admin; also office@ = Admin, manager@, brian@, faith@, kevin@)\n";

// ---- Delivery notes: one delivered (signed), one draft ----
$enqForDn = Database::one("SELECT e.enquiry_id, e.customer_id, e.site_id, e.generator_id FROM enquiries e WHERE e.generator_id IS NOT NULL ORDER BY e.enquiry_id LIMIT 1")
    ?? Database::one('SELECT enquiry_id, customer_id, site_id, generator_id FROM enquiries ORDER BY enquiry_id LIMIT 1');
if ($enqForDn) {
    $mk = function (array $e, string $status, int $by, array $items, ?string $receiver) {
        $id = Database::insert('delivery_notes', [
            'dn_no' => 'TMP-' . bin2hex(random_bytes(3)), 'enquiry_id' => $e['enquiry_id'], 'customer_id' => $e['customer_id'],
            'site_id' => $e['site_id'], 'generator_id' => $e['generator_id'], 'dn_date' => date('Y-m-d'), 'status' => $status,
            'delivered_by' => $by, 'created_by' => 2, 'vehicle_no' => 'KDA 123X', 'received_by_name' => $receiver,
            'delivered_at' => $status === 'Delivered' ? date('Y-m-d H:i:s') : null,
        ]);
        Database::exec('UPDATE delivery_notes SET dn_no = ? WHERE dn_id = ?', [sprintf('DN-%s-%05d', date('Y'), $id), $id]);
        foreach ($items as $i => [$d, $pn, $q, $u]) {
            Database::insert('delivery_note_items', ['dn_id' => $id, 'line_no' => $i + 1, 'description' => $d, 'part_number' => $pn, 'quantity' => $q, 'unit' => $u]);
        }
        return $id;
    };
    $mk($enqForDn, 'Delivered', 5, [['Oil filter', '2654407', 1, 'pcs'], ['Engine oil 15W-40', null, 18, 'litres'], ['Fuel filter', '26560201', 2, 'pcs']], 'Site supervisor');
    $mk($enqForDn, 'Draft', 5, [['Battery 12V 100Ah', null, 1, 'pcs']], null);
}

// Reset quotation settings to their defaults
Database::exec("DELETE FROM app_settings WHERE setting_key IN ('quote_signature_path','quote_stamp_path')");
Database::exec("UPDATE app_settings SET setting_value = '1' WHERE setting_key = 'quote_start_seq'");
Database::exec("UPDATE app_settings SET setting_value = '' WHERE setting_key IN ('quote_delivery','quote_exclusions')");

// ---- Quotations: a sent overhaul quotation with one revision in draft, and an accepted one ----
$qe = Database::one("SELECT e.enquiry_id, e.customer_id, e.site_id, e.generator_id FROM enquiries e WHERE e.category IN ('Repair','Maintenance') ORDER BY e.enquiry_id LIMIT 1");
if ($qe) {
    $mkq = function (array $e, int $seq, int $rev, string $status, string $subject, array $lines, ?int $parent = null) {
        $id = Database::insert('quotations', [
            'quote_year' => (int) date('Y'), 'quote_seq' => $seq, 'revision' => $rev, 'quote_no' => App\Controllers\QuotationController::formatNo((int) date('Y'), $seq, $rev),
            'parent_id' => $parent, 'enquiry_id' => $e['enquiry_id'], 'customer_id' => $e['customer_id'], 'site_id' => $e['site_id'], 'generator_id' => $e['generator_id'],
            'quote_date' => date('Y-m-d', strtotime('-' . (3 - $rev) . ' days')), 'status' => $status, 'currency' => 'KES', 'vat_mode' => 'Excluded',
            'to_block' => "Lakeview Hotel\nOginga Odinga St\nKisumu, Kenya", 'attn_name' => 'Peter Omondi', 'attn_email' => 'accounts@lakeviewhotel.co.ke',
            'salutation' => 'Dear Sir', 'subject' => $subject,
            'payment_terms' => "80% along with order\n20% immediately on completion of work",
            'validity' => 'Our offer is valid for 30 days from the date of our offer and thereafter subject to our written confirmation',
            'closing' => 'Thanking you in advance and assuring of our best services always.', 'signatory_name' => 'M. Kumar', 'signatory_title' => 'Managing Director',
            'sent_at' => $status !== 'Draft' ? date('Y-m-d H:i:s') : null, 'created_by' => 2,
        ]);
        $sub = 0;
        foreach ($lines as $i => [$d, $q, $u, $p]) {
            $t = ($q ?? 1) * $p; $sub += $t;
            Database::insert('quotation_items', ['quotation_id' => $id, 'line_no' => $i + 1, 'description' => $d, 'quantity' => $q, 'unit' => $u, 'unit_price' => $p, 'line_total' => $t]);
        }
        Database::exec('UPDATE quotations SET subtotal = ?, total = ? WHERE quotation_id = ?', [$sub, $sub, $id]);
        return $id;
    };
    $overhaul = [['Top overhaul gasket kit complete', 1, null, 24000], ['Bottom overhaul gasket kit complete', 1, null, 25500], ['Piston rings complete set std', 1, 'set', 42500],
        ['Fan belt and alternator belt', 1, 'set', 3250], ['Air filter', 1, 'pc', 5650], ['Oil filter', 1, 'pc', 1950], ['Fuel filter', 1, 'pc', 2150],
        ['Engine oil', 10, 'Lts', 700], ['Engine coolant', 10, 'Lts', 400], ['Labour for the above', null, null, 45000]];
    $q1 = $mkq($qe, 1, 0, 'Sent', 'Overhaul of 60KVA Perkins Generator', $overhaul);
    $mkq($qe, 1, 1, 'Draft', 'Overhaul of 60KVA Perkins Generator', array_slice($overhaul, 3), $q1);
    $mkq($qe, 2, 0, 'Accepted', 'Service of 60KVA Perkins Generator', [['Oil filter', 1, 'pc', 1950], ['Engine oil', 10, 'Lts', 700], ['Labour', null, null, 8000]]);
}

// ---- Customer approval: demo enquiries were approved by phone; one waits for approval, one was declined ----
Database::exec("UPDATE enquiries e JOIN customers c ON c.customer_id = e.customer_id
                   SET e.approved_by_name = c.customer_name, e.approval_method = 'Phone call', e.approved_on = DATE(e.call_datetime),
                       e.approval_recorded_by = e.created_by, e.approval_recorded_at = e.call_datetime
                 WHERE e.approval_method IS NULL AND e.status NOT IN ('Awaiting Approval','Declined')");
$mkWait = function (int $cust, string $when, string $cat, string $reason, string $prio, string $status, ?string $declined = null, ?string $follow = null) use ($at) {
    $id = Database::insert('enquiries', ['enquiry_code' => 'TMPA' . mt_rand(), 'customer_id' => $cust, 'call_datetime' => $at($when), 'category' => $cat,
        'reason_for_call' => $reason, 'description' => "Customer called regarding: $reason.", 'priority' => $prio, 'status' => $status,
        'declined_reason' => $declined, 'declined_at' => $declined ? $at('-1 day 15:00') : null, 'follow_up_date' => $follow ? $at($follow) : null,
        'created_by' => 2, 'created_at' => $at($when)]);
    Database::exec('UPDATE enquiries SET enquiry_code = ? WHERE enquiry_id = ?', [sprintf('ENQ-%s-%05d', date('Y'), $id), $id]);
    Database::insert('enquiry_history', ['enquiry_id' => $id, 'action' => 'Created', 'new_status' => 'Awaiting Approval',
        'details' => 'Enquiry logged from incoming call', 'changed_by' => 2, 'changed_at' => $at($when)]);
    Database::insert('enquiry_history', ['enquiry_id' => $id, 'action' => 'Awaiting Approval',
        'details' => "Waiting for the customer's approval before an engineer is assigned", 'changed_by' => 2, 'changed_at' => $at($when)]);
    if ($declined) {
        Database::insert('enquiry_history', ['enquiry_id' => $id, 'action' => 'Declined', 'old_status' => 'Awaiting Approval', 'new_status' => 'Declined',
            'details' => "Customer declined: $declined. Follow-up call on " . date('d M Y', strtotime($follow)), 'changed_by' => 2, 'changed_at' => $at('-1 day 15:00')]);
        Database::insert('reminders', ['enquiry_id' => $id, 'employee_id' => 2, 'reminder_type' => 'Follow-up', 'remind_at' => $at($follow),
            'message' => "Follow up with customer: customer declined ($declined). Call again."]);
    }
    return $id;
};
$mkWait(3, '-0 days 09:20', 'Repair', 'Generator trips on load, possible AVR fault', 'High', 'Awaiting Approval');
$mkWait(5, '-3 days 11:05', 'Installation', 'New 30 kVA standby generator for the clinic', 'Medium', 'Declined', 'Price too high, comparing other quotes', '+6 days 10:00');

// ---- Annual service contracts: one ending soon (quarterly, last visit overdue), one half-yearly ----
$mkc = function (int $customer, int $gen, string $start, int $interval, float $value, string $cycle, string $title, ?int $engineer) {
    $seq = (int) Database::scalar('SELECT COALESCE(MAX(contract_seq), 0) + 1 FROM contracts');
    $year = (int) substr($start, 0, 4);
    $id = Database::insert('contracts', ['contract_no' => App\Controllers\ContractController::number($seq, $year), 'contract_seq' => $seq, 'contract_year' => $year,
        'customer_id' => $customer, 'generator_id' => $gen, 'title' => $title, 'start_date' => $start, 'end_date' => App\Services\ContractService::defaultEnd($start),
        'interval_months' => $interval, 'contract_value' => $value, 'billing_cycle' => $cycle, 'default_employee_id' => $engineer, 'created_by' => 2,
        'created_at' => $start . ' 09:00:00']);
    App\Services\ContractService::planVisits($id);
    App\Services\ContractService::planBillings($id);
    return $id;
};
$c1 = $mkc(2, 2, date('Y-m-01', strtotime('first day of -11 months')), 3, 300000, 'Quarterly', 'Annual maintenance contract', 5);
Database::exec("UPDATE contract_visits SET status = 'Planned', notes = NULL WHERE contract_id IN (?, ?)", [$c1, $c1]);
$visits = Database::all('SELECT * FROM contract_visits WHERE contract_id = ? ORDER BY visit_no', [$c1]);
foreach ($visits as $i => $v) {
    if ($i < count($visits) - 1) {
        Database::exec("UPDATE contract_visits SET status = 'Done', notes = NULL, done_date = DATE_ADD(planned_date, INTERVAL 3 DAY) WHERE visit_id = ?", [$v['visit_id']]);
        App\Services\ContractService::shiftAfterDone((int) $v['visit_id']);   // next visits follow the real date
    } else {
        App\Services\ContractService::createVisitJobs((int) $v['visit_id'], 2);   // last visit: job cards created, not done yet (overdue)
    }
}
Database::exec("UPDATE contract_billings SET status = 'Paid', invoice_ref = CONCAT('INV-', 1040 + bill_no), invoiced_at = due_date, paid_at = DATE_ADD(due_date, INTERVAL 12 DAY)
                 WHERE contract_id = ? AND bill_no < 4", [$c1]);
$c2 = $mkc(1, 1, date('Y-m-01', strtotime('first day of -5 months')), 6, 150000, 'Yearly', 'Annual maintenance contract', 4);
Database::exec("UPDATE contract_visits SET status = 'Planned', notes = NULL WHERE contract_id = ?", [$c2]);
Database::exec("UPDATE contract_visits SET status = 'Done', notes = NULL, done_date = DATE_ADD(planned_date, INTERVAL 1 DAY) WHERE contract_id = ? AND visit_no = 1", [$c2]);
App\Services\ContractService::shiftAfterDone((int) Database::scalar('SELECT visit_id FROM contract_visits WHERE contract_id = ? AND visit_no = 1', [$c2]));
Database::exec("UPDATE contract_billings SET status = 'Paid', invoice_ref = 'INV-1061', invoiced_at = due_date, paid_at = DATE_ADD(due_date, INTERVAL 20 DAY) WHERE contract_id = ?", [$c2]);
// Sunrise Hospital's second generator: its own contract, serviced every 6 months
$c3 = $mkc(2, 3, date('Y-m-01', strtotime('first day of -8 months')), 6, 180000, 'Half-yearly', 'Annual maintenance contract', 3);
Database::exec("UPDATE contract_visits SET status = 'Planned', notes = NULL WHERE contract_id = ?", [$c3]);
Database::exec("UPDATE contract_visits SET status = 'Done', done_date = DATE_ADD(planned_date, INTERVAL 5 DAY) WHERE contract_id = ? AND visit_no = 1", [$c3]);
App\Services\ContractService::shiftAfterDone((int) Database::scalar('SELECT visit_id FROM contract_visits WHERE contract_id = ? AND visit_no = 1', [$c3]));
Database::exec("UPDATE contract_billings SET status = 'Paid', invoice_ref = 'INV-1050', invoiced_at = due_date, paid_at = DATE_ADD(due_date, INTERVAL 9 DAY) WHERE contract_id = ? AND bill_no = 1", [$c3]);
echo "Contracts: " . Database::scalar('SELECT GROUP_CONCAT(contract_no) FROM contracts') . PHP_EOL;
