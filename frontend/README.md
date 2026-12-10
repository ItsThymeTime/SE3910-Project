# Bank of SE3910 — frontend

The React app for the personal budget calendar. It talks to the Spring Boot backend in `../backend`;
in development, `npm start` forwards every `/api` request to `http://localhost:8080` (the `proxy`
setting in `package.json`).

## Before you start

1. **MySQL** running on `localhost:3306`, with the `budget_app` database created by
   `backend/database/setup.sql` (see the comments at the top of that file). It adds the user
   `testuser` with the password `password123`. For a second user with sample entries, also run
   `backend/database/seed-demo-data.sql` (`demouser` / `password123`).
   An older database needs the scripts in `backend/database/migrations/` it hasn't run yet, in order.
2. **The backend** running on port 8080. From the `backend` folder: `./mvnw spring-boot:run`
   (`mvnw.cmd` on Windows). It logs in to MySQL as `root` with the password `root` unless you set the
   `DB_USERNAME` and `DB_PASSWORD` environment variables or put the settings in
   `backend/config/application.properties`, which git ignores.

## Scripts

Run these from this folder, after `npm install`:

- `npm start` — the app at http://localhost:3000, reloading as you edit.
- `npm test` — the tests, re-running as you edit. For a single run: `CI=true npm test`
  (PowerShell: `$env:CI='true'; npm test`).
- `npm run build` — a production build in `build/`.

## Where things are

- `src/pages/` — the three screens: `Login`, `MonthlyCalendar` and `LoanEstimator`.
- `src/components/` — the calendar grid, tabs and pop-up dialogs.
- `src/services/` — the calls to the backend's `/api` endpoints.
- `src/utils/` — date, form and repeat helpers with no React in them.
