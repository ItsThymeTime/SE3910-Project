-- Adds repeating entries to an existing budget_app database (one that already ran 004):
--   recurring_series                      - one row per repeat (kind, interval/days/weekday, start and end date)
--   balance_adjustments.series_id         - the repeat an entry is a copy of; NULL for a single entry
--   balance_adjustments.scheduled_date    - the date the repeat's rule gave the copy; NULL for a single entry
-- Existing entries are untouched: both new columns stay NULL for them.
-- Run ONCE, from the backend folder:
--   PowerShell:      Get-Content database\migrations\005-recurring-entries.sql -Raw | mysql -u root -p
--   cmd / Git Bash:  mysql -u root -p < database/migrations/005-recurring-entries.sql

USE budget_app;

CREATE TABLE recurring_series (
    id             BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id        BIGINT       NOT NULL,
    kind           VARCHAR(20)  NOT NULL,
    interval_weeks INT          NULL,
    month_days     VARCHAR(100) NULL,
    weekday        VARCHAR(9)   NULL,
    week_ordinals  VARCHAR(20)  NULL,
    start_date     DATE         NOT NULL,
    end_date       DATE         NULL,
    CONSTRAINT fk_series_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

ALTER TABLE balance_adjustments
    ADD COLUMN series_id BIGINT NULL AFTER starting_balance,
    ADD COLUMN scheduled_date DATE NULL AFTER series_id,
    ADD CONSTRAINT fk_adjustments_series FOREIGN KEY (series_id) REFERENCES recurring_series (id) ON DELETE CASCADE,
    ADD INDEX idx_adjustments_series_scheduled (series_id, scheduled_date);
