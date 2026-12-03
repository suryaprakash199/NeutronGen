-- Upgrade for databases created before customer ratings were added.
-- Run once:  mysql -u root -p neutrongen < backend/database/migrations/002_customer_feedback.sql
USE neutrongen;

ALTER TABLE enquiries
  ADD COLUMN customer_rating   TINYINT UNSIGNED NULL AFTER completion_confirmed,
  ADD COLUMN customer_feedback VARCHAR(500)     NULL AFTER customer_rating,
  ADD INDEX ix_enq_closed (closed_at),
  ADD CONSTRAINT ck_enq_rating CHECK (customer_rating IS NULL OR customer_rating BETWEEN 1 AND 5);
