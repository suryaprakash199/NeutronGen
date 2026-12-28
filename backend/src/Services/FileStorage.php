<?php
declare(strict_types=1);

namespace App\Services;

use App\Core\Env;
use App\Core\HttpException;

/**
 * Stores uploaded photos OUTSIDE the web root (backend/storage by default, or STORAGE_PATH in .env)
 * and serves them only through authenticated API routes.
 * Images are already resized/compressed in the browser; here we only validate and save.
 */
final class FileStorage
{
    private const MAX_BYTES = 8 * 1024 * 1024; // 8 MB hard limit per photo
    private const TYPES = [IMAGETYPE_JPEG => ['image/jpeg', 'jpg'], IMAGETYPE_PNG => ['image/png', 'png'], IMAGETYPE_WEBP => ['image/webp', 'webp']];

    public static function root(): string
    {
        $root = Env::get('STORAGE_PATH') ?: dirname(__DIR__, 2) . '/storage';
        return rtrim($root, '/\\');
    }

    /**
     * Validate and save an uploaded image from $_FILES[$field].
     * @return array{file_path:string,mime:string,size_bytes:int,width:int,height:int}
     */
    public static function saveImage(string $field, string $folder): array
    {
        $f = $_FILES[$field] ?? null;
        if (!$f || ($f['error'] ?? UPLOAD_ERR_NO_FILE) === UPLOAD_ERR_NO_FILE) {
            throw new HttpException(422, 'Please choose a photo', [$field => 'Photo is required']);
        }
        if ($f['error'] !== UPLOAD_ERR_OK) {
            $msg = in_array($f['error'], [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true)
                ? 'The photo is larger than the server allows' : 'The photo could not be uploaded';
            throw new HttpException(422, $msg, [$field => $msg]);
        }
        if ($f['size'] > self::MAX_BYTES) {
            throw new HttpException(422, 'Photo must be 8 MB or smaller', [$field => 'Photo too large']);
        }
        $info = @getimagesize($f['tmp_name']);
        if (!$info || !isset(self::TYPES[$info[2]])) {
            throw new HttpException(422, 'Only JPG, PNG or WebP photos are allowed', [$field => 'Not a supported image']);
        }
        [$mime, $ext] = self::TYPES[$info[2]];

        $rel = trim($folder, '/') . '/' . date('Y/m') . '/' . bin2hex(random_bytes(12)) . '.' . $ext;
        $abs = self::root() . '/' . $rel;
        if (!is_dir(dirname($abs)) && !@mkdir(dirname($abs), 0775, true) && !is_dir(dirname($abs))) {
            throw new HttpException(500, 'Storage folder is not writable. Check backend/storage permissions');
        }
        $ok = is_uploaded_file($f['tmp_name']) ? move_uploaded_file($f['tmp_name'], $abs) : @rename($f['tmp_name'], $abs);
        if (!$ok) {
            throw new HttpException(500, 'Could not save the photo. Check backend/storage permissions');
        }
        @chmod($abs, 0644);
        return ['file_path' => $rel, 'mime' => $mime, 'size_bytes' => (int) $f['size'], 'width' => (int) $info[0], 'height' => (int) $info[1]];
    }

    /**
     * Validate and save an uploaded document (PDF, JPG, PNG or WebP, max 10 MB) from $_FILES[$field].
     * @return array{file_path:string,mime:string,size_bytes:int,name:string}
     */
    public static function saveDocument(string $field, string $folder): array
    {
        $f = $_FILES[$field] ?? null;
        if (!$f || ($f['error'] ?? UPLOAD_ERR_NO_FILE) === UPLOAD_ERR_NO_FILE) {
            throw new HttpException(422, 'Please choose a file', [$field => 'File is required']);
        }
        if ($f['error'] !== UPLOAD_ERR_OK) {
            $msg = in_array($f['error'], [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true)
                ? 'The file is larger than the server allows' : 'The file could not be uploaded';
            throw new HttpException(422, $msg, [$field => $msg]);
        }
        if ($f['size'] > 10 * 1024 * 1024) {
            throw new HttpException(422, 'The file must be 10 MB or smaller', [$field => 'File too large']);
        }
        $head = (string) file_get_contents($f['tmp_name'], false, null, 0, 5);
        if ($head === '%PDF-') {
            [$mime, $ext] = ['application/pdf', 'pdf'];
        } else {
            $info = @getimagesize($f['tmp_name']);
            if (!$info || !isset(self::TYPES[$info[2]])) {
                throw new HttpException(422, 'Only PDF, JPG, PNG or WebP files are allowed', [$field => 'Not a supported file']);
            }
            [$mime, $ext] = self::TYPES[$info[2]];
        }
        $rel = trim($folder, '/') . '/' . date('Y/m') . '/' . bin2hex(random_bytes(12)) . '.' . $ext;
        $abs = self::root() . '/' . $rel;
        if (!is_dir(dirname($abs)) && !@mkdir(dirname($abs), 0775, true) && !is_dir(dirname($abs))) {
            throw new HttpException(500, 'Storage folder is not writable. Check backend/storage permissions');
        }
        $ok = is_uploaded_file($f['tmp_name']) ? move_uploaded_file($f['tmp_name'], $abs) : @rename($f['tmp_name'], $abs);
        if (!$ok) {
            throw new HttpException(500, 'Could not save the file. Check backend/storage permissions');
        }
        @chmod($abs, 0644);
        $name = preg_replace('/[^\w .()\-]+/u', '_', basename((string) ($f['name'] ?? ''))) ?: "document.$ext";
        return ['file_path' => $rel, 'mime' => $mime, 'size_bytes' => (int) $f['size'], 'name' => mb_substr($name, 0, 150)];
    }

    /** Stream a stored file to the browser (inline; $name sets the file name when saved). */
    public static function serve(string $rel, string $mime, ?string $name = null): never
    {
        $abs = self::root() . '/' . ltrim($rel, '/');
        if (str_contains($rel, '..') || !is_file($abs)) {
            throw HttpException::notFound('File');
        }
        header('Content-Type: ' . $mime);
        header('Content-Length: ' . filesize($abs));
        if ($name !== null) {
            header('Content-Disposition: inline; filename="' . str_replace(['"', "\r", "\n"], '', $name) . '"');
        }
        header('Cache-Control: private, max-age=86400');
        header('X-Content-Type-Options: nosniff');
        readfile($abs);
        exit;
    }

    public static function delete(?string $rel): void
    {
        if ($rel && !str_contains($rel, '..')) {
            @unlink(self::root() . '/' . ltrim($rel, '/'));
        }
    }

    /** Validate a signature captured on screen (PNG data URL, max ~400 KB). */
    public static function validSignature(?string $dataUrl): bool
    {
        if ($dataUrl === null || $dataUrl === '') {
            return true;
        }
        if (strlen($dataUrl) > 400_000 || !str_starts_with($dataUrl, 'data:image/png;base64,')) {
            return false;
        }
        $bin = base64_decode(substr($dataUrl, 22), true);
        return $bin !== false && str_starts_with($bin, "\x89PNG");
    }
}
