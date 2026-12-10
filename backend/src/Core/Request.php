<?php
declare(strict_types=1);

namespace App\Core;

final class Request
{
    public array $params = [];
    public ?array $user = null;
    private array $body;

    public function __construct(
        public readonly string $method,
        public readonly string $path,
        public readonly array $query,
        array $body,
        public readonly array $headers
    ) {
        $this->body = $body;
    }

    public static function capture(): self
    {
        $uri = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
        // Allow hosting under a sub-folder: strip everything up to /api
        $pos = strpos($uri, '/api/');
        $path = $pos === false ? $uri : substr($uri, $pos);
        $raw = file_get_contents('php://input') ?: '';
        $body = json_decode($raw, true);
        if (!is_array($body)) {
            $body = $_POST;
        }
        $headers = [];
        foreach ($_SERVER as $k => $v) {
            if (str_starts_with($k, 'HTTP_')) {
                $headers[strtolower(str_replace('_', '-', substr($k, 5)))] = $v;
            }
        }
        return new self($_SERVER['REQUEST_METHOD'] ?? 'GET', rtrim($path, '/') ?: '/', $_GET, $body, $headers);
    }

    public function input(string $key, mixed $default = null): mixed
    {
        return $this->body[$key] ?? $default;
    }

    public function all(): array
    {
        return $this->body;
    }

    public function has(string $key): bool
    {
        return array_key_exists($key, $this->body);
    }

    public function query(string $key, mixed $default = null): mixed
    {
        $v = $this->query[$key] ?? $default;
        return $v === '' ? $default : $v;
    }

    public function param(string $key): int
    {
        return (int) ($this->params[$key] ?? 0);
    }

    public function bearerToken(): ?string
    {
        $h = $this->headers['authorization'] ?? ($_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '');
        if (preg_match('/Bearer\s+(\S+)/i', $h, $m)) {
            return $m[1];
        }
        return $this->query['token'] ?? null; // used for file downloads
    }

    public function userId(): int
    {
        return (int) ($this->user['employee_id'] ?? 0);
    }

    public function role(): string
    {
        return (string) ($this->user['role'] ?? '');
    }

    /** Super Admin: full access, the only role that may delete. */
    public function isSuperAdmin(): bool
    {
        return $this->role() === 'Super Admin';
    }

    /** Super Admin or Admin (user management). */
    public function isAdmin(): bool
    {
        return in_array($this->role(), ['Super Admin', 'Admin'], true);
    }

    /** Super Admin, Admin or Manager (team view, approvals, replies, reopen). */
    public function isManager(): bool
    {
        return in_array($this->role(), ['Super Admin', 'Admin', 'Manager'], true);
    }

    /**
     * Edit rule: Super Admin edits everything; everyone else only records they created
     * (or, for work items, that are assigned to them). Pass the owner ids; nulls are ignored,
     * so a record with no known creator is Super Admin only.
     */
    public function owns(mixed ...$ownerIds): bool
    {
        if ($this->isSuperAdmin()) {
            return true;
        }
        foreach ($ownerIds as $id) {
            if ($id !== null && $id !== '' && (int) $id === $this->userId()) {
                return true;
            }
        }
        return false;
    }

    /** Throw 403 unless owns(...) */
    public function requireOwner(string $what, mixed ...$ownerIds): void
    {
        if (!$this->owns(...$ownerIds)) {
            throw new HttpException(403, "You can only edit $what that you created. Ask the Super Admin to change it");
        }
    }
}
