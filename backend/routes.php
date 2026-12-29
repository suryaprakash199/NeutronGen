<?php
declare(strict_types=1);

use App\Controllers\{ContractController, ScheduleController, ServiceStatusController, SystemController, DocumentEmailController, QuotationController, SettingsController, DeliveryNoteController, AuthController, CustomerController, DailyUpdateController, DashboardController, EmployeeController, EnquiryController,
    GeneratorController, JobCardController, SiteController,
    NotificationController, ReminderController, ReportController, TaskController};
use App\Core\Router;

$managers = ['roles' => ['Super Admin', 'Admin', 'Manager']];
$admins   = ['roles' => ['Super Admin', 'Admin']];
$super    = ['roles' => ['Super Admin']];   // only Super Admin may delete anything

$r = new Router();

// Auth
$r->post('/api/auth/login',  [AuthController::class, 'login'], ['auth' => false]);
$r->post('/api/auth/logout', [AuthController::class, 'logout']);
$r->get('/api/auth/me',      [AuthController::class, 'me']);

// Dashboard
$r->get('/api/dashboard', [DashboardController::class, 'index']);

// Employees
$r->get('/api/employees',       [EmployeeController::class, 'index']);
$r->post('/api/employees',      [EmployeeController::class, 'store'], $admins);
$r->put('/api/employees/{id}',  [EmployeeController::class, 'update'], $admins);
$r->get('/api/employees/{id}/profile', [EmployeeController::class, 'profile']);

// Customers
$r->get('/api/customers',         [CustomerController::class, 'index']);
$r->get('/api/customers/lookup',  [CustomerController::class, 'lookup']);
$r->get('/api/customers/{id}',    [CustomerController::class, 'show']);
$r->post('/api/customers',        [CustomerController::class, 'store']);
$r->put('/api/customers/{id}',    [CustomerController::class, 'update']);
$r->delete('/api/customers/{id}', [CustomerController::class, 'destroy'], $super);

// Customer sites
$r->get('/api/sites',          [SiteController::class, 'index']);
$r->get('/api/sites/{id}',     [SiteController::class, 'show']);
$r->post('/api/sites',         [SiteController::class, 'store']);
$r->put('/api/sites/{id}',     [SiteController::class, 'update']);
$r->delete('/api/sites/{id}',  [SiteController::class, 'destroy'], $super);

// Job cards
// E-mail a quotation / job card / delivery note as PDF (access checked per document)
$r->get('/api/documents/email-info',          [DocumentEmailController::class, 'info']);
$r->post('/api/documents/email',              [DocumentEmailController::class, 'send']);

// Quotations (Managers, Admin, Super Admin). Several per enquiry; revisions R1, R2 ...
$r->get('/api/quotations',                    [QuotationController::class, 'index'], $managers);
$r->get('/api/quotations/{id}',               [QuotationController::class, 'show'], $managers);
$r->post('/api/quotations',                   [QuotationController::class, 'store'], $managers);
$r->put('/api/quotations/{id}',               [QuotationController::class, 'update'], $managers);
$r->post('/api/quotations/{id}/status',       [QuotationController::class, 'setStatus'], $managers);
$r->post('/api/quotations/{id}/revise',       [QuotationController::class, 'revise'], $managers);
$r->post('/api/quotations/{id}/duplicate',    [QuotationController::class, 'duplicate'], $managers);
$r->delete('/api/quotations/{id}',            [QuotationController::class, 'destroy'], $super);
// Service status overview (managers: all; engineers: their own)
$r->get('/api/service-status',                [ServiceStatusController::class, 'index']);

// Service calendar
$r->get('/api/schedule',                      [ScheduleController::class, 'index'], $managers);

// Annual service contracts
$r->get('/api/contracts',                     [ContractController::class, 'index'], $managers);
$r->get('/api/contracts/visits',              [ContractController::class, 'upcomingVisits'], $managers);
$r->get('/api/contracts/{id}',                [ContractController::class, 'show'], $managers);
$r->post('/api/contracts',                    [ContractController::class, 'store'], $managers);
$r->put('/api/contracts/{id}',                [ContractController::class, 'update'], $managers);
$r->post('/api/contracts/{id}/renew',         [ContractController::class, 'renew'], $managers);
$r->post('/api/contracts/{id}/cancel',        [ContractController::class, 'cancel'], $managers);
$r->delete('/api/contracts/{id}',             [ContractController::class, 'destroy'], $super);
$r->get('/api/contracts/{id}/document',       [ContractController::class, 'document'], $managers);
$r->post('/api/contracts/{id}/document',      [ContractController::class, 'uploadDocument'], $managers);
$r->delete('/api/contracts/{id}/document',    [ContractController::class, 'deleteDocument'], $managers);
$r->post('/api/contract-visits/{id}/create-jobs', [ContractController::class, 'createVisitJobs'], $managers);
$r->post('/api/contract-visits/{id}/status',  [ContractController::class, 'visitStatus'], $managers);
$r->put('/api/contract-billings/{id}',        [ContractController::class, 'billing'], $managers);

// System update (Super Admin): version and database updates
$r->get('/api/system/status',                  [SystemController::class, 'status'], $super);
$r->post('/api/system/migrate',                [SystemController::class, 'migrate'], $super);

$r->get('/api/settings/quotations',           [SettingsController::class, 'quotations'], $managers);
$r->put('/api/settings/quotations',           [SettingsController::class, 'saveQuotations'], $super);
foreach (['signature', 'stamp'] as $kind) {
    $r->get("/api/settings/quotations/$kind",    [SettingsController::class, 'image'], $managers);
    $r->post("/api/settings/quotations/$kind",   [SettingsController::class, 'uploadImage'], $super);
    $r->delete("/api/settings/quotations/$kind", [SettingsController::class, 'deleteImage'], $super);
}

// Delivery notes (parts handed to the customer; Draft -> Delivered after both signatures)
$r->get('/api/delivery-notes/enquiry-options',     [DeliveryNoteController::class, 'enquiryOptions']);
$r->get('/api/delivery-notes',                     [DeliveryNoteController::class, 'index']);
$r->get('/api/delivery-notes/{id}',                [DeliveryNoteController::class, 'show']);
$r->post('/api/delivery-notes',                    [DeliveryNoteController::class, 'store']);
$r->put('/api/delivery-notes/{id}',                [DeliveryNoteController::class, 'update']);
$r->post('/api/delivery-notes/{id}/deliver',       [DeliveryNoteController::class, 'deliver']);
$r->post('/api/delivery-notes/{id}/reopen',        [DeliveryNoteController::class, 'reopen'], $super);
$r->get('/api/delivery-notes/{id}/stamp',          [DeliveryNoteController::class, 'stamp']);
$r->post('/api/delivery-notes/{id}/stamp',         [DeliveryNoteController::class, 'uploadStamp']);
$r->delete('/api/delivery-notes/{id}/stamp',       [DeliveryNoteController::class, 'deleteStamp']);
$r->delete('/api/delivery-notes/{id}',             [DeliveryNoteController::class, 'destroy'], $super);

$r->get('/api/job-cards/template',                  [JobCardController::class, 'template']);
$r->get('/api/job-cards/photos/{photoId}',          [JobCardController::class, 'photo']);
$r->get('/api/job-cards',                           [JobCardController::class, 'index']);
$r->get('/api/job-cards/{id}',                      [JobCardController::class, 'show']);
$r->post('/api/job-cards',                          [JobCardController::class, 'store']);
$r->put('/api/job-cards/{id}',                      [JobCardController::class, 'update']);
$r->post('/api/job-cards/{id}/photos',              [JobCardController::class, 'uploadPhoto']);
$r->delete('/api/job-cards/{id}/photos/{photoId}',  [JobCardController::class, 'deletePhoto']);
$r->post('/api/job-cards/{id}/complete',            [JobCardController::class, 'complete']);
$r->post('/api/job-cards/{id}/approve',             [JobCardController::class, 'approve'], $managers);
$r->post('/api/job-cards/{id}/return',              [JobCardController::class, 'sendBack'], $managers);
$r->delete('/api/job-cards/{id}',                   [JobCardController::class, 'destroy'], $super);

// Daily work updates
$r->get('/api/daily-updates',                 [DailyUpdateController::class, 'index']);
$r->get('/api/daily-updates/export',          [DailyUpdateController::class, 'export']);
$r->get('/api/daily-updates/photos/{id}',     [DailyUpdateController::class, 'photo']);
$r->post('/api/daily-updates',                [DailyUpdateController::class, 'store']);
$r->put('/api/daily-updates/{id}',            [DailyUpdateController::class, 'update']);
$r->post('/api/daily-updates/{id}/replies',   [DailyUpdateController::class, 'reply']);
$r->delete('/api/daily-updates/{id}',         [DailyUpdateController::class, 'destroy'], $super);

// Customer generators (equipment register)
$r->get('/api/generators',         [GeneratorController::class, 'index']);
$r->get('/api/generators/export',  [GeneratorController::class, 'export']);
$r->get('/api/generators/{id}',    [GeneratorController::class, 'show']);
$r->post('/api/generators',        [GeneratorController::class, 'store']);
$r->put('/api/generators/{id}',    [GeneratorController::class, 'update']);
$r->delete('/api/generators/{id}', [GeneratorController::class, 'destroy'], $super);

// Enquiries
$r->get('/api/enquiries',                [EnquiryController::class, 'index']);
$r->get('/api/enquiries/export',         [EnquiryController::class, 'export']);
$r->get('/api/enquiries/{id}',           [EnquiryController::class, 'show']);
$r->get('/api/enquiries/{id}/history',   [EnquiryController::class, 'history']);
$r->post('/api/enquiries',               [EnquiryController::class, 'store']);
$r->put('/api/enquiries/{id}',           [EnquiryController::class, 'update']);
$r->post('/api/enquiries/{id}/complete', [EnquiryController::class, 'complete']);
$r->post('/api/enquiries/{id}/approve',  [EnquiryController::class, 'approve'], $managers);
$r->post('/api/enquiries/{id}/decline',  [EnquiryController::class, 'decline'], $managers);
$r->get('/api/enquiries/{id}/approval-file', [EnquiryController::class, 'approvalFile'], $managers);
$r->post('/api/enquiries/{id}/close',    [EnquiryController::class, 'close']);
$r->post('/api/enquiries/{id}/reopen',   [EnquiryController::class, 'reopen'], $managers);
$r->delete('/api/enquiries/{id}',        [EnquiryController::class, 'destroy'], $super);

// Tasks
$r->get('/api/tasks',                 [TaskController::class, 'index']);
$r->post('/api/tasks',                [TaskController::class, 'store']);
$r->put('/api/tasks/{id}',            [TaskController::class, 'update']);
$r->patch('/api/tasks/{id}/progress', [TaskController::class, 'progress']);
$r->delete('/api/tasks/{id}',         [TaskController::class, 'destroy'], $super);

// Reminders
$r->get('/api/reminders',                [ReminderController::class, 'index']);
$r->post('/api/reminders',               [ReminderController::class, 'store']);
$r->patch('/api/reminders/{id}/dismiss', [ReminderController::class, 'dismiss']);

// Notifications
$r->get('/api/notifications',            [NotificationController::class, 'index']);
$r->patch('/api/notifications/read-all', [NotificationController::class, 'markAllRead']);
$r->patch('/api/notifications/{id}/read',[NotificationController::class, 'markRead']);
$r->post('/api/notifications/process',   [NotificationController::class, 'process'], $managers);

// Reports
$r->get('/api/reports',        [ReportController::class, 'show']);
$r->get('/api/reports/export', [ReportController::class, 'export']);

return $r;
