-- 005: User permissions (Super Admin / Admin / Manager / Employee) + record creators
-- Apply with:  php backend/database/migrate.php
-- (phpMyAdmin: select your database -> Import -> this file, after deleting the USE line)
--
-- Rules: only Super Admin deletes. Everyone else edits only records they created
-- (plus work assigned to them). Records with no known creator: Super Admin only.

USE neutrongen;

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
