-- Creates the Bank of SE3910 database (fresh install) and a pre-established test user.
-- Already have the database from before? Run the scripts in migrations/ that you haven't run yet, in order.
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
    last_name  VARCHAR(50)  NOT NULL,
    awaiting_starting_balance BOOLEAN NOT NULL DEFAULT TRUE   -- true until the user's starting balance is set; a delete that leaves $0 sets it again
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
    starting_balance BOOLEAN      NOT NULL DEFAULT FALSE,        -- true for the user's one starting-balance entry
    CONSTRAINT fk_adjustments_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    INDEX idx_adjustments_user_date (user_id, adjustment_date)
);

-- Monthly savings goals. Rows are never deleted: replacing or removing a goal sets stopped_on, so the
-- goal each past month had stays on record.
CREATE TABLE IF NOT EXISTS savings_goals (
    id             BIGINT        NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id        BIGINT        NOT NULL,
    monthly_amount DECIMAL(12,2) NOT NULL CHECK (monthly_amount > 0),
    start_date     DATE          NOT NULL,   -- the day the goal was set
    start_day_total DECIMAL(12,2) NOT NULL,  -- income - expense dated start_date, frozen when the goal was set
    months         INT           NOT NULL CHECK (months BETWEEN 1 AND 120),
    stopped_on     DATE          NULL,       -- the day it was replaced or removed; NULL while it runs its course
    CONSTRAINT fk_goals_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    INDEX idx_goals_user (user_id)
);

INSERT IGNORE INTO users (username, password, first_name, last_name)
VALUES ('testuser', '{noop}password123', 'Test', 'User');
