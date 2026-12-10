import { useEffect, useRef, useState } from 'react';
import Modal from './Modal';
import EntryForm, { useEntryFormRefs } from './EntryForm';
import EntryCheckSummary from './EntryCheckSummary';
import { EntryPicker, EntryScopeChoices } from './EntryPicker';
import { entryName, signedAmount } from './EntrySummary';
import { editAdjustment } from '../services/adjustmentService';
import { ApiError } from '../services/apiClient';
import { formatShortDate } from '../utils/calendarDates';
import {
  balanceChange,
  firstProblemField,
  NO_REPEAT,
  repeatTiming,
  toRequestBody,
  validateEntry,
} from '../utils/entryForm';
import { repeatPhrase } from '../utils/repeats';
import './AddAdjustmentDialog.css';

const ONE_NOTE = "Changes only this entry. To change the repeat, choose 'Edit this and all future entries'.";

/** The form's repeat fields filled in from a series ({ kind, intervalWeeks, monthDays, ..., endDate }). */
function seriesFields(repeat) {
  return {
    repeatKind: repeat.kind,
    intervalWeeks: repeat.intervalWeeks == null ? '' : String(repeat.intervalWeeks),
    monthDays: repeat.monthDays ?? [],
    weekday: repeat.weekday ?? '',
    weekOrdinals: repeat.weekOrdinals ?? [],
    ends: repeat.endDate ? 'ON_DATE' : 'NEVER',
    endDate: repeat.endDate ?? '',
  };
}

/**
 * The form filled in with an entry's values. A copy shows its series' repeat (greyed out for 'ONE');
 * 'FUTURE' starts on the copy's scheduled date, as the server counts "this and all future" from there.
 */
function formFor(entry, mode) {
  return {
    amount: entry.amount,
    description: entry.description ?? '',
    date: mode === 'FUTURE' ? entry.repeat.scheduledDate : entry.date,
    type: entry.type,
    planned: entry.planned,
    ...(entry.repeat ? seriesFields(entry.repeat) : NO_REPEAT),
  };
}

/** The form as it is checked and sent: "only this entry" can't change the repeat, so it isn't checked or sent. */
function formToSend(form, mode) {
  return mode === 'ONE' ? { ...form, ...NO_REPEAT } : form;
}

/** The check step's sentence: what the edit does to this entry and, for a repeat, to the others. */
function effectSentence(mode, form, amount, scheduledDate) {
  const repeats = mode !== 'ONE' && form.repeatKind !== 'NONE';
  if (mode === 'FUTURE') {
    const replaced = `Entries of this repeat from ${formatShortDate(scheduledDate)} on are replaced`;
    return repeats
      ? `${replaced}. Earlier ones stay. From then on it will ${balanceChange(form, amount)} ${repeatTiming(form)}.`
      : `${replaced} by this one entry. Earlier ones stay.`;
  }
  return repeats
    ? `This entry becomes a repeat: it will ${balanceChange(form, amount)} ${repeatTiming(form)}.`
    : 'Only this entry changes.';
}

/**
 * Edits one of a day's entries, in one pop-up with up to five steps:
 *   1. "Edit an entry" (pick): choose the entry, as in the delete pop-up, then Next.
 *      Cancel (or ×, Esc, a click outside) calls onBack: the page reopens the day's pop-up.
 *   2. "This entry repeats" (only for a copy of a repeat): edit only this entry ('ONE') or this and all
 *      future ones ('FUTURE'). Cancel goes back to step 1 with the same entry still chosen.
 *   3. "Edit entry": the add pop-up's form, filled in with the entry's values. For 'ONE' the type, timing
 *      and repeat are greyed out; for the starting balance the type is. Cancel goes back one step.
 *   4. "Check your changes": the new values, a Before row and what the edit does. Continue editing goes
 *      back to the form with what was typed; Confirm saves. Nothing can leave this step while saving.
 *   5. "Entry updated" / "Repeat updated" ('FUTURE'): OK (or ×, Esc, a click outside) calls onDone.
 *
 * A single entry is always sent with scope 'ONE' (the server ignores the scope for it).
 * adjustments is the day's live list from the page. Steps 2 to 5 work from their own copy of the chosen
 * entry, so a reload can't change what is being edited. After a 404 onEntryMissing lets the page reload,
 * and step 1 says what happened; a 401 calls onSessionExpired.
 */
function EditAdjustmentDialog({ dateKey, adjustments, onEdited, onEntryMissing, onBack, onDone, onSessionExpired }) {
  const [step, setStep] = useState('pick'); // 'pick' | 'scope' | 'form' | 'check' | 'done'
  const [mode, setMode] = useState('SINGLE'); // 'SINGLE' (not a repeat) | 'ONE' | 'FUTURE' (a copy)
  const [chosenId, setChosenId] = useState(null);
  const [pending, setPending] = useState(null); // copy of the entry being edited (steps 2 to 5)
  const [form, setForm] = useState(null);
  const [errors, setErrors] = useState({});
  const [cleanAmount, setCleanAmount] = useState(null);
  const [updatedName, setUpdatedName] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [showMissing, setShowMissing] = useState(false);
  const savingRef = useRef(false); // blocks a second Confirm before React re-renders the disabled button

  const refs = useEntryFormRefs();
  const selectRef = useRef(null);
  const scopeRef = useRef(null);
  const confirmRef = useRef(null);
  const okRef = useRef(null);
  const firstRender = useRef(true);

  // A chosen entry that has left the list (e.g. after a reload) no longer counts as chosen.
  const chosen = adjustments.find((adjustment) => adjustment.id === chosenId) ?? null;

  // Step changes move focus to the step's main control. (On first open, Modal focuses the drop-down.)
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    const target = { pick: selectRef, scope: scopeRef, form: refs.amount, check: confirmRef, done: okRef }[step];
    target.current?.focus();
  }, [step, refs]);

  function choose(id) {
    setChosenId(id);
    setShowMissing(false);
  }

  function toForm(entry, nextMode) {
    setMode(nextMode);
    setForm(formFor(entry, nextMode));
    setErrors({});
    setStep('form');
  }

  function next() {
    setPending(chosen);
    if (chosen.repeat) {
      setStep('scope');
    } else {
      toForm(chosen, 'SINGLE');
    }
  }

  function update(fieldName, value) {
    setForm((current) => ({ ...current, [fieldName]: value }));
  }

  function backFromForm() {
    setStep(mode === 'SINGLE' ? 'pick' : 'scope');
  }

  function handleSubmit(event) {
    event.preventDefault();
    const result = validateEntry(formToSend(form, mode));
    setErrors(result.errors);
    const firstProblem = firstProblemField(result.errors);
    if (firstProblem) {
      refs[firstProblem].current?.focus();
      return;
    }
    setCleanAmount(result.amount);
    setSaveError('');
    setStep('check');
  }

  function backToForm() {
    if (savingRef.current) {
      return;
    }
    setStep('form');
  }

  async function handleConfirm() {
    if (savingRef.current) {
      return;
    }
    savingRef.current = true;
    setIsSaving(true);
    setSaveError('');
    const body = toRequestBody(formToSend(form, mode), cleanAmount);
    try {
      const saved = await editAdjustment(pending.id, mode === 'FUTURE' ? 'FUTURE' : 'ONE', body);
      setUpdatedName(entryName(body));
      setStep('done');
      onEdited(saved);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onSessionExpired(); // the session ended while the pop-up was open: back to login
      } else if (err instanceof ApiError && err.status === 404) {
        setChosenId(null);
        setShowMissing(true);
        setStep('pick');
        onEntryMissing();
      } else {
        setSaveError(err.message); // e.g. the server's "Start after …" for a FUTURE edit
      }
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  }

  if (step === 'done') {
    return (
      <Modal title={mode === 'FUTURE' ? 'Repeat updated' : 'Entry updated'} onClose={onDone}>
        <p className="delete-done">
          <strong>{updatedName}</strong> was updated.
        </p>
        <div className="modal-actions">
          <button type="button" className="modal-button" onClick={onDone} ref={okRef}>
            OK
          </button>
        </div>
      </Modal>
    );
  }

  if (step === 'check') {
    const before = `${entryName(pending)}, ${signedAmount(pending)}, ${formatShortDate(pending.date)}`;
    const extraRows =
      mode === 'ONE' ? [['Part of', `Repeats ${repeatPhrase(pending.repeat)}`], ['Before', before]] : [['Before', before]];
    return (
      <Modal title="Check your changes" onClose={backToForm}>
        <EntryCheckSummary form={form} amount={cleanAmount} showRepeat={mode !== 'ONE'} extraRows={extraRows} />
        <p className="add-summary-effect">{effectSentence(mode, form, cleanAmount, pending.repeat?.scheduledDate)}</p>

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

  if (step === 'form') {
    const locks = { type: mode === 'ONE' || Boolean(pending.startingBalance), planned: mode === 'ONE', repeat: mode === 'ONE' };
    return (
      <Modal title="Edit entry" onClose={backFromForm}>
        <form className="add-form" onSubmit={handleSubmit} noValidate>
          <EntryForm
            form={form}
            errors={errors}
            onChange={update}
            locks={locks}
            refs={refs}
            note={mode === 'ONE' ? ONE_NOTE : undefined}
          />

          <div className="modal-actions">
            <button type="button" className="modal-link" onClick={backFromForm}>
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

  if (step === 'scope') {
    return (
      <Modal title="This entry repeats" onClose={() => setStep('pick')}>
        <EntryScopeChoices
          verb="Edit"
          entry={pending}
          onChoose={(scope) => toForm(pending, scope)}
          firstChoiceRef={scopeRef}
        />
        <div className="modal-actions">
          <button type="button" className="modal-link" onClick={() => setStep('pick')}>
            Cancel
          </button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title="Edit an entry" onClose={onBack}>
      <EntryPicker
        dateKey={dateKey}
        adjustments={adjustments}
        chosen={chosen}
        onChoose={choose}
        showMissing={showMissing}
        selectRef={selectRef}
      />
      <div className="modal-actions">
        <button type="button" className="modal-link" onClick={onBack}>
          Cancel
        </button>
        {adjustments.length > 0 && (
          <button type="button" className="modal-button" onClick={next} disabled={!chosen}>
            Next
          </button>
        )}
      </div>
    </Modal>
  );
}

export default EditAdjustmentDialog;
