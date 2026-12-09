# Savings goal box: focus after set, change or remove (short design)

## Why

When a goal pop-up closes, `Modal` sends focus back to the button that opened it. After **setting a goal from the empty box** or **removing a goal**, the refreshed `/api/me` then redraws the box in its other layout. That button ("Set savings goal" or "Remove goal") disappears, so focus falls to `<body>`. Keyboard and screen-reader users lose their place, and nobody tells them the result. This was found in the savings goals final review (Minor 3).

## Approaches

- **A. Focus the matching button in the new layout:** "Change goal" after setting, "Set savings goal" after removing. It's conventional, but a screen reader says only the button's name, not the new target or status.
- **B. Focus the goal box itself after any set, change or remove.** A screen reader reads the box (goal, target, status), and the next Tab reaches its buttons. **The user chose B.**

## The behaviour

- After the set/change pop-up saves, or the remove pop-up finishes (including the 404 "already gone" case), focus moves to the **goal box** (`<section aria-label="Savings goal">`) **once the refreshed `/api/me` has redrawn it**.
- This applies to **all three actions, change included**, so the behaviour is always the same. Change goal's button survives, but focus still moves to the box.
- **If the refresh fails,** focus stays where `Modal` put it: on the opening button, which is still on screen because the box didn't redraw. A later, unrelated refresh (such as adding an entry) must **not** pull focus to the box.
- **Cancel, ×, Esc and the backdrop** close the pop-up without a change. They keep today's behaviour: focus returns to the button that opened it.
- **The box is focusable only by script** (`tabIndex={-1}`), so it isn't an extra Tab stop.
- **Focus ring:** keyboard users see the app's focus ring on the box, `outline: 2px solid #006648; outline-offset: 2px` on `:focus-visible`, the same as the other controls. After a mouse click on Save there's no ring.

## How it fits together

- **`App.handleMeChanged`** returns its promise, resolving to `true` once the new `/api/me` is stored or `false` if the call failed. The other callers ignore the value.
- **`MonthlyCalendarPage`** remembers "focus the goal box after the next refresh" when a goal pop-up reports success. It clears that if the refresh fails. When the new `me` has rendered, an effect focuses the box and clears it.
- **`SavingsGoalBox`** takes a `ref` for its `<section>` in both layouts (React 19 passes `ref` as a prop) and sets `tabIndex={-1}`.

## Not changing

- `Modal`'s focus return.
- The goal pop-ups.
- The backend.
- Any text on screen.

## Testing

**`App.test.js`** (jsdom):
- After setting a goal from the empty box, `document.activeElement` is the "Savings goal" region.
- The same after changing a goal.
- The same after removing a goal.
- If `/api/me` fails after a save, focus doesn't move to the box. A later successful refresh from adding an entry doesn't move it there either.
- Cancelling the goal pop-up returns focus to the "Set savings goal" button, as today.

**`SavingsGoalBox.test.js`:** the section has `tabindex="-1"` in the empty layout and in the goal layout.

**Browser check (headless Edge):**
- Set a goal and remove it using only the keyboard. Focus ends on the box each time, with the green ring.
