<?php
declare(strict_types=1);

namespace App\Services;

use App\Core\Database;
use PDO;
use PDOException;
use RuntimeException;

/**
 * Applies database/migrations/NNN_name.sql files that haven't run yet, recording each in `schema_migrations`.
 * Used by the command line (database/migrate.php) and by the Super Admin "Run database updates" button.
 * A statement whose change already exists (table/column/index/constraint) counts as done, so it is safe to repeat.
 */
final class Migrator
{
    /**
     * MySQL error codes meaning "this change is already in the database":
     * 1050 table, 1060 column, 1061 index, 1826/3822 constraint exist; 1091 already removed;
     * 1054 a column the step reads was already moved/removed by this same migration (re-run after a hand import)
     */
    private const ALREADY_DONE = [1050, 1054, 1060, 1061, 1091, 1826, 3822];

    public static function dir(): string
    {
        return dirname(__DIR__, 2) . '/database/migrations';
    }

    private static function ensureLog(): void
    {
        Database::pdo()->exec('CREATE TABLE IF NOT EXISTS schema_migrations (
            filename   VARCHAR(190) NOT NULL PRIMARY KEY,
            applied_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci');
    }

    /** @return array{files: string[], ignored: string[]} real migration files (sorted) and copies that are skipped */
    public static function files(): array
    {
        $all = glob(self::dir() . '/*.sql') ?: [];
        $files = $ignored = [];
        foreach ($all as $f) {
            if (preg_match('/^\d{3}_[A-Za-z0-9_]+\.sql$/', basename($f))) {
                $files[] = $f;
            } else {
                $ignored[] = basename($f);
            }
        }
        sort($files, SORT_NATURAL);
        return ['files' => $files, 'ignored' => $ignored];
    }

    /** @return string[] applied file names */
    public static function applied(): array
    {
        self::ensureLog();
        return Database::pdo()->query('SELECT filename FROM schema_migrations')->fetchAll(PDO::FETCH_COLUMN);
    }

    /** @return string[] pending file names, in order */
    public static function pending(): array
    {
        $done = self::applied();
        return array_values(array_filter(array_map('basename', self::files()['files']), fn($n) => !in_array($n, $done, true)));
    }

    /** Mark every migration as applied without running it. Returns how many. */
    public static function baseline(): int
    {
        self::ensureLog();
        $files = self::files()['files'];
        foreach ($files as $f) {
            Database::exec('INSERT IGNORE INTO schema_migrations (filename) VALUES (?)', [basename($f)]);
        }
        return count($files);
    }

    /**
     * Run all pending migrations. Each message line goes to $log.
     * Throws RuntimeException (with the file and statement) on a real error; earlier files stay applied.
     * @return string[] applied file names
     */
    public static function run(?callable $log = null): array
    {
        $log ??= static fn(string $m) => null;
        $pdo = Database::pdo();
        $done = [];
        foreach (self::files()['ignored'] as $name) {
            $log("Ignoring $name (not a migration file name; delete copies like this)");
        }
        foreach (self::pending() as $name) {
            $log("Applying $name ...");
            foreach (self::statements((string) file_get_contents(self::dir() . '/' . $name)) as $sql) {
                try {
                    $pdo->exec($sql);
                } catch (PDOException $e) {
                    $code = (int) ($e->errorInfo[1] ?? 0);
                    // 1005 with errno 121 = a constraint (foreign key) with that name already exists
                    $dupConstraint = $code === 1005 && str_contains((string) ($e->errorInfo[2] ?? ''), 'errno: 121');
                    if (in_array($code, self::ALREADY_DONE, true) || $dupConstraint) {
                        $log('  - already present, skipped: ' . trim((string) strtok((string) ($e->errorInfo[2] ?? $e->getMessage()), "\n")));
                        continue;
                    }
                    throw new RuntimeException("Failed in $name: " . $e->getMessage() . "\nStatement: " . substr($sql, 0, 200) . '...', 0, $e);
                }
            }
            Database::exec('INSERT INTO schema_migrations (filename) VALUES (?)', [$name]);
            $done[] = $name;
            $log('  done.');
        }
        return $done;
    }

    /** Split a migration file into statements; drops comments and USE lines (the .env database is used). */
    public static function statements(string $sql): array
    {
        $lines = array_filter(explode("\n", str_replace("\r", '', $sql)), function ($l) {
            $t = ltrim($l);
            return $t !== '' && !str_starts_with($t, '--') && !preg_match('/^USE\s+\S+\s*;\s*$/i', $t);
        });
        $parts = preg_split('/;\s*(?:\n|$)/', implode("\n", $lines)) ?: [];
        return array_values(array_filter(array_map('trim', $parts), fn($s) => $s !== ''));
    }
}
