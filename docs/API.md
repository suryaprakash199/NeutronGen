# REST API reference

Base URL: `http://localhost:8000/api` (dev) or `/api` (production).
All endpoints except login need `Authorization: Bearer <token>`.
Errors: `{ "message": "...", "errors": { "field": "..." } }` with status 401 / 403 / 404 / 409 / 422 / 500.

## Auth
| Method | Path | Body / notes |
|--------|------|--------------|
| POST | `/auth/login` | `{ email, password }` → `{ token, user }` |
| GET | `/auth/me` | current user |
| POST | `/auth/logout` | revokes token |

## Dashboard
| GET | `/dashboard` | summary counts, `periods` (today/week/month/last_month/all counts), `activities`, `open_tasks`, `followups`, `trend` (30 days), `trend_monthly` (6 months), `reviews`, `rating`, by_category, by_status, upcoming reminders, overdue tasks |
|-----|--------------|-----|

## Employees
| Method | Path | Notes |
|--------|------|-------|
| GET | `/employees?active=1` | with `open_tasks` count |
| POST | `/employees` | **Admin**. `{ full_name, email, phone, department, role, password, is_active }` |
| PUT | `/employees/{id}` | **Admin**. Same fields, `password` optional |

## Customers
| Method | Path | Notes |
|--------|------|-------|
| GET | `/customers?search=&page=&page_size=` | search name / phone / company / email |
| GET | `/customers/lookup?phone=` | existing customer or `null` (used while typing a phone number) |
| GET | `/customers/{id}` | customer + `enquiries[]` history |
| POST | `/customers` | `{ customer_name*, phone_number*, company_name, email, location, address }`. **409** + `existing` if the phone is already registered |
| PUT | `/customers/{id}` | same fields |

## Generators (customer equipment register)
| Method | Path | Notes |
|--------|------|-------|
| GET | `/generators` | `search` (name, customer, serial, any filter part number or equivalent), `customer_id`, `status`, `brand`, `service=overdue|due30`, `page`, `page_size`. Returns `{ data, total, stats, brands }` |
| GET | `/generators/export` | same filters → `.xlsx` |
| GET | `/generators/{id}` | one generator with customer details |
| POST | `/generators` | `{ customer_id*, generator_name*, brand, model, kva_rating, serial_number, engine_model, filters: [{ filter_type (Air/Oil/Bypass oil/Fuel/Fuel/water separator/Coolant/Crankcase breather/Other), other_name (for Other), part_no*, equivalents: [..] or "a, b", quantity (1–999) }], oil_capacity_litres, coolant_capacity_litres, fuel_tank_capacity_litres, battery_spec, site_location, installation_date, running_hours, last_service_date, next_service_date, warranty_expiry, status (Active/Standby/Under Repair/Decommissioned), notes }`. **409** if the serial number already exists. Part numbers and serials are saved in capitals. PUT without `filters` keeps the list; `filters: []` clears it. Errors are keyed `filters.N.field`. Responses include `filters[]` (with `label`, e.g. "Air filter") and `filters_summary` ("Air ×4 · Oil ×6") |
| PUT | `/generators/{id}` | same fields |
| DELETE | `/generators/{id}` | **Admin/Manager** |

`GET /customers/{id}` also returns `generators[]`.

## Permissions
Roles: `Super Admin`, `Admin`, `Manager`, `Employee`.
- **DELETE** endpoints are **Super Admin only** (others get **403**).
- **PUT/PATCH** on customers, sites, generators and tasks: Super Admin, or the record's creator (`created_by`). Enquiries, task progress, job cards: also the assigned employee. Otherwise **403**. Records with `created_by = null` are Super Admin only.
- Daily updates: the author on the same day, or the Super Admin. `DELETE /daily-updates/{id}` (Super Admin).
- `DELETE /customers/{id}` (Super Admin): **409** while the customer still has enquiries, generators or job cards.
- Employees: Super Admin manages every role and is the only one who can change `is_active`; Admin manages Managers and Employees; the last active Super Admin can't be demoted or deactivated (**409**).

## Sites (customer locations)
| Method | Path | Notes |
|--------|------|-------|
| GET | `/sites` | `customer_id`, `search` |
| GET | `/sites/{id}` | site with its `generators[]` |
| POST | `/sites` | `{ customer_id*, site_name*, address, town, maps_url (https), contact_person, contact_phone, notes }`. Names are unique per customer |
| PUT | `/sites/{id}` | same fields |
| DELETE | `/sites/{id}` | **Admin/Manager**. **409** if the site still has generators |

Customers: `customer_type*` (`Private`/`Company`), `customer_name` (required for Private; for Company it defaults to the company name), `company_name` (required for Company), `kra_pin*` (normalised to upper case without spaces; must match `^[A-Z][0-9]{9}[A-Z]$`), `phone_number*`, `email`, `location`, `address`, `payment_contact_name`, `payment_contact_phone`, `payment_location`. The same fields apply to a new customer sent with `POST /enquiries`. Sites also accept `payment_contact_name`, `payment_contact_phone`, `payment_location`. `GET /customers?search=` also matches the KRA PIN.

Generators now need `site_id*` (the site decides the customer) and accept `year_of_manufacture`. `GET /customers/{id}` returns `sites[]`, each with its `generators[]`. Enquiries accept optional `site_id` and `generator_id`.

## Job cards
| Method | Path | Notes |
|--------|------|-------|
| GET | `/job-cards/template` | checklist sections/items, reading keys, visit types, photo limits |
| GET | `/job-cards` | `status`, `employee_id`, `generator_id`, `site_id`, `customer_id`, `enquiry_id`, `mine=1`, `search`, `from`, `to`, `page`. Staff only see their own. Returns `{ data, total, counts }` |
| GET | `/job-cards/{id}` | full card with `photos[]`, generator, site and customer details |
| POST | `/job-cards` | `{ generator_id*, visit_type*, job_date*, assigned_employee_id, customer_complaint, enquiry_id, task_id }` → number `JC-YYYY-00001` |
| PUT | `/job-cards/{id}` | partial save: readings, checklist, hours, work_done, comments, contact, signatures (PNG data URL ≤ 400 KB) |
| POST | `/job-cards/{id}/photos` | multipart `photo` (JPEG/PNG/WebP ≤ 8 MB), `kind` Work/Stamp, `caption` |
| GET / DELETE | `/job-cards/photos/{photoId}` | image (`?token=` allowed) / remove |
| POST | `/job-cards/{id}/complete` | needs work done, contact name, ≥1 work photo, engineer signature, customer signature **or** stamp photo, and the full checklist for Service/Maintenance. Updates the generator, completes the linked task, notifies managers |
| POST | `/job-cards/{id}/approve` | **Admin/Manager** |
| POST | `/job-cards/{id}/return` | **Admin/Manager**, `{ notes* }`: back to In Progress |
| DELETE | `/job-cards/{id}` | **Admin/Manager** |

## Quotations (Admin/Manager/Super Admin)
| Method | Path | Notes |
|--------|------|-------|
| GET | `/quotations` | `status`, `search`, `enquiry_id`, `customer_id`, `from`, `to`, `include_superseded`, `page`. Returns `{ data, total, counts }` |
| GET | `/quotations/{id}` | full quotation with `items[]`, `versions[]` (all revisions of this number), `has_signature`, `has_stamp` |
| POST | `/quotations` | `{ enquiry_id*, job_card_id, generator_id, subject, currency (KES/USD), vat_mode (Excluded/Added) }` → Draft `NEK/Q###/YYYY`, pre-filled with the customer address and default terms |
| PUT | `/quotations/{id}` | Draft only, creator or Super Admin: header, terms and `items[]` (`description`, `quantity` (empty = lump sum "-"), `unit`, `unit_price`); totals are recalculated |
| POST | `/quotations/{id}/status` | `{ status: Sent / Accepted / Rejected / Draft (Super Admin unlock), note }`. Sending a revision marks older versions Superseded |
| POST | `/quotations/{id}/revise` | copy as next revision (`…R1`, `…R2`) in Draft |
| POST | `/quotations/{id}/duplicate` | copy as a new quotation number (another option for the same enquiry) |
| DELETE | `/quotations/{id}` | **Super Admin** |
| GET / PUT | `/settings/quotations` | defaults (signatory, payment terms, delivery, validity, exclusions, closing), `quote_start_seq`, `next_number`; PUT is Super Admin |
| GET / POST / DELETE | `/settings/quotations/signature`, `/settings/quotations/stamp` | signature and stamp images (upload/delete: Super Admin) |

## System update (Super Admin)

| Method | Path | Notes |
|---|---|---|
| GET | `/api/system/status` | `version` (`commit`, `built_at`, `message` from `backend/VERSION.json`, written by the build; `development` locally), `pending` migration files, `ignored` copies, `applied` count, `php` |
| POST | `/api/system/migrate` | Runs the pending migrations (same as `php database/migrate.php`). Returns `applied`, `log`, `pending`. On failure: 500 with `errors.log` |

## Service status (all signed-in users)

| Method | Path | Notes |
|---|---|---|
| GET | `/api/service-status` | Open enquiries by stage. Returns `stages` (`key`, `label`, `status`, `count`, `late`), `rows` (enquiry, customer, engineer, `stage_since`, `days`, `stage`; oldest first), `late_days` (3) and `scope` (`all` for managers, `mine` for engineers: assigned to them or with a task for them; engineers do not get the two approval stages). `stage_since` is the last history entry that moved the enquiry into its current status, or when it was logged. |

## Schedule calendar (Admin/Manager/Super Admin)
| Method | Path | Notes |
|--------|------|-------|
| GET | `/schedule` | `from`, `to` (YYYY-MM-DD, at most 62 days), `types` (visit,followup,task). Returns `{ from, to, events: [{ type, id, date, time, title, sub, state (planned/scheduled/done/overdue), link }] }`. Done visits are on the date they were done |

## Annual service contracts (Admin/Manager/Super Admin)
| Method | Path | Notes |
|--------|------|-------|
| GET | `/contracts` | `state` (Current, Upcoming, Active, Expiring, Expired, Renewed, Cancelled), `search`, `customer_id`, `generator_id`, `page`. Returns `{ data, total, counts }` |
| GET | `/contracts/visits` | `days` (default 30): overdue and upcoming visits, for the dashboard |
| GET | `/contracts/{id}` | contract with its generator (`generator_id`, `generator_name`, `site_name` …), `visits` (with `job_cards`), `billings`, `has_document` |
| POST | `/contracts` | `customer_id`*, `start_date`*, `end_date` (default one year), `interval_months`* (1–12), `lead_days` (default 7), `contract_value`*, `currency`, `vat_mode` (Excluded/Included), `billing_cycle` (Yearly/Half-yearly/Quarterly/Monthly), `default_employee_id`, `title`, `notes`, `generator_id`* (one generator per contract; 422 if it already has a contract overlapping the period) |
| PUT | `/contracts/{id}` | same body; re-plans visits without job cards and instalments not invoiced |
| POST | `/contracts/{id}/renew` | same body; new contract with the same number and the new year (`NEK/AMC/001/2028`); the old one becomes Renewed. Its visits follow the old contract's last service (done date, or planned date while open; never before the new start date) and are re-planned when that service is done, as long as the renewal has no job cards yet |
| POST | `/contracts/{id}/cancel` | `reason`; planned visits are skipped |
| DELETE | `/contracts/{id}` | Super Admin only |
| GET / POST / DELETE | `/contracts/{id}/document` | signed contract (multipart `file`: PDF/JPG/PNG/WebP, max 10 MB; GET accepts `?token=`) |
| POST | `/contract-visits/{id}/create-jobs` | create the Maintenance enquiry and the Service job card for the contract's generator now |
| POST | `/contract-visits/{id}/status` | `status` Done (`done_date`) / Skipped (`notes` required) / Planned (undo) |
| PUT | `/contract-billings/{id}` | `status` Due/Invoiced/Paid, `invoice_ref`, `invoiced_at`, `paid_at` |

The reminder engine (`cron/process_reminders.php`, `POST /notifications/process`) creates the job cards `lead_days` before each planned visit and sends the "Contract service overdue", "Invoice due" and "Contract ending" (30 days before) notifications once each. A visit becomes Done when all its job cards are approved (or with *Mark done*); the later Planned visits then move to `done_date` + n × interval. The number of visits is kept; `after_end` = 1 marks a visit that now falls after the contract end date.

## E-mailing documents
| Method | Path | Notes |
|--------|------|-------|
| GET | `/documents/email-info` | `doc_type` (quotation / job_card / delivery_note), `doc_id`. Returns `enabled`, `from`, suggested `to`, `subject`, `message`, `file_name`, `my_email` and `history` (last 20 sends) |
| POST | `/documents/email` | multipart: `doc_type`, `doc_id`, `to` and `cc` (comma separated, max 10 in total), `copy_me` (1/0), `subject`, `message`, `pdf` (the PDF file, max 12 MB). Quotations: managers only, and not Draft or Superseded (409). Job cards / delivery notes: managers or the assigned employee. Mail server errors return 502 with a readable `message`; every attempt is logged |

## Delivery notes
| Method | Path | Notes |
|--------|------|-------|
| GET | `/delivery-notes` | `status` (Draft/Delivered), `search`, `enquiry_id`, `employee_id`, `customer_id`, `from`, `to`, `page`. Employees see their own. Returns `{ data, total, counts }` |
| GET | `/delivery-notes/enquiry-options` | `search`; enquiries a note can be created for (employees: only theirs) |
| GET | `/delivery-notes/{id}` | full note with `items[]`, `has_stamp`, and `suggestions[]` (the generator's filters with `quantity` and equivalents in `remarks`) |
| POST | `/delivery-notes` | `{ enquiry_id*, job_card_id, generator_id, dn_date, delivered_by (managers), vehicle_no }` → `DN-YYYY-#####` (Draft) |
| PUT | `/delivery-notes/{id}` | Draft only, delivering employee/creator/Super Admin: header fields, `items[]` (replaces all lines; blank lines ignored), `received_by_name`, `received_by_phone`, `notes`, `customer_signature`, `employee_signature` |
| POST | `/delivery-notes/{id}/deliver` | needs ≥1 part, receiver name, both signatures → Delivered (locked); notifies managers |
| POST | `/delivery-notes/{id}/reopen` | **Super Admin**: back to Draft, signatures cleared |
| GET / POST / DELETE | `/delivery-notes/{id}/stamp` | optional customer stamp photo (multipart `photo`) |
| DELETE | `/delivery-notes/{id}` | **Super Admin** |

## Daily updates
| Method | Path | Notes |
|--------|------|-------|
| GET | `/daily-updates` | `employee_id`, `from`, `to`, `search`, `page`. Staff see their own. Each item has `replies[]`, `can_edit`, `can_reply` |
| POST | `/daily-updates` | JSON or multipart: `work_date` (today or up to 7 days back), `sites_visited`, `work_done*`, `issues`, `plan_tomorrow`, `photo` |
| PUT | `/daily-updates/{id}` | author only, same day only |
| POST | `/daily-updates/{id}/replies` | `{ comment* }`: managers or the author; notifies the thread |
| GET | `/daily-updates/{id}/photo` | image |
| GET | `/daily-updates/export` | same filters → `.xlsx` |
| GET | `/employees/{id}/profile` | the employee + work stats (self or Admin/Manager) |

## Enquiries
| Method | Path | Notes |
|--------|------|-------|
| GET | `/enquiries` | filters: `search, category, status, priority, employee_id, customer_id, from, to, open=1, page, page_size`. Managers also get `awaiting_approval` and `declined` counts |
| POST | `/enquiries/{id}/approve` | managers; JSON or multipart: `approved_by_name`*, `approval_method`* (Phone call/Email/WhatsApp/LPO/In person/Other), `approved_on`* (not future), `lpo_number` (required for LPO unless a file is sent), `approval_note`, `assigned_employee_id`, `file` (PDF/JPG/PNG/WebP ≤10 MB). From Awaiting Approval or Declined → New / Assigned |
| POST | `/enquiries/{id}/decline` | managers; `reason`*, `follow_up_date`* (from now on) → Declined, follow-up reminder scheduled |
| GET | `/enquiries/{id}/approval-file` | managers; `?token=` allowed |

New enquiries (POST `/enquiries`) start **Awaiting Approval**; send `approved_on_call: true` (+ optional `approved_by_name`) to record the approval at once, which is also required to send `assigned_employee_id` or `create_task`. While Awaiting Approval or Declined: assigning (PUT) and status changes are refused (422), and POST `/tasks`, `/job-cards` and `/delivery-notes` for the enquiry return 409. Quotations are allowed.
| GET | `/enquiries/export` | same filters → `.xlsx` |
| GET | `/enquiries/{id}` | enquiry + `tasks[]`, `reminders[]`, `history[]` |
| GET | `/enquiries/{id}/history` | audit trail |
| POST | `/enquiries` | see example below |
| PUT | `/enquiries/{id}` | partial update; `status` limited to New/Assigned/In Progress/Waiting for Customer/Pending |
| POST | `/enquiries/{id}/complete` | `{ work_performed*, completion_notes, actual_completion_date }`. **409** if tasks are still open |
| POST | `/enquiries/{id}/close` | `{ confirm: true, notes, customer_rating (1-5, optional), customer_feedback }`. Only from *Completed* |
| POST | `/enquiries/{id}/reopen` | **Admin/Manager**. `{ reason* }` |
| DELETE | `/enquiries/{id}` | **Admin/Manager**. `{ confirm_code* }` must equal the enquiry ID (e.g. `ENQ-2026-00007`). Permanently deletes the enquiry with its tasks, reminders, notifications and history. The customer is kept; the assignee and managers are notified |

Create example (new customer + first task):
```json
POST /api/enquiries
{
  "customer": { "customer_name": "Tom Baraka", "phone_number": "0722 111 222", "location": "Thika" },
  "category": "Repair",
  "reason_for_call": "Generator overheating",
  "priority": "High",
  "assigned_employee_id": 3,
  "expected_completion_date": "2026-12-05",
  "follow_up_date": "2026-12-03 10:00",
  "create_task": { "title": "Inspect radiator", "deadline": "2026-12-04 12:00" }
}
```
Use `"customer_id": 5` instead of `customer` for an existing customer. If the new customer's phone already exists, the existing record is reused.

## Tasks
| Method | Path | Notes |
|--------|------|-------|
| GET | `/tasks` | `status, employee_id, enquiry_id, mine=1, search, due=open|today|week|overdue` |
| POST | `/tasks` | `{ enquiry_id*, title*, deadline*, description, assigned_employee_id, priority, follow_up_at, notes }` |
| PUT | `/tasks/{id}` | edit details; moving an overdue task's deadline into the future resets it to *Pending* |
| PATCH | `/tasks/{id}/progress` | `{ progress, status, notes, work_performed }`. Completing requires `work_performed` |
| DELETE | `/tasks/{id}` | **Admin/Manager** |

## Reminders
| Method | Path | Notes |
|--------|------|-------|
| GET | `/reminders?scope=upcoming|today|history&mine=1` | |
| POST | `/reminders` | `{ remind_at*, message*, enquiry_id, task_id, employee_id, reminder_type }` |
| PATCH | `/reminders/{id}/dismiss` | |

## Notifications
| Method | Path | Notes |
|--------|------|-------|
| GET | `/notifications?unread=1&limit=50` | `{ unread_count, data[] }` for the current user |
| PATCH | `/notifications/{id}/read` | |
| PATCH | `/notifications/read-all` | |
| POST | `/notifications/process` | **Admin/Manager**. Runs the reminder engine now |

## Reports
| Method | Path | Notes |
|--------|------|-------|
| GET | `/reports?period=daily|weekly|monthly&date=YYYY-MM-DD` | plus any enquiry filter. Returns summary, by_category/status/priority/employee, enquiries |
| GET | `/reports/export?...` | same → `.xlsx` (enquiry rows + summary + employee table) |

## Quick test with curl
```bash
TOKEN=$(curl -s -X POST localhost:8000/api/auth/login -H 'Content-Type: application/json' \
  -d '{"email":"admin@neutrongen.com","password":"Password@123"}' | php -r 'echo json_decode(stream_get_contents(STDIN))->token;')
curl -s localhost:8000/api/dashboard -H "Authorization: Bearer $TOKEN"
```
