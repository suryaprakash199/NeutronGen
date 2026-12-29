-- 007: Delivery notes (parts handed to the customer, signed by customer and employee)
-- Apply with:  php backend/database/migrate.php
-- (phpMyAdmin: select your database -> Import -> this file, after deleting the USE line)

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
