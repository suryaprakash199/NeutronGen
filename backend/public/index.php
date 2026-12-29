<?php
declare(strict_types=1);

/**
 * NeutronGen API front controller.
 * Dev server:  php -S localhost:8000 -t public public/index.php
 */

// Backend folder: normally the parent of public/. On cPanel the api folder may sit in the website
// folder instead, so fall back to ~/neutrongen/backend.
define('BACKEND_DIR', (static function (): string {
    $home = getenv('HOME') ?: (function_exists('posix_getpwuid') ? (posix_getpwuid(posix_geteuid())['dir'] ?? '') : '');
    foreach ([dirname(__DIR__), $home . '/neutrongen/backend'] as $d) {
        if ($d && is_file($d . '/routes.php')) {
            return $d;
        }
    }
    return dirname(__DIR__);
})());
require BACKEND_DIR . '/src/autoload.php';

use App\Core\{Env, HttpException, Request, Response};

// ---- CORS -----------------------------------------------------------
$allowed = array_map('trim', explode(',', Env::get('CORS_ORIGINS', 'http://localhost:4200')));
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
if ($origin && (in_array('*', $allowed, true) || in_array($origin, $allowed, true))) {
    header("Access-Control-Allow-Origin: $origin");
    header('Vary: Origin');
    header('Access-Control-Allow-Headers: Authorization, Content-Type');
    header('Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS');
    header('Access-Control-Expose-Headers: Content-Disposition');
}
if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
    http_response_code(204);
    exit;
}

// ---- Dispatch ------------------------------------------------------
try {
    $request = Request::capture();
    if ($request->path === '/api' || $request->path === '/api/health') {
        Response::json(['name' => 'NeutronGen API', 'status' => 'ok', 'time' => date(DATE_ATOM)]);
    }
    $router = require BACKEND_DIR . '/routes.php';
    $router->dispatch($request);
} catch (HttpException $e) {
    $body = ['message' => $e->getMessage()];
    if ($e->errors) {
        $body['errors'] = $e->errors;
    }
    Response::json($body, $e->getCode());
} catch (PDOException $e) {
    error_log('[NeutronGen] DB error: ' . $e->getMessage());
    // 42S02 = table missing, 42S22 = column missing: the code is newer than the database
    if (in_array($e->getCode(), ['42S02', '42S22'], true)) {
        $pending = [];
        try {
            $pending = App\Services\Migrator::pending();
        } catch (Throwable) { /* migration log not readable */ }
        Response::json(['message' => 'The database needs updating. Super Admin: open System update in the menu and press Run database updates'
            . ($pending ? ' (pending: ' . implode(', ', $pending) . ')' : '') . '.', 'pending_migrations' => $pending], 503);
    }
    $msg = Env::bool('APP_DEBUG') ? $e->getMessage() : 'A database error occurred';
    Response::json(['message' => $msg], 500);
} catch (Throwable $e) {
    error_log('[NeutronGen] ' . $e);
    $msg = Env::bool('APP_DEBUG') ? $e->getMessage() . ' @ ' . basename($e->getFile()) . ':' . $e->getLine() : 'An unexpected error occurred';
    Response::json(['message' => $msg], 500);
}
