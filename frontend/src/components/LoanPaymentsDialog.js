import { useEffect, useId, useRef, useState } from 'react';
import Modal from './Modal';
import { formatLongDate, formatMoney, formatShortDate } from '../utils/calendarDates';
import { addLoanPayments, checkLoanPayments } from '../services/loanService';
import { ApiError } from '../services/apiClient';
import './EntryForm.css';
import './AddAdjustmentDialog.css';

const DATE_MESSAGES = [
  'Enter a first payment date',
  'Enter a date between 2000 and 2100',
  'Choose a first payment date from the 1st to the 28th, or the last day of a month',
  'The last payment would be after December 31, 2100. Choose an earlier first payment date',
];
const DESCRIPTION_MESSAGE = 'Description can be at most 100 characters';

/** "This will add 36 payments of $155.54 to your calendar, from January 15, 2027 to December 15, 2029." */
function planSentence(plan) {
  const amount = formatMoney(plan.monthlyPayment);
  if (plan.paymentCount === 1) {
    return `This will add 1 payment of ${amount} to your calendar, on ${formatShortDate(plan.firstPaymentDate)}.`;
  }
  return (
    `This will add ${plan.paymentCount} payments of ${amount} to your calendar, ` +
    `from ${formatShortDate(plan.firstPaymentDate)} to ${formatShortDate(plan.lastPaymentDate)}.`
  );
}

/**
 * Adds a loan's monthly payments to the calendar, in two steps inside one pop-up:
 *   1. "Add loan payments to your calendar": pick the first payment date and a description.
 *   2. "Check your loan payments": the server's plan, with Confirm and Continue editing.
 * loan = { loanAmount, termMonths, interestRate }, the estimator's cleaned inputs. The server checks every rule
 * and works out the payments; this pop-up only insists on a date. After a save it calls onAdded(plan) and stays
 * open: the caller decides what happens next.
 */
function LoanPaymentsDialog({ loan, monthlyPayment, onAdded, onClose, onSessionExpired }) {
  const [firstPaymentDate, setFirstPaymentDate] = useState('');
  const [description, setDescription] = useState('Loan payment');
  const [step, setStep] = useState('edit');
  const [checked, setChecked] = useState(null); // { body, plan }: what was sent to the check and the server's plan for it
  const [errors, setErrors] = useState({}); // { date, description, form }
  const [isBusy, setIsBusy] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [isAdded, setIsAdded] = useState(false);
  const busyRef = useRef(false); // blocks a second click before React re-renders the disabled button

  const ids = useId();
  const dateRef = useRef(null);
  const descriptionRef = useRef(null);
  const confirmRef = useRef(null);
  const firstRender = useRef(true);

  // Step changes move focus: to Confirm on the check step, back to the date on the form.
  // (On first open, Modal already puts the cursor in the date.)
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    (step === 'check' ? confirmRef : dateRef).current?.focus();
  }, [step]);

  function showFieldError(field, message) {
    setErrors({ [field]: message });
    (field === 'description' ? descriptionRef : dateRef).current?.focus();
  }

  async function handleNext(event) {
    event.preventDefault();
    if (busyRef.current) {
      return;
    }
    if (!firstPaymentDate) {
      showFieldError('date', DATE_MESSAGES[0]);
      return;
    }
    busyRef.current = true;
    setIsBusy(true);
    setErrors({});
    try {
      const body = { ...loan, firstPaymentDate, description };
      setChecked({ body, plan: await checkLoanPayments(body) });
      setSaveError('');
      setStep('check');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onSessionExpired(); // the session ended while the pop-up was open: back to login
        return;
      }
      if (err instanceof ApiError && err.status === 400 && DATE_MESSAGES.includes(err.message)) {
        showFieldError('date', err.message);
      } else if (err instanceof ApiError && err.status === 400 && err.message === DESCRIPTION_MESSAGE) {
        showFieldError('description', err.message);
      } else {
        setErrors({ form: err.message });
      }
    }
    busyRef.current = false;
    setIsBusy(false);
  }

  function backToForm() {
    if (busyRef.current) {
      return;
    }
    setStep('edit');
  }

  async function handleConfirm() {
    if (busyRef.current) {
      return;
    }
    busyRef.current = true;
    setIsBusy(true);
    setSaveError('');
    let added;
    try {
      added = await addLoanPayments(checked.body); // the body that was checked, not what the fields say now
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onSessionExpired();
        return;
      }
      setSaveError(err.message);
      busyRef.current = false;
      setIsBusy(false);
      return;
    }
    setIsAdded(true); // saved: the guard stays set, so a later Confirm click cannot add the payments again
    onAdded(added); // outside the try: a failure in the caller is not a failed save
  }

  if (step === 'check') {
    const { plan } = checked;
    return (
      <Modal title="Check your loan payments" onClose={backToForm}>
        <dl className="add-summary">
          <dt>Monthly payment</dt>
          <dd>{formatMoney(plan.monthlyPayment)}</dd>
          <dt>Payments</dt>
          <dd>{plan.paymentCount}</dd>
          <dt>First payment</dt>
          <dd>{formatLongDate(plan.firstPaymentDate)}</dd>
          <dt>Last payment</dt>
          <dd>{formatLongDate(plan.lastPaymentDate)}</dd>
          <dt>Description</dt>
          <dd>{plan.description}</dd>
          <dt>First dates</dt>
          <dd>
            <ul className="entry-first-dates">
              {plan.firstDates.map((key) => (
                <li key={key}>{formatShortDate(key)}</li>
              ))}
            </ul>
          </dd>
        </dl>
        <p className="add-summary-effect">{planSentence(plan)}</p>

        {saveError && (
          <p className="add-save-error" role="alert">
            {saveError}
          </p>
        )}

        <div className="modal-actions">
          <button type="button" className="modal-link" onClick={backToForm} disabled={isBusy}>
            Continue editing
          </button>
          <button type="button" className="modal-button" onClick={handleConfirm} disabled={isBusy} ref={confirmRef}>
            {isBusy && !isAdded ? 'Saving…' : 'Confirm'}
          </button>
        </div>
      </Modal>
    );
  }

  const errorId = (field) => (errors[field] ? `${ids}-${field}-error` : undefined);
  const fieldError = (field) =>
    errors[field] && (
      <p className="field-error" id={errorId(field)}>
        {errors[field]}
      </p>
    );

  return (
    <Modal title="Add loan payments to your calendar" onClose={onClose}>
      <form className="add-form" onSubmit={handleNext} noValidate>
        {errors.form && (
          <p className="add-save-error" role="alert">
            {errors.form}
          </p>
        )}

        <dl className="add-summary">
          <dt>Monthly payment</dt>
          <dd>{formatMoney(monthlyPayment)}</dd>
          <dt>Payments</dt>
          <dd>{loan.termMonths}</dd>
        </dl>

        <label htmlFor={`${ids}-date`}>First payment</label>
        <input
          id={`${ids}-date`}
          ref={dateRef}
          type="date"
          min="2000-01-01"
          max="2100-12-31"
          value={firstPaymentDate}
          onChange={(e) => setFirstPaymentDate(e.target.value)}
          aria-invalid={Boolean(errors.date)}
          aria-describedby={errorId('date')}
          data-autofocus
        />
        {fieldError('date')}

        <label htmlFor={`${ids}-description`}>Description (optional)</label>
        <input
          id={`${ids}-description`}
          ref={descriptionRef}
          type="text"
          autoComplete="off"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          aria-invalid={Boolean(errors.description)}
          aria-describedby={errorId('description')}
        />
        {fieldError('description')}

        <div className="modal-actions">
          <button type="button" className="modal-link" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="modal-button" disabled={isBusy}>
            Next
          </button>
        </div>
      </form>
    </Modal>
  );
}

export default LoanPaymentsDialog;
