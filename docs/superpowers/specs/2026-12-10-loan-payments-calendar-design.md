# Add loan payments to the calendar — design

README stretch goal 2: "From the Personal Loan Estimator, users should be able to add the calculated recurring monthly payments to their calendar."

## Why

The estimator answers "what would this loan do to my savings?" for one month. Putting the payments on the calendar shows what taking the loan does to the balance, the savings goal and every future month, using the planning tools the app already has. It is the last unbuilt README item.

## Goals

- From a calculated estimate, add the loan's monthly payment to the calendar as planned expenses, one per month, exactly as many as the loan term.
- The user picks the first payment date. The amount and the number of payments always match the loan.
- The payments are an ordinary monthly repeat: they show, edit and delete like any other repeat (recurring entries, `docs/superpowers/specs/2026-12-10-recurring-entries-design.md`).

## Non-goals

- Storing loans as their own thing (a loans table, a "Loan" label, deleting a loan as a whole). Deleting works through "this and all future entries".
- A smaller final payment. Every payment is the estimate's monthly payment.
- Changing how the estimator calculates or advises.

## Anti-goals (a failure even if it technically works)

- A loan on the calendar with more or fewer payments than its term, for example because a month without the chosen day was skipped.
- Payments whose amount differs from the loan's calculated payment.
- Payment dates silently moved to a day the user didn't pick, other than the last-day rule below.
- The estimator showing advice that counts the just-added payment twice.

## Constraints

- Java 17, Spring Boot 3.5, React 19 (CRA), MySQL `budget_app`. No new dependencies.
- No schema change and no migration: the payments are rows in `balance_adjustments` with a `recurring_series`, as recurring entries already store them.
- Every rule is checked on the server, so a request that skips the screens can't save anything invalid.
- Dates 2000-01-01 to 2100-12-31, as everywhere else. Money is `BigDecimal` on the server and strings in JSON.
- Same pop-up, focus and error patterns as the existing pop-ups: fieldsets and labels, `aria-invalid` and `aria-describedby`, focus on the first error, a ref guard so a double click on Confirm saves once.

## Approaches

- **B. A new server request for loan payments (chosen).** The browser sends the loan's three inputs, the first payment date and the description. The server calculates the payment again with the estimator's maths, checks the date rule and the 2100 limit, works out the last payment date, and saves the payments as one monthly repeat through the recurring-entries code. A second request does the same checks without saving, so the pop-up's check step shows the server's own dates. Chosen because it keeps "the estimator's server calculates everything" and "every rule is checked on the server", and the amount always matches the loan.
- *Considered:* **A. Reuse the existing add-entry request**, with the browser working out the repeat, the last date and the amount. No server change, but the loan rules would live only in the browser, and a hand-made request could save a "loan" that matches no loan.
- *Considered:* **C. Store loans as their own record.** Nothing asked for needs it.

## Design

### What the user sees

1. **Estimator result.** Under a calculated result (below the advice message) is a button **"Add payments to calendar"**. It exists only while a result is shown. Changing an input already clears the result, and the button with it.
2. **Pop-up, step 1: "Add loan payments to your calendar".**
   - Shown, not editable: **Monthly payment** (e.g. $155.54) and **Payments** (the loan term, e.g. 36).
   - **First payment**: a date box, empty to start.
   - **Description (optional)**: text box, starts as "Loan payment".
   - Buttons **Cancel** (closes the pop-up, nothing saved) and **Next**.
   - Next checks in the browser that a date was entered ("Enter a first payment date"), then asks the server to check everything (see "Server"). A problem is shown under the field it belongs to (date or description) and focus moves there; a problem with the loan inputs themselves (only possible if they were tampered with) is shown at the top of the form.
3. **Pop-up, step 2: "Check your loan payments".**
   - Rows: Monthly payment, Payments, First payment (e.g. "Friday, January 15, 2027"), Last payment ("Saturday, December 15, 2029"), Description, and **First dates**: the first three payment dates (fewer if the loan has fewer).
   - Sentence: "This will add 36 payments of $155.54 to your calendar, from January 15, 2027 to December 15, 2029." For a 1-month loan: "This will add 1 payment of $155.54 to your calendar, on January 15, 2027."
   - Buttons **Continue editing** (back to step 1, values kept) and **Confirm** (saves). While saving, Confirm is disabled and a second click does nothing. A save error is shown in the pop-up with `role="alert"`.
4. **After Confirm.** The pop-up closes and the user stays on the Estimator. The result (figures, advice, button) is replaced by a confirmation, `role="status"`: "Added to your calendar: 36 payments of $155.54 a month, starting January 15, 2027." (1-month loan: "Added to your calendar: 1 payment of $155.54 on January 15, 2027.") The balance panel and the calendar's markers refresh in the background, as after adding an entry. The confirmation stays until an input changes or Calculate is pressed. Because no result is shown any more, the page does not recalculate when the refreshed `/api/me` arrives, so no advice ever counts the new payments twice.
5. **On the calendar.** Each payment is a planned expense with the chosen description and the "↻ Repeats monthly on the 15th, until December 15, 2029" line (or "on the last day"). Edit and delete offer "only this entry" / "this and all future entries", like any repeat.

### Date rules

The first payment date decides the day every later payment lands on:

- **Day 1–28** (and not the month's last day): monthly on that day.
- **The last day of its month** (Jan 31, Apr 30, Feb 28 in a common year, Feb 29 in a leap year): monthly on the last day of every month.
- **Any other 29th or 30th** (e.g. January 30, March 29): refused with "Choose a first payment date from the 1st to the 28th, or the last day of a month".

The last payment is the term-th date of that rule: for a day d, the first date plus (term − 1) months; for the last day, the last day of the month (term − 1) months after the first. It must be on or before 2100-12-31.

Examples:

| First payment | Term | Payments |
|---|---|---|
| 2027-01-15 | 36 | 2027-01-15, 2027-02-15, 2027-03-15 … last 2029-12-15 |
| 2027-01-31 | 3 | 2027-01-31, 2027-02-28, 2027-03-31 |
| 2027-04-30 | 2 | 2027-04-30, 2027-05-31 |
| 2028-02-29 | 2 | 2028-02-29, 2028-03-31 (leap year, last day) |
| 2028-02-28 | 2 | 2028-02-28, 2028-03-28 (not the last day in a leap year: day 28) |
| 2027-02-28 | 2 | 2027-02-28, 2027-03-31 (last day in a common year) |
| 2027-01-30 | any | refused (day rule) |
| 2098-01-15 | 36 | last 2100-12-15: allowed |
| 2098-01-15 | 37 | last would be 2101-01-15: refused |

### Server

Two requests, same JSON body:

```
{"loanAmount": "5000.00", "termMonths": 36, "interestRate": "7.5",
 "firstPaymentDate": "2027-01-15", "description": "Loan payment"}
```

- `POST /api/loan-payments/check` → 200 with the plan; saves nothing.
- `POST /api/loan-payments` → 201 with the plan; saves the payments.

The plan:

```
{"monthlyPayment": "155.54", "paymentCount": 36,
 "firstPaymentDate": "2027-01-15", "lastPaymentDate": "2029-12-15",
 "firstDates": ["2027-01-15", "2027-02-15", "2027-03-15"],
 "description": "Loan payment"}
```

Both are for the logged-in user (session and CSRF as for every other request; 401 when logged out). Errors are 400 `{"message": ...}`, first problem wins, in this order:

1. Loan amount, term, rate: the estimator's own checks and messages, in its order (`LoanEstimateService`).
2. First payment date: missing → "Enter a first payment date"; outside 2000–2100 → "Enter a date between 2000 and 2100"; a 29th or 30th that isn't the month's last day → "Choose a first payment date from the 1st to the 28th, or the last day of a month".
3. Last payment after 2100-12-31 → "The last payment would be after December 31, 2100. Choose an earlier first payment date".
4. Description over 100 characters → "Description can be at most 100 characters".

Saving:

- The monthly payment comes from `LoanMath.monthlyPayment` with the request's inputs, never from the browser.
- A term of 2 or more saves one repeat through `BalanceService.addEntry`: date = first payment, amount = payment, EXPENSE, planned, the description, and a repeat of kind MONTHLY_DAYS with month days `["d"]` or `["LAST"]`, ending ON_DATE at the last payment date. The server confirms the repeat produces exactly `termMonths` dates before saving (a guard against the two rules drifting apart; a mismatch is a server error, not a user message).
- A term of 1 saves one plain planned expense, with no repeat. *(My call: a one-copy repeat would show "↻ Repeats monthly… until" for a single payment.)*
- All of a save happens in one transaction, as adding a repeat already does.

### Frontend

- `LoanEstimatorPage` gains the button, the pop-up, the confirmation, and a new prop `onPaymentsAdded()` that `MonthlyCalendarPage` wires to what it does after an entry is added: refresh `/api/me` and reload the month on screen.
- The pop-up is new (e.g. `components/LoanPaymentsDialog.js`) and uses the existing `Modal`. It receives the inputs the shown result was calculated from (the cleaned values the page already keeps), the monthly payment and the term.
- A new service call (e.g. in `services/loanService.js`) for each request.
- Dates are shown with the app's existing long and short date formats.

### My calls

- **The "Last payment" line is on the check step only**, not step 1, so the date shown always comes from the server's answer.
- **A blank description falls back to "Loan payment"** (on the server), so a payment is never nameless on the calendar.
- **Past first payment dates are allowed** (from 2000), for a loan the user already has.
- **Every payment is the same amount.** The payment is rounded up to the cent, so in reality the last payment would be a few cents less; that is ignored.
- **A term of 1 saves a single entry**, as above.
- **The starting-balance rules don't change:** loan payments are expenses, so they never become the starting balance.

## Left to the builder

- Class names, and whether the loan checks are shared by extracting them from `LoanEstimateService` or by calling it.
- Where the plan is built (a small Spring-free class for the date rule is easiest to test).
- The exact layout and CSS of the pop-up and the button, matching the existing pop-ups and the estimator.
- Test split between service tests, API tests and component tests; every example in the table above should be a test on the server.
