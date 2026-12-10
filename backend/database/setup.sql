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

-- One row per repeat. Its copies are rows of balance_adjustments that point back here with series_id.
CREATE TABLE IF NOT EXISTS recurring_series (
    id             BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id        BIGINT       NOT NULL,
    kind           VARCHAR(20)  NOT NULL,   -- EVERY_N_WEEKS, MONTHLY_DAYS or MONTHLY_WEEKDAYS
    interval_weeks INT          NULL,       -- N, for EVERY_N_WEEKS only
    month_days     VARCHAR(100) NULL,       -- e.g. 1,15,LAST, for MONTHLY_DAYS only
    weekday        VARCHAR(9)   NULL,       -- MONDAY ... SUNDAY, for MONTHLY_WEEKDAYS only
    week_ordinals  VARCHAR(20)  NULL,       -- e.g. 1,3,LAST, for MONTHLY_WEEKDAYS only
    start_date     DATE         NOT NULL,
    end_date       DATE         NULL,       -- NULL = no end date
    previous_series_id BIGINT   NULL,       -- the repeat this one was split off from by a "this and all future" edit
    CONSTRAINT fk_series_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT fk_series_previous FOREIGN KEY (previous_series_id) REFERENCES recurring_series (id) ON DELETE SET NULL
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
    series_id       BIGINT        NULL,                          -- the repeat this entry is a copy of; NULL for a single entry
    scheduled_date  DATE          NULL,                          -- the date the repeat's rule gave this copy; never changes
    CONSTRAINT fk_adjustments_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT fk_adjustments_series FOREIGN KEY (series_id) REFERENCES recurring_series (id) ON DELETE CASCADE,
    INDEX idx_adjustments_user_date (user_id, adjustment_date),
    INDEX idx_adjustments_series_scheduled (series_id, scheduled_date)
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
