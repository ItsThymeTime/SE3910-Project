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
 */
function SavingsGoalBox({ savingsGoal, hasAdjustments, onSet, onRemove, ref }) {
  if (!savingsGoal) {
    return (
      <section className="goal-box" aria-label="Savings goal" ref={ref} tabIndex={-1}>
        {hasAdjustments ? (
          <>
            <p className="goal-box-empty">No savings goal</p>
            <button type="button" className="goal-box-link" onClick={onSet}>
              Set savings goal
            </button>
          </>
        ) : (
          <p className="goal-box-empty">Add your starting balance before setting a savings goal</p>
        )}
      </section>
    );
  }

  const status = STATUS[savingsGoal.status] ?? STATUS.ON_TARGET;

  return (
    <section className="goal-box" aria-label="Savings goal" ref={ref} tabIndex={-1}>
      <p className="goal-box-amount">Savings goal: {formatMoney(savingsGoal.monthlyAmount)} a month</p>
      <p className="goal-box-through">through {formatYearMonth(savingsGoal.lastMonth)}</p>
      <p className="goal-box-target">
        <span>Target for today</span>
        <span className="goal-box-target-amount">{formatMoney(savingsGoal.target)}</span>
      </p>
      <p className={`goal-status ${status.className}`}>{status.text(savingsGoal.difference)}</p>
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
