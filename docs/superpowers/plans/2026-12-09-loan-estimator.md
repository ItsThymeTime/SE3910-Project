# Personal Loan Estimator Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the README's Personal Loan Estimator as a second folder tab beside the calendar, with a backend that works out the monthly payment, this month's savings (leaving out a flagged starting balance) and advice against the savings goal.

**Architecture:** A `starting_balance` flag on entries plus a `users.awaiting_starting_balance` marker decide which income is the starting balance (`BalanceService`). A pure `LoanMath` class works out the payment and the advice; `LoanEstimateService` feeds it this month's savings and today's goal; `POST /api/loan-estimate` returns it. On the frontend, `MonthlyCalendarPage` gains `CalendarTabs` and keeps both tab panels mounted (hidden when not selected) so the calendar month and the estimator's inputs survive switching; `LoanEstimatorPage` validates, calls the endpoint and shows the result.

**Tech Stack:** Java 17, Spring Boot 3.5.16, JPA (H2 create-drop in tests, MySQL `budget_app` with `ddl-auto=validate`), JUnit 5 + MockMvc; React 19 (CRA), Jest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-09-loan-estimator-design.md`

## Global Constraints

- No new libraries (backend or frontend); no React Router.
- Money travels as strings (`@JsonFormat(shape = STRING)` on `BigDecimal`), and all money maths is `BigDecimal` on the backend. The browser does no arithmetic on money.
- Today comes from the injected `Clock`; tests use `FixedClockConfig.TODAY` = 2026-12-08.
- The user always comes from the session (`accountService.requireUser(principal.getName())`).
- Money in messages: `$1,234.56`; negatives `-$1,234.56` (ASCII hyphen, like the frontend's `formatMoney`).
- Colours: good `#006648`, warning `#b3261e` (the goal box's).
- Schema changes ship only as `backend/database/migrations/004-starting-balance-flag.sql` plus `setup.sql` and `seed-demo-data.sql`; any UPDATE without a key in its WHERE is wrapped in the save/restore of `sql_safe_updates` used by 001 and 003.
- Running SQL on the user's `budget_app`, starting MySQL, starting servers or stopping the user's servers needs the user's OK first (Task 6).
- Many files are CRLF: edit with the Edit tool; don't rewrite line endings.
- Backend tests: `./mvnw.cmd clean test` from `backend/` (plain `test` can pick up stale classes compiled by VS Code). Frontend tests: `CI=true npx react-scripts test --watchAll=false` from `frontend/`.

## Review Focus

- **A stale estimate answer landing after the inputs changed** (user edits a field while a Calculate or a /api/me-triggered recalculation is in flight): the late answer must not appear beside the new inputs. Test in Task 4.
- **The $0 check after a delete uses the current balance (entries dated today or earlier), not all entries**: deleting down to $0 today while a future-dated entry exists must still set the marker; deleting so that only future-dated income remains is "$0 today" too. Tests in Task 1.
- **Exact-cent payments must not gain a cent from rounding up** (e.g. $1,200 over 1 month at 12% is exactly $1,212.00; $1,200 over 12 months at 0% is $100.00). Tests in Task 2.
- **Advice boundaries**: A = G exactly meets the goal; S = G exactly is "not already below"; S = 0 with no goal and a payment is "drops below zero", not "already below zero"; A = 0 is not below zero. Tests in Task 2.
- **Switching tabs keeps state**: the calendar returns to the month being viewed, and the estimator keeps its inputs and result; logging out clears them. Tests in Task 5.

---

### Task 1: Starting-balance flag (entity, rules, scripts)

**Files:**
- Modify: `backend/src/main/java/com/mockbank/budget/domain/BalanceAdjustment.java`, `domain/User.java`
- Modify: `backend/src/main/java/com/mockbank/budget/repository/BalanceAdjustmentRepository.java`
- Modify: `backend/src/main/java/com/mockbank/budget/service/BalanceService.java`
- Create: `backend/database/migrations/004-starting-balance-flag.sql`
- Modify: `backend/database/setup.sql`, `backend/database/seed-demo-data.sql`, `backend/database/migrations/002-savings-goals.sql` header only if it lists the order of scripts to run (mention 004 the same way 003 is mentioned)
- Test: `backend/src/test/java/com/mockbank/budget/BalanceServiceTest.java`

**Interfaces:**
- Produces: `BalanceAdjustment.isStartingBalance()`, `BalanceAdjustment.markStartingBalance()`; `User.isAwaitingStartingBalance()`, `User.setAwaitingStartingBalance(boolean)` (a new `User` starts `true`); repository `int clearStartingBalance(Long userId)` (`@Modifying` JPQL update setting every flagged entry of the user to false).
- Columns: `balance_adjustments.starting_balance` (`@Column(name = "starting_balance", nullable = false)`, default false in Java), `users.awaiting_starting_balance` (`@Column(name = "awaiting_starting_balance", nullable = false)`).
- `BalanceService` gains a `UserRepository` constructor parameter so it can save the marker.

- [ ] **Step 1: Write the failing tests** in `BalanceServiceTest` (entries added through the service unless the test says otherwise):
  - `startingBalancePopupEntryIsFlagged`: `addStartingBalance(user, 500.00)` → saved entry `isStartingBalance()` true; reloaded user `isAwaitingStartingBalance()` false.
  - `firstIncomeIsFlaggedWhateverItsDescription`: new user, `addAdjustment(... INCOME, planned=true, "Paycheck")` dated 2026-12-20 → flagged; marker off.
  - `expenseFirstThenIncome`: expense 50.00 then income 1200.00 → expense not flagged, income flagged.
  - `secondIncomeIsNotFlagged`: two incomes → only the first flagged.
  - `deletingTheFlaggedEntryDoesNotMoveTheFlag`: income 500 (flagged), income 200, expense 100 (all dated ≤ today); delete the 500 → no entry flagged; marker stays off (balance 100.00); a new income is not flagged.
  - `deleteThatLeavesTodaysBalanceAtZeroTurnsTheMarkerOn`: income 500 (flagged), income 200, expense 200, all dated ≤ today; delete the 500 → balance 0.00 → marker on; next income 300 is flagged and is the only flagged entry.
  - `zeroTodayCountsEvenWithFutureEntries`: income 500 (flagged, today), income 900 dated 2026-12-20; delete the 500 → current balance 0.00 → marker on.
  - `spendingDownToZeroDoesNotTurnTheMarkerOn`: income 500 (flagged), expense 500 → marker stays off; next income not flagged.
  - `newFlagClearsTheOldOne`: income 500 (flagged), expense 500, income 100, then delete the 100 → balance 0.00 → marker on; next income 50 flagged and the 500 entry is no longer flagged.
  - `deleteThatLeavesANonZeroBalanceKeepsTheMarkerOff`.

- [ ] **Step 2: Run them to see them fail**

Run: `./mvnw.cmd clean test -Dtest=BalanceServiceTest` (from `backend/`)
Expected: compilation failure (`isStartingBalance`, `isAwaitingStartingBalance` don't exist).

- [ ] **Step 3: Implement the fields, the repository update and the rules in `BalanceService`**

Rules, in the same transaction as the save or delete:
- `addStartingBalance`: clear the user's flags, save the entry with `markStartingBalance()`, set the marker false, save the user.
- `addAdjustment`: if `type == INCOME` and the user's marker is on, do the same; otherwise save as now.
- `deleteAdjustment`: after deleting, if `currentBalance(user.getId())` compares equal to 0.00, set the marker true and save the user. (The JPQL sum flushes the delete first under Hibernate's AUTO flush.)
- Load the user's marker from `UserRepository` by id rather than trusting the passed-in `User`'s field, so a detached or stale `User` can't hand out a second flag.

- [ ] **Step 4: Run the tests to see them pass**

Run: `./mvnw.cmd clean test -Dtest=BalanceServiceTest`
Expected: PASS.

- [ ] **Step 5: Write the SQL scripts**
  - `004-starting-balance-flag.sql`, in the style of 003 (header with how to run it from `backend/`):
    - a **preview** comment block at the top with a read-only `SELECT` listing, per user, the entry 004 will flag: `username`, `id`, `adjustment_date`, `amount`, `description` of the INCOME row with the lowest id; with a note to run it first and check that each row is that user's real starting balance;
    - `ALTER TABLE balance_adjustments ADD COLUMN starting_balance BOOLEAN NOT NULL DEFAULT FALSE AFTER description;`
    - `ALTER TABLE users ADD COLUMN awaiting_starting_balance BOOLEAN NOT NULL DEFAULT TRUE AFTER last_name;`
    - inside the `sql_safe_updates` save/restore: flag each user's lowest-id INCOME row; set `awaiting_starting_balance = FALSE` for every user with at least one INCOME row. (MySQL can't UPDATE a table it selects from in a subquery: use a derived table, e.g. `JOIN (SELECT MIN(id) AS id FROM balance_adjustments WHERE type = 'INCOME' GROUP BY user_id) f ON f.id = b.id`.)
    - Both columns keep their defaults (unlike 003): a user added by SQL should start waiting, and entries added by SQL aren't starting balances.
  - `setup.sql`: both columns in the `CREATE TABLE`s, with the same defaults and a short comment each.
  - `seed-demo-data.sql`: the sample rows get a `starting_balance` value (TRUE only for "Starting balance"); after inserting them, `UPDATE users SET awaiting_starting_balance = FALSE WHERE username = 'demouser'` (username is UNIQUE, so safe-update mode accepts it); header says to run every migration, 004 included, first.

- [ ] **Step 6: Run the whole backend suite**

Run: `./mvnw.cmd clean test`
Expected: all tests pass (112 before this task, plus the new ones).

- [ ] **Step 7: Commit**

```bash
git add backend
git commit -m "Flag each user's starting balance and hand it out again after a delete leaves the balance at \$0"
```

---

### Task 2: Payment and advice maths (`LoanMath`)

**Files:**
- Create: `backend/src/main/java/com/mockbank/budget/service/LoanMath.java`, `service/LoanAdvice.java`, `service/AdviceLevel.java`
- Test: `backend/src/test/java/com/mockbank/budget/LoanMathTest.java` (plain JUnit, no Spring)

**Interfaces:**
- Produces:
  - `enum AdviceLevel { GOOD, WARNING }`
  - `enum LoanAdvice { MEETS_GOAL, BELOW_GOAL, BELOW_ZERO, ALREADY_BELOW_GOAL, ALREADY_BELOW_GOAL_NOW_BELOW_ZERO, ALREADY_BELOW_ZERO, STILL_SAVING, NO_GOAL_BELOW_ZERO; AdviceLevel level() }` (`MEETS_GOAL` and `STILL_SAVING` are `GOOD`).
  - `public static BigDecimal LoanMath.monthlyPayment(BigDecimal loanAmount, int termMonths, BigDecimal interestRate)`
  - `public static LoanAdvice LoanMath.advice(BigDecimal savings, BigDecimal payment, BigDecimal goalOrNull)`
  - `public static String LoanMath.message(LoanAdvice advice, BigDecimal savings, BigDecimal payment, BigDecimal goalOrNull)`
  - `static String LoanMath.money(BigDecimal amount)` → `"$1,234.56"` / `"-$1,234.56"` (`Locale.US`, 2 decimals).

- [ ] **Step 1: Write the failing tests**
  - `monthlyPayment` (parameterized, amount/months/rate → payment): `5000.00/36/7.5 → 155.54`, `10000.00/60/5 → 188.72`, `2500.00/24/7.125 → 112.08`, `1000000.00/360/100 → 83333.34`, `1200.00/12/0 → 100.00`, `1000.00/7/0 → 142.86`, `1.00/360/0 → 0.01`, `0.01/360/0 → 0.01`, `1000000.00/1/0 → 1000000.00`, `1200.00/1/12 → 1212.00` (exactly-a-cent case with interest). Every result has scale 2.
  - `advice` + `message` (parameterized: S, P, G or empty → code, exact message):
    - `843.60, 155.54, 300.00 → MEETS_GOAL`, "You'd still meet your savings goal. You'd save $688.06 this month, $388.06 more than your $300.00 goal."
    - `455.54, 155.54, 300.00 → MEETS_GOAL` (A = G), "... You'd save $300.00 this month, $0.00 more than your $300.00 goal."
    - `400.00, 155.54, 300.00 → BELOW_GOAL`, "This loan would drop your savings this month to $244.46, $55.54 below your $300.00 savings goal."
    - `300.00, 300.00, 300.00 → BELOW_GOAL` (S = G, A = 0), "This loan would drop your savings this month to $0.00, $300.00 below your $300.00 savings goal."
    - `400.00, 500.00, 300.00 → BELOW_ZERO`, "This loan would drop your savings this month below zero, to -$100.00. That's $400.00 below your $300.00 savings goal."
    - `200.00, 50.00, 300.00 → ALREADY_BELOW_GOAL`, "You're already $100.00 below your $300.00 savings goal this month. This loan would put you $50.00 further below."
    - `200.00, 250.00, 300.00 → ALREADY_BELOW_GOAL_NOW_BELOW_ZERO`, "You're already $100.00 below your $300.00 savings goal this month. This loan would put you $250.00 further below, and below zero, to -$50.00."
    - `-20.00, 100.00, 300.00 → ALREADY_BELOW_ZERO`, "Your savings this month are already below zero, at -$20.00. This loan would put you $100.00 further below zero."
    - `843.60, 155.54, none → STILL_SAVING`, "You'd still save $688.06 this month."
    - `155.54, 155.54, none → STILL_SAVING`, "You'd still save $0.00 this month."
    - `0.00, 10.00, none → NO_GOAL_BELOW_ZERO`, "This loan would drop your savings this month below zero, to -$10.00."
    - `-20.00, 100.00, none → ALREADY_BELOW_ZERO` (same message as with a goal).
    - `12000.00, 100.00, none → STILL_SAVING`, "You'd still save $11,900.00 this month."
  - `level`: `MEETS_GOAL` and `STILL_SAVING` → `GOOD`; every other code → `WARNING`.

- [ ] **Step 2: Run them to see them fail**

Run: `./mvnw.cmd clean test -Dtest=LoanMathTest`
Expected: compilation failure (`LoanMath` doesn't exist).

- [ ] **Step 3: Implement `LoanMath`, `LoanAdvice`, `AdviceLevel`**

Payment: r = rate ÷ 1200 in `MathContext.DECIMAL128`. If r = 0, payment = amount ÷ months; else payment = amount × r ÷ (1 − 1 ÷ (1 + r)^months) using `BigDecimal.pow(months, DECIMAL128)`. Round the raw result to 10 decimals `HALF_UP` first, then to 2 decimals `CEILING`. The first rounding absorbs DECIMAL128 noise so an exact-cent payment isn't pushed up a cent. Advice follows the spec's table in this order: S < 0 → `ALREADY_BELOW_ZERO`; no goal → `STILL_SAVING` if A ≥ 0 else `NO_GOAL_BELOW_ZERO`; A ≥ G → `MEETS_GOAL`; S ≥ G → `BELOW_GOAL` if A ≥ 0 else `BELOW_ZERO`; else `ALREADY_BELOW_GOAL` if A ≥ 0 else `ALREADY_BELOW_GOAL_NOW_BELOW_ZERO`.

- [ ] **Step 4: Run the tests to see them pass**

Run: `./mvnw.cmd clean test -Dtest=LoanMathTest`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend
git commit -m "Work out a loan's monthly payment and the savings advice"
```

---

### Task 3: `POST /api/loan-estimate`

**Files:**
- Modify: `backend/src/main/java/com/mockbank/budget/repository/BalanceAdjustmentRepository.java`, `service/BalanceService.java`
- Create: `service/LoanEstimateService.java`, `service/LoanEstimate.java`, `controller/LoanEstimateController.java`, `controller/LoanEstimateRequest.java`
- Modify: `controller/ApiExceptionHandler.java`
- Test: `BalanceServiceTest.java` (savings), create `backend/src/test/java/com/mockbank/budget/LoanEstimateApiTest.java`

**Interfaces:**
- Consumes: `LoanMath`, `LoanAdvice`, `AdviceLevel` (Task 2); the `startingBalance` flag (Task 1); `SavingsGoalService.goalFor(Long userId, LocalDate day)` → `Optional<SavingsGoal>` (`getMonthlyAmount()`).
- Produces:
  - repository `BigDecimal savingsBetween(Long userId, LocalDate start, LocalDate end)` (JPQL sum like `balanceAsOf`, between the dates inclusive, `a.startingBalance = false`; null when none);
  - `public BigDecimal BalanceService.savingsForMonth(Long userId, YearMonth month)` (scale 2, 0.00 when none);
  - `record LoanEstimateRequest(BigDecimal loanAmount, BigDecimal termMonths, BigDecimal interestRate)` (`termMonths` a `BigDecimal` so 1.5 is rejected, as in `NewSavingsGoalRequest`);
  - `record LoanEstimate(@JsonFormat(STRING) BigDecimal monthlyPayment, monthlySavings, savingsAfterPayment, savingsGoal /* null when none */, LoanAdvice advice, AdviceLevel adviceLevel, String message)`;
  - `public LoanEstimate LoanEstimateService.estimate(User user, BigDecimal loanAmount, BigDecimal termMonths, BigDecimal interestRate)`;
  - `POST /api/loan-estimate` → 200 with `LoanEstimate`; 400 `{"message"}` for bad input.
- Messages (frontend Task 4 uses the same wording):
  - `loanAmount`: missing "Enter a loan amount"; ≤ 0 "Loan amount must be more than $0.00"; more than 2 decimals "Use at most 2 decimal places"; over 1,000,000.00 "Loan amount can be at most $1,000,000.00"; unreadable "Loan amount must be a number".
  - `termMonths`: missing, not whole, outside 1–360, or unreadable: "Enter a loan term from 1 to 360 months".
  - `interestRate`: missing "Enter an interest rate"; below 0 "Interest rate can't be below 0%"; more than 3 decimals "Use at most 3 decimal places"; over 100 "Interest rate can be at most 100%"; unreadable "Interest rate must be a number".

- [ ] **Step 1: Write the failing tests**
  - `BalanceServiceTest.savingsForMonthLeavesOutTheStartingBalance`: starting balance 1500.00 via `addStartingBalance` (today, 2026-12-08), expense 950.00 dated 2026-12-01, income 1200.00 dated 2026-12-20 (future, still counts), expense 86.40 dated 2026-12-31, income 5.00 dated 2026-11-30 and 2027-01-01 (other months) → `savingsForMonth(id, 2026-12)` = 163.60.
  - `BalanceServiceTest.savingsForMonthIsZeroWithNoEntries` → 0.00; `...canBeNegative` (only an expense of 20.00 this month) → -20.00.
  - `LoanEstimateApiTest` (set-up like `SavingsGoalApiTest`: users saved, entries through `BalanceService` so the flag is real, sessions from `TestData.login`):
    - `estimateWithAGoal`: demouser with starting balance 1500.00 (flagged), this month's other entries netting 843.60, goal 300.00 set through `SavingsGoalService.setGoal`; body `{"loanAmount":"5000.00","termMonths":36,"interestRate":"7.5"}` → 200, `monthlyPayment` "155.54", `monthlySavings` "843.60", `savingsAfterPayment` "688.06", `savingsGoal` "300.00", `advice` "MEETS_GOAL", `adviceLevel` "GOOD", the spec's message.
    - `estimateWithoutAGoal` → `savingsGoal` null, `advice` "STILL_SAVING".
    - `aWarning` → `adviceLevel` "WARNING" (e.g. a 100000.00 loan over 12 months).
    - `invalidInputs` (parameterized body → 400 message): each message above, including `{"loanAmount":"abc",...}` → "Loan amount must be a number", `{"termMonths":"abc",...}` → "Enter a loan term from 1 to 360 months" (not the savings goal's 1–120 message), `{"termMonths":1.5,...}`, `{"termMonths":361,...}`, `{"interestRate":"abc",...}`, `{"interestRate":-1,...}`, `{"interestRate":100.001,...}`, `{"interestRate":7.1255,...}`, missing each field.
    - `notLoggedIn` → 401; `withoutCsrf` → 403.
    - `estimateSavesNothing`: entry and goal counts unchanged after a call.

- [ ] **Step 2: Run them to see them fail**

Run: `./mvnw.cmd clean test -Dtest=BalanceServiceTest+LoanEstimateApiTest`
Expected: compilation failure (`savingsForMonth`, `LoanEstimateApiTest`'s endpoint classes missing).

- [ ] **Step 3: Implement the repository query, `savingsForMonth`, the service, the controller and the handler cases**

`LoanEstimateService` checks the inputs in the order loanAmount, termMonths, interestRate (throwing `IllegalArgumentException` with the messages above, which the existing handler turns into 400), then uses `savingsForMonth(userId, YearMonth.now(clock))`, `goalFor(userId, today)`, and `LoanMath`. Add `case "loanAmount"`, `case "termMonths"`, `case "interestRate"` to `ApiExceptionHandler.unreadableBody`.

- [ ] **Step 4: Run the tests to see them pass**

Run: `./mvnw.cmd clean test -Dtest=BalanceServiceTest+LoanEstimateApiTest`
Expected: PASS.

- [ ] **Step 5: Run the whole backend suite, then commit**

Run: `./mvnw.cmd clean test`
Expected: all pass.

```bash
git add backend
git commit -m "Add POST /api/loan-estimate: payment, this month's savings and advice"
```

---

### Task 4: Estimator page (frontend)

**Files:**
- Create: `frontend/src/services/loanService.js`, `services/loanService.test.js`
- Create: `frontend/src/utils/loanInputs.js`, `utils/loanInputs.test.js`
- Create: `frontend/src/pages/LoanEstimator/LoanEstimatorPage.js`, `LoanEstimatorPage.css`, `LoanEstimatorPage.test.js`

**Interfaces:**
- Consumes: `POST /api/loan-estimate` and its messages (Task 3); `apiRequest`, `ApiError` (`services/apiClient.js`); `formatMoney` (`utils/calendarDates.js`).
- Produces:
  - `estimateLoan({ loanAmount, termMonths, interestRate })` → `apiRequest('/api/loan-estimate', { method: 'POST', body: { loanAmount, termMonths, interestRate } })` (values sent as the cleaned strings, `termMonths` as a number).
  - `parseLoanAmount(text)`, `parseLoanTerm(text)`, `parseInterestRate(text)` → `{ value }` or `{ error }`, with the Task 3 messages, plus "Enter a number, like 5000 or 5000.00" (amount) and "Enter a number, like 7.5" (rate) for text that isn't a number. The amount accepts a leading `$` and commas like `parseAmountInput`; the rate accepts a trailing `%`.
  - `LoanEstimatorPage({ me, onSessionExpired })`: default export.

- [ ] **Step 1: Write the failing tests**
  - `loanInputs.test.js`: each parser's accepted forms (`"5000"`, `"$5,000.00"` → `"5000.00"`-style clean value; `"36"` → 36; `"7.5"`, `"7.125%"`, `"0"`) and each error message (empty, not a number, too many decimals, zero amount, amount over 1,000,000.00, term 0 / 361 / 1.5, rate over 100, rate with 4 decimals, negative rate as not a number).
  - `loanService.test.js`: in the style of `savingsGoalService.test.js`, `estimateLoan` posts the body to `/api/loan-estimate` and resolves with the parsed JSON.
  - `LoanEstimatorPage.test.js` (mock `../../services/loanService`):
    - shows the heading "Personal Loan Estimator" and labelled inputs "Loan amount ($)", "Loan term (months)", "Interest rate (% per year)" and a "Calculate" button.
    - invalid inputs: errors under the fields, `aria-invalid="true"`, linked by `aria-describedby`, focus on the first bad field, no request.
    - valid inputs → `estimateLoan` called with `{ loanAmount: '5000.00', termMonths: 36, interestRate: '7.5' }`; shows "Monthly payment $155.54", "This month's savings $843.60", "Savings after the payment $688.06", "Savings goal $300.00 a month" and the message; the message has the good class for `GOOD`, the warning class for `WARNING`.
    - `savingsGoal: null` → no "Savings goal" line.
    - negative figures show as "-$50.00".
    - Enter in a field submits.
    - changing any input clears the result.
    - a 400 shows the server's message; a 401 calls `onSessionExpired`; a network error shows "Could not calculate: <message>".
    - re-rendering with a new `me` object while a result is shown calls `estimateLoan` again with the same inputs and shows the new result; with no result shown it doesn't call.
    - **stale answer**: start a calculation whose promise is held, change an input, then resolve → no result shown.
    - the result area is a polite live region (`aria-live="polite"`).

- [ ] **Step 2: Run them to see them fail**

Run: `CI=true npx react-scripts test --watchAll=false src/utils/loanInputs src/services/loanService src/pages/LoanEstimator` (from `frontend/`)
Expected: FAIL, modules not found.

- [ ] **Step 3: Implement `loanInputs.js`, `loanService.js`, `LoanEstimatorPage.js` and its CSS**

The page keeps the inputs, the errors, the result and the inputs the result was calculated from. Every request carries the inputs it was made for; an answer is shown only if the inputs are still the same when it arrives (that covers both the stale-answer case and a user who changes a field mid-request). A `useEffect` on `[me]` re-requests when a result is shown. Ignore a Calculate while one is in flight. Layout follows the spec's sketch: a form, then a two-column list of figures and the message.

- [ ] **Step 4: Run the tests to see them pass**

Run: the Step 2 command.
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add frontend
git commit -m "Add the loan estimator page"
```

---

### Task 5: Folder tabs on the main page

**Files:**
- Create: `frontend/src/components/CalendarTabs.js`, `CalendarTabs.css`, `CalendarTabs.test.js`
- Modify: `frontend/src/pages/MonthlyCalendar/MonthlyCalendarPage.js`, `MonthlyCalendarPage.css`
- Test: `frontend/src/App.test.js`

**Interfaces:**
- Consumes: `LoanEstimatorPage({ me, onSessionExpired })` (Task 4).
- Produces: `CalendarTabs({ selected, onSelect, idPrefix })` where `selected` is `'calendar'` or `'estimator'`; tab ids `${idPrefix}-tab-calendar` / `${idPrefix}-tab-estimator`, controlling panels `${idPrefix}-panel-calendar` / `${idPrefix}-panel-estimator`.

- [ ] **Step 1: Write the failing tests**
  - `CalendarTabs.test.js`: a `tablist` with tabs "Calendar" and "Estimator"; the selected one has `aria-selected="true"` and `tabIndex` 0, the other -1; each has `aria-controls`; clicking calls `onSelect`; ArrowRight/ArrowLeft (wrapping) and Home/End call `onSelect` with the right tab and move focus to it.
  - `App.test.js` (logged-in flow already mocked there):
    - after login the Calendar tab is selected and the calendar shows; the estimator panel is hidden.
    - choosing Estimator shows "Personal Loan Estimator", hides the calendar, and the panel's "Add income/expense" and goal box are still there.
    - go to the next month, switch to Estimator and back → still the next month.
    - type a loan amount, switch to Calendar and back → the amount is still there.
    - log out and log back in → Calendar selected and the estimator empty.
    - adding an entry while an estimate is shown re-requests it (mock `estimateLoan` twice).

- [ ] **Step 2: Run them to see them fail**

Run: `CI=true npx react-scripts test --watchAll=false src/components/CalendarTabs src/App`
Expected: FAIL (module not found; no tabs in the page).

- [ ] **Step 3: Implement**

`MonthlyCalendarPage` holds `const [tab, setTab] = useState('calendar')` and `useId()` for `idPrefix` (called before any early return). Inside `<main className="calendar-main">`: `CalendarTabs`, then two `role="tabpanel"` divs (`aria-labelledby` the tab, `hidden` when not selected): the existing error line and `CalendarGrid` in one, `<LoanEstimatorPage me={me} onSessionExpired={onSessionExpired} />` in the other. Both stay mounted so state survives switching. CSS: folder tabs above the content, the selected one raised and joined to the area below with its bottom border removed, a visible `:focus-visible` ring; the main area starts at the top rather than being centred, so the tabs don't jump between panels. Phone layout keeps the panel first.

- [ ] **Step 4: Run the tests to see them pass**

Run: the Step 2 command.
Expected: PASS.

- [ ] **Step 5: Run the whole frontend suite, then commit**

Run: `CI=true npx react-scripts test --watchAll=false`
Expected: all pass (214 before this plan, plus the new ones).

```bash
git add frontend
git commit -m "Add Calendar and Estimator folder tabs to the main page"
```

---

### Task 6: Database and browser check (needs the user's OK)

**Files:** none changed unless the checks find something.

- [ ] **Step 1: Ask the user** for OK to start MySQL (`MySQL2610`) and to test 004 in a throwaway database.
- [ ] **Step 2: Throwaway test**: create a scratch database with the pre-004 schema (setup.sql as of `main` with 001–003 applied), insert users with: a seeded starting balance; a user whose first entry is an expense; a user with no entries. Run 004 with `mysql --safe-updates`. Expected: no error 1175; the lowest-id INCOME per user flagged; `awaiting_starting_balance` FALSE for users with an income and TRUE for the user with none. Drop the scratch database.
- [ ] **Step 3: Preview on `budget_app`**: run only the preview `SELECT` from 004's header and show the user the list. Run 004 on `budget_app` only with their OK. Then check `DESCRIBE` of both tables and that Spring Boot starts with `ddl-auto=validate`.
- [ ] **Step 4: Browser check (with the user's OK to start the backend and dev server)**: in headless Edge via CDP, log in as demouser, choose the Estimator tab, enter 5000 / 36 / 7.5, Calculate, and read the figures and message; switch tabs back and forth; check the accessibility tree shows a tablist with two tabs and the selected state. Clean up anything the check added to the database.
