# Add Income/Expense Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Users can add planned or unplanned incomes and expenses from the main page, through a two-step pop-up (form → "Check your entry" → Confirm), opened from the panel or from any calendar day. The calendar and the "as of today" balance update after saving.

**Architecture:** One new backend endpoint, `POST /api/adjustments`, validated in `BalanceService`. It uses the existing table, so there is no schema change. On the frontend, a new `AddAdjustmentDialog` keeps the form values for its whole life and switches between two steps inside the existing `Modal`. `MonthlyCalendarPage` decides which single pop-up is open and where Confirm or Cancel leads. Every in-month calendar day becomes a button.

**Tech Stack:** Java 17 / Spring Boot 3.5.16 (Spring Security, Spring Data JPA, Jackson, H2 for tests), MySQL `budget_app`, React 19 (Create React App 5), Jest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-08-add-balance-adjustment-design.md`. Read it first; this plan implements it.

## Global Constraints

- **Branch:** work on `feature/add-balance-adjustment`. Commit at the end of each task. Never push or merge without asking.
- **Ownership:** the entry's user always comes from the session (`Principal.getName()` → `AccountService.requireUser`). Any user field in the request body is ignored.
- **Balance:** the rule is unchanged. It is the sum of income − expense dated **today or earlier**, with today from the injected `Clock`. Tests use the fixed today **2026-12-08** (`FixedClockConfig`).
- **Money:** amounts travel as decimal strings and are stored with scale 2, always positive, at most `9999999999.99`. The direction comes from `type` (`INCOME` / `EXPENSE`).
- **Allowed dates:** `2000-01-01` through `2100-12-31`, inclusive.
- **Description:** optional. It is trimmed; blank is stored as `null`; at most 100 characters after trimming.
- **Exact user-facing text** (copy verbatim):
  - Buttons: "Add income/expense", "Cancel", "Submit", "Continue editing", "Confirm", "Saving…".
  - Pop-up titles: "Add income or expense", "Check your entry".
  - Field labels: "Amount ($)", "Description (optional)", "Date"; radio groups "Type" (Income / Expense) and "Timing" (Planned / Unplanned).
  - Field errors: "Enter a date", "Enter a date between 2000 and 2100", "Choose Income or Expense", "Choose Planned or Unplanned", "Amount must be more than $0.00", "Amount is too large".
  - Empty day: "No income or expenses on this day."
- **One pop-up on screen at a time.** Reuse `Modal`, `Marker`, `formatMoney`, `formatLongDate`, `markerKind` and `apiClient`.
- **Colours and breakpoint** as before: green `#006648`, tint `#ebf3ee`, divider `#c9ddd1`, breakpoint 768px.
- **Running tests:** backend `./mvnw.cmd -B test` (from `backend/`); frontend `CI=true npx react-scripts test` (from `frontend/`), plus `npm run build`, which must compile with no warnings.
- **Scope:** stay within the spec. No delete, no editing of saved entries, no stretch goals.

## Review Focus

1. **A date that is empty or half-typed in the date picker.** The browser reports it as `""`. Expected: "Enter a date", and nothing is sent. Pinned by the Task 3 test "Submit with nothing filled shows all four messages and sends nothing".
2. **An entry dated exactly today.** It counts in the balance *now*; tomorrow's doesn't. Expected: the balance changes for today and not for the future, and the step-2 sentence says "now" vs "on <date>". Pinned by Task 1 `futureEntryDoesNotChangeBalanceButTodaysDoes` and the Task 3 sentence tests.
3. **Double-clicking Confirm.** Expected: exactly one entry is saved. Pinned by the Task 3 test "Confirm sends the request once even if clicked twice".
4. **Leaving step 2 while a save is running** (Esc, ×, Continue editing). Expected: ignored until the save finishes, so the user never wonders whether it saved. Pinned by the Task 3 test "can't go back while saving".
5. **A bad value that reaches the backend directly** (unknown type, impossible date, `planned: "maybe"`). Expected: a 400 naming the field's problem, never "Amount must be a number". Pinned by Task 1 `unreadableFieldsGetTheirOwnMessage`.

---

## File Structure

**Backend (`backend/src/...`, package `com.mockbank.budget`)**

| File | Change |
|---|---|
| `main/.../controller/NewAdjustmentRequest.java` | create: request body record |
| `main/.../controller/AdjustmentController.java` | add `POST /api/adjustments` |
| `main/.../controller/ApiExceptionHandler.java` | unreadable body: message per JSON field |
| `main/.../service/BalanceService.java` | add `addAdjustment(...)`, shared amount check |
| `test/.../AdjustmentApiTest.java` | new endpoint tests |

**Frontend (`frontend/src/`)**

| File | Change |
|---|---|
| `utils/calendarDates.js` (+ test) | `parseAmountInput(text, { zeroMessage })`, too-large check, new `dateKeyError` |
| `services/adjustmentService.js` (+ new test) | add `addAdjustment` |
| `components/StartingBalanceDialog.js` | pass its own zero message |
| `components/AddAdjustmentDialog.js` + `.css` + `.test.js` | create: the two-step pop-up |
| `components/CalendarGrid.js` + `.css` (+ test) | every in-month day is a button |
| `components/DayDetailsDialog.js` + `.css` (+ test) | empty-day text, "Add income/expense" |
| `pages/MonthlyCalendar/MonthlyCalendarPage.js` + `.css` | panel button, pop-up flow |
| `App.test.js` | flow tests |

---

### Task 1: Backend — `POST /api/adjustments`

**Files:**
- Create: `backend/src/main/java/com/mockbank/budget/controller/NewAdjustmentRequest.java`
- Modify: `controller/AdjustmentController.java`, `controller/ApiExceptionHandler.java`, `service/BalanceService.java`
- Test: `backend/src/test/java/com/mockbank/budget/AdjustmentApiTest.java`

**Interfaces:**
- Consumes: `AccountService.requireUser(String)`, `BalanceAdjustment(User, LocalDate, BigDecimal, AdjustmentType, boolean, String)`, `AdjustmentResponse.from(BalanceAdjustment)`, the existing `testSession` / `demoSession` setup (testuser has no entries; demouser has 2 in December 2026).
- Produces:
  - `POST /api/adjustments`, body `{date:"YYYY-MM-DD", amount:"950.00", type:"INCOME"|"EXPENSE", planned:boolean, description?:string}`, returns `201` plus `AdjustmentResponse`.
  - `record NewAdjustmentRequest(LocalDate date, BigDecimal amount, AdjustmentType type, Boolean planned, String description)`.
  - `BalanceAdjustment BalanceService.addAdjustment(User user, LocalDate date, BigDecimal amount, AdjustmentType type, Boolean planned, String description)`.

- [ ] **Step 1: Write the failing tests** in `AdjustmentApiTest`. Add a helper `postAdjustment(MockHttpSession, String json)` that posts to `/api/adjustments` with `csrf()` and JSON content, mirroring `postStartingBalance`. Then add:

```java
@Test
void addAdjustmentSavesForTheSessionUser() throws Exception {
    postAdjustment(testSession, "{\"date\":\"2026-12-05\",\"amount\":\"950\",\"type\":\"EXPENSE\",\"planned\":true,\"description\":\"  Rent  \",\"username\":\"demouser\",\"userId\":1}")
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.id").exists())
            .andExpect(jsonPath("$.date").value("2026-12-05"))
            .andExpect(jsonPath("$.amount").value("950.00"))
            .andExpect(jsonPath("$.type").value("EXPENSE"))
            .andExpect(jsonPath("$.planned").value(true))
            .andExpect(jsonPath("$.description").value("Rent"));
    mvc.perform(get("/api/adjustments").param("month", "2026-12").session(testSession))
            .andExpect(jsonPath("$.length()").value(1));
    mvc.perform(get("/api/adjustments").param("month", "2026-12").session(demoSession))
            .andExpect(jsonPath("$.length()").value(2)); // demouser untouched
}

@Test
void blankDescriptionIsStoredAsNull() throws Exception {
    postAdjustment(testSession, "{\"date\":\"2026-12-05\",\"amount\":\"5\",\"type\":\"INCOME\",\"planned\":false,\"description\":\"   \"}")
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.description").value(org.hamcrest.Matchers.nullValue()));
}

@Test
void descriptionOfExactly100CharactersIsAccepted() throws Exception {
    postAdjustment(testSession, "{\"date\":\"2026-12-05\",\"amount\":\"5\",\"type\":\"INCOME\",\"planned\":false,\"description\":\" " + "a".repeat(100) + " \"}")
            .andExpect(status().isCreated());
}

@ParameterizedTest
@CsvSource(delimiter = '|', value = {
    "{\"date\":\"2026-12-05\",\"type\":\"INCOME\",\"planned\":true}|Amount must be more than $0.00",
    "{\"date\":\"2026-12-05\",\"amount\":\"0\",\"type\":\"INCOME\",\"planned\":true}|Amount must be more than $0.00",
    "{\"date\":\"2026-12-05\",\"amount\":\"-5\",\"type\":\"INCOME\",\"planned\":true}|Amount must be more than $0.00",
    "{\"date\":\"2026-12-05\",\"amount\":\"1.234\",\"type\":\"INCOME\",\"planned\":true}|Use at most 2 decimal places",
    "{\"date\":\"2026-12-05\",\"amount\":\"10000000000.00\",\"type\":\"INCOME\",\"planned\":true}|Amount is too large",
    "{\"amount\":\"5\",\"type\":\"INCOME\",\"planned\":true}|Enter a date",
    "{\"date\":\"1999-12-31\",\"amount\":\"5\",\"type\":\"INCOME\",\"planned\":true}|Enter a date between 2000 and 2100",
    "{\"date\":\"2101-01-01\",\"amount\":\"5\",\"type\":\"INCOME\",\"planned\":true}|Enter a date between 2000 and 2100",
    "{\"date\":\"2026-12-05\",\"amount\":\"5\",\"planned\":true}|Choose Income or Expense",
    "{\"date\":\"2026-12-05\",\"amount\":\"5\",\"type\":\"INCOME\"}|Choose Planned or Unplanned",
})
void rejectsBadEntries(String json, String message) throws Exception {
    postAdjustment(testSession, json)
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.message").value(message));
}

@Test
void rejectsDescriptionOver100Characters() throws Exception {
    postAdjustment(testSession, "{\"date\":\"2026-12-05\",\"amount\":\"5\",\"type\":\"INCOME\",\"planned\":true,\"description\":\"" + "a".repeat(101) + "\"}")
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.message").value("Description can be at most 100 characters"));
}

@ParameterizedTest
@CsvSource(delimiter = '|', value = {
    "{\"date\":\"2026-13-45\",\"amount\":\"5\",\"type\":\"INCOME\",\"planned\":true}|Enter a date",
    "{\"date\":\"2026-12-05\",\"amount\":\"5\",\"type\":\"SAVINGS\",\"planned\":true}|Choose Income or Expense",
    "{\"date\":\"2026-12-05\",\"amount\":\"5\",\"type\":\"INCOME\",\"planned\":\"maybe\"}|Choose Planned or Unplanned",
    "{\"date\":\"2026-12-05\",\"amount\":\"abc\",\"type\":\"INCOME\",\"planned\":true}|Amount must be a number",
    "not json|Request body is not valid",
})
void unreadableFieldsGetTheirOwnMessage(String body, String message) throws Exception {
    postAdjustment(testSession, body)
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.message").value(message));
}

@Test
void futureEntryDoesNotChangeBalanceButTodaysDoes() throws Exception {
    postAdjustment(testSession, "{\"date\":\"2026-12-09\",\"amount\":\"100\",\"type\":\"INCOME\",\"planned\":true}")
            .andExpect(status().isCreated());
    mvc.perform(get("/api/me").session(testSession))
            .andExpect(jsonPath("$.balance").value("0.00"))
            .andExpect(jsonPath("$.hasAdjustments").value(true));
    postAdjustment(testSession, "{\"date\":\"2026-12-08\",\"amount\":\"40\",\"type\":\"EXPENSE\",\"planned\":false}")
            .andExpect(status().isCreated());
    mvc.perform(get("/api/me").session(testSession))
            .andExpect(jsonPath("$.balance").value("-40.00"));
}

@Test
void addAdjustmentWithoutSessionIs401() throws Exception {
    mvc.perform(post("/api/adjustments").with(csrf()).contentType(MediaType.APPLICATION_JSON)
                    .content("{\"date\":\"2026-12-05\",\"amount\":\"5\",\"type\":\"INCOME\",\"planned\":true}"))
            .andExpect(status().isUnauthorized());
}

@Test
void addAdjustmentWithoutCsrfIs403() throws Exception {
    mvc.perform(post("/api/adjustments").session(testSession).contentType(MediaType.APPLICATION_JSON)
                    .content("{\"date\":\"2026-12-05\",\"amount\":\"5\",\"type\":\"INCOME\",\"planned\":true}"))
            .andExpect(status().isForbidden());
}
```

The existing `startingBalanceRejectsNonNumber` ("Amount must be a number") must keep passing.

- [ ] **Step 2: Run to verify they fail.** Run: `./mvnw.cmd -B test -Dtest=AdjustmentApiTest` (from `backend/`). Expected: FAIL. The new endpoint returns 404/405 and the messages don't match. The existing tests still pass.

- [ ] **Step 3: Implement.**
  - **`NewAdjustmentRequest`:** a record as in Interfaces. `planned` is a `Boolean`, so a missing value is `null`.
  - **`BalanceService.addAdjustment`:**
    - Run the checks in the order of the parameterized rows: amount, then date, then type, then planned, then description. Each throws `IllegalArgumentException` with the exact message.
    - Pull the three amount checks out of `addStartingBalance` into `private void checkAmount(BigDecimal amount, String notPositiveMessage)`. The starting balance passes "Starting balance must be more than $0.00"; the new method passes "Amount must be more than $0.00".
    - Add constants `MIN_DATE = LocalDate.of(2000, 1, 1)` and `MAX_DATE = LocalDate.of(2100, 12, 31)`.
    - Trim the description (`strip()`); blank becomes `null`; more than 100 characters fails.
    - Save with `amount.setScale(2, RoundingMode.UNNECESSARY)`.
  - **`AdjustmentController`:** add `@PostMapping @ResponseStatus(CREATED) public AdjustmentResponse add(@RequestBody NewAdjustmentRequest body, Principal principal)`. Look up the user from the principal and call `addAdjustment`. Update the class Javadoc's endpoint list.
  - **`ApiExceptionHandler.unreadableBody`:** if `e.getCause()` is a Jackson `JsonMappingException` with a non-empty path, map the last path element's field name to a message:
    - `amount` → "Amount must be a number"
    - `date` → "Enter a date"
    - `type` → "Choose Income or Expense"
    - `planned` → "Choose Planned or Unplanned"
    - anything else, or no path → "Request body is not valid"

- [ ] **Step 4: Run the backend suite.** Run: `./mvnw.cmd -B test`. Expected: all tests pass: 40 existing plus the new ones, `BUILD SUCCESS`.

- [ ] **Step 5: Commit.** `git add backend && git commit -m "Add endpoint to save an income or expense"`

---

### Task 2: Frontend helpers — amount message, date check, `addAdjustment`

**Files:**
- Modify: `frontend/src/utils/calendarDates.js`, `utils/calendarDates.test.js`, `services/adjustmentService.js`, `components/StartingBalanceDialog.js`
- Create test: `frontend/src/services/adjustmentService.test.js`

**Interfaces:**
- Produces:
  - `parseAmountInput(text: string, { zeroMessage = 'Amount must be more than $0.00' } = {}) → { value: '1500.00' } | { error: string }`. New error: "Amount is too large" when the whole-number part has more than 10 digits (after removing leading zeros).
  - `dateKeyError(key: string) → string | null`:
    - returns "Enter a date" for empty input, anything not `YYYY-MM-DD`, or an impossible date (it must survive `toDateKey(parseDateKey(key)) === key`);
    - returns "Enter a date between 2000 and 2100" outside `2000-01-01`…`2100-12-31`;
    - otherwise returns `null`.
  - `addAdjustment({ date, amount, type, planned, description }) → Promise<Adjustment>` posts `/api/adjustments` with that body.

- [ ] **Step 1: Write the failing tests.**
  - In `calendarDates.test.js`:
    - change the two `'0'` / `'0.00'` rows in the `parseAmountInput` reject table to expect `'Amount must be more than $0.00'`;
    - add:

```js
test('the caller can word the zero message', () => {
  expect(parseAmountInput('0', { zeroMessage: 'Starting balance must be more than $0.00' }))
    .toEqual({ error: 'Starting balance must be more than $0.00' });
});
test.each(['10000000000', '$10,000,000,000.00', '00010000000000'])('rejects %p as too large', (input) => {
  expect(parseAmountInput(input)).toEqual({ error: 'Amount is too large' });
});
test('accepts the largest amount', () => {
  expect(parseAmountInput('9,999,999,999.99')).toEqual({ value: '9999999999.99' });
});

describe('dateKeyError', () => {
  test.each([
    ['', 'Enter a date'],
    ['2026-1-5', 'Enter a date'],
    ['2026-02-30', 'Enter a date'],
    ['1999-12-31', 'Enter a date between 2000 and 2100'],
    ['2101-01-01', 'Enter a date between 2000 and 2100'],
    ['2000-01-01', null],
    ['2100-12-31', null],
    ['2026-12-08', null],
  ])('%p → %p', (key, expected) => {
    expect(dateKeyError(key)).toBe(expected);
  });
});
```

  - In the new `adjustmentService.test.js`, mock `./apiClient` and check the request:

```js
jest.mock('./apiClient');
test('addAdjustment posts the entry', async () => {
  apiRequest.mockResolvedValue({ id: 9 });
  const entry = { date: '2026-12-15', amount: '950.00', type: 'EXPENSE', planned: true, description: 'Rent' };
  await expect(addAdjustment(entry)).resolves.toEqual({ id: 9 });
  expect(apiRequest).toHaveBeenCalledWith('/api/adjustments', { method: 'POST', body: entry });
});
```

- [ ] **Step 2: Run to verify they fail.** Run: `CI=true npx react-scripts test calendarDates adjustmentService`. Expected: FAIL. `dateKeyError` and `addAdjustment` are undefined, and the zero and too-large messages don't match.

- [ ] **Step 3: Implement.**
  - Add the zero-message option and the too-large check to `parseAmountInput`, and update its doc comment ("Reads a typed money amount").
  - Add `dateKeyError`, and `addAdjustment` (with the `Adjustment` comment already in the file).
  - `StartingBalanceDialog` calls `parseAmountInput(amountText, { zeroMessage: 'Starting balance must be more than $0.00' })`.

- [ ] **Step 4: Run the frontend suite.** Run: `CI=true npx react-scripts test`. Expected: all suites pass, including the unchanged `StartingBalanceDialog` tests.

- [ ] **Step 5: Commit.** `git add frontend/src && git commit -m "Add amount and date checks and the add-entry service call"`

---

### Task 3: `AddAdjustmentDialog` — one pop-up, two steps

**Files:**
- Create: `frontend/src/components/AddAdjustmentDialog.js`, `AddAdjustmentDialog.css`, `AddAdjustmentDialog.test.js`

**Interfaces:**
- Consumes: `Modal({title, onClose, children})` (focuses `[data-autofocus]` on mount), `Marker({kind})`, `markerKind({type, planned})`, `formatMoney`, `formatLongDate`, `parseAmountInput`, `dateKeyError`, `addAdjustment`, `ApiError`.
- Produces: `<AddAdjustmentDialog initialDate todayKey onSaved onClose onSessionExpired />`.
  - `initialDate` and `todayKey` are `"YYYY-MM-DD"`.
  - `onSaved(savedAdjustment)` is called after a successful save.
  - `onClose()` is called on Cancel, or on ×, Esc or an outside click in step 1.
  - `onSessionExpired()` is called on a 401.

**Behaviour:** as in the spec's "Add pop-up" section. Points to pin down:
- **Form state:** one state object `{ amount, description, date, type: null | 'INCOME' | 'EXPENSE', planned: null | true | false }`, plus `step: 'edit' | 'confirm'`, `errors` (per field), `isSaving`, `saveError`, and a `savingRef` guard.
- **Radios:** Income / Expense share `name="type"`; Planned / Unplanned share `name="timing"`. Each group is a `<fieldset>` with `<legend>` "Type" / "Timing".
- **Field errors:** shown in a `<p className="field-error" id=…>` under the field, linked with `aria-describedby`, with `aria-invalid` on the field.
- **Submit:**
  - validates all fields: `parseAmountInput(amount)` (default zero message), `dateKeyError(date)`, `type === null`, `planned === null`;
  - if anything fails, focuses the first invalid field in form order;
  - otherwise moves to step 2.
- **Step 2:**
  - a `<dl>` with Amount `formatMoney`, Type (`<Marker kind={markerKind({type, planned})}/>` plus "Income"/"Expense"), Timing, Date `formatLongDate`, and Description (trimmed, or "None");
  - the sentence:
    - **income:** "This will add $X to your balance ⟨when⟩."
    - **expense:** "This will subtract $X from your balance ⟨when⟩."
    - **⟨when⟩** is "now" if `date <= todayKey` (string comparison of the keys). Otherwise it is "on December 15, 2026": `parseDateKey(date).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })`, with no weekday.
- **Focus:** Confirm is focused when step 2 appears; Amount is focused when returning to step 1 (a `useEffect` on `step`, skipping the first render).
- **Modal `onClose`:** step 1 → `onClose()`; step 2 → ignore while saving, otherwise back to step 1.
- **Confirm sends:** `addAdjustment({ date, amount: parsedValue, type, planned, description: description.trim() || null })`. On success → `onSaved(result)`. On a 401 → `onSessionExpired()`. On any other error → show `err.message` in `role="alert"` and re-enable.

- [ ] **Step 1: Write the failing tests** in `AddAdjustmentDialog.test.js`. Mock `../services/adjustmentService`, and add a render helper with `initialDate="2026-12-08" todayKey="2026-12-08"` and `jest.fn()` callbacks. Add a `fillValid()` helper that types 950 and Rent, and clicks Expense and Planned. Tests (names and key assertions):
  - `opens on the form with the cursor in Amount, today's date and nothing chosen`:
    - the dialog is named "Add income or expense";
    - `document.activeElement` is the Amount field;
    - the Date field's value is `'2026-12-08'`;
    - all four radios are `not.toBeChecked()`.
  - `choosing one option clears the other in its group`: click Income, then Expense, and Income is not checked; the same for Planned → Unplanned.
  - `Submit with nothing filled shows all four messages and sends nothing`:
    - set the date to `''`, then click Submit;
    - "Enter an amount", "Enter a date", "Choose Income or Expense" and "Choose Planned or Unplanned" are all shown;
    - it is still on step 1, `addAdjustment` was not called, and focus is on Amount.
  - `rejects a date outside 2000–2100`: date `'1999-12-31'` → "Enter a date between 2000 and 2100".
  - `rejects an amount over the limit`: "10000000000" → "Amount is too large".
  - `valid Submit shows the summary with marker and today's sentence`:
    - the dialog is named "Check your entry";
    - it shows "$950.00", "Expense", "Planned", "Tuesday, December 8, 2026" and "Rent";
    - the marker element has class `marker--planned-expense`;
    - the text "This will subtract $950.00 from your balance now." is shown;
    - focus is on Confirm.
  - `a future date says when it counts`: date `'2026-12-15'`, Income, Unplanned, 50 → "This will add $50.00 to your balance on December 15, 2026."
  - `blank description shows None`.
  - `Continue editing keeps every value`: go to step 2, click "Continue editing", and the form shows amount 950, description "Rent", the date, and Expense and Planned checked; focus is on Amount.
  - `Esc and × on step 2 go back instead of closing`: neither calls `onClose`, and both return to the form with its values.
  - `Cancel, Esc and × on step 1 call onClose`.
  - `Confirm saves the entry and calls onSaved`:
    - `addAdjustment` is called with `{ date:'2026-12-08', amount:'950.00', type:'EXPENSE', planned:true, description:'Rent' }`;
    - `onSaved` is called with the resolved value.
  - `Confirm sends the request once even if clicked twice`: `addAdjustment` stays pending; click Confirm twice; it was called once, and the button reads "Saving…" and is disabled.
  - `can't go back while saving`: while pending, Esc and "Continue editing" do nothing (still "Check your entry").
  - `shows a server error on step 2 and allows retry`: rejects `new ApiError(500, 'Request failed (error 500)')`; the alert shows the message; Confirm is enabled again.
  - `a 401 calls onSessionExpired`.

- [ ] **Step 2: Run to verify they fail.** Run: `CI=true npx react-scripts test AddAdjustmentDialog`. Expected: FAIL (the module is not found).

- [ ] **Step 3: Implement** `AddAdjustmentDialog.js` and `.css`. Reuse `.modal-actions`, `.modal-button` and `.modal-link`. Field styles should match the starting-balance pop-up, and errors are red `#b3261e`.

- [ ] **Step 4: Run.** Run: `CI=true npx react-scripts test AddAdjustmentDialog`, then the whole suite. Expected: all pass with no `act(...)` or console warnings.

- [ ] **Step 5: Commit.** `git add frontend/src/components && git commit -m "Add the two-step add income/expense pop-up"`

---

### Task 4: Every day clickable, and the day pop-up's empty state and add button

**Files:**
- Modify: `frontend/src/components/CalendarGrid.js`, `CalendarGrid.css`, `CalendarGrid.test.js`, `DayDetailsDialog.js`, `DayDetailsDialog.css`, `DayDetailsDialog.test.js`

**Interfaces:**
- `CalendarGrid`'s props are unchanged. `onSelectDay(key)` now fires for any in-month day.
- `DayDetailsDialog({ dateKey, adjustments, onClose, onAdd })`: `onAdd()` is called by its "Add income/expense" button.

- [ ] **Step 1: Write the failing tests.**
  - `CalendarGrid.test.js`: replace `unmarked days are not buttons` with:

```js
test('unmarked days are buttons too, named "no balance changes"', () => {
  const { props } = renderGrid();
  fireEvent.click(screen.getByRole('button', { name: 'December 2, no balance changes' }));
  expect(props.onSelectDay).toHaveBeenCalledWith('2026-12-02');
});
test('only the days of the month are buttons', () => {
  renderGrid();
  expect(screen.getAllByRole('button', { name: /balance change/ })).toHaveLength(31);
});
```

  - `DayDetailsDialog.test.js`:
    - `an empty day says so`: render with `adjustments={[]}`, and the text "No income or expenses on this day." is shown.
    - `the add button calls onAdd`: click "Add income/expense", and `onAdd` is called once.
    - Update the existing renders to pass `onAdd={jest.fn()}`.

- [ ] **Step 2: Run to verify they fail.** Run: `CI=true npx react-scripts test CalendarGrid DayDetailsDialog`. Expected: FAIL on the new tests only.

- [ ] **Step 3: Implement.**
  - **`CalendarGrid`:** every non-null cell renders a `button`. The label becomes `"December 2, no balance changes"` when the count is 0.
  - **Day cell classes:**
    - `calendar-day--marked` stays on days with entries;
    - a new `calendar-day--button` class carries the flex top-left alignment, pointer cursor and hover style currently on `--marked`;
    - the CSS moves accordingly. The visual look of marked days is unchanged.
  - **`DayDetailsDialog`:**
    - with no adjustments, a `<p className="day-details-empty">` holds the empty text instead of the list;
    - the actions row gets a `.modal-link` "Add income/expense" button before Close.

- [ ] **Step 4: Run the whole frontend suite.** Expected: all pass. Some `App.test.js` queries for day buttons may now need exact names. Fix only test queries that became ambiguous, not behaviour.

- [ ] **Step 5: Commit.** `git add frontend/src/components && git commit -m "Make every calendar day open its pop-up, with an add button"`

---

### Task 5: Page wiring — panel button and pop-up flow

**Files:**
- Modify: `frontend/src/pages/MonthlyCalendar/MonthlyCalendarPage.js`, `MonthlyCalendarPage.css`, `frontend/src/App.test.js`

**Interfaces:**
- Consumes: `AddAdjustmentDialog` (Task 3), `DayDetailsDialog` with `onAdd` (Task 4), `addAdjustment` (mocked in App tests via `jest.mock('./services/adjustmentService')`, already in place).
- **Page state:** `selectedDay` (as now) plus `adding: null | { date: 'YYYY-MM-DD', returnToDay: 'YYYY-MM-DD' | null }`. Exactly one of the starting-balance pop-up, the day pop-up and the add pop-up is shown at a time.
  - **Panel button:** `setAdding({ date: todayKey, returnToDay: null })`.
  - **Day pop-up `onAdd`:** `setAdding({ date: selectedDay, returnToDay: selectedDay })` and `setSelectedDay(null)`.
  - **Add `onClose`:** `setAdding(null)`; if there is a `returnToDay`, `setSelectedDay(returnToDay)`.
  - **Add `onSaved`:** `onMeChanged()`, re-fetch the shown month (the existing `reloadCount` bump), then the same return logic as `onClose`. `shown` (the month) does **not** change.

- [ ] **Step 1: Write the failing tests** in `App.test.js`. They use the existing fake clock (2026-12-08), `demoUser`, and mocks; also import `addAdjustment`.

```js
test('the panel button opens the form with today\'s date', async () => {
  getMe.mockResolvedValue(demoUser);
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Add income/expense' }));
  const dialog = screen.getByRole('dialog', { name: 'Add income or expense' });
  expect(within(dialog).getByLabelText('Date')).toHaveValue('2026-12-08');
});
```

  - `confirming an entry in another month refreshes the balance and month but stays on December`:
    - from the panel, fill amount 20, date `2027-01-10`, Income, Planned, then Submit and Confirm;
    - `addAdjustment` resolves `{ id: 50, date: '2027-01-10', ... }`, and `getMe` then resolves a balance of `'1683.60'`;
    - expect `getMe` to have been called twice and `getMonth` last called with `(2026, 12)`;
    - the heading "December 2026" is still shown and no dialog is open.
  - `adding from an empty day returns to that day after Confirm, listing the new entry`:
    - click "December 3, no balance changes", then within the dialog "Add income/expense";
    - the form's Date is `'2026-12-03'`;
    - fill 75, "Groceries", Expense, Unplanned, then Submit and Confirm;
    - `getMonth` now resolves to include `{ id: 51, date: '2026-12-03', amount: '75.00', type: 'EXPENSE', planned: false, description: 'Groceries' }`;
    - expect the dialog "Thursday, December 3, 2026" to contain "Groceries".
  - `Cancel from a day's form returns to that day's pop-up`: same start, click Cancel, and the dialog "Thursday, December 3, 2026" shows "No income or expenses on this day.".
  - `Cancel from the panel's form returns to the calendar`: no dialog is open afterwards.

- [ ] **Step 2: Run to verify they fail.** Run: `CI=true npx react-scripts test App`. Expected: the new tests FAIL (no panel button) and the existing ones pass.

- [ ] **Step 3: Implement** the page state and flow above.
  - **Panel markup:** `<div className="calendar-add-row"><button type="button" className="modal-button calendar-add">Add income/expense</button></div>` directly after `.calendar-balance`.
  - **Desktop CSS:** the add row has a 24px top margin and stays centred.
  - **Phone CSS (<768px):** the add row has `order: 1; flex-basis: 100%; text-align: center`, so it wraps under the "Current balance $X · Log out" row.
  - Pass `todayKey` and `onSessionExpired` to `AddAdjustmentDialog`.

- [ ] **Step 4: Run the whole frontend suite and the build.** Run: `CI=true npx react-scripts test`, then `npm run build`. Expected: all suites pass, and "Compiled successfully." with no warnings.

- [ ] **Step 5: Commit.** `git add frontend/src && git commit -m "Add income/expense from the panel or any day"`

---

### Task 6: End-to-end check against the real database

**Files:** none in the repo. The script lives in the session scratchpad, adapted from last round's `calendar-e2e.mjs`.

- [ ] **Step 1: Servers.** Check ports 3000 and 8080 and the `MySQL2610` service.
  - If the user's own servers are running this branch's code, use them.
  - If they run older code, **ask the user** before stopping them.
  - Starting MySQL needs the elevated `Start-Service` (UAC prompt).
  - Start the backend from `backend/` (`./mvnw.cmd spring-boot:run`) and the frontend (`BROWSER=none npm start`) only when needed.
- [ ] **Step 2: Drive headless Edge** as **demouser** (the balance starts at $1,663.60 if the seed is unchanged; read the actual starting value) and check:
  1. "Add income/expense" sits under the balance. The form opens with today's date and nothing chosen.
  2. Submit while empty shows the four messages.
  3. Fill 25.00 / "E2E coffee" / Expense / Unplanned dated today, then Submit. The summary shows a hollow red ring and "…from your balance now."
  4. Continue editing keeps all values. Submit again, then Confirm. The balance drops by $25.00, and today shows an unplanned-expense ring.
  5. Panel → 10.00, "E2E paycheck", Income, Planned, dated a later day of the current month (after today) → Confirm. The marker appears on that day and the balance is unchanged.
  6. Click an empty day → "No income or expenses on this day." → Add → the date is pre-filled with that day → 5.00, "E2E refund", Income, Planned → Confirm. Back on that day's pop-up, the entry is listed.
  7. 390×760 window: the panel shows the button on its own line under the balance row. Take screenshots of the form, the summary and the phone layout.
  8. No JavaScript errors in the browser console (the expected `/api/me` 401s aside).
- [ ] **Step 3: Report the results with screenshots.** Then **ask the user** whether to delete the e2e entries. All three test entries have descriptions starting "E2E", so the delete targets demouser's rows with `description LIKE 'E2E%'`. Stop only the servers this session started.
