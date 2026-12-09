# Goal Box Description Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Screen readers read the savings goal box's text when focus lands on it. The box's text lines become its accessible description through `aria-describedby`.

**Architecture:** `SavingsGoalBox` calls `useId()` before its early return and gives each text line an id. The `<section>` lists those ids in `aria-describedby` for whichever layout is showing. A `{' '}` between the two spans of the target line makes the description read "Target for today $1,000.00". Nothing else changes.

**Tech Stack:** React 19 (CRA), Jest + React Testing Library + jest-dom 6.9 (`toHaveAccessibleDescription`), headless Edge via CDP (`Accessibility.getPartialAXTree`).

**Spec:** `docs/superpowers/specs/2026-12-09-goal-box-description-design.md`

## Global Constraints

- Accessible name stays "Savings goal" (`aria-label`). Role `region`, `tabIndex={-1}` and the `ref` stay as they are.
- Descriptions, exactly, for the three layouts:
  - **a goal:** `Savings goal: <amount> a month through <Month Year> Target for today <target> <status text>`;
  - **no goal, with entries:** `No savings goal`;
  - **no goal, no entries:** `Add your starting balance before setting a savings goal`.
- Buttons are not part of the description.
- No visible change: same text, same layout. The added space sits in a flex row.
- `SavingsGoalBox.js` is CRLF and UTF-8: edit with the Edit tool.

## Review Focus

1. **The description follows layout changes.** The same `<section>` node is reused when the box switches between a goal and no goal, so `aria-describedby` must update with it, and ids must not point at removed lines. Pinned by the two App tests in Task 1 (set, then remove).
2. **Hooks order:** `useId()` must run before the `if (!savingsGoal)` return, or React reports a hooks-order error when the layout changes. The App remove test renders both layouts in one mount.
3. **The space in the target line:** without it the description reads "Target for today$1,000.00". Pinned by the goal-layout description test, which expects the space.
4. **Chrome's own computation** must match jsdom's: flex items, the `·` separator and the buttons must stay out. Checked through the accessibility tree in Task 2.
5. **An unknown status** falls back to "On target", and the description must still read cleanly. It uses the same status line, so it's covered by the existing fallback; no new test.

---

### Task 1: Link the box's text lines as its description

**Files:**
- Modify: `frontend/src/components/SavingsGoalBox.js`
- Test: `frontend/src/components/SavingsGoalBox.test.js`, `frontend/src/App.test.js`

**Interfaces:**
- Consumes: `SavingsGoalBox({ savingsGoal, hasAdjustments, onSet, onRemove, ref })`, unchanged.
- Produces: no new props or exports.

- [ ] **Step 1: Write the failing tests**

`SavingsGoalBox.test.js`: add `test.each` named `screen readers get the box's text as its description ($layout)`. Each case asserts `screen.getByRole('region', { name: 'Savings goal' })` `toHaveAccessibleDescription(<expected>)`:

| layout | props | expected |
|---|---|---|
| a goal | `{ savingsGoal: goal }` (file's `goal`: 300.00, lastMonth 2027-11, target 1590.00, difference 73.60, UNDER_BUDGET) | `Savings goal: $300.00 a month through November 2027 Target for today $1,590.00 $73.60 under budget` |
| no goal, with entries | `{ savingsGoal: null, hasAdjustments: true }` | `No savings goal` |
| no goal, no entries | `{ savingsGoal: null, hasAdjustments: false }` | `Add your starting balance before setting a savings goal` |

`App.test.js`, in the focus section:
- `after setting a goal, the focused box describes the new goal`: as the existing set-focus test. After focus lands, `goalRegion()` `toHaveAccessibleDescription('Savings goal: $300.00 a month through November 2027 Target for today $1,663.60 On target')`.
- `after removing a goal, the focused box describes "No savings goal"`: as the existing remove-focus test. After focus lands, the description is `No savings goal`.

- [ ] **Step 2: Run them and watch them fail**

Run: `cd frontend && CI=true npx react-scripts test --watchAll=false --testPathPattern "App.test|SavingsGoalBox.test"`
Expected: the 5 new tests FAIL with an empty description (`Expected element to have accessible description … Received: ""`). Everything else passes.

- [ ] **Step 3: Implement**

In `SavingsGoalBox`:
- Call `useId()` once, at the top, before any return. Derive the line ids from it, e.g. `${id}-amount`, `-through`, `-target`, `-status`, `-empty`.
- Put the ids on the text `<p>`s.
- Set `aria-describedby` on each `<section>` to that layout's ids in reading order:
  - **a goal:** amount, through, target, status;
  - **no goal:** the one empty-message line.
- Put `{' '}` between the target line's two spans.
- Add one Javadoc line saying the text lines are the box's description for screen readers.

- [ ] **Step 4: Run the full frontend suite and the build**

Run: `cd frontend && CI=true npx react-scripts test --watchAll=false`
Expected: 214 passed (209 + 3 + 2).

Run: `cd frontend && npx react-scripts build`
Expected: "Compiled successfully." with no warnings.

- [ ] **Step 5: Commit**

```bash
git add frontend/src
git commit -m "Read the savings goal box's text to screen readers as its description"
```

---

### Task 2: Check the description in Chrome's accessibility tree (manual, with the user's OK)

**Files:** none in the repo. Scratchpad: `focus-e2e.mjs` gains two description checks (a new copy, `describe-e2e.mjs`, keeps the original intact).

- [ ] **Step 1: Ask the user** to start MySQL (`MySQL2610`), the backend and the frontend dev server, and to clean up testuser afterwards. Expected: yes. On no, stop and say the browser check didn't run.

- [ ] **Step 2: Add the checks and run them**

Helper: `axOf('.goal-box')`.
1. `DOM.getDocument`, then `DOM.querySelector` for `.goal-box`.
2. `Accessibility.getPartialAXTree({ nodeId, fetchRelatives: false })`.
3. Return the node's `name.value`, `description.value` and `role.value`.

After focus check 1 (keyboard set, 300 × 12) and check 3 (keyboard remove), add:
- **After set:** expected role `region`, name `Savings goal`, and description `Savings goal: $300.00 a month through <Month Year +11> Target for today $1,000.00 On target`.
- **After remove:** expected description `No savings goal`.

Run: `node describe-e2e.mjs <fresh output folder>` (stop leftover Edge on port 9335 first). Expected: 7/7 checks passed: the 5 focus checks plus the 2 description checks.

- [ ] **Step 3: Clean up** testuser's `balance_adjustments` and `savings_goals` rows. demouser stays untouched.
