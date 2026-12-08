-- Creates the Personal Budget database and a pre-established test user.
-- Run once from the backend folder:
--   PowerShell:      Get-Content database\setup.sql -Raw | mysql -u root -p
--   cmd / Git Bash:  mysql -u root -p < database/setup.sql
-- Passwords are stored as plain text, as allowed by the project requirements.

CREATE DATABASE IF NOT EXISTS budget_app;
USE budget_app;

CREATE TABLE IF NOT EXISTS users (
    id       BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(50)  NOT NULL UNIQUE,
    password VARCHAR(100) NOT NULL
);

INSERT IGNORE INTO users (username, password) VALUES ('testuser', 'password123');
