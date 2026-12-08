-- Adds "demouser" (password: password123) with sample balance adjustments in the CURRENT month,
-- so the calendar always has something to show. Run after setup.sql or the migration:
--   PowerShell:      Get-Content database\seed-demo-data.sql -Raw | mysql -u root -p
--   cmd / Git Bash:  mysql -u root -p < database/seed-demo-data.sql
-- Safe to re-run: the sample rows are only added if demouser has no adjustments yet.

USE budget_app;

INSERT IGNORE INTO users (username, password, first_name, last_name)
VALUES ('demouser', '{noop}password123', 'Demo', 'User');

INSERT INTO balance_adjustments (user_id, adjustment_date, amount, type, planned, description)
SELECT u.id,
       DATE_FORMAT(CURDATE(), '%Y-%m-01') + INTERVAL s.day_offset DAY,
       s.amount, s.type, s.planned, s.description
FROM users u
JOIN (
          SELECT 0  AS day_offset, 1500.00 AS amount, 'INCOME'  AS type, FALSE AS planned, 'Starting balance' AS description
    UNION ALL SELECT 0,   950.00, 'EXPENSE', TRUE,  'Rent'
    UNION ALL SELECT 4,  1200.00, 'INCOME',  TRUE,  'Paycheck'
    UNION ALL SELECT 7,    86.40, 'EXPENSE', FALSE, 'Groceries'
    UNION ALL SELECT 14,  320.00, 'EXPENSE', TRUE,  'Car payment'
    UNION ALL SELECT 18, 1200.00, 'INCOME',  TRUE,  'Paycheck'
    UNION ALL SELECT 23,  200.00, 'EXPENSE', TRUE,  'Holiday gifts'
) AS s
WHERE u.username = 'demouser'
  AND NOT EXISTS (SELECT 1 FROM balance_adjustments b WHERE b.user_id = u.id);
