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
 *
 * If a statement fails because its change already exists (table/column/index/constraint
 * already there), the runner treats that part as done and carries on, so it is safe to
 * run on a database that was upgraded by hand.
 */

require dirname(__DIR__) . '/src/autoload.php';

use App\Core\Database;

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

$mode = $argv[1] ?? '';
$pdo = Database::pdo();
$pdo->exec('CREATE TABLE IF NOT EXISTS schema_migrations (
    filename   VARCHAR(190) NOT NULL PRIMARY KEY,
    applied_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB');

$files = glob(__DIR__ . '/migrations/*.sql') ?: [];
// Only real migration files ("004_name.sql"). Copies such as "004_name - Copy.sql" or "004_name (1).sql" are ignored.
$ignored = array_filter($files, fn($f) => !preg_match('/^\d{3}_[A-Za-z0-9_]+\.sql$/', basename($f)));
foreach ($ignored as $f) {
    echo "Ignoring " . basename($f) . " (not a migration file name; delete copies like this)\n";
}
$files = array_values(array_diff($files, $ignored));
sort($files, SORT_NATURAL);
$applied = array_column(Database::all('SELECT filename FROM schema_migrations'), 'filename');

if ($mode === '--status') {
    foreach ($files as $f) {
        $name = basename($f);
        printf("  %s  %s\n", in_array($name, $applied, true) ? '[applied]' : '[PENDING]', $name);
    }
    exit(0);
}

if ($mode === '--baseline') {
    foreach ($files as $f) {
        Database::exec('INSERT IGNORE INTO schema_migrations (filename) VALUES (?)', [basename($f)]);
    }
    echo "Marked " . count($files) . " migration(s) as applied. Nothing was changed in your tables.\n";
    exit(0);
}

// MySQL error codes meaning "this change is already in the database"
const ALREADY_DONE = [1050, 1060, 1061, 1091, 1826, 3822];  // 1091: column/index already removed

$pending = array_values(array_filter($files, fn($f) => !in_array(basename($f), $applied, true)));
if (!$pending) {
    echo "Database is up to date. No pending migrations.\n";
    exit(0);
}

foreach ($pending as $file) {
    $name = basename($file);
    echo "Applying $name ...\n";
    foreach (statements((string) file_get_contents($file)) as $sql) {
        try {
            $pdo->exec($sql);
        } catch (PDOException $e) {
            $code = (int) ($e->errorInfo[1] ?? 0);
            // 1005 with errno 121 = a constraint (foreign key) with that name already exists
            $dupConstraint = $code === 1005 && str_contains((string) ($e->errorInfo[2] ?? ''), 'errno: 121');
            if (in_array($code, ALREADY_DONE, true) || $dupConstraint) {
                echo "  - already present, skipped: " . trim(strtok($e->errorInfo[2] ?? $e->getMessage(), "\n")) . "\n";
                continue;
            }
            fwrite(STDERR, "\nFAILED in $name:\n  " . $e->getMessage() . "\n  Statement: " . substr($sql, 0, 200) . "...\n");
            fwrite(STDERR, "Nothing after this point was applied. Fix the problem and run the command again.\n");
            exit(1);
        }
    }
    Database::exec('INSERT INTO schema_migrations (filename) VALUES (?)', [$name]);
    echo "  done.\n";
}
echo "All migrations applied.\n";

/** Split a migration file into statements; drops comments and USE lines (the .env database is used). */
function statements(string $sql): array
{
    $lines = array_filter(explode("\n", str_replace("\r", '', $sql)), function ($l) {
        $t = ltrim($l);
        return $t !== '' && !str_starts_with($t, '--') && !preg_match('/^USE\s+\S+\s*;\s*$/i', $t);
    });
    $parts = preg_split('/;\s*(?:\n|$)/', implode("\n", $lines)) ?: [];
    return array_values(array_filter(array_map('trim', $parts), fn($s) => $s !== ''));
}
