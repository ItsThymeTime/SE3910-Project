// The add and edit pop-ups' shared form: its state, its checks and the body it sends.
//
// Form state: { amount, description, date, type, planned, ...NO_REPEAT }, all as typed or chosen.
// The repeat fields hold every kind's values at once, so switching kinds never loses what was typed;
// only the chosen kind's are checked and sent.

import { dateKeyError, formatMoney, formatShortDate, parseAmountInput } from './calendarDates';
import { parseIntervalWeeks, repeatDates, repeatPhrase } from './repeats';

/** The repeat fields of a form that does not repeat. ends is null | 'NEVER' | 'ON_DATE'. */
export const NO_REPEAT = {
  repeatKind: 'NONE',
  intervalWeeks: '',
  monthDays: [],
  weekday: '',
  weekOrdinals: [],
  ends: null,
  endDate: '',
};

/** The fields that can have an error, in screen order (focus goes to the first with a problem). */
export const FIELD_ORDER = [
  'amount',
  'date',
  'type',
  'planned',
  'intervalWeeks',
  'monthDays',
  'weekday',
  'weekOrdinals',
  'ends',
  'endDate',
];

/** The repeat part of the request body: null for 'NONE', otherwise only the chosen kind's fields. */
function toRepeat(form) {
  const kind = form.repeatKind;
  if (kind === 'NONE') {
    return null;
  }
  return {
    kind,
    intervalWeeks: kind === 'EVERY_N_WEEKS' ? parseIntervalWeeks(form.intervalWeeks).value : null,
    monthDays: kind === 'MONTHLY_DAYS' ? form.monthDays : null,
    weekday: kind === 'MONTHLY_WEEKDAYS' ? form.weekday : null,
    weekOrdinals: kind === 'MONTHLY_WEEKDAYS' ? form.weekOrdinals : null,
    ends: form.ends,
    endDate: form.ends === 'ON_DATE' ? form.endDate : null,
  };
}

/**
 * The form's repeat as a rule for repeatDates and describeRepeat, starting on the form's date.
 * Only call it for a repeat that passed validateEntry.
 */
export function repeatRule(form) {
  return { ...toRepeat(form), startDate: form.date };
}

/** For the pop-ups' effect sentences: "add $50.00 to your balance" / "subtract $50.00 from your balance". */
export function balanceChange(form, amount) {
  const money = formatMoney(amount);
  return form.type === 'INCOME' ? `add ${money} to your balance` : `subtract ${money} from your balance`;
}

/** For the pop-ups' effect sentences: "every 2 weeks, starting December 4, 2026". Only for a valid repeat. */
export function repeatTiming(form) {
  const rule = repeatRule(form);
  return `${repeatPhrase(rule)}, starting ${formatShortDate(repeatDates(rule, 1)[0])}`;
}

/** Checks the repeat fields (only called when a repeat is chosen), adding the server's messages to errors. */
function validateRepeat(form, errors) {
  const kind = form.repeatKind;
  if (kind === 'EVERY_N_WEEKS') {
    const weeks = parseIntervalWeeks(form.intervalWeeks);
    if (weeks.error) {
      errors.intervalWeeks = weeks.error;
    }
  }
  if (kind === 'MONTHLY_DAYS' && form.monthDays.length === 0) {
    errors.monthDays = 'Choose at least one day';
  }
  if (kind === 'MONTHLY_WEEKDAYS') {
    if (!form.weekday) {
      errors.weekday = 'Choose a weekday';
    }
    if (form.weekOrdinals.length === 0) {
      errors.weekOrdinals = 'Choose at least one week';
    }
  }

  if (form.ends === null) {
    errors.ends = 'Choose when it ends';
  } else if (form.ends === 'ON_DATE') {
    const endError = dateKeyError(form.endDate);
    if (endError) {
      errors.endDate = endError === 'Enter a date' ? 'Enter an end date' : endError;
    } else if (!errors.date && form.endDate < form.date) {
      errors.endDate = "The end date can't be before the start date";
    }
  }

  // Only a complete, valid rule can be worked out.
  const ruleIsComplete = ['date', 'intervalWeeks', 'monthDays', 'weekday', 'weekOrdinals', 'ends', 'endDate'].every(
    (fieldName) => !errors[fieldName]
  );
  if (ruleIsComplete && repeatDates(repeatRule(form), 1).length === 0) {
    errors.endDate = 'This repeat has no dates before its end date';
  }
}

/** Checks every field at once. Returns { errors, amount } where amount is the cleaned value when valid. */
export function validateEntry(form) {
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
  if (form.repeatKind !== 'NONE') {
    validateRepeat(form, errors);
  }
  return { errors, amount: parsedAmount.value };
}

/** The first field (in screen order) with an error, or undefined when there are none. */
export function firstProblemField(errors) {
  return FIELD_ORDER.find((fieldName) => errors[fieldName]);
}

/** The POST/PUT body for a valid form; amount is validateEntry's cleaned amount. */
export function toRequestBody(form, amount) {
  return {
    date: form.date,
    amount,
    type: form.type,
    planned: form.planned,
    description: form.description.trim() || null,
    repeat: toRepeat(form),
  };
}
