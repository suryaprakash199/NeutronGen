<?php
declare(strict_types=1);

namespace App\Controllers;

use App\Core\{HttpException, Request, Response};
use App\Services\Migrator;
use RuntimeException;

/** Super Admin: which version is live and the database updates (migrations) still to run. */
final class SystemController
{
    /** GET /api/system/status */
    public function status(Request $req): void
    {
        Response::json([
            'version'  => self::version(),
            'pending'  => Migrator::pending(),
            'ignored'  => Migrator::files()['ignored'],
            'applied'  => count(Migrator::applied()),
            'php'      => PHP_VERSION,
        ]);
    }

    /** POST /api/system/migrate: run the pending database updates */
    public function migrate(Request $req): void
    {
        @set_time_limit(300);
        $log = [];
        try {
            $done = Migrator::run(function (string $m) use (&$log) { $log[] = $m; });
        } catch (RuntimeException $e) {
            error_log('[GenTrack] migration failed: ' . $e->getMessage());
            throw new HttpException(500, 'A database update failed. Nothing after it was applied.', ['log' => array_merge($log, [$e->getMessage()])]);
        }
        error_log('[GenTrack] migrations applied by employee ' . $req->userId() . ': ' . implode(', ', $done));
        Response::json(['applied' => $done, 'log' => $log, 'pending' => Migrator::pending()]);
    }

    /** Written by the GitHub build into backend/VERSION.json; absent in development */
    public static function version(): array
    {
        $f = dirname(__DIR__, 2) . '/VERSION.json';
        $v = is_file($f) ? json_decode((string) file_get_contents($f), true) : null;
        return is_array($v) ? $v : ['commit' => 'development', 'built_at' => null, 'message' => null];
    }
}
