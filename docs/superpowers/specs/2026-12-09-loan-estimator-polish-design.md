# Loan Estimator Polish — Design

**Date:** 2026-12-09
**Status:** Draft for approval
**Builds on:** the Personal Loan Estimator (`docs/superpowers/specs/2026-12-09-loan-estimator-design.md`), on `main` at 71ebb7c.

## Intent

The estimator's final review left seven small issues unfixed (none blocked the merge). The user asked to fix them all. Nothing here changes what the estimator does in normal use; each fix closes a rare case or adds a missing test.

## The fixes

1. **A /api/me refresh during the first Calculate is followed up.** Today the page re-asks only when a result is already shown, so if an entry or the goal changes while the very first estimate is on its way, the answer that lands was worked out from the old data. Fix: when `me` changes while a request is in flight (and no result is shown yet), ask again with that request's inputs. The newer request replaces the older one through the existing request counter.
2. **No "session expired" after the page is gone.** A 401 that lands after the estimator has unmounted (the user logged out) must not call `onSessionExpired`, which could send a user who has just logged back in to the login page. Fix: the page tracks whether it's still mounted and ignores any answer after unmount, like the calendar's month loader does.
3. **Re-running the demo seed keeps a waiting marker on.** `seed-demo-data.sql` turns demouser's `awaiting_starting_balance` off only when demouser has an entry flagged `starting_balance`. Nothing is run on the user's database; this only matters if the seed is re-run.
4. **Modifier keys on the tabs go to the browser.** Arrow, Home and End keys pressed with Alt, Ctrl or Meta held are ignored by the tabs (so Alt+Left still goes Back).
5. **The estimator's error is announced once.** The request error (`role="alert"`) moves out of the `aria-live="polite"` result area, so a screen reader doesn't read it twice. Its place on screen stays the same.
6. **The rate box accepts ".5" and "7.1250"** (user picked B: the rate box only). A leading dot is read as "0." (".5" → 0.5), and zeros after the third decimal place are dropped ("7.1250" → 7.125). A non-zero fourth decimal ("7.1255") is still "Use at most 3 decimal places". The amount boxes (add entry, starting balance, savings goal, loan amount) don't change.
7. **Missing tests:**
   - backend API: the accepted boundaries (term 1 and 360 months, loan amount $1,000,000.00, rate 100%) return 200;
   - frontend: editing a field while a /api/me-triggered recalculation is under way shows no result from it;
   - `LoanMath`: savings exactly $0 with a goal and a payment (→ `ALREADY_BELOW_GOAL_NOW_BELOW_ZERO`: $0 is "not below zero yet", so it isn't `ALREADY_BELOW_ZERO`), and savings that land exactly on $0 when already below the goal (S = P, S < G → `ALREADY_BELOW_GOAL`, not the "below zero" message).

## Approaches

Only fix 6 had a real choice:
- **A. Leave it** (consistent with every other number box; the error tells the user what to type).
- **B. Accept them in the rate box only (chosen).** Small, and ".5%" is a natural thing to type.
- **C. Accept them in every number box.** Changes the shared amount checker used by three pop-ups — far more than the estimator.

The others each have one sensible fix, given above.

## Non-goals

- No change to what the estimator calculates or says.
- No change to the amount parser shared with the pop-ups.
- Nothing run on the user's database.

## Constraints

- No new libraries. Many files are CRLF: edit, don't rewrite line endings.
- Backend tests `./mvnw.cmd clean test`; frontend `CI=true npx react-scripts test --watchAll=false`. Before this change: backend 171, frontend 282, all passing.
