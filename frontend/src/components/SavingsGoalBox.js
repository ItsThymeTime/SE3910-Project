import { useId } from 'react';
import { formatMoney, formatYearMonth } from '../utils/calendarDates';
import './SavingsGoalBox.css';

const STATUS = {
  UNDER_BUDGET: { className: 'goal-status--under', text: (difference) => `${formatMoney(difference)} under budget` },
  OVER_BUDGET: { className: 'goal-status--over', text: (difference) => `${formatMoney(difference)} over budget` },
  ON_TARGET: { className: 'goal-status--on', text: () => 'On target' },
};

/**
 * The panel's savings goal, always for today: the goal, today's target balance and whether the
 * balance is under budget (above the target, green), over budget (below it, red) or on target.
 * savingsGoal is the summary from /api/me, or null. A goal can only be set once the user has an
 * entry (a starting balance); a running goal is always shown.
 * ref points at the box in every layout; tabIndex -1 lets the page move focus here after a goal pop-up
 * without making the box a Tab stop.
 * The box's text lines (not its buttons, and not the "Savings goal:" that repeats its label) are its
 * aria-describedby description, so a screen reader that lands on it reads the goal, target and status
 * (or the empty message) after "Savings goal, region".
 */
function SavingsGoalBox({ savingsGoal, hasAdjustments, onSet, onRemove, ref }) {
  const id = useId(); // before any return, so the hooks run the same way in every layout
  const ids = {
    empty: `${id}-empty`,
    amount: `${id}-amount`,
    through: `${id}-through`,
    target: `${id}-target`,
    status: `${id}-status`,
  };

  if (!savingsGoal) {
    return (
      <section className="goal-box" aria-label="Savings goal" aria-describedby={ids.empty} ref={ref} tabIndex={-1}>
        {hasAdjustments ? (
          <>
            <p className="goal-box-empty" id={ids.empty}>
              No savings goal
            </p>
            <button type="button" className="goal-box-link" onClick={onSet}>
              Set savings goal
            </button>
          </>
        ) : (
          <p className="goal-box-empty" id={ids.empty}>
            Add your starting balance before setting a savings goal
          </p>
        )}
      </section>
    );
  }

  const status = STATUS[savingsGoal.status] ?? STATUS.ON_TARGET;

  return (
    <section
      className="goal-box"
      aria-label="Savings goal"
      aria-describedby={`${ids.amount} ${ids.through} ${ids.target} ${ids.status}`}
      ref={ref}
      tabIndex={-1}
    >
      <p className="goal-box-amount">
        Savings goal: <span id={ids.amount}>{formatMoney(savingsGoal.monthlyAmount)} a month</span>
      </p>
      <p className="goal-box-through" id={ids.through}>
        through {formatYearMonth(savingsGoal.lastMonth)}
      </p>
      <p className="goal-box-target" id={ids.target}>
        <span>Target for today</span>{' '}
        {/* the space is read aloud ("Target for today $1,000.00"); in this flex row it isn't drawn */}
        <span className="goal-box-target-amount">{formatMoney(savingsGoal.target)}</span>
      </p>
      <p className={`goal-status ${status.className}`} id={ids.status}>
        {status.text(savingsGoal.difference)}
      </p>
      <div className="goal-box-actions">
        <button type="button" className="goal-box-link" onClick={onSet}>
          Change goal
        </button>
        <span aria-hidden="true">·</span>
        <button type="button" className="goal-box-link" onClick={onRemove}>
          Remove goal
        </button>
      </div>
    </section>
  );
}

export default SavingsGoalBox;
