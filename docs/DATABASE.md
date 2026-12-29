# Database design

Schema file: `backend/database/schema.sql` (MySQL 8 / MariaDB, InnoDB, utf8mb4 on every table). It and the migrations never `CREATE DATABASE` or `USE` one: import them into the database you select, whatever its name (shared hosting adds a prefix such as `nekcoke_`).

```
employees 1───* enquiries (assigned_employee_id, created_by, closed_by)
employees 1───* tasks (assigned_employee_id)
employees 1───* reminders, notifications, enquiry_history (changed_by), auth_tokens
customers 1───* enquiries
customers 1───* customer_sites 1───* customer_generators
customer_generators 1───* job_cards 1───* job_card_photos
employees 1───* daily_updates 1───* daily_update_replies
enquiries 1───* tasks, reminders, notifications, enquiry_history
tasks     1───* reminders, notifications
```

| Table | Purpose | Key columns |
|-------|---------|-------------|
| `employees` | Staff & app users | `employee_id` PK, `email` UNIQUE, `role` (Admin/Manager/Staff), `password_hash`, `is_active` |
| `auth_tokens` | Login sessions | `token_hash` UNIQUE, `expires_at`, FK → employees (cascade) |
| `customers` | Customer register | `customer_id` PK, `phone_number` UNIQUE (stops duplicates), name/company/email/location/address, `created_at` |
| `customer_generators` | Customer equipment register | FK customer (restrict), `generator_name`, brand/model/`kva_rating`, `serial_number` UNIQUE, `engine_model`, `oil_capacity_litres`, `coolant_capacity_litres`, `fuel_tank_capacity_litres`, `battery_spec`, `site_location`, `installation_date`, `running_hours`, `last_service_date`, `next_service_date`, `warranty_expiry`, `status`, `notes` |
| `customer_sites` | Customer locations | `created_by` (005), FK customer (restrict), `site_name` (UNIQUE per customer), `address`, `town`, `maps_url`, `contact_person`, `contact_phone`, `notes`. Migration 004 creates one site per existing generator location and links the generators |
| `job_cards` | Field service report per generator visit | `job_no` UNIQUE (JC-YYYY-00001), FK generator (restrict), `site_id`, `customer_id`, `enquiry_id`, `task_id`, `visit_type`, `status` (Open/In Progress/Completed/Approved), `assigned_employee_id`, `job_date`, `readings` JSON, `checklist` JSON (`item_key → SAT/UNSAT/NA`), `hours_run`, `next_service_hours/date`, `work_done`, comments, contact, `customer_signature`/`engineer_signature` (PNG data URL), `completed_at`, `approved_at/by`, `review_notes` |
| `job_card_photos` | Photos for a job card | FK job card (cascade), `kind` (Work/Stamp), `file_path` (relative to storage), size, width/height, `uploaded_by` |
| `daily_updates` | Staff daily work log | FK employee, `work_date`, `sites_visited`, `work_done`, `issues`, `plan_tomorrow`, `photo_path` |
| `daily_update_replies` | Comments on an update | FK update (cascade), `employee_id`, `comment` |
| `enquiries` | One row per call | `enquiry_code` UNIQUE (ENQ-YYYY-00001), FK customer (restrict), `category`, `reason_for_call`, `priority`, `status` (Awaiting Approval, Declined, New, Assigned, In Progress, Waiting for Customer, Pending, Completed, Closed), approval (`approved_by_name`, `approval_method`, `approved_on`, `lpo_number`, `approval_note`, `approval_file_*`, `approval_recorded_by/at`, `declined_reason`, `declined_at`; migration 014), `assigned_employee_id`, `expected_completion_date`, `follow_up_date`, `work_performed`, `completion_notes`, `actual_completion_date`, `completion_confirmed`, `closed_at/closed_by`, `customer_rating` (1-5, CHECK), `customer_feedback` |
| `tasks` | Work items for an enquiry | FK enquiry (cascade), `assigned_employee_id`, `deadline`, `follow_up_at`, `status` (Pending/In Progress/Completed/Overdue/Cancelled), `progress` 0-100 (CHECK), `work_performed`, `completed_at`, `overdue_notified_at` |
| `reminders` | Scheduled follow-ups / due reminders | `reminder_type`, `remind_at`, `status` (Scheduled/Sent/Dismissed), `sent_at` |
| `notifications` | In-app (+email) alerts | `type` (incl. JobCard, DailyUpdate), `title`, `message`, `link` (page to open), `is_read`, `read_at`, `email_sent` |
| `enquiry_history` | Audit trail | `action`, `old_status`, `new_status`, `details`, `changed_by`, `changed_at` |

### Indexes
- Enquiries: `status`, `category`, `priority`, `call_datetime`, `follow_up_date`, `assigned_employee_id` (all used by filters and reports).
- Tasks: `status`, `deadline`, `assigned_employee_id` (overdue scan, task lists).
- Reminders: `(status, remind_at)` (reminder engine).
- Notifications: `(employee_id, is_read)` (unread count), `created_at`.
- History: `(enquiry_id, changed_at)`.
- Generators: `customer_id`, `status`, `next_service_date`, and each filter part number (fast part-number search).
- Customers: `customer_name`, `email`, plus UNIQUE `phone_number`.

Phone numbers are normalised before saving (digits plus an optional leading `+`). Duplicate detection also compares the last 9 digits, so local and international formats of the same number match.

### Photo storage
Photos are **files**, not database rows: they are saved under `backend/storage/` (or `STORAGE_PATH`), in `jobcards/YYYY/MM/` and `daily/YYYY/MM/`, outside the web root. The API serves them only to signed-in users who are allowed to see the job card or update. Back up this folder together with the database (`deploy/backup.sh` does both).

### Roles and record owners (migration 005)
`employees.role` is `Super Admin`, `Admin`, `Manager` or `Employee` (005 turns existing `Admin` into `Super Admin` and `Staff` into `Employee`). `customers.created_by` and `customer_sites.created_by` record who created the row (existing rows stay NULL, which means only the Super Admin may change them). `enquiries`, `tasks`, `customer_generators` and `job_cards` already had `created_by`. The API uses these columns for the "edit only your own records" rule.

### Customer type, KRA PIN and payment (migration 006)
`customers.customer_type` (`Private`/`Company`, existing rows: Company when `company_name` is filled), `kra_pin` (indexed), `payment_contact_name`, `payment_contact_phone`, `payment_location`. `customer_sites` gets the same three payment columns; empty means "same as the customer".

### Delivery notes (migration 007)
`delivery_notes`: `dn_no` UNIQUE (DN-YYYY-00001), FK enquiry (restrict), `job_card_id`, `customer_id`, `site_id`, `generator_id`, `dn_date`, `status` (Draft/Delivered), `delivered_by`, `vehicle_no`, `received_by_name/phone`, `notes`, `customer_signature` / `employee_signature` (PNG data URL), `stamp_path` (file in storage), `delivered_at`, `created_by`.
`delivery_note_items`: `dn_id` (cascade), `line_no`, `description`, `part_number`, `quantity` DECIMAL(10,2), `unit`, `remarks`. No prices.

### Generator filters (migration 012)
`generator_filters`: FK generator (cascade), `filter_type` (Air, Oil, Bypass oil, Fuel, Fuel/water separator, Coolant, Crankcase breather, Other), `other_name`, `part_no` (indexed), `equivalents` (comma separated), `quantity`, `sort_order`. Migration 012 moved the old single `air/oil/fuel/fuel_water_separator_part_no` columns into this table (quantity 1) and removed them. Migration 013 removed the `position` column again.

### Annual service contracts (migration 010)
`contracts`: `contract_no` UNIQUE (`NEK/AMC/001/2027`) from `contract_seq` + `contract_year` (UNIQUE together; a renewal keeps the seq), FK customer (restrict), `title`, `start_date`, `end_date`, `interval_months`, `lead_days`, `currency`, `contract_value`, `vat_mode`, `billing_cycle`, `status` (Active/Cancelled/Renewed; Upcoming/Expiring/Expired are worked out from the dates), `default_employee_id`, `notes`, signed `document_*` (file in storage), `renewed_from_id`, `renewal_notified_at`, `cancelled_at`, `created_by`.
`contracts.generator_id` (migration 011): the one generator a contract covers (FK restrict). Migration 011 replaced the earlier `contract_generators` table: a contract that covered several generators keeps the first, and the others are listed in its notes.
`contract_visits`: `visit_no`, `planned_date` (follows the last done visit), `status` Planned → Scheduled (enquiry + job cards made) → Done / Skipped, `enquiry_id`, `done_date`, `notes`, `overdue_notified_at`.
`contract_billings`: `bill_no`, `due_date`, `amount`, `status` Due/Invoiced/Paid, `invoice_ref`, `invoiced_at`, `paid_at`, `notified_at`.
`job_cards.contract_visit_id` links a job card to its visit. Notification type `Contract` added.

### E-mail log (migration 009)
`document_emails`: `doc_type` (quotation/job_card/delivery_note), `doc_id`, `doc_no`, `enquiry_id` (set null), `to_addresses`, `cc_addresses`, `subject`, `message`, `file_name`, `size_bytes`, `status` (Sent/Failed), `error`, `sent_by` (set null), `sent_at`. One row per send attempt.

### Quotations (migration 008)
`quotations`: `quote_year`, `quote_seq`, `revision` (UNIQUE together) and `quote_no` UNIQUE (`NEK/Q291/2026`, `NEK/Q291R1/2026`), `parent_id` (original of a revision), FK enquiry (restrict), `job_card_id`, `customer_id`, `site_id`, `generator_id`, `quote_date`, `status` (Draft/Sent/Accepted/Rejected/Superseded), `currency` (KES/USD), `vat_mode` (Excluded = "+VAT" / Added) and `vat_rate`, letter fields (`to_block`, `attn_*`, `salutation`, `subject`, `notes_title`, `notes`, `delivery`, `payment_terms`, `validity`, `exclusions`, `closing`, `signatory_*`), `subtotal`, `vat_amount`, `total`, `sent_at`, `decided_at`, `decision_note`, `created_by`.
`quotation_items`: `quotation_id` (cascade), `line_no`, `description`, `quantity` (NULL = lump sum), `unit`, `unit_price`, `line_total`.
`app_settings`: key/value store for quotation defaults, the starting number and the signature/stamp image paths (files in storage).

### Migration 015: one character set everywhere
`015_utf8mb4_everywhere.sql` converts every table to `utf8mb4` / `utf8mb4_unicode_ci`. Older installs had `latin1_swedish_ci` or `utf8mb4_general_ci` tables, and mixing collations can break text comparisons. Data is kept, and it is safe to repeat.

### Hosting-friendly SQL (rule for new files)
No `CREATE DATABASE`, no `USE`, and `ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci` on every `CREATE TABLE`. The GitHub build fails if a file breaks this. Compare text from older tables with `CONVERT(x USING utf8mb4) COLLATE utf8mb4_unicode_ci`.
