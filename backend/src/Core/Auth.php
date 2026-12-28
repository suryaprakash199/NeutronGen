<?php
declare(strict_types=1);

namespace App\Core;

/** Opaque bearer tokens stored (hashed) in auth_tokens. */
final class Auth
{
    public static function issueToken(int $employeeId): string
    {
        $token = bin2hex(random_bytes(32));
        $hours = (int) Env::get('TOKEN_TTL_HOURS', '12');
        Database::insert('auth_tokens', [
            'employee_id' => $employeeId,
            'token_hash'  => hash('sha256', $token),
            'expires_at'  => date('Y-m-d H:i:s', time() + $hours * 3600),
        ]);
        return $token;
    }

    public static function authenticate(Request $req): array
    {
        $token = $req->bearerToken();
        if (!$token) {
            throw new HttpException(401, 'Authentication required');
        }
        $user = Database::one(
            'SELECT e.employee_id, e.full_name, e.email, e.phone, e.role, e.department
               FROM auth_tokens t JOIN employees e ON e.employee_id = t.employee_id
              WHERE t.token_hash = ? AND t.expires_at > NOW() AND e.is_active = 1',
            [hash('sha256', $token)]
        );
        if (!$user) {
            throw new HttpException(401, 'Session expired. Please sign in again');
        }
        return $user;
    }

    public static function revoke(string $token): void
    {
        Database::exec('DELETE FROM auth_tokens WHERE token_hash = ?', [hash('sha256', $token)]);
    }
}
