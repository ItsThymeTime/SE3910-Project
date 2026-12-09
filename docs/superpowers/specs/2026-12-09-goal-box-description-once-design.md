# Savings goal box: say "Savings goal" once (short design)

## Why

Since `2026-12-09-goal-box-description-design.md`, a screen reader that lands on the goal box reads its label and then its text. The first text line starts with the same words as the label, so it says: "Savings goal, region, Savings goal: $300.00 a month through …". The user asked for the repeat to be dropped.

## Approach

There was one sensible way, which the user approved: describe the box with the part of the first line after "Savings goal:". Wrap "$300.00 a month" in its own `<span>` with the id, and point the description at that span instead of the whole `<p>`.

## The behaviour

| Layout | Read after "Savings goal, region" |
|---|---|
| A goal | "$300.00 a month through November 2027 Target for today $1,000.00 On target" |
| No goal, with entries | "No savings goal" (unchanged) |
| No goal, no entries | "Add your starting balance before setting a savings goal" (unchanged) |

- **On screen nothing changes:** the line still shows "Savings goal: $300.00 a month".
- **The two empty layouts stay as they are** (my call, accepted with the design). Their words repeat the label, but they are the message itself; cutting them would leave nothing useful.

## Not changing

- The label.
- Focus behaviour.
- The other lines of the description.
- The page, App, the pop-ups and the backend.

## Testing

**Update the exact expected description** (watch both fail first, then pass):
- the goal-layout case in `SavingsGoalBox.test.js`;
- the "after setting a goal" test in `App.test.js`.

**Browser check:** re-run `describe-e2e.mjs`, with its "after set" expectation updated, against the running app. This needs the user's OK to start MySQL and the servers. Expected: 7/7, with Edge's accessibility tree giving the new description.
