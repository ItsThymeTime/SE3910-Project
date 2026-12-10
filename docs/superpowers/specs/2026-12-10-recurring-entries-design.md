# Recurring Entries — Design

**Date:** 2026-12-10
**Status:** Draft for approval
**Builds on:** the Balance Adjustment View (add and delete), the Monthly Calendar View (savings goals included) and the Personal Loan Estimator, all on `main`.

## Intent

The README's first stretch goal:

> Users inputting expenses and incomes should have options to make them recurring monthly, weekly, and/or with more complex methods for recurring dates such as "the first Friday of every month" or "the 12th and 24th of every month."

The user started on the stretch goals once every required README item was built. The repeats they want to cover come from real life:
- **paychecks** every 2 weeks;
- **rent** on the first or the last day of every month;
- **bills** on the first, the middle or the last day of every month.

They also want the README's weekday patterns kept ("the first Friday").

What matters to the user:
- **Deleting works like the iPhone.** When the entry being deleted is part of a repeat, the app asks whether to delete only that entry or that one and all future ones.
- **The person chooses** whether a repeat ends on a date or doesn't end.
- **A repeat is always Planned.** "A recurring unplanned payment does not make sense."

The second stretch goal (adding a loan's monthly payment to the calendar) is not part of this round. This design should make it easy later: it would be a monthly repeat that ends after the loan's term.

## Goals

- **Three kinds of repeat**, chosen in the add pop-up:
  - **every N weeks** (N 1–52, on the start date's weekday);
  - **monthly on day(s)** (any of days 1–31, plus "Last day");
  - **monthly on weekday(s)** (one weekday; any of 1st, 2nd, 3rd, 4th, Last).
- **An optional end:** "No end date" or "Until [date]".
- **Every copy is a real entry.** It appears on the calendar and counts toward the balance, the savings goal and the estimator exactly like a single planned entry.
- **Deleting a copy** asks "Delete only this entry" or "Delete this and all future entries".
- **Copies are recognisable:** the day pop-up and the delete pop-up show how the entry repeats.

## Non-goals

- Editing an entry or a repeat (the app has no edit today; to change a repeat, stop it and add a new one).
- "Every N months", yearly repeats, a 5th weekday, or more than one weekday per weekly repeat.
- Deleting earlier copies of a repeat. Past copies are part of the balance history.
- Repeats in the starting-balance pop-up.
- Adding loan payments to the calendar (the second stretch goal).
- A different marker for repeat copies on the calendar grid.
- Changes to the demo seed data.

## Anti-goals

- **Rewriting the past:** "Delete this and all future entries" must never touch a copy dated before the chosen one.
- **Double copies:** a day that matches a pattern twice (the 31st and "Last day" in December, or the 4th and Last Friday when they're the same day) gets one copy, not two.
- **Silent skipping the user didn't ask for:** a day that a month doesn't have (the 31st in April) is skipped. That's why "Last day" exists. The add pop-up says so next to the day choices.
- **A half-saved repeat:** if saving fails, no copies are saved.
- **Unplanned repeats:** the server rejects them even when a request skips the app's screens.

## Approaches

**How repeats are stored** (user picked A):
- **A. Save every copy as a real entry (chosen).** The rule is stored once, and one ordinary row in `balance_adjustments` is written for each date, linked to the rule. A repeat with no end date is written out to 2100-12-31, the app's last allowed date. The balance, goal, estimator and "$0 balance" calculations stay untouched because they already add up entries. Deleting is just deleting rows. The cost is volume: about 3,900 rows for a weekly repeat with no end that starts this year. The worst case is about 37,000: every day of the month ticked, starting in 2000. MySQL handles that size easily.
- *Considered:* **B. Store only the rule and work out the copies when needed.** Every database sum would need rewriting, "delete only this one" would need a skipped-dates list, and copies would have no ids. *Also considered:* **C. Write copies a year or two ahead and top them up later.** It needs a top-up job, and months past the window look empty.

**How a repeat ends** (user picked A, the person chooses):
- **Chosen:** "No end date" or "Until [date]".
- *Considered:* always requiring an end date (people would make one up for rent); a number of times (awkward for pay).

**What "delete" offers for a copy** (user picked A):
- **Chosen:** "Delete only this entry" or "Delete this and all future entries", like the iPhone.
- *Considered:* also offering "the whole series" (that would change past balances, the starting balance and a goal's frozen first day); always deleting the whole series (you couldn't skip one paycheck).

**Planned or unplanned** (user picked A): repeats are always Planned.

## Design

### 1. Database

New migration `backend/database/migrations/005-recurring-entries.sql`. The same tables go in `backend/database/setup.sql` for fresh databases. MySQL runs with `ddl-auto=validate`, so the entities must match exactly.

New table `recurring_series`, one row per repeat:

| column | type | meaning |
|---|---|---|
| `id` | BIGINT PK auto | |
| `user_id` | BIGINT NOT NULL, FK users ON DELETE CASCADE | owner |
| `kind` | VARCHAR(20) NOT NULL | `EVERY_N_WEEKS`, `MONTHLY_DAYS` or `MONTHLY_WEEKDAYS` |
| `interval_weeks` | INT NULL | N, for `EVERY_N_WEEKS` only |
| `month_days` | VARCHAR(100) NULL | e.g. `1,15,LAST`, for `MONTHLY_DAYS` only, ascending with LAST at the end |
| `weekday` | VARCHAR(9) NULL | `MONDAY` … `SUNDAY`, for `MONTHLY_WEEKDAYS` only |
| `week_ordinals` | VARCHAR(20) NULL | e.g. `1,3,LAST`, for `MONTHLY_WEEKDAYS` only |
| `start_date` | DATE NOT NULL | the add pop-up's Date |
| `end_date` | DATE NULL | the "Until" date; NULL = no end date |

New column on `balance_adjustments`:
- `series_id BIGINT NULL`, with an FK to `recurring_series(id)` `ON DELETE CASCADE` and an index on `(series_id, adjustment_date)`. It is NULL for a single entry.
  - *(My call)* The cascade only matters when a user (and so their series) is deleted. The app itself deletes a series only once it has no entries left.

The migration only adds things, so it needs no `UPDATE` and no safe-update handling. As with 004, the user runs it on `budget_app` only after saying yes.

### 2. Which dates a repeat produces (backend)

One pure function turns a rule into the ordered list of dates:
- **Range:** from `start_date` through `end_date`, or through 2100-12-31 when there is no end date.
- **Every N weeks:** `start, start + 7N days, start + 14N days, …`
- **Monthly on days:** for each month from the start month on, each ticked day that exists in that month, plus the month's last day when "Last day" is ticked. Only dates on or after `start` count. A day missing from a month (31 in April, 29–31 in a short February) is skipped in that month.
- **Monthly on weekdays:** for each month, the 1st–4th of that weekday for each ticked ordinal, plus the last one when "Last" is ticked. Only dates on or after `start` count.
- **Duplicates removed**, dates sorted.

Examples to pin in tests:
- Every 2 weeks from Fri 2026-12-04 → 12-04, 12-18, 2027-01-01, …
- Monthly on 31 + Last from 2026-12-01 until 2027-04-30 → 12-31, 01-31, 02-28, 03-31, 04-30. Dec, Jan and Mar have one copy each, not two. Feb and Apr come from Last.
- Monthly on 31 only, from 2027-01-01 until 2027-04-30 → 01-31, 03-31.
- Monthly on 1st Friday from 2026-12-10 → 2027-01-01 first; December's 1st Friday (12-04) is before the start.
- Monthly on 4th + Last Thursday in Nov 2026 (only four Thursdays) → one copy on 11-26.
- Monthly on Last day from 2028-02-01 → 2028-02-29, a leap year.

### 3. Saving (backend, `POST /api/adjustments`)

The body gains an optional `repeat`. When it is missing or `null`, everything works exactly as today.

```json
{"date": "2026-12-04", "amount": "1200.00", "type": "INCOME", "planned": true,
 "description": "Paycheck",
 "repeat": {"kind": "EVERY_N_WEEKS", "intervalWeeks": 2,
            "monthDays": null, "weekday": null, "weekOrdinals": null,
            "ends": "NEVER", "endDate": null}}
```

- `monthDays` are strings like `"1"`, `"15"`, `"LAST"`. `weekOrdinals` are `"1"`–`"4"` or `"LAST"`. `ends` is `"NEVER"` or `"ON_DATE"`.
- *(My call)* Fields that don't belong to the chosen kind are ignored and not stored. An example is `intervalWeeks` sent with a monthly repeat. `endDate` is ignored when `ends` is `"NEVER"`.
- **Checks**, with their messages. Each is a 400 with `{"message": …}` like the existing ones:
  - all of today's checks still apply (amount, date 2000–2100, type, description);
  - `planned` is not true → "Repeats are always planned";
  - unknown or missing `kind` → "Choose how it repeats";
  - every N weeks: `intervalWeeks` missing or not 1–52 → "Repeat every 1 to 52 weeks";
  - monthly on days: none chosen, or one outside 1–31 or "LAST" → "Choose at least one day";
  - monthly on weekdays: no weekday → "Choose a weekday"; no ordinal → "Choose at least one week";
  - `ends` missing → "Choose when it ends";
  - `ON_DATE` with no date → "Enter an end date"; before the start date → "The end date can't be before the start date"; after 2100 → "Enter a date between 2000 and 2100";
  - the rule produces no dates → "This repeat has no dates before its end date".
- **Saving** happens in one transaction: the `recurring_series` row, then one `balance_adjustments` row per date. Each row copies amount, type, `planned = true`, description and `series_id`. If anything fails, nothing is saved.
- **Starting balance:** when the user is awaiting a starting balance and the repeat is an INCOME, only the **first** copy is flagged. This uses the same rule and code path as a single income.
- **Speed:** saving the worst case (about 37,000 rows) must finish in a few seconds on the user's MySQL. This can only be measured after the user agrees to run migration 005, so the plan includes that check as a step for them to approve. The current entity uses IDENTITY ids, which turns off Hibernate's insert batching. The builder picks a batched insert, for example multi-row `INSERT`s through `JdbcTemplate`, and must not need a change to the user's gitignored `application.properties`.
- **Response:** 201 with the **first** copy as today's `AdjustmentResponse`, plus `"repeatCount"`: the number of copies saved.
  - *(My call)* A single entry's save response sends `"repeatCount": null`.
  - `repeatCount` appears only in the save response, not in the month's list.

### 4. Reading (backend)

`AdjustmentResponse` (in `GET /api/adjustments?month=…` and in the save response) gains `repeat`: `null` for a single entry, otherwise the rule:

```json
"repeat": {"seriesId": 7, "kind": "MONTHLY_WEEKDAYS", "intervalWeeks": null, "monthDays": null,
           "weekday": "FRIDAY", "weekOrdinals": ["1"], "startDate": "2026-12-10", "endDate": null}
```

The month's list loads all the rules it needs in one query, not one query per entry.

### 5. Deleting (backend, `DELETE /api/adjustments/{id}?scope=ONE|FUTURE`)

- **`scope` missing or `ONE`:** exactly today's behaviour. One entry goes.
- **`FUTURE`:** the chosen entry and every entry in its series dated on or after it are deleted. Earlier copies stay. The series' `end_date` becomes the day before the chosen entry's date, so earlier copies now read "until …". On a single entry, `FUTURE` behaves like `ONE`. Any other `scope` → 400 "Unknown delete choice".
- **A series left with no entries** (its first copy deleted with `FUTURE`, or its only copy deleted) has its `recurring_series` row deleted too.
- **Ownership and 404:** unchanged. Another user's id, or an id that no longer exists, deletes nothing and returns 404.
- **Starting balance:** the existing "a delete that leaves the current balance at exactly $0 hands the flag out again" check runs once, after the whole delete.
- Still 204, no body.

### 6. Add pop-up (frontend, `AddAdjustmentDialog`)

```
┌ Add income or expense ─────────────────────────────┐
│ Amount ($)  [ 1200.00 ]   Description [ Paycheck ] │
│ Date        [ 2026-12-04 ]                         │
│ ( Income )  ( Expense )                            │
│ ( Planned ) ( Unplanned - off: repeats are planned)│
│ Repeat      [ Every N weeks           ▾ ]          │
│             Every [ 2 ] weeks                      │
│ Ends        ( ) No end date   ( ) Until [ date ]   │
│                                  Cancel  [ Next ]  │
└────────────────────────────────────────────────────┘
```

- **Repeat** is a drop-down, starting at "Does not repeat". Its other choices are "Every N weeks", "Monthly on day(s)" and "Monthly on weekday(s)". With "Does not repeat" the pop-up behaves exactly as today.
- **The fields for each kind:**
  - every N weeks: a number box, empty at first;
  - monthly on days: tick boxes 1–31 plus "Last day", with the Date field's day ticked when this kind is chosen, and a one-line note: "Months without a chosen day skip it. Use Last day for the end of every month.";
  - monthly on weekdays: a weekday drop-down (nothing chosen at first) plus tick boxes 1st, 2nd, 3rd, 4th and Last.
- **Choosing a repeat** selects Planned and disables Unplanned, with the note "Repeats are always planned." Going back to "Does not repeat" re-enables Unplanned and keeps Planned selected.
- **Ends** is greyed out and can't be clicked while Repeat is "Does not repeat". Once a repeat is chosen it starts with nothing selected. Going back to "Does not repeat" clears and greys it again. The "Until" date box is enabled only when "Until" is selected.
- **Validation** on Next uses the same messages as the server, next to each field. Focus goes to the first problem, in screen order.
- **"Check your entry"** adds:
  - a **Repeats** row, e.g. "Every 2 weeks, no end date" or "Monthly on the 1st Friday, until March 1, 2027";
  - a **First dates** row with the first three dates, or all of them when there are fewer. The browser works these out with the same rules as section 2, and the server stays the authority.
  - The effect sentence becomes, for a repeat, "This will add $1,200.00 to your balance every 2 weeks, starting December 4, 2026." It says "subtract … from" for an expense.
  - *(My call)* "Starting" names the **first copy's** date, which for a monthly repeat can be after the Date field. For example, "Monthly on the 1st Friday" entered on December 10, 2026 starts January 1, 2027.
- **While saving,** the Confirm button reads "Saving…" (it can take a few seconds). After saving, the calendar reloads the month on screen. Copies aren't added to the list one by one.

### 7. How a repeat is described (frontend)

One helper turns a `repeat` into words, used by the add, day and delete pop-ups:
- "Every week" / "Every 2 weeks"
- "Monthly on the 1st", "Monthly on the 1st and 15th", "Monthly on the 12th and 24th", "Monthly on the last day", "Monthly on the 1st and last day"
- "Monthly on the 1st Friday", "Monthly on the 2nd and 4th Tuesday", "Monthly on the last Monday", "Monthly on the 1st and last Friday"
- followed by ", no end date" or ", until March 1, 2027".

### 8. Day pop-up (frontend, `DayDetailsDialog`)

Under a repeating entry's "Income · Planned" line, a line reads "↻ Repeats every 2 weeks". It uses the helper's wording with a lower-case start, and leaves out the end part. Single entries don't change.

### 9. Delete pop-up (frontend, `DeleteAdjustmentDialog`)

1. **"Delete an entry"** (pick): unchanged, except that a repeating entry's summary gains a line with the helper's full wording, e.g. "Repeats every 2 weeks, no end date", and its drop-down label ends with " · Repeats".
2. **New: "This entry repeats"** (only for a repeating entry, after Delete):
   ```
   ┌ This entry repeats ───────────────────────────┐
   │ Paycheck · $1,200.00 · Income · Fri Dec 18    │
   │                                               │
   │ [ Delete only this entry                    ] │
   │ [ Delete this and all future entries        ] │
   │                                Cancel         │
   └───────────────────────────────────────────────┘
   ```
   Cancel, ×, Esc or a click outside go back to step 1 with the entry still chosen. Focus starts on "Delete only this entry".
3. **"Confirm deletion"** (type DELETE): unchanged for single entries and for "only this entry". For "this and all future entries", the warning above the box reads "This will delete this entry and every later one in this repeat. Earlier ones stay. This can't be undone." Cancel goes back to step 2 for a repeating entry, or to step 1 for a single one.
4. **Done:** "Entry deleted" as today, or, for the future choice, the title "Repeat stopped" and "Paycheck (+$1,200.00) on December 18, 2026 and every later one were deleted."

The existing 401, 404 ("This entry no longer exists…") and error handling apply to both choices. After a delete the calendar reloads the month, as today.

## Constraints

- Java 17, Spring Boot 3.5.16, React 19 (CRA), MySQL `budget_app`. No new libraries.
- MySQL uses `ddl-auto=validate`: schema changes ship as migration 005 plus `setup.sql`. Ask before running SQL on the user's database.
- Dates 2000-01-01 to 2100-12-31, as today. Money is `BigDecimal` on the server and strings in JSON.
- Every server rule is checked in `BalanceService`, so requests that skip the screens can't save anything invalid.
- Tests: backend `./mvnw.cmd clean test`, frontend `CI=true npx react-scripts test --watchAll=false`. Both stay green.
- The secret in `backend/config/application.properties` is never read into code, docs or commits.

## Left to the builder

- Class and file names, and where the date-rule function lives (it should be a small class with no Spring parts, so it's easy to test).
- How the batched insert is written, within the speed and no-config-change rules in section 3.
- The exact layout and CSS of the new fields and the tick-box grid, matching the existing pop-ups.
- Whether the browser's date-rule code and the server's share test cases by copying the examples in section 2. They should.
