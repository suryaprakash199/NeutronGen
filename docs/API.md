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
| GET | `/generators` | `search` (name, customer, serial or any filter P/N), `customer_id`, `status`, `brand`, `service=overdue|due30`, `page`, `page_size`. Returns `{ data, total, stats, brands }` |
| GET | `/generators/export` | same filters → `.xlsx` |
| GET | `/generators/{id}` | one generator with customer details |
| POST | `/generators` | `{ customer_id*, generator_name*, brand, model, kva_rating, serial_number, engine_model, air_filter_part_no, oil_filter_part_no, fuel_filter_part_no, fuel_water_separator_part_no, oil_capacity_litres, coolant_capacity_litres, fuel_tank_capacity_litres, battery_spec, site_location, installation_date, running_hours, last_service_date, next_service_date, warranty_expiry, status (Active/Standby/Under Repair/Decommissioned), notes }`. **409** if the serial number already exists. Part numbers and serials are saved in capitals |
| PUT | `/generators/{id}` | same fields |
| DELETE | `/generators/{id}` | **Admin/Manager** |

`GET /customers/{id}` also returns `generators[]`.

## Enquiries
| Method | Path | Notes |
|--------|------|-------|
| GET | `/enquiries` | filters: `search, category, status, priority, employee_id, customer_id, from, to, open=1, page, page_size` |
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
