-- 010: Annual service contracts (AMC): planned service visits, billing schedule and renewals
-- Apply with:  php backend/database/migrate.php
-- (phpMyAdmin on shared hosting: select your database -> Import -> this file, after deleting the USE line)

CREATE TABLE IF NOT EXISTS contracts (
  contract_id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  contract_no          VARCHAR(40)   NOT NULL,
  contract_seq         INT UNSIGNED  NOT NULL,
  contract_year        SMALLINT UNSIGNED NOT NULL,
  customer_id          INT UNSIGNED  NOT NULL,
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
  CONSTRAINT fk_ct_employee FOREIGN KEY (default_employee_id) REFERENCES employees(employee_id) ON DELETE SET NULL,
  CONSTRAINT fk_ct_renewed_from FOREIGN KEY (renewed_from_id) REFERENCES contracts(contract_id) ON DELETE SET NULL,
  CONSTRAINT fk_ct_created FOREIGN KEY (created_by) REFERENCES employees(employee_id) ON DELETE SET NULL,
  INDEX ix_ct_customer (customer_id),
  INDEX ix_ct_end (end_date),
  INDEX ix_ct_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Generators the contract covers (one job card per generator at each visit)
CREATE TABLE IF NOT EXISTS contract_generators (
  contract_id    INT UNSIGNED NOT NULL,
  generator_id   INT UNSIGNED NOT NULL,
  PRIMARY KEY (contract_id, generator_id),
  CONSTRAINT fk_ctg_contract FOREIGN KEY (contract_id) REFERENCES contracts(contract_id) ON DELETE CASCADE,
  CONSTRAINT fk_ctg_generator FOREIGN KEY (generator_id) REFERENCES customer_generators(generator_id) ON DELETE CASCADE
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
