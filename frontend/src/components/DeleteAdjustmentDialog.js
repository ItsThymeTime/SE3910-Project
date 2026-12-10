import { useEffect, useId, useRef, useState } from 'react';
import Modal from './Modal';
import EntrySummary, { entryName, entryType, signedAmount } from './EntrySummary';
import { deleteAdjustment } from '../services/adjustmentService';
import { ApiError } from '../services/apiClient';
import { formatLongDate, formatShortDate } from '../utils/calendarDates';
import './DayDetailsDialog.css';
import './DeleteAdjustmentDialog.css';

const CONFIRM_WORD = 'DELETE';
const MISSING_MESSAGE = 'This entry no longer exists. It may have been deleted already.';

/**
 * Deletes one of a day's entries, in one pop-up with up to four steps:
 *   1. "Delete an entry": choose the entry from a drop-down (nothing chosen at first) and see its summary.
 *      Cancel (or ×, Esc, a click outside) calls onBack: the page reopens the day's pop-up.
 *   1b. "This entry repeats" (only for a copy of a repeat): delete only this entry, or this and all future
 *      ones. Cancel (or ×, Esc, a click outside) goes back to step 1 with the same entry still chosen.
 *   2. "Confirm deletion": type DELETE exactly, then "Delete entry". Cancel goes back to step 1 with the
 *      same entry still chosen (for a copy: back to 1b). Nothing can leave this step while the delete is being sent.
 *   3. "Entry deleted": OK (or ×, Esc, a click outside) calls onDone: the page returns to the calendar.
 *
 * adjustments is the day's live list from the page, so it shrinks once the month reloads. Steps 2 and 3
 * work from their own copy of the chosen entry, so that can't change what is confirmed or reported.
 * After a 404 (already deleted, e.g. in another tab) onEntryMissing lets the page reload, and step 1
 * says what happened.
 */
function DeleteAdjustmentDialog({ dateKey, adjustments, onDeleted, onEntryMissing, onBack, onDone, onSessionExpired }) {
  const [step, setStep] = useState('pick'); // 'pick' | 'scope' | 'confirm' | 'done'
  const [scope, setScope] = useState('ONE'); // 'ONE' | 'FUTURE'
  const [chosenId, setChosenId] = useState(null);
  const [pending, setPending] = useState(null); // copy of the entry being confirmed (step 2)
  const [deleted, setDeleted] = useState(null); // copy of the entry that was deleted (step 3)
  const [typed, setTyped] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState('');
  const [showMissing, setShowMissing] = useState(false);
  const deletingRef = useRef(false); // blocks a second request before React re-renders the disabled button

  const selectId = useId();
  const boxId = useId();
  const selectRef = useRef(null);
  const boxRef = useRef(null);
  const okRef = useRef(null);
  const scopeRef = useRef(null);
  const firstRender = useRef(true);

  // A chosen entry that has left the list (e.g. after a reload) no longer counts as chosen.
  const chosen = adjustments.find((adjustment) => adjustment.id === chosenId) ?? null;

  // Step changes move focus to the step's main control. (On first open, Modal focuses the drop-down.)
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    const target = { pick: selectRef, scope: scopeRef, confirm: boxRef, done: okRef }[step];
    target.current?.focus();
  }, [step]);

  function choose(event) {
    setChosenId(Number(event.target.value));
    setShowMissing(false);
  }

  function toConfirm(chosenScope) {
    setScope(chosenScope);
    setTyped('');
    setError('');
    setStep('confirm');
  }

  function startDelete() {
    setPending(chosen);
    if (chosen.repeat) {
      setStep('scope');
    } else {
      toConfirm('ONE');
    }
  }

  function backFromConfirm() {
    if (deletingRef.current) {
      return;
    }
    setError('');
    setStep(pending.repeat ? 'scope' : 'pick');
  }

  function backToPick() {
    if (deletingRef.current) {
      return;
    }
    setError('');
    setStep('pick');
  }

  async function handleDelete(event) {
    event.preventDefault();
    if (typed !== CONFIRM_WORD || deletingRef.current) {
      return;
    }
    deletingRef.current = true;
    setIsDeleting(true);
    setError('');
    try {
      await deleteAdjustment(pending.id, scope);
      setDeleted(pending);
      setStep('done');
      onDeleted(pending);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onSessionExpired();
      } else if (err instanceof ApiError && err.status === 404) {
        setChosenId(null);
        setShowMissing(true);
        setStep('pick');
        onEntryMissing();
      } else {
        setError(err.message);
      }
    } finally {
      deletingRef.current = false;
      setIsDeleting(false);
    }
  }

  if (step === 'done' && scope === 'FUTURE') {
    return (
      <Modal title="Repeat stopped" onClose={onDone}>
        <p className="delete-done">
          <strong>{entryName(deleted)}</strong> ({signedAmount(deleted)}) on {formatShortDate(deleted.date)} and every later one were
          deleted.
        </p>
        <div className="modal-actions">
          <button type="button" className="modal-button" onClick={onDone} ref={okRef}>
            OK
          </button>
        </div>
      </Modal>
    );
  }

  if (step === 'done') {
    return (
      <Modal title="Entry deleted" onClose={onDone}>
        <p className="delete-done">
          <strong>{entryName(deleted)}</strong> ({signedAmount(deleted)}) on {formatLongDate(dateKey)} was deleted.
        </p>
        <div className="modal-actions">
          <button type="button" className="modal-button" onClick={onDone} ref={okRef}>
            OK
          </button>
        </div>
      </Modal>
    );
  }

  if (step === 'scope') {
    return (
      <Modal title="This entry repeats" onClose={backToPick}>
        <EntrySummary adjustment={pending} />
        <div className="delete-scope-choices">
          <button type="button" className="modal-button" onClick={() => toConfirm('ONE')} ref={scopeRef}>
            Delete only this entry
          </button>
          <button type="button" className="modal-button" onClick={() => toConfirm('FUTURE')}>
            Delete this and all future entries
          </button>
        </div>
        <div className="modal-actions">
          <button type="button" className="modal-link" onClick={backToPick}>
            Cancel
          </button>
        </div>
      </Modal>
    );
  }

  if (step === 'confirm') {
    return (
      <Modal title="Confirm deletion" onClose={backFromConfirm}>
        <form className="delete-form" onSubmit={handleDelete} noValidate>
          <EntrySummary adjustment={pending} />
          <p className="delete-warning">
            {scope === 'FUTURE'
              ? "This will delete this entry and every later one in this repeat. Earlier ones stay. This can't be undone."
              : "This can't be undone."}
          </p>
          <label htmlFor={boxId}>
            Type <strong>{CONFIRM_WORD}</strong> to confirm
          </label>
          <input
            id={boxId}
            type="text"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            autoCapitalize="characters"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            ref={boxRef}
          />
          {error && (
            <p className="delete-error" role="alert">
              {error}
            </p>
          )}
          <div className="modal-actions">
            <button type="button" className="modal-link" onClick={backFromConfirm} disabled={isDeleting}>
              Cancel
            </button>
            <button
              type="submit"
              className="modal-button delete-danger"
              disabled={typed !== CONFIRM_WORD || isDeleting}
            >
              {isDeleting ? 'Deleting…' : 'Delete entry'}
            </button>
          </div>
        </form>
      </Modal>
    );
  }

  return (
    <Modal title="Delete an entry" onClose={onBack}>
      {showMissing && (
        <p className="delete-error delete-missing" role="alert">
          {MISSING_MESSAGE}
        </p>
      )}
      {adjustments.length === 0 ? (
        <p className="day-details-empty">There are no entries left on this day.</p>
      ) : (
        <div className="delete-form">
          <p className="delete-intro">Entries on {formatLongDate(dateKey)}</p>
          <label htmlFor={selectId}>Entry</label>
          <select id={selectId} value={chosen ? String(chosen.id) : ''} onChange={choose} ref={selectRef} data-autofocus>
            <option value="" disabled={chosen !== null}>
              Choose an entry…
            </option>
            {adjustments.map((adjustment) => (
              <option key={adjustment.id} value={String(adjustment.id)}>
                {`${entryName(adjustment)} · ${entryType(adjustment)} · ${signedAmount(adjustment)}${adjustment.repeat ? ' · Repeats' : ''}`}
              </option>
            ))}
          </select>
          {chosen ? (
            <EntrySummary adjustment={chosen} />
          ) : (
            <p className="delete-no-choice">Choose an entry to see its details.</p>
          )}
        </div>
      )}
      <div className="modal-actions">
        <button type="button" className="modal-link" onClick={onBack}>
          Cancel
        </button>
        {adjustments.length > 0 && (
          <button type="button" className="modal-button" onClick={startDelete} disabled={!chosen}>
            Delete
          </button>
        )}
      </div>
    </Modal>
  );
}

export default DeleteAdjustmentDialog;
