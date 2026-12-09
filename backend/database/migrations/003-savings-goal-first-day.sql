-- Adds savings_goals.start_day_total to an existing budget_app database (one that already ran 002).
-- A goal's first month now starts from the balance before the day it was set plus that day's entries as
-- they were when it was set, so a starting balance entered that day isn't counted as saving and anything
-- added for that day afterwards counts.
-- Run ONCE, from the backend folder:
--   PowerShell:      Get-Content database\migrations\003-savings-goal-first-day.sql -Raw | mysql -u root -p
--   cmd / Git Bash:  mysql -u root -p < database/migrations/003-savings-goal-first-day.sql
-- Then, optionally, re-run seed-demo-data.sql to give "demouser" a sample goal.

USE budget_app;

ALTER TABLE savings_goals
    ADD COLUMN start_day_total DECIMAL(12,2) NOT NULL DEFAULT 0.00 AFTER start_date;

-- Existing goals: freeze each start day's entries as they are now (0.00 when that day has none).
-- This UPDATE is meant to change every row. MySQL Workbench turns on safe-update mode, which rejects an
-- UPDATE without a key in its WHERE clause, so switch that mode off for this statement and restore it after.
SET @saved_safe_updates = @@SESSION.sql_safe_updates;
SET SESSION sql_safe_updates = 0;

UPDATE savings_goals g
SET start_day_total = COALESCE((SELECT SUM(CASE WHEN b.type = 'INCOME' THEN b.amount ELSE -b.amount END)
                                FROM balance_adjustments b
                                WHERE b.user_id = g.user_id
                                  AND b.adjustment_date = g.start_date), 0.00);

SET SESSION sql_safe_updates = @saved_safe_updates;

-- New goals always get a value from the app, so the column keeps no default (as in setup.sql).
ALTER TABLE savings_goals ALTER COLUMN start_day_total DROP DEFAULT;
