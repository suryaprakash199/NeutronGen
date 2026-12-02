<?php
declare(strict_types=1);

namespace App\Core;

final class HttpException extends \RuntimeException
{
    public function __construct(int $status, string $message, public readonly array $errors = [])
    {
        parent::__construct($message, $status);
    }

    public static function notFound(string $what = 'Resource'): self
    {
        return new self(404, "$what not found");
    }
}
