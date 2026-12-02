<?php
declare(strict_types=1);

namespace App\Services;

use App\Core\Env;

/**
 * Optional e-mail notifications. Disabled unless MAIL_ENABLED=true in .env.
 * Uses PHP mail() so it works with any sendmail/SMTP relay configured on the server.
 * (Swap for PHPMailer/Symfony Mailer if you need authenticated SMTP.)
 */
final class MailService
{
    public static function enabled(): bool
    {
        return Env::bool('MAIL_ENABLED');
    }

    public static function send(string $to, string $subject, string $body): bool
    {
        if (!self::enabled() || !filter_var($to, FILTER_VALIDATE_EMAIL)) {
            return false;
        }
        $from = Env::get('MAIL_FROM', 'no-reply@neutrongen.local');
        $headers = "From: NeutronGen <$from>\r\nContent-Type: text/plain; charset=UTF-8\r\n";
        return @mail($to, '[NeutronGen] ' . $subject, $body, $headers);
    }
}
