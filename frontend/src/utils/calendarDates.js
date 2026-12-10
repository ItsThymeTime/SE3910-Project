// Small, pure helpers for the calendar: dates, money and the starting-balance input.
//
// Dates are passed around as "YYYY-MM-DD" keys (the same format the API uses) and always read as
// LOCAL dates. Never use new Date('2026-12-01'): JavaScript reads that as midnight UTC, which is
// still November 30 in US time zones.

/** Marker kinds in legend order: filled = planned, ring = unplanned; green = income, red = expense. */
export const MARKER_KINDS = ['planned-income', 'unplanned-income', 'planned-expense', 'unplanned-expense'];

const pad2 = (n) => String(n).padStart(2, '0');

export function toDateKey(date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function parseDateKey(key) {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day);
}

/**
 * The weeks of a month (month is 1-12), Sunday first. Each week has 7 cells:
 * { key: '2026-12-01', day: 1 } for days of the month, null for blanks before the 1st and after the last day.
 * Always returns 6 weeks; weeks after the last day are all blanks.
 */
export function buildMonthWeeks(year, month) {
  const leadingBlanks = new Date(year, month - 1, 1).getDay();
  const daysInMonth = new Date(year, month, 0).getDate();

  const cells = Array(leadingBlanks).fill(null);
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push({ key: `${year}-${pad2(month)}-${pad2(day)}`, day });
  }
  // Always 6 weeks (the most any month needs), so the calendar is the same height every month
  // and the month header doesn't jump when navigating.
  while (cells.length < 6 * 7) {
    cells.push(null);
  }

  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) {
    weeks.push(cells.slice(i, i + 7));
  }
  return weeks;
}

export function monthLabel(year, month) {
  return new Date(year, month - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

/** "2027-11" (a YearMonth from the API) -> "November 2027" */
export function formatYearMonth(yearMonth) {
  const [year, month] = yearMonth.split('-').map(Number);
  return monthLabel(year, month);
}

/** "December 15, 2026" (no weekday). */
export function formatShortDate(key) {
  return parseDateKey(key).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
}

export function formatLongDate(key) {
  return parseDateKey(key).toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

/** "1663.6" -> "$1,663.60", "-86.40" -> "-$86.40" */
export function formatMoney(amount) {
  return money.format(Number(amount));
}

export function markerKind(adjustment) {
  return `${adjustment.planned ? 'planned' : 'unplanned'}-${adjustment.type === 'INCOME' ? 'income' : 'expense'}`;
}

/** The distinct marker kinds present in a day's adjustments, in legend order (at most 4). */
export function markerKinds(adjustments) {
  const present = new Set(adjustments.map(markerKind));
  return MARKER_KINDS.filter((kind) => present.has(kind));
}

/** { '2026-12-01': [adjustment, ...], ... } */
export function groupByDate(adjustments) {
  const groups = {};
  adjustments.forEach((adjustment) => {
    (groups[adjustment.date] ??= []).push(adjustment);
  });
  return groups;
}

/**
 * Reads a typed money amount. Accepts commas and one leading "$".
 * Returns { value: '1500.00' } or { error: 'message to show' }.
 * zeroMessage words the "must be more than $0.00" error for the screen using it.
 * The largest amount is 9,999,999,999.99 (what the database column holds).
 */
export function parseAmountInput(text, { zeroMessage = 'Amount must be more than $0.00' } = {}) {
  let cleaned = text.trim();
  if (cleaned === '') {
    return { error: 'Enter an amount' };
  }
  if (cleaned.startsWith('$')) {
    cleaned = cleaned.slice(1);
  }
  cleaned = cleaned.replace(/,/g, '');

  const match = /^(\d+)(?:\.(\d+))?$/.exec(cleaned);
  if (!match) {
    return { error: 'Enter a number, like 1500 or 1500.00' };
  }
  const [, whole, fraction = ''] = match;
  if (fraction.length > 2) {
    return { error: 'Use at most 2 decimal places' };
  }
  if (/^0+$/.test(whole) && /^0*$/.test(fraction)) {
    return { error: zeroMessage };
  }
  const normalizedWhole = whole.replace(/^0+(?=\d)/, '');
  if (normalizedWhole.length > 10) {
    return { error: 'Amount is too large' };
  }
  return { value: `${normalizedWhole}.${fraction.padEnd(2, '0')}` };
}

const FIRST_ALLOWED_DATE = '2000-01-01';
const LAST_ALLOWED_DATE = '2100-12-31';

/**
 * Checks a date key from a date picker ("" when empty or half-typed).
 * Returns the message to show, or null when the date is a real day between 2000 and 2100.
 */
export function dateKeyError(key) {
  // Date pickers allow 4-6 digit years (e.g. a typo like 0202 or 20266), so accept those here and
  // let the range check below give the helpful message. new Date() isn't used: it maps years 0-99
  // to 1900-1999.
  const match = /^(\d{4,6})-(\d{2})-(\d{2})$/.exec(key);
  if (!match) {
    return 'Enter a date';
  }
  const [year, month, day] = match.slice(1).map(Number);
  const isLeapYear = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const daysInMonth = [31, isLeapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  if (!daysInMonth || day < 1 || day > daysInMonth) {
    return 'Enter a date';
  }
  // Four-digit keys in YYYY-MM-DD form sort the same way as the dates they name.
  if (match[1].length !== 4 || key < FIRST_ALLOWED_DATE || key > LAST_ALLOWED_DATE) {
    return 'Enter a date between 2000 and 2100';
  }
  return null;
}

export const MONTHS_ERROR = 'Enter a length from 1 to 120 months';

/** Reads a typed goal length: a whole number of months from 1 to 120. Returns { value: 12 } or { error }. */
export function parseMonthsInput(text) {
  const cleaned = text.trim();
  if (!/^\d+$/.test(cleaned)) {
    return { error: MONTHS_ERROR };
  }
  const value = Number(cleaned);
  if (value < 1 || value > 120) {
    return { error: MONTHS_ERROR };
  }
  return { value };
}
