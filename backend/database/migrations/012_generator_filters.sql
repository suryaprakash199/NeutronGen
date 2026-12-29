-- 012: Generator filter list: several filters per generator, each with a part number, equivalent numbers and quantity
-- Apply with:  php backend/database/migrate.php
-- (phpMyAdmin on shared hosting: select your database -> Import -> this file, after deleting the USE line)

CREATE TABLE IF NOT EXISTS generator_filters (
  filter_id      INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  generator_id   INT UNSIGNED NOT NULL,
  filter_type    ENUM('Air','Oil','Bypass oil','Fuel','Fuel/water separator','Coolant','Crankcase breather','Other') NOT NULL,
  other_name     VARCHAR(60)  NULL,           -- name when filter_type = 'Other' (e.g. Hydraulic)
  position       VARCHAR(40)  NULL,           -- e.g. Primary, Secondary, Left bank
  part_no        VARCHAR(60)  NOT NULL,
  equivalents    VARCHAR(400) NULL,           -- interchangeable numbers, comma separated
  quantity       SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  sort_order     SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  CONSTRAINT fk_gf_generator FOREIGN KEY (generator_id) REFERENCES customer_generators(generator_id) ON DELETE CASCADE,
  INDEX ix_gf_generator (generator_id, sort_order),
  INDEX ix_gf_part (part_no)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Move the old single part numbers into the list (quantity 1). Safe to run twice.
INSERT INTO generator_filters (generator_id, filter_type, part_no, sort_order)
  SELECT g.generator_id, 'Air', TRIM(g.air_filter_part_no), 1 FROM customer_generators g
   WHERE TRIM(COALESCE(g.air_filter_part_no, '')) <> ''
     AND NOT EXISTS (SELECT 1 FROM generator_filters f WHERE f.generator_id = g.generator_id AND f.filter_type = 'Air' AND f.part_no = CONVERT(TRIM(g.air_filter_part_no) USING utf8mb4) COLLATE utf8mb4_unicode_ci);
INSERT INTO generator_filters (generator_id, filter_type, part_no, sort_order)
  SELECT g.generator_id, 'Oil', TRIM(g.oil_filter_part_no), 2 FROM customer_generators g
   WHERE TRIM(COALESCE(g.oil_filter_part_no, '')) <> ''
     AND NOT EXISTS (SELECT 1 FROM generator_filters f WHERE f.generator_id = g.generator_id AND f.filter_type = 'Oil' AND f.part_no = CONVERT(TRIM(g.oil_filter_part_no) USING utf8mb4) COLLATE utf8mb4_unicode_ci);
INSERT INTO generator_filters (generator_id, filter_type, part_no, sort_order)
  SELECT g.generator_id, 'Fuel', TRIM(g.fuel_filter_part_no), 3 FROM customer_generators g
   WHERE TRIM(COALESCE(g.fuel_filter_part_no, '')) <> ''
     AND NOT EXISTS (SELECT 1 FROM generator_filters f WHERE f.generator_id = g.generator_id AND f.filter_type = 'Fuel' AND f.part_no = CONVERT(TRIM(g.fuel_filter_part_no) USING utf8mb4) COLLATE utf8mb4_unicode_ci);
INSERT INTO generator_filters (generator_id, filter_type, part_no, sort_order)
  SELECT g.generator_id, 'Fuel/water separator', TRIM(g.fuel_water_separator_part_no), 4 FROM customer_generators g
   WHERE TRIM(COALESCE(g.fuel_water_separator_part_no, '')) <> ''
     AND NOT EXISTS (SELECT 1 FROM generator_filters f WHERE f.generator_id = g.generator_id AND f.filter_type = 'Fuel/water separator' AND f.part_no = CONVERT(TRIM(g.fuel_water_separator_part_no) USING utf8mb4) COLLATE utf8mb4_unicode_ci);

-- The old single columns are replaced by the list
ALTER TABLE customer_generators DROP INDEX ix_gen_air;
ALTER TABLE customer_generators DROP INDEX ix_gen_oil;
ALTER TABLE customer_generators DROP INDEX ix_gen_fuel;
ALTER TABLE customer_generators
  DROP COLUMN air_filter_part_no,
  DROP COLUMN oil_filter_part_no,
  DROP COLUMN fuel_filter_part_no,
  DROP COLUMN fuel_water_separator_part_no;
