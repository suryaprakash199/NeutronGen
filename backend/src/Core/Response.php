<?php
declare(strict_types=1);

namespace App\Core;

final class Response
{
    public static function json(mixed $data, int $status = 200): never
    {
        http_response_code($status);
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        exit;
    }

    public static function created(mixed $data): never
    {
        self::json($data, 201);
    }

    public static function message(string $message, int $status = 200): never
    {
        self::json(['message' => $message], $status);
    }
}
