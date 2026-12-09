# Goal Box Description Once Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A screen reader landing on the goal box says "Savings goal" once: its description becomes "$300.00 a month through … Target for today … <status>".

**Architecture:** In `SavingsGoalBox`, "$300.00 a month" gets its own `<span id={ids.amount}>` inside the unchanged first line. The id moves from the `<p>` to that span, so `aria-describedby` keeps the same id list. Nothing visible changes.

**Tech Stack:** React 19 (CRA), Jest + React Testing Library + jest-dom 6.9, headless Edge via CDP.

**Spec:** `docs/superpowers/specs/2026-12-09-goal-box-description-once-design.md`

## Global Constraints

- **Goal-layout description, exactly:** `<amount> a month through <Month Year> Target for today <target> <status text>`. Example: `$300.00 a month through November 2027 Target for today $1,000.00 On target`.
- **The empty layouts' descriptions are unchanged:** `No savings goal`, and `Add your starting balance before setting a savings goal`.
- **On screen, the first line still reads** `Savings goal: <amount> a month`.
- **The label stays "Savings goal".** Focus, `tabIndex`, `ref` and the other ids are unchanged.
- **`SavingsGoalBox.js` is CRLF and UTF-8,** so edit it with the Edit tool.

## Review Focus

1. **Visible-text tests:** splitting the line into a text node plus a span makes `getByText('Savings goal: $300.00 a month')` stop matching, because it reads only an element's own text nodes, even though the screen is unchanged. The four lookups are switched to a whole-line matcher in Task 1, Step 1, *before* the change, so they keep checking what users see.
2. **Spacing in the description:** the span must hold exactly "$300.00 a month". The description must not start with a space or ":". This is pinned by the exact description strings.
3. **Edge's own computation:** a referenced span inside a `<p>` must give the same text as in jsdom. This is checked through the accessibility tree in Task 2.

---

### Task 1: Describe the goal with the amount, not the whole first line

**Files:**
- Modify: `frontend/src/components/SavingsGoalBox.js`
- Test: `frontend/src/components/SavingsGoalBox.test.js`, `frontend/src/App.test.js`

**Interfaces:** unchanged props and exports.

- [ ] **Step 1: Make the visible-text lookups whole-line, then change the expected descriptions**

In both test files, add the helper:
```js
// Matches a text line by everything it shows, even when part of it sits in a nested element.
const line = (text) => (_, el) => el?.tagName === 'P' && el.textContent === text;
```
Replace the four `getByText('Savings goal: $X a month')` calls with `getByText(line('Savings goal: $X a month'))`. They are at SavingsGoalBox.test.js:42 and :74, and App.test.js:434 and :541.

Run: `cd frontend && CI=true npx react-scripts test --watchAll=false --testPathPattern "App.test|SavingsGoalBox.test"`
Expected: all pass. The helper matches today's markup too.

Then change the two exact descriptions:
- **SavingsGoalBox.test.js, goal case:** `$300.00 a month through November 2027 Target for today $1,590.00 $73.60 under budget`.
- **App.test.js, "after setting a goal…":** `$300.00 a month through November 2027 Target for today $1,663.60 On target`.

- [ ] **Step 2: Watch them fail**

Run: the same command.
Expected: exactly those 2 tests FAIL. "Received" starts with `Savings goal: $300.00 a month…`.

- [ ] **Step 3: Implement**

The first line becomes:
```jsx
<p className="goal-box-amount">
  Savings goal: <span id={ids.amount}>{formatMoney(savingsGoal.monthlyAmount)} a month</span>
</p>
```
Update the Javadoc line about the description: the box's text lines, minus the "Savings goal:" that repeats the label.

- [ ] **Step 4: Run the full frontend suite and the build**

Run: `cd frontend && CI=true npx react-scripts test --watchAll=false`
Expected: 214 passed. The count is unchanged.

Run: `cd frontend && npx react-scripts build`
Expected: "Compiled successfully." with no warnings.

- [ ] **Step 5: Commit**

```bash
git add frontend/src
git commit -m "Say \"Savings goal\" once when a screen reader reads the goal box"
```

---

### Task 2: Check Edge's accessibility tree (manual, with the user's OK)

**Files:** none in the repo. Scratchpad: `describe-e2e.mjs`.

- [ ] **Step 1: Ask the user** to start MySQL (`MySQL2610`), the backend and the frontend dev server, and to clean up testuser afterwards. Expected: yes. On no, stop and say the browser check didn't run.

- [ ] **Step 2: Update and run**

In `describe-e2e.mjs`, change the "after set" description to `$300.00 a month through <Month Year +11> Target for today $1,000.00 On target`.

Run: `node describe-e2e.mjs <fresh output folder>`. Stop leftover Edge on port 9335 first.

Expected: 7/7 checks passed. Read screenshot 1: the first line still shows "Savings goal: $300.00 a month".

- [ ] **Step 3: Clean up** testuser's `balance_adjustments` and `savings_goals` rows. demouser stays untouched.
