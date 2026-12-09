# Delete an Entry Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** From a day's pop-up, users can permanently delete one of that day's entries through one three-step pop-up: pick → type `DELETE` → "Entry deleted". The balance and calendar update, and the starting-balance pop-up stays away until the next login.

**Architecture:**
- **Backend:** one new endpoint, `DELETE /api/adjustments/{id}`. `BalanceService` looks the entry up by id **and** the session user's id, so another user's entry is simply "not found" (404).
- **Frontend:**
  - A new `DeleteAdjustmentDialog` holds the step, the chosen id and the typed text inside one `Modal`, like `AddAdjustmentDialog`.
  - `DayDetailsDialog` gains a "Delete entry" button.
  - `MonthlyCalendarPage` tracks `deletingDay`, refreshes the balance and month after a delete, and sets the existing starting-balance skip flag.

**Tech Stack:** Java 17 / Spring Boot 3.5.16 (Spring Security, Spring Data JPA, H2 for tests), MySQL `budget_app`, React 19 (Create React App 5), Jest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-09-delete-balance-adjustment-design.md`. Read it first; this plan implements it.

## Global Constraints

- **Branch:** work on `feature/delete-balance-adjustment`. Commit at the end of each task. Never push or merge without asking.
- **Ownership:** the user always comes from the session (`Principal.getName()` → `AccountService.requireUser`). Another user's entry and a missing entry get the **same** 404.
- **Balance:** the rule is unchanged: income − expense dated **today or earlier**. Tests use the fixed today **2026-12-08** (`FixedClockConfig`, and `jest.setSystemTime(new Date(2026, 11, 8))`).
- **Deletes are permanent** (a hard `DELETE` of one row). No schema change.
- **Exact user-facing text** (copy verbatim):
  - Day pop-up button: "Delete entry".
  - Titles: "Delete an entry", "Confirm deletion", "Entry deleted".
  - Step 1:
    - "Entries on <long date>" (long date via `formatLongDate`, e.g. "Thursday, December 3, 2026");
    - select label "Entry", placeholder option "Choose an entry…";
    - buttons "Cancel", "Delete";
    - "There are no entries left on this day.";
    - 404 alert "This entry no longer exists. It may have been deleted already."
  - Step 2:
    - "This can't be undone.";
    - box label "Type DELETE to confirm";
    - buttons "Cancel", "Delete entry", "Deleting…".
  - Step 3: "<Name> (<signed amount>) on <long date> was deleted." with the name in bold; button "OK".
  - Backend 404 message: "This entry no longer exists". Backend 400 for a bad id: "Request is not valid".
  - Entry naming:
    - Name = description, or "Balance change" when it is null.
    - Kind = "Income"/"Expense" · "Planned"/"Unplanned".
    - Amount = `+$950.00` / `−$45.00`, with the minus sign `−` (U+2212) as in `DayDetailsDialog`.
    - Drop-down option = "Name · Type · Amount", e.g. "Groceries · Expense · −$45.00".
- **One pop-up on screen at a time.** The page behind is `inert` while any pop-up is open. Reuse `Modal`, `Marker`, `formatMoney`, `formatLongDate`, `markerKind` and `apiClient`.
- **Colours:** green `#006648`, expense red `#c0392b` (already in `DayDetailsDialog.css`), breakpoint 768px.
- **Running tests:**
  - backend: `./mvnw.cmd -B test` (from `backend/`);
  - frontend: `CI=true npx react-scripts test --watchAll=false` (from `frontend/`), plus `npm run build`, which must compile with no warnings.
- **Scope:** stay within the spec. No editing, no undo, no bulk delete, no stretch goals.

## Review Focus

1. **Two identical entries on one day** (same description, type and amount). Their drop-down labels are the same. Expected: exactly the chosen one is deleted, by id. Pinned by the Task 3 test "two identical entries: deleting the second sends its id".
2. **An entry with no description.** Expected: "Balance change" in the option, the summaries and step 3. Pinned by the Task 3 tests "each option shows…" and "success… shows step 3".
3. **The live list changes while step 1 is open** (e.g. the month reload after a 404). Expected: if the chosen entry is no longer in the list, the choice is cleared and Delete is disabled again, so a stale id is never sent. Pinned by the Task 3 test "if the chosen entry leaves the list, the choice is cleared".
4. **Typing DELETE on a phone.** Mobile keyboards capitalise only the first letter and may autocorrect. Expected: the box asks for capitals and turns off autocorrect (`autoCapitalize="characters"`, `autoComplete="off"`, `autoCorrect="off"`, `spellCheck={false}`). Pinned by the Task 3 test "Delete moves to step 2…".
5. **An id the backend can't read** (`abc`, or a number too big for a `Long`). Expected: a 400 with a JSON `message`, not an empty body or a 500. Pinned by Task 1 `badIdIs400`.

---

## File Structure

**Backend (`backend/src/...`, package `com.mockbank.budget`)**

| File | Change |
|---|---|
| `main/.../repository/BalanceAdjustmentRepository.java` | add `findByIdAndUserId` |
| `main/.../service/AdjustmentNotFoundException.java` | create |
| `main/.../service/BalanceService.java` | add `deleteAdjustment(User, Long)` |
| `main/.../controller/AdjustmentController.java` | add `DELETE /api/adjustments/{id}`; update the class comment |
| `main/.../controller/ApiExceptionHandler.java` | 404 for not found; 400 for an unreadable path id |
| `test/.../AdjustmentApiTest.java` | delete tests |

**Frontend (`frontend/src/`)**

| File | Change |
|---|---|
| `services/adjustmentService.js` (+ test) | add `deleteAdjustment(id)` |
| `components/DayDetailsDialog.js` + `.css` (+ test) | "Delete entry" on the left when the day has entries |
| `components/DeleteAdjustmentDialog.js` + `.css` + `.test.js` | create: the three-step pop-up |
| `pages/MonthlyCalendar/MonthlyCalendarPage.js` | `deletingDay`, wiring, skip flag, refresh |
| `App.test.js` | flow tests |

---

### Task 1: Backend: `DELETE /api/adjustments/{id}`

**Files:**
- Create: `backend/src/main/java/com/mockbank/budget/service/AdjustmentNotFoundException.java`
- Modify: `repository/BalanceAdjustmentRepository.java`, `service/BalanceService.java`, `controller/AdjustmentController.java`, `controller/ApiExceptionHandler.java`
- Test: `backend/src/test/java/com/mockbank/budget/AdjustmentApiTest.java`

**Interfaces:**
- Consumes:
  - the existing test setup: testuser has no entries; demouser has
    - 2026-12-01 "Starting balance" +1500.00,
    - 2026-12-01 "Rent" −950.00,
    - 2026-11-30 "Previous month" +5.00,
    - 2027-01-01 "Next month" +5.00,

    so demouser's balance is **555.00**;
  - `postAdjustment(session, json)` and `ErrorResponse(String message)`.
- Produces:
  - `DELETE /api/adjustments/{id}` → `204` (deleted), or `404 {"message":"This entry no longer exists"}`, or `400 {"message":"Request is not valid"}` for an unreadable id;
  - `Optional<BalanceAdjustment> BalanceAdjustmentRepository.findByIdAndUserId(Long id, Long userId)`;
  - `void BalanceService.deleteAdjustment(User user, Long id)`, `@Transactional`, which throws `AdjustmentNotFoundException`;
  - `class AdjustmentNotFoundException extends RuntimeException`, with message "This entry no longer exists".

- [ ] **Step 1: Write the failing tests** in `AdjustmentApiTest`. Add two helpers:
  - `deleteAdjustment(MockHttpSession session, String id)`: `mvc.perform(delete("/api/adjustments/" + id).with(csrf()).session(session))`;
  - `idOf(String description)`: finds the entry's id via `adjustments.findAll()`.

  Then add:

```java
@Test
void deleteOwnEntryRemovesItAndUpdatesBalance() throws Exception {
    deleteAdjustment(demoSession, idOf("Rent")).andExpect(status().isNoContent());
    mvc.perform(get("/api/adjustments").param("month", "2026-12").session(demoSession))
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].description").value("Starting balance"));
    mvc.perform(get("/api/me").session(demoSession)).andExpect(jsonPath("$.balance").value("1505.00"));
}

@Test
void deleteFutureEntryLeavesBalance() throws Exception {
    deleteAdjustment(demoSession, idOf("Next month")).andExpect(status().isNoContent());
    mvc.perform(get("/api/adjustments").param("month", "2027-01").session(demoSession))
            .andExpect(jsonPath("$.length()").value(0));
    mvc.perform(get("/api/me").session(demoSession)).andExpect(jsonPath("$.balance").value("555.00"));
}

@Test
void deleteAnotherUsersEntryIs404AndKeepsIt() throws Exception {
    String rentId = idOf("Rent");
    deleteAdjustment(testSession, rentId)
            .andExpect(status().isNotFound())
            .andExpect(jsonPath("$.message").value("This entry no longer exists"));
    assertThat(adjustments.findById(Long.valueOf(rentId))).isPresent();
}

@Test
void deleteMissingEntryIs404() throws Exception {
    deleteAdjustment(demoSession, "999999")
            .andExpect(status().isNotFound())
            .andExpect(jsonPath("$.message").value("This entry no longer exists"));
}

@ParameterizedTest
@ValueSource(strings = {"abc", "99999999999999999999"})
void badIdIs400(String id) throws Exception {
    deleteAdjustment(demoSession, id)
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.message").value("Request is not valid"));
}

@Test
void deletingLastEntryReportsNoAdjustments() throws Exception {
    postAdjustment(testSession, "{\"date\":\"2026-12-05\",\"amount\":\"5\",\"type\":\"INCOME\",\"planned\":true,\"description\":\"Only\"}")
            .andExpect(status().isCreated());
    deleteAdjustment(testSession, idOf("Only")).andExpect(status().isNoContent());
    mvc.perform(get("/api/me").session(testSession))
            .andExpect(jsonPath("$.hasAdjustments").value(false))
            .andExpect(jsonPath("$.balance").value("0.00"));
}

@Test
void deleteWithoutSessionIs401() throws Exception {
    mvc.perform(delete("/api/adjustments/" + idOf("Rent")).with(csrf())).andExpect(status().isUnauthorized());
}

@Test
void deleteWithoutCsrfIs403AndKeepsIt() throws Exception {
    String rentId = idOf("Rent");
    mvc.perform(delete("/api/adjustments/" + rentId).session(demoSession)).andExpect(status().isForbidden());
    assertThat(adjustments.findById(Long.valueOf(rentId))).isPresent();
}
```

- [ ] **Step 2: Run them and watch them fail.**
  Run: `./mvnw.cmd -B test -Dtest=AdjustmentApiTest` (from `backend/`).
  Expected:
  - the 204/404/400/last-entry tests FAIL (no DELETE mapping yet, so 405 or an error body);
  - `deleteWithoutSessionIs401` and `deleteWithoutCsrfIs403AndKeepsIt` may already pass, because Spring Security rejects those before routing. Keep them as guards.

- [ ] **Step 3: Implement.**
  - **Repository:** `findByIdAndUserId`.
  - **`AdjustmentNotFoundException`:** a no-argument constructor that sets the message.
  - **`BalanceService.deleteAdjustment`:** find the entry with `findByIdAndUserId(id, user.getId())`, throw if it's empty, otherwise `repository.delete(found)`.
  - **Controller:** `@DeleteMapping("/{id}") @ResponseStatus(HttpStatus.NO_CONTENT) public void delete(@PathVariable Long id, Principal principal)`. Add the endpoint to the class Javadoc list.
  - **`ApiExceptionHandler`:**
    - `AdjustmentNotFoundException` → 404 `ErrorResponse(e.getMessage())`;
    - `MethodArgumentTypeMismatchException` → 400 `ErrorResponse("Request is not valid")`.

- [ ] **Step 4: Run the whole backend suite.**
  Run: `./mvnw.cmd -B test`.
  Expected: BUILD SUCCESS. The previous 62 tests plus the new ones all pass.

- [ ] **Step 5: Commit.**
  `git add` the files above, then `git commit -m "Add the delete-entry endpoint"`.

---

### Task 2: Frontend: the delete service call and the day pop-up's "Delete entry" button

**Files:**
- Modify: `frontend/src/services/adjustmentService.js` (+ `adjustmentService.test.js`)
- Modify: `frontend/src/components/DayDetailsDialog.js`, `DayDetailsDialog.css` (+ `DayDetailsDialog.test.js`)

**Interfaces:**
- Consumes: `apiRequest(path, { method })`, which returns `null` for a 204.
- Produces:
  - `deleteAdjustment(id: number): Promise<null>`;
  - `DayDetailsDialog` prop `onDelete: () => void`.

- [ ] **Step 1: Write the failing tests.**
  - `adjustmentService.test.js`, test `'deleteAdjustment sends DELETE for that id'`: with `apiRequest.mockResolvedValue(null)`, `await expect(deleteAdjustment(7)).resolves.toBeNull()` and `expect(apiRequest).toHaveBeenCalledWith('/api/adjustments/7', { method: 'DELETE' })`.
  - `DayDetailsDialog.test.js`: add `onDelete={jest.fn()}` to `renderDialog`'s defaults, then:
    - `'a day with entries offers Delete entry first in the button row, and it calls onDelete'`:
      - the dialog's button names in order are `['Close dialog', 'Delete entry', 'Add income/expense', 'Close']`;
      - a click calls `onDelete` once.
    - `'an empty day has no Delete entry button'`: `renderDialog({ adjustments: [] })`, then `queryByRole('button', { name: 'Delete entry' })` is null.

- [ ] **Step 2: Run and watch them fail.**
  Run: `CI=true npx react-scripts test --watchAll=false src/services/adjustmentService.test.js src/components/DayDetailsDialog.test.js`.
  Expected: the 3 new tests FAIL (`deleteAdjustment` is not a function; there's no Delete entry button).

- [ ] **Step 3: Implement.**
  - **`deleteAdjustment`:** add it to `adjustmentService.js`, with a one-line JSDoc.
  - **`DayDetailsDialog`:** when `adjustments.length > 0`, render `<button type="button" className="modal-link day-details-delete" onClick={onDelete}>Delete entry</button>` as the **first** child of `.modal-actions`.
  - **CSS** for `.day-details-delete`:
    - `margin-right: auto`, so it sits on the left while the others stay right;
    - `color: #c0392b`, keeping the link underline;
    - its own focus outline colour `#c0392b`.

    If the row wraps on narrow screens, Delete entry stays first; no overlap. Update the component's comment.

- [ ] **Step 4: Run the frontend suite.**
  Run: `CI=true npx react-scripts test --watchAll=false`.
  Expected: all pass, the previous 112 plus 3.

- [ ] **Step 5: Commit.**
  `git commit -m "Add the delete service call and the day pop-up's Delete entry button"`.

---

### Task 3: Frontend: `DeleteAdjustmentDialog`, one pop-up with three steps

**Files:**
- Create: `frontend/src/components/DeleteAdjustmentDialog.js`, `DeleteAdjustmentDialog.css`, `DeleteAdjustmentDialog.test.js`

**Interfaces:**
- Consumes:
  - `deleteAdjustment(id)` (Task 2);
  - `Modal({ title, onClose, children })`, which focuses `[data-autofocus]` on mount only;
  - `Marker({ kind })`, `markerKind(adj)`, `formatMoney`, `formatLongDate`, `ApiError`.
- Produces: `DeleteAdjustmentDialog({ dateKey, adjustments, onDeleted, onEntryMissing, onBack, onDone, onSessionExpired })`:
  - `onDeleted(entry)`: called after a 204, with the deleted entry object.
  - `onEntryMissing()`: called on a 404, so the page reloads the month and balance (and sets the skip flag).
  - `onBack()`: Cancel, ×, Esc or outside-click on step 1.
  - `onDone()`: OK, ×, Esc or outside-click on step 3.
  - `onSessionExpired()`: called on a 401.

  `onEntryMissing` is the plan's name for "the page reloads the month and the balance" in the spec's 404 case.

**Behaviour the tests pin** (the spec has the full text; these notes are the implementation decisions):
- **State:** `step` (`'pick' | 'confirm' | 'done'`), `chosenId` (`null` or number), `typed`, `isDeleting` plus a `deletingRef` guard, `error`, `missingMessage`, and `deleted` (the stored entry for step 3).
- **Steps 2 and 3 use stored copies** of the chosen entry, so live list changes can't alter what's confirmed or reported.
- **Step 1 clears a stale choice:** if `chosenId` is no longer in `adjustments`, treat it as no choice.
- **One `<Modal>` in the same position on every step,** so the step changes only update its title and `onClose`:
  - step 1 → `onBack`;
  - step 2 → back to step 1, ignored while deleting;
  - step 3 → `onDone`.
- **Focus on step change:** the select (step 1), the box (step 2), OK (step 3). The select carries `data-autofocus` for the first open.
- **Step 2 is a `<form>`:** its submit runs the delete only when `typed === 'DELETE'` and nothing is in flight. The box has `autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false}`.
- **Option values** are the entry ids as strings.

- [ ] **Step 1: Write the failing tests** in `DeleteAdjustmentDialog.test.js`, mocking `../services/adjustmentService`. Set-up:
  - fixture `day`:
    - `{ id: 11, date: '2026-12-03', amount: '45.00', type: 'EXPENSE', planned: false, description: 'Groceries' }`,
    - `{ id: 12, date: '2026-12-03', amount: '950.00', type: 'INCOME', planned: true, description: null }`;
  - a `renderDialog(props)` that returns the callbacks;
  - helpers `choose(id)` (change the "Entry" select), `typeText(text)`, `pressEsc()`.

  Tests (name → assertions):
  1. **'starts on step 1 with nothing chosen and Delete disabled'**
     - dialog "Delete an entry";
     - "Entries on Thursday, December 3, 2026";
     - select value `''` and focused;
     - Delete disabled.
  2. **'each option shows name, type and signed amount, and no description reads Balance change'**: option texts are `['Choose an entry…', 'Groceries · Expense · −$45.00', 'Balance change · Income · +$950.00']`.
  3. **'choosing an entry shows its summary and enables Delete'**: after `choose(11)`:
     - "Expense · Unplanned" and "−$45.00" are visible in the summary;
     - Delete is enabled;
     - the placeholder option is disabled.
  4. **'Cancel, Esc and × on step 1 call onBack'**: one call each, three renders.
  5. **'Delete moves to step 2 with an empty, focused box and the entry summary'**
     - dialog "Confirm deletion";
     - "This can't be undone." and "Groceries" are shown;
     - the box "Type DELETE to confirm" has value `''`, has focus, and has the attributes `autocapitalize="characters"`, `autocomplete="off"`, `autocorrect="off"`, `spellcheck="false"`.
  6. **'Delete entry is enabled only for exactly DELETE'**, as `test.each`:
     - disabled for `'delete'`, `'DELETE '`, `' DELETE'`, `'DELET'`;
     - enabled for `'DELETE'`.
  7. **'submitting the form only deletes when the text matches'**
     - `typeText('DELET')`, then `fireEvent.submit(box.closest('form'))`: `deleteAdjustment` is not called;
     - then `'DELETE'` and submit: it is called once with `11`.
  8. **'Cancel, Esc and × on step 2 go back to step 1 with the same entry chosen, and step 2 starts empty again'**: select value `'11'`; after Delete again, the box value is `''`.
  9. **'while deleting, the buttons are disabled, the button reads Deleting…, and Esc is ignored'**: `deleteAdjustment` returns a never-resolving promise; Esc leaves the dialog on "Confirm deletion".
  10. **'sends one request even if the form is submitted twice'**: two `fireEvent.submit` calls on the form; `deleteAdjustment` called once.
  11. **'success calls onDeleted with the entry and shows step 3, even after the list drops it'**
      - `onDeleted` is called with the `day[0]` object;
      - then rerender with `adjustments={[day[1]]}`;
      - dialog "Entry deleted" shows **Groceries** (in `<strong>`) and the text "(−$45.00) on Thursday, December 3, 2026 was deleted.";
      - OK is focused.
  12. **'OK, Esc and × on step 3 call onDone'**
  13. **'a 401 calls onSessionExpired'**: `new ApiError(401, 'x')`.
  14. **'a 404 calls onEntryMissing and returns to step 1 with the message and nothing chosen'**: `role="alert"` has the exact text; select value `''`; Delete disabled.
  15. **'with no entries left, step 1 says so and offers only Cancel'**: `adjustments={[]}` shows "There are no entries left on this day."; there is no combobox; the buttons are only "Close dialog" and "Cancel".
  16. **'other errors stay on step 2 with an alert and keep the typed text'**: `new ApiError(0, 'Could not reach the server. Is the backend running?')` shows that alert text, and the box still holds `'DELETE'`.
  17. **'two identical entries: deleting the second sends its id'**: two entries `{id: 21, …Coffee −$3.00}` and `{id: 22, …same}`; choose `22`, confirm; `deleteAdjustment` is called with `22`.
  18. **'if the chosen entry leaves the list, the choice is cleared'**: choose 11, then rerender with `[day[1]]`; select value `''`; Delete disabled.

- [ ] **Step 2: Run and watch them fail.**
  Run: `CI=true npx react-scripts test --watchAll=false src/components/DeleteAdjustmentDialog.test.js`.
  Expected: FAIL, "Cannot find module './DeleteAdjustmentDialog'".

- [ ] **Step 3: Implement** `DeleteAdjustmentDialog.js` and `.css`.
  - The summary reuses the day-details row look: marker, name, kind, signed amount.
  - The danger button is `.modal-button.delete-danger`, with background `#c0392b`, a darker hover, and disabled styles matching `.modal-button:disabled`.
  - Add a top-of-file comment explaining the three steps and where each Cancel leads.

- [ ] **Step 4: Run the frontend suite.**
  Run: `CI=true npx react-scripts test --watchAll=false`.
  Expected: all pass.

- [ ] **Step 5: Commit.**
  `git commit -m "Add the three-step delete pop-up"`.

---

### Task 4: Frontend: wire deleting into the calendar page

**Files:**
- Modify: `frontend/src/pages/MonthlyCalendar/MonthlyCalendarPage.js`
- Test: `frontend/src/App.test.js` (import `deleteAdjustment` from the mocked `./services/adjustmentService`)

**Interfaces:**
- Consumes: `DayDetailsDialog` `onDelete` (Task 2), `DeleteAdjustmentDialog` (Task 3), `SKIP_KEY`, `onMeChanged`, `onSessionExpired`.
- Produces:
  - page state `deletingDay: null | 'YYYY-MM-DD'`, included in `popupOpen`;
  - handlers `openDeleteFromDay`, `backFromDelete`, `finishDeleting`, `handleAdjustmentDeleted(entry)`, `handleEntryMissing()`.

- [ ] **Step 1: Write the failing App tests.**
  - Add a helper `deleteViaPopup(entryId)`:
    1. click "Delete entry" in the open day dialog;
    2. choose `String(entryId)`;
    3. click Delete;
    4. type "DELETE";
    5. click "Delete entry" in "Confirm deletion".
  - Tests:
    1. **'deleting from a day: OK returns to the calendar on the same month, with the marker gone and the balance refreshed'**
       - Setup: `getMe` resolves `demoUser`, then `{ ...demoUser, balance: '2613.60' }` (1663.60 + the 950.00 Rent); `getMonth` resolves `decemberAdjustments`, then only `[decemberAdjustments[0]]`; `deleteAdjustment` resolves `null`.
       - Open "December 1, 2 balance changes" and `deleteViaPopup(2)`.
       - Expect: `deleteAdjustment` called with `2`; then "Entry deleted" shows; click OK.
       - Then: no dialog; heading "December 2026"; the button "December 1, 1 balance change" is there; "$2,613.60" is shown.
    2. **"Cancel on step 1 returns to that day's pop-up"**: dialog "Tuesday, December 1, 2026" is shown again.
    3. **'deleting the last entry does not bring back the starting-balance pop-up until the next login'**
       - Setup: `getMe` resolves `demoUser`, then `{ ...demoUser, balance: '0.00', hasAdjustments: false }`; `getMonth` resolves `[decemberAdjustments[0]]`, then `[]`.
       - Delete id 1, then click OK.
       - Expect: no dialog named "Set your starting balance".
       - Then log out and log in as `newUser`: "Set your starting balance" is shown.
    4. **'a 404 reloads the month and the balance'**
       - Setup: `deleteAdjustment` rejects with `new ApiError(404, 'This entry no longer exists')`.
       - Expect: `getMonth` and `getMe` are each called one more time than before the delete; the step-1 alert is shown; no "Set your starting balance" dialog.
    5. **'while the delete pop-up is open, the page behind it is inert'**: the panel "Add income/expense" is inside `[inert]`; the "Delete an entry" dialog's Cancel is not.

- [ ] **Step 2: Run and watch them fail.**
  Run: `CI=true npx react-scripts test --watchAll=false src/App.test.js`.
  Expected: the 5 new tests FAIL (clicking "Delete entry" opens nothing).

- [ ] **Step 3: Implement** in `MonthlyCalendarPage`.
  - `openDeleteFromDay`: `setDeletingDay(selectedDay); setSelectedDay(null)`.
  - `backFromDelete`: clear `deletingDay`, then `setSelectedDay(thatDay)`.
  - `finishDeleting`: clear `deletingDay` only.
  - `handleAdjustmentDeleted(entry)`, in this order:
    1. call `skipStartingBalance()`, which sets `sessionStorage[SKIP_KEY]='true'` and `setSkipped(true)`; extract it from `handleSkip` and reuse it there;
    2. remove the entry from `adjustments` by id;
    3. `onMeChanged()`;
    4. bump `reloadCount`.
  - `handleEntryMissing`: `skipStartingBalance()`, `onMeChanged()`, bump `reloadCount`.
  - Render `<DeleteAdjustmentDialog>` when `deletingDay` is set, with `adjustments={adjustmentsByDate[deletingDay] ?? []}`.
  - Pass `onDelete={openDeleteFromDay}` to the day pop-up.
  - Update the page's top comment, which lists the pop-ups.

- [ ] **Step 4: Run the full frontend suite and the build.**
  Run: `CI=true npx react-scripts test --watchAll=false`, then `npm run build`.
  Expected: all pass; "Compiled successfully" with no warnings.

- [ ] **Step 5: Commit.**
  `git commit -m "Delete an entry from a day's pop-up"`.

---

### Task 5: End-to-end check in a real browser against MySQL

**Files:** none in the repo. The scripts live in the session scratchpad, next to the earlier `add-e2e.mjs`.

**Interfaces:**
- Consumes: the running app (MySQL `MySQL2610`, backend on 8080 from `backend/`, CRA dev server on 3000), headless Edge via CDP as in the previous rounds.
- Produces: screenshots and a pass/fail list.

- [ ] **Step 1: Prepare the environment.**
  - Check what's already on ports 3000 and 8080. **Ask before stopping any of the user's servers.**
  - Start MySQL if it's stopped. This needs elevation, as before.
  - If the CRA dev server fails with "allowedHosts[0] should be a non-empty string", Tailscale or Citrix is up: **ask the user** what to do.

- [ ] **Step 2: Write `delete-e2e.mjs` and run it.**
  - Log in as testuser, add two entries through the add pop-up (one dated today, one future), then check:
    1. A day with entries shows "Delete entry" on the left. An empty day doesn't show it.
    2. Step 1 → Cancel returns to the day pop-up.
    3. Step 2 → Cancel returns to step 1 with the choice kept.
    4. "delete" keeps the button disabled; "DELETE" enables it.
    5. Deleting today's entry: step 3 → OK shows the calendar with no pop-up, the balance is updated, and the marker is gone.
    6. Deleting the future entry leaves the balance unchanged.
    7. After the last entry is gone, reloading the page does not show the starting-balance pop-up.
    8. The phone width (390px) layout of the day pop-up row: screenshot.
  - Expected: every check passes; screenshots reviewed.

- [ ] **Step 3: Clean up.**
  - Delete any E2E entries left in the database.
  - Stop only the servers this task started, and only with the user's OK.
  - No commit: there are no repo changes.
