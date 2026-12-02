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
use App\Services\{HistoryService, ReminderService};

$pdo = Database::pdo();
foreach (['notifications', 'reminders', 'enquiry_history', 'tasks', 'enquiries', 'customers', 'auth_tokens', 'employees'] as $t) {
    $pdo->exec("DELETE FROM $t");
    $pdo->exec("ALTER TABLE $t AUTO_INCREMENT = 1");
}

$hash = password_hash('Password@123', PASSWORD_DEFAULT);
$employees = [
    ['Surya Prakash',   'admin@neutrongen.com',   'Management',  'Admin'],
    ['Grace Wanjiru',   'manager@neutrongen.com', 'Operations',  'Manager'],
    ['Brian Otieno',    'brian@neutrongen.com',   'Service',     'Staff'],
    ['Faith Achieng',   'faith@neutrongen.com',   'Sales',       'Staff'],
    ['Kevin Mwangi',    'kevin@neutrongen.com',   'Technical',   'Staff'],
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
foreach ($customers as [$n, $co, $ph, $em, $loc, $addr]) {
    Database::insert('customers', ['customer_name' => $n, 'company_name' => $co, 'phone_number' => $ph,
        'email' => $em, 'location' => $loc, 'address' => $addr,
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
        'created_by' => 1, 'created_at' => $at($when),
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
            'created_by' => 1, 'created_at' => $at($when),
        ]);
        if ($tStatus === 'Overdue') {
            Database::insert('notifications', ['employee_id' => $emp, 'enquiry_id' => $id, 'task_id' => $tid, 'type' => 'Overdue',
                'title' => 'Task overdue', 'message' => "Task \"$title\" ($code) missed its deadline and is still incomplete.",
                'created_at' => $at($deadline . ' +1 hour')]);
        }
    }
    if ($status === 'Closed') {
        HistoryService::log($id, 'Closed', 'Completion confirmed and enquiry closed', 2, 'Completed', 'Closed');
    }
    if ($follow && !$done) {
        Database::insert('reminders', ['enquiry_id' => $id, 'employee_id' => $emp ?: 1, 'reminder_type' => 'Follow-up',
            'remind_at' => $at($follow), 'message' => "Follow up with customer on $code: $reason"]);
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
echo "Login with admin@neutrongen.com / Password@123 (also manager@, brian@, faith@, kevin@)\n";
