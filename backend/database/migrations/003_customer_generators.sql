-- Adds the customer generator register to an existing database.
-- Run once:  mysql -u root -p neutrongen < backend/database/migrations/003_customer_generators.sql
-- (or phpMyAdmin -> Import -> this file)

-- ---------------------------------------------------------------------
-- Customer generators (equipment register: filters, capacities, service)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS customer_generators (
  generator_id                 INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  customer_id                  INT UNSIGNED  NOT NULL,
  generator_name               VARCHAR(120)  NOT NULL,
  brand                        VARCHAR(80)   NULL,
  model                        VARCHAR(80)   NULL,
  kva_rating                   DECIMAL(8,2)  NULL,
  serial_number                VARCHAR(80)   NULL,
  engine_model                 VARCHAR(80)   NULL,
  air_filter_part_no           VARCHAR(60)   NULL,
  oil_filter_part_no           VARCHAR(60)   NULL,
  fuel_filter_part_no          VARCHAR(60)   NULL,
  fuel_water_separator_part_no VARCHAR(60)   NULL,
  oil_capacity_litres          DECIMAL(6,2)  NULL,
  coolant_capacity_litres      DECIMAL(6,2)  NULL,
  fuel_tank_capacity_litres    DECIMAL(8,2)  NULL,
  battery_spec                 VARCHAR(60)   NULL,
  site_location                VARCHAR(150)  NULL,
  installation_date            DATE          NULL,
  running_hours                INT UNSIGNED  NULL,
  last_service_date            DATE          NULL,
  next_service_date            DATE          NULL,
  warranty_expiry              DATE          NULL,
  status                       ENUM('Active','Standby','Under Repair','Decommissioned') NOT NULL DEFAULT 'Active',
  notes                        TEXT          NULL,
  created_by                   INT UNSIGNED  NULL,
  created_at                   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at                   DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT uq_gen_serial UNIQUE (serial_number),
  CONSTRAINT fk_gen_customer FOREIGN KEY (customer_id)
    REFERENCES customers(customer_id) ON DELETE RESTRICT,
  CONSTRAINT fk_gen_created_by FOREIGN KEY (created_by)
    REFERENCES employees(employee_id) ON DELETE SET NULL,
  INDEX ix_gen_customer (customer_id),
  INDEX ix_gen_status (status),
  INDEX ix_gen_next_service (next_service_date),
  INDEX ix_gen_air (air_filter_part_no),
  INDEX ix_gen_oil (oil_filter_part_no),
  INDEX ix_gen_fuel (fuel_filter_part_no)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;