-- Adds "demouser" (password: password123) with sample balance adjustments in the CURRENT month,
-- so the calendar always has something to show. Run after setup.sql, or, on a database from before, after
-- running every script in migrations/ (003 included: the goal needs its start_day_total column; 004 too:
-- the entries need starting_balance and the user awaiting_starting_balance):
--   PowerShell:      Get-Content database\seed-demo-data.sql -Raw | mysql -u root -p
--   cmd / Git Bash:  mysql -u root -p < database/seed-demo-data.sql
-- It also gives demouser a savings goal of $300.00 a month for 12 months, starting the 1st of this month,
-- with demouser's entries on the 1st frozen as the goal's first day (start_day_total).
-- Safe to re-run: the sample rows are only added if demouser has no adjustments yet, and the goal only if
-- demouser has no goal running today.

USE budget_app;

INSERT IGNORE INTO users (username, password, first_name, last_name)
VALUES ('demouser', '{noop}password123', 'Demo', 'User');

INSERT INTO balance_adjustments (user_id, adjustment_date, amount, type, planned, description, starting_balance)
SELECT u.id,
       DATE_FORMAT(CURDATE(), '%Y-%m-01') + INTERVAL s.day_offset DAY,
       s.amount, s.type, s.planned, s.description, s.starting_balance
FROM users u
JOIN (
          SELECT 0  AS day_offset, 1500.00 AS amount, 'INCOME'  AS type, FALSE AS planned, 'Starting balance' AS description, TRUE AS starting_balance
    UNION ALL SELECT 0,   950.00, 'EXPENSE', TRUE,  'Rent',          FALSE
    UNION ALL SELECT 4,  1200.00, 'INCOME',  TRUE,  'Paycheck',      FALSE
    UNION ALL SELECT 7,    86.40, 'EXPENSE', FALSE, 'Groceries',     FALSE
    UNION ALL SELECT 14,  320.00, 'EXPENSE', TRUE,  'Car payment',   FALSE
    UNION ALL SELECT 18, 1200.00, 'INCOME',  TRUE,  'Paycheck',      FALSE
    UNION ALL SELECT 23,  200.00, 'EXPENSE', TRUE,  'Holiday gifts', FALSE
) AS s
WHERE u.username = 'demouser'
  AND NOT EXISTS (SELECT 1 FROM balance_adjustments b WHERE b.user_id = u.id);

-- demouser has a starting balance now, so no income is waiting to become one. Only when demouser really has
-- a flagged starting balance: on a re-run after a delete left the balance at $0 (which turns the marker back
-- on), the marker stays on. (username is UNIQUE, so MySQL Workbench's safe-update mode accepts this UPDATE.)
UPDATE users SET awaiting_starting_balance = FALSE
WHERE username = 'demouser'
  AND EXISTS (SELECT 1 FROM balance_adjustments b WHERE b.user_id = users.id AND b.starting_balance);

-- The sample goal, unless one is already running today (not stopped, already started, not past its last month).
INSERT INTO savings_goals (user_id, monthly_amount, start_date, start_day_total, months)
SELECT u.id, 300.00, DATE_FORMAT(CURDATE(), '%Y-%m-01'),
       COALESCE((SELECT SUM(CASE WHEN b.type = 'INCOME' THEN b.amount ELSE -b.amount END)
                 FROM balance_adjustments b
                 WHERE b.user_id = u.id
                   AND b.adjustment_date = DATE_FORMAT(CURDATE(), '%Y-%m-01')), 0.00),
       12
FROM users u
WHERE u.username = 'demouser'
  AND NOT EXISTS (
      SELECT 1 FROM savings_goals g
      WHERE g.user_id = u.id
        AND g.stopped_on IS NULL
        AND g.start_date <= CURDATE()
        AND DATE_ADD(g.start_date, INTERVAL g.months - 1 MONTH) >= DATE_FORMAT(CURDATE(), '%Y-%m-01'));
