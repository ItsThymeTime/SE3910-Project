-- Adds the savings_goals table to an existing budget_app database (created by setup.sql or upgraded by 001).
-- Run ONCE, from the backend folder:
--   PowerShell:      Get-Content database\migrations\002-savings-goals.sql -Raw | mysql -u root -p
--   cmd / Git Bash:  mysql -u root -p < database/migrations/002-savings-goals.sql
-- Then run 003-savings-goal-first-day.sql and 004-starting-balance-flag.sql. The demo seed needs all of them,
-- so re-run seed-demo-data.sql only after 004.

USE budget_app;

-- Monthly savings goals. Rows are never deleted: replacing or removing a goal sets stopped_on, so the
-- goal each past month had stays on record.
CREATE TABLE IF NOT EXISTS savings_goals (
    id             BIGINT        NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id        BIGINT        NOT NULL,
    monthly_amount DECIMAL(12,2) NOT NULL CHECK (monthly_amount > 0),
    start_date     DATE          NOT NULL,   -- the day the goal was set
    months         INT           NOT NULL CHECK (months BETWEEN 1 AND 120),
    stopped_on     DATE          NULL,       -- the day it was replaced or removed; NULL while it runs its course
    CONSTRAINT fk_goals_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    INDEX idx_goals_user (user_id)
);
