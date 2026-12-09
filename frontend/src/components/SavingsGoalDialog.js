import { useId, useRef, useState } from 'react';
import Modal from './Modal';
import { formatMoney, formatYearMonth, parseAmountInput, parseMonthsInput } from '../utils/calendarDates';
import { setSavingsGoal } from '../services/savingsGoalService';
import { ApiError } from '../services/apiClient';
import './SavingsGoalDialog.css';

/** "300.00" -> 30000. Whole cents, so the total is exact (no floating-point dollars). */
function toCents(cleanAmount) {
  const [whole, fraction] = cleanAmount.split('.');
  return Number(whole) * 100 + Number(fraction);
}

/** 360000 -> "3600.00" */
function centsToAmount(cents) {
  return `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`;
}

/** "$300.00 a month for 12 months = $3,600.00 in total" */
function totalLine(cleanAmount, months) {
  const total = centsToAmount(toCents(cleanAmount) * months);
  const length = months === 1 ? '1 month' : `${months} months`;
  return `${formatMoney(cleanAmount)} a month for ${length} = ${formatMoney(total)} in total`;
}

/**
 * Sets a savings goal starting today, or replaces the running one (currentGoal is then the goal
 * from /api/me, else null). Nothing is pre-filled. On success it calls onSaved(summary); the page
 * refreshes /api/me and closes it. Cancel / × / Esc / outside click call onClose, except while saving.
 */
function SavingsGoalDialog({ currentGoal, onSaved, onClose, onSessionExpired }) {
  const ids = useId();
  const [form, setForm] = useState({ amount: '', months: '' });
  const [errors, setErrors] = useState({});
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const savingRef = useRef(false); // blocks a second Save before React re-renders the disabled button
  const amountRef = useRef(null);
  const monthsRef = useRef(null);

  const amount = parseAmountInput(form.amount);
  const months = parseMonthsInput(form.months);

  function update(fieldName, value) {
    setForm((current) => ({ ...current, [fieldName]: value }));
  }

  function closeUnlessSaving() {
    if (!savingRef.current) {
      onClose();
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (savingRef.current) {
      return;
    }
    const nextErrors = {};
    if (amount.error) {
      nextErrors.amount = amount.error;
    }
    if (months.error) {
      nextErrors.months = months.error;
    }
    setErrors(nextErrors);
    if (nextErrors.amount || nextErrors.months) {
      (nextErrors.amount ? amountRef : monthsRef).current?.focus();
      return;
    }

    savingRef.current = true;
    setIsSaving(true);
    setSaveError('');
    try {
      const summary = await setSavingsGoal({ monthlyAmount: amount.value, months: months.value });
      onSaved(summary);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onSessionExpired(); // the session ended while the pop-up was open: back to login
        return;
      }
      setSaveError(err.message);
      savingRef.current = false;
      setIsSaving(false);
    }
  }

  const errorId = (fieldName) => (errors[fieldName] ? `${ids}-${fieldName}-error` : undefined);
  const fieldError = (fieldName) =>
    errors[fieldName] && (
      <p className="goal-field-error" id={errorId(fieldName)}>
        {errors[fieldName]}
      </p>
    );

  return (
    <Modal title={currentGoal ? 'Change savings goal' : 'Set savings goal'} onClose={closeUnlessSaving}>
      {currentGoal && (
        <p className="goal-current">
          Your current goal: {formatMoney(currentGoal.monthlyAmount)} a month through{' '}
          {formatYearMonth(currentGoal.lastMonth)}. The new goal replaces it from today.
        </p>
      )}
      <form className="goal-form" onSubmit={handleSubmit} noValidate>
        <label htmlFor={`${ids}-amount`}>Amount per month ($)</label>
        <input
          id={`${ids}-amount`}
          ref={amountRef}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          placeholder="0.00"
          value={form.amount}
          onChange={(e) => update('amount', e.target.value)}
          aria-invalid={Boolean(errors.amount)}
          aria-describedby={errorId('amount')}
          data-autofocus
        />
        {fieldError('amount')}

        <label htmlFor={`${ids}-months`}>Length (months)</label>
        <input
          id={`${ids}-months`}
          ref={monthsRef}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={form.months}
          onChange={(e) => update('months', e.target.value)}
          aria-invalid={Boolean(errors.months)}
          aria-describedby={errorId('months')}
        />
        {fieldError('months')}

        {amount.value && months.value && <p className="goal-total">{totalLine(amount.value, months.value)}</p>}

        {saveError && (
          <p className="goal-save-error" role="alert">
            {saveError}
          </p>
        )}

        <div className="modal-actions">
          <button type="button" className="modal-link" onClick={onClose} disabled={isSaving}>
            Cancel
          </button>
          <button type="submit" className="modal-button" disabled={isSaving}>
            {isSaving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export default SavingsGoalDialog;
