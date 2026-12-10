-- Adds the starting-balance flag to an existing budget_app database (one that already ran 003):
--   balance_adjustments.starting_balance       - TRUE for the one entry that is the user's starting balance
--   users.awaiting_starting_balance            - TRUE while the user's next income becomes the starting balance
-- Existing users get their lowest-id INCOME entry flagged and their marker turned off. If a user has no
-- income yet, they keep waiting.
-- Run ONCE, from the backend folder:
--   PowerShell:      Get-Content database\migrations\004-starting-balance-flag.sql -Raw | mysql -u root -p
--   cmd / Git Bash:  mysql -u root -p < database/migrations/004-starting-balance-flag.sql
-- Then, optionally, re-run seed-demo-data.sql.
--
-- PREVIEW (read-only): run this first and check that each row is that user's real starting balance.
-- These are the entries this script will flag, one per user (the INCOME with the lowest id):
--
--   SELECT u.username, b.id, b.adjustment_date, b.amount, b.description
--   FROM balance_adjustments b
--   JOIN users u ON u.id = b.user_id
--   JOIN (SELECT MIN(id) AS id FROM balance_adjustments WHERE type = 'INCOME' GROUP BY user_id) f ON f.id = b.id
--   ORDER BY u.username;

USE budget_app;

-- Both columns keep their defaults (unlike 003): a user added by SQL should start waiting for a starting
-- balance, and entries added by SQL aren't starting balances.
ALTER TABLE balance_adjustments
    ADD COLUMN starting_balance BOOLEAN NOT NULL DEFAULT FALSE AFTER description;

ALTER TABLE users
    ADD COLUMN awaiting_starting_balance BOOLEAN NOT NULL DEFAULT TRUE AFTER last_name;

-- These UPDATEs are meant to change many rows. MySQL Workbench turns on safe-update mode, which rejects an
-- UPDATE without a key in its WHERE clause, so switch that mode off for them and restore it after.
SET @saved_safe_updates = @@SESSION.sql_safe_updates;
SET SESSION sql_safe_updates = 0;

-- Flag each user's lowest-id INCOME entry. (MySQL can't UPDATE a table it selects from in a subquery,
-- so the lowest ids come from a derived table.)
UPDATE balance_adjustments b
JOIN (SELECT MIN(id) AS id FROM balance_adjustments WHERE type = 'INCOME' GROUP BY user_id) f ON f.id = b.id
SET b.starting_balance = TRUE;

-- Users who now have a flagged entry are no longer waiting.
UPDATE users u
SET u.awaiting_starting_balance = FALSE
WHERE EXISTS (SELECT 1 FROM balance_adjustments b WHERE b.user_id = u.id AND b.type = 'INCOME');

SET SESSION sql_safe_updates = @saved_safe_updates;
