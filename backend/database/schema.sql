-- =====================================================================
--  NeutronGen - Generator Customer Enquiry & Follow-up Management
--  Database schema (MySQL 8+ / MariaDB 10.6+)
--
--  Works on any server, including shared hosting (cPanel): it does not create
--  or choose a database, it builds the tables in the database you select.
--    phpMyAdmin: click your database on the left -> Import -> this file
--    Command line:
--      mysql -u root -p -e "CREATE DATABASE IF NOT EXISTS neutrongen CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
--      mysql -u root -p neutrongen < backend/database/schema.sql
--  WARNING: it DROPS and recreates every GenTrack table. Fresh installs only.
-- =====================================================================

SET NAMES utf8mb4;

SET FOREIGN_KEY_CHECKS = 0;
DROP TABLE IF EXISTS generator_filters;
DROP TABLE IF EXISTS contract_billings;
DROP TABLE IF EXISTS contract_visits;
DROP TABLE IF EXISTS contracts;
DROP TABLE IF EXISTS document_emails;
DROP TABLE IF EXISTS quotation_items;
DROP TABLE IF EXISTS quotations;
DROP TABLE IF EXISTS app_settings;
DROP TABLE IF EXISTS delivery_note_items;
DROP TABLE IF EXISTS delivery_notes;
DROP TABLE IF EXISTS schema_migrations;
DROP TABLE IF EXISTS daily_update_replies;
DROP TABLE IF EXISTS daily_updates;
DROP TABLE IF EXISTS job_card_photos;
DROP TABLE IF EXISTS job_cards;
DROP TABLE IF EXISTS customer_sites;
DROP TABLE IF EXISTS customer_generators;
DROP TABLE IF EXISTS notifications;
DROP TABLE IF EXISTS reminders;
DROP TABLE IF EXISTS enquiry_history;
DROP TABLE IF EXISTS tasks;
DROP TABLE IF EXISTS enquiries;
DROP TABLE IF EXISTS customers;
DROP TABLE IF EXISTS auth_tokens;
DROP TABLE IF EXISTS employees;
SET FOREIGN_KEY_CHECKS = 1;

-- ---------------------------------------------------------------------
-- Employees (also the application users)
-- ---------------------------------------------------------------------
CREATE TABLE employees (
  employee_id     INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  full_name       VARCHAR(120)  NOT NULL,
  email           VARCHAR(150)  NOT NULL,
  phone           VARCHAR(30)   NULL,
  department      VARCHAR(80)   NULL,
  role            ENUM('Admin','Manager','Staff') NOT NULL DEFAULT 'Staff',
  password_hash   VARCHAR(255)  NOT NULL,
  is_active       TINYINT(1)    NOT NULL DEFAULT 1,
  created_at      DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT uq_employees_email UNIQUE (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE auth_tokens (
  token_id        INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  employee_id     INT UNSIGNED  NOT NULL,
  token_hash      CHAR(64)      NOT NULL,
  expires_at      DATETIME      NOT NULL,
  created_at      DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_auth_token UNIQUE (token_hash),
  CONSTRAINT fk_tokens_employee FOREIGN KEY (employee_id)
    REFERENCES employees(employee_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Customers  (phone is unique -> prevents duplicate customer records)
-- ---------------------------------------------------------------------
CREATE TABLE customers (
  customer_id     INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  customer_name   VARCHAR(120)  NOT NULL,
  company_name    VARCHAR(150)  NULL,
  phone_number    VARCHAR(30)   NOT NULL,
  email           VARCHAR(150)  NULL,
  location        VARCHAR(120)  NULL,
  address         VARCHAR(255)  NULL,
  created_at      DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT uq_customers_phone UNIQUE (phone_number),
  INDEX ix_customers_name (customer_name),
  INDEX ix_customers_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Customer generators (equipment register: filters, capacities, service)
-- ---------------------------------------------------------------------
CREATE TABLE customer_generators (
  generator_id                 INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  customer_id                  INT UNSIGNED  NOT NULL,
  generator_name               VARCHAR(120)  NOT NULL,
  brand                        VARCHAR(80)   NULL,
  model                        VARCHAR(80)   NULL,
  kva_rating                   DECIMAL(8,2)  NULL,
  serial_number                VARCHAR(80)   NULL,
  engine_model                 VARCHAR(80)   NULL,
  oil_capacity_litres          DECIMAL(6,2)  NULL,
  coolant_capacity_litres      DECIMAL(6,2)  NULL,
  fuel_tank_capacity_litres    DECIMAL(8,2)  NULL,
  battery_spec                 VARCHAR(60)   NULL,
  site_location                VARCHAR(150)  NULL,
  installation_date            DATE          NULL,
  running_hours                INT UNSIGNED  NULL,
  last_service_date            DATE          NULL,
  next_service_date            DATE          NULL,
  warranty_expiry              DATE          NULL,
  status                       ENUM('Active','Standby','Under Repair','Decommissioned') NOT NULL DEFAULT 'Active',
  notes                        TEXT          NULL,
  created_by                   INT UNSIGNED  NULL,
  created_at                   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at                   DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT uq_gen_serial UNIQUE (serial_number),
  CONSTRAINT fk_gen_customer FOREIGN KEY (customer_id)
    REFERENCES customers(customer_id) ON DELETE RESTRICT,
  CONSTRAINT fk_gen_created_by FOREIGN KEY (created_by)
    REFERENCES employees(employee_id) ON DELETE SET NULL,
  INDEX ix_gen_customer (customer_id),
  INDEX ix_gen_status (status),
  INDEX ix_gen_next_service (next_service_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- ---------------------------------------------------------------------
-- Enquiries
-- ---------------------------------------------------------------------
CREATE TABLE enquiries (
  enquiry_id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  enquiry_code            VARCHAR(20)   NOT NULL,
  customer_id             INT UNSIGNED  NOT NULL,
  call_datetime           DATETIME      NOT NULL,
  category                ENUM('Generator Sales','Maintenance','Repair','Spare Parts',
                               'Installation','Technical Support','Other') NOT NULL,
  reason_for_call         VARCHAR(255)  NOT NULL,
  description             TEXT          NULL,
  priority                ENUM('Low','Medium','High','Urgent') NOT NULL DEFAULT 'Medium',
  assigned_employee_id    INT UNSIGNED  NULL,
  status                  ENUM('New','Assigned','In Progress','Waiting for Customer',
                               'Pending','Completed','Closed') NOT NULL DEFAULT 'New',
  expected_completion_date DATE         NULL,
  follow_up_date          DATETIME      NULL,
  notes                   TEXT          NULL,
  work_performed          TEXT          NULL,
  completion_notes        TEXT          NULL,
  actual_completion_date  DATETIME      NULL,
  completion_confirmed    TINYINT(1)    NOT NULL DEFAULT 0,
  customer_rating         TINYINT UNSIGNED NULL,
  customer_feedback       VARCHAR(500)  NULL,
  closed_at               DATETIME      NULL,
  closed_by               INT UNSIGNED  NULL,
  created_by              INT UNSIGNED  NULL,
  created_at              DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at              DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT uq_enquiries_code UNIQUE (enquiry_code),
  CONSTRAINT fk_enq_customer FOREIGN KEY (customer_id)
    REFERENCES customers(customer_id) ON DELETE RESTRICT,
  CONSTRAINT fk_enq_employee FOREIGN KEY (assigned_employee_id)
    REFERENCES employees(employee_id) ON DELETE SET NULL,
  CONSTRAINT fk_enq_closed_by FOREIGN KEY (closed_by)
    REFERENCES employees(employee_id) ON DELETE SET NULL,
  CONSTRAINT fk_enq_created_by FOREIGN KEY (created_by)
    REFERENCES employees(employee_id) ON DELETE SET NULL,
  INDEX ix_enq_status (status),
  INDEX ix_enq_category (category),
  INDEX ix_enq_priority (priority),
  INDEX ix_enq_call_dt (call_datetime),
  INDEX ix_enq_follow_up (follow_up_date),
  INDEX ix_enq_assigned (assigned_employee_id),
  INDEX ix_enq_closed (closed_at),
  CONSTRAINT ck_enq_rating CHECK (customer_rating IS NULL OR customer_rating BETWEEN 1 AND 5)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Tasks (actions required for an enquiry)
-- ---------------------------------------------------------------------
CREATE TABLE tasks (
  task_id               INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  enquiry_id            INT UNSIGNED  NOT NULL,
  title                 VARCHAR(150)  NOT NULL,
  description           TEXT          NULL,
  assigned_employee_id  INT UNSIGNED  NULL,
  priority              ENUM('Low','Medium','High','Urgent') NOT NULL DEFAULT 'Medium',
  status                ENUM('Pending','In Progress','Completed','Overdue','Cancelled') NOT NULL DEFAULT 'Pending',
  progress              TINYINT UNSIGNED NOT NULL DEFAULT 0,
  deadline              DATETIME      NOT NULL,
  follow_up_at          DATETIME      NULL,
  notes                 TEXT          NULL,
  work_performed        TEXT          NULL,
  completed_at          DATETIME      NULL,
  overdue_notified_at   DATETIME      NULL,
  created_by            INT UNSIGNED  NULL,
  created_at            DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at            DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_task_enquiry FOREIGN KEY (enquiry_id)
    REFERENCES enquiries(enquiry_id) ON DELETE CASCADE,
  CONSTRAINT fk_task_employee FOREIGN KEY (assigned_employee_id)
    REFERENCES employees(employee_id) ON DELETE SET NULL,
  CONSTRAINT fk_task_created_by FOREIGN KEY (created_by)
    REFERENCES employees(employee_id) ON DELETE SET NULL,
  CONSTRAINT ck_task_progress CHECK (progress BETWEEN 0 AND 100),
  INDEX ix_task_status (status),
  INDEX ix_task_deadline (deadline),
  INDEX ix_task_assigned (assigned_employee_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Reminders (follow-up / due-date reminders)
-- ---------------------------------------------------------------------
CREATE TABLE reminders (
  reminder_id     INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  enquiry_id      INT UNSIGNED  NULL,
  task_id         INT UNSIGNED  NULL,
  employee_id     INT UNSIGNED  NOT NULL,
  reminder_type   ENUM('Follow-up','Due Date','Overdue','Custom') NOT NULL DEFAULT 'Follow-up',
  remind_at       DATETIME      NOT NULL,
  message         VARCHAR(255)  NOT NULL,
  status          ENUM('Scheduled','Sent','Dismissed') NOT NULL DEFAULT 'Scheduled',
  sent_at         DATETIME      NULL,
  created_at      DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_rem_enquiry FOREIGN KEY (enquiry_id)
    REFERENCES enquiries(enquiry_id) ON DELETE CASCADE,
  CONSTRAINT fk_rem_task FOREIGN KEY (task_id)
    REFERENCES tasks(task_id) ON DELETE CASCADE,
  CONSTRAINT fk_rem_employee FOREIGN KEY (employee_id)
    REFERENCES employees(employee_id) ON DELETE CASCADE,
  INDEX ix_rem_due (status, remind_at),
  INDEX ix_rem_employee (employee_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Notifications (in-app + optional email; history kept)
-- ---------------------------------------------------------------------
CREATE TABLE notifications (
  notification_id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  employee_id     INT UNSIGNED  NOT NULL,
  enquiry_id      INT UNSIGNED  NULL,
  task_id         INT UNSIGNED  NULL,
  reminder_id     INT UNSIGNED  NULL,
  type            ENUM('Assignment','Reminder','Due','Overdue','Follow-up','Status','System') NOT NULL,
  title           VARCHAR(150)  NOT NULL,
  message         VARCHAR(500)  NOT NULL,
  is_read         TINYINT(1)    NOT NULL DEFAULT 0,
  read_at         DATETIME      NULL,
  email_sent      TINYINT(1)    NOT NULL DEFAULT 0,
  created_at      DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_not_employee FOREIGN KEY (employee_id)
    REFERENCES employees(employee_id) ON DELETE CASCADE,
  CONSTRAINT fk_not_enquiry FOREIGN KEY (enquiry_id)
    REFERENCES enquiries(enquiry_id) ON DELETE CASCADE,
  CONSTRAINT fk_not_task FOREIGN KEY (task_id)
    REFERENCES tasks(task_id) ON DELETE CASCADE,
  CONSTRAINT fk_not_reminder FOREIGN KEY (reminder_id)
    REFERENCES reminders(reminder_id) ON DELETE SET NULL,
  INDEX ix_not_emp_read (employee_id, is_read),
  INDEX ix_not_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Enquiry history (full audit trail)
-- ---------------------------------------------------------------------
CREATE TABLE enquiry_history (
  history_id      INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  enquiry_id      INT UNSIGNED  NOT NULL,
  action          VARCHAR(60)   NOT NULL,
  old_status      VARCHAR(40)   NULL,
  new_status      VARCHAR(40)   NULL,
  details         TEXT          NULL,
  changed_by      INT UNSIGNED  NULL,
  changed_at      DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_hist_enquiry FOREIGN KEY (enquiry_id)
    REFERENCES enquiries(enquiry_id) ON DELETE CASCADE,
  CONSTRAINT fk_hist_employee FOREIGN KEY (changed_by)
    REFERENCES employees(employee_id) ON DELETE SET NULL,
  INDEX ix_hist_enquiry (enquiry_id, changed_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =====================================================================
-- Included from migrations/004_sites_jobcards_daily.sql
-- =====================================================================

-- ---------------------------------------------------------------------
-- Customer sites: a customer has many sites, a site has many generators
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS customer_sites (
  site_id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  customer_id     INT UNSIGNED  NOT NULL,
  site_name       VARCHAR(150)  NOT NULL,
  address         VARCHAR(255)  NULL,
  town            VARCHAR(100)  NULL,
  maps_url        VARCHAR(500)  NULL,
  contact_person  VARCHAR(120)  NULL,
  contact_phone   VARCHAR(30)   NULL,
  notes           TEXT          NULL,
  created_at      DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT uq_site_name UNIQUE (customer_id, site_name),
  CONSTRAINT fk_site_customer FOREIGN KEY (customer_id)
    REFERENCES customers(customer_id) ON DELETE RESTRICT,
  INDEX ix_site_customer (customer_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE customer_generators
  ADD COLUMN site_id INT UNSIGNED NULL AFTER customer_id,
  ADD COLUMN year_of_manufacture SMALLINT UNSIGNED NULL AFTER engine_model,
  ADD CONSTRAINT fk_gen_site FOREIGN KEY (site_id) REFERENCES customer_sites(site_id) ON DELETE RESTRICT,
  ADD INDEX ix_gen_site (site_id);

-- Move existing generators into sites, using their old "site / location" text
INSERT IGNORE INTO customer_sites (customer_id, site_name)
  SELECT DISTINCT customer_id, COALESCE(NULLIF(TRIM(site_location), ''), 'Main Site')
    FROM customer_generators;

UPDATE customer_generators g
  JOIN customer_sites s
    ON s.customer_id = g.customer_id
   AND s.site_name = COALESCE(NULLIF(TRIM(g.site_location), ''), 'Main Site')
   SET g.site_id = s.site_id
 WHERE g.site_id IS NULL;

-- Enquiries can point at a site and a generator
ALTER TABLE enquiries
  ADD COLUMN site_id INT UNSIGNED NULL AFTER customer_id,
  ADD COLUMN generator_id INT UNSIGNED NULL AFTER site_id,
  ADD CONSTRAINT fk_enq_site FOREIGN KEY (site_id) REFERENCES customer_sites(site_id) ON DELETE SET NULL,
  ADD CONSTRAINT fk_enq_generator FOREIGN KEY (generator_id) REFERENCES customer_generators(generator_id) ON DELETE SET NULL;

-- ---------------------------------------------------------------------
-- Job cards (Field Service Report + Technical Service Checklist)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS job_cards (
  job_card_id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  job_no                 VARCHAR(20)   NOT NULL,
  generator_id           INT UNSIGNED  NOT NULL,
  site_id                INT UNSIGNED  NULL,
  customer_id            INT UNSIGNED  NOT NULL,
  enquiry_id             INT UNSIGNED  NULL,
  task_id                INT UNSIGNED  NULL,
  visit_type             ENUM('Service','Maintenance','Call-out','Repair','Installation','Inspection','Other') NOT NULL DEFAULT 'Service',
  status                 ENUM('Open','In Progress','Completed','Approved') NOT NULL DEFAULT 'Open',
  assigned_employee_id   INT UNSIGNED  NULL,
  job_date               DATE          NOT NULL,
  customer_complaint     TEXT          NULL,
  readings               LONGTEXT      NULL,
  checklist              LONGTEXT      NULL,
  hours_run              INT UNSIGNED  NULL,
  next_service_hours     INT UNSIGNED  NULL,
  next_service_date      DATE          NULL,
  work_done              TEXT          NULL,
  technical_comments     TEXT          NULL,
  customer_comments      TEXT          NULL,
  customer_contact_name  VARCHAR(120)  NULL,
  customer_contact_phone VARCHAR(30)   NULL,
  customer_signature     MEDIUMTEXT    NULL,
  engineer_signature     MEDIUMTEXT    NULL,
  completed_at           DATETIME      NULL,
  approved_at            DATETIME      NULL,
  approved_by            INT UNSIGNED  NULL,
  review_notes           VARCHAR(500)  NULL,
  created_by             INT UNSIGNED  NULL,
  created_at             DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at             DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT uq_job_no UNIQUE (job_no),
  CONSTRAINT fk_jc_generator FOREIGN KEY (generator_id) REFERENCES customer_generators(generator_id) ON DELETE RESTRICT,
  CONSTRAINT fk_jc_site      FOREIGN KEY (site_id)      REFERENCES customer_sites(site_id) ON DELETE SET NULL,
  CONSTRAINT fk_jc_customer  FOREIGN KEY (customer_id)  REFERENCES customers(customer_id) ON DELETE RESTRICT,
  CONSTRAINT fk_jc_enquiry   FOREIGN KEY (enquiry_id)   REFERENCES enquiries(enquiry_id) ON DELETE SET NULL,
  CONSTRAINT fk_jc_task      FOREIGN KEY (task_id)      REFERENCES tasks(task_id) ON DELETE SET NULL,
  CONSTRAINT fk_jc_assigned  FOREIGN KEY (assigned_employee_id) REFERENCES employees(employee_id) ON DELETE SET NULL,
  CONSTRAINT fk_jc_approved  FOREIGN KEY (approved_by)  REFERENCES employees(employee_id) ON DELETE SET NULL,
  CONSTRAINT fk_jc_created   FOREIGN KEY (created_by)   REFERENCES employees(employee_id) ON DELETE SET NULL,
  INDEX ix_jc_status (status),
  INDEX ix_jc_date (job_date),
  INDEX ix_jc_assigned (assigned_employee_id),
  INDEX ix_jc_generator (generator_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS job_card_photos (
  photo_id        INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  job_card_id     INT UNSIGNED  NOT NULL,
  kind            ENUM('Work','Stamp') NOT NULL DEFAULT 'Work',
  file_path       VARCHAR(255)  NOT NULL,
  mime            VARCHAR(40)   NOT NULL,
  size_bytes      INT UNSIGNED  NOT NULL,
  width           SMALLINT UNSIGNED NULL,
  height          SMALLINT UNSIGNED NULL,
  caption         VARCHAR(150)  NULL,
  uploaded_by     INT UNSIGNED  NULL,
  created_at      DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_jcp_card FOREIGN KEY (job_card_id) REFERENCES job_cards(job_card_id) ON DELETE CASCADE,
  CONSTRAINT fk_jcp_user FOREIGN KEY (uploaded_by) REFERENCES employees(employee_id) ON DELETE SET NULL,
  INDEX ix_jcp_card (job_card_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Daily work updates + manager replies
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS daily_updates (
  update_id       INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  employee_id     INT UNSIGNED  NOT NULL,
  work_date       DATE          NOT NULL,
  sites_visited   TEXT          NULL,
  work_done       TEXT          NOT NULL,
  issues          TEXT          NULL,
  plan_tomorrow   TEXT          NULL,
  photo_path      VARCHAR(255)  NULL,
  created_at      DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_du_employee FOREIGN KEY (employee_id) REFERENCES employees(employee_id) ON DELETE CASCADE,
  INDEX ix_du_emp_date (employee_id, work_date),
  INDEX ix_du_date (work_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS daily_update_replies (
  reply_id        INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  update_id       INT UNSIGNED  NOT NULL,
  employee_id     INT UNSIGNED  NOT NULL,
  comment         TEXT          NOT NULL,
  created_at      DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_dur_update FOREIGN KEY (update_id) REFERENCES daily_updates(update_id) ON DELETE CASCADE,
  CONSTRAINT fk_dur_employee FOREIGN KEY (employee_id) REFERENCES employees(employee_id) ON DELETE CASCADE,
  INDEX ix_dur_update (update_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Notifications: new types + a direct link for non-enquiry items
ALTER TABLE notifications
  MODIFY COLUMN type ENUM('Assignment','Reminder','Due','Overdue','Follow-up','Status','System','JobCard','DailyUpdate') NOT NULL;

ALTER TABLE notifications
  ADD COLUMN link VARCHAR(255) NULL AFTER reminder_id;

-- =====================================================================
-- 005: user permissions
-- =====================================================================
-- Roles: existing Admins become Super Admin, Staff becomes Employee
ALTER TABLE employees
  MODIFY COLUMN role ENUM('Super Admin','Admin','Manager','Employee','Staff') NOT NULL DEFAULT 'Employee';
-- Only the first time (no Super Admin yet): safe to run this file again
UPDATE employees SET role = 'Super Admin'
 WHERE role = 'Admin'
   AND NOT EXISTS (SELECT 1 FROM (SELECT employee_id FROM employees WHERE role = 'Super Admin') AS sa);
UPDATE employees SET role = 'Employee'    WHERE role = 'Staff';
ALTER TABLE employees
  MODIFY COLUMN role ENUM('Super Admin','Admin','Manager','Employee') NOT NULL DEFAULT 'Employee';

-- Who created each customer and site (existing rows stay NULL = Super Admin only)
ALTER TABLE customers
  ADD COLUMN created_by INT UNSIGNED NULL;
ALTER TABLE customers
  ADD CONSTRAINT fk_cust_created_by FOREIGN KEY (created_by) REFERENCES employees(employee_id) ON DELETE SET NULL;

ALTER TABLE customer_sites
  ADD COLUMN created_by INT UNSIGNED NULL;
ALTER TABLE customer_sites
  ADD CONSTRAINT fk_site_created_by FOREIGN KEY (created_by) REFERENCES employees(employee_id) ON DELETE SET NULL;

-- =====================================================================
-- 006: customer type, KRA PIN, payment details
-- =====================================================================
ALTER TABLE customers
  ADD COLUMN customer_type ENUM('Private','Company') NOT NULL DEFAULT 'Private' AFTER customer_id;
ALTER TABLE customers
  ADD COLUMN kra_pin VARCHAR(11) NULL AFTER company_name;
ALTER TABLE customers
  ADD COLUMN payment_contact_name VARCHAR(120) NULL;
ALTER TABLE customers
  ADD COLUMN payment_contact_phone VARCHAR(30) NULL;
ALTER TABLE customers
  ADD COLUMN payment_location VARCHAR(255) NULL;
ALTER TABLE customers
  ADD INDEX ix_cust_kra (kra_pin);

-- Existing customers: Company when a company name is filled in, otherwise Private
UPDATE customers SET customer_type = 'Company' WHERE company_name IS NOT NULL AND TRIM(company_name) <> '';

-- A site can have its own payment contact / collection place (empty = same as the customer)
ALTER TABLE customer_sites
  ADD COLUMN payment_contact_name VARCHAR(120) NULL;
ALTER TABLE customer_sites
  ADD COLUMN payment_contact_phone VARCHAR(30) NULL;
ALTER TABLE customer_sites
  ADD COLUMN payment_location VARCHAR(255) NULL;

-- =====================================================================
-- 007: delivery notes
-- =====================================================================
CREATE TABLE IF NOT EXISTS delivery_notes (
  dn_id               INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  dn_no               VARCHAR(20)   NOT NULL,
  enquiry_id          INT UNSIGNED  NOT NULL,
  job_card_id         INT UNSIGNED  NULL,
  customer_id         INT UNSIGNED  NOT NULL,
  site_id             INT UNSIGNED  NULL,
  generator_id        INT UNSIGNED  NULL,
  dn_date             DATE          NOT NULL,
  status              ENUM('Draft','Delivered') NOT NULL DEFAULT 'Draft',
  delivered_by        INT UNSIGNED  NULL,
  vehicle_no          VARCHAR(30)   NULL,
  received_by_name    VARCHAR(120)  NULL,
  received_by_phone   VARCHAR(30)   NULL,
  notes               TEXT          NULL,
  customer_signature  MEDIUMTEXT    NULL,
  employee_signature  MEDIUMTEXT    NULL,
  stamp_path          VARCHAR(255)  NULL,
  delivered_at        DATETIME      NULL,
  created_by          INT UNSIGNED  NULL,
  created_at          DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at          DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT uq_dn_no UNIQUE (dn_no),
  CONSTRAINT fk_dn_enquiry   FOREIGN KEY (enquiry_id)   REFERENCES enquiries(enquiry_id) ON DELETE RESTRICT,
  CONSTRAINT fk_dn_jobcard   FOREIGN KEY (job_card_id)  REFERENCES job_cards(job_card_id) ON DELETE SET NULL,
  CONSTRAINT fk_dn_customer  FOREIGN KEY (customer_id)  REFERENCES customers(customer_id) ON DELETE RESTRICT,
  CONSTRAINT fk_dn_site      FOREIGN KEY (site_id)      REFERENCES customer_sites(site_id) ON DELETE SET NULL,
  CONSTRAINT fk_dn_generator FOREIGN KEY (generator_id) REFERENCES customer_generators(generator_id) ON DELETE SET NULL,
  CONSTRAINT fk_dn_delivered FOREIGN KEY (delivered_by) REFERENCES employees(employee_id) ON DELETE SET NULL,
  CONSTRAINT fk_dn_created   FOREIGN KEY (created_by)   REFERENCES employees(employee_id) ON DELETE SET NULL,
  INDEX ix_dn_enquiry (enquiry_id),
  INDEX ix_dn_status_date (status, dn_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS delivery_note_items (
  item_id      INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  dn_id        INT UNSIGNED  NOT NULL,
  line_no      SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  description  VARCHAR(200)  NOT NULL,
  part_number  VARCHAR(60)   NULL,
  quantity     DECIMAL(10,2) NOT NULL DEFAULT 1,
  unit         VARCHAR(20)   NOT NULL DEFAULT 'pcs',
  remarks      VARCHAR(200)  NULL,
  CONSTRAINT fk_dni_dn FOREIGN KEY (dn_id) REFERENCES delivery_notes(dn_id) ON DELETE CASCADE,
  INDEX ix_dni_dn (dn_id, line_no)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE notifications
  MODIFY COLUMN type ENUM('Assignment','Reminder','Due','Overdue','Follow-up','Status','System','JobCard','DailyUpdate','DeliveryNote') NOT NULL;

-- =====================================================================
-- 008: quotations
-- =====================================================================
CREATE TABLE IF NOT EXISTS quotations (
  quotation_id     INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  quote_year       SMALLINT UNSIGNED NOT NULL,
  quote_seq        INT UNSIGNED  NOT NULL,
  revision         TINYINT UNSIGNED NOT NULL DEFAULT 0,
  quote_no         VARCHAR(40)   NOT NULL,
  parent_id        INT UNSIGNED  NULL,
  enquiry_id       INT UNSIGNED  NOT NULL,
  job_card_id      INT UNSIGNED  NULL,
  customer_id      INT UNSIGNED  NOT NULL,
  site_id          INT UNSIGNED  NULL,
  generator_id     INT UNSIGNED  NULL,
  quote_date       DATE          NOT NULL,
  status           ENUM('Draft','Sent','Accepted','Rejected','Superseded') NOT NULL DEFAULT 'Draft',
  currency         ENUM('KES','USD') NOT NULL DEFAULT 'KES',
  vat_mode         ENUM('Excluded','Added') NOT NULL DEFAULT 'Excluded',
  vat_rate         DECIMAL(5,2)  NOT NULL DEFAULT 16.00,
  to_block         TEXT          NULL,
  attn_name        VARCHAR(120)  NULL,
  attn_email       VARCHAR(150)  NULL,
  attn_phone       VARCHAR(30)   NULL,
  salutation       VARCHAR(40)   NOT NULL DEFAULT 'Dear Sir/Madam',
  subject          VARCHAR(255)  NOT NULL,
  notes_title      VARCHAR(40)   NOT NULL DEFAULT 'NOTE',
  notes            TEXT          NULL,
  delivery         TEXT          NULL,
  payment_terms    TEXT          NULL,
  validity         TEXT          NULL,
  exclusions       TEXT          NULL,
  closing          TEXT          NULL,
  signatory_name   VARCHAR(120)  NULL,
  signatory_title  VARCHAR(120)  NULL,
  subtotal         DECIMAL(14,2) NOT NULL DEFAULT 0,
  vat_amount       DECIMAL(14,2) NOT NULL DEFAULT 0,
  total            DECIMAL(14,2) NOT NULL DEFAULT 0,
  sent_at          DATETIME      NULL,
  decided_at       DATETIME      NULL,
  decision_note    VARCHAR(255)  NULL,
  created_by       INT UNSIGNED  NULL,
  created_at       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT uq_quote_no  UNIQUE (quote_no),
  CONSTRAINT uq_quote_rev UNIQUE (quote_year, quote_seq, revision),
  CONSTRAINT fk_q_enquiry   FOREIGN KEY (enquiry_id)   REFERENCES enquiries(enquiry_id) ON DELETE RESTRICT,
  CONSTRAINT fk_q_jobcard   FOREIGN KEY (job_card_id)  REFERENCES job_cards(job_card_id) ON DELETE SET NULL,
  CONSTRAINT fk_q_customer  FOREIGN KEY (customer_id)  REFERENCES customers(customer_id) ON DELETE RESTRICT,
  CONSTRAINT fk_q_site      FOREIGN KEY (site_id)      REFERENCES customer_sites(site_id) ON DELETE SET NULL,
  CONSTRAINT fk_q_generator FOREIGN KEY (generator_id) REFERENCES customer_generators(generator_id) ON DELETE SET NULL,
  CONSTRAINT fk_q_parent    FOREIGN KEY (parent_id)    REFERENCES quotations(quotation_id) ON DELETE SET NULL,
  CONSTRAINT fk_q_created   FOREIGN KEY (created_by)   REFERENCES employees(employee_id) ON DELETE SET NULL,
  INDEX ix_q_enquiry (enquiry_id),
  INDEX ix_q_status_date (status, quote_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS quotation_items (
  item_id       INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  quotation_id  INT UNSIGNED  NOT NULL,
  line_no       SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  description   VARCHAR(255)  NOT NULL,
  quantity      DECIMAL(12,2) NULL,
  unit          VARCHAR(20)   NULL,
  unit_price    DECIMAL(14,2) NOT NULL DEFAULT 0,
  line_total    DECIMAL(14,2) NOT NULL DEFAULT 0,
  CONSTRAINT fk_qi_q FOREIGN KEY (quotation_id) REFERENCES quotations(quotation_id) ON DELETE CASCADE,
  INDEX ix_qi_q (quotation_id, line_no)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Simple key/value settings (quotation defaults, signature and stamp image paths, numbering)
CREATE TABLE IF NOT EXISTS app_settings (
  setting_key   VARCHAR(60)  NOT NULL PRIMARY KEY,
  setting_value MEDIUMTEXT   NULL,
  updated_at    DATETIME     NULL ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO app_settings (setting_key, setting_value) VALUES
  ('quote_signatory_name',  'M. Kumar'),
  ('quote_signatory_title', 'Managing Director'),
  ('quote_closing',         'Thanking you in advance and assuring of our best services always.'),
  ('quote_payment_terms',   '80% along with order\n20% immediately on completion of work'),
  ('quote_delivery',        ''),
  ('quote_validity',        'Our offer is valid for 30 days from the date of our offer and thereafter subject to our written confirmation'),
  ('quote_exclusions',      ''),
  ('quote_start_seq',       '1');

ALTER TABLE notifications
  MODIFY COLUMN type ENUM('Assignment','Reminder','Due','Overdue','Follow-up','Status','System','JobCard','DailyUpdate','DeliveryNote','Quotation') NOT NULL;

-- =====================================================================
-- 009: e-mailed documents log
-- =====================================================================
CREATE TABLE IF NOT EXISTS document_emails (
  email_id      INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  doc_type      ENUM('quotation','job_card','delivery_note') NOT NULL,
  doc_id        INT UNSIGNED  NOT NULL,
  doc_no        VARCHAR(40)   NOT NULL,
  enquiry_id    INT UNSIGNED  NULL,
  to_addresses  VARCHAR(600)  NOT NULL,
  cc_addresses  VARCHAR(600)  NULL,
  subject       VARCHAR(255)  NOT NULL,
  message       TEXT          NULL,
  file_name     VARCHAR(150)  NOT NULL,
  size_bytes    INT UNSIGNED  NOT NULL DEFAULT 0,
  status        ENUM('Sent','Failed') NOT NULL,
  error         VARCHAR(255)  NULL,
  sent_by       INT UNSIGNED  NULL,
  sent_at       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_de_enquiry FOREIGN KEY (enquiry_id) REFERENCES enquiries(enquiry_id) ON DELETE SET NULL,
  CONSTRAINT fk_de_sender  FOREIGN KEY (sent_by)    REFERENCES employees(employee_id) ON DELETE SET NULL,
  INDEX ix_de_doc (doc_type, doc_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 010: Annual service contracts
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS contracts (
  contract_id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  contract_no          VARCHAR(40)   NOT NULL,
  contract_seq         INT UNSIGNED  NOT NULL,
  contract_year        SMALLINT UNSIGNED NOT NULL,
  customer_id          INT UNSIGNED  NOT NULL,
  generator_id         INT UNSIGNED  NULL,
  title                VARCHAR(150)  NOT NULL DEFAULT 'Annual maintenance contract',
  start_date           DATE          NOT NULL,
  end_date             DATE          NOT NULL,
  interval_months      TINYINT UNSIGNED NOT NULL DEFAULT 3,
  lead_days            TINYINT UNSIGNED NOT NULL DEFAULT 7,
  currency             ENUM('KES','USD') NOT NULL DEFAULT 'KES',
  contract_value       DECIMAL(14,2) NOT NULL DEFAULT 0,
  vat_mode             ENUM('Excluded','Included') NOT NULL DEFAULT 'Excluded',
  billing_cycle        ENUM('Yearly','Half-yearly','Quarterly','Monthly') NOT NULL DEFAULT 'Yearly',
  status               ENUM('Active','Cancelled','Renewed') NOT NULL DEFAULT 'Active',
  default_employee_id  INT UNSIGNED  NULL,
  notes                TEXT          NULL,
  document_path        VARCHAR(255)  NULL,
  document_mime        VARCHAR(60)   NULL,
  document_name        VARCHAR(150)  NULL,
  renewed_from_id      INT UNSIGNED  NULL,
  renewal_notified_at  DATETIME      NULL,
  cancelled_at         DATETIME      NULL,
  created_by           INT UNSIGNED  NULL,
  created_at           DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at           DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT uq_contract_no UNIQUE (contract_no),
  CONSTRAINT uq_contract_seq_year UNIQUE (contract_seq, contract_year),
  CONSTRAINT fk_ct_customer FOREIGN KEY (customer_id) REFERENCES customers(customer_id) ON DELETE RESTRICT,
  CONSTRAINT fk_ct_generator FOREIGN KEY (generator_id) REFERENCES customer_generators(generator_id) ON DELETE RESTRICT,
  CONSTRAINT fk_ct_employee FOREIGN KEY (default_employee_id) REFERENCES employees(employee_id) ON DELETE SET NULL,
  CONSTRAINT fk_ct_renewed_from FOREIGN KEY (renewed_from_id) REFERENCES contracts(contract_id) ON DELETE SET NULL,
  CONSTRAINT fk_ct_created FOREIGN KEY (created_by) REFERENCES employees(employee_id) ON DELETE SET NULL,
  INDEX ix_ct_customer (customer_id),
  INDEX ix_ct_generator (generator_id),
  INDEX ix_ct_end (end_date),
  INDEX ix_ct_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Planned service visits. Planned -> Scheduled (enquiry + job cards created) -> Done | Skipped
CREATE TABLE IF NOT EXISTS contract_visits (
  visit_id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  contract_id          INT UNSIGNED  NOT NULL,
  visit_no             TINYINT UNSIGNED NOT NULL,
  planned_date         DATE          NOT NULL,
  status               ENUM('Planned','Scheduled','Done','Skipped') NOT NULL DEFAULT 'Planned',
  enquiry_id           INT UNSIGNED  NULL,
  done_date            DATE          NULL,
  notes                VARCHAR(255)  NULL,
  overdue_notified_at  DATETIME      NULL,
  CONSTRAINT uq_visit_no UNIQUE (contract_id, visit_no),
  CONSTRAINT fk_cv_contract FOREIGN KEY (contract_id) REFERENCES contracts(contract_id) ON DELETE CASCADE,
  CONSTRAINT fk_cv_enquiry FOREIGN KEY (enquiry_id) REFERENCES enquiries(enquiry_id) ON DELETE SET NULL,
  INDEX ix_cv_planned (status, planned_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Billing schedule (reminders only; invoices are made in the accounts system)
CREATE TABLE IF NOT EXISTS contract_billings (
  billing_id     INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  contract_id    INT UNSIGNED  NOT NULL,
  bill_no        TINYINT UNSIGNED NOT NULL,
  due_date       DATE          NOT NULL,
  amount         DECIMAL(14,2) NOT NULL,
  status         ENUM('Due','Invoiced','Paid') NOT NULL DEFAULT 'Due',
  invoice_ref    VARCHAR(60)   NULL,
  invoiced_at    DATE          NULL,
  paid_at        DATE          NULL,
  notified_at    DATETIME      NULL,
  CONSTRAINT uq_bill_no UNIQUE (contract_id, bill_no),
  CONSTRAINT fk_cb_contract FOREIGN KEY (contract_id) REFERENCES contracts(contract_id) ON DELETE CASCADE,
  INDEX ix_cb_due (status, due_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Job cards made for a contract visit
ALTER TABLE job_cards
  ADD COLUMN contract_visit_id INT UNSIGNED NULL AFTER task_id,
  ADD CONSTRAINT fk_jc_contract_visit FOREIGN KEY (contract_visit_id) REFERENCES contract_visits(visit_id) ON DELETE SET NULL;

-- Notification type for contract reminders
ALTER TABLE notifications
  MODIFY COLUMN type ENUM('Assignment','Reminder','Due','Overdue','Follow-up','Status','System','JobCard','DailyUpdate','DeliveryNote','Quotation','Contract') NOT NULL;

-- ---------------------------------------------------------------------
-- 012: Generator filter list
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS generator_filters (
  filter_id      INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  generator_id   INT UNSIGNED NOT NULL,
  filter_type    ENUM('Air','Oil','Bypass oil','Fuel','Fuel/water separator','Coolant','Crankcase breather','Other') NOT NULL,
  other_name     VARCHAR(60)  NULL,           -- name when filter_type = 'Other' (e.g. Hydraulic)
  part_no        VARCHAR(60)  NOT NULL,
  equivalents    VARCHAR(400) NULL,           -- interchangeable numbers, comma separated
  quantity       SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  sort_order     SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  CONSTRAINT fk_gf_generator FOREIGN KEY (generator_id) REFERENCES customer_generators(generator_id) ON DELETE CASCADE,
  INDEX ix_gf_generator (generator_id, sort_order),
  INDEX ix_gf_part (part_no)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 014: Customer approval before work is assigned
-- ---------------------------------------------------------------------
ALTER TABLE enquiries
  MODIFY COLUMN status ENUM('Awaiting Approval','Declined','New','Assigned','In Progress','Waiting for Customer',
                            'Pending','Completed','Closed') NOT NULL DEFAULT 'Awaiting Approval';

ALTER TABLE enquiries
  ADD COLUMN approved_by_name     VARCHAR(120) NULL AFTER status,
  ADD COLUMN approval_method      ENUM('Phone call','Email','WhatsApp','LPO','In person','Contract','Other') NULL AFTER approved_by_name,
  ADD COLUMN approved_on          DATE         NULL AFTER approval_method,
  ADD COLUMN lpo_number           VARCHAR(60)  NULL AFTER approved_on,
  ADD COLUMN approval_note        VARCHAR(255) NULL AFTER lpo_number,
  ADD COLUMN approval_file_path   VARCHAR(255) NULL AFTER approval_note,
  ADD COLUMN approval_file_mime   VARCHAR(60)  NULL AFTER approval_file_path,
  ADD COLUMN approval_file_name   VARCHAR(150) NULL AFTER approval_file_mime,
  ADD COLUMN approval_recorded_by INT UNSIGNED NULL AFTER approval_file_name,
  ADD COLUMN approval_recorded_at DATETIME     NULL AFTER approval_recorded_by,
  ADD COLUMN declined_reason      VARCHAR(255) NULL AFTER approval_recorded_at,
  ADD COLUMN declined_at          DATETIME     NULL AFTER declined_reason,
  ADD CONSTRAINT fk_enq_approval_by FOREIGN KEY (approval_recorded_by) REFERENCES employees(employee_id) ON DELETE SET NULL;

-- ---------------------------------------------------------------------
-- Migration log (see database/migrate.php). Everything below is already
-- part of this schema, so a fresh install has no pending migrations.
-- When adding a migration: add the file AND its change above AND a row here.
-- ---------------------------------------------------------------------
CREATE TABLE schema_migrations (
  filename   VARCHAR(190) NOT NULL PRIMARY KEY,
  applied_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
INSERT INTO schema_migrations (filename) VALUES
  ('002_customer_feedback.sql'),
  ('003_customer_generators.sql'),
  ('004_sites_jobcards_daily.sql'),
  ('005_user_permissions.sql'),
  ('006_customer_type_kra_payment.sql'),
  ('007_delivery_notes.sql'),
  ('008_quotations.sql'),
  ('009_document_emails.sql'),
  ('010_service_contracts.sql'),
  ('011_contract_per_generator.sql'),
  ('012_generator_filters.sql'),
  ('013_remove_filter_position.sql'),
  ('014_customer_approval.sql'),
  ('015_utf8mb4_everywhere.sql');
