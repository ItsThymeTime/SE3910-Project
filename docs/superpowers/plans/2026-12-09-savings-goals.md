# Savings Goals Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Users can set, change and remove a monthly savings goal that lasts a chosen number of months. The panel shows today's target balance and whether the user is over budget, under budget, or on target.

**Architecture:**
- **Data:** a new `savings_goals` table and `SavingsGoal` entity. Every goal a user ever had stays as a row, which is the history.
- **Backend:** `SavingsGoalService` works out today's target (with the first-month rule) and the over/under result. They travel in `AccountSummary.savingsGoal`, so `/api/me` and login carry them. New endpoints `POST`/`DELETE /api/savings-goal` set and remove goals.
- **Frontend:**
  - a `SavingsGoalBox` in the panel;
  - two pop-ups, `SavingsGoalDialog` and `RemoveGoalDialog`;
  - after any change, the page's existing `onMeChanged` refresh updates the box.

**Tech Stack:** Java 17 / Spring Boot 3.5.16 (Spring Security, Spring Data JPA, Jackson, H2 for tests), MySQL `budget_app`, React 19 (Create React App 5), Jest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-09-savings-goals-design.md`. Read it first; this plan implements it.

## Global Constraints

- **Branch:** work on `feature/savings-goals`. Commit at the end of each task. Never push or merge without asking.
- **Ownership:** the user always comes from the session (`Principal` → `AccountService.requireUser`). No request names a goal id.
- **"Today"** is the server's, from the injected `Clock`. Tests use the fixed today **2026-12-08** (`FixedClockConfig`); December has 31 days. The frontend never works out the target.
- **Balance rule unchanged:** `balanceAsOf(userId, date)` sums income − expense dated on or before `date`; `currentBalance` = `balanceAsOf(today)`.
- **Target rules** (spec, "Backend: the numbers"). Today is day *d* of a month with *D* days; *goal* is the monthly amount.
  - **Normal month** (the goal started in an earlier month, or on the 1st of this month): `balanceAsOf(last day of previous month) + goal × d / D`.
  - **First month** (started this month on day *s* > 1): `balanceAsOf(start_date) + goal × (d − s) / D`.
  - **Rounding:** the target is rounded to cents HALF_UP. **difference = actual − rounded target**, so the target plus or minus the difference always equals the balance shown.
  - **Status:** 0.00 → `ON_TARGET`, more than 0 → `UNDER_BUDGET`, less than 0 → `OVER_BUDGET`. `difference` is sent as an absolute value.
- **Goal for today:** `stopped_on` is null, `start_date` ≤ today, and **last month** (start month + months − 1) ≥ today's month. There is at most one.
- **Money** travels as decimal strings with 2 places (`@JsonFormat(shape = STRING)`, as `balance` does). Amount limits match entries: more than 0, at most 2 decimals, at most `9999999999.99`.
- **Exact user-facing text** (copy verbatim):
  - **Panel box:**
    - "Savings goal: $300.00 a month";
    - "through November 2027";
    - "Target for today";
    - "$73.60 under budget" / "$73.60 over budget" / "On target";
    - buttons "Change goal", "Remove goal";
    - "No savings goal" with the button "Set savings goal";
    - "Add your starting balance before setting a savings goal".
  - **Set/change pop-up:**
    - titles "Set savings goal" / "Change savings goal";
    - labels "Amount per month ($)", "Length (months)";
    - total line "$300.00 a month for 12 months = $3,600.00 in total";
    - current-goal line "Your current goal: $300.00 a month through November 2027. The new goal replaces it from today.";
    - buttons "Cancel", "Save", "Saving…".
  - **Remove pop-up:**
    - title "Remove savings goal";
    - text "Remove your savings goal? Past months keep their goal.";
    - buttons "Cancel", "Remove", "Removing…".
  - **Errors:**
    - "Amount must be more than $0.00", "Use at most 2 decimal places", "Amount is too large", "Amount must be a number";
    - "Enter a length from 1 to 120 months";
    - "Add your starting balance before setting a savings goal" (409);
    - "You don't have a savings goal" (404).
- **One pop-up on screen at a time.** The page behind is `inert` while any pop-up is open. Reuse `Modal`, `parseAmountInput`, `formatMoney`, `monthLabel`, `apiClient`, and the red `.delete-danger` button style.
- **Colours:** green `#2e8b57` for under budget, red `#c0392b` for over budget, muted `#5b6877` for on target. The status text says the direction on its own; the colour is extra.
- **Running tests:**
  - backend: `./mvnw.cmd -B test` (from `backend/`);
  - frontend: `CI=true npx react-scripts test --watchAll=false` (from `frontend/`), plus `npm run build`, which must compile with no warnings.
- **Scope:** stay within the spec. Nothing for other months, no Loan Estimator, no stretch goals.

## Review Focus

1. **The last day of a short month** (February 28, or 29 in a leap year). Expected: the target equals base + the full goal, because *d* = *D* in any month length. Pinned by Task 1 `targetOnLastDayOfFebruaryIsBasePlusFullGoal`.
2. **A goal whose last month is the current month.** Expected: it still shows this month, and is gone on the 1st of next month. Pinned by Task 1 `goalShowsThroughItsLastMonthThenEnds`.
3. **A negative starting budget** (the user had overspent before the month). Expected: the formula still works, and "over/under" uses the signed numbers correctly. Pinned by Task 1 `negativeBaseStillGivesTheRightResult`.
4. **Rounding.** A goal that doesn't divide evenly (100.00 on day 1 of 31 → 3.2258…). Expected: target 3.23 more than base, with the difference taken from the rounded target, so the screen's numbers add up. Pinned by Task 1 `targetRoundsHalfUpAndDifferenceUsesTheRoundedTarget`.
5. **Odd length input** (`"1.5"`, `"12.0"`, `" 12 "`, `"0"`, `"121"`, `"abc"`, `"1e2"`). Expected:
   - backend: whole numbers 1–120 only, where `12.0` counts as 12;
   - frontend: digits only after trimming, 1–120.

   Pinned by Task 2 `rejectsBadGoals` / `acceptsWholeNumberWrittenWithDecimalZero`, and Task 3 `parseMonthsInput` tests.

---

## File Structure

**Backend (`backend/`, package `com.mockbank.budget`)**

| File | Change |
|---|---|
| `src/main/.../domain/SavingsGoal.java` | create: entity, with `lastMonth()` and `runsOn(LocalDate)` |
| `src/main/.../repository/SavingsGoalRepository.java` | create |
| `src/main/.../service/SavingsGoalService.java` | create: summary, set, remove |
| `src/main/.../service/SavingsGoalSummary.java`, `GoalStatus.java` | create: JSON block and status enum |
| `src/main/.../service/NoStartingBalanceException.java`, `SavingsGoalNotFoundException.java` | create |
| `src/main/.../service/AccountSummary.java`, `AccountService.java` | add `savingsGoal` |
| `src/main/.../controller/SavingsGoalController.java`, `NewSavingsGoalRequest.java` | create |
| `src/main/.../controller/ApiExceptionHandler.java` | 409, 404, `monthlyAmount`/`months` fields |
| `database/setup.sql`, `database/migrations/002-savings-goals.sql`, `database/seed-demo-data.sql` | table, migration, demo goal |
| `src/test/.../SavingsGoalServiceTest.java` (new), `SavingsGoalApiTest.java` (new), existing tests' `setUp` | tests |

**Frontend (`frontend/src/`)**

| File | Change |
|---|---|
| `services/savingsGoalService.js` (+ test) | `setSavingsGoal`, `removeSavingsGoal` |
| `utils/calendarDates.js` (+ test) | `parseMonthsInput`, `formatYearMonth` |
| `components/SavingsGoalDialog.js` + `.css` + `.test.js` | create |
| `components/RemoveGoalDialog.js` + `.test.js` | create |
| `components/SavingsGoalBox.js` + `.css` + `.test.js` | create |
| `pages/MonthlyCalendar/MonthlyCalendarPage.js` (+ `.css`) | box + pop-up wiring |
| `App.test.js` | flow tests |

---

### Task 1: Backend: goal storage and today's target in `/api/me`

**Files:**
- Create: `SavingsGoal.java`, `SavingsGoalRepository.java`, `SavingsGoalService.java`, `SavingsGoalSummary.java`, `GoalStatus.java`
- Modify: `AccountSummary.java`, `AccountService.java`
- Modify: `database/setup.sql`, add `database/migrations/002-savings-goals.sql`, modify `database/seed-demo-data.sql`
- Test: new `backend/src/test/java/com/mockbank/budget/SavingsGoalServiceTest.java`. In `AdjustmentApiTest`, `AuthApiTest` and `BalanceServiceTest`, `setUp` must call `goals.deleteAll()` **before** `users.deleteAll()`: the goal table references users and H2 has no cascade.

**Interfaces:**
- Consumes: `BalanceService.balanceAsOf`. If it isn't public, add `public BigDecimal balanceAsOf(Long userId, LocalDate date)` that returns 0.00 for none, and make `currentBalance` call it. Also consumes `Clock` and `User`.
- Produces:
  - `@Entity SavingsGoal(User user, BigDecimal monthlyAmount, LocalDate startDate, int months)`, with getters, `setStoppedOn(LocalDate)`, `YearMonth lastMonth()`, and `boolean runsOn(LocalDate day)` (the "goal for today" rule);
  - `SavingsGoalRepository extends JpaRepository<SavingsGoal, Long>`, with `List<SavingsGoal> findByUserIdAndStoppedOnIsNull(Long userId)` and `List<SavingsGoal> findByUserIdOrderByIdAsc(Long userId)`;
  - `enum GoalStatus { ON_TARGET, UNDER_BUDGET, OVER_BUDGET }`;
  - `record SavingsGoalSummary(@JsonFormat(STRING) BigDecimal monthlyAmount, int months, LocalDate startDate, YearMonth lastMonth, @JsonFormat(STRING) BigDecimal target, @JsonFormat(STRING) BigDecimal difference, GoalStatus status)`, whose JSON is `startDate: "2026-12-09"`, `lastMonth: "2027-11"`;
  - `SavingsGoalService`:
    - `Optional<SavingsGoal> goalFor(Long userId, LocalDate day)`;
    - `Optional<SavingsGoalSummary> summaryFor(Long userId)` (today from the `Clock`);
    - `Optional<SavingsGoalSummary> summaryFor(Long userId, LocalDate today)`, public for tests;
  - `AccountSummary` gains a last component `SavingsGoalSummary savingsGoal`, which is `null` when there's none.

- [ ] **Step 1: Write the failing tests** in `SavingsGoalServiceTest`.
  - Set-up: `@SpringBootTest @Import(FixedClockConfig.class) @Transactional`. `setUp` deletes goals, adjustments and users, then saves user "alice".
  - Helpers: `add(date, amount, type)` as in `BalanceServiceTest`; `goal(startDate, amount, months)` saves a `SavingsGoal` and returns it.
  - Tests, with expected values:
    - `noGoalGivesNoSummary`: `summaryFor(alice)` is empty.
    - `normalMonthUsesBalanceBeforeTheFirst`:
      - entries: 2026-11-20 +500 INCOME, 2026-12-03 −40 EXPENSE;
      - goal 2026-11-05, 310.00, 12 months;
      - result: target **580.00** (500 + 310 × 8/31), actual 460.00, difference **120.00**, `OVER_BUDGET`, lastMonth `2027-10`.
    - `readmeExample`: `summaryFor(alice, 2026-11-10)` with entry 2026-10-15 +500, goal 2026-10-01 300.00 × 3, and entry 2026-11-02 +100 → target **600.00**, actual 600.00, `ON_TARGET`, difference `0.00`.
    - `goalStartedOnTheFirstUsesTheNormalRule`: entry 2026-12-01 +1000 INCOME; goal 2026-12-01 310.00 × 12 → target **80.00** (0 + 310 × 8/31), actual 1000.00, `UNDER_BUDGET` 920.00.
    - `firstMonthStartsFromTheBalanceOnTheDayItWasSet`: entries 2026-12-01 +1000, 2026-12-05 −200; goal 2026-12-03 310.00 × 12 → target **1050.00** (1000 + 310 × 5/31), actual 800.00, `OVER_BUDGET` 250.00.
    - `goalSetTodayIsOnTarget`: entry 2026-12-08 +700; goal 2026-12-08 → target 700.00, `ON_TARGET`.
    - `futureEntriesAreIgnored`: as `normalMonthUsesBalanceBeforeTheFirst`, plus 2026-12-09 +5000 → same target and actual.
    - `goalShowsThroughItsLastMonthThenEnds`: goal 2026-10-01 × 3 (last month 2026-12): present for 2026-12-31, empty for 2027-01-01.
    - `stoppedGoalIsNotShown`: goal with `stoppedOn` 2026-12-08 → empty.
    - `lastMonthCrossesTheYear`: goal 2026-12-08 × 12 → `lastMonth` = `YearMonth.of(2027, 11)`.
    - `targetOnLastDayOfFebruaryIsBasePlusFullGoal`:
      - entry 2027-01-10 +100, goal 2027-01-01 × 6 at 50.00, `summaryFor(alice, 2027-02-28)` → target **150.00**;
      - in leap year 2028: goal 2028-01-01, entry 2028-01-10 +100, date 2028-02-29 → 150.00.
    - `negativeBaseStillGivesTheRightResult`: entry 2026-11-10 −100 EXPENSE (no income), goal 2026-11-01 310.00 × 12 → target **−20.00**, actual −100.00, `OVER_BUDGET` 80.00.
    - `targetRoundsHalfUpAndDifferenceUsesTheRoundedTarget`: entry 2026-11-10 +10, goal 2026-11-01 100.00 × 12, `summaryFor(alice, 2026-12-01)` → target **13.23** (10 + 3.2258…), actual 10.00, `OVER_BUDGET` 3.23.
    - `anotherUsersGoalIsIgnored`: bob's goal → alice's summary is empty.
  - Also in `AuthApiTest` and `AdjustmentApiTest`: `/api/me` for a user with no goal has `$.savingsGoal` null (`jsonPath("$.savingsGoal").value(nullValue())`).

- [ ] **Step 2: Run and watch them fail.**
  Run: `./mvnw.cmd -B test -Dtest=SavingsGoalServiceTest` (from `backend/`).
  Expected: compilation fails (no `SavingsGoal`).

- [ ] **Step 3: Implement.**
  - **Entity columns:** as in the spec's SQL (`monthly_amount` `precision=12, scale=2`; `stopped_on` nullable); `user` is `@ManyToOne(fetch = LAZY, optional = false)`.
  - **The formula:** `goal × days` divided by *D* at scale 10 HALF_UP, add the base, then `setScale(2, HALF_UP)`.
  - **Base:** `balanceAsOf(firstOfMonth.minusDays(1))` for the normal rule, `balanceAsOf(startDate)` for the first-month rule.
  - **`AccountService.summary`:** passes `savingsGoalService.summaryFor(user.getId()).orElse(null)`.
  - **SQL:**
    - `setup.sql` and `002-savings-goals.sql` get the spec's `CREATE TABLE IF NOT EXISTS savings_goals`. 002 has a header like 001's: what it does, the PowerShell and bash run lines, "run once".
    - `seed-demo-data.sql` adds the demo goal (300.00, 12 months, start = 1st of the current month) for demouser only when no row has `stopped_on IS NULL AND start_date <= CURDATE() AND DATE_ADD(start_date, INTERVAL months - 1 MONTH) >= DATE_FORMAT(CURDATE(), '%Y-%m-01')`.
    - The SQL is checked against MySQL in Task 6.

- [ ] **Step 4: Run the whole backend suite.**
  Run: `./mvnw.cmd -B test`.
  Expected: BUILD SUCCESS; the previous 71 tests plus the new ones pass.

- [ ] **Step 5: Commit.**
  `git commit -m "Store savings goals and add today's target to /api/me"`.

---

### Task 2: Backend: `POST` and `DELETE /api/savings-goal`

**Files:**
- Create: `controller/SavingsGoalController.java`, `controller/NewSavingsGoalRequest.java`, `service/NoStartingBalanceException.java`, `service/SavingsGoalNotFoundException.java`
- Modify: `SavingsGoalService.java`, `ApiExceptionHandler.java`
- Test: new `backend/src/test/java/com/mockbank/budget/SavingsGoalApiTest.java`. Use the same set-up style as `AdjustmentApiTest`: `testSession` for a user with **no** entries; `demoSession` for a user with entries; delete goals before users.

**Interfaces:**
- Consumes: Task 1's entity, repository and `summaryFor`; `BalanceService.hasAdjustments`.
- Produces:
  - `record NewSavingsGoalRequest(BigDecimal monthlyAmount, BigDecimal months)`. `months` is a `BigDecimal` so that `1.5` is rejected rather than silently truncated by Jackson.
  - `SavingsGoalSummary SavingsGoalService.setGoal(User user, BigDecimal monthlyAmount, BigDecimal months)`, `@Transactional`.
    - Order: check the amount, then the months, then whether entries exist (409); then stop any running goal (`stoppedOn = today`), then save the new one starting today.
    - It returns the new summary.
  - `void SavingsGoalService.removeGoal(User user)`, `@Transactional`. It throws `SavingsGoalNotFoundException` when there's no goal for today.
  - `POST /api/savings-goal` → 201 + summary JSON; `DELETE /api/savings-goal` → 204.
  - Handler:
    - `NoStartingBalanceException` → 409;
    - `SavingsGoalNotFoundException` → 404;
    - unreadable field `monthlyAmount` → "Amount must be a number";
    - unreadable `months` → "Enter a length from 1 to 120 months".

- [ ] **Step 1: Write the failing tests** in `SavingsGoalApiTest`. Helpers: `postGoal(session, json)` and `deleteGoal(session)`, both `.with(csrf())`.
  - `setGoalReturnsTheSummaryAndShowsInMe`: demo `{"monthlyAmount":"300","months":12}` → 201, `$.monthlyAmount` "300.00", `$.months` 12, `$.startDate` "2026-12-08", `$.lastMonth` "2027-11", `$.status` "ON_TARGET", `$.difference` "0.00". Then `/api/me` has `$.savingsGoal.target` equal to `$.balance`.
  - `settingAGoalNeedsAStartingBalance`: test user → 409 with the exact message; no goal rows.
  - `replacingStopsTheOldGoalAndKeepsItsRow`: set 300 × 12, then 150 × 6 → `/api/me` shows 150.00; `goals.findByUserIdOrderByIdAsc` has 2 rows; the first keeps 300.00 / 12 with `stoppedOn` 2026-12-08, and the second has null `stoppedOn`.
  - `removeStopsTheGoal`: set, then DELETE → 204; `/api/me` `$.savingsGoal` null; the row still exists with `stoppedOn` = today; a second DELETE → 404 "You don't have a savings goal".
  - `rejectsBadGoals`, parameterized as `json | message`:
    - missing amount → "Amount must be more than $0.00";
    - `"0"` → "Amount must be more than $0.00";
    - `"-5"` → "Amount must be more than $0.00";
    - `"1.234"` → "Use at most 2 decimal places";
    - `"10000000000.00"` → "Amount is too large";
    - missing months → "Enter a length from 1 to 120 months";
    - `0` → "Enter a length from 1 to 120 months";
    - `121` → "Enter a length from 1 to 120 months";
    - `1.5` → "Enter a length from 1 to 120 months";
    - `"abc"` → "Enter a length from 1 to 120 months";
    - amount `"abc"` → "Amount must be a number".
  - `acceptsWholeNumberWrittenWithDecimalZero`: `"months":12.0` → 201 and `$.months` 12.
  - `anotherUsersGoalIsUntouched`: demo sets a goal; the test user (after a starting balance) sends DELETE → 404, and demo's goal still shows.
  - `goalRequestsWithoutSessionAre401` and `goalRequestsWithoutCsrfAre403AndChangeNothing` (both POST and DELETE).

- [ ] **Step 2: Run and watch them fail.**
  Run: `./mvnw.cmd -B test -Dtest=SavingsGoalApiTest`.
  Expected: the 201/409/404/400 tests FAIL (no endpoint). The 401/403 tests may already pass, because Spring Security rejects those first; keep them as guards.

- [ ] **Step 3: Implement.** Reuse `BalanceService`'s amount check: make `checkAmount` usable from the goal service, or move it into a small shared helper. The months check: not null, `stripTrailingZeros().scale() <= 0`, and 1 ≤ months ≤ 120.

- [ ] **Step 4: Run the whole backend suite.**
  Run: `./mvnw.cmd -B test`. Expected: BUILD SUCCESS.

- [ ] **Step 5: Commit.**
  `git commit -m "Add endpoints to set, replace and remove a savings goal"`.

---

### Task 3: Frontend: goal service calls, input helpers and `SavingsGoalDialog`

**Files:**
- Create: `services/savingsGoalService.js` (+ `.test.js`), `components/SavingsGoalDialog.js`, `.css`, `.test.js`
- Modify: `utils/calendarDates.js` (+ `calendarDates.test.js`)

**Interfaces:**
- Consumes: `apiRequest`, `parseAmountInput`, `formatMoney`, `monthLabel`, `Modal`, `ApiError`.
- Produces:
  - `setSavingsGoal({ monthlyAmount, months })` → `apiRequest('/api/savings-goal', { method: 'POST', body })`;
  - `removeSavingsGoal()` → `apiRequest('/api/savings-goal', { method: 'DELETE' })`;
  - `parseMonthsInput(text) → { value: number } | { error: 'Enter a length from 1 to 120 months' }`: trimmed, digits only, 1–120;
  - `formatYearMonth('2027-11') → 'November 2027'`, which reuses `monthLabel`;
  - `SavingsGoalDialog({ currentGoal, onSaved, onClose, onSessionExpired })`. `currentGoal` is `null` or the `savingsGoal` object.

- [ ] **Step 1: Write the failing tests.**
  - **`calendarDates.test.js`:**
    - `parseMonthsInput` accepts `'1'`, `' 12 '`, `'120'`, `'012'` (→ 12);
    - it rejects `''`, `'0'`, `'121'`, `'1.5'`, `'12.0'`, `'abc'`, `'1e2'`, `'-3'`;
    - `formatYearMonth('2027-11')` is `'November 2027'`.
  - **`savingsGoalService.test.js`:** the two calls send what the Interfaces block says.
  - **`SavingsGoalDialog.test.js`** (mock `../services/savingsGoalService`):
    1. `'opens titled Set savings goal with nothing filled and the cursor in Amount per month'`;
    2. `'Change savings goal shows the current goal line'`: the exact current-goal sentence, with `currentGoal = { monthlyAmount: '300.00', lastMonth: '2027-11', … }`;
    3. `'Save with nothing filled shows both field errors and sends nothing'`: "Enter an amount" and "Enter a length from 1 to 120 months";
    4. `'shows the total only when both fields are valid'`: no total line at first; after 300 and 12, the line is "$300.00 a month for 12 months = $3,600.00 in total"; after the length becomes 0 it's gone again;
    5. `'total is exact to the cent'`: 0.10 × 3 → "$0.10 a month for 3 months = $0.30 in total";
    6. `'Save sends the cleaned values, then calls onSaved'`: `setSavingsGoal` called with `{ monthlyAmount: '300.00', months: 12 }`;
    7. `'sends one request even if Save is pressed twice'` (submit the form twice);
    8. `'while saving, both buttons are disabled and Esc is ignored'`;
    9. `'a 401 calls onSessionExpired'`;
    10. `'a 409 or other error shows the message in an alert and stays open'`;
    11. `'Cancel, Esc and × call onClose'`.

- [ ] **Step 2: Run and watch them fail.**
  Run: `CI=true npx react-scripts test --watchAll=false src/utils src/services/savingsGoalService.test.js src/components/SavingsGoalDialog.test.js`.
  Expected: FAIL (missing exports or module).

- [ ] **Step 3: Implement.**
  - The form follows `AddAdjustmentDialog`'s field and error pattern: `aria-describedby` errors, focus on the first field with a problem, and `noValidate`.
  - The total uses whole-cent arithmetic from `parseAmountInput`'s `value` string (e.g. `"300.00"` → 30000 cents), never floating-point dollars.

- [ ] **Step 4: Run the frontend suite.**
  Run: `CI=true npx react-scripts test --watchAll=false`. Expected: all pass.

- [ ] **Step 5: Commit.**
  `git commit -m "Add the savings goal pop-up and its service calls"`.

---

### Task 4: Frontend: `RemoveGoalDialog`

**Files:**
- Create: `components/RemoveGoalDialog.js`, `RemoveGoalDialog.test.js`. It reuses `DeleteAdjustmentDialog.css`'s `.delete-danger` by importing that file.

**Interfaces:**
- Consumes: `removeSavingsGoal` (Task 3), `Modal`, `ApiError`.
- Produces: `RemoveGoalDialog({ onRemoved, onClose, onSessionExpired })`.

- [ ] **Step 1: Write the failing tests:**
  1. `'shows the title, the text, and Cancel and Remove'`; the Remove button has the `delete-danger` class.
  2. `'Remove calls removeSavingsGoal then onRemoved'`.
  3. `'a 404 also counts as removed'`.
  4. `'while removing, the button reads Removing…, both are disabled, and Esc and × are ignored'`.
  5. `'sends one request even if Remove is clicked twice'`: both clicks are fired before the promise settles; the handler is guarded by a ref.
  6. `'a 401 calls onSessionExpired'`.
  7. `'other errors show an alert and stay open'`.
  8. `'Cancel, Esc and × call onClose'`.

- [ ] **Step 2: Run and watch them fail.**
  Run: `CI=true npx react-scripts test --watchAll=false src/components/RemoveGoalDialog.test.js`.
  Expected: FAIL, "Cannot find module".

- [ ] **Step 3: Implement.** Focus starts on **Cancel** (`data-autofocus`), so a stray Enter doesn't remove.

- [ ] **Step 4: Run the frontend suite.** Expected: all pass.

- [ ] **Step 5: Commit.**
  `git commit -m "Add the remove savings goal pop-up"`.

---

### Task 5: Frontend: the panel's goal box and page wiring

**Files:**
- Create: `components/SavingsGoalBox.js`, `.css`, `.test.js`
- Modify: `pages/MonthlyCalendar/MonthlyCalendarPage.js` (+ `.css` if needed); `App.test.js`

**Interfaces:**
- Consumes:
  - `me.savingsGoal`, where `undefined` is treated as `null` because older test fixtures lack it;
  - `me.hasAdjustments`;
  - `SavingsGoalDialog`, `RemoveGoalDialog`, `formatMoney`, `formatYearMonth`, `onMeChanged`, `onSessionExpired`.
- Produces:
  - `SavingsGoalBox({ savingsGoal, hasAdjustments, onSet, onRemove })`. `onSet` serves both "Set savings goal" and "Change goal".
  - Page state `goalPopup: null | 'set' | 'remove'`, included in `popupOpen`.

- [ ] **Step 1: Write the failing tests.**
  - **`SavingsGoalBox.test.js`:**
    1. `'no goal and entries: No savings goal and a Set savings goal button that calls onSet'`.
    2. `'no goal and no entries: the starting-balance message and no button'`.
    3. `'a goal shows its amount, through month, and target'`: "Savings goal: $300.00 a month", "through November 2027", "Target for today", "$1,590.00".
    4. `test.each` over the statuses:
       - `UNDER_BUDGET` / "73.60" → "$73.60 under budget" with class `goal-status--under`;
       - `OVER_BUDGET` → "$73.60 over budget" with `goal-status--over`;
       - `ON_TARGET` / "0.00" → "On target" with `goal-status--on`.
    5. `'Change goal calls onSet and Remove goal calls onRemove'`.
    6. `'a running goal still shows when there are no entries'`: `hasAdjustments` false with a goal → the goal is shown and the starting-balance message is not.
  - **`App.test.js`:**
    1. `'setting a goal from the panel saves it and the refreshed balance shows the box'`:
       - Setup: `getMe` gives `demoUser`, then `{ ...demoUser, savingsGoal: goal }`.
       - Steps: click "Set savings goal", fill 300 and 12, Save.
       - Expect: `setSavingsGoal` called; no dialog; "Target for today" shown.
    2. `'removing the goal returns the box to No savings goal'`.
    3. `'adding an entry refreshes the goal box'`: the second `getMe` gives a different status, and the box shows it after Confirm.
    4. `'while a goal pop-up is open the page behind it is inert'`.

    Mock `./services/savingsGoalService` in `App.test.js`.

- [ ] **Step 2: Run and watch them fail.**
  Run: `CI=true npx react-scripts test --watchAll=false src/components/SavingsGoalBox.test.js src/App.test.js`.
  Expected: FAIL (missing module; no "Set savings goal" button).

- [ ] **Step 3: Implement.**
  - The box sits in the panel after `.calendar-add-row` and before Log out.
  - Change goal opens `SavingsGoalDialog` with `currentGoal = me.savingsGoal`.
  - Saving or removing calls `onMeChanged()` and closes.
  - Phones (below 768px): the box spans the panel width under the add button. No overlap and no sideways scroll; checked in Task 6.
  - Update the page's top comment, which lists the pop-ups.

- [ ] **Step 4: Run the full frontend suite and the build.** Expected: all pass; "Compiled successfully" with no warnings.

- [ ] **Step 5: Commit.**
  `git commit -m "Show the savings goal, today's target and over/under budget in the panel"`.

---

### Task 6: Database update and end-to-end check against MySQL

**Files:** none in the repo, unless a SQL fix is needed; then commit it. The browser script lives in the session scratchpad.

**Interfaces:**
- Consumes: the user's MySQL `budget_app`, the running backend and dev server, and headless Edge via CDP (as in earlier rounds).
- Produces: a pass/fail list and screenshots.

- [ ] **Step 1: Prepare.**
  - Check ports 3000/8080 and the MySQL service. **Ask before stopping the user's servers.**
  - Starting MySQL needs elevation.
  - **Ask the user before running `002-savings-goals.sql` and `seed-demo-data.sql` on their database.** Pipe the files to `mysql.exe` with the password read from the config file, never printed.
  - Before starting the dev server, check `require('address').ip()`. If it's a 169.254.x address, **ask the user** how to proceed.

- [ ] **Step 2: Write `goal-e2e.mjs` and run it.** Use testuser, giving them a starting balance through the pop-up if they have none. Checks:
  1. With no entries, the box shows the starting-balance message. After the starting balance, "No savings goal" and "Set savings goal" appear.
  2. Setting 300 × 12 shows "On target", the target equal to the balance, and "through <month+11>".
  3. Adding an expense dated today shows "$X over budget" in red, where X is the expense.
  4. Change goal: the current-goal line shows; set 150 × 6 → "through <month+5>", and on target again.
  5. Remove goal → "No savings goal".
  6. demouser (after the seed) shows a normal-month target: base + 300 × d/D, checked against the entries.
  7. A 390px phone layout screenshot: no overlap, no sideways scroll.

- [ ] **Step 3: Clean up.**
  - Delete testuser's E2E entries and goals, with the user's OK for their data.
  - Stop only the servers this task started, and ask about MySQL.
