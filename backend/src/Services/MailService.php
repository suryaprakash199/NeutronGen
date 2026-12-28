<?php
declare(strict_types=1);

namespace App\Services;

use App\Core\Env;
use RuntimeException;

/**
 * E-mail sending. Disabled unless MAIL_ENABLED=true in .env.
 *
 * MAIL_TRANSPORT=smtp (recommended): authenticated SMTP with your mailbox, e.g. cPanel
 *   SMTP_HOST=mail.nek.co.ke  SMTP_PORT=465  SMTP_SECURE=ssl  SMTP_USER=quotes@nek.co.ke  SMTP_PASS=...
 *   (port 587 with SMTP_SECURE=tls also works; SMTP_SECURE=none only for local testing)
 * MAIL_TRANSPORT=mail: PHP mail() through the server's sendmail.
 */
final class MailService
{
    public static function enabled(): bool
    {
        return Env::bool('MAIL_ENABLED');
    }

    public static function from(): string
    {
        return (string) Env::get('MAIL_FROM', Env::get('SMTP_USER', 'no-reply@nek.co.ke'));
    }

    public static function fromName(): string
    {
        return (string) Env::get('MAIL_FROM_NAME', 'Neutron Energy Kenya Ltd');
    }

    /** Short text notification (reminders, assignments). Never throws. */
    public static function send(string $to, string $subject, string $body): bool
    {
        if (!self::enabled() || !filter_var($to, FILTER_VALIDATE_EMAIL)) {
            return false;
        }
        try {
            self::deliver([$to], [], '[GenTrack] ' . $subject, $body, []);
            return true;
        } catch (\Throwable) {
            return false;
        }
    }

    /**
     * Send a message with attachments. Throws RuntimeException with a readable reason on failure.
     * @param string[] $to
     * @param string[] $cc
     * @param array<int, array{name: string, mime: string, data: string}> $attachments
     */
    public static function deliver(array $to, array $cc, string $subject, string $text, array $attachments, ?string $replyTo = null): void
    {
        if (!self::enabled()) {
            throw new RuntimeException('E-mail is not set up on the server (MAIL_ENABLED=false in .env)');
        }
        $from = self::from();
        $boundary = 'b' . bin2hex(random_bytes(12));
        $headers = [
            'Date: ' . date('r'),
            'From: ' . self::encodeName(self::fromName()) . " <$from>",
            'To: ' . implode(', ', $to),
        ];
        if ($cc) {
            $headers[] = 'Cc: ' . implode(', ', $cc);
        }
        if ($replyTo && filter_var($replyTo, FILTER_VALIDATE_EMAIL)) {
            $headers[] = "Reply-To: $replyTo";
        }
        $headers[] = 'Subject: ' . self::encodeHeader($subject);
        $headers[] = 'Message-ID: <' . bin2hex(random_bytes(10)) . '@' . (explode('@', $from)[1] ?? 'localhost') . '>';
        $headers[] = 'MIME-Version: 1.0';
        $headers[] = "Content-Type: multipart/mixed; boundary=\"$boundary\"";

        $body = "--$boundary\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n"
            . chunk_split(base64_encode(str_replace(["\r\n", "\n"], ["\n", "\r\n"], $text)));
        foreach ($attachments as $a) {
            $name = preg_replace('/[^\w.\- ]+/', '_', $a['name']);
            $body .= "--$boundary\r\nContent-Type: {$a['mime']}; name=\"$name\"\r\nContent-Transfer-Encoding: base64\r\n"
                . "Content-Disposition: attachment; filename=\"$name\"\r\n\r\n" . chunk_split(base64_encode($a['data']));
        }
        $body .= "--$boundary--\r\n";

        if (strtolower((string) Env::get('MAIL_TRANSPORT', 'smtp')) === 'mail') {
            $extra = array_values(array_filter($headers, fn($h) => !str_starts_with($h, 'To:') && !str_starts_with($h, 'Subject:')));
            if (!@mail(implode(', ', $to), self::encodeHeader($subject), $body, implode("\r\n", $extra), '-f' . $from)) {
                throw new RuntimeException('The server could not send the e-mail (PHP mail). Check the mail settings');
            }
            return;
        }
        self::smtp($from, array_merge($to, $cc), implode("\r\n", $headers) . "\r\n\r\n" . $body);
    }

    // ------------------------------------------------------------------ SMTP

    private static function smtp(string $from, array $rcpts, string $data): void
    {
        $host = (string) Env::get('SMTP_HOST', 'localhost');
        $port = (int) Env::get('SMTP_PORT', '465');
        $secure = strtolower((string) Env::get('SMTP_SECURE', $port === 465 ? 'ssl' : 'tls'));
        $user = (string) Env::get('SMTP_USER', '');
        $pass = (string) Env::get('SMTP_PASS', '');
        $timeout = 20;

        $ctx = stream_context_create(['ssl' => ['verify_peer' => !Env::bool('SMTP_ALLOW_SELF_SIGNED'), 'verify_peer_name' => !Env::bool('SMTP_ALLOW_SELF_SIGNED'), 'SNI_enabled' => true]]);
        $remote = ($secure === 'ssl' ? 'ssl://' : 'tcp://') . "$host:$port";
        $phpError = '';
        set_error_handler(static function (int $no, string $msg) use (&$phpError) { $phpError .= ' ' . $msg; return true; });
        $fp = stream_socket_client($remote, $errno, $errstr, $timeout, STREAM_CLIENT_CONNECT, $ctx);
        restore_error_handler();
        if (!$fp) {
            if (stripos($phpError, 'certificate') !== false || stripos($phpError, 'SSL operation failed') !== false) {
                throw new RuntimeException("The mail server's security certificate is not valid for $host. Use the outgoing server name shown in cPanel (Email Accounts -> Connect Devices) as SMTP_HOST");
            }
            $why = trim($errstr) !== '' ? $errstr : (trim($phpError) !== '' ? trim(preg_replace('/^.*?\): /', '', trim($phpError))) : 'no answer');
            throw new RuntimeException("Could not connect to the mail server $host:$port ($why). Check SMTP_HOST, SMTP_PORT and SMTP_SECURE");
        }
        stream_set_timeout($fp, $timeout);
        try {
            self::expect($fp, [220]);
            $ehlo = gethostname() ?: 'localhost';
            self::cmd($fp, "EHLO $ehlo", [250]);
            if ($secure === 'tls') {
                self::cmd($fp, 'STARTTLS', [220]);
                if (!stream_socket_enable_crypto($fp, true, STREAM_CRYPTO_METHOD_TLSv1_2_CLIENT | STREAM_CRYPTO_METHOD_TLSv1_3_CLIENT)) {
                    throw new RuntimeException('Could not start a secure (TLS) connection with the mail server');
                }
                self::cmd($fp, "EHLO $ehlo", [250]);
            }
            if ($user !== '') {
                self::cmd($fp, 'AUTH LOGIN', [334]);
                self::cmd($fp, base64_encode($user), [334]);
                try {
                    self::cmd($fp, base64_encode($pass), [235]);
                } catch (RuntimeException) {
                    throw new RuntimeException('The mail server rejected the e-mail user name or password (SMTP_USER / SMTP_PASS)');
                }
            }
            self::cmd($fp, "MAIL FROM:<$from>", [250]);
            foreach ($rcpts as $r) {
                self::cmd($fp, "RCPT TO:<$r>", [250, 251]);
            }
            self::cmd($fp, 'DATA', [354]);
            // dot-stuffing: lines starting with "." get an extra "."
            $data = preg_replace('/^\./m', '..', $data);
            fwrite($fp, $data . "\r\n.\r\n");
            self::expect($fp, [250]);
            self::cmd($fp, 'QUIT', [221, 250]);
        } finally {
            fclose($fp);
        }
    }

    private static function cmd($fp, string $line, array $ok): string
    {
        fwrite($fp, $line . "\r\n");
        return self::expect($fp, $ok);
    }

    private static function expect($fp, array $ok): string
    {
        $resp = '';
        while (($l = fgets($fp, 2048)) !== false) {
            $resp .= $l;
            if (strlen($l) < 4 || $l[3] !== '-') {
                break;
            }
        }
        $code = (int) substr($resp, 0, 3);
        if (!in_array($code, $ok, true)) {
            $msg = trim(preg_replace('/\s+/', ' ', $resp)) ?: 'no answer (timeout)';
            throw new RuntimeException('Mail server said: ' . mb_substr($msg, 0, 180));
        }
        return $resp;
    }

    private static function encodeHeader(string $s): string
    {
        return preg_match('/[^\x20-\x7E]/', $s) ? '=?UTF-8?B?' . base64_encode($s) . '?=' : $s;
    }

    private static function encodeName(string $s): string
    {
        return preg_match('/[^\x20-\x7E]/', $s) ? self::encodeHeader($s) : '"' . str_replace('"', '', $s) . '"';
    }
}
