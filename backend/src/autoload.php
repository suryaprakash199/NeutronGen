<?php
declare(strict_types=1);

// Simple PSR-4 autoloader: App\Foo\Bar -> src/Foo/Bar.php
spl_autoload_register(function (string $class): void {
    $prefix = 'App\\';
    if (strncmp($class, $prefix, strlen($prefix)) !== 0) {
        return;
    }
    $relative = substr($class, strlen($prefix));
    $file = __DIR__ . '/' . str_replace('\\', '/', $relative) . '.php';
    if (is_file($file)) {
        require $file;
    }
});

require_once __DIR__ . '/Core/Env.php';
\App\Core\Env::load(dirname(__DIR__) . '/.env');
date_default_timezone_set(\App\Core\Env::get('APP_TIMEZONE', 'Africa/Nairobi'));
