import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import LoanPaymentsDialog from '../../components/LoanPaymentsDialog';
import { formatMoney, formatShortDate } from '../../utils/calendarDates';
import { parseInterestRate, parseLoanAmount, parseLoanTerm } from '../../utils/loanInputs';
import { estimateLoan } from '../../services/loanService';
import { ApiError } from '../../services/apiClient';
import './LoanEstimatorPage.css';

const EMPTY_FORM = { amount: '', term: '', rate: '' };

/** "Added to your calendar: 36 payments of $155.54 a month, starting January 15, 2027." */
function confirmationText(plan) {
  const amount = formatMoney(plan.monthlyPayment);
  const first = formatShortDate(plan.firstPaymentDate);
  return plan.paymentCount === 1
    ? `Added to your calendar: 1 payment of ${amount} on ${first}.`
    : `Added to your calendar: ${plan.paymentCount} payments of ${amount} a month, starting ${first}.`;
}

/**
 * The Personal Loan Estimator: three inputs, a Calculate button and the result. Nothing is saved.
 * The inputs and result live here, so they stay while the parent keeps this page mounted. When `me`
 * changes (an entry or goal changed), the result on screen is calculated again with the same inputs; if
 * no result is shown yet but a Calculate is on its way, that request is sent again instead.
 * "Add payments to calendar" (under the result) puts the loan's payments on the calendar and calls
 * onPaymentsAdded(); the result is then replaced by a confirmation until the inputs change or Calculate is pressed.
 * The pop-up is drawn on document.body, outside the page the parent makes inert, and onPopupChange(open)
 * tells the parent when it opens and closes so the parent can make the rest of its page inert too.
 */
function LoanEstimatorPage({ me, onSessionExpired, onPaymentsAdded, onPopupChange }) {
  const ids = useId();
  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [result, setResult] = useState(null); // the estimate, or null
  const [requestError, setRequestError] = useState('');
  const [adding, setAdding] = useState(null); // the loan and payment for the open pop-up, or null
  const [confirmation, setConfirmation] = useState(''); // shown in place of the result after payments are added
  const confirmationRef = useRef(null);
  const requestRef = useRef(null); // the cleaned inputs of the latest request
  const resultInputsRef = useRef(null); // the cleaned inputs the shown result was calculated from
  const requestIdRef = useRef(0); // an answer counts only if it belongs to the latest request
  const calculatingRef = useRef(false);
  const mountedRef = useRef(false); // answers that arrive after the page is gone (logged out) are ignored
  const fieldRefs = { amount: useRef(null), term: useRef(null), rate: useRef(null) };

  function update(fieldName, value) {
    setForm((current) => ({ ...current, [fieldName]: value }));
    requestIdRef.current += 1; // whatever is on its way was for the old inputs
    calculatingRef.current = false;
    resultInputsRef.current = null;
    setResult(null);
    setRequestError('');
    setConfirmation('');
  }

  // Opens or closes the pop-up and tells the parent in the same update, so the page behind is inert exactly while it is open.
  function setPopup(next) {
    setAdding(next);
    onPopupChange?.(next !== null);
  }

  function handlePaymentsAdded(plan) {
    setPopup(null); // closes the pop-up: it stays disabled after a save, so it must go
    requestIdRef.current += 1; // a recalculation still on its way must not bring the result back
    calculatingRef.current = false;
    resultInputsRef.current = null; // nothing shown, so a new `me` has nothing to recalculate
    setResult(null);
    setConfirmation(confirmationText(plan));
    onPaymentsAdded?.();
  }

  async function request(inputs) {
    const requestId = ++requestIdRef.current;
    calculatingRef.current = true;
    requestRef.current = inputs;
    setRequestError('');
    try {
      const estimate = await estimateLoan(inputs);
      if (!mountedRef.current || requestId !== requestIdRef.current) {
        return;
      }
      resultInputsRef.current = inputs;
      setResult(estimate);
    } catch (err) {
      if (!mountedRef.current || requestId !== requestIdRef.current) {
        return;
      }
      if (err instanceof ApiError && err.status === 401) {
        onSessionExpired();
        return;
      }
      resultInputsRef.current = null;
      setResult(null);
      setRequestError(err instanceof ApiError && err.status === 400 ? err.message : `Could not calculate: ${err.message}`);
    } finally {
      if (requestId === requestIdRef.current) {
        calculatingRef.current = false;
      }
    }
  }

  function handleSubmit(event) {
    event.preventDefault();
    if (calculatingRef.current) {
      return;
    }
    setConfirmation('');
    const amount = parseLoanAmount(form.amount);
    const term = parseLoanTerm(form.term);
    const rate = parseInterestRate(form.rate);
    const nextErrors = {};
    if (amount.error) nextErrors.amount = amount.error;
    if (term.error) nextErrors.term = term.error;
    if (rate.error) nextErrors.rate = rate.error;
    setErrors(nextErrors);
    const firstBad = ['amount', 'term', 'rate'].find((name) => nextErrors[name]);
    if (firstBad) {
      fieldRefs[firstBad].current?.focus();
      return;
    }
    request({ loanAmount: amount.value, termMonths: term.value, interestRate: rate.value });
  }

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // A refreshed /api/me (entry added, goal changed...) can change the answer: ask again, for the result
  // on screen or, if none is shown yet, for the request still on its way (its answer may predate the change).
  // The button that opened the pop-up is gone once the payments are added: focus moves to the confirmation that replaces the result.
  useEffect(() => {
    if (confirmation) {
      confirmationRef.current?.focus();
    }
  }, [confirmation]);

  const previousMe = useRef(me);
  useEffect(() => {
    if (previousMe.current === me) {
      return;
    }
    previousMe.current = me;
    const inputs = resultInputsRef.current ?? (calculatingRef.current ? requestRef.current : null);
    if (inputs) {
      request(inputs);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me]);

  const errorId = (name) => (errors[name] ? `${ids}-${name}-error` : undefined);
  const field = (name, label, props) => (
    <>
      <label htmlFor={`${ids}-${name}`}>{label}</label>
      <input
        id={`${ids}-${name}`}
        ref={fieldRefs[name]}
        type="text"
        autoComplete="off"
        value={form[name]}
        onChange={(e) => update(name, e.target.value)}
        aria-invalid={Boolean(errors[name])}
        aria-describedby={errorId(name)}
        {...props}
      />
      {errors[name] && (
        <p className="loan-field-error" id={errorId(name)}>
          {errors[name]}
        </p>
      )}
    </>
  );

  return (
    <section className="loan-estimator">
      <h2>Personal Loan Estimator</h2>
      <form className="loan-form" onSubmit={handleSubmit} noValidate>
        {field('amount', 'Loan amount ($)', { inputMode: 'decimal', placeholder: '5000.00' })}
        {field('term', 'Loan term (months)', { inputMode: 'numeric', placeholder: '36' })}
        {field('rate', 'Interest rate (% per year)', { inputMode: 'decimal', placeholder: '7.5' })}
        <button type="submit" className="loan-calculate">
          Calculate
        </button>
      </form>

      {/* The alert and the confirmation announce themselves; inside the polite region below some screen readers would read them twice. */}
      {requestError && (
        <p className="loan-request-error" role="alert">
          {requestError}
        </p>
      )}
      <div className="loan-result" aria-live="polite">
        {result && (
          <>
            <dl className="loan-figures">
              <dt>Monthly payment</dt>
              <dd>{formatMoney(result.monthlyPayment)}</dd>
              <dt>This month's savings</dt>
              <dd>{formatMoney(result.monthlySavings)}</dd>
              <dt>Savings after the payment</dt>
              <dd>{formatMoney(result.savingsAfterPayment)}</dd>
              {result.savingsGoal !== null && (
                <>
                  <dt>Savings goal</dt>
                  <dd>{formatMoney(result.savingsGoal)} a month</dd>
                </>
              )}
            </dl>
            <p className={`loan-message loan-message-${result.adviceLevel === 'GOOD' ? 'good' : 'warning'}`}>
              {result.message}
            </p>
            <button
              type="button"
              className="loan-add-payments"
              onClick={() => setPopup({ loan: resultInputsRef.current, monthlyPayment: result.monthlyPayment })}
            >
              Add payments to calendar
            </button>
          </>
        )}
      </div>
      {confirmation && (
        <p className="loan-confirmation" role="status" tabIndex={-1} ref={confirmationRef}>
          {confirmation}
        </p>
      )}
      {adding &&
        createPortal(
          <LoanPaymentsDialog
            loan={adding.loan}
            monthlyPayment={adding.monthlyPayment}
            onAdded={handlePaymentsAdded}
            onClose={() => setPopup(null)}
            onSessionExpired={onSessionExpired}
          />,
          document.body
        )}
    </section>
  );
}

export default LoanEstimatorPage;
