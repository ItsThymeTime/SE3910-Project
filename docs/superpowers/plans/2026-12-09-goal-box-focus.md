# Goal Box Focus Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** After a savings goal is set, changed or removed, keyboard focus moves to the savings goal box once it has redrawn with the refreshed `/api/me`, instead of falling to `<body>`.

**Architecture:** `App.handleMeChanged` returns a promise of `true` or `false`. `MonthlyCalendarPage` sets a "focus the goal box after the next refresh" ref when a goal pop-up succeeds and clears it if the refresh fails; an effect on `me` focuses the box and clears it. `SavingsGoalBox` accepts `ref` on its `<section>` (React 19 ref-as-prop) and gets `tabIndex={-1}` plus a `:focus-visible` ring.

**Tech Stack:** React 19 (CRA), Jest + React Testing Library (jsdom, fake timers at 2026-12-08), headless Edge check script (scratchpad).

**Spec:** `docs/superpowers/specs/2026-12-09-goal-box-focus-design.md`

## Global Constraints

- Focus target: `<section className="goal-box" aria-label="Savings goal">`, role `region`, name "Savings goal", in **every** layout (goal; no goal with entries; no goal and no entries).
- `tabIndex={-1}`: focusable by script only, never a Tab stop.
- Ring: `.goal-box:focus-visible { outline: 2px solid #006648; outline-offset: 2px; }`. No ring for `:focus` without `:focus-visible`.
- Triggers: SavingsGoalDialog `onSaved` (set and change), and RemoveGoalDialog `onRemoved` (including its 404 path). Cancel, ×, Esc and the backdrop keep `Modal`'s focus return.
- If the refresh fails, focus is not moved, and a later unrelated refresh must not move it either.
- No change to `Modal`, the goal pop-ups, the backend, or any on-screen text.
- Several frontend files use CRLF: edit with the Edit tool.

## Review Focus

1. **A remove that answers 404** (the goal was already gone, e.g. removed in another tab) goes through `onRemoved` too, so focus must land on the box. Pinned by `a remove that finds the goal already gone still focuses the goal box` in Task 1.
2. **A refresh that fails, followed by an unrelated refresh** (adding an entry) must not pull focus to the box later. Pinned by `if the refresh fails, focus stays on the button and a later refresh does not move it` in Task 1.
3. **A session that expires during save** (401) logs out through `onSessionExpired`, never through `handleGoalChanged`. The flag is never set, so it can't leak into the next login. Nothing to add: the existing 401 tests cover the path.
4. **Saving with the mouse** shows no focus ring, while the keyboard path does. Checked in the browser in Task 2: jsdom has no `:focus-visible`.
5. **The phone layout (390px):** the ring isn't clipped by the panel. Checked by screenshot in Task 2.

---

### Task 1: Focus the goal box after set, change or remove

**Files:**
- Modify: `frontend/src/App.js` (`handleMeChanged`)
- Modify: `frontend/src/pages/MonthlyCalendar/MonthlyCalendarPage.js` (`handleGoalChanged`, a ref, an effect, the `SavingsGoalBox` `ref` prop, and the top comment if it describes focus)
- Modify: `frontend/src/components/SavingsGoalBox.js`, `frontend/src/components/SavingsGoalBox.css`
- Test: `frontend/src/App.test.js`, `frontend/src/components/SavingsGoalBox.test.js`

**Interfaces:**
- Produces:
  - `handleMeChanged(): Promise<boolean>`: `true` after `setMe(newMe)`, `false` on any error. It still never rejects.
  - `SavingsGoalBox({ savingsGoal, hasAdjustments, onSet, onRemove, ref })`: `ref` is attached to the `<section>` in every layout.

- [ ] **Step 1: Write the failing tests**

`SavingsGoalBox.test.js`: one `test.each` over three layouts (a goal; `null` with entries; `null` without entries), named `the box is focusable by script only, in every layout ($layout)`. Each case asserts `screen.getByRole('region', { name: 'Savings goal' })` has `tabindex="-1"`.

`App.test.js`, in the savings goal section:

| Test | Setup | Expect |
|---|---|---|
| `setting a goal focuses the goal box once it shows the new goal` | as the existing set test | `await waitFor(() => expect(region()).toHaveFocus())`, and `within(region())` shows "Target for today" |
| `changing a goal focuses the goal box` | getMe: `{…demoUser, savingsGoal: goal}`, then `{…, savingsGoal: {...goal, monthlyAmount: '150.00'}}`; `setSavingsGoal` resolves | after Save, the region has focus and shows "Savings goal: $150.00 a month" |
| `removing a goal focuses the goal box` | as the existing remove test | the region has focus and shows "No savings goal" |
| `a remove that finds the goal already gone still focuses the goal box` | `removeSavingsGoal` rejects `new ApiError(404, "You don't have a savings goal")`; getMe then returns `savingsGoal: null` | the region has focus |
| `if the refresh fails, focus stays on the button and a later refresh does not move it` | getMe: `demoUser`, then **rejects** `new ApiError(500, 'x')`, then `{…demoUser, savingsGoal: goal}`; `setSavingsGoal` resolves; `addAdjustment` resolves | after Save: the dialog is gone, "Set savings goal" has focus, and the region doesn't. Then add an entry through the panel (`fillAddForm` + `confirmEntry`); after the box shows "Target for today", the region still doesn't have focus |
| `cancelling the goal pop-up returns focus to the button that opened it` | demoUser | "Set savings goal" → Cancel → that button has focus |

`region` is `() => screen.getByRole('region', { name: 'Savings goal' })`.

- [ ] **Step 2: Run them and watch them fail**

Run: `cd frontend && CI=true npx react-scripts test --watchAll=false --testPathPattern "App.test|SavingsGoalBox.test"`
Expected: FAIL.
- The `tabindex` cases fail (attribute missing).
- The set, change, remove and 404 focus tests time out with the region not focused.
- The failed-refresh and Cancel tests **pass already**: today focus returns to the button and nothing moves it. They pin behaviour that must survive the change.

- [ ] **Step 3: Implement**

- **`SavingsGoalBox`:** add `ref` to the props, and `ref={ref} tabIndex={-1}` on the `<section>` in both returns.
- **`SavingsGoalBox.css`:** add the `:focus-visible` rule from Global Constraints, and `.goal-box:focus:not(:focus-visible) { outline: none; }`.
- **`App.handleMeChanged`:** `return getMe().then((next) => { setMe(next); return true; }).catch(() => false);`. Keep the comment about keeping the last balance.
- **`MonthlyCalendarPage`:**
  - `const goalBoxRef = useRef(null); const focusGoalBoxAfterRefresh = useRef(false);`.
  - `handleGoalChanged`:
    1. sets the flag;
    2. calls `Promise.resolve(onMeChanged()).then((ok) => { if (ok === false) focusGoalBoxAfterRefresh.current = false; })`;
    3. then `setGoalPopup(null)`.
  - `useEffect(() => { if (focusGoalBoxAfterRefresh.current) { focusGoalBoxAfterRefresh.current = false; goalBoxRef.current?.focus(); } }, [me]);`
  - Pass `ref={goalBoxRef}` to `SavingsGoalBox`.

- [ ] **Step 4: Run the full frontend suite and the build**

Run: `cd frontend && CI=true npx react-scripts test --watchAll=false`
Expected: 209 passed: 200 + 3 box cases + 6 App tests.

Run: `cd frontend && npx react-scripts build`
Expected: "Compiled successfully." with no warnings.

- [ ] **Step 5: Commit**

```bash
git add frontend/src
git commit -m "Focus the savings goal box after a goal is set, changed or removed"
```

---

### Task 2: Keyboard check in the browser (manual, with the user's OK)

**Files:** none in the repo. Scratchpad: a new `focus-e2e.mjs`, built from `goal-e2e.mjs`'s helpers.

- [ ] **Step 1: Ask the user** to start MySQL (`MySQL2610`), then the backend and the frontend dev server, and to clean up testuser afterwards. Expected: yes. On no, stop and say the browser check didn't run.

- [ ] **Step 2: Write `focus-e2e.mjs`.** It sends real key presses through CDP (`Input.dispatchKeyEvent`: Enter, Tab, characters) and does these checks as testuser:
  1. Save a 1000 starting balance. Focus "Set savings goal" with `.focus()`, press Enter, type 300, Tab, type 12, press Enter. Expected: `document.activeElement` is the `.goal-box` section, and its computed `outline` is `rgb(0, 102, 72) solid 2px`.
  2. Press Tab once. Expected: "Change goal" has focus, so the box isn't a Tab stop and the next stop is its first button.
  3. Focus "Remove goal", press Enter. Focus starts on Cancel: press Tab to reach Remove, then Enter. Expected: the box has focus, shows "No savings goal", and has the ring.
  4. **Mouse path:** set a goal with real mouse clicks (`Input.dispatchMouseEvent`). Expected: the box has focus and its computed `outline-style` is `none`.
  5. **390px phone:** repeat check 1's end state at 390×844 and take a screenshot. Expected: the ring is fully visible on all four sides, with no sideways scroll.

  Run: `node focus-e2e.mjs <fresh output folder>` (stop leftover Edge on port 9335 first). Expected: 5/5 checks passed. Read the screenshots for checks 1, 3 and 5.

- [ ] **Step 3: Clean up** testuser's `balance_adjustments` and `savings_goals` rows. demouser stays untouched.
