# Database design

Schema file: `backend/database/schema.sql` (MySQL 8 / MariaDB, InnoDB, utf8mb4).

```
employees 1───* enquiries (assigned_employee_id, created_by, closed_by)
employees 1───* tasks (assigned_employee_id)
employees 1───* reminders, notifications, enquiry_history (changed_by), auth_tokens
customers 1───* enquiries
enquiries 1───* tasks, reminders, notifications, enquiry_history
tasks     1───* reminders, notifications
```

| Table | Purpose | Key columns |
|-------|---------|-------------|
| `employees` | Staff & app users | `employee_id` PK, `email` UNIQUE, `role` (Admin/Manager/Staff), `password_hash`, `is_active` |
| `auth_tokens` | Login sessions | `token_hash` UNIQUE, `expires_at`, FK → employees (cascade) |
| `customers` | Customer register | `customer_id` PK, `phone_number` UNIQUE (stops duplicates), name/company/email/location/address, `created_at` |
| `enquiries` | One row per call | `enquiry_code` UNIQUE (ENQ-YYYY-00001), FK customer (restrict), `category`, `reason_for_call`, `priority`, `status`, `assigned_employee_id`, `expected_completion_date`, `follow_up_date`, `work_performed`, `completion_notes`, `actual_completion_date`, `completion_confirmed`, `closed_at/closed_by`, `customer_rating` (1-5, CHECK), `customer_feedback` |
| `tasks` | Work items for an enquiry | FK enquiry (cascade), `assigned_employee_id`, `deadline`, `follow_up_at`, `status` (Pending/In Progress/Completed/Overdue/Cancelled), `progress` 0-100 (CHECK), `work_performed`, `completed_at`, `overdue_notified_at` |
| `reminders` | Scheduled follow-ups / due reminders | `reminder_type`, `remind_at`, `status` (Scheduled/Sent/Dismissed), `sent_at` |
| `notifications` | In-app (+email) alerts | `type`, `title`, `message`, `is_read`, `read_at`, `email_sent` |
| `enquiry_history` | Audit trail | `action`, `old_status`, `new_status`, `details`, `changed_by`, `changed_at` |

### Indexes
- Enquiries: `status`, `category`, `priority`, `call_datetime`, `follow_up_date`, `assigned_employee_id` (all used by filters and reports).
- Tasks: `status`, `deadline`, `assigned_employee_id` (overdue scan, task lists).
- Reminders: `(status, remind_at)` (reminder engine).
- Notifications: `(employee_id, is_read)` (unread count), `created_at`.
- History: `(enquiry_id, changed_at)`.
- Customers: `customer_name`, `email`, plus UNIQUE `phone_number`.

Phone numbers are normalised before saving (digits plus an optional leading `+`). Duplicate detection also compares the last 9 digits, so local and international formats of the same number match.
