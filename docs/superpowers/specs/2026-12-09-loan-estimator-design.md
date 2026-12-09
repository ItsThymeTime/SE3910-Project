# Personal Loan Estimator — Design

**Date:** 2026-12-09
**Status:** Draft for approval
**Builds on:** the Monthly Calendar View (savings goals included) and the Balance Adjustment View, all on `main`.

## Intent

The README's last required section is the Personal Loan Estimator View:
- inputs for a **Loan Amount**, a **Loan Term (in months)** and an **Interest Rate**;
- a **monthly payment** calculated from those inputs;
- **advice** telling the user when a specific loan would cause their monthly savings to drop below their savings goal, or worse, below zero.

This round builds all three, which finishes the README's required features. The stretch goals (recurring entries, adding loan payments to the calendar) stay out.

What matters to the user:
- **It feels like part of the same page.** The estimator is a second folder tab next to the calendar, not a button in the right panel, so the panel stays uncluttered.
- **The advice is honest about where the user already stands.** If savings are already below the goal or below zero before the loan, the advice says so and says how much further below the loan would put them.
- **The starting balance doesn't count as savings.** It's money the user already had, not money saved this month.

## Goals

- **Folder tabs**, "Calendar" and "Estimator", right above the calendar in the left two-thirds of the page. Choosing Estimator swaps the calendar for the estimator; the right panel doesn't change.
- **An estimator form** with Loan amount, Loan term (months) and Interest rate (% per year), and a Calculate button.
- **A result** showing the monthly payment, this month's savings, savings after the payment, the savings goal (when there is one) and one advice message.
- **A starting-balance flag** on entries, so "this month's savings" can leave the starting balance out.
- The backend does all the money maths and writes the advice; the page shows what it gets back.

## Non-goals

- Saving loans, or any `Loan` table. Each estimate is calculated fresh and kept only in the page.
- Adding loan payments to the calendar (a README stretch goal).
- Showing the starting-balance flag anywhere on screen.
- A routing library or page addresses; the browser's Back button doesn't move between tabs.
- Amortisation schedules, total interest, or anything beyond the three README items.

## Anti-goals

- Old results next to new inputs: a result must never be shown beside inputs it wasn't calculated from.
- Rounding drift: no money maths in JavaScript numbers.
- A paycheck mistaken for the starting balance after the real one is deleted.

## Approaches

**Where the estimate is calculated** (user picked A):
- **A. The backend calculates everything (chosen).** A new endpoint takes the three inputs and returns the payment, the savings figures, the goal and the advice. All money maths is `BigDecimal` in Java, like the goal target. The page asks again when the data behind a shown result changes.
- **B. `/api/me` carries this month's savings and the browser does the rest.** No new endpoint and it updates for free, but the payment and comparisons would be JavaScript number maths, which this app has avoided (money travels as strings).
- *Dropped:* the browser working out this month's savings from the calendar's entries. The calendar loads whichever month is being viewed, and the starting-balance rule would live in two places.

**How the user reaches the estimator** (user's own design, a variation on a separate page):
- **Chosen: folder tabs above the calendar.** The left area swaps between the calendar and the estimator; the panel stays.
- *Considered:* a "Personal Loan Estimator" button in the right panel opening a separate page (clutters the panel); a pop-up (less of a "view", cramped); a separate page with React Router (adds the first new library for Back-button support nobody asked for).

**What "monthly savings" means** (user picked A):
- **A. This month's income minus expenses (chosen):** every entry dated in the current calendar month, planned and unplanned, past and future days, except the starting balance.
- *Considered:* an average over past full months (nothing to show for a new user); typing usual income and expenses into the estimator (ignores the app's data).

**How the starting balance is recognised** (user picked a flag column):
- **Chosen: a `starting_balance` column on entries** that marks the user's very first income, whatever its description.
- *Considered:* matching the description "Starting balance" (no schema change, but a regular entry with that description would be left out).

**What happens when the flagged entry is deleted** (user picked A):
- **A. The flag never moves (chosen).** The user simply has no starting balance any more; later incomes all count as savings.
- **Refined by the user:** the flag is handed out again only when the current balance hits $0, and (user picked B) only when a delete brings it there, not spending.
- *Considered:* moving the flag to the next earliest income, or to the next income entered (both risk leaving a paycheck out of savings).

**Advice when savings are already below the goal or zero** (user picked B):
- **B. Say so, and say how much further below the loan puts them (chosen).**
- *Considered:* basing the advice only on where savings end up (fewer messages, but less informative).

## Design

### 1. Starting-balance flag (backend and database)

**Rules (user decisions unless marked):**
- Each user has a **"waiting for a starting balance" marker**. A new user starts with it on.
- When the user enters an **income while the marker is on**, that income is flagged `starting_balance = true` and the marker turns off. Planned or unplanned, any description, any date. Expenses are never flagged and don't touch the marker, so if a new user's first entry is an expense, the first income after it is still flagged.
- *My call:* an entry made through the **starting-balance pop-up** (`addStartingBalance`) is **always** flagged and turns the marker off. What the user types there is their starting balance by definition.
- **The flag never moves on its own.** Deleting the flagged entry just removes it; no other entry is flagged.
- **The flag is handed out again only when a delete leaves the user's current balance at exactly $0.00.** "Current balance" is the panel's figure: entries dated today or earlier. Such a delete turns the marker on, so the next income becomes the new starting balance. Reaching $0 by spending never turns the marker on: a paycheck after spending down to $0 counts as savings.
- *My call:* the check is made after every delete, whichever entry was deleted. So deleting, for example, a future-dated entry while the current balance already sits at $0 also turns the marker on. It's rare, and it follows the user's rule as stated.
- *My call:* **one flag at a time.** When a new starting balance is flagged, any older flagged entry of the user's that still exists loses its flag.

**Schema (MySQL uses `ddl-auto=validate`, so this ships as a migration):**
- `balance_adjustments.starting_balance BOOLEAN NOT NULL` (default false).
- `users.awaiting_starting_balance BOOLEAN NOT NULL` (default true, so a user added by SQL starts waiting).
- **`backend/database/migrations/004-starting-balance-flag.sql`**:
  - adds `starting_balance` with `DEFAULT FALSE` and `awaiting_starting_balance` with `DEFAULT TRUE`;
  - back-fills: for each user, the `INCOME` row with the **lowest id** gets `starting_balance = TRUE`, and every user with at least one income gets `awaiting_starting_balance = FALSE`;
  - wraps its UPDATEs in the same save/restore of `sql_safe_updates` as migrations 001 and 003, so it runs under Workbench's safe-update mode.
  - For demouser this flags the "Starting balance" entry; testuser has no entries, so they stay waiting.
  - **Preview first (user decision).** The lowest-id rule is only right if the user's real starting balance hasn't been deleted; otherwise it flags their first paycheck. So the script's header carries a read-only `SELECT` listing, for each user, the entry 004 would flag (id, date, amount, description), with a note to run it first and check the list. Before running 004 on the user's `budget_app`, run that preview and show them the list; run 004 only with their OK.
- `setup.sql` creates both columns; `seed-demo-data.sql` inserts demouser's starting balance with `starting_balance = TRUE` and sets demouser's `awaiting_starting_balance = FALSE`. The seed's header says to run 004 first, the way 002's header names 003.
- Running 004 on the user's `budget_app` needs their OK first.

**Code:** `BalanceAdjustment` gets the `startingBalance` field; `User` gets `awaitingStartingBalance` (true for a new `User`). `BalanceService.addAdjustment`, `addStartingBalance` and `deleteAdjustment` apply the rules above in the same transaction that saves or deletes the entry.

### 2. Loan estimate (backend)

**Endpoint:** `POST /api/loan-estimate`, logged-in users only, the user taken from the session like every other endpoint. It saves nothing. It's a POST so the inputs travel in a JSON body; it goes through the same CSRF handling as the other POSTs.

Request body (my call on names):
```json
{ "loanAmount": 5000.00, "termMonths": 36, "interestRate": 7.5 }
```

**Input limits (my calls; the backend enforces them and answers 400 with `{"message": ...}`):**
- `loanAmount`: $0.01 to $1,000,000.00, at most 2 decimal places.
- `termMonths`: a whole number from 1 to 360.
- `interestRate`: yearly percentage from 0 to 100, at most 3 decimal places (e.g. 7.125).
- Missing or unreadable values get the same kind of message (e.g. "Loan amount must be a number"), through `ApiExceptionHandler` like the existing fields.
- **Watch out:** `ApiExceptionHandler` picks its unreadable-value message by field name alone, and `amount` and `months` already map to the savings goal's messages ("Enter a length from 1 to 120 months"). So the loan request uses its own field names (`loanAmount`, `termMonths`, `interestRate`), each mapped to its own message, and a test pins that an unreadable loan term gets the loan message.

**Monthly payment (my calls):**
- Monthly rate r = rate ÷ 12 ÷ 100.
- Payment = amount × r ÷ (1 − (1 + r)^−months); with a 0% rate, payment = amount ÷ months.
- **Rounded up to the next cent** (user agreed), so the payment is never $0.00 and the loan is fully paid off. Example: $5,000 over 36 months at 7.5% → $155.54.
- Intermediate maths in `BigDecimal` with enough precision (e.g. `MathContext.DECIMAL128`) that rounding up happens only once, at the end.

**This month's savings (user decision):** the sum of incomes minus the sum of expenses over the user's entries dated in **today's calendar month** (today from the injected `Clock`), planned and unplanned, past and future days, **excluding any entry with `starting_balance = true`**. It can be negative.

**Savings goal:** the goal in force today, its monthly amount, the same goal `/api/me` reports as `savingsGoal`. No goal in force today means no goal comparison.

**Advice (user-approved wording, no check marks).** S = this month's savings, P = payment, A = S − P (savings after the payment), G = goal. Money is formatted like the rest of the app ("$1,234.56"); a negative amount is written "-$X" (an ordinary hyphen, the way the app's money format already shows negatives). Meeting the goal exactly (A = G) counts as meeting it, like "On target".

| Code (my call) | When | Level | Message |
|---|---|---|---|
| `MEETS_GOAL` | goal, A ≥ G | good | You'd still meet your savings goal. You'd save $A this month, $(A−G) more than your $G goal. |
| `BELOW_GOAL` | goal, S ≥ G, 0 ≤ A < G | warning | This loan would drop your savings this month to $A, $(G−A) below your $G savings goal. |
| `BELOW_ZERO` | goal, S ≥ G, A < 0 | warning | This loan would drop your savings this month below zero, to -$(−A). That's $(G−A) below your $G savings goal. |
| `ALREADY_BELOW_GOAL` | goal, 0 ≤ S < G, A ≥ 0 | warning | You're already $(G−S) below your $G savings goal this month. This loan would put you $P further below. |
| `ALREADY_BELOW_GOAL_NOW_BELOW_ZERO` | goal, 0 ≤ S < G, A < 0 | warning | You're already $(G−S) below your $G savings goal this month. This loan would put you $P further below, and below zero, to -$(−A). |
| `ALREADY_BELOW_ZERO` | S < 0 (goal or not) | warning | Your savings this month are already below zero, at -$(−S). This loan would put you $P further below zero. |
| `STILL_SAVING` | no goal, A ≥ 0 | good | You'd still save $A this month. |
| `NO_GOAL_BELOW_ZERO` | no goal, S ≥ 0, A < 0 | warning | This loan would drop your savings this month below zero, to -$(−A). |

*My call:* the backend writes the finished message as well as the code, so the browser does no subtraction. The code is there for tests and for choosing the colour.

**Response (my call on names; money as strings, as elsewhere):**
```json
{
  "monthlyPayment": "155.54",
  "monthlySavings": "843.60",
  "savingsAfterPayment": "688.06",
  "savingsGoal": "300.00",
  "advice": "MEETS_GOAL",
  "adviceLevel": "GOOD",
  "message": "You'd still meet your savings goal. You'd save $688.06 this month, $388.06 more than your $300.00 goal."
}
```
`savingsGoal` is `null` when no goal is in force today. `adviceLevel` is `GOOD` or `WARNING`.

### 3. Tabs (frontend)

```
┌──────────────────────────────────────┬──────────────────┐
│ ╱Calendar╲ ╱Estimator╲               │  Welcome, Demo   │
│──────────────────────────────────────│  Balance $…      │
│                                      │ [Add income/exp] │
│   December calendar                  │  Savings goal box│
│     — or —                           │                  │
│   Loan estimator                     │        [Log out] │
└──────────────────────────────────────┴──────────────────┘
```

- Two folder-style tabs, **Calendar** and **Estimator**, at the top of the left area (`calendar-main`), above the month heading. The selected tab looks raised and joined to the area below, like the front folder.
- **Calendar is selected after login.** Switching back to Calendar shows the month the user was viewing, not today's month.
- The right panel looks and works the same on both tabs, including "Add income/expense", the goal box and its pop-ups.
- *My call:* the tabs follow the standard accessible tabs pattern: a `tablist` with two `tab`s and a `tabpanel`; the selected tab has `aria-selected="true"` and is the only one in the Tab order; Left/Right arrows (and Home/End) move between tabs and select them. The page is `inert` under pop-ups as now, tabs included.
- Phones (under 768px): the panel stacks first, as now, with the tabs and their content below it.
- `App.js` doesn't change; `MonthlyCalendarPage` keeps track of the selected tab. The tabs and the estimator are new components (`components/`, and `pages/LoanEstimator/` for the estimator, which is currently empty).

### 4. Estimator (frontend)

```
 Personal Loan Estimator
 Loan amount ($)              [ 5000.00 ]
 Loan term (months)           [ 36      ]
 Interest rate (% per year)   [ 7.5     ]
                              [Calculate]

 Monthly payment                 $155.54
 This month's savings            $843.60
 Savings after the payment       $688.06
 Savings goal               $300.00/month
 You'd still meet your savings goal. You'd save $688.06 this month, $388.06 more than your $300.00 goal.
```

- Calculate (or Enter in any field) checks the inputs in the browser against the same limits, showing each problem under its field the way the goal and entry pop-ups do (`aria-invalid`, `aria-describedby`). If they pass, it calls `POST /api/loan-estimate`. A 400 from the backend shows its message; a lost session goes to the login page like other calls; other failures show an error in the estimator.
- The result shows the five figures (the goal line only when `savingsGoal` isn't null) and the message: green (`#006648`) for `GOOD`, red (`#b3261e`) for `WARNING`, the colours the goal box uses.
- **Changing any input clears the result.**
- **Inputs and result stay when switching tabs**, for as long as the user is logged in; logging out clears them.
- **When `/api/me` refreshes while a result is shown** (an entry added or deleted, a goal set, changed or removed), the estimator calls the endpoint again with the same inputs and replaces the result.
- *My call:* the result is announced to screen readers when it appears (a polite live region), so a keyboard user knows Calculate did something.

## Constraints

- Java 17, Spring Boot 3.5.16, React 19 (Create React App), MySQL `budget_app`; no new libraries.
- MySQL runs with `ddl-auto=validate`: the schema change ships only as migration 004 plus `setup.sql` and the seed.
- Money travels as strings and is calculated in `BigDecimal` on the backend.
- Today comes from the injected `Clock` (tests use 2026-12-08).
- The user always comes from the session.

## Left to the builder

- Class, component and CSS names beyond those given here.
- The tabs' exact styling, within "folder tabs, selected one raised".
- Whether the estimator keeps its state by staying mounted while hidden or by lifting it into the page, as long as the behaviour above holds.
- How the endpoint's validation messages are worded, following the existing "must be …" style.
