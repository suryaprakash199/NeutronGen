<?php
declare(strict_types=1);

// Reminder engine — schedule it every 5 minutes.
//   Linux cron:  */5 * * * * php /path/to/NeutronGen/backend/cron/process_reminders.php >> /var/log/neutrongen-cron.log 2>&1
//   Windows:     Task Scheduler -> php.exe C:\path\NeutronGen\backend\cron\process_reminders.php

require dirname(__DIR__) . '/src/autoload.php';

$result = App\Services\ReminderService::process();
echo date('Y-m-d H:i:s') . ' ' . json_encode($result) . PHP_EOL;
