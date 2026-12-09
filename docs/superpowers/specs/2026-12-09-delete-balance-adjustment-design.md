# Delete an Entry (Balance Adjustment View, part 2) — Design

**Date:** 2026-12-09
**Status:** Draft for approval
**Builds on:** Add income/expense (`docs/superpowers/specs/2026-12-08-add-balance-adjustment-design.md`, on `main`)

## Intent

The README's Balance Adjustment View says: "The user should be able to delete any existing balance adjustments." Users can now add incomes and expenses, but a mistaken entry stays forever and keeps skewing the balance. This round lets the user remove one.

What matters most to the user is **no accidental deletions**. Deleting is permanent, so it takes three deliberate steps: pick the entry, type `DELETE`, then see that it's gone. Every Cancel goes back exactly one step.

## Goals

- In a day's pop-up, **only when that day has entries**, a **"Delete entry"** button sits on the left of the button row. "Add income/expense" and Close stay on the right.
- It opens **one pop-up with three steps**:
  1. **Pick:** a drop-down of that day's entries (nothing pre-selected), a summary of the chosen one, and **Cancel** / **Delete**.
  2. **Confirm:** the user must type `DELETE` exactly. Then **Cancel** / **Delete entry**.
  3. **Done:** "Entry deleted", with **OK**.
- **Cancel goes back one step:** from step 2 to step 1 (choice kept), and from step 1 to that day's pop-up.
- **OK on step 3 returns to the calendar** (no pop-up), still on the month being viewed.
- After the delete, the balance under the welcome message and the calendar markers update.
- The backend deletes only the logged-in user's own entries.

## Non-goals

- Editing an entry.
- Undo, a trash bin, or "soft delete". Deletes are permanent.
- Deleting several entries at once, or deleting from anywhere other than a day's pop-up.
- Savings goals, target balance, over/under budget, the Loan Estimator, and all stretch goals.

## Anti-goals (a failure even if it "works")

- An entry is deleted without the user typing `DELETE` and pressing **Delete entry**.
- The wrong entry is deleted: anything other than the one the step-2 summary showed.
- A user can delete, or find out about, another user's entry.
- Two pop-ups show at once. In particular, the starting-balance pop-up must not appear after a delete (see "Starting-balance pop-up after deleting").
- Cancel jumps further back than one step, or loses the chosen entry.

## Constraints

- Same stack as before: Spring Boot 3.5.16 / Java 17, package `com.mockbank.budget` (by layer), CRA React 19, MySQL `budget_app`.
- **No database change.** A delete is a plain `DELETE` of one `balance_adjustments` row.
- Reuse the existing pieces: `Modal`, `Marker`, `formatMoney`, `formatLongDate`, `markerKind`, `apiClient` (CSRF header, 204 → `null`, `ApiError` with status), and the page's existing refresh of the balance (`onMeChanged`) and the month (`reloadCount`).
- **One pop-up on screen at a time**, and the page behind stays `inert` while any pop-up is open (as it is now).

## Approaches considered

| Decision | Options | Chosen | Why |
|---|---|---|---|
| How the three steps are built | A: one pop-up, three steps (like the add pop-up) · B: three pop-ups run by the page | **A** | User's choice. The chosen entry lives in one place, so stepping back can't lose it. The page only tracks "deleting from day X". |
| Where OK on "Entry deleted" leads | A: back to that day's pop-up · B: back to the calendar | **B** | User's choice. The delete is the end of the task. |
| Starting-balance pop-up when the last entry is deleted | A: don't show it until the next login · B: show it after OK | **A** | User's choice. Someone deleting entries is tidying up, not starting over. |
| Permanent or recoverable delete | Hard delete · soft delete (hidden flag) | **Hard delete** | No undo was asked for, and a soft delete needs a database change. The typed `DELETE` step is the safeguard. |
| Another user's entry, or one that doesn't exist | 403 vs 404 | **404 for both** | The answer never reveals that someone else's entry exists. |

## Design

### Backend

**New endpoint: `DELETE /api/adjustments/{id}`.** It needs a session and the CSRF header, like every other write.

- **204 No Content** when the entry existed and belonged to the logged-in user. It is then deleted.
- **404 `{"message": "This entry no longer exists"}`** when there is no entry with that id **or** it belongs to another user. Nothing is deleted.
- **401** without a session, and **403** without the CSRF header. Spring Security already does both.
- An id that isn't a number (`/api/adjustments/abc`) gets a **400** with a readable `{"message"}`. Exact wording is the builder's call.
- The user always comes from the session (`Principal` → `AccountService.requireUser`), as in the existing endpoints.
- In `BalanceService`: `deleteAdjustment(User user, Long id)` finds the entry by id **and** user id (new repository method, e.g. `findByIdAndUserId`). If none is found it throws a new `AdjustmentNotFoundException`, which `ApiExceptionHandler` maps to 404. Otherwise it deletes the entry. Runs in one transaction.
- **Balance:** the rule is unchanged (income − expense dated today or earlier). Deleting a past or today's entry changes the balance. Deleting a future entry does not change today's balance, but its marker disappears.
- **Starting-balance endpoint:** unchanged. Once a user has no entries left, the backend would accept a starting balance again. The frontend just doesn't offer it until the next login (below).

### Frontend

**`services/adjustmentService.js`:** new `deleteAdjustment(id)` → `apiRequest('/api/adjustments/' + id, { method: 'DELETE' })`, which resolves to `null`.

**Day pop-up (`DayDetailsDialog`):**
- New prop `onDelete`.
- When the day **has entries**, the button row is: **"Delete entry"** on the **left**, then "Add income/expense" and Close on the right, as now.
  - "Delete entry" is styled as a link like "Add income/expense", but in the expense red (`#c0392b`). Hover and focus styles match the existing link.
- When the day has **no entries**, there is no Delete entry button. The row looks exactly as it does today.
- Narrow screens: the row may wrap, but Delete entry stays at the left and no buttons overlap. Exact layout is the builder's call.

**Delete pop-up (`DeleteAdjustmentDialog`, new): one pop-up, three steps.**

Props: `dateKey` ("YYYY-MM-DD"), `adjustments` (that day's entries, **live** from the page, so they update after the month reloads), `onDeleted(deletedAdjustment)`, `onBack()` (step 1's Cancel: back to the day pop-up), `onDone()` (step 3's OK: back to the calendar), `onSessionExpired()`.
It holds `step` (`'pick' | 'confirm' | 'done'`), the chosen entry id, the typed text, `isDeleting`, the error message, and a copy of the deleted entry for step 3.

Each entry is described the same way in the drop-down, the summaries, and step 3:
- **Name:** the description, or "Balance change" when it has none (as the day pop-up does).
- **Kind:** "Income" / "Expense" · "Planned" / "Unplanned".
- **Amount:** `+$950.00` (income) / `−$45.00` (expense), using the same minus sign as the day pop-up.

*Step 1, titled "Delete an entry"*
- A line naming the day, e.g. "Entries on Thursday, December 3, 2026".
- **Entry** drop-down (a native `<select>` with a visible label). The first option is the placeholder **"Choose an entry…"**, which is selected at the start and can't be chosen again once an entry is picked. The other options are the day's entries in the order the day pop-up lists them, each labelled "Name · Kind type · Amount" (e.g. "Groceries · Expense · −$45.00"). The drop-down gets focus when the pop-up opens.
- **Summary** (only once an entry is chosen): marker, name, "Expense · Unplanned", amount, and the long date. Before a choice it shows nothing, or a muted "Choose an entry to see its details". Builder's call.
- Buttons: **Cancel** (link style) and **Delete** (primary). **Delete is disabled until an entry is chosen.** It moves to step 2.
- **Cancel, ×, Esc or a click outside** call `onBack()`, which closes this pop-up and reopens the day's pop-up.

*Step 2, titled "Confirm deletion"*
- Repeats the chosen entry's summary, plus a warning: "This can't be undone."
- A text box labelled **"Type DELETE to confirm"**. It is **empty every time step 2 is entered** and gets focus.
- **Delete entry** (primary, styled as a danger button in the expense red) is **disabled until the text is exactly `DELETE`**: capitals, no extra spaces. Pressing Enter in the box does the same as the button, and only when it matches.
- **Cancel, ×, Esc or a click outside** go back to step 1 with the same entry still chosen.
- While deleting: the button reads **"Deleting…"**, and both buttons are disabled. ×/Esc/outside-click are ignored. A double press sends only one request.
- On **success**: `onDeleted(entry)` is called and the pop-up moves to step 3.
- On **401**: `onSessionExpired()`.
- On **404** (already deleted, e.g. in another tab): the page reloads the month and the balance. The pop-up returns to step 1 with the choice cleared and the message **"This entry no longer exists. It may have been deleted already."** shown in an alert at the top of step 1. If the reloaded day has **no entries left**, step 1 shows "There are no entries left on this day." and only Cancel.
- On **any other error** (server down, 500): stay on step 2 and show the error in an alert (`role="alert"`). The typed text is kept, so the user can press Delete entry again.

*Step 3, titled "Entry deleted"*
- "**Groceries** (−$45.00) on Thursday, December 3, 2026 was deleted." This uses the stored copy, because the live list no longer has it.
- One button, **OK** (primary), which gets focus. **OK, ×, Esc or a click outside** all call `onDone()`: there's nothing to go back to.

**Calendar page (`MonthlyCalendarPage`):**
- New state `deletingDay` (`null` or "YYYY-MM-DD"). It is included in `popupOpen`, so the page behind is inert.
- `openDeleteFromDay`: set `deletingDay = selectedDay`, then close the day pop-up (one pop-up at a time).
- `onBack`: clear `deletingDay`, reopen that day's pop-up.
- `onDone`: clear `deletingDay`. No pop-up is left, and the calendar stays on the same month.
- `onDeleted(entry)`:
  1. **First**, set the starting-balance "skipped" flag (`sessionStorage[SKIP_KEY] = 'true'`, and the `skipped` state), so the starting-balance pop-up can't appear when the balance refresh reports "no entries".
  2. Remove the entry from the shown month's list at once, so the calendar never briefly shows a marker for it.
  3. Call `onMeChanged()` (new balance) and bump `reloadCount` (server's list).
- The page passes `adjustmentsByDate[deletingDay] ?? []` as `adjustments`.

**Starting-balance pop-up after deleting** (user's decision): it must **not** appear for the rest of this login, even if the user has no entries left. Setting the existing skip flag gives exactly that, because App already clears it on login and logout. A user with no entries can still record a starting amount with "Add income/expense" in the panel.

## Testing (what must be proven)

**Backend** (`AdjustmentApiTest`, MockMvc + H2, fixed clock 2026-12-08):
- Deleting your own entry → 204, it's gone from `GET /api/adjustments`, and `/api/me` shows the new balance.
- Deleting a future-dated entry → 204, balance unchanged.
- Another user's entry → 404 with the message, and that entry still exists.
- An id that doesn't exist → 404.
- A non-numeric id → 400 with a JSON `message`.
- No session → 401. No CSRF header → 403, and nothing is deleted.
- After deleting your last entry, `/api/me` reports `hasAdjustments: false`.

**Frontend:**
- `adjustmentService.deleteAdjustment` sends `DELETE /api/adjustments/{id}` with the CSRF header.
- `DayDetailsDialog`: "Delete entry" shows only when the day has entries and calls `onDelete`.
- `DeleteAdjustmentDialog`:
  - nothing pre-selected, and Delete disabled until a choice is made;
  - the summary matches the choice;
  - Cancel/Esc/× on step 1 call `onBack`;
  - step 2 starts empty, and Delete entry is disabled for `delete`, `DELETE ` (trailing space) and `DELET`, enabled for `DELETE`;
  - Enter works only when the text matches;
  - Cancel/Esc/× on step 2 return to step 1 with the choice kept;
  - while deleting, the buttons are disabled and Esc is ignored;
  - one request per double press;
  - success → step 3 with the deleted entry's details, and OK/Esc/× call `onDone`;
  - 401 → `onSessionExpired`;
  - 404 → step 1 with the message and the choice cleared, or "no entries left" when the list is empty;
  - other errors → alert on step 2 with the text kept.
- Page / App flow:
  - from a day with entries: Delete entry → pick → type DELETE → OK leaves no pop-up, the calendar is on the same month, the marker is gone, and the balance is updated;
  - Cancel from step 1 returns to the day's pop-up;
  - deleting the last entry does **not** show the starting-balance pop-up, and the skip flag is cleared again at the next login;
  - the page is inert while the delete pop-up is open.
- End-to-end in a real browser against MySQL, as in the previous rounds.

## Left to the builder

- Exact styling of the danger button and the red link, within the existing look.
- The wording of the 400 for a non-numeric id, and of the muted "no choice yet" summary text.
- How the day pop-up's button row wraps on narrow screens (Delete entry stays at the left, no overlap).
