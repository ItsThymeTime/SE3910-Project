# Savings Goals, Target Balance and Over/Under Budget (Monthly Calendar View) — Design

**Date:** 2026-12-09
**Status:** Draft for approval
**Builds on:** the Monthly Calendar View and the Balance Adjustment View (add and delete), all on `main`.

## Intent

The README's Monthly Calendar View has three requirements still missing:
- the user can define **monthly savings goals**, "the amount by which they would like their account to increase over the course of each month";
- the page shows a **target balance for the current day**, based on the day of the month, the monthly goal and the month's starting budget (example: start $500, goal $300, day 10 of a 30-day month → (10/30) × 300 + 500 = $600);
- the page shows how far the user is **over or under budget**, comparing today's target with today's actual balance.

This round adds all three, which finishes the Monthly Calendar section of the README. The Personal Loan Estimator, built next, will compare a loan's effect against this savings goal.

What matters to the user:
- **Goals carry forward, for a length the user chooses.** A goal runs for a set number of months, for example 4 or 12, and the user can remove it.
- **History stays true.** A month keeps the goal it had, even after the goal ends, is replaced or is removed.
- **The first month is fair.** Someone who starts a goal mid-month, or has just entered their starting balance, isn't judged on days before the goal existed.
- **The README's words.** The result says "over budget" or "under budget".

## Goals

- A **savings goal box** in the right-hand panel, under "Add income/expense". It shows:
  - the goal;
  - the month it runs through;
  - **Target for today**;
  - "**$X over budget**" (red), "**$X under budget**" (green) or "**On target**".
- **Set savings goal**, **Change goal** and **Remove goal**, through pop-ups.
- The backend works out the target and the over/under result and sends them with `/api/me`. The panel then updates whenever the balance does, including after adding or deleting an entry.

## Non-goals

- Showing goals or results for months other than the current one. Past goals are stored, but not displayed anywhere this round. *(User's choice: "today only".)*
- The Personal Loan Estimator and its advice: next round.
- Goals that start in a future month, more than one goal at a time, and all stretch goals.

## Anti-goals (a failure even if it "works")

- Changing or removing a goal rewrites the goal a past month had.
- The target uses a future-dated entry, or the browser's clock instead of the server's.
- A user whose balance is below target is told they are "under budget". The wording is backwards to the README's meaning of "over budget = spent too much".
- A user sees or changes another user's goal.
- Two pop-ups show at once.

## Constraints

- Same stack as before: Spring Boot 3.5.16 / Java 17, package `com.mockbank.budget` (by layer), CRA React 19, MySQL `budget_app`.
- **Schema change:** a new table, `savings_goals`.
  - The app validates the schema at startup (`spring.jpa.hibernate.ddl-auto=validate`), so existing databases need a one-time script, `backend/database/migrations/002-savings-goals.sql`.
  - `setup.sql` gains the same table for fresh installs.
- **"Today"** is the server's, from the injected `Clock`. Backend tests use the fixed today **2026-12-08** (`FixedClockConfig`); December 2026 has 31 days.
- **Balance rule unchanged:** income − expense dated on or before a date (`balanceAsOf`).
- Reuse `Modal`, `parseAmountInput`, `formatMoney`, `apiClient`, the page's `onMeChanged` refresh, and the one-pop-up-at-a-time / `inert` rule.

## Approaches considered

| Decision | Options | Chosen | Why |
|---|---|---|---|
| How goals relate to months | A: one standing goal · B: a goal per month · C: a goal that carries forward | **C, plus a length in months and a Remove option** | User's choice. History stays true without re-entering a goal every month. |
| What the amount means | A: per month · B: total for the period | **A, per month** | User's choice. Matches the README; the target formula stays exact; the Loan Estimator gets a monthly number. The pop-up shows the total as a helper line. |
| Starting budget for the month | A: balance before the 1st · B: balance at the end of the 1st | **A, with a first-month fix** | User's choice. A month's own entries (paydays on the 1st included) count as that month's activity. In the month a goal is set, it starts from that day's balance. |
| Wording of the result | A: "over / under budget", with the target shown · B: "behind / ahead of target" | **A** | User's choice: the README's words. |
| Other months | A: the panel always describes today · B: also a line for the viewed month | **A** | User's choice. The smallest build that meets the README. |
| Where the numbers are worked out | A: the backend, added to `/api/me` · B: the frontend from raw pieces | **A** | User's choice. One source of truth, the server's clock, and the existing refresh updates the panel for free. The Loan Estimator can reuse it. |
| A goal before any entries | A: require a starting balance first · B: allow it | **A** | User's choice. Otherwise a late starting balance counts as saving ("$5,000 under budget"). |
| Storage | A table of goals · columns on `users` | **Table** | Columns can hold only one goal, so they can't keep history. |

## Design

### Data: `savings_goals`

```sql
CREATE TABLE IF NOT EXISTS savings_goals (
    id             BIGINT        NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id        BIGINT        NOT NULL,
    monthly_amount DECIMAL(12,2) NOT NULL CHECK (monthly_amount > 0),
    start_date     DATE          NOT NULL,   -- the day the goal was set
    months         INT           NOT NULL CHECK (months BETWEEN 1 AND 120),
    stopped_on     DATE          NULL,       -- the day it was replaced or removed; NULL while it runs its course
    CONSTRAINT fk_goals_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    INDEX idx_goals_user (user_id)
);
```

- New JPA entity `SavingsGoal` (in `domain`; the agreed entity list already names it) and `SavingsGoalRepository`.
- **The months a goal covers:** from the month of `start_date` up to its **last month** = start month + `months` − 1, both inclusive.
  - If `stopped_on` is set, coverage ends **before** the month of `stopped_on`. That month instead has the replacement goal, or no goal if it was removed.
  - A goal stopped in its own start month covers no month at all.
  - So when a goal is replaced mid-month, **that month's goal is the replacement**. For example, goal A set Dec 1 and replaced by B on Dec 20 gives December goal B. This is intended: the month is judged by the goal in force at its end.
- **The goal for today** is the one whose `stopped_on` is null, whose `start_date` is on or before today, and whose last month is on or after today's month. There is at most one, because the service stops the old goal before saving a new one.

### Backend: the numbers (`SavingsGoalService`)

Notation: today = *d*th day of a month with *D* days, and *goal* = the monthly amount. Balances come from `balanceAsOf`.

- **No goal for today:** no target and no result.
- **A normal month** (the goal started in an earlier month):
  `target = balanceAsOf(last day of previous month) + goal × d / D`
- > **Replaced on 2026-12-09** by `2026-12-09-savings-goal-first-day-design.md`: every first month, the 1st included, now uses `balanceAsOf(s − 1) + start_day_total + goal × (d − s) / D`. The rule below is kept for history.
- **The goal's first month** (it was set this month on day *s*, where *s* > 1). *(My call: a goal set **on the 1st** uses the normal-month rule above. It existed for the whole month, so the README's formula applies exactly.)*
  `target = balanceAsOf(start_date) + goal × (d − s) / D`
  - On the day it's set, the target equals that day's balance, so the user is on target.
  - The target grows at the same daily pace as a normal month.
  - Both bases are worked out from entries on every request, so a backdated entry added or deleted later updates them.
- The target is rounded to cents (HALF_UP) at the end. Use enough scale in the division so the README example is exact: start 500, goal 300, day 10 of 30 → 600.00.
- **actual** = `currentBalance` (entries dated today or earlier), as now.
- **difference = actual − target**, rounded to cents:
  - 0.00 → `ON_TARGET`;
  - more than 0 → `UNDER_BUDGET` (the user has saved more than planned);
  - less than 0 → `OVER_BUDGET` (the user has spent more than planned).

  The amount shown is the absolute value.

### Backend: API

**`GET /api/me`** (and the login response, which returns the same `AccountSummary`) gains `savingsGoal`. It is `null` when there's no goal for today, otherwise:

```json
{ "monthlyAmount": "300.00", "months": 12, "startDate": "2026-12-09", "lastMonth": "2027-11",
  "target": "1590.00", "difference": "73.60", "status": "UNDER_BUDGET" }
```

Money values are strings, as `balance` already is. `difference` is always zero or positive; `status` gives the direction.

**`POST /api/savings-goal`** with body `{"monthlyAmount": "300", "months": 12}`. It needs a session and the CSRF header.
- **A starting balance comes first** (user's choice). If the user has no entries at all, the answer is **409** `{"message": "Add your starting balance before setting a savings goal"}` and nothing is saved. This check comes after the field checks.
- It sets a goal starting **today**. If a goal is running, that one gets `stopped_on = today` first. Both happen in one transaction.
- It answers **201** with the new `savingsGoal` object, in the same shape as above.
- Checks, each giving 400 `{"message"}`:
  - amount missing, zero or negative → "Amount must be more than $0.00";
  - more than 2 decimal places → "Use at most 2 decimal places";
  - over 9,999,999,999.99 → "Amount is too large";
  - `months` missing, not a whole number, or outside 1–120 → "Enter a length from 1 to 120 months";
  - an unreadable `monthlyAmount` → "Amount must be a number";
  - an unreadable `months` → "Enter a length from 1 to 120 months". This extends `ApiExceptionHandler`'s per-field switch.

**`DELETE /api/savings-goal`**: needs a session and the CSRF header.
- It stops the goal for today (`stopped_on = today`) and answers **204**.
- With no goal for today it answers **404** `{"message": "You don't have a savings goal"}`.

The user always comes from the session (`Principal`), as in every other endpoint. There is no goal id in any request, so another user's goal can't be named.

### Frontend: panel (`MonthlyCalendarPage`)

Under "Add income/expense", above Log out:

```
  Savings goal: $300.00 a month
  through November 2027
  Target for today      $1,590.00
  $73.60 under budget            (green; "over budget" in red; "On target" in neutral)
  Change goal · Remove goal       (link-style buttons)
```

- With `savingsGoal === null` and the user **has entries** (`hasAdjustments`): the text "No savings goal" and a **Set savings goal** button.
- With `savingsGoal === null` and **no entries**: the text "Add your starting balance before setting a savings goal", with no button. The user's choice: otherwise a starting balance entered after the goal would count as saving and show "$5,000 under budget".
- A running goal is always shown, even if the user has since deleted every entry. *(My call: the gate only stops a goal being set; removing one is always allowed.)*
- "through November 2027" comes from `lastMonth`.
- The status line is plain text; the colour is extra, not the only signal.
- Phones (below 768px): the box follows the panel's existing stacked layout. Exact styling is the builder's call; nothing may overlap and there must be no sideways scroll.
- The box always describes **today**, whichever month the calendar shows.

### Frontend: pop-ups

**`SavingsGoalDialog`.** Title "Set savings goal", or "Change savings goal" when a goal exists.
- When changing, a line shows the current goal: "Your current goal: $300.00 a month through November 2027. The new goal replaces it from today."
- **Fields**, nothing pre-filled:
  - **Amount per month ($)**: text box with `inputMode="decimal"`, checked with `parseAmountInput` ("Amount must be more than $0.00" for zero). It gets focus.
  - **Length (months)**: text box with `inputMode="numeric"`. It must be a whole number from 1 to 120, else "Enter a length from 1 to 120 months".
- **Total line:** once both fields are valid, a line under them reads "$300.00 a month for 12 months = $3,600.00 in total". Otherwise it isn't shown.
- **Buttons:** **Cancel** (link style) and **Save**.
  - **Save** checks both fields and shows each problem under its field (as the add pop-up does).
  - When both are valid, it sends `POST /api/savings-goal`. While saving, it shows "Saving…" and both buttons are disabled.
  - **Success:** `onMeChanged()`, then close.
  - **401:** `onSessionExpired()`.
  - **409** (no entries, for example all deleted in another tab): the message shows in the alert.
  - **Other errors:** shown in an alert, and the pop-up stays open.
- **Cancel, ×, Esc or a click outside** close it without saving; these are ignored while saving.

**`RemoveGoalDialog`.** Title "Remove savings goal".
- Text: "Remove your savings goal? Past months keep their goal."
- Buttons **Cancel** and **Remove**. "Remove" is the red danger style from the delete pop-up.
- On success: `onMeChanged()`, then close.
- A **404** counts as done (there was no goal to remove), so it also refreshes and closes.
- **401** → `onSessionExpired()`. Other errors show an alert. Nothing can close the pop-up while it's removing.

**Page:**
- New state for the goal pop-up (`null | 'set' | 'remove'`), included in `popupOpen`, so the page behind is inert.
- Only one pop-up at a time.
- The starting-balance pop-up rule is unchanged.

### Demo data and scripts

- `setup.sql`: add the `savings_goals` table.
- `migrations/002-savings-goals.sql`: creates the table on an existing database. It has a header comment with run instructions, as in `001`.
- `seed-demo-data.sql`: if demouser has **no goal running today** (no row, or only ended or stopped ones), give them $300.00 a month for 12 months, starting the 1st of the current month. ~~The panel then shows a normal-month target from the start.~~ Since `2026-12-09-savings-goal-first-day-design.md`, the seeded month uses the first-month rule: the goal freezes demouser's entries on the 1st ($550.00 with the sample entries), so target = 550 + 300 × (d − 1) / D. Later months use the normal-month rule.

## Testing (what must be proven)

**Backend** (MockMvc + H2, fixed today 2026-12-08, December = 31 days):
- **Normal month:** a goal of $310/month that started in November, and entries totalling $500 before December 1 give `target = 500 + 310 × 8/31 = 580.00`.
- **README example:** as a service-level test with an explicit date: start 500, goal 300, day 10 of a 30-day month → 600.00.
- ~~**A goal started on the 1st** uses the normal-month rule: base = the balance before the 1st, so an income dated the 1st counts as saving.~~ Replaced by the tests in `2026-12-09-savings-goal-first-day-design.md`.
- **First month:** a goal set today through `POST` → `ON_TARGET`, with target = today's balance. A goal with `start_date` 2026-12-03 → target = balance at end of Dec 3 + 310 × 5/31.
- **Status:** actual above target → `UNDER_BUDGET` with a positive difference; below → `OVER_BUDGET`; equal → `ON_TARGET` with "0.00".
- **Future entries are ignored:** an entry dated tomorrow changes neither actual nor the base.
- **Coverage:**
  - a goal whose last month was November → `savingsGoal: null` in December;
  - a 1-month goal set today covers December only;
  - `lastMonth` is right across a year boundary (12 months from Dec 2026 → "2027-11").
- **Replacing:** `POST` while a goal runs stops the old one (`stopped_on` = today), and `/api/me` shows the new one. The old row still exists with its original values.
- **Removing:** `DELETE` → 204, then `/api/me` shows `savingsGoal: null`. A second `DELETE` → 404 with the message.
- **Starting balance first:** `POST` for a user with no entries → 409 with the message, and no row is saved.
- **Validation:** every 400 message in the API section, including unreadable `monthlyAmount`/`months`, and `months` of 0, 121 and 1.5.
- **Isolation and security:**
  - another user's goal never appears in your `/api/me`, and can't be removed by your `DELETE`;
  - 401 without a session; 403 without CSRF, with nothing saved or stopped.

**Frontend:**
- **Panel:**
  - no goal shows "No savings goal" and Set savings goal;
  - no goal and no entries shows the starting-balance message and no Set button;
  - a goal shows its amount, "through <Month Year>", the target and each of the three status lines with the right wording and colour class;
  - Change goal and Remove goal open their pop-ups.
- **`SavingsGoalDialog`:**
  - nothing pre-filled, and Amount focused;
  - field errors for every bad input;
  - the total line appears only when both fields are valid, with the exact wording;
  - one request per double click;
  - success calls `onMeChanged` and closes;
  - 401 → `onSessionExpired`;
  - other errors → alert;
  - the "current goal" line appears when changing.
- **`RemoveGoalDialog`:** Remove → `DELETE` → refresh and close; 404 → refresh and close; 401; other errors; no closing while removing.
- **Page / App:**
  - after adding or deleting an entry, the refreshed `/api/me` updates the goal box;
  - the page is inert while a goal pop-up is open.
- **End-to-end in a real browser against MySQL,** after running `002-savings-goals.sql`: set a goal, see on target; add an expense today, see over budget; change; remove; phone layout.

## Left to the builder

- Exact styling of the goal box, within the panel's existing look.
- How the `savingsGoal` block is built inside the backend (a record nested in `AccountSummary`, a separate service), as long as the JSON shape above holds.
- Division scale and the internal names.
