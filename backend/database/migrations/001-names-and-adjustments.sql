-- Upgrades a database created by the original setup.sql (users table with only id, username, password).
-- Run ONCE, from the backend folder:
--   PowerShell:      Get-Content database\migrations\001-names-and-adjustments.sql -Raw | mysql -u root -p
--   cmd / Git Bash:  mysql -u root -p < database/migrations/001-names-and-adjustments.sql
-- Then, optionally, run seed-demo-data.sql for the sample "demouser".

USE budget_app;

-- 1. First and last name. Existing rows get '' first, then testuser gets a real name.
ALTER TABLE users
    ADD COLUMN first_name VARCHAR(50) NOT NULL DEFAULT '',
    ADD COLUMN last_name  VARCHAR(50) NOT NULL DEFAULT '';

UPDATE users SET first_name = 'Test', last_name = 'User' WHERE username = 'testuser';

ALTER TABLE users
    ALTER COLUMN first_name DROP DEFAULT,
    ALTER COLUMN last_name DROP DEFAULT;

-- 2. Label existing plain-text passwords for Spring Security (skips any already labelled, e.g. {noop} or {bcrypt}).
-- This UPDATE filters on password, which isn't a key. MySQL Workbench turns on safe-update mode, which rejects
-- that, so switch the mode off for this statement and restore it after. (The UPDATE above filters on username,
-- a unique key, so safe-update mode allows it.)
SET @saved_safe_updates = @@SESSION.sql_safe_updates;
SET SESSION sql_safe_updates = 0;

UPDATE users SET password = CONCAT('{noop}', password) WHERE password NOT LIKE '{%}%';

SET SESSION sql_safe_updates = @saved_safe_updates;

-- 3. Balance adjustments (same definition as setup.sql).
CREATE TABLE IF NOT EXISTS balance_adjustments (
    id              BIGINT        NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id         BIGINT        NOT NULL,
    adjustment_date DATE          NOT NULL,
    amount          DECIMAL(12,2) NOT NULL CHECK (amount > 0),
    type            VARCHAR(10)   NOT NULL,
    planned         BOOLEAN       NOT NULL,
    description     VARCHAR(100)  NULL,
    CONSTRAINT fk_adjustments_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    INDEX idx_adjustments_user_date (user_id, adjustment_date)
);
