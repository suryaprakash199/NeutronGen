<?php
declare(strict_types=1);

/**
 * Database migration runner.
 *
 *   php database/migrate.php            apply every migration that hasn't run yet
 *   php database/migrate.php --status   list migrations and whether each is applied
 *   php database/migrate.php --baseline mark all migrations as applied WITHOUT running them
 *                                       (only for a database that already has them, e.g. you
 *                                        imported 002/003 by hand in phpMyAdmin)
 *
 * Applied migrations are recorded in the `schema_migrations` table.
 * A fresh install from schema.sql already includes every migration, so nothing will be pending.
 * No Terminal (shared hosting)? Sign in as Super Admin: System update (menu) → Run database updates.
 *
 * If a statement fails because its change already exists (table/column/index/constraint
 * already there), the runner treats that part as done and carries on, so it is safe to
 * run on a database that was upgraded by hand.
 */

require dirname(__DIR__) . '/src/autoload.php';

use App\Services\Migrator;

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

$mode = $argv[1] ?? '';

if ($mode === '--status') {
    $applied = Migrator::applied();
    $f = Migrator::files();
    foreach ($f['ignored'] as $n) {
        echo "  [ignored]  $n\n";
    }
    foreach ($f['files'] as $file) {
        $name = basename($file);
        printf("  %s  %s\n", in_array($name, $applied, true) ? '[applied]' : '[PENDING]', $name);
    }
    exit(0);
}

if ($mode === '--baseline') {
    echo 'Marked ' . Migrator::baseline() . " migration(s) as applied. Nothing was changed in your tables.\n";
    exit(0);
}

if (!Migrator::pending()) {
    echo "Database is up to date. No pending migrations.\n";
    exit(0);
}
try {
    Migrator::run(fn(string $m) => print($m . "\n"));
} catch (RuntimeException $e) {
    fwrite(STDERR, "\nFAILED: " . $e->getMessage() . "\nNothing after this point was applied. Fix the problem and run the command again.\n");
    exit(1);
}
echo "All migrations applied.\n";
