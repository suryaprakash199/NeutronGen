<?php
declare(strict_types=1);

namespace App\Controllers;

use App\Core\{Auth, Database, HttpException, Request, Response, Validator};

final class AuthController
{
    /** POST /api/auth/login  { email, password } */
    public function login(Request $req): void
    {
        $data = Validator::validate($req->all(), ['email' => 'required|email', 'password' => 'required|string']);
        $user = Database::one('SELECT * FROM employees WHERE email = ? AND is_active = 1', [$data['email']]);
        if (!$user || !password_verify((string) $data['password'], $user['password_hash'])) {
            throw new HttpException(401, 'Invalid email or password');
        }
        Database::exec('DELETE FROM auth_tokens WHERE expires_at < NOW()');
        Response::json([
            'token' => Auth::issueToken((int) $user['employee_id']),
            'user'  => self::publicUser($user),
        ]);
    }

    /** GET /api/auth/me */
    public function me(Request $req): void
    {
        Response::json($req->user);
    }

    /** POST /api/auth/logout */
    public function logout(Request $req): void
    {
        Auth::revoke((string) $req->bearerToken());
        Response::message('Signed out');
    }

    public static function publicUser(array $u): array
    {
        unset($u['password_hash']);
        return $u;
    }
}
