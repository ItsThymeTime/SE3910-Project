import { Fragment } from 'react';
import Marker from './Marker';
import { formatLongDate, formatMoney, formatShortDate, markerKind } from '../utils/calendarDates';
import { repeatRule } from '../utils/entryForm';
import { describeRepeat, repeatDates } from '../utils/repeats';
import './EntryForm.css';

/**
 * The "Check your entry" list of a valid form: Amount, Type, Timing, Date and Description, plus
 * Repeats and First dates for a repeat. amount is validateEntry's cleaned amount.
 * extraRows: optional [term, detail] pairs added at the end. showRepeat={false} leaves out Repeats
 * and First dates even for a repeat (the edit pop-up's "only this entry", which can't change them).
 */
function EntryCheckSummary({ form, amount, extraRows = [], showRepeat = true }) {
  const description = form.description.trim();
  const rule = showRepeat && form.repeatKind !== 'NONE' ? repeatRule(form) : null;

  return (
    <dl className="add-summary">
      <dt>Amount</dt>
      <dd>{formatMoney(amount)}</dd>
      <dt>Type</dt>
      <dd className="add-summary-type">
        <Marker kind={markerKind({ type: form.type, planned: form.planned })} />
        {form.type === 'INCOME' ? 'Income' : 'Expense'}
      </dd>
      <dt>Timing</dt>
      <dd>{form.planned ? 'Planned' : 'Unplanned'}</dd>
      <dt>Date</dt>
      <dd>{formatLongDate(form.date)}</dd>
      <dt>Description</dt>
      <dd>{description || 'None'}</dd>
      {rule && (
        <>
          <dt>Repeats</dt>
          <dd>{describeRepeat(rule)}</dd>
          <dt>First dates</dt>
          <dd>
            <ul className="entry-first-dates">
              {repeatDates(rule, 3).map((key) => (
                <li key={key}>{formatShortDate(key)}</li>
              ))}
            </ul>
          </dd>
        </>
      )}
      {extraRows.map(([term, detail]) => (
        <Fragment key={term}>
          <dt>{term}</dt>
          <dd>{detail}</dd>
        </Fragment>
      ))}
    </dl>
  );
}

export default EntryCheckSummary;
