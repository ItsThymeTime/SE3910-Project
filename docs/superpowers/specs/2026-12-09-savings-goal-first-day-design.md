# Savings goal: freeze the first day (short design)

This changes **one rule** in `2026-12-09-savings-goals-design.md`: how the target is worked out in the month a goal is set. Everything else in that design stays as it is.

## Why

The final review of the savings goals branch found two cases where the first month gives the wrong answer:

1. **A starting balance on the 1st counts as saving.** A new user enters a $5,000 starting balance on Jan 1 (starting balances are always dated today), then sets a $300 goal the same day. A goal set on the 1st uses the normal-month rule (base = balance before the 1st = $0), so the panel says "$4,990.32 under budget" for the whole month. The "starting balance first" rule was meant to prevent exactly this.
2. **Spending on the goal's first day never counts.** The first-month base is the balance at the *end* of the start day, so an expense dated that day, entered after the goal was set, goes into the base. The panel stays "On target".

## Approaches

The user was offered three fixes for the first month:

- (a) Use the first-month rule on the 1st when the user had no entries before it. This fixes case 1 only.
- (b) Use the first-month rule in every first month. This fixes case 1 only, and it counts a payday on the 1st as starting money.
- (c) Save the balance when the goal is set. This fixes both cases. **The user chose (c).**

Entries record only the date they're for, not when they were typed in, so a saved number had two possible scopes:

- **A. Freeze the whole balance.** Any later change to an entry dated on or before the start day shows against the goal: logging yesterday's forgotten $50 makes it "$50 over budget".
- **B. Freeze only the start day.** Save only the total of entries dated the start day. Corrections to earlier days still move the base. **The user chose B.**

## The rule

When a goal is set on day *s*, save `start_day_total`: the total of the user's entries dated *s*, at that moment (income − expense, the same sum as the balance).

**The goal's first month, for any *s* including the 1st:**

`target = balanceAsOf(s − 1) + start_day_total + goal × (d − s) / D`

- **On the day the goal is set,** the target equals today's balance, so it says "On target". Anything added for that day afterwards counts against the goal (or for it, if it's income).
- **An entry dated before the start day,** added or deleted later, changes both the base and actual, so the status doesn't move.
- **An entry dated on the start day,** added or deleted later, changes only actual, so it counts. This includes an entry that was left out before the goal was set; the app can't tell the difference.
- **Future-dated entries** are still ignored.
- **The target grows at the same daily pace as before.** A goal set on the 1st now grows by goal × (D − 1)/D in its first month, not the full goal. This matches a goal set on any other day.

**A normal month** (the goal started in an earlier month) is unchanged: `balanceAsOf(last day of previous month) + goal × d / D`.

**Unchanged:**
- the "starting balance first" 409 rule;
- replacing and removing a goal (a replacement saves its own `start_day_total` for today);
- the API shapes and the whole frontend.

## Storage

- **New column** `savings_goals.start_day_total DECIMAL(12,2) NOT NULL`, which can be negative.
- **Entity:** `SavingsGoal` gets the field, and `setGoal` computes it when saving.
- **`setup.sql`:** gains the column.
- **New script `migrations/003-savings-goal-first-day.sql`:**
  - adds the column to an existing database;
  - fills it for existing rows with each goal's start-day entry total as it is now. For goals set after the 1st, this keeps today's numbers. For goals set on the 1st, the first month moves to the new rule.
- **`seed-demo-data.sql`:** the demo goal gets demouser's entries dated the 1st as its `start_day_total`.

## Testing

**Replace** the old spec's "a goal started on the 1st uses the normal-month rule" test with these:
- **Starting balance on the 1st:** a starting balance dated the 1st, then a goal set that day → "On target" that day. It doesn't count as saving later in the month.
- **Same-day spending:** a goal set today, then an expense dated today → over budget by that amount.
- **Correcting an earlier day:** an entry dated before the start day, added after the goal → status unchanged.
- **Deleting an entry:** deleting a start-day entry after the goal is set counts; deleting an earlier-day entry doesn't change the status.
- **The saved value:** `setGoal` saves the start day's total, ignoring entries on other days and other users' entries.
- **Existing first-month tests** (start Dec 3) give the same numbers when built with the matching `start_day_total`.

**Manual run (with the user's OK):** run the 003 script and the seed on `budget_app`, then repeat the browser check from Task 6. Its check 3 (an expense entered today after setting a goal) now expects "over budget".
