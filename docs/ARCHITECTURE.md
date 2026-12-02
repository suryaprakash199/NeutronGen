# Architecture

```
┌──────────────────────────┐   HTTPS / JSON    ┌───────────────────────────────┐   PDO    ┌──────────────┐
│ Angular SPA (frontend/)  │ ───────────────▶ │ PHP REST API (backend/public) │ ───────▶ │ MySQL        │
│ core · shared · features │  Bearer token     │ Router → Controller → Service │          │ neutrongen   │
└──────────────────────────┘ ◀─────────────── └───────────────────────────────┘ ◀─────── └──────────────┘
                                                        ▲
                               cron every 5 min ────────┘  cron/process_reminders.php
```

## Backend layers
| Layer | Folder | Responsibility |
|-------|--------|----------------|
| Front controller | `public/index.php` | CORS, global error handling, JSON errors |
| Routing | `routes.php`, `Core/Router.php` | URL → controller, auth + role checks |
| Controllers | `src/Controllers` | Validate input, run queries, return JSON |
| Services | `src/Services` | Cross-cutting rules: history log, notifications, reminder engine, mail, Excel |
| Core | `src/Core` | DB access, request/response, token auth, validation |

**Authentication:** `POST /api/auth/login` returns a random 64-char token. Only its SHA-256 hash is stored (`auth_tokens`), and it expires after `TOKEN_TTL_HOURS`. The Angular interceptor sends `Authorization: Bearer <token>`. File downloads also accept `?token=`.

**Validation:** every write goes through `Validator::validate()`. Failures return `422 {message, errors:{field: text}}`, which the UI shows under each field.

## Frontend structure
- `core/`: typed models, `ApiService` (one method per endpoint), `AuthService` (signals), HTTP interceptor, route guards, `ToastService`, and `NotificationCenter` (polls every 60 s and raises toasts for new alerts).
- `shared/`: icon set, status/priority badge, dependency-free SVG charts, date pipes.
- `layout/shell`: left sidebar, top bar with global search, notification dropdown and user menu.
- `features/*`: lazy-loaded pages.

## Business workflow
```
Incoming call
  → find customer (name/phone) ── not found → register (phone duplicate check)
  → record reason + category + priority
  → assign employee  (status New → Assigned, employee notified)
  → expected completion + follow-up date (follow-up reminder scheduled)
  → create task(s)   (status → In Progress, due-date reminder 2 h before deadline)
  → employees update progress / work performed
  → all tasks Completed/Cancelled
  → Mark Completed (work performed, actual completion date; managers notified)
  → Confirm & Close (checkbox confirmation required)
  → (Manager/Admin) Reopen with reason if needed
```

### Status rules
| Rule | Where enforced |
|------|----------------|
| `Completed` / `Closed` can't be set through a normal edit | `EnquiryController::RULES` (EDITABLE_STATUSES) |
| Enquiry can't be completed while tasks are Pending / In Progress / Overdue | `EnquiryController::complete` |
| Enquiry can only be closed from `Completed`, with `confirm: true` | `EnquiryController::close` |
| Closed enquiries can't be edited, only reopened by Admin/Manager | `EnquiryController::update`, `routes.php` |
| A task needs "work performed" before it can be completed | `TaskController::progress` |
| A task past its deadline becomes `Overdue`; it is never auto-closed | `ReminderService::flagOverdueTasks` |
| An overdue task stays `Overdue` until completed, cancelled, or its deadline is moved | `TaskController::progress/update` |

### Reminder engine (`ReminderService::process`)
1. `reminders` with status *Scheduled* and `remind_at <= now` → notification, then marked *Sent* (history kept).
2. Open tasks due in the next 24 h → one "Task due soon" notification per task.
3. Open tasks past their deadline → status *Overdue*, notify assignee + all managers, write history.

It runs from cron, and from dashboard/notification requests (throttled to once per minute).
