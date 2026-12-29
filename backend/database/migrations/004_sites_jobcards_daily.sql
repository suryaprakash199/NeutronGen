-- 004: Customer sites, job cards (with photos), daily work updates
-- Apply with:  php backend/database/migrate.php
-- (phpMyAdmin on shared hosting: select your database -> Import -> this file, after deleting the USE line)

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
