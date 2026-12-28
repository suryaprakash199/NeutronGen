<?php
declare(strict_types=1);

namespace App\Controllers;

use App\Core\{Database, HttpException, Request, Response, Validator};
use App\Services\FileStorage;

/** Quotation settings: default terms, signatory, numbering start, signature and stamp images (Super Admin edits). */
final class SettingsController
{
    public const QUOTE_KEYS = ['quote_signatory_name', 'quote_signatory_title', 'quote_closing', 'quote_payment_terms',
        'quote_delivery', 'quote_validity', 'quote_exclusions', 'quote_start_seq'];
    private const IMAGE_KEYS = ['signature' => 'quote_signature_path', 'stamp' => 'quote_stamp_path'];

    public static function quotationDefaults(): array
    {
        $rows = Database::all("SELECT setting_key, setting_value FROM app_settings WHERE setting_key LIKE 'quote\\_%'");
        $out = array_fill_keys(self::QUOTE_KEYS, '');
        foreach ($rows as $r) {
            $out[$r['setting_key']] = (string) $r['setting_value'];
        }
        return $out;
    }

    public static function hasImage(string $key): bool
    {
        return (bool) Database::scalar('SELECT setting_value FROM app_settings WHERE setting_key = ?', [$key]);
    }

    /** GET /api/settings/quotations  (Managers) */
    public function quotations(Request $req): void
    {
        $d = self::quotationDefaults();
        unset($d['quote_signature_path'], $d['quote_stamp_path']);
        $d['has_signature'] = self::hasImage('quote_signature_path');
        $d['has_stamp'] = self::hasImage('quote_stamp_path');
        $year = (int) date('Y');
        $d['next_number'] = QuotationController::formatNo($year, max(
            (int) Database::scalar('SELECT COALESCE(MAX(quote_seq), 0) FROM quotations WHERE quote_year = ?', [$year]) + 1,
            max(1, (int) $d['quote_start_seq'])), 0);
        Response::json($d);
    }

    /** PUT /api/settings/quotations  (Super Admin) */
    public function saveQuotations(Request $req): void
    {
        $rules = array_fill_keys(self::QUOTE_KEYS, 'string');
        $rules['quote_start_seq'] = 'int|between:1,99999';
        $rules['quote_signatory_name'] = 'string|max:120';
        $rules['quote_signatory_title'] = 'string|max:120';
        $data = Validator::validate($req->all(), $rules, true);
        foreach ($data as $k => $v) {
            Database::exec('INSERT INTO app_settings (setting_key, setting_value) VALUES (?, ?) ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)',
                [$k, trim((string) $v)]);
        }
        $this->quotations($req);
    }

    /** POST /api/settings/quotations/signature|stamp  multipart photo  (Super Admin) */
    public function uploadImage(Request $req): void
    {
        $key = $this->imageKey($req);
        $file = FileStorage::saveImage('photo', 'settings');
        $old = Database::scalar('SELECT setting_value FROM app_settings WHERE setting_key = ?', [$key]);
        Database::exec('INSERT INTO app_settings (setting_key, setting_value) VALUES (?, ?) ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)',
            [$key, $file['file_path'] . '|' . $file['mime']]);
        if ($old) {
            FileStorage::delete(explode('|', (string) $old)[0]);
        }
        $this->quotations($req);
    }

    /** DELETE /api/settings/quotations/signature|stamp  (Super Admin) */
    public function deleteImage(Request $req): void
    {
        $key = $this->imageKey($req);
        $old = Database::scalar('SELECT setting_value FROM app_settings WHERE setting_key = ?', [$key]);
        Database::exec('DELETE FROM app_settings WHERE setting_key = ?', [$key]);
        if ($old) {
            FileStorage::delete(explode('|', (string) $old)[0]);
        }
        $this->quotations($req);
    }

    /** GET /api/settings/quotations/signature|stamp  image (Managers; ?token= allowed) */
    public function image(Request $req): void
    {
        $val = Database::scalar('SELECT setting_value FROM app_settings WHERE setting_key = ?', [$this->imageKey($req)]);
        if (!$val) {
            throw HttpException::notFound('Image');
        }
        [$path, $mime] = array_pad(explode('|', (string) $val), 2, 'image/png');
        FileStorage::serve($path, $mime ?: 'image/png');
    }

    private function imageKey(Request $req): string
    {
        // Routes: /api/settings/quotations/signature and /api/settings/quotations/stamp
        $path = (string) parse_url((string) ($_SERVER['REQUEST_URI'] ?? ''), PHP_URL_PATH);
        $kind = str_ends_with($path, '/signature') ? 'signature' : (str_ends_with($path, '/stamp') ? 'stamp' : '');
        return self::IMAGE_KEYS[$kind] ?? throw HttpException::notFound('Setting');
    }
}
