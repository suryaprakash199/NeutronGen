<?php
declare(strict_types=1);

namespace App\Services;

use App\Core\Database;

/** Writes the enquiry audit trail (EnquiryHistory). */
final class HistoryService
{
    public static function log(
        int $enquiryId,
        string $action,
        ?string $details = null,
        ?int $userId = null,
        ?string $oldStatus = null,
        ?string $newStatus = null
    ): void {
        Database::insert('enquiry_history', [
            'enquiry_id' => $enquiryId,
            'action'     => $action,
            'old_status' => $oldStatus,
            'new_status' => $newStatus,
            'details'    => $details,
            'changed_by' => $userId ?: null,
        ]);
    }
}
