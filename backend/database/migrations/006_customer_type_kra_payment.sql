-- 006: Customer type (Private / Company), KRA PIN and payment details
-- Apply with:  php backend/database/migrate.php
-- (phpMyAdmin: select your database -> Import -> this file, after deleting the USE line)

USE neutrongen;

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
