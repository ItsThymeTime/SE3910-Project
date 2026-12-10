# Loan Estimator Polish Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the seven small issues the loan estimator's final review left open.

**Architecture:** Four independent edits: backend tests plus a one-line seed guard; the rate parser in `frontend/src/utils/loanInputs.js`; three behaviour fixes and a test in `LoanEstimatorPage.js`; a modifier-key guard in `CalendarTabs.js`. No new files except tests already listed; no new libraries.

**Tech Stack:** Java 17 / Spring Boot 3.5.16 (JUnit 5, MockMvc), React 19 CRA (Jest, Testing Library), MySQL 26.10 scripts.

**Spec:** `docs/superpowers/specs/2026-12-09-loan-estimator-polish-design.md`

## Global Constraints

- No change to what the estimator calculates or says; no change to `parseAmountInput` (shared with the pop-ups).
- Nothing is run on the user's `budget_app`. Starting MySQL needs the user's OK (Task 5).
- Many files are CRLF: edit with the Edit tool; don't rewrite line endings.
- Backend tests: `./mvnw.cmd clean test` from `backend/` (171 before). Frontend: `CI=true npx react-scripts test --watchAll=false` from `frontend/` (282 before). Output free of act() warnings.
- Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

- **A refresh during the first Calculate must not start a second request when nothing is in flight** (no result shown, no request pending, `me` changes): nothing is sent. Test in Task 3.
- **The unmount guard must not hide a 401 while the page is still mounted** (the ordinary "session expired" path keeps working). Existing test "a 401 sends the user back to login" must stay green; Task 3.
- **".", "%" and ".%" alone in the rate box** are still "Enter a number, like 7.5"; "7.1255" is still "Use at most 3 decimal places". Tests in Task 2.
- **Moving the error out of the live region keeps its place on screen and its `role="alert"`.** Test in Task 3.
- **The seed's guarded UPDATE still passes MySQL safe-update mode** (its WHERE keeps the UNIQUE `username`). Checked in Task 5.

---

### Task 1: Backend tests and the seed guard

**Files:**
- Modify: `backend/src/test/java/com/mockbank/budget/LoanMathTest.java`, `backend/src/test/java/com/mockbank/budget/LoanEstimateApiTest.java`
- Modify: `backend/database/seed-demo-data.sql` (the `UPDATE users SET awaiting_starting_balance = FALSE WHERE username = 'demouser';` line and its comment)

- [ ] **Step 1: Add the advice cases** to the existing advice/message parameter source in `LoanMathTest`:
  - S `0.00`, P `10.00`, G `300.00` → `ALREADY_BELOW_GOAL_NOW_BELOW_ZERO`, "You're already $300.00 below your $300.00 savings goal this month. This loan would put you $10.00 further below, and below zero, to -$10.00."
  - S `100.00`, P `100.00`, G `300.00` → `ALREADY_BELOW_GOAL`, "You're already $200.00 below your $300.00 savings goal this month. This loan would put you $100.00 further below."

- [ ] **Step 2: Add `acceptedBoundaries`** to `LoanEstimateApiTest`: a parameterized test over bodies with `termMonths` 1, `termMonths` 360, `loanAmount` `"1000000.00"`, `interestRate` 100 and `interestRate` 0 (other fields valid, e.g. `"5000.00"`, 36, `"7.5"`) → each 200 with a `monthlyPayment` present.

- [ ] **Step 3: Run them**

Run: `./mvnw.cmd clean test -Dtest=LoanMathTest,LoanEstimateApiTest` (from `backend/`)
Expected: PASS. These pin behaviour the final review confirmed by reading; to show each can fail, temporarily change one expected value in each new test, see it fail, and change it back.

- [ ] **Step 4: Guard the seed's UPDATE**: add `AND EXISTS (SELECT 1 FROM balance_adjustments b WHERE b.user_id = users.id AND b.starting_balance)` to its WHERE, keeping `username = 'demouser'` (safe-update mode needs that key). Update the comment above it to say the marker is only turned off when demouser has a flagged starting balance, so a re-run doesn't undo a marker a delete turned back on.

- [ ] **Step 5: Run the whole backend suite and commit**

Run: `./mvnw.cmd clean test`
Expected: all pass (171 + the new cases).

```bash
git add backend
git commit -m "Pin the remaining loan advice and limit cases; keep a waiting marker when the seed is re-run"
```

---

### Task 2: The rate box accepts ".5" and "7.1250"

**Files:**
- Modify: `frontend/src/utils/loanInputs.js` (`parseInterestRate` only)
- Test: `frontend/src/utils/loanInputs.test.js`

**Interfaces:** `parseInterestRate(text)` still returns `{ value }` (a clean decimal string) or `{ error }`.

- [ ] **Step 1: Write the failing tests** in the `parseInterestRate` block:
  - accepts: `'.5'` → `'0.5'`, `'.5%'` → `'0.5'`, `'7.1250'` → `'7.125'`, `'7.1200'` → `'7.12'`, `'100.000'` → `'100'`, `'0.0'` → `'0'`.
  - rejects: `'.'`, `'%'`, `'.%'` → "Enter a number, like 7.5"; `'7.1255'` → "Use at most 3 decimal places" (existing `'7.1234'` row stays).

- [ ] **Step 2: Run to see them fail**

Run: `CI=true npx react-scripts test --watchAll=false src/utils/loanInputs` (from `frontend/`)
Expected: FAIL on the new accept rows (".5" is "Enter a number", "7.1250" is "Use at most 3 decimal places").

- [ ] **Step 3: Implement**: allow an empty whole part when a fraction follows (`.5` → whole `0`); drop trailing zeros from the fraction before the 3-decimal check; a fraction that becomes empty gives a whole-number value. Existing accepted values keep their results except that trailing zeros are now dropped (e.g. `'7.50'` → `'7.5'`).

- [ ] **Step 4: Run to see them pass**, then the whole frontend suite.

Run: the Step 2 command, then `CI=true npx react-scripts test --watchAll=false`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add frontend
git commit -m "Accept rates like .5 and 7.1250 in the loan estimator"
```

---

### Task 3: Estimator page — first-Calculate refresh, unmount guard, error outside the live region

**Files:**
- Modify: `frontend/src/pages/LoanEstimator/LoanEstimatorPage.js` (+ `.css` only if the error's spacing depends on being inside `.loan-result`)
- Test: `frontend/src/pages/LoanEstimator/LoanEstimatorPage.test.js`

- [ ] **Step 1: Write the failing tests**
  - `a new me while the first Calculate is in flight asks again with the same inputs`: fill valid inputs, Calculate with a held promise; rerender with a new `me` object → `estimateLoan` called twice with identical inputs; resolve the first with an estimate → nothing shown; resolve the second → its figures shown.
  - `a new me with nothing shown and nothing in flight does not calculate` (keep or extend the existing "no result shown" test so it also covers "after a failed request").
  - `an answer that arrives after the page is gone is ignored`: Calculate with a held promise, unmount, reject with `new ApiError(401, 'x')` → `onSessionExpired` not called (and no console error).
  - `an edit during a recalculation shows no result from it`: get a result shown, rerender with a new `me` (held second promise), change the amount → result cleared; resolve → no result shown.
  - Update `the result area is a polite live region`: after a successful Calculate, the figures are inside the `aria-live="polite"` element; after a 400, the `role="alert"` message is **not** inside it.

- [ ] **Step 2: Run to see them fail**

Run: `CI=true npx react-scripts test --watchAll=false src/pages/LoanEstimator`
Expected: FAIL on the first, third and fifth (one call only; `onSessionExpired` called; alert inside the region).

- [ ] **Step 3: Implement**
  - In the `[me]` effect: re-request with `resultInputsRef.current`, or, when that's null and a request is in flight (`calculatingRef.current`), with `requestRef.current`.
  - A `mountedRef` set true in an effect and false in its cleanup; in `request`, after the await (both the success and the error path), return early if not mounted.
  - Render the `role="alert"` request error just before the `aria-live="polite"` result `div` instead of inside it, keeping its class and on-screen position.

- [ ] **Step 4: Run to see them pass**, then the whole frontend suite.

Run: the Step 2 command, then `CI=true npx react-scripts test --watchAll=false`
Expected: PASS, no act() warnings.

- [ ] **Step 5: Commit**

```bash
git add frontend
git commit -m "Loan estimator: follow up a refresh during the first Calculate, ignore answers after unmount, announce errors once"
```

---

### Task 4: Tabs leave modified arrow keys to the browser

**Files:**
- Modify: `frontend/src/components/CalendarTabs.js` (`handleKeyDown`)
- Test: `frontend/src/components/CalendarTabs.test.js`

- [ ] **Step 1: Write the failing test** `keys pressed with Alt, Ctrl or Meta are left to the browser`: `Alt+ArrowRight`, `Ctrl+ArrowLeft`, `Meta+Home`, `Alt+End` on the selected tab → `onSelect` not called and the event not default-prevented (`fireEvent.keyDown` returns `true`).

- [ ] **Step 2: Run to see it fail**

Run: `CI=true npx react-scripts test --watchAll=false src/components/CalendarTabs`
Expected: FAIL (`onSelect` called).

- [ ] **Step 3: Implement**: return at the top of `handleKeyDown` when `event.altKey || event.ctrlKey || event.metaKey`.

- [ ] **Step 4: Run to see it pass**, then the whole frontend suite.

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add frontend
git commit -m "Calendar tabs: leave Alt/Ctrl/Meta arrow keys to the browser"
```

---

### Task 5: Check the seed in a throwaway database (needs the user's OK)

**Files:** none changed unless the check finds something.

- [ ] **Step 1: Ask the user** for OK to start MySQL (`MySQL2610`) for a throwaway database.
- [ ] **Step 2:** In a scratch database built from `setup.sql` (database name swapped in), run `seed-demo-data.sql` with `mysql --safe-updates` → demouser's marker is off and the "Starting balance" entry flagged.
- [ ] **Step 3:** Simulate "a delete brought the balance to $0, then the seed is re-run": delete demouser's flagged entry (other entries stay, so the seed won't add its sample rows again), set demouser's marker on, re-run the seed under `--safe-updates` → no error 1175, and the marker stays on.
- [ ] **Step 4:** Drop the scratch database.
