import { useId } from 'react';
import EntrySummary, { entryName, entryType, signedAmount } from './EntrySummary';
import { formatLongDate } from '../utils/calendarDates';
import './DayDetailsDialog.css';
import './DeleteAdjustmentDialog.css';

// The steps the edit and delete pop-ups share. They render only the step's body: each pop-up keeps a
// single Modal for all its steps (so focus returns to the right place when it closes) and adds the buttons.

export const MISSING_MESSAGE = 'This entry no longer exists. It may have been deleted already.';

/**
 * Step 1: choose one of a day's entries from a drop-down (nothing chosen at first) and see its summary.
 * chosen: the chosen entry or null; onChoose(id) when the drop-down changes. showMissing adds the
 * "no longer exists" alert at the top. selectRef lets the parent focus the drop-down when it comes back.
 */
export function EntryPicker({ dateKey, adjustments, chosen, onChoose, showMissing, selectRef }) {
  const selectId = useId();
  return (
    <>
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
          <select
            id={selectId}
            value={chosen ? String(chosen.id) : ''}
            onChange={(event) => onChoose(Number(event.target.value))}
            ref={selectRef}
            data-autofocus
          >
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
    </>
  );
}

/**
 * "This entry repeats" (only for a copy of a repeat): the entry's summary and a choice between only
 * this entry and this and all future ones. verb is "Edit" or "Delete"; onChoose('ONE' | 'FUTURE').
 * firstChoiceRef is on "… only this entry".
 */
export function EntryScopeChoices({ verb, entry, onChoose, firstChoiceRef }) {
  return (
    <>
      <EntrySummary adjustment={entry} />
      <div className="delete-scope-choices">
        <button type="button" className="modal-button" onClick={() => onChoose('ONE')} ref={firstChoiceRef}>
          {verb} only this entry
        </button>
        <button type="button" className="modal-button" onClick={() => onChoose('FUTURE')}>
          {verb} this and all future entries
        </button>
      </div>
    </>
  );
}
