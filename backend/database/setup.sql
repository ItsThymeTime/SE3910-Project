-- Creates the Bank of SE3910 database (fresh install) and a pre-established test user.
-- Already have the database from before? Run migrations/001-names-and-adjustments.sql instead.
-- Optional sample data for a second user: seed-demo-data.sql (run after this script).
--
-- Run from the backend folder:
--   PowerShell:      Get-Content database\setup.sql -Raw | mysql -u root -p
--   cmd / Git Bash:  mysql -u root -p < database/setup.sql
--
-- Passwords are stored as plain text, as allowed by the project requirements. The "{noop}" prefix
-- tells Spring Security they are not hashed; switching to BCrypt later means storing "{bcrypt}..." values.

CREATE DATABASE IF NOT EXISTS budget_app;
USE budget_app;

CREATE TABLE IF NOT EXISTS users (
    id         BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY,
    username   VARCHAR(50)  NOT NULL UNIQUE,
    password   VARCHAR(100) NOT NULL,
    first_name VARCHAR(50)  NOT NULL,
    last_name  VARCHAR(50)  NOT NULL
);

-- Every income or expense. The balance is calculated from these rows; it is never stored.
CREATE TABLE IF NOT EXISTS balance_adjustments (
    id              BIGINT        NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id         BIGINT        NOT NULL,
    adjustment_date DATE          NOT NULL,
    amount          DECIMAL(12,2) NOT NULL CHECK (amount > 0),   -- always positive; "type" gives the direction
    type            VARCHAR(10)   NOT NULL,                      -- INCOME or EXPENSE
    planned         BOOLEAN       NOT NULL,                      -- true = planned, false = unplanned
    description     VARCHAR(100)  NULL,
    CONSTRAINT fk_adjustments_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    INDEX idx_adjustments_user_date (user_id, adjustment_date)
);

INSERT IGNORE INTO users (username, password, first_name, last_name)
VALUES ('testuser', '{noop}password123', 'Test', 'User');
