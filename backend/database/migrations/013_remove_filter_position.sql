-- 013: Remove the Position field from generator filters (type, part number, equivalents and quantity stay)
-- Apply with:  php backend/database/migrate.php
-- (phpMyAdmin on shared hosting: select your database -> Import -> this file, after deleting the USE line)

USE neutrongen;

ALTER TABLE generator_filters DROP COLUMN position;
