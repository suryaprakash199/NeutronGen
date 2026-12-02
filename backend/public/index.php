<?php
declare(strict_types=1);

/**
 * NeutronGen API front controller.
 * Dev server:  php -S localhost:8000 -t public public/index.php
 */

require dirname(__DIR__) . '/src/autoload.php';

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
    $router = require dirname(__DIR__) . '/routes.php';
    $router->dispatch($request);
} catch (HttpException $e) {
    $body = ['message' => $e->getMessage()];
    if ($e->errors) {
        $body['errors'] = $e->errors;
    }
    Response::json($body, $e->getCode());
} catch (PDOException $e) {
    error_log('[NeutronGen] DB error: ' . $e->getMessage());
    $msg = Env::bool('APP_DEBUG') ? $e->getMessage() : 'A database error occurred';
    Response::json(['message' => $msg], 500);
} catch (Throwable $e) {
    error_log('[NeutronGen] ' . $e);
    $msg = Env::bool('APP_DEBUG') ? $e->getMessage() . ' @ ' . basename($e->getFile()) . ':' . $e->getLine() : 'An unexpected error occurred';
    Response::json(['message' => $msg], 500);
}
