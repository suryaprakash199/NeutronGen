-- 011: One generator per contract (each generator has its own contract, frequency and visit plan)
-- Apply with:  php backend/database/migrate.php
-- (phpMyAdmin on shared hosting: select your database -> Import -> this file, after deleting the USE line)

ALTER TABLE contracts
  ADD COLUMN generator_id INT UNSIGNED NULL AFTER customer_id,
  ADD CONSTRAINT fk_ct_generator FOREIGN KEY (generator_id) REFERENCES customer_generators(generator_id) ON DELETE RESTRICT,
  ADD INDEX ix_ct_generator (generator_id);

-- (Re-run safety: if an earlier attempt already removed the old table, recreate it empty so the steps below still work)
CREATE TABLE IF NOT EXISTS contract_generators (
  contract_id    INT UNSIGNED NOT NULL,
  generator_id   INT UNSIGNED NOT NULL,
  PRIMARY KEY (contract_id, generator_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Existing contracts keep their first generator; the others are noted so separate contracts can be made for them
UPDATE contracts c
   SET c.generator_id = (SELECT MIN(cg.generator_id) FROM contract_generators cg WHERE cg.contract_id = c.contract_id)
 WHERE c.generator_id IS NULL;

UPDATE contracts c
  JOIN (SELECT cg.contract_id, GROUP_CONCAT(g.generator_name ORDER BY g.generator_name SEPARATOR ', ') AS names
          FROM contract_generators cg
          JOIN customer_generators g ON g.generator_id = cg.generator_id
          JOIN contracts k ON k.contract_id = cg.contract_id
         WHERE cg.generator_id <> k.generator_id
         GROUP BY cg.contract_id) x ON x.contract_id = c.contract_id
   SET c.notes = CONCAT(COALESCE(c.notes, ''), IF(COALESCE(c.notes, '') = '', '', '\n'),
                        'Also covered before contracts became one per generator: ', x.names, '. Make a separate contract for each.');

DROP TABLE IF EXISTS contract_generators;
