-- 008: Quotations (several per enquiry, with revisions R1, R2 ...) and quotation settings
-- Apply with:  php backend/database/migrate.php
-- (phpMyAdmin: select your database -> Import -> this file, after deleting the USE line)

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
