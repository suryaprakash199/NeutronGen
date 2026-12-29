-- 014: Customer approval before work is assigned
-- New enquiries start "Awaiting Approval"; staff record the customer's approval (who, how, date, LPO) or "Declined"
-- (kept open with a follow-up call). Engineers, tasks, job cards and delivery notes only after approval.
-- Enquiries already open when this runs count as approved, so ongoing work isn't blocked.
-- Apply with:  php backend/database/migrate.php
-- (phpMyAdmin on shared hosting: select your database -> Import -> this file, after deleting the USE line)

USE neutrongen;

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
