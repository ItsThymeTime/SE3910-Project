# Add Income/Expense (Balance Adjustment View, part 1) — Design

**Date:** 2026-12-08
**Status:** Draft for approval
**Builds on:** the Monthly Calendar View (`docs/superpowers/specs/2026-12-08-monthly-calendar-design.md`, merged to `main` in PR #1)

## Intent

The README's Balance Adjustment View says the user must be able to enter **planned and unplanned expenses and incomes**. Until now, the only entry a user could make was their starting balance, so the calendar could only show demo data. This round lets users record their own incomes and expenses from the main page. The rest of the README (savings goals, target balance, over/under budget, the Loan Estimator) depends on real entries.

Two things matter most to the user:
- **No accidental entries.** Every entry is checked by the user on a confirmation screen before it is saved.
- **Nothing is guessed for the user.** Income vs expense and planned vs unplanned are always the user's explicit choice.

## Goals

- An **"Add income/expense"** button under the current balance in the right-hand panel.
- **Any day** on the calendar can be clicked. Its pop-up lists that day's entries or says there are none, and offers "Add income/expense" with the date filled in.
- A **two-step pop-up**: (1) the form, (2) "Check your entry" with **Confirm** and **Continue editing**.
- On Confirm: the entry is saved for the logged-in user, the calendar shows its marker (same symbols as now), and the balance under the welcome message updates.
- The backend re-checks everything, so bad data can't be saved even without the screen.

## Non-goals (later rounds)

- **Deleting entries.** Required by the README but deferred to the next round at the user's request.
- Editing an entry after it's saved.
- Savings goals, target balance, over/under budget, Loan Estimator.
- All stretch goals (recurring entries, etc.).

## Anti-goals (would be a failure even if it "works")

- An entry is saved without the user pressing **Confirm**.
- An entry is saved with an income/expense or planned/unplanned choice the user didn't make.
- **Continue editing** loses anything the user typed or chose.
- The balance counts entries dated in the future.
- A user can add an entry to another user's account.

## Constraints

- Same stack and structure as the calendar round: Spring Boot 3.5.16 / Java 17, package `com.mockbank.budget` (by layer), CRA React 19, MySQL `budget_app`.
- **No database change.** `balance_adjustments` already has every column needed (`adjustment_date`, `amount DECIMAL(12,2)` with CHECK > 0, `type` INCOME/EXPENSE, `planned`, `description` VARCHAR(100) NULL).
- Reuse the existing pieces: `Modal`, `Marker`, `parseAmountInput`, `formatMoney`, `formatLongDate`, the `apiClient` (CSRF, 401 handling), and the page's existing refresh of the balance and month.
- **One pop-up on screen at a time.** No pop-ups stacked on other pop-ups.

## Approaches considered

| Decision | Options considered | Chosen | Why |
|---|---|---|---|
| Future-dated entries and the balance | A: balance stays "as of today", and future entries count once their date arrives · B: balance includes every entry | **A** | User's choice. Matches the README's later "target balance for the current day vs actual". |
| Description | A: optional text box · B: none | **A, optional** | User's choice. Without it every entry shows as "Balance change" in the day pop-up. |
| Pre-selected choices | A: nothing pre-selected · B: defaults such as Expense/Unplanned | **A** | User's choice. The user can't continue until both choices are made. |
| Allowed dates | A: Jan 1, 2000 – Dec 31, 2100 · B: one year back or ahead · C: any real date | **A** | User's choice. Catches typos like 0202 or 20266, but still allows past and far-ahead planned entries. |
| How the two steps are built | A: one pop-up with two steps · B: two pop-ups coordinated by the page · C: confirmation stacked on the form | **A** | User's choice. The typed values live in one place, so Continue editing can't lose them. Simpler focus and Esc handling than stacked pop-ups. |
| Calendar after saving an entry in another month | A: jump to that month · B: stay on the month being viewed | **B** | User's choice. The user navigates there themselves. |
| Clicking days | Only marked days · every day of the month | **Every day** | User's request. Empty days say so, and any day offers "Add income/expense" with its date. |
| Where Confirm/Cancel lead when started from a day | A: back to that day's pop-up · B: back to the calendar | **A** | User's choice. After Confirm the day's list shows the new entry, which proves it was saved, and another can be added. |
| Deleting entries | This round · next round | **Next round** | User's choice. |

## Design

### Backend

**New endpoint: `POST /api/adjustments`** (session required, CSRF header required, like every other write)

Request body:
```json
{ "date": "2026-12-15", "amount": "950.00", "type": "EXPENSE", "planned": true, "description": "Rent" }
```
- `description` may be missing, `null` or blank. It is trimmed, and blank is stored as `NULL`.

Response: `201` with the saved entry in the same shape `GET /api/adjustments` already returns (`{id, date, amount, type, planned, description}`).

The entry always belongs to the logged-in user, taken from the session (`Principal`) exactly like the existing endpoints. The body has no user field, and any user id or username in it is ignored.

Checks (in `BalanceService`), each answering `400 {"message": ...}`:

| Problem | Message |
|---|---|
| amount missing, zero or negative | `Amount must be more than $0.00` |
| more than 2 decimal places | `Use at most 2 decimal places` |
| more than 9,999,999,999.99 | `Amount is too large` |
| date missing | `Enter a date` |
| date before 2000-01-01 or after 2100-12-31 | `Enter a date between 2000 and 2100` |
| type missing | `Choose Income or Expense` |
| planned missing | `Choose Planned or Unplanned` |
| description over 100 characters (after trimming) | `Description can be at most 100 characters` |
| body that isn't valid JSON, or has a badly formatted date or an unknown type | A 400 with a readable message. Exact wording is the builder's call. *Today every unreadable body answers "Amount must be a number"; this endpoint must not show that message for a bad date or type.* |

- `planned` must be a JSON boolean. Missing means "not chosen", so the request object uses `Boolean` (nullable), not `boolean`.
- Amounts are stored with scale 2, as the starting balance already is.
- **Balance:** unchanged. It is still the sum of income − expense dated **today or earlier**. A future entry appears on the calendar immediately and counts toward the balance from its date onward.
- The starting-balance endpoint and its rule are unchanged ("only while the user has no entries", else 409). Once any entry exists, the starting-balance pop-up no longer appears. A user who skipped it can record their starting balance as an unplanned income through the new form.

### Frontend

**`services/adjustmentService.js`:** new `addAdjustment({ date, amount, type, planned, description })` that posts to `/api/adjustments`.

**Right-hand panel (`MonthlyCalendarPage`):**
- An **"Add income/expense"** button directly **under the balance amount**, centred, styled as the green primary button (`.modal-button` look).
- It opens the add pop-up with the date set to **today**. Confirm or Cancel returns to the calendar.
- **Phones (below 768px):** the panel's top row stays "Current balance $X · Log out", and the button sits on its own centred line below it. *(Builder's proposal, accepted with the design: flag it if it looks wrong.)*

**Calendar grid (`CalendarGrid`):**
- **Every day of the shown month is a button** (today included). The blank cells before the 1st and after the last day stay plain and unclickable.
- Accessible names: marked days keep "December 1, 2 balance changes"; empty days are "December 3, no balance changes".
- Empty days get the same hover style marked days have now. Markers, the today outline, and the 6-week fixed height are unchanged.

**Day pop-up (`DayDetailsDialog`):**
- Title stays the long date ("Thursday, December 3, 2026").
- With entries: the list as now.
- With none: the text **"No income or expenses on this day."**
- Actions: **"Add income/expense"** (styled as a link) and **Close** (primary).
- "Add income/expense" closes the day pop-up and opens the add pop-up with the **date set to that day** (still editable).
- **When the add pop-up finishes (Confirm or Cancel), the same day's pop-up opens again.** After Confirm it lists the new entry once the month's data has refreshed. If the user changed the date to a different day, it still returns to the day they started from.

**Add pop-up (`AddAdjustmentDialog`, new): one pop-up, two steps.**

Props: `initialDate` ("YYYY-MM-DD"), `onSaved(adjustment)`, `onClose()`, `onSessionExpired()`.
The form values live in this component for its whole life, so switching between steps never loses them.

*Step 1: title "Add income or expense"*
- Fields, in this order:
  1. **Amount ($)**: text box (`inputMode="decimal"`). The cursor starts here.
  2. **Description (optional)**: text box, at most 100 characters (`maxLength=100`).
  3. **Date**: native date picker (`type="date"`, `min="2000-01-01"`, `max="2100-12-31"`), starting at `initialDate`.
  4. **Type**: radio group "Income / Expense", nothing selected.
  5. **Timing**: radio group "Planned / Unplanned", nothing selected.
- Native radio groups do the "selecting one clears the other" behaviour.
- Buttons: **Cancel** (link style) and **Submit** (primary).
- **Submit** checks every field at once and shows each problem **under its own field**:
  - Amount: "Enter an amount", "Enter a number, like 1500 or 1500.00", "Amount must be more than $0.00", "Use at most 2 decimal places", "Amount is too large". These come from `parseAmountInput`, with two changes. *(My call, settled after the review.)*
    - The "more than $0.00" wording is set by the caller. The starting-balance pop-up keeps "Starting balance must be more than $0.00", and the add form says "Amount must be more than $0.00".
    - `parseAmountInput` gains the "Amount is too large" check (over 9,999,999,999.99, the limit the backend already enforces). This applies to both pop-ups.
  - Date: "Enter a date" (empty or incomplete); "Enter a date between 2000 and 2100".
  - Type: "Choose Income or Expense". Timing: "Choose Planned or Unplanned".
- If anything is wrong, it stays on step 1 and moves focus to the first field with a problem. If everything is valid, it moves to step 2.
- **Cancel, ×, Esc or a click outside** closes the pop-up without saving. Nothing is kept for next time.

*Step 2: title "Check your entry"*
- A summary list:
  - **Amount** "$950.00";
  - **Type**, with the calendar marker the entry will get (e.g. ● for planned expense), then "Expense";
  - **Timing** "Planned";
  - **Date** in long form, "Tuesday, December 15, 2026";
  - **Description**, or "None" if blank.
- One sentence about the balance:
  - dated today or earlier: "This will add $950.00 to your balance now." / "This will subtract $950.00 from your balance now."
  - dated after today: "This will add/subtract $950.00 … on December 15, 2026."
- Buttons: **Continue editing** (link style) and **Confirm** (primary).
- **Continue editing, ×, Esc and a click outside all go back to step 1** with every value still filled in. Step 2 never discards the entry.
- **Confirm:**
  - shows "Saving…" and is disabled while the request runs, with a guard against a double click;
  - **on success:** calls `onSaved(adjustment)` and the pop-up closes;
  - **on a 401:** calls `onSessionExpired()`, which returns to login;
  - **on any other error:** shows the message in step 2 (`role="alert"`). The user can try Confirm again or go back with Continue editing.

*Focus and in-flight behaviour (my calls, settled after the review):*
- Moving to step 2 puts the keyboard focus on **Confirm**. Going back to step 1 puts it on **Amount**.
- **While Confirm is saving**, Continue editing, ×, Esc and a click outside do nothing. This avoids leaving the screen while the save may still succeed.
- On step 1, ×, Esc and a click outside behave exactly like **Cancel**, including returning to the day's pop-up when the form was opened from a day.

**After a successful save (page):**
- refresh the balance (`onMeChanged`, as the starting balance already does);
- re-fetch the **currently shown** month. The calendar stays on that month even if the entry is in another one;
- if the add pop-up was opened from a day, reopen that day's pop-up.

### Errors and edge cases

- Any `401` (session expired) returns to the login page, as everywhere else.
- The browser's date picker may let a user type a partial date. An empty or partial date counts as "Enter a date".
- "Today" for the step-2 sentence is the browser's date, which is the same machine as the server in development (as in the calendar round).
- A day clicked in a month outside 2000–2100 pre-fills an out-of-range date, which the form rejects with the date message. That's acceptable.

### Tests

- **Backend (MockMvc + H2, existing style):**
  - saves a valid entry for the logged-in user and returns 201 with its fields;
  - the entry is owned by the session user, even if the body names another user;
  - each row of the checks table gives its 400 message;
  - blank description is stored as null;
  - a future-dated entry doesn't change `/api/me`'s balance, and a today/past one does;
  - without a session → 401; without a CSRF token → 403.
- **Frontend (Jest + RTL, services faked):**
  - **Add pop-up:**
    - opens with the cursor in Amount, the date pre-filled, and no radios selected;
    - choosing one radio clears the other in its group;
    - Submit with nothing filled shows all four messages and sends nothing;
    - out-of-range date message;
    - valid Submit shows step 2 with the right summary, marker and balance sentence (past vs future);
    - Continue editing keeps every value, and so do Esc and × on step 2;
    - Confirm sends the right request once (double click guarded);
    - errors stay in step 2;
    - a 401 calls `onSessionExpired`.
  - **Calendar grid:** empty days are clickable with "no balance changes" names; blanks outside the month are not.
  - **Day pop-up:** empty-day text; "Add income/expense" button.
  - **App flow:**
    - the panel button opens the form with today's date;
    - after Confirm the balance and month refresh, and the calendar stays on the shown month;
    - starting from a day, Confirm and Cancel each return to that day's pop-up.
- **End to end (headless browser, real MySQL):**
  - add a past/today expense and see the balance drop and the marker appear;
  - add a future planned income: the marker appears and the balance is unchanged;
  - Continue editing keeps values;
  - add from an empty day and return to its pop-up showing the entry;
  - check the phone layout.

## Left to the builder

- Exact spacing, sizes, and CSS class names within the existing look (green `#006648`, tint `#ebf3ee`, divider `#c9ddd1`, link-style secondary buttons).
- Wording of the malformed-JSON 400 message.
- How the page tracks "opened from day X" (state shape) and component file names other than those named above.
- The order of steps within the plan.
