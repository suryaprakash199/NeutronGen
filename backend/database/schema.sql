-- =====================================================================
--  NeutronGen - Generator Customer Enquiry & Follow-up Management
--  Database schema (MySQL 8+ / MariaDB 10.6+)
--  Run:  mysql -u root -p < backend/database/schema.sql
-- =====================================================================

CREATE DATABASE IF NOT EXISTS neutrongen
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE neutrongen;

SET FOREIGN_KEY_CHECKS = 0;
DROP TABLE IF EXISTS schema_migrations;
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
) ENGINE=InnoDB;

CREATE TABLE auth_tokens (
  token_id        INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  employee_id     INT UNSIGNED  NOT NULL,
  token_hash      CHAR(64)      NOT NULL,
  expires_at      DATETIME      NOT NULL,
  created_at      DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_auth_token UNIQUE (token_hash),
  CONSTRAINT fk_tokens_employee FOREIGN KEY (employee_id)
    REFERENCES employees(employee_id) ON DELETE CASCADE
) ENGINE=InnoDB;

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
) ENGINE=InnoDB;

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
  air_filter_part_no           VARCHAR(60)   NULL,
  oil_filter_part_no           VARCHAR(60)   NULL,
  fuel_filter_part_no          VARCHAR(60)   NULL,
  fuel_water_separator_part_no VARCHAR(60)   NULL,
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
  INDEX ix_gen_next_service (next_service_date),
  INDEX ix_gen_air (air_filter_part_no),
  INDEX ix_gen_oil (oil_filter_part_no),
  INDEX ix_gen_fuel (fuel_filter_part_no)
) ENGINE=InnoDB;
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
) ENGINE=InnoDB;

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
) ENGINE=InnoDB;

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
) ENGINE=InnoDB;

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
) ENGINE=InnoDB;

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
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- Migration log (see database/migrate.php). Everything below is already
-- part of this schema, so a fresh install has no pending migrations.
-- When adding a migration: add the file AND its change above AND a row here.
-- ---------------------------------------------------------------------
CREATE TABLE schema_migrations (
  filename   VARCHAR(190) NOT NULL PRIMARY KEY,
  applied_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;
INSERT INTO schema_migrations (filename) VALUES
  ('002_customer_feedback.sql'),
  ('003_customer_generators.sql');
