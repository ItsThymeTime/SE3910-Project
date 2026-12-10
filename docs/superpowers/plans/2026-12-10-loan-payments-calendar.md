# Loan Payments on the Calendar Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** From a calculated loan estimate, add the loan's monthly payment to the calendar as one monthly repeat of planned expenses, exactly as many as the term, starting on a date the user picks.

**Architecture:** A Spring-free `LoanPaymentSchedule` turns a first payment date and a term into the payment dates and the repeat's month day ("15" or "LAST"). `LoanPaymentsService` re-checks the loan inputs with the estimator's own checks, recalculates the payment with `LoanMath`, checks the date rules, and saves through the existing `BalanceService.addEntry` (a MONTHLY_DAYS repeat ending on the last payment, or one plain entry for a 1-month loan). Two endpoints, `POST /api/loan-payments/check` (no save) and `POST /api/loan-payments` (save). On the frontend a new `LoanPaymentsDialog` (pick date → check → confirm) opens from a button under the estimator result; after saving, the estimator replaces its result with a confirmation and the calendar page refreshes `/api/me` and the month.

**Tech Stack:** Java 17, Spring Boot 3.5 (JPA, MockMvc tests on H2 with the fixed clock 2026-12-08), React 19 CRA (Jest + Testing Library), MySQL `budget_app` (no schema change).

**Spec:** `docs/superpowers/specs/2026-12-10-loan-payments-calendar-design.md`

## Global Constraints

- No new dependencies. No schema change and no migration.
- Every rule is checked on the server; the browser only checks that a first payment date was entered.
- Dates 2000-01-01 to 2100-12-31. Money is `BigDecimal` on the server and strings in JSON (`@JsonFormat(shape = STRING)`, as `LoanEstimate` does).
- The payment amount is always `LoanMath.monthlyPayment(loanAmount, termMonths, interestRate)` recalculated on the server, never taken from the browser.
- A loan with term N puts exactly N payments on the calendar.
- Exact messages (server, 400 `{"message": ...}`, first problem wins in this order): the estimator's loan amount / term / rate messages in its order; "Enter a first payment date"; "Enter a date between 2000 and 2100"; "Choose a first payment date from the 1st to the 28th, or the last day of a month"; "The last payment would be after December 31, 2100. Choose an earlier first payment date"; "Description can be at most 100 characters".
- Exact UI text: button "Add payments to calendar"; pop-up titles "Add loan payments to your calendar" and "Check your loan payments"; fields "First payment" and "Description (optional)" (starts as "Loan payment"); rows "Monthly payment", "Payments", "First payment", "Last payment", "Description", "First dates"; buttons "Cancel", "Next", "Continue editing", "Confirm"; sentence "This will add 36 payments of $155.54 to your calendar, from January 15, 2027 to December 15, 2029." (1 payment: "This will add 1 payment of $155.54 to your calendar, on January 15, 2027."); confirmation "Added to your calendar: 36 payments of $155.54 a month, starting January 15, 2027." (1 payment: "Added to your calendar: 1 payment of $155.54 on January 15, 2027.").
- Pop-up patterns as the existing pop-ups: `Modal`, labels, `aria-invalid` + `aria-describedby` on a field with an error, focus on the field with the error, save errors with `role="alert"`, a ref guard so a double click sends one request, a 401 calls `onSessionExpired()` and nothing else.
- Never open, print or quote anything under `backend/config/`. Never run SQL against the real database.

## Review Focus

1. **The `/api/me` refresh after adding must not bring a result back or recalculate.** The result was cleared to avoid counting the new payments twice; the page's "recalculate when `me` changes" effect must find nothing to recalculate. Test in Task 5.
2. **The pop-up must send the cleaned inputs the shown result came from** (e.g. typed "5,000" → `"5000.00"`), not the raw text, so the saved payment equals the one on screen. Test in Task 5.
3. **Double click on Next or Confirm** sends one request and saves one repeat. Tests in Task 4.
4. **The 2100-limit and day-rule refusals land under the First payment field with focus there**, not as a generic alert, since they are the user's to fix. Test in Task 4.
5. **A session that expired between Calculate and Confirm** (401 on Next or Confirm) goes back to login and shows nothing else. Tests in Task 4.

---

### Task 1: Payment dates for a first payment and a term

**Files:**
- Create: `backend/src/main/java/com/mockbank/budget/service/LoanPaymentSchedule.java`
- Test: `backend/src/test/java/com/mockbank/budget/LoanPaymentScheduleTest.java`

**Interfaces:**
- Produces:
  - `public static final String DAY_MESSAGE = "Choose a first payment date from the 1st to the 28th, or the last day of a month";`
  - `public static String monthDay(LocalDate first)` → `"LAST"` when `first` is its month's last day, else `String.valueOf(day)` for days 1–28; throws `IllegalArgumentException(DAY_MESSAGE)` for any other 29th/30th.
  - `public static List<LocalDate> dates(LocalDate first, int termMonths)` → all N payment dates (calls `monthDay` first, so it throws the same way). Day d: `first.plusMonths(i)`. Last day: `YearMonth.from(first).plusMonths(i).atEndOfMonth()`.

- [ ] **Step 1: Write the failing tests** — plain JUnit (no Spring), one test per row of the spec's examples table:
  - `dayFifteenFor36Months`: 36 dates, first three 2027-01-15, 02-15, 03-15, last 2029-12-15; `monthDay` = "15".
  - `lastDayOfJanuary`: 2027-01-31, 3 → 01-31, 02-28, 03-31; `monthDay` = "LAST".
  - `lastDayOfApril`: 2027-04-30, 2 → 04-30, 05-31.
  - `leapFebruary29`: 2028-02-29, 2 → 02-29, 03-31.
  - `february28InALeapYearIsDay28`: 2028-02-28, 2 → 02-28, 03-28; `monthDay` = "28".
  - `february28InACommonYearIsTheLastDay`: 2027-02-28, 2 → 02-28, 03-31.
  - `the30thThatIsNotTheLastDayIsRefused` and `the29thIsRefused`: 2027-01-30 and 2027-03-29 throw `IllegalArgumentException` with `DAY_MESSAGE`.
  - `oneMonth`: 2027-01-15, 1 → [2027-01-15].
  - `lateLoanEndsIn2100`: 2098-01-15, 36 → last 2100-12-15; 37 → last 2101-01-15 (the class doesn't police 2100; the service does).

- [ ] **Step 2: Run them and see them fail**
  Run (Git Bash, from `backend/`): `./mvnw.cmd test -Dtest=LoanPaymentScheduleTest`
  Expected: compilation failure, `LoanPaymentSchedule` doesn't exist.

- [ ] **Step 3: Implement `LoanPaymentSchedule`** (final class, private constructor, no Spring).

- [ ] **Step 4: Run them and see them pass**
  Run: `./mvnw.cmd test -Dtest=LoanPaymentScheduleTest` → all pass.

- [ ] **Step 5: Commit**
  `git add` the two files; `git commit -m "Loan payments: payment dates from a first payment and a term"`

### Task 2: Check and save loan payments (service)

**Files:**
- Create: `backend/src/main/java/com/mockbank/budget/service/LoanInputs.java`
- Create: `backend/src/main/java/com/mockbank/budget/service/LoanPaymentPlan.java`
- Create: `backend/src/main/java/com/mockbank/budget/service/LoanPaymentsService.java`
- Modify: `backend/src/main/java/com/mockbank/budget/service/LoanEstimateService.java` (its three checks move to `LoanInputs`)
- Test: `backend/src/test/java/com/mockbank/budget/LoanPaymentsServiceTest.java`

**Interfaces:**
- Consumes: `LoanPaymentSchedule.monthDay/dates/DAY_MESSAGE` (Task 1); `LoanMath.monthlyPayment(BigDecimal, int, BigDecimal)`; `BalanceService.addEntry(User, EntryValues, RepeatRequest) → SavedEntry`; `RepeatRequest(String kind, Integer intervalWeeks, List<String> monthDays, String weekday, List<String> weekOrdinals, String ends, LocalDate endDate)`; `EntryValues(LocalDate date, BigDecimal amount, AdjustmentType type, Boolean planned, String description)`.
- Produces:
  - `final class LoanInputs { static int check(BigDecimal loanAmount, BigDecimal termMonths, BigDecimal interestRate) }` — the estimator's amount, term and rate checks moved unchanged (same messages, same order; `LoanEstimateService.TERM_MESSAGE` stays where it is because `ApiExceptionHandler` uses it); returns the term as an int. `LoanEstimateService.estimate` calls it.
  - `public record LoanPaymentPlan(@JsonFormat(shape = STRING) BigDecimal monthlyPayment, int paymentCount, LocalDate firstPaymentDate, LocalDate lastPaymentDate, List<LocalDate> firstDates, String description)` — `firstDates` is the first `min(3, paymentCount)` dates.
  - `LoanPaymentsService`:
    - `public static final String DEFAULT_DESCRIPTION = "Loan payment";`
    - `public static final String LAST_PAYMENT_MESSAGE = "The last payment would be after December 31, 2100. Choose an earlier first payment date";`
    - `public LoanPaymentPlan check(BigDecimal loanAmount, BigDecimal termMonths, BigDecimal interestRate, LocalDate firstPaymentDate, String description)` — saves nothing.
    - `@Transactional public LoanPaymentPlan add(User user, BigDecimal loanAmount, BigDecimal termMonths, BigDecimal interestRate, LocalDate firstPaymentDate, String description)` — runs `check`, then saves.

Order inside `check`: `LoanInputs.check`; date null → "Enter a first payment date"; outside 2000-01-01..2100-12-31 → "Enter a date between 2000 and 2100"; `LoanPaymentSchedule.dates` (day rule); last date after 2100-12-31 → `LAST_PAYMENT_MESSAGE`; description trimmed, blank or null → `DEFAULT_DESCRIPTION`, over 100 characters → "Description can be at most 100 characters".

Saving in `add`: term 1 → `addEntry(user, new EntryValues(first, payment, EXPENSE, true, description), null)`. Term ≥ 2 → `addEntry(user, same values, new RepeatRequest("MONTHLY_DAYS", null, List.of(monthDay), null, null, "ON_DATE", lastDate))`, then if `saved.repeatCount() != termMonths` throw `IllegalStateException` (rolls the save back; it means the two date rules drifted apart).

- [ ] **Step 1: Write the failing tests** — `@SpringBootTest @Import(FixedClockConfig.class) @Transactional`, set up like `BalanceServiceTest` (a saved user; repositories autowired). Loan used unless said otherwise: 5000.00, 36, 7.5 (payment 155.54).
  - `checkReturnsThePlanAndSavesNothing`: first 2027-01-15, "Loan payment" → payment 155.54, count 36, last 2029-12-15, firstDates [01-15, 02-15, 03-15], description "Loan payment"; adjustment and series counts unchanged.
  - `addSavesOneMonthlyRepeatOfPlannedExpenses`: 36 rows, all EXPENSE, planned, 155.54, "Loan payment", dates 2027-01-15 … 2029-12-15 (one per month); one series, `toRule()` kind MONTHLY_DAYS, monthDays ["15"], end 2029-12-15.
  - `addOnTheLastDayUsesTheLastDay`: 2027-01-31, term 3 → dates 01-31, 02-28, 03-31; series monthDays ["LAST"].
  - `aOneMonthLoanIsASingleEntry`: term 1 → one row, `getSeries()` null, plan count 1, firstDates [first], last = first.
  - `blankDescriptionBecomesLoanPayment`: "   " → saved and returned as "Loan payment"; `"  Car loan  "` → "Car loan".
  - `refusals` (`@ParameterizedTest`, each asserting the exact message and that nothing was saved): loan amount null with date also null → "Enter a loan amount" (loan checks first); date null → "Enter a first payment date"; 1999-12-31 → "Enter a date between 2000 and 2100"; 2027-01-30 → `DAY_MESSAGE`; 2098-01-15 with term 37 → `LAST_PAYMENT_MESSAGE`; 101-character description → "Description can be at most 100 characters".
  - `lateLoanEndingInDecember2100IsAllowed`: 2098-01-15, term 36 → saves 36, last 2100-12-15.
  - `paymentsNeverBecomeTheStartingBalance`: user awaiting a starting balance (`setAwaitingStartingBalance(true)` saved) → after `add`, no entry is flagged and the user is still awaiting.
  - `estimatorStillChecksInTheSameOrder`: `LoanEstimateService.estimate` with amount 0 and term 0 → "Loan amount must be more than $0.00" (guards the move to `LoanInputs`).

- [ ] **Step 2: Run them and see them fail**
  Run: `./mvnw.cmd test -Dtest=LoanPaymentsServiceTest` → compilation failure (classes missing).

- [ ] **Step 3: Implement** `LoanInputs`, `LoanPaymentPlan`, `LoanPaymentsService`; change `LoanEstimateService` to call `LoanInputs.check`.

- [ ] **Step 4: Run them, then the estimator's tests**
  Run: `./mvnw.cmd test -Dtest=LoanPaymentsServiceTest,LoanEstimateApiTest,LoanMathTest` → all pass.

- [ ] **Step 5: Commit**
  `git commit -m "Loan payments: check and save a loan's payments as one monthly repeat"`

### Task 3: The two endpoints

**Files:**
- Create: `backend/src/main/java/com/mockbank/budget/controller/LoanPaymentsController.java`
- Create: `backend/src/main/java/com/mockbank/budget/controller/LoanPaymentsRequest.java`
- Modify: `backend/src/main/java/com/mockbank/budget/controller/ApiExceptionHandler.java` (unreadable `firstPaymentDate`)
- Test: `backend/src/test/java/com/mockbank/budget/LoanPaymentsApiTest.java`

**Interfaces:**
- Consumes: `LoanPaymentsService.check/add`, `LoanPaymentPlan` (Task 2); `AccountService.requireUser(String)`.
- Produces:
  - `public record LoanPaymentsRequest(BigDecimal loanAmount, BigDecimal termMonths, BigDecimal interestRate, LocalDate firstPaymentDate, String description)` (termMonths a BigDecimal for the same reason as `LoanEstimateRequest`).
  - `POST /api/loan-payments/check` → 200 `LoanPaymentPlan`; `POST /api/loan-payments` → 201 `LoanPaymentPlan`. JSON: `{"monthlyPayment":"155.54","paymentCount":36,"firstPaymentDate":"2027-01-15","lastPaymentDate":"2029-12-15","firstDates":["2027-01-15","2027-02-15","2027-03-15"],"description":"Loan payment"}`.
  - `ApiExceptionHandler.unreadableBody`: case `"firstPaymentDate"` → "Enter a first payment date".

- [ ] **Step 1: Write the failing tests** — MockMvc like `LoanEstimateApiTest`/`EditApiTest` (`TestData.login`, `csrf()`, setUp clears goals, adjustments, series, users in that order and saves demouser and testuser).
  - `checkAnswersThePlanAndSavesNothing`: the JSON above exactly (strings for money and dates); counts unchanged.
  - `addAnswers201AndSavesForTheLoggedInUserOnly`: 201, same JSON; demouser has 36 rows, testuser 0; then `GET /api/adjustments?month=2027-01` shows one entry with amount "155.54", type EXPENSE, planned true and a `repeat` with kind MONTHLY_DAYS, monthDays ["15"], endDate "2029-12-15".
  - `refusedWith400` (`@ParameterizedTest`, JSON body → message): missing firstPaymentDate → "Enter a first payment date"; `"firstPaymentDate":"2027-02-30"` → "Enter a first payment date"; 2027-01-30 → the day message; term `1.5` → the estimator's term message; 101-character description → the description message. Nothing saved for any.
  - `loggedOutIs401`: no session → 401 for both endpoints, nothing saved.

- [ ] **Step 2: Run them and see them fail**
  Run: `./mvnw.cmd test -Dtest=LoanPaymentsApiTest` → compilation failure or 404s.

- [ ] **Step 3: Implement** the controller, the request record, and the handler case.

- [ ] **Step 4: Run the whole backend suite**
  Run: `./mvnw.cmd clean test` → all pass (previous total 264 plus the new tests).

- [ ] **Step 5: Commit**
  `git commit -m "Loan payments: check and add endpoints"`

### Task 4: The loan payments pop-up

**Files:**
- Modify: `frontend/src/services/loanService.js`
- Create: `frontend/src/components/LoanPaymentsDialog.js` (+ `LoanPaymentsDialog.css` if needed)
- Test: `frontend/src/components/LoanPaymentsDialog.test.js`

**Interfaces:**
- Consumes: the two endpoints (Task 3); `Modal({ title, onClose, children })`; `formatMoney`, `formatShortDate`, `formatLongDate` from `utils/calendarDates`; `ApiError` from `services/apiClient`.
- Produces:
  - `checkLoanPayments({ loanAmount, termMonths, interestRate, firstPaymentDate, description })` and `addLoanPayments(same)` in `loanService.js`, POSTing to `/api/loan-payments/check` and `/api/loan-payments`; both resolve to the plan.
  - `LoanPaymentsDialog({ loan, monthlyPayment, onAdded, onClose, onSessionExpired })` (default export). `loan` = `{ loanAmount, termMonths, interestRate }`, the cleaned inputs. `onAdded(plan)` is called once after a successful save; the dialog does not close itself.

Behaviour (spec "What the user sees" steps 2–3): step "edit" shows Monthly payment (`formatMoney(monthlyPayment)`) and Payments (`termMonths`) as text, the First payment date input (empty) and Description (optional) ("Loan payment"), Cancel (`onClose`) and Next. Next: empty date → "Enter a first payment date" under the field, nothing sent; else `checkLoanPayments`. A 400 whose message is one of the four date messages goes under First payment; the description message under Description; any other message, or a non-400 error, in a `role="alert"` paragraph at the top of the form. Focus moves to the field with the error. Step "check" (title "Check your loan payments") shows the rows from the plan (dates via `formatLongDate`, First dates via `formatShortDate`, one per list item) and the sentence; Continue editing returns to "edit" with values kept; Confirm calls `addLoanPayments` with the same body, then `onAdded(plan)`. Errors on Confirm show in a `role="alert"` paragraph on the check step.

- [ ] **Step 1: Write the failing tests** (`jest.mock('../services/loanService')`; loan `{ loanAmount: '5000.00', termMonths: 36, interestRate: '7.5' }`, monthlyPayment "155.54", the plan JSON from Task 3):
  - opens titled "Add loan payments to your calendar" with $155.54, 36, an empty First payment and Description "Loan payment".
  - Next with no date shows "Enter a first payment date", sets `aria-invalid`, focuses the date, and calls nothing.
  - Next sends `{ loanAmount: '5000.00', termMonths: 36, interestRate: '7.5', firstPaymentDate: '2027-01-15', description: 'Loan payment' }` and shows the check step: "Friday, January 15, 2027", "Saturday, December 15, 2029", the three first dates, and the 36-payment sentence exactly.
  - a 1-payment plan shows "This will add 1 payment of $155.54 to your calendar, on January 15, 2027."
  - Review Focus 4: a 400 with the 2100 message (and one with the day message) appears under First payment with focus there; a 400 with the description message under Description; a 400 "Enter a loan amount" in the top alert.
  - Continue editing keeps the date and description.
  - Confirm calls `addLoanPayments` with the same body and `onAdded` with the plan.
  - Review Focus 3: double click on Next sends one check; double click on Confirm sends one add.
  - Review Focus 5: a 401 on Next, and a 401 on Confirm, call `onSessionExpired` once and show no error.
  - a 500 on Confirm shows its message in an alert and Confirm works again.
  - Cancel calls `onClose`.

- [ ] **Step 2: Run them and see them fail**
  Run (from `frontend/`): `CI=true npx react-scripts test --watchAll=false src/components/LoanPaymentsDialog.test.js` → fails (module missing).

- [ ] **Step 3: Implement** the two service calls and the dialog.

- [ ] **Step 4: Run them and see them pass** (same command) → all pass.

- [ ] **Step 5: Commit**
  `git commit -m "Loan payments: the pop-up to pick a first payment and confirm"`

### Task 5: Button, confirmation and calendar refresh

**Files:**
- Modify: `frontend/src/pages/LoanEstimator/LoanEstimatorPage.js` (+ `.css`)
- Modify: `frontend/src/pages/MonthlyCalendar/MonthlyCalendarPage.js` (line ~250)
- Test: `frontend/src/pages/LoanEstimator/LoanEstimatorPage.test.js`, `frontend/src/App.test.js`

**Interfaces:**
- Consumes: `LoanPaymentsDialog` (Task 4).
- Produces: `LoanEstimatorPage` prop `onPaymentsAdded()` (optional; called once after payments are saved). `MonthlyCalendarPage` passes `onPaymentsAdded={handleLoanPaymentsAdded}`, which calls `onMeChanged()` and bumps `reloadCount`, as `handleAdjustmentSaved` does.

Behaviour: the "Add payments to calendar" button sits in the result area under the advice message, only while a result is shown. It opens `LoanPaymentsDialog` with `loan = resultInputsRef.current` and `monthlyPayment = result.monthlyPayment`. On `onAdded(plan)`: close the pop-up; discard any request on its way (bump `requestIdRef`, clear `calculatingRef`); clear `result` and `resultInputsRef`; show the confirmation (`role="status"`, spec wording) in place of the result; call `onPaymentsAdded?.()`. Typing in any input or pressing Calculate removes the confirmation.

- [ ] **Step 1: Write the failing tests**
  - `LoanEstimatorPage.test.js` (use the real dialog, with `checkLoanPayments` and `addLoanPayments` mocked):
    - no "Add payments to calendar" button before Calculate; it appears with the result.
    - Review Focus 2: typed amount "5,000" → the dialog's Next sends `loanAmount: '5000.00'` (the cleaned value), termMonths 36, interestRate '7.5'.
    - after Confirm: the result figures and advice are gone, "Added to your calendar: 36 payments of $155.54 a month, starting January 15, 2027." is shown with `role="status"`, and `onPaymentsAdded` was called once.
    - Review Focus 1: re-rendering with a new `me` object after adding calls `estimateLoan` no more times and shows no result.
    - typing in Loan amount after adding removes the confirmation.
  - `App.test.js`: on the Estimator tab, Calculate → Add payments to calendar → date → Next → Confirm calls `getMe` and the month fetch once more each (the existing mocked services), and the Estimator tab stays selected.

- [ ] **Step 2: Run them and see them fail**
  Run: `CI=true npx react-scripts test --watchAll=false src/pages/LoanEstimator src/App.test.js` → new tests fail.

- [ ] **Step 3: Implement** the page changes and the calendar page wiring.

- [ ] **Step 4: Run the whole frontend suite**
  Run: `CI=true npx react-scripts test --watchAll=false` → all pass (previous total 440 plus the new tests).

- [ ] **Step 5: Commit**
  `git commit -m "Loan payments: add-to-calendar button, confirmation and calendar refresh"`

### Task 6: Browser check against MySQL

Needs the user's OK first: starting MySQL, starting the backend and dev server, and the Tailscale workaround. No migration is needed.

- [ ] **Step 1:** Headless Edge (CDP script in the session scratchpad, as for recurring entries), as demouser: Estimator tab → 5000 / 36 / 7.5 → Calculate → "Add payments to calendar" → First payment 2027-01-31 → Next → check rows show "Sunday, January 31, 2027", last payment "Monday, December 31, 2029" and first dates January 31, February 28, March 31, 2027 → Confirm → confirmation text, no result, no advice.
- [ ] **Step 2:** Calendar tab, January–March 2027: one "Loan payment" planned expense of −$155.54 on Jan 31, Feb 28 and Mar 31, each with "↻ Repeats monthly on the last day" (the day pop-up line has no end date).
- [ ] **Step 3:** A refusal: First payment 2027-01-30 → the day message under the field.
- [ ] **Step 4:** Clean up: delete the payments with "this and all future entries" from Jan 31, 2027; confirm in MySQL that demouser is back to 7 entries (1 flagged) and there are 0 series.
