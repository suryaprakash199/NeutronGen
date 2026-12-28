<?php
declare(strict_types=1);

namespace App\Controllers;

use App\Core\{Database, HttpException, Request, Response};
use App\Services\{HistoryService, MailService};

/**
 * E-mail a quotation, job card or delivery note to the customer as a PDF attachment.
 * The PDF is produced in the browser from the print page and uploaded with the request.
 */
final class DocumentEmailController
{
    public const TYPES = ['quotation', 'job_card', 'delivery_note'];
    private const MAX_PDF = 12 * 1024 * 1024;
    private const LABEL = ['quotation' => 'Quotation', 'job_card' => 'Job card', 'delivery_note' => 'Delivery note'];

    /** GET /api/documents/email-info?doc_type=&doc_id=  suggested recipients/subject/message + history */
    public function info(Request $req): void
    {
        $doc = $this->load($req, (string) $req->query('doc_type'), (int) $req->query('doc_id'));
        $me = $req->user;
        $label = self::LABEL[$doc['type']];
        $greeting = $doc['salutation'] ?: ($doc['attn_name'] ? 'Dear ' . $doc['attn_name'] : 'Dear Sir/Madam');
        $what = match ($doc['type']) {
            'quotation' => "our quotation {$doc['no']}" . ($doc['subject'] ? " for {$doc['subject']}" : ''),
            'job_card' => "the job card {$doc['no']} (field service report and technical checklist)" . ($doc['subject'] ? " for {$doc['subject']}" : ''),
            'delivery_note' => "the delivery note {$doc['no']} for the parts delivered" . ($doc['subject'] ? " ({$doc['subject']})" : ''),
        };
        $message = "$greeting,\n\nPlease find attached $what.\n\n"
            . ($doc['type'] === 'quotation' ? "We look forward to your confirmation. Please contact us if you have any questions.\n\n" : "Please contact us if you have any questions.\n\n")
            . "Kind regards,\n{$me['full_name']}\nNeutron Energy Kenya Ltd.\n"
            . (!empty($me['phone']) ? $me['phone'] . "\n" : '') . "Tel: +254 722 402 550 / +254 797 300 003\nwww.nek.co.ke";
        Response::json([
            'enabled' => MailService::enabled(),
            'from' => MailService::from(),
            'from_name' => MailService::fromName(),
            'to' => $doc['email'] ?: '',
            'subject' => "$label {$doc['no']}" . ($doc['subject'] ? " – {$doc['subject']}" : '') . ' – Neutron Energy Kenya Ltd',
            'message' => $message,
            'file_name' => self::fileName($doc),
            'my_email' => $me['email'] ?? '',
            'history' => Database::all(
                'SELECT d.email_id, d.to_addresses, d.cc_addresses, d.subject, d.status, d.error, d.sent_at, e.full_name AS sent_by_name
                   FROM document_emails d LEFT JOIN employees e ON e.employee_id = d.sent_by
                  WHERE d.doc_type = ? AND d.doc_id = ? ORDER BY d.email_id DESC LIMIT 20', [$doc['type'], $doc['id']]),
        ]);
    }

    /** POST /api/documents/email  multipart: doc_type, doc_id, to, cc, subject, message, copy_me, pdf */
    public function send(Request $req): void
    {
        $doc = $this->load($req, (string) ($_POST['doc_type'] ?? ''), (int) ($_POST['doc_id'] ?? 0));
        if ($doc['type'] === 'quotation' && $doc['status'] === 'Draft') {
            throw new HttpException(409, 'Mark the quotation as sent before e-mailing it');
        }
        if ($doc['type'] === 'quotation' && $doc['status'] === 'Superseded') {
            throw new HttpException(409, 'This version was replaced by a revision; e-mail the latest version');
        }
        $errors = [];
        $to = self::addresses((string) ($_POST['to'] ?? ''), 'to', $errors);
        $cc = self::addresses((string) ($_POST['cc'] ?? ''), 'cc', $errors);
        if (!$to && !isset($errors['to'])) {
            $errors['to'] = 'Enter at least one e-mail address';
        }
        if (!empty($_POST['copy_me']) && filter_var($req->user['email'] ?? '', FILTER_VALIDATE_EMAIL) && !in_array(strtolower($req->user['email']), array_map('strtolower', array_merge($to, $cc)), true)) {
            $cc[] = $req->user['email'];
        }
        if (count($to) + count($cc) > 10) {
            $errors['to'] = 'Up to 10 recipients in total';
        }
        $subject = trim(preg_replace('/[\r\n]+/', ' ', (string) ($_POST['subject'] ?? '')));
        if ($subject === '') {
            $errors['subject'] = 'Enter a subject';
        }
        $message = trim((string) ($_POST['message'] ?? ''));
        $f = $_FILES['pdf'] ?? null;
        if (!$f || ($f['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
            $errors['pdf'] = 'The PDF could not be created. Please try again';
        } elseif ($f['size'] > self::MAX_PDF) {
            $errors['pdf'] = 'The PDF is too large (over 12 MB)';
        }
        if ($errors) {
            throw new HttpException(422, 'Please correct the highlighted fields', $errors);
        }
        $pdf = (string) file_get_contents($f['tmp_name']);
        if (!str_starts_with($pdf, '%PDF')) {
            throw new HttpException(422, 'The attachment is not a PDF', ['pdf' => 'Not a PDF']);
        }
        $fileName = self::fileName($doc);

        $status = 'Sent';
        $error = null;
        try {
            MailService::deliver($to, $cc, mb_substr($subject, 0, 255), $message, [['name' => $fileName, 'mime' => 'application/pdf', 'data' => $pdf]], $req->user['email'] ?? null);
        } catch (\RuntimeException $e) {
            $status = 'Failed';
            $error = mb_substr($e->getMessage(), 0, 255);
        }
        Database::insert('document_emails', [
            'doc_type' => $doc['type'], 'doc_id' => $doc['id'], 'doc_no' => $doc['no'], 'enquiry_id' => $doc['enquiry_id'],
            'to_addresses' => implode(', ', $to), 'cc_addresses' => $cc ? implode(', ', $cc) : null, 'subject' => mb_substr($subject, 0, 255),
            'message' => $message, 'file_name' => $fileName, 'size_bytes' => strlen($pdf), 'status' => $status, 'error' => $error, 'sent_by' => $req->userId(),
        ]);
        if ($status === 'Failed') {
            throw new HttpException(502, "The e-mail was not sent. $error");
        }
        if ($doc['enquiry_id']) {
            HistoryService::log((int) $doc['enquiry_id'], 'E-mail', self::LABEL[$doc['type']] . " {$doc['no']} e-mailed to " . implode(', ', $to), $req->userId());
        }
        Response::json(['message' => self::LABEL[$doc['type']] . " {$doc['no']} sent to " . implode(', ', $to)]);
    }

    // ------------------------------------------------------------------

    private static function addresses(string $raw, string $field, array &$errors): array
    {
        $out = [];
        foreach (preg_split('/[,;\s]+/', $raw, -1, PREG_SPLIT_NO_EMPTY) as $a) {
            if (!filter_var($a, FILTER_VALIDATE_EMAIL)) {
                $errors[$field] = "\"$a\" is not a valid e-mail address";
                continue;
            }
            if (!in_array(strtolower($a), array_map('strtolower', $out), true)) {
                $out[] = $a;
            }
        }
        return $out;
    }

    private static function fileName(array $doc): string
    {
        return str_replace(['/', '\\'], '-', $doc['no']) . '.pdf';
    }

    /** Load the document and check that the user may see it. */
    private function load(Request $req, string $type, int $id): array
    {
        if (!in_array($type, self::TYPES, true) || $id <= 0) {
            throw new HttpException(422, 'Unknown document');
        }
        $me = $req->userId();
        switch ($type) {
            case 'quotation':
                if (!$req->isManager()) {
                    throw new HttpException(403, 'Only managers can e-mail quotations');
                }
                $r = Database::one("SELECT q.quotation_id AS id, q.quote_no AS no, q.enquiry_id, q.status, q.subject, q.attn_name, q.salutation,
                        COALESCE(NULLIF(q.attn_email, ''), c.email) AS email
                      FROM quotations q JOIN customers c ON c.customer_id = q.customer_id WHERE q.quotation_id = ?", [$id]);
                break;
            case 'job_card':
                $r = Database::one("SELECT j.job_card_id AS id, j.job_no AS no, j.enquiry_id, j.status, j.assigned_employee_id, j.created_by,
                        CONCAT(j.visit_type, ' · ', g.generator_name) AS subject, NULL AS attn_name, NULL AS salutation, c.email
                      FROM job_cards j JOIN customers c ON c.customer_id = j.customer_id JOIN customer_generators g ON g.generator_id = j.generator_id
                     WHERE j.job_card_id = ?", [$id]);
                if ($r && !$req->isManager() && !in_array($me, [(int) $r['assigned_employee_id'], (int) $r['created_by']], true)) {
                    throw new HttpException(403, 'This job card is assigned to someone else');
                }
                break;
            default:
                $r = Database::one("SELECT d.dn_id AS id, d.dn_no AS no, d.enquiry_id, d.status, d.delivered_by, d.created_by,
                        en.enquiry_code AS subject, NULL AS attn_name, NULL AS salutation, c.email
                      FROM delivery_notes d JOIN customers c ON c.customer_id = d.customer_id JOIN enquiries en ON en.enquiry_id = d.enquiry_id
                     WHERE d.dn_id = ?", [$id]);
                if ($r && !$req->isManager() && !in_array($me, [(int) $r['delivered_by'], (int) $r['created_by']], true)) {
                    throw new HttpException(403, 'This delivery note belongs to someone else');
                }
        }
        if (!$r) {
            throw HttpException::notFound(self::LABEL[$type]);
        }
        return $r + ['type' => $type];
    }
}
