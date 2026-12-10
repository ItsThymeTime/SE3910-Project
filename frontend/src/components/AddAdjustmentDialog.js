import { useEffect, useRef, useState } from 'react';
import Modal from './Modal';
import EntryForm, { useEntryFormRefs } from './EntryForm';
import EntryCheckSummary from './EntryCheckSummary';
import { formatMoney, formatShortDate } from '../utils/calendarDates';
import { firstProblemField, NO_REPEAT, repeatRule, toRequestBody, validateEntry } from '../utils/entryForm';
import { repeatDates, repeatPhrase } from '../utils/repeats';
import { addAdjustment } from '../services/adjustmentService';
import { ApiError } from '../services/apiClient';
import './AddAdjustmentDialog.css';

/** "This will add $50.00 to your balance now." / "... every 2 weeks, starting December 4, 2026." */
function effectSentence(form, amount, todayKey) {
  const money = formatMoney(amount);
  let when;
  if (form.repeatKind !== 'NONE') {
    const rule = repeatRule(form);
    when = `${repeatPhrase(rule)}, starting ${formatShortDate(repeatDates(rule, 1)[0])}`;
  } else {
    when = form.date > todayKey ? `on ${formatShortDate(form.date)}` : 'now';
  }
  return form.type === 'INCOME'
    ? `This will add ${money} to your balance ${when}.`
    : `This will subtract ${money} from your balance ${when}.`;
}

/**
 * Adds one income or expense, or a repeat of them, in two steps inside one pop-up:
 *   1. "Add income or expense": the form (nothing pre-chosen except the date).
 *   2. "Check your entry": a summary with Confirm and Continue editing.
 * The typed values live here for the pop-up's whole life, so going back never loses them.
 * Step 1's Cancel / × / Esc / outside click call onClose. On step 2 they go back to step 1,
 * and while a save is running they do nothing.
 */
function AddAdjustmentDialog({ initialDate, todayKey, onSaved, onClose, onSessionExpired }) {
  const [form, setForm] = useState({
    amount: '',
    description: '',
    date: initialDate,
    type: null,
    planned: null,
    ...NO_REPEAT,
  });
  const [step, setStep] = useState('edit');
  const [errors, setErrors] = useState({});
  const [cleanAmount, setCleanAmount] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const savingRef = useRef(false); // blocks a second Confirm before React re-renders the disabled button

  const refs = useEntryFormRefs();
  const confirmRef = useRef(null);
  const firstRender = useRef(true);

  // Step changes move focus: to Confirm on the summary, back to Amount on the form.
  // (On first open, Modal already puts the cursor in Amount.)
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    (step === 'confirm' ? confirmRef : refs.amount).current?.focus();
  }, [step, refs]);

  function update(fieldName, value) {
    setForm((current) => ({ ...current, [fieldName]: value }));
  }

  function handleSubmit(event) {
    event.preventDefault();
    const result = validateEntry(form);
    setErrors(result.errors);
    const firstProblem = firstProblemField(result.errors);
    if (firstProblem) {
      refs[firstProblem].current?.focus();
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
      const saved = await addAdjustment(toRequestBody(form, cleanAmount));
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
    return (
      <Modal title="Check your entry" onClose={backToForm}>
        <EntryCheckSummary form={form} amount={cleanAmount} />
        <p className="add-summary-effect">{effectSentence(form, cleanAmount, todayKey)}</p>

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

  return (
    <Modal title="Add income or expense" onClose={onClose}>
      <form className="add-form" onSubmit={handleSubmit} noValidate>
        <EntryForm form={form} errors={errors} onChange={update} refs={refs} />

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
