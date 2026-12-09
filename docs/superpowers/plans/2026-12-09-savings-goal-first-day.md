# Savings Goal First-Day Freeze Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In a goal's first month, measure the target from the balance before the start day plus the start day's entries as they were when the goal was set. A starting balance entered on the 1st then stops counting as saving, and spending later on the start day counts.

**Architecture:** One new stored number, `SavingsGoal.startDayTotal`, is saved by `SavingsGoalService.setGoal` from a new `BalanceService.totalOn`. `summarize` uses it for every first month, including goals set on the 1st. The database gets a migration (003) that adds and back-fills the column; `setup.sql` and the demo seed change to match. The API and frontend don't change.

**Tech Stack:** Spring Boot 3.5 / JPA / H2 tests (MockMvc), MySQL 26.10 (`ddl-auto=validate`), headless Edge check script (scratchpad).

**Spec:** `docs/superpowers/specs/2026-12-09-savings-goal-first-day-design.md`. It amends `docs/superpowers/specs/2026-12-09-savings-goals-design.md`, which still governs everything else.

## Global Constraints

- Column: `start_day_total DECIMAL(12,2) NOT NULL`, which may be negative. Java: `BigDecimal startDayTotal`, scale 2.
- First month (any start day *s*, including the 1st): `target = balanceAsOf(s − 1) + start_day_total + goal × (d − s) / D`. A normal month is unchanged: `balanceAsOf(last day of previous month) + goal × d / D`.
- Rounding stays the same: divide at scale 10 HALF_UP, round the target to cents HALF_UP, difference = actual − rounded target.
- `start_day_total` = income − expense of the user's entries dated the start day, at the moment the goal is saved.
- The API JSON shapes, the 409 "starting balance first" rule, replace/remove behaviour and all frontend code are unchanged.
- Backend tests run on a fixed today of 2026-12-08 (December, D = 31).
- Never print, open or commit `backend/config/application.properties`. Running SQL on `budget_app` and starting MySQL need the user's OK first.

## Review Focus

1. **A goal set on the last day of a month:** the target on that day equals the balance, and on the 1st of the next month the normal rule applies (base = balance before the 1st). Pinned by `goalSetOnTheLastDayHandsOverToTheNormalRule` in Task 1.
2. **A start day whose entries net negative** (spending only): `start_day_total` is saved as a negative number. Pinned by `setGoalSavesTheStartDaysTotal` in Task 1 (−30.00).
3. **Replacing a goal later the same day after more entries:** the new goal saves the start-day total at its own moment, so it's "On target" again right away. Pinned by `replacingLaterTheSameDaySavesTheNewTotal` in Task 1.
4. **Back-filling existing rows** where the start day has no entries: the migration must give 0.00, not NULL. Checked by a query in Task 3.
5. **Existing goals set on the 1st** (demouser's sample goal) change their first-month numbers. The browser check's demouser line moves to the new formula in Task 3.

---

### Task 1: Store the start day's total and use it in every first month

**Files:**
- Modify: `backend/src/main/java/com/mockbank/budget/domain/SavingsGoal.java`
- Modify: `backend/src/main/java/com/mockbank/budget/service/BalanceService.java`
- Modify: `backend/src/main/java/com/mockbank/budget/service/SavingsGoalService.java` (`setGoal`, `summarize`, class Javadoc)
- Test: `backend/src/test/java/com/mockbank/budget/SavingsGoalServiceTest.java`
- Test: `backend/src/test/java/com/mockbank/budget/SavingsGoalApiTest.java`

**Interfaces:**
- Produces:
  - `SavingsGoal(User user, BigDecimal monthlyAmount, LocalDate startDate, int months, BigDecimal startDayTotal)` replaces the 4-argument constructor;
  - `BigDecimal getStartDayTotal()`;
  - `@Column(name = "start_day_total", nullable = false, precision = 12, scale = 2)`;
  - `BigDecimal BalanceService.totalOn(Long userId, LocalDate day)` = `balanceAsOf(day) − balanceAsOf(day − 1)`, scale 2.
- Task 2's SQL must match this column.

- [ ] **Step 1: Update the test helpers and write the failing tests**

In `SavingsGoalServiceTest`:
- Autowire `BalanceService balances`.
- `goal(startDate, amount, months)` now builds the goal with `balances.totalOn(alice.getId(), start)`. This mirrors `setGoal`: entries added *before* `goal(...)` are frozen, and entries added after it are "later".
- `anotherUsersGoalIsIgnored` passes `BigDecimal.ZERO.setScale(2)` for bob.
- Add `private BalanceAdjustment addAndKeep(String date, String amount, AdjustmentType type)`, returning the saved row, for the delete tests.

Replace `goalStartedOnTheFirstUsesTheNormalRule` with `goalSetOnTheFirstStartsFromThatDaysBalance`:
```java
add("2026-12-01", "1000", INCOME);          // starting balance, dated the 1st
goal("2026-12-01", "310.00", 12);
SavingsGoalSummary first = on("2026-12-01");
assertThat(first.target()).isEqualTo(money("1000.00"));
assertThat(first.status()).isEqualTo(GoalStatus.ON_TARGET);
SavingsGoalSummary s = today();
assertThat(s.target()).isEqualTo(money("1070.00"));     // 0 + 1000 + 310 × 7/31
assertThat(s.difference()).isEqualTo(money("70.00"));
assertThat(s.status()).isEqualTo(GoalStatus.OVER_BUDGET); // the $1,000 isn't counted as saving
```

Add these service tests (fixed today 2026-12-08):

| Test | Setup | Expect |
|---|---|---|
| `expenseOnTheStartDayAfterTheGoalCounts` | add 12-08 700 INCOME; `goal("2026-12-08", …)`; add 12-08 50 EXPENSE | target 700.00, difference 50.00, OVER_BUDGET |
| `entryForAnEarlierDayAddedAfterTheGoalChangesNothing` | add 12-01 1000 INCOME; goal 12-08; add 12-05 50 EXPENSE | target 950.00, difference 0.00, ON_TARGET |
| `deletingAnEarlierDaysEntryChangesNothing` | `addAndKeep` 12-01 1000 INCOME, add 12-02 200 INCOME; goal 12-08; delete the 12-01 row | target 200.00, ON_TARGET |
| `deletingAStartDayEntryCounts` | add 12-01 1000 INCOME, `addAndKeep` 12-08 100 EXPENSE; goal 12-08; delete the 12-08 row | target 900.00, difference 100.00, UNDER_BUDGET |
| `goalSetOnTheLastDayHandsOverToTheNormalRule` | add 11-10 500 INCOME, add 11-30 40 INCOME; `goal("2026-11-30", "310.00", 12)` | `on("2026-11-30")` target 540.00, ON_TARGET; `on("2026-12-01")` target 550.00 (540 + 310 × 1/31) |
| `setGoalSavesTheStartDaysTotal` | add 12-07 500 INCOME, 12-08 200 INCOME, 12-08 230 EXPENSE, 12-09 1000 INCOME; bob gets 12-08 999 INCOME; `service.setGoal(alice, money("300"), money("12"))` | the saved row's `getStartDayTotal()` is `-30.00` (`isEqualByComparingTo`); the summary is ON_TARGET with target 470.00 |
| `replacingLaterTheSameDaySavesTheNewTotal` | add 12-08 700 INCOME; `setGoal(300, 12)`; add 12-08 50 EXPENSE; `setGoal(150, 6)` | the returned summary is ON_TARGET with target 650.00; the newest row's `startDayTotal` is 650.00 |

Existing first-month tests (`firstMonthStartsFromTheBalanceOnTheDayItWasSet` and `goalSetTodayIsOnTarget`) keep their expected numbers unchanged. They now go through the new rule via the helper.

In `SavingsGoalApiTest`, add `startingBalanceThenGoalOnTheSameDayIsOnTargetAndLaterSpendingCounts` for testuser, who has no entries:
1. `POST /api/adjustments/starting-balance` `{"amount":"5000"}` → 201.
2. `postGoal(testSession, {"monthlyAmount":"300","months":12})` → 201, `status` ON_TARGET.
3. `GET /api/me` → `savingsGoal.target` "5000.00", status ON_TARGET.
4. `POST /api/adjustments` `{"date":"2026-12-08","amount":"200","type":"EXPENSE","planned":false,"description":"x"}` → 201.
5. `GET /api/me` → `savingsGoal.target` "5000.00", `difference` "200.00", `status` "OVER_BUDGET".

- [ ] **Step 2: Run the tests to watch them fail**

Run: `cd backend && ./mvnw.cmd -B -q test -Dtest='SavingsGoalServiceTest,SavingsGoalApiTest'`
Expected: COMPILE FAILURE (no 5-argument `SavingsGoal` constructor, no `totalOn`). Then, after only adding the constructor, field and `totalOn` (Step 3a), the new rule tests FAIL: `goalSetOnTheFirst…` gets 80.00, `expenseOnTheStartDay…` gets ON_TARGET, and the API test gets ON_TARGET where it expects OVER_BUDGET.

- [ ] **Step 3: Implement**

- **3a. Storage.** Add the field and the 5-argument constructor (the 4-argument one goes), plus `getStartDayTotal()`, to `SavingsGoal`. Add `totalOn` to `BalanceService`. Then run Step 2 again and confirm the rule tests fail for the right reason.
- **3b. Saving.** `setGoal` saves `new SavingsGoal(user, amount, today, length, balanceService.totalOn(user.getId(), today))`. Stop the running goal first, as now.
- **3c. The rule.** In `summarize`, the first month is `YearMonth.from(start).equals(YearMonth.from(today))`, for any start day. Its base is `balanceAsOf(start − 1) + goal.getStartDayTotal()`, and `daysCounted = d − s`. Otherwise use the normal month, as now. Rewrite the class Javadoc's two-rule summary to match the spec.

- [ ] **Step 4: Run the full backend suite**

Run: `cd backend && ./mvnw.cmd -B test`
Expected: BUILD SUCCESS, 112 tests: 104 − 1 replaced + 1 replacement + 7 new service tests + 1 new API test.

- [ ] **Step 5: Commit**

```bash
git add backend/src
git commit -m "Freeze a savings goal's start day so its first month starts from the balance when it was set"
```

---

### Task 2: Database scripts

**Files:**
- Create: `backend/database/migrations/003-savings-goal-first-day.sql`
- Modify: `backend/database/setup.sql` (the `savings_goals` table, and the header's list of scripts if it names them)
- Modify: `backend/database/seed-demo-data.sql` (the goal insert)
- Modify: `docs/superpowers/specs/2026-12-09-savings-goals-design.md` (a one-line note at the first-month rule and at the "goal started on the 1st" test, pointing to the first-day design)

**Interfaces:**
- Consumes: Task 1's column definition, `start_day_total DECIMAL(12,2) NOT NULL`.

- [ ] **Step 1: Write the scripts**

`003-savings-goal-first-day.sql`:
- Header: the same layout as `002`. Say what it adds and why, "Run ONCE, from the backend folder", the PowerShell and cmd/Git Bash commands, and the date it applies from.
- `USE budget_app;`
- Add the column:
  ```sql
  ALTER TABLE savings_goals ADD COLUMN start_day_total DECIMAL(12,2) NOT NULL DEFAULT 0.00 AFTER start_date;
  ```
- Back-fill it:
  ```sql
  UPDATE savings_goals g
  SET start_day_total = COALESCE((SELECT SUM(CASE WHEN b.type = 'INCOME' THEN b.amount ELSE -b.amount END)
                                  FROM balance_adjustments b
                                  WHERE b.user_id = g.user_id AND b.adjustment_date = g.start_date), 0.00);
  ```
- Remove the default:
  ```sql
  ALTER TABLE savings_goals ALTER COLUMN start_day_total DROP DEFAULT;
  ```

`setup.sql`: add `start_day_total DECIMAL(12,2) NOT NULL, -- income − expense dated start_date, frozen when the goal was set` after `start_date`.

`seed-demo-data.sql`:
- The goal insert adds `start_day_total`, computed with the same `COALESCE(SUM(CASE …))` subquery over demouser's entries dated `DATE_FORMAT(CURDATE(), '%Y-%m-01')`.
- Update the header comment to say the goal's first day is frozen from demouser's entries on the 1st.

- [ ] **Step 2: Check the scripts against the entity**

Run: `cd backend && ./mvnw.cmd -B test`
Expected: still 112 passing (H2 builds the schema from the entities, so this only proves nothing else broke). The SQL itself is exercised against MySQL in Task 3.

Read each `CREATE`/`ALTER` line against `SavingsGoal`'s `@Column`. Expected: the name, precision/scale and NOT NULL all match.

- [ ] **Step 3: Commit**

```bash
git add backend/database docs/superpowers/specs/2026-12-09-savings-goals-design.md
git commit -m "Add the start_day_total column: migration 003, setup and demo seed"
```

---

### Task 3: Run it against MySQL and the browser (manual, with the user's OK)

**Files:** none in the repo. Scratchpad: `goal-e2e.mjs`.

- [ ] **Step 1: Ask the user** to start MySQL (`MySQL2610`) and to run `003-savings-goal-first-day.sql`, then `seed-demo-data.sql`, on `budget_app`. Expected: yes. On no, stop here and say the change is unverified against MySQL.

- [ ] **Step 2: Run the migration and check the back-fill**

Pipe 003 in with `MYSQL_PWD` set without printing it, then:
```sql
SELECT u.username, g.start_date, g.start_day_total FROM savings_goals g JOIN users u ON u.id = g.user_id;
```
Expected: no NULLs. demouser's current goal has 550.00 (1500 − 950 on the 1st). testuser has no goal rows, because they were cleaned up earlier. Then run the seed. Expected: it adds nothing new for demouser, because a goal is already running.

- [ ] **Step 3: Start the backend and frontend**

Expected: the backend starts with `ddl-auto=validate` and no schema error.

- [ ] **Step 4: Update and run the browser check**

- **Check 3:** after setting 300 × 12 and then adding a $40 expense dated today, expect `Target for today $<balance before the expense>` and `$40.00 over budget` in red. Rename the check to "an expense entered after setting the goal counts: over budget".
- **Check 6 (demouser):** `target = base + 300 × (d − 1)/D`, with the base passed as `550.00`, because the goal started on the 1st. Rename the check to match.
- Run: `node goal-e2e.mjs <fresh output folder> 550.00` (kill leftover Edge on port 9335 first). Expected: 10/10 checks passed.

- [ ] **Step 5: Clean up testuser** (with the user's OK, as before): delete testuser's `balance_adjustments` and `savings_goals` rows. demouser stays untouched.
