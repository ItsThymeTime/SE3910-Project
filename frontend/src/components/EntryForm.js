import { createRef, useId, useRef } from 'react';
import { dateKeyError } from '../utils/calendarDates';
import { FIELD_ORDER } from '../utils/entryForm';
import { REPEAT_KINDS } from '../utils/repeats';
import './EntryForm.css';

/** Tick boxes for "Monthly on day(s)": [value, label]. */
const MONTH_DAYS = [
  ...Array.from({ length: 31 }, (_, i) => [String(i + 1), String(i + 1)]),
  ['LAST', 'Last day'],
];

/** Tick boxes for "Monthly on weekday(s)": [value, label]. */
const WEEK_ORDINALS = [
  ['1', '1st'],
  ['2', '2nd'],
  ['3', '3rd'],
  ['4', '4th'],
  ['LAST', 'Last'],
];

const WEEKDAYS = [
  ['MONDAY', 'Monday'],
  ['TUESDAY', 'Tuesday'],
  ['WEDNESDAY', 'Wednesday'],
  ['THURSDAY', 'Thursday'],
  ['FRIDAY', 'Friday'],
  ['SATURDAY', 'Saturday'],
  ['SUNDAY', 'Sunday'],
];

/** One ref per field that can have an error (see FIELD_ORDER), for moving focus to the first problem. */
export function useEntryFormRefs() {
  const refs = useRef(null);
  if (refs.current === null) {
    refs.current = Object.fromEntries(FIELD_ORDER.map((fieldName) => [fieldName, createRef()]));
  }
  return refs.current;
}

/** The values ticked after toggling value, in the options' order (so 1, 15, LAST stays sorted). */
function toggled(options, chosen, value) {
  const next = chosen.includes(value) ? chosen.filter((v) => v !== value) : [...chosen, value];
  return options.map(([optionValue]) => optionValue).filter((optionValue) => next.includes(optionValue));
}

/**
 * The fields of the add and edit pop-ups (the parent supplies the <form> and its buttons).
 * form: the state described in utils/entryForm; errors: validateEntry's errors (shown under each field);
 * onChange(fieldName, value): called once per field that changes, so the parent must apply each call
 * on top of the last (setForm((current) => ...)). locks: { type, planned, repeat } grey out those groups.
 * refs: from useEntryFormRefs. note: an optional line shown under the fields.
 */
function EntryForm({ form, errors, onChange, locks = {}, refs, note }) {
  const ids = useId();
  const repeats = form.repeatKind !== 'NONE';

  /** Choosing a repeat makes the entry planned; going back to "Does not repeat" clears Ends. */
  function chooseRepeat(kind) {
    onChange('repeatKind', kind);
    if (kind === 'NONE') {
      onChange('ends', null);
      onChange('endDate', '');
      return;
    }
    onChange('planned', true);
    if (kind === 'MONTHLY_DAYS' && form.monthDays.length === 0 && !dateKeyError(form.date)) {
      onChange('monthDays', [String(Number(form.date.slice(8)))]);
    }
  }

  const errorId = (fieldName) => (errors[fieldName] ? `${ids}-${fieldName}-error` : undefined);
  const describedBy = (...describers) => describers.filter(Boolean).join(' ') || undefined;
  const fieldError = (fieldName) =>
    errors[fieldName] && (
      <p className="field-error" id={errorId(fieldName)}>
        {errors[fieldName]}
      </p>
    );

  /** A fieldset of tick boxes for one array field; the first box takes the field's ref. */
  const tickBoxes = (fieldName, legend, options, className, noteId) => (
    <fieldset
      className={`entry-ticks ${className}`}
      aria-describedby={describedBy(noteId, errorId(fieldName))}
      disabled={locks.repeat}
    >
      <legend>{legend}</legend>
      {options.map(([value, label], index) => (
        <label className="add-choice" key={value}>
          <input
            type="checkbox"
            ref={index === 0 ? refs[fieldName] : undefined}
            checked={form[fieldName].includes(value)}
            onChange={() => onChange(fieldName, toggled(options, form[fieldName], value))}
          />
          {label}
        </label>
      ))}
    </fieldset>
  );

  return (
    <>
      <label htmlFor={`${ids}-amount`}>Amount ($)</label>
      <input
        id={`${ids}-amount`}
        ref={refs.amount}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        placeholder="0.00"
        value={form.amount}
        onChange={(e) => onChange('amount', e.target.value)}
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
        onChange={(e) => onChange('description', e.target.value)}
      />

      <label htmlFor={`${ids}-date`}>Date</label>
      <input
        id={`${ids}-date`}
        ref={refs.date}
        type="date"
        min="2000-01-01"
        max="2100-12-31"
        value={form.date}
        onChange={(e) => onChange('date', e.target.value)}
        aria-invalid={Boolean(errors.date)}
        aria-describedby={errorId('date')}
      />
      {fieldError('date')}

      <fieldset aria-describedby={errorId('type')} disabled={locks.type}>
        <legend>Type</legend>
        <label className="add-choice">
          <input
            type="radio"
            name={`${ids}-type`}
            ref={refs.type}
            checked={form.type === 'INCOME'}
            onChange={() => onChange('type', 'INCOME')}
          />
          Income
        </label>
        <label className="add-choice">
          <input
            type="radio"
            name={`${ids}-type`}
            checked={form.type === 'EXPENSE'}
            onChange={() => onChange('type', 'EXPENSE')}
          />
          Expense
        </label>
      </fieldset>
      {fieldError('type')}

      <fieldset
        aria-describedby={describedBy(repeats && `${ids}-planned-note`, errorId('planned'))}
        disabled={locks.planned}
      >
        <legend>Timing</legend>
        <label className="add-choice">
          <input
            type="radio"
            name={`${ids}-timing`}
            ref={refs.planned}
            checked={form.planned === true}
            onChange={() => onChange('planned', true)}
          />
          Planned
        </label>
        <label className="add-choice">
          <input
            type="radio"
            name={`${ids}-timing`}
            checked={form.planned === false}
            onChange={() => onChange('planned', false)}
            disabled={repeats}
          />
          Unplanned
        </label>
      </fieldset>
      {repeats && (
        <p className="entry-note" id={`${ids}-planned-note`}>
          Repeats are always planned.
        </p>
      )}
      {fieldError('planned')}

      <label htmlFor={`${ids}-repeat`}>Repeat</label>
      <select
        id={`${ids}-repeat`}
        value={form.repeatKind}
        onChange={(e) => chooseRepeat(e.target.value)}
        disabled={locks.repeat}
      >
        {REPEAT_KINDS.map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>

      {form.repeatKind === 'EVERY_N_WEEKS' && (
        <>
          <div className="entry-weeks">
            <span>Every</span>
            <input
              id={`${ids}-intervalWeeks`}
              ref={refs.intervalWeeks}
              type="number"
              min="1"
              max="52"
              step="1"
              aria-label="Number of weeks"
              value={form.intervalWeeks}
              onChange={(e) => onChange('intervalWeeks', e.target.value)}
              disabled={locks.repeat}
              aria-invalid={Boolean(errors.intervalWeeks)}
              aria-describedby={errorId('intervalWeeks')}
            />
            <span>weeks</span>
          </div>
          {fieldError('intervalWeeks')}
        </>
      )}

      {form.repeatKind === 'MONTHLY_DAYS' && (
        <>
          {tickBoxes('monthDays', 'Days of the month', MONTH_DAYS, 'entry-days', `${ids}-days-note`)}
          <p className="entry-note" id={`${ids}-days-note`}>
            Months without a chosen day skip it. Use Last day for the end of every month.
          </p>
          {fieldError('monthDays')}
        </>
      )}

      {form.repeatKind === 'MONTHLY_WEEKDAYS' && (
        <>
          <label htmlFor={`${ids}-weekday`}>Weekday</label>
          <select
            id={`${ids}-weekday`}
            ref={refs.weekday}
            value={form.weekday}
            onChange={(e) => onChange('weekday', e.target.value)}
            disabled={locks.repeat}
            aria-invalid={Boolean(errors.weekday)}
            aria-describedby={errorId('weekday')}
          >
            <option value="">Choose a weekday…</option>
            {WEEKDAYS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          {fieldError('weekday')}
          {tickBoxes('weekOrdinals', 'Weeks of the month', WEEK_ORDINALS, 'entry-ordinals')}
          {fieldError('weekOrdinals')}
        </>
      )}

      <fieldset
        className="entry-ends"
        aria-describedby={errorId('ends')}
        disabled={!repeats || locks.repeat}
      >
        <legend>Ends</legend>
        <label className="add-choice">
          <input
            type="radio"
            name={`${ids}-ends`}
            ref={refs.ends}
            checked={form.ends === 'NEVER'}
            onChange={() => onChange('ends', 'NEVER')}
          />
          No end date
        </label>
        <label className="add-choice">
          <input
            type="radio"
            name={`${ids}-ends`}
            checked={form.ends === 'ON_DATE'}
            onChange={() => onChange('ends', 'ON_DATE')}
          />
          Until
        </label>
        <input
          id={`${ids}-endDate`}
          ref={refs.endDate}
          type="date"
          min="2000-01-01"
          max="2100-12-31"
          aria-label="End date"
          value={form.endDate}
          onChange={(e) => onChange('endDate', e.target.value)}
          disabled={form.ends !== 'ON_DATE'}
          aria-invalid={Boolean(errors.endDate)}
          aria-describedby={errorId('endDate')}
        />
      </fieldset>
      {fieldError('ends')}
      {fieldError('endDate')}

      {note && <p className="entry-note">{note}</p>}
    </>
  );
}

export default EntryForm;
