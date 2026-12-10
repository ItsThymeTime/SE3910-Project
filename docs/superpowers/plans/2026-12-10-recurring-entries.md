# Recurring Entries Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let users add incomes and expenses that repeat (every N weeks, monthly on days, monthly on weekdays; optional end), delete or edit one copy or "this and all future" copies, and edit single entries.

**Architecture:**
- A repeat is stored once, in a new `recurring_series` table.
- Every copy is written as an ordinary `balance_adjustments` row. Each row holds its `series_id` and the `scheduled_date` its rule gave it.
- Balance, goal and estimator code is untouched, because they already add up rows.
- A pure Java class turns a rule into dates, and the browser has a matching JavaScript helper for previews and wording.
- Delete and edit take `scope=ONE|FUTURE`.

**Tech Stack:** Java 17, Spring Boot 3.5.16 (JPA, JdbcTemplate), H2 for tests, MySQL `budget_app`, React 19 (CRA, Testing Library).

**Spec:** `docs/superpowers/specs/2026-12-10-recurring-entries-design.md`. Section numbers below (§N) refer to it.

## Global Constraints

- Java 17, Spring Boot 3.5.16, React 19 CRA. No new libraries.
- MySQL runs `ddl-auto=validate`: entity columns must match migration 005 and `setup.sql` exactly (names, types, nullability).
- Dates are 2000-01-01 to 2100-12-31. A repeat with no end date is written through 2100-12-31.
- Money is `BigDecimal` on the server and strings in JSON. No money maths in JS numbers.
- Every rule is checked in `BalanceService`. Errors are `IllegalArgumentException(message)` → 400 `{"message": …}`.
- All user-visible messages are copied verbatim from the spec (they are repeated in the tasks below).
- Repeats are always planned. Copies of one repeat never share a date. Past copies are never changed by a "this and all future" action.
- Never read, print or copy `backend/config/application.properties`. Ask before running SQL on the user's `budget_app` or starting MySQL.
- Backend tests: `./mvnw.cmd clean test` from `backend/`. Always use `clean`, because VS Code leaves stale classes.
- Frontend tests: `CI=true npx react-scripts test --watchAll=false` from `frontend/`.
- Test clock: today is 2026-12-08, a Tuesday (`FixedClockConfig`).
- Many files are CRLF; edit them with the Edit tool.
- One commit per task, on branch `recurring-entries`. Never push or merge without asking.

## Review Focus

1. **Time zones in the browser's date maths:** a weekly repeat across the March DST change (every 1 week from 2027-03-07) must give 03-14, not 03-13. Pinned in Task 7.
2. **A copy moved earlier with "only this entry", then "this and all future" from an earlier copy:** the moved copy goes by its scheduled date, not its new date. Pinned in Tasks 5 and 6.
3. **A repeat that starts in the past:** its past copies count toward today's balance at once (weekly from 2026-11-10 → 5 copies by 12-08). Pinned in Task 3.
4. **Double Confirm while a slow repeat save is running:** a second click sends nothing. Pinned in Tasks 9 and 12.
5. **Another user's id in PUT or DELETE with `scope=FUTURE`:** 404, and none of either user's rows or series change. Pinned in Tasks 5 and 6.

---

### Task 1: Date rules (backend, pure)

**Files:**
- Create: `backend/src/main/java/com/mockbank/budget/domain/RepeatKind.java`
- Create: `backend/src/main/java/com/mockbank/budget/service/RepeatRule.java`
- Create: `backend/src/main/java/com/mockbank/budget/service/RepeatSchedule.java`
- Test: `backend/src/test/java/com/mockbank/budget/RepeatScheduleTest.java`

**Interfaces:**
- Produces:
  - `enum RepeatKind { EVERY_N_WEEKS, MONTHLY_DAYS, MONTHLY_WEEKDAYS }`
  - `record RepeatRule(RepeatKind kind, Integer intervalWeeks, List<String> monthDays, DayOfWeek weekday, List<String> weekOrdinals, LocalDate start, LocalDate end)`
    - `end == null` means no end date.
    - `monthDays` holds `"1"`–`"31"` and `"LAST"`; `weekOrdinals` holds `"1"`–`"4"` and `"LAST"`.
    - Lists are normalised: no repeats, numbers ascending, `"LAST"` last. Use the static helper `RepeatRule.normalise(List<String>)`.
  - `final class RepeatSchedule`:
    - `static final LocalDate LAST_DATE = 2100-12-31`
    - `static List<LocalDate> dates(RepeatRule rule)`: sorted, no duplicates, from `start` through `end` (or `LAST_DATE`), §2.

- [ ] **Step 1: Write the failing tests** in `RepeatScheduleTest`, one test per §2 example, plus:
  - `everyTwoWeeks`: from 2026-12-04, first three dates `2026-12-04, 2026-12-18, 2027-01-01`.
  - `thirtyFirstAndLastDayNeverDoubles`: days `["31","LAST"]` from 2026-12-01 until 2027-04-30 → exactly `12-31, 01-31, 02-28, 03-31, 04-30`.
  - `missingDayIsSkipped`: `["31"]` from 2027-01-01 until 2027-04-30 → `2027-01-31, 2027-03-31`.
  - `firstFridayStartsOnOrAfterStart`: FRIDAY `["1"]` from 2026-12-10 → first date `2027-01-01`.
  - `fourthAndLastSameDayOnce`: THURSDAY `["4","LAST"]` from 2026-11-01 until 2026-11-30 → `[2026-11-26]`.
  - `lastDayInLeapFebruary`: `["LAST"]` from 2028-02-01 until 2028-02-29 → `[2028-02-29]`.
  - `noEndRunsTo2100`: every 1 week from 2026-12-08 with `end == null`.
    - The last date is on or before 2100-12-31, and less than 7 days before it.
    - Every gap between dates is 7 days.
    - The size is `ChronoUnit.WEEKS.between(start, last) + 1`.
  - `worstCaseSize`: all of `"1"`–`"31"` plus `"LAST"` from 2000-01-01 with no end → size equals the number of days 2000-01-01..2100-12-31 (`ChronoUnit.DAYS.between(...) + 1`).
  - `endBeforeFirstMatchIsEmpty`: `["1"]` from 2026-12-10 until 2026-12-25 → empty.
  - `normaliseSortsAndDedupes`: `normalise(["LAST","15","1","15"])` → `["1","15","LAST"]`.

- [ ] **Step 2: Run and see them fail.** Run `./mvnw.cmd clean test -Dtest=RepeatScheduleTest`. Expected: compilation failure (the classes don't exist).

- [ ] **Step 3: Implement** `RepeatKind`, `RepeatRule` (with `normalise`) and `RepeatSchedule.dates`.
  - Loop month by month for the monthly kinds, using `YearMonth`, `TemporalAdjusters.dayOfWeekInMonth(n, weekday)` and `lastInMonth(weekday)`.
  - Use a `TreeSet<LocalDate>` to drop duplicates.

- [ ] **Step 4: Run and see them pass.** Run `./mvnw.cmd clean test -Dtest=RepeatScheduleTest`. Expected: all PASS.

- [ ] **Step 5: Commit**: `git commit -m "Recurring: date rules for the three repeat kinds"`

### Task 2: Schema, entities and the batched copy writer

**Files:**
- Create: `backend/database/migrations/005-recurring-entries.sql`
- Modify: `backend/database/setup.sql`, adding the table and both columns from §1.
- Create: `backend/src/main/java/com/mockbank/budget/domain/RecurringSeries.java`
- Create: `backend/src/main/java/com/mockbank/budget/repository/RecurringSeriesRepository.java`
- Create: `backend/src/main/java/com/mockbank/budget/service/RepeatCopyWriter.java`
- Modify: `backend/src/main/java/com/mockbank/budget/domain/BalanceAdjustment.java`
- Modify: `backend/src/main/java/com/mockbank/budget/repository/BalanceAdjustmentRepository.java`
- Modify: every test that calls `users.deleteAll()`, so it first runs `series.deleteAll()` (after `adjustments.deleteAll()`). Those tests are `AdjustmentApiTest`, `AuthApiTest`, `BalanceServiceTest`, `LoanEstimateApiTest`, `SavingsGoalApiTest` and `SavingsGoalServiceTest`.
- Test: `backend/src/test/java/com/mockbank/budget/RepeatCopyWriterTest.java`

**Interfaces:**
- Consumes: `RepeatRule`, `RepeatKind` (Task 1).
- Produces:
  - **Entity `RecurringSeries`** for table `recurring_series`, with the columns in §1:
    - `kind` is an `@Enumerated(STRING)` field with `@JdbcTypeCode(SqlTypes.VARCHAR)`, `length = 20`, like `BalanceAdjustment.type`.
    - `monthDays`, `weekday` and `weekOrdinals` are Strings, comma-joined.
    - Methods:
      - `static RecurringSeries from(User user, RepeatRule rule)`
      - `RepeatRule toRule()`
      - `Long getId()`
      - `LocalDate getEndDate()`
      - `void setEndDate(LocalDate)`
  - **`RecurringSeriesRepository extends JpaRepository<RecurringSeries, Long>`**
  - **`BalanceAdjustment` gains:**
    - `@ManyToOne(fetch = LAZY) @JoinColumn(name = "series_id") RecurringSeries series`
    - `@Column(name = "scheduled_date") LocalDate scheduledDate`
    - getters `getSeries()`, `getScheduledDate()`
    - `void update(LocalDate date, BigDecimal amount, AdjustmentType type, boolean planned, String description)`, which edits in place.
  - **`BalanceAdjustmentRepository` gains:**
    - `@Query` `findMonthWithSeries(userId, start, end)`: like the existing month finder, plus `left join fetch a.series`, ordered by date then id.
    - `Optional<BalanceAdjustment> findWithSeriesByIdAndUserId(Long id, Long userId)`, which join-fetches the series.
    - `Optional<BalanceAdjustment> findFirstBySeriesIdOrderByScheduledDateAscIdAsc(Long seriesId)`
    - `long countBySeriesId(Long seriesId)`
    - `@Modifying(flushAutomatically = true, clearAutomatically = true)` `int deleteSeriesFrom(Long seriesId, LocalDate scheduledFrom)`, which deletes rows with `scheduledDate >= scheduledFrom`.
    - `@Query` `LocalDate lastScheduledBefore(Long seriesId, LocalDate before)`, which returns the max `scheduledDate` below `before`, or null.
    - `@Modifying(flushAutomatically = true, clearAutomatically = true)` `int markStartingBalance(Long id)`
  - **`@Component RepeatCopyWriter(JdbcTemplate)`** with `int insertCopies(Long userId, Long seriesId, List<LocalDate> dates, BigDecimal amount, AdjustmentType type, String description)`:
    - It writes multi-row `INSERT INTO balance_adjustments (user_id, adjustment_date, amount, type, planned, description, starting_balance, series_id, scheduled_date) VALUES (…),(…)` in chunks of 1,000 with `?` parameters.
    - `planned` is true, `starting_balance` is false, and `scheduled_date = adjustment_date`.
    - It returns the number of rows written.
    - Callers must `saveAndFlush` the series first.

- [ ] **Step 1: Write the failing test** `RepeatCopyWriterTest` (`@SpringBootTest @Transactional`):
  - Save a user and a series (`saveAndFlush`).
  - `insertCopies` with 2,500 dates returns 2500.
  - `countBySeriesId` is 2500.
  - Every row is `planned`, has `scheduledDate == adjustmentDate` and has `startingBalance == false`.
  - `findFirstBySeriesIdOrderByScheduledDateAscIdAsc` gives the first date.

- [ ] **Step 2: Run and see it fail.** Run `./mvnw.cmd clean test -Dtest=RepeatCopyWriterTest`. Expected: compilation failure.

- [ ] **Step 3: Implement** the entity, the repositories and the writer.
  - Write migration 005: `CREATE TABLE recurring_series (…)` with its FK to users `ON DELETE CASCADE`. Then `ALTER TABLE balance_adjustments ADD COLUMN series_id BIGINT NULL, ADD COLUMN scheduled_date DATE NULL, ADD CONSTRAINT fk_adjustments_series FOREIGN KEY (series_id) REFERENCES recurring_series (id) ON DELETE CASCADE, ADD INDEX idx_adjustments_series_scheduled (series_id, scheduled_date)`.
  - Start the migration with a header comment in the style of 004, without the safe-update block (005 has no UPDATE).
  - Update `setup.sql`: create `recurring_series` **before** `balance_adjustments`, and add the two columns to it.
  - Add `series.deleteAll()` to the six test setUps.

- [ ] **Step 4: Run the whole backend suite.** Run `./mvnw.cmd clean test`. Expected: all PASS (178 + the new tests).

- [ ] **Step 5: Commit**: `git commit -m "Recurring: series table, copy columns and batched copy writer"`

### Task 3: Saving a repeat (`POST /api/adjustments`)

**Files:**
- Create: `backend/src/main/java/com/mockbank/budget/service/RepeatRequest.java`
- Create: `backend/src/main/java/com/mockbank/budget/service/EntryValues.java`
- Create: `backend/src/main/java/com/mockbank/budget/service/SavedEntry.java`
- Create: `backend/src/main/java/com/mockbank/budget/controller/SavedAdjustmentResponse.java`
- Modify: `BalanceService.java`, `AdjustmentController.java`, `NewAdjustmentRequest.java`, `ApiExceptionHandler.java`
- Test: `BalanceServiceTest.java`, `AdjustmentApiTest.java` (add a nested section or a new `RepeatSaveApiTest.java`)

**Interfaces:**
- Consumes: Task 1 and Task 2.
- Produces:
  - **`record RepeatRequest(String kind, Integer intervalWeeks, List<String> monthDays, String weekday, List<String> weekOrdinals, String ends, LocalDate endDate)`** with `RepeatRule toRule(LocalDate start)`.
    - It checks in the §3 order and throws `IllegalArgumentException` with:
      - "Choose how it repeats"
      - "Repeat every 1 to 52 weeks"
      - "Choose at least one day"
      - "Choose a weekday"
      - "Choose at least one week"
      - "Choose when it ends"
      - "Enter an end date"
      - "The end date can't be before the start date"
      - "Enter a date between 2000 and 2100"
    - Fields that don't belong to the kind are ignored. `endDate` is ignored when `ends` is `"NEVER"`.
  - `record EntryValues(LocalDate date, BigDecimal amount, AdjustmentType type, Boolean planned, String description)`
  - `record SavedEntry(BalanceAdjustment first, Integer repeatCount)`
  - **`BalanceService` gains:**
    - `SavedEntry addEntry(User user, EntryValues values, RepeatRequest repeat)`:
      - `repeat == null` → today's `addAdjustment` path, with `repeatCount` null.
      - Otherwise it runs today's field checks, then "Repeats are always planned" when `planned != true`, then `toRule`, then `RepeatSchedule.dates`. An empty result → "This repeat has no dates before its end date".
      - Then: `saveAndFlush` the series, `insertCopies`, and when the type is INCOME and the user is awaiting, clear the old flag, `markStartingBalance(first.id)` and turn the marker off.
      - It returns the first copy (re-read with `findWithSeriesByIdAndUserId`) and the count. It is all `@Transactional`.
    - The existing `addAdjustment(...)` keeps its signature. Pull its checks into a private method that both paths share.
  - **`NewAdjustmentRequest`** gains `RepeatRequest repeat` as its last component.
  - **`SavedAdjustmentResponse`**: the same JSON fields as `AdjustmentResponse` (Task 4 adds `startingBalance` and `repeat` there; add them here too, in Task 4), plus `Integer repeatCount`, always written, so null for a single entry.
  - **`ApiExceptionHandler.unreadableBody`** gains:
    - `case "intervalWeeks" -> "Repeat every 1 to 52 weeks"`
    - `case "endDate" -> "Enter an end date"`

- [ ] **Step 1: Write the failing tests.**
  - **Service:**
    - `repeatSavesEveryCopy`: every 2 weeks from 2026-12-04, no end → `repeatCount` equals `RepeatSchedule.dates(...).size()`, and the first copy is dated 2026-12-04 with `series != null`.
    - `pastCopiesCountToday`: weekly from 2026-11-10 → `currentBalance` is 5 × the amount (Review Focus 3).
    - `unplannedRepeatRejected`: "Repeats are always planned".
    - `noDatesRejected`: monthly `["1"]` from 2026-12-10 until 2026-12-25 → "This repeat has no dates before its end date", and nothing is saved (the series and adjustment counts don't change).
    - `firstIncomeCopyIsStartingBalance`: a new user adds an INCOME repeat → only the first copy is flagged, and the marker is off.
    - `expenseRepeatDoesNotTakeFlag`
  - **API** (MockMvc, demouser session):
    - a 201 body has `repeatCount` and `$.repeat` (filled in Task 4; assert `repeatCount` only here);
    - a single entry's 201 has `"repeatCount": null` (`jsonPath("$.repeatCount").value(nullValue())`);
    - a parameterized table of bad bodies → each exact message from the list above, plus `"intervalWeeks": "abc"` → "Repeat every 1 to 52 weeks";
    - `extraFieldsIgnored`: `intervalWeeks: 99` with `MONTHLY_DAYS` saves fine.

- [ ] **Step 2: Run and see them fail.** Run `./mvnw.cmd clean test -Dtest=BalanceServiceTest,AdjustmentApiTest`. Expected: compilation failure or FAIL.

- [ ] **Step 3: Implement.** The controller's POST builds `EntryValues` from the body, calls `addEntry` and returns `SavedAdjustmentResponse`.

- [ ] **Step 4: Run the whole suite.** Run `./mvnw.cmd clean test`. Expected: all PASS.

- [ ] **Step 5: Commit**: `git commit -m "Recurring: save a repeat as one series and its copies"`

### Task 4: Reading repeats (`GET /api/adjustments`)

**Files:**
- Create: `backend/src/main/java/com/mockbank/budget/controller/RepeatResponse.java`
- Modify: `AdjustmentResponse.java`, `SavedAdjustmentResponse.java`, `BalanceService.adjustmentsForMonth` (it now uses `findMonthWithSeries`)
- Test: `AdjustmentApiTest.java`

**Interfaces:**
- Produces:
  - `record RepeatResponse(Long seriesId, RepeatKind kind, Integer intervalWeeks, List<String> monthDays, String weekday, List<String> weekOrdinals, LocalDate startDate, LocalDate endDate, LocalDate scheduledDate)`, as in §4.
  - `AdjustmentResponse` gains `boolean startingBalance` and `RepeatResponse repeat` (null for single entries), after `description`.

- [ ] **Step 1: Write the failing tests.**
  - `monthShowsRepeat`: save a monthly-weekday repeat (FRIDAY `["1"]`, from 2026-12-10, no end) through the API. GET month `2027-01` → `$[0].repeat.kind == "MONTHLY_WEEKDAYS"`, `$[0].repeat.weekOrdinals[0] == "1"`, `$[0].repeat.endDate` null, `$[0].repeat.scheduledDate == "2027-01-01"`.
  - `singleHasNullRepeatAndFlag`: demouser's "Starting balance" row → `startingBalance == true`, `repeat` null.
  - `monthListHasNoRepeatCount`: `$[0].repeatCount` doesn't exist.

- [ ] **Step 2: Run and see them fail.** Run `./mvnw.cmd clean test -Dtest=AdjustmentApiTest`. Expected: FAIL.

- [ ] **Step 3: Implement.** Build the responses from the join-fetched rows; with open-in-view off, don't touch lazy fields outside the fetch.

- [ ] **Step 4: Run the whole suite.** Run `./mvnw.cmd clean test`. Expected: all PASS.

- [ ] **Step 5: Commit**: `git commit -m "Recurring: entries carry their repeat and starting-balance flag"`

### Task 5: Deleting with a scope

**Files:**
- Create: `backend/src/main/java/com/mockbank/budget/service/ChangeScope.java`
- Modify: `BalanceService.java`, `AdjustmentController.java`
- Test: `BalanceServiceTest.java`, `AdjustmentApiTest.java`

**Interfaces:**
- Produces:
  - `enum ChangeScope { ONE, FUTURE; static ChangeScope parse(String value, String unknownMessage) }`: null or `"ONE"` → ONE, `"FUTURE"` → FUTURE, anything else → `IllegalArgumentException(unknownMessage)`.
  - `void deleteAdjustment(User user, Long id, ChangeScope scope)`; the 2-arg version delegates with ONE.
  - Private helper `void stopSeriesFrom(BalanceAdjustment chosen)`, reused by Task 6:
    - `deleteSeriesFrom(seriesId, chosen.scheduledDate)`
    - then the series ends at `scheduledDate − 1 day`
    - then the series is deleted if `countBySeriesId == 0`.
  - The DELETE endpoint takes `@RequestParam(required = false) String scope` and parses it with `"Unknown delete choice"`.

- [ ] **Step 1: Write the failing tests** (service + API).
  - `futureDeletesFromScheduledDate`: weekly from 2026-12-01 until 2027-01-26. Delete FUTURE at the 2026-12-15 copy → copies 12-01 and 12-08 stay, and the series `endDate == 2026-12-14`.
  - `movedCopyGoesBySchedule` (Review Focus 2):
    - Weekly from 2026-12-01. Move the 12-22 copy to 12-09 by calling `update(...)` on the entity directly, since the edit endpoint doesn't exist yet.
    - Delete FUTURE at the 12-15 copy → the copy now dated 12-09 is deleted, and the 12-08 copy stays.
  - `futureFromFirstCopyDeletesSeries`: no rows and no series row remain.
  - `oneDeletesOnlyThatCopy`: the series stays.
  - `onlyCopyDeletedRemovesSeries`
  - `futureOnSingleActsLikeOne`
  - `unknownScope400`: `?scope=ALL` → "Unknown delete choice".
  - `otherUsersIdFuture404` (Review Focus 5): row and series counts for both users don't change.
  - `zeroCheckRunsOnceAfterFuture`: a balance that reaches exactly 0.00 after a FUTURE delete turns the marker on.

- [ ] **Step 2: Run and see them fail.** Run `./mvnw.cmd clean test -Dtest=BalanceServiceTest,AdjustmentApiTest`. Expected: FAIL.

- [ ] **Step 3: Implement.**

- [ ] **Step 4: Run the whole suite.** Run `./mvnw.cmd clean test`. Expected: all PASS.

- [ ] **Step 5: Commit**: `git commit -m "Recurring: delete one copy or this and all future copies"`

### Task 6: Editing (`PUT /api/adjustments/{id}?scope=`)

**Files:**
- Modify: `BalanceService.java`, `AdjustmentController.java`
- Test: `BalanceServiceTest.java`, `AdjustmentApiTest.java` (or a new `EditApiTest.java`)

**Interfaces:**
- Consumes: `ChangeScope`, `stopSeriesFrom`, `addEntry` internals (Tasks 3 and 5).
- Produces:
  - `SavedEntry editEntry(User user, Long id, ChangeScope scope, EntryValues values, RepeatRequest repeat)`, one transaction, following §10.
  - `PUT /api/adjustments/{id}`:
    - takes the same body as POST;
    - `scope` is parsed with `"Unknown edit choice"`;
    - it returns 200 `SavedAdjustmentResponse`;
    - a missing or foreign id → 404.
- Rules, in order:
  1. Load with `findWithSeriesByIdAndUserId`, else `AdjustmentNotFoundException`.
  2. **Flagged entry:** if `values.type != INCOME` → "The starting balance is always an income".
  3. **Single entry** (series null; scope ignored):
     - Without `repeat`: run today's checks, `update(...)` in place, `repeatCount` null.
     - With `repeat`: validate everything first, then delete the row and save as `addEntry`. If the old row was flagged, the first new copy is flagged; otherwise the add rules apply.
  4. **Copy, ONE:** checks only `date`, `amount` and `description` (today's messages). Then `update(date, amount, row.type, true, description)`; series and scheduled date are kept.
  5. **Copy, FUTURE:**
     - Validate the body fully, as for add, **before** deleting anything.
     - `last = lastScheduledBefore(seriesId, chosen.scheduledDate)`. If `last != null` and `!values.date.isAfter(last)` → "Start after [Month D, YYYY], the last earlier entry of this repeat". Format the date as `MMMM d, yyyy` in `Locale.US`.
     - Then `stopSeriesFrom(chosen)` and save the body via the add path (with a repeat → a new series; without one → a single entry).
     - The flag moves to the first new row if the chosen copy was flagged; otherwise the add rules apply.
  6. An edit never turns `awaitingStartingBalance` on.

- [ ] **Step 1: Write the failing tests:**
  - `singleEditedInPlaceKeepsId`
  - `singleBecomesRepeat`: returns `repeatCount` and the old id is gone.
  - `flaggedSingleBecomesRepeatMovesFlagToFirstCopy`
  - `flaggedTypeChange400`: "The starting balance is always an income"
  - `oneMovesCopyKeepsSchedule`: the copy keeps `seriesId` and its `scheduledDate`, has the new date and amount, and other copies are unchanged.
  - `oneIgnoresTypeAndRepeat`
  - `futureReplacesFromScheduledDate`: weekly paycheck from 2026-12-04; edit FUTURE at the 2026-12-18 copy with date 2026-12-17 and amount 1300.00 → old copies 12-04 stays, old series ends 12-17, new series starts 12-17 weekly.
  - `futureWithoutRepeatLeavesOneEntry`
  - `futureOverlap400`: date 2026-12-04 when the last staying copy is 12-04 → "Start after December 4, 2026, the last earlier entry of this repeat", and nothing changed.
  - `futureInvalidBodyChangesNothing`: e.g. "Repeat every 1 to 52 weeks" leaves every row in place.
  - `editNeverTurnsWaitingOn`
  - `awaitingUserFutureIncomeTakesFlag`
  - `movedCopyFutureEditGoesBySchedule` (Review Focus 2)
  - `otherUsersId404` (Review Focus 5)
  - `unknownScope400`: "Unknown edit choice"

- [ ] **Step 2: Run and see them fail.** Run `./mvnw.cmd clean test -Dtest=BalanceServiceTest,AdjustmentApiTest`. Expected: FAIL.

- [ ] **Step 3: Implement.**

- [ ] **Step 4: Run the whole suite.** Run `./mvnw.cmd clean test`. Expected: all PASS.

- [ ] **Step 5: Commit**: `git commit -m "Recurring: edit single entries, one copy, or this and all future copies"`

### Task 7: Repeat helpers (frontend, pure)

**Files:**
- Create: `frontend/src/utils/repeats.js`
- Test: `frontend/src/utils/repeats.test.js`
- Modify: `frontend/src/utils/calendarDates.js`: move `shortDate` here from `AddAdjustmentDialog` as the export `formatShortDate(key)` ("December 15, 2026") and use it there.

**Interfaces:**
- Produces:
  - `repeatDates(rule, limit = 3)`:
    - `rule` is `{ kind, intervalWeeks, monthDays, weekday, weekOrdinals, startDate, endDate }`, where `weekday` is `"FRIDAY"` and dates are keys.
    - It returns up to `limit` date keys, using the same rules as Task 1.
    - Work in UTC (`Date.UTC`, `getUTC*`) so no day shifts.
  - `describeRepeat(repeat, { withEnd = true } = {})`, with the §7 wording, e.g. "Every 2 weeks, no end date" or "Monthly on the 1st and last Friday, until March 1, 2027".
  - `repeatPhrase(repeat)`: the lower-case form without the end ("every 2 weeks", "monthly on the 1st"), for sentences and the day pop-up.
  - `parseIntervalWeeks(text)` → `{ value }` or `{ error: 'Repeat every 1 to 52 weeks' }`.
  - `export const REPEAT_KINDS = [['NONE','Does not repeat'],['EVERY_N_WEEKS','Every N weeks'],['MONTHLY_DAYS','Monthly on day(s)'],['MONTHLY_WEEKDAYS','Monthly on weekday(s)']]`

- [ ] **Step 1: Write the failing tests.**
  - Every Task 1 example, with the same expected keys; limit them to 3 where the list is longer.
  - `dstSafe` (Review Focus 1): every 1 week from `2027-03-07` → `['2027-03-07','2027-03-14','2027-03-21']`.
  - Every §7 wording line verbatim, including "Every week", "Monthly on the 1st, 15th and last day", "Monthly on the last day", "Monthly on the 2nd and 4th Tuesday" and "Monthly on the last Monday".
  - `parseIntervalWeeks`: '2' → 2; '0', '53', '1.5', '' and 'x' → the error.

- [ ] **Step 2: Run and see them fail.** Run `CI=true npx react-scripts test --watchAll=false src/utils/repeats`. Expected: FAIL (module not found).

- [ ] **Step 3: Implement.**

- [ ] **Step 4: Run the whole frontend suite.** Expected: all PASS (302 + new).

- [ ] **Step 5: Commit**: `git commit -m "Recurring: browser helpers for repeat dates and wording"`

### Task 8: API client

**Files:**
- Modify: `frontend/src/services/adjustmentService.js` and its test.

**Interfaces:**
- Produces:
  - `addAdjustment(entry)`: unchanged; `entry` may now carry `repeat`.
  - `deleteAdjustment(id, scope = 'ONE')` → `DELETE /api/adjustments/${id}?scope=${scope}`
  - `editAdjustment(id, scope, entry)` → `PUT /api/adjustments/${id}?scope=${scope}`, with body `entry`.
  - Update the "Adjustment" shape comment: `startingBalance`, `repeat`, and `repeatCount` on save.

- [ ] **Step 1: Failing tests** in the existing `adjustmentService.test.js` style: the URL, method and body for both new calls; the delete default is `?scope=ONE`.

- [ ] **Step 2: Run and see them fail.** Run `CI=true npx react-scripts test --watchAll=false src/services/adjustmentService`. Expected: FAIL.

- [ ] **Step 3: Implement.**

- [ ] **Step 4: Run the whole frontend suite.** Expected: all PASS. Then fix the existing callers' tests that assert the old DELETE URL.

- [ ] **Step 5: Commit**: `git commit -m "Recurring: client calls for scoped delete and edit"`

### Task 9: Shared entry form, and repeats in the add pop-up

**Files:**
- Create: `frontend/src/components/EntryForm.js` and `EntryForm.css`, holding the form fields moved out of `AddAdjustmentDialog`.
- Create: `frontend/src/utils/entryForm.js`, holding `validateEntry`, `toRequestBody` and `firstProblemField`.
- Create: `frontend/src/components/EntryCheckSummary.js`, the "Check your entry" `<dl>`.
- Modify: `AddAdjustmentDialog.js`, `AddAdjustmentDialog.test.js`, `MonthlyCalendarPage.js` (`handleAdjustmentSaved`)
- Test: `frontend/src/utils/entryForm.test.js`, `AddAdjustmentDialog.test.js`

**Interfaces:**
- Consumes: Task 7 helpers.
- Produces:
  - **Form state:** `{ amount, description, date, type, planned, repeatKind: 'NONE', intervalWeeks: '', monthDays: [], weekday: '', weekOrdinals: [], ends: null, endDate: '' }`. `ends` is `null | 'NEVER' | 'ON_DATE'`.
  - **`validateEntry(form)`** → `{ errors, amount }`, keyed by `amount, date, type, planned, intervalWeeks, monthDays, weekday, weekOrdinals, ends, endDate`:
    - the messages are the server's, from Task 3;
    - when the rule has no dates, `errors.endDate = 'This repeat has no dates before its end date'`;
    - `ON_DATE` with `endDate < date` → "The end date can't be before the start date".
  - **`toRequestBody(form, amount)`** → the POST/PUT body. `repeat` is null for 'NONE'; otherwise `{ kind, intervalWeeks, monthDays, weekday, weekOrdinals, ends, endDate }`.
  - **`EntryForm`** props: `{ form, errors, onChange(fieldName, value), locks = {}, refs, note }`. `locks` is `{ type, planned, repeat }`, booleans that grey out those groups. The element ids and the `refs` used for focus-on-error follow today's pattern.
  - **Labels (tests use these):**
    - select "Repeat", with the `REPEAT_KINDS` options;
    - number box "Number of weeks", shown as "Every [ ] weeks";
    - fieldset "Days of the month": checkboxes "1"–"31" and "Last day", plus the note "Months without a chosen day skip it. Use Last day for the end of every month.";
    - select "Weekday": placeholder "Choose a weekday…", then Monday–Sunday;
    - fieldset "Weeks of the month": checkboxes "1st", "2nd", "3rd", "4th", "Last";
    - fieldset "Ends": radios "No end date" and "Until", plus date box "End date".
  - **Behaviour (§6):**
    - choosing a repeat kind sets `planned = true`, disables "Unplanned" and shows "Repeats are always planned.";
    - choosing Monthly on day(s) while `monthDays` is empty ticks the Date's day;
    - choosing "Does not repeat" sets `ends = null` and `endDate = ''` and re-enables Unplanned;
    - the Ends radios are disabled while 'NONE';
    - "End date" is enabled only when `ends === 'ON_DATE'`.
  - **`EntryCheckSummary`** props: `{ form, amount, extraRows }`. Its rows are Amount, Type, Timing, Date and Description, plus, for repeats, "Repeats" (`describeRepeat`) and "First dates" (a `<ul>` of `formatShortDate` of `repeatDates(rule, 3)`, where the rule's `startDate` is the form's date).
  - **The add sentence for a repeat:** "This will add $X to your balance {repeatPhrase}, starting {formatShortDate(first date)}." It says "subtract $X from" for an expense.
  - **The submit button stays "Submit"**, as today. (Ruling: the spec's sketch says Next; the existing button text stays.)

- [ ] **Step 1: Write the failing tests.**
  - **`entryForm.test.js`:** each message; the no-dates case; `toRequestBody` for 'NONE' (repeat null) and for each kind.
  - **`AddAdjustmentDialog.test.js`:**
    - Repeat starts "Does not repeat" and the Ends radios are disabled;
    - choosing "Every N weeks" checks Planned and disables Unplanned, and the note shows;
    - back to "Does not repeat" clears Ends and disables it again;
    - monthly days ticks the Date's day;
    - Submit with a repeat and nothing else filled shows "Repeat every 1 to 52 weeks" and "Choose when it ends", with focus in screen order;
    - the summary shows "Every 2 weeks, no end date" and three first dates;
    - the sentence "This will add $1,200.00 to your balance every 2 weeks, starting December 4, 2026.";
    - Confirm sends the exact body with `repeat`;
    - a double Confirm sends once (Review Focus 4);
    - the existing tests still pass unchanged.
  - **Page test (if one exists for save):** a saved repeat (`repeatCount: 5`) is not appended locally; the month reloads.

- [ ] **Step 2: Run and see them fail.** Run `CI=true npx react-scripts test --watchAll=false src/components/AddAdjustmentDialog src/utils/entryForm`. Expected: FAIL.

- [ ] **Step 3: Implement.** Move the fields into `EntryForm` without changing today's markup, so the existing tests keep passing. Then add the repeat fields.

- [ ] **Step 4: Run the whole frontend suite.** Expected: all PASS.

- [ ] **Step 5: Commit**: `git commit -m "Recurring: repeat choices in the add pop-up"`

### Task 10: Day pop-up line and the Edit entry button

**Files:**
- Modify: `DayDetailsDialog.js`, `DayDetailsDialog.test.js`

**Interfaces:**
- Produces: a new prop `onEdit`. "Edit entry" appears next to "Delete entry", only on a day with entries, and calls `onEdit`. A repeating entry gets a `day-details-kind` line `↻ Repeats ${repeatPhrase(repeat)}`.

- [ ] **Step 1: Write the failing tests:**
  - "↻ Repeats every 2 weeks" shows for a copy and is absent for a single entry;
  - "Edit entry" calls `onEdit`;
  - "Edit entry" isn't shown on an empty day.

- [ ] **Step 2: Run and see them fail.** Run `CI=true npx react-scripts test --watchAll=false src/components/DayDetailsDialog`. Expected: FAIL.

- [ ] **Step 3: Implement.**

- [ ] **Step 4: Run the whole frontend suite.** Expected: PASS.

- [ ] **Step 5: Commit**: `git commit -m "Recurring: day pop-up shows repeats and offers Edit entry"`

### Task 11: The delete pop-up's repeat step

**Files:**
- Create: `frontend/src/components/EntrySummary.js`, the summary row moved out of `DeleteAdjustmentDialog`. It adds the repeat line ("Repeats every 2 weeks, no end date") when `adjustment.repeat`, and exports `entryName`, `entryType` and `signedAmount`.
- Modify: `DeleteAdjustmentDialog.js` and its test.

**Interfaces:**
- Produces:
  - **Steps:** `'pick' | 'scope' | 'confirm' | 'done'`. Delete on a copy → 'scope'; on a single entry → 'confirm', as today.
  - **The 'scope' step:**
    - title "This entry repeats", with a one-line entry summary;
    - buttons "Delete only this entry" (focused first) and "Delete this and all future entries", and Cancel → 'pick' with the entry still chosen.
  - **The 'confirm' step for FUTURE:** the warning reads "This will delete this entry and every later one in this repeat. Earlier ones stay. This can't be undone." Cancel → 'scope' for a copy, or 'pick' for a single entry.
  - **The request:** `deleteAdjustment(id, scope)`.
  - **The 'done' step for FUTURE:**
    - title "Repeat stopped";
    - text "{name} ({signed amount}) on {formatShortDate(date)} and every later one were deleted.", e.g. "Paycheck (+$1,200.00) on December 18, 2026 and every later one were deleted."
    - ONE keeps today's text.
  - **The drop-down label** ends with " · Repeats" for copies.

- [ ] **Step 1: Write the failing tests:**
  - a single entry skips the scope step (the existing tests stay green);
  - a copy shows "This entry repeats", with focus on "Delete only this entry";
  - Cancel returns to pick with the entry still chosen;
  - FUTURE shows the warning, sends `('id', 'FUTURE')` and lands on "Repeat stopped" with the exact text;
  - ONE sends `'ONE'`;
  - Cancel on confirm returns to scope;
  - 404 and 401 handling works for both scopes.

- [ ] **Step 2: Run and see them fail.** Run `CI=true npx react-scripts test --watchAll=false src/components/DeleteAdjustmentDialog`. Expected: FAIL.

- [ ] **Step 3: Implement.**

- [ ] **Step 4: Run the whole frontend suite.** Expected: PASS.

- [ ] **Step 5: Commit**: `git commit -m "Recurring: delete only this entry or this and all future entries"`

### Task 12: The edit pop-up and the page wiring

**Files:**
- Create: `frontend/src/components/EditAdjustmentDialog.js`, its CSS if needed, and `EditAdjustmentDialog.test.js`.
- Modify: `MonthlyCalendarPage.js`: add an `editingDay` state and `openEditFromDay`, `backFromEdit`, `finishEditing` and `handleAdjustmentEdited` in the delete handlers' pattern. Pass `onEdit` to `DayDetailsDialog`.

**Interfaces:**
- Consumes: `EntryForm`, `validateEntry`, `toRequestBody`, `EntryCheckSummary`, `EntrySummary`, `editAdjustment`, `describeRepeat`, `repeatPhrase`, `repeatDates`.
- Produces: `EditAdjustmentDialog({ dateKey, adjustments, onEdited, onEntryMissing, onBack, onDone, onSessionExpired })`.
- **Steps:** `'pick' | 'scope' | 'form' | 'check' | 'done'`, as in §11.
  - **'pick'** reuses the delete pop-up's pick layout. Its title is "Edit an entry" and the button is "Next".
  - **'scope'** (copies only) has the title "This entry repeats" and the buttons "Edit only this entry" and "Edit this and all future entries".
  - **'form'** has the title "Edit entry" and uses `EntryForm`, pre-filled:
    - **single:** the entry's values, `repeatKind 'NONE'`, `ends null`;
    - **ONE:** the entry's own date; type, planned and repeat are locked; the note reads "Changes only this entry. To change the repeat, choose 'Edit this and all future entries'.";
    - **FUTURE:** date = `repeat.scheduledDate`; the repeat fields come from the series; `ends` is `'NEVER'` when `endDate` is null, otherwise `'ON_DATE'`;
    - **`startingBalance`:** the type is locked.
    - Cancel goes back one step.
  - **'check'** has the title "Check your changes":
    - `EntryCheckSummary` of the new values, with an extra row **Before**: "{name}, {signed amount}, {formatShortDate(date)}".
    - For ONE, the Repeats and First dates rows are replaced by **Part of**: "Repeats {repeatPhrase}".
    - The effect sentence is exactly one of the four in §11.4.
    - "Continue editing" goes back and Confirm saves. A double Confirm sends once (Review Focus 4).
    - Server errors show as a `role="alert"` line, like the add pop-up's save error, e.g. the overlap message.
  - **'done'** has the title "Entry updated" or (FUTURE) "Repeat updated", the text "{name} was updated." and OK → `onDone`.
  - **404** goes back to 'pick' with "This entry no longer exists. It may have been deleted already." and calls `onEntryMissing`. **401** calls `onSessionExpired`.
- **Page:** `handleAdjustmentEdited` calls `onMeChanged()` and reloads the month.

- [ ] **Step 1: Write the failing tests**, one per behaviour above:
  - the pre-fill for each of single, ONE, FUTURE and the starting balance;
  - the locks;
  - the exact sentences;
  - the body and scope sent: single → `'ONE'`;
  - the done titles;
  - 404 and 401;
  - the overlap error shown on 'check';
  - the page opens the edit pop-up from the day pop-up and goes back to the day on Cancel at pick.

- [ ] **Step 2: Run and see them fail.** Run `CI=true npx react-scripts test --watchAll=false src/components/EditAdjustmentDialog src/pages/MonthlyCalendar`. Expected: FAIL.

- [ ] **Step 3: Implement.**

- [ ] **Step 4: Run the whole frontend suite and the whole backend suite.** Expected: all PASS.

- [ ] **Step 5: Commit**: `git commit -m "Recurring: edit pop-up for single entries and repeats"`

### Task 13: Run on the real database and check end to end (asks the user)

**Files:** none changed, unless a problem is found.

- [ ] **Step 1: Ask the user** before starting MySQL and before running migration 005 on `budget_app`. Show them the file first.
- [ ] **Step 2: Run 005 once they agree,** piping the file into `mysql.exe` with `MYSQL_PWD` set from the properties file without printing it. Then start the backend: it must start, which proves `ddl-auto=validate` agrees with the schema.
- [ ] **Step 3: Speed check.** As demouser through the API, save the worst case: MONTHLY_DAYS with all 31 days plus LAST, from 2000-01-01, no end. Time the request; it should take a few seconds. Then delete it with `scope=FUTURE` from its first copy, so demouser's data is back to what it was. Report the timing.
- [ ] **Step 4: Browser check.** Run headless Edge through CDP, using the scratchpad script pattern from the loan estimator. Ask about the Tailscale or host-check workaround first if the dev server needs it. Then:
  1. add a weekly repeat;
  2. see the markers and the "↻" line;
  3. edit one copy ("only this entry");
  4. edit "this and all future";
  5. delete "this and all future";
  6. confirm that demouser's original 7 entries are unchanged at the end.
- [ ] **Step 5: Ledger the results.** No commit unless something was fixed.
