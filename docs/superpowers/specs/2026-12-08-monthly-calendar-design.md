# Monthly Calendar View (main page) — Design

**Date:** 2026-12-08
**Status:** Draft for approval

## Intent

After logging in, the user lands on the main page: the **Monthly Calendar View** from the README. The calendar fills the left two-thirds of the window. The right third welcomes the user by first and last name and shows their current balance. A brand-new user's balance is zero, and they are invited, but not forced, to enter their starting balance.

This round builds the base the rest of the README depends on. It adds the **balance adjustments** data that the Balance Adjustment, Calendar and Loan Estimator views all use, and a login that the backend actually enforces, so each user sees only their own money.

## Goals

- Add the user's first and last name to the database.
- Store balance adjustments (incomes and expenses, planned or unplanned) per user.
- Calculate the current balance from the adjustments instead of storing it.
- After login, show the Monthly Calendar View instead of the temporary Welcome page.
- Calendar: month grid, previous and next month, today highlighted, markers on days with adjustments, and a pop-up listing that day's adjustments.
- Right third: "Welcome, First Last", the current balance, and Log out.
- New users (no adjustments yet): a pop-up invites them to enter a starting balance. It's saved as an unplanned income adjustment dated today, and they can skip it.
- The backend knows who is logged in (Spring Security session), and no request can read another user's data.

## Non-goals (later rounds, all in the README)

- Entering planned or unplanned incomes and expenses other than the starting balance (Balance Adjustment View).
- Deleting adjustments (Balance Adjustment View).
- Monthly savings goals, the day's target balance, and over/under budget (rest of the Monthly Calendar View).
- Personal Loan Estimator.
- All stretch goals (recurring adjustments, adding loan payments to the calendar).

## Anti-goals (would be a failure even if it "works")

- A user can see or change another user's data, for example by changing a username or id in a request.
- The balance shown disagrees with the adjustments it's supposed to come from.
- The starting-balance prompt blocks the app until the user enters something.
- Features beyond the README's requirements.

## Constraints

- Java 17 / Spring Boot 3.5.16, package `com.mockbank.budget`, folders organised by layer (controller / domain / repository / service).
- React from Create React App in `frontend/`. MySQL database `budget_app`.
- Passwords stay plain text, as allowed by the README ("no encryption of the password is required").
- Users are set up in advance. There is no sign-up.
- Existing databases must be updated in place by a change script, not dropped and recreated.
- The local MySQL password stays in the git-ignored `backend/config/application.properties`.

## Approaches considered

| Decision | Options considered | Chosen | Why |
|---|---|---|---|
| Where the balance comes from | A: stored column kept in step with adjustments · B: stored column only · C: calculated from adjustments | **C** | The README defines the balance through adjustments: it starts at zero, the starting balance is an "unplanned balance adjustment", and adjustments can be deleted. The calendar also needs the balance on any day. A stored number can drift and can't answer "balance on the 10th". |
| Knowing who is logged in | Plain server-side session · Spring Security | **Spring Security** | User's choice, since it's the industry standard. It uses sessions with a cookie, and every API route except login requires a logged-in user. |
| Password storage | Plain text `{noop}` · BCrypt hashes | **`{noop}` now** | Matches the README. Spring's password checker reads a `{noop}`/`{bcrypt}` label on each password, so switching to BCrypt later only means updating stored passwords, with no code change. |
| Calendar grid | Our own grid · `react-calendar` · `FullCalendar` | **Our own grid** | Matches the approved mockups exactly with no new dependencies, and is easy for the team to read. FullCalendar works against the dot design. react-calendar would need its styles overridden. |
| Starting-balance prompt | Card in the right panel · Pop-up over the page | **Pop-up** | User's choice. |
| Day markers | One dot · coloured by type · type plus planned/unplanned | **Type plus planned/unplanned** | User's choice. Green = income, red = expense, filled = planned, hollow ring = unplanned. A legend sits under the grid. |
| Day pop-up | List with calendar symbols · Table | **List** | User's choice. |
| Phones / narrow windows | Stack, panel first · Stack, calendar first · Keep the split | **Stack, panel first** | User's choice. The balance is visible first, and the calendar gets the full width. Keeping the split makes day boxes too small to tap. |

## Design

### Database

**`users`:** add two columns. Passwords are stored with the `{noop}` label.

| Column | Type | Notes |
|---|---|---|
| `first_name` | VARCHAR(50) NOT NULL | new |
| `last_name` | VARCHAR(50) NOT NULL | new |
| `password` | VARCHAR(100) NOT NULL | now stored as `{noop}password123` |

**`balance_adjustments`:** new table.

| Column | Type | Notes |
|---|---|---|
| `id` | BIGINT AUTO_INCREMENT PK | |
| `user_id` | BIGINT NOT NULL | FK → `users.id`, ON DELETE CASCADE |
| `adjustment_date` | DATE NOT NULL | the day it applies to |
| `amount` | DECIMAL(12,2) NOT NULL | always positive (CHECK `amount > 0`); direction comes from `type` |
| `type` | VARCHAR(10) NOT NULL | `INCOME` or `EXPENSE` |
| `planned` | BOOLEAN NOT NULL | true = planned, false = unplanned |
| `description` | VARCHAR(100) NULL | e.g. "Starting balance", "Rent" |

Index: (`user_id`, `adjustment_date`).

**Scripts** (in `backend/database/`):
- `setup.sql`: the full schema for fresh installs, plus test users.
- `migrations/001-names-and-adjustments.sql`: brings an existing database (like yours) up to date. It adds the name columns, fills in `testuser`'s name, adds the `{noop}` label to existing passwords, and creates `balance_adjustments`. It's safe to run once.

**Test users** (both with password `password123`):
- `testuser`: "Test User", no adjustments, so they see the starting-balance pop-up.
- `demouser`: "Demo User", with sample adjustments in the *current* month. Dates are relative to the current month in SQL, so the sample stays current. It includes all four marker kinds and one future planned item, and it's used to check the calendar and that users can't see each other's data.

### Balance rule

**Current balance** = sum of the user's adjustments dated **today or earlier**: income counts as plus, expense as minus. Planned adjustments dated in the future don't count until their date arrives. A user with no adjustments has a balance of $0.00. "Today" is the backend server's local date.

### Backend

**Security (`config/SecurityConfig`):** a new `config` folder, Spring's standard place for configuration classes.
- Users are loaded from `users` by username (`service/AppUserDetailsService`).
- Password checker: `PasswordEncoderFactories.createDelegatingPasswordEncoder()`. It reads the `{noop}`/`{bcrypt}` label.
- Session-based login. The session ID changes on login, which is Spring's protection against session fixation. The session cookie is `HttpOnly`.
- CSRF protection on, using Spring Security's documented single-page-app setup. The token goes in a readable `XSRF-TOKEN` cookie, and the frontend sends it back in an `X-XSRF-TOKEN` header on POST requests.
- Any `/api/**` request without a session gets `401` with a JSON body, not a redirect. Only `POST /api/login` is open.
- `@CrossOrigin` and `app.cors.allowed-origins` are removed. The React dev proxy makes frontend and backend the same origin.

**Endpoints.** None of them accepts a user id or username for reading data. The user always comes from the session.

| Method & path | Body / query | Response |
|---|---|---|
| `POST /api/login` | `{username, password}` | `200` + same body as `/api/me` · `401` `{message: "Invalid username or password"}` |
| `POST /api/logout` | none | `204`; the session is destroyed |
| `GET /api/me` | none | `200 {username, firstName, lastName, balance: "1663.60", hasAdjustments: true}` · `401` |
| `GET /api/adjustments?month=YYYY-MM` | none | `200 [{id, date: "2026-12-01", amount: "950.00", type: "EXPENSE", planned: true, description: "Rent"}, …]`, sorted by date then id. `400` if `month` is missing or invalid. |
| `POST /api/adjustments/starting-balance` | `{amount: "1500.00"}` | `201` + the created adjustment · `400` if amount ≤ 0, has more than 2 decimal places, or is too large for DECIMAL(12,2) · `409` if the user already has any adjustments |

Money travels as decimal strings, to avoid floating-point rounding.

**Layers:** `domain/BalanceAdjustment` (entity + `AdjustmentType` enum), `repository/BalanceAdjustmentRepository` (find by user and date range; balance sum query; exists-by-user), `service/BalanceService` (balance rule, month listing, starting balance), and `controller/AuthController`, `controller/MeController` and `controller/AdjustmentController`. The current date comes from an injected `java.time.Clock`, so tests can fix "today".

**Tests (H2, through real HTTP requests):**
- Login works with correct details and fails with wrong ones.
- `/api/me` returns 401 with no session.
- The balance ignores future-dated adjustments.
- Each of two users sees only their own balance and adjustments.
- The starting balance creates an unplanned income dated today, and a second attempt returns 409.
- A POST without a CSRF token returns 403.
- After logout, `/api/me` returns 401.

### Frontend

- **Proxy:** `package.json` gets `"proxy": "http://localhost:8080"`. All calls use relative `/api/...` URLs.
- **`services/apiClient.js`:** a small `fetch` wrapper. It sends and receives JSON, adds the `X-XSRF-TOKEN` header from the cookie on POST requests, and turns error responses into readable messages.
- **`services/authService.js`:** `login`, `logout` and `getMe`. **`services/adjustmentService.js`:** `getMonth(year, month)` and `saveStartingBalance(amount)`.
- **`App.js`:** on load it calls `GET /api/me`. A `200` shows the calendar page, and a `401` shows the login page. The `sessionStorage` username is removed, since the backend session is now the source of truth. The temporary `pages/Welcome/` folder is deleted.
- **`pages/MonthlyCalendar/MonthlyCalendarPage.js` + `.css`:** a 2fr/1fr grid like the login page.
  - **Left:** `CalendarGrid` and its legend.
  - **Right:** tinted panel (`#ebf3ee`, `#c9ddd1` divider line), with "Welcome, First Last" and "Current balance $1,663.60" centred, and a **Log out** link at the bottom right.
  - **Phones and narrow windows (below 768px wide):** the two parts stack, **panel first**. The welcome message, balance and Log out appear at the top, with the calendar at full width below. This is the same breakpoint as the login page.
- **`components/CalendarGrid.js`:** a "‹ Month Year ›" header, Sunday-first weekday row, and day boxes. Today has a green outline and a light tint. Each day shows **one marker per kind present** that day, at most four, in this order: planned income (filled green), unplanned income (green ring), planned expense (filled red), unplanned expense (red ring). Clicking a day with markers opens the day pop-up, and clicking an unmarked day does nothing. Navigation can go to any month, and each month's adjustments are fetched when it's shown.
- **`components/DayDetailsDialog.js`:** title with the full date ("Tuesday, December 1, 2026"). Each adjustment is a row with its marker, the description, "Income · Unplanned" underneath, and the amount in green (+) or red (−). It's read-only, and closes with ×, Close, Esc, or a click outside.
- **`components/StartingBalanceDialog.js`:** shown over the page when `hasAdjustments` is false. It has an amount field, **Save**, and **Skip for now**. Saving creates the adjustment, then refreshes the balance and the month. Skipping hides it until the next login.
- **`components/Modal.js`:** shared pop-up shell used by both dialogs: dimmed backdrop, `role="dialog"`, focus moved into the pop-up, Esc to close.
- **`utils/calendarDates.js`:** pure helpers, unit-tested, to build the weeks of a month, key dates as `YYYY-MM-DD`, and format money as US dollars.
- **Tests (Jest, backend calls faked):** the grid lays out a month correctly (including one starting on Sunday and February in a leap year), today is highlighted, markers match the data, a day pop-up opens and closes, and the starting-balance pop-up appears only with no adjustments, can be skipped, and saves.

### Smaller calls (made by Claude, open to correction)

- The calendar opens on the **current month**.
- **Starting balance must be more than $0.** A user who is overdrawn would need an expense, which belongs to the Balance Adjustment View.
- **"Skip for now" hides the pop-up until the next login**, not just until the page is refreshed. It's remembered in `sessionStorage` and cleared on logout.
- If the session expires while the page is open (any call returns `401`), the app returns to the login page.
- Today's highlight uses the browser's date and the balance uses the server's date. They're the same machine in development.

## Left to the builder

Exact spacing, font sizes and CSS class names within the approved look. Wording of error messages. The order of steps within the plan.
