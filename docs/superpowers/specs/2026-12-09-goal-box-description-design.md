# Savings goal box: read its contents to screen readers (short design)

## Why

After a goal is set, changed or removed, focus moves to the savings goal box (`2026-12-09-goal-box-focus-design.md`). The user chose that so a screen reader would read the result. But the box is a labelled `<section>`, and many screen readers (NVDA, JAWS) announce only its label when focus lands on it: "Savings goal, region". This change makes them read the box's text too.

## Approaches

- **A. Link the box's own text to it as its description** (`aria-describedby`). Screen readers say the label, then the description. This is the mechanism the app already uses for field errors in the pop-ups, and it reads the text that's on screen, so nothing is duplicated. **The user chose A.**
- **B. A hidden live region** that announces a message after each action. It adds a second announcement and a hidden-text pattern the app doesn't have yet.

## The behaviour

The `<section aria-label="Savings goal">` gets `aria-describedby` listing the ids of its text lines, in order. Its accessible name stays "Savings goal".

| Layout | Description read after "Savings goal, region" |
|---|---|
| A goal | "Savings goal: $300.00 a month through November 2027 Target for today $1,000.00 On target" |
| No goal, with entries | "No savings goal" |
| No goal, no entries | "Add your starting balance before setting a savings goal" |

- **Only the text lines are linked,** not the buttons ("Change goal", "Remove goal", "Set savings goal"). The next Tab press reaches those, and screen readers announce them then.
- **A space goes between "Target for today" and the amount** (`{' '}` between the two spans). Without it the description would read "Target for today$1,000.00". The line is a flex row, so the space changes nothing on screen.
- **The status line already says the result in words** ("$40.00 over budget", "On target"), so the colour isn't needed to understand it.
- **Ids come from React's `useId()`,** so they're unique on the page.

## Not changing

- How and when focus moves.
- The box's look, its label, and any visible text.
- The page, App, the pop-ups and the backend.

## Testing

**`SavingsGoalBox.test.js`:**
- In each of the three layouts, `getByRole('region', { name: 'Savings goal' })` has the accessible description from the table (`toHaveAccessibleDescription`), using that test's data.
- The label is still "Savings goal".

**`App.test.js`:**
- After setting a goal, the focused region's accessible description includes "Target for today" and the status.
- After removing a goal, it is "No savings goal".

**Browser check (headless Edge):**
- After a keyboard set and a keyboard remove, read the box's node from Chrome's accessibility tree (CDP `Accessibility.getPartialAXTree`). Its name should be "Savings goal" and its description should match the table.
- A real screen reader can't be run here. The user is asked to do a quick Narrator check.
