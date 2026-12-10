-- Links a repeat to the one it was split off from by a "this and all future" edit, so a later
-- "this and all future" change or delete on the earlier repeat reaches the split-off one too.
--   recurring_series.previous_series_id  - the repeat this one replaced; NULL for a first repeat
-- Existing repeats are untouched: the new column stays NULL for them.
-- Run ONCE, from the backend folder (after 005):
--   PowerShell:      Get-Content database\migrations\006-recurring-series-link.sql -Raw | mysql -u root -p
--   cmd / Git Bash:  mysql -u root -p < database/migrations/006-recurring-series-link.sql

USE budget_app;

ALTER TABLE recurring_series
    ADD COLUMN previous_series_id BIGINT NULL AFTER end_date,
    ADD CONSTRAINT fk_series_previous FOREIGN KEY (previous_series_id) REFERENCES recurring_series (id) ON DELETE SET NULL;
