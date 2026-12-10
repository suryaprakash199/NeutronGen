<?php
declare(strict_types=1);

/**
 * Create the first real Super Admin account on a production server (instead of loading demo data),
 * or reset the password of an existing account.
 *
 *   php database/create_admin.php
 *
 * It asks for name, email and password. If the email already exists you can reset its
 * password and make it an active Super Admin.
 */

require dirname(__DIR__) . '/src/autoload.php';

use App\Core\Database;

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

function ask(string $q, bool $hidden = false): string
{
    echo $q;
    $canHide = $hidden && DIRECTORY_SEPARATOR === '/' && function_exists('shell_exec') && stream_isatty(STDIN);
    if ($canHide) {
        shell_exec('stty -echo');
    }
    $v = trim((string) fgets(STDIN));
    if ($canHide) {
        shell_exec('stty echo');
        echo "\n";
    }
    return $v;
}

echo "== NeutronGen: create / reset a Super Admin account ==\n";
$email = strtolower(ask('Email: '));
if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
    fwrite(STDERR, "That is not a valid email address.\n");
    exit(1);
}
$existing = Database::one('SELECT employee_id, full_name, role FROM employees WHERE email = ?', [$email]);
$name = $existing['full_name'] ?? '';
if ($existing) {
    echo "An account already exists for {$existing['full_name']} ({$existing['role']}).\n";
    if (strtolower(ask('Reset its password and make it an active Super Admin? [y/N]: ')) !== 'y') {
        echo "Nothing changed.\n";
        exit(0);
    }
} else {
    $name = ask('Full name: ');
    if ($name === '') {
        fwrite(STDERR, "Name is required.\n");
        exit(1);
    }
}

$pw = ask('Password (min 8 characters): ', true);
if (strlen($pw) < 8) {
    fwrite(STDERR, "Password must be at least 8 characters.\n");
    exit(1);
}
if (ask('Repeat password: ', true) !== $pw) {
    fwrite(STDERR, "Passwords do not match.\n");
    exit(1);
}

$hash = password_hash($pw, PASSWORD_DEFAULT);
if ($existing) {
    Database::exec("UPDATE employees SET password_hash = ?, role = 'Super Admin', is_active = 1 WHERE employee_id = ?", [$hash, $existing['employee_id']]);
    Database::exec('DELETE FROM auth_tokens WHERE employee_id = ?', [$existing['employee_id']]);
    echo "Password reset. {$existing['full_name']} is now an active Super Admin.\n";
} else {
    Database::insert('employees', ['full_name' => $name, 'email' => $email, 'role' => 'Super Admin', 'department' => 'Management', 'password_hash' => $hash]);
    echo "Super Admin account created for $name <$email>. Sign in and add your employees from the Employees page.\n";
}
