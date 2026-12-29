-- 009: Log of quotations, job cards and delivery notes e-mailed to customers
-- Apply with:  php backend/database/migrate.php
-- (phpMyAdmin: select your database -> Import -> this file, after deleting the USE line)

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
