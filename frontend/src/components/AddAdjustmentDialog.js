import { useEffect, useId, useRef, useState } from 'react';
import Modal from './Modal';
import Marker from './Marker';
import {
  dateKeyError,
  formatLongDate,
  formatMoney,
  markerKind,
  parseAmountInput,
  parseDateKey,
} from '../utils/calendarDates';
import { addAdjustment } from '../services/adjustmentService';
import { ApiError } from '../services/apiClient';
import './AddAdjustmentDialog.css';

/** "December 15, 2026" (no weekday), for the "when it counts" sentence. */
function shortDate(key) {
  return parseDateKey(key).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
}

/** Checks every field at once. Returns { errors, amount } where amount is the cleaned value when valid. */
function validate(form) {
  const errors = {};
  const parsedAmount = parseAmountInput(form.amount);
  if (parsedAmount.error) {
    errors.amount = parsedAmount.error;
  }
  const dateError = dateKeyError(form.date);
  if (dateError) {
    errors.date = dateError;
  }
  if (form.type === null) {
    errors.type = 'Choose Income or Expense';
  }
  if (form.planned === null) {
    errors.planned = 'Choose Planned or Unplanned';
  }
  return { errors, amount: parsedAmount.value };
}

/**
 * Adds one income or expense in two steps inside one pop-up:
 *   1. "Add income or expense": the form (nothing pre-chosen except the date).
 *   2. "Check your entry": a summary with Confirm and Continue editing.
 * The typed values live here for the pop-up's whole life, so going back never loses them.
 * Step 1's Cancel / × / Esc / outside click call onClose. On step 2 they go back to step 1,
 * and while a save is running they do nothing.
 */
function AddAdjustmentDialog({ initialDate, todayKey, onSaved, onClose, onSessionExpired }) {
  const ids = useId();
  const [form, setForm] = useState({ amount: '', description: '', date: initialDate, type: null, planned: null });
  const [step, setStep] = useState('edit');
  const [errors, setErrors] = useState({});
  const [cleanAmount, setCleanAmount] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const savingRef = useRef(false); // blocks a second Confirm before React re-renders the disabled button

  const amountRef = useRef(null);
  const dateRef = useRef(null);
  const incomeRef = useRef(null);
  const plannedRef = useRef(null);
  const confirmRef = useRef(null);
  const firstRender = useRef(true);

  // Step changes move focus: to Confirm on the summary, back to Amount on the form.
  // (On first open, Modal already puts the cursor in Amount.)
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    (step === 'confirm' ? confirmRef : amountRef).current?.focus();
  }, [step]);

  function update(fieldName, value) {
    setForm((current) => ({ ...current, [fieldName]: value }));
  }

  function handleSubmit(event) {
    event.preventDefault();
    const result = validate(form);
    setErrors(result.errors);
    const firstProblem = [
      ['amount', amountRef],
      ['date', dateRef],
      ['type', incomeRef],
      ['planned', plannedRef],
    ].find(([fieldName]) => result.errors[fieldName]);
    if (firstProblem) {
      firstProblem[1].current?.focus();
      return;
    }
    setCleanAmount(result.amount);
    setSaveError('');
    setStep('confirm');
  }

  function backToForm() {
    if (savingRef.current) {
      return;
    }
    setStep('edit');
  }

  async function handleConfirm() {
    if (savingRef.current) {
      return;
    }
    savingRef.current = true;
    setIsSaving(true);
    setSaveError('');
    try {
      const saved = await addAdjustment({
        date: form.date,
        amount: cleanAmount,
        type: form.type,
        planned: form.planned,
        description: form.description.trim() || null,
      });
      onSaved(saved);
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

  if (step === 'confirm') {
    const isIncome = form.type === 'INCOME';
    const money = formatMoney(cleanAmount);
    const when = form.date > todayKey ? `on ${shortDate(form.date)}` : 'now';
    const sentence = isIncome
      ? `This will add ${money} to your balance ${when}.`
      : `This will subtract ${money} from your balance ${when}.`;
    const description = form.description.trim();

    return (
      <Modal title="Check your entry" onClose={backToForm}>
        <dl className="add-summary">
          <dt>Amount</dt>
          <dd>{money}</dd>
          <dt>Type</dt>
          <dd className="add-summary-type">
            <Marker kind={markerKind({ type: form.type, planned: form.planned })} />
            {isIncome ? 'Income' : 'Expense'}
          </dd>
          <dt>Timing</dt>
          <dd>{form.planned ? 'Planned' : 'Unplanned'}</dd>
          <dt>Date</dt>
          <dd>{formatLongDate(form.date)}</dd>
          <dt>Description</dt>
          <dd>{description || 'None'}</dd>
        </dl>
        <p className="add-summary-effect">{sentence}</p>

        {saveError && (
          <p className="add-save-error" role="alert">
            {saveError}
          </p>
        )}

        <div className="modal-actions">
          <button type="button" className="modal-link" onClick={backToForm} disabled={isSaving}>
            Continue editing
          </button>
          <button type="button" className="modal-button" onClick={handleConfirm} disabled={isSaving} ref={confirmRef}>
            {isSaving ? 'Saving…' : 'Confirm'}
          </button>
        </div>
      </Modal>
    );
  }

  const errorId = (fieldName) => (errors[fieldName] ? `${ids}-${fieldName}-error` : undefined);
  const fieldError = (fieldName) =>
    errors[fieldName] && (
      <p className="field-error" id={errorId(fieldName)}>
        {errors[fieldName]}
      </p>
    );

  return (
    <Modal title="Add income or expense" onClose={onClose}>
      <form className="add-form" onSubmit={handleSubmit} noValidate>
        <label htmlFor={`${ids}-amount`}>Amount ($)</label>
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

        <label htmlFor={`${ids}-description`}>Description (optional)</label>
        <input
          id={`${ids}-description`}
          type="text"
          autoComplete="off"
          maxLength={100}
          value={form.description}
          onChange={(e) => update('description', e.target.value)}
        />

        <label htmlFor={`${ids}-date`}>Date</label>
        <input
          id={`${ids}-date`}
          ref={dateRef}
          type="date"
          min="2000-01-01"
          max="2100-12-31"
          value={form.date}
          onChange={(e) => update('date', e.target.value)}
          aria-invalid={Boolean(errors.date)}
          aria-describedby={errorId('date')}
        />
        {fieldError('date')}

        <fieldset aria-describedby={errorId('type')}>
          <legend>Type</legend>
          <label className="add-choice">
            <input
              type="radio"
              name={`${ids}-type`}
              ref={incomeRef}
              checked={form.type === 'INCOME'}
              onChange={() => update('type', 'INCOME')}
            />
            Income
          </label>
          <label className="add-choice">
            <input
              type="radio"
              name={`${ids}-type`}
              checked={form.type === 'EXPENSE'}
              onChange={() => update('type', 'EXPENSE')}
            />
            Expense
          </label>
        </fieldset>
        {fieldError('type')}

        <fieldset aria-describedby={errorId('planned')}>
          <legend>Timing</legend>
          <label className="add-choice">
            <input
              type="radio"
              name={`${ids}-timing`}
              ref={plannedRef}
              checked={form.planned === true}
              onChange={() => update('planned', true)}
            />
            Planned
          </label>
          <label className="add-choice">
            <input
              type="radio"
              name={`${ids}-timing`}
              checked={form.planned === false}
              onChange={() => update('planned', false)}
            />
            Unplanned
          </label>
        </fieldset>
        {fieldError('planned')}

        <div className="modal-actions">
          <button type="button" className="modal-link" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="modal-button">
            Submit
          </button>
        </div>
      </form>
    </Modal>
  );
}

export default AddAdjustmentDialog;
