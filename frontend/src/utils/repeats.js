import { formatShortDate } from './calendarDates';

/** The Repeat drop-down's choices: [value, label]. Mirrors the server's kinds, plus NONE. */
export const REPEAT_KINDS = [
  ['NONE', 'Does not repeat'],
  ['EVERY_N_WEEKS', 'Every N weeks'],
  ['MONTHLY_DAYS', 'Monthly on day(s)'],
  ['MONTHLY_WEEKDAYS', 'Monthly on weekday(s)'],
];

export const INTERVAL_WEEKS_ERROR = 'Repeat every 1 to 52 weeks';

/** A repeat with no end date runs through this day (same as the server). */
const LAST_KEY = '2100-12-31';

const WEEKDAYS = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
const DAY_MS = 24 * 60 * 60 * 1000;

const pad2 = (n) => String(n).padStart(2, '0');

/** All date maths is done in UTC on date keys, so a clock change can never shift a day. */
function utcKey(ms) {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

function keyToMs(key) {
  const [year, month, day] = key.split('-').map(Number);
  return Date.UTC(year, month - 1, day);
}

const daysInMonth = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate();

/** Keys of one month's dates for a monthly rule (month is 1-12), unsorted. */
function monthDates(rule, year, month) {
  const key = (day) => `${year}-${pad2(month)}-${pad2(day)}`;
  const length = daysInMonth(year, month);
  const result = [];
  if (rule.kind === 'MONTHLY_DAYS') {
    for (const day of rule.monthDays) {
      if (day === 'LAST') {
        result.push(key(length));
      } else if (Number(day) <= length) {
        result.push(key(Number(day)));
      }
    }
    return result;
  }
  const weekday = WEEKDAYS.indexOf(rule.weekday);
  const firstWeekday = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const firstMatch = 1 + ((weekday - firstWeekday + 7) % 7);
  for (const ordinal of rule.weekOrdinals) {
    if (ordinal === 'LAST') {
      result.push(key(firstMatch + 7 * Math.floor((length - firstMatch) / 7)));
    } else {
      result.push(key(firstMatch + 7 * (Number(ordinal) - 1)));
    }
  }
  return result;
}

/**
 * The first dates a repeat produces (up to limit), as keys, by the same rules as the server.
 * rule: { kind, intervalWeeks, monthDays, weekday, weekOrdinals, startDate, endDate }.
 */
export function repeatDates(rule, limit = 3) {
  const end = rule.endDate || LAST_KEY;
  const dates = [];

  if (rule.kind === 'EVERY_N_WEEKS') {
    const step = rule.intervalWeeks * 7 * DAY_MS;
    for (let ms = keyToMs(rule.startDate); dates.length < limit && utcKey(ms) <= end; ms += step) {
      dates.push(utcKey(ms));
    }
    return dates;
  }

  let [year, month] = rule.startDate.split('-').map(Number);
  while (dates.length < limit && `${year}-${pad2(month)}-01` <= end) {
    const inMonth = [...new Set(monthDates(rule, year, month))]
      .filter((key) => key >= rule.startDate && key <= end)
      .sort();
    dates.push(...inMonth.slice(0, limit - dates.length));
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return dates;
}

function ordinalWord(n) {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) {
    return `${n}th`;
  }
  return `${n}${{ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th'}`;
}

/** ["a", "b", "c"] -> "a, b and c" */
function joinWords(words) {
  if (words.length <= 1) {
    return words.join('');
  }
  return `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
}

/** Numbers first (ascending), then "last", whatever order they arrive in. */
function sortedWithLast(values) {
  const numbers = values.filter((v) => v !== 'LAST').map(Number).sort((a, b) => a - b);
  return values.includes('LAST') ? [...numbers, 'LAST'] : numbers;
}

/** "Every 2 weeks" / "Monthly on the 1st and last Friday": the rule without its end. */
function pattern(repeat) {
  if (repeat.kind === 'EVERY_N_WEEKS') {
    return repeat.intervalWeeks === 1 ? 'Every week' : `Every ${repeat.intervalWeeks} weeks`;
  }
  if (repeat.kind === 'MONTHLY_DAYS') {
    const words = sortedWithLast(repeat.monthDays).map((d) => (d === 'LAST' ? 'last day' : ordinalWord(d)));
    return `Monthly on the ${joinWords(words)}`;
  }
  const words = sortedWithLast(repeat.weekOrdinals).map((o) => (o === 'LAST' ? 'last' : ordinalWord(o)));
  const weekday = repeat.weekday.charAt(0) + repeat.weekday.slice(1).toLowerCase();
  return `Monthly on the ${joinWords(words)} ${weekday}`;
}

/** "Every 2 weeks, no end date" / "Monthly on the 1st Friday, until March 1, 2027". */
export function describeRepeat(repeat, { withEnd = true } = {}) {
  const words = pattern(repeat);
  if (!withEnd) {
    return words;
  }
  return repeat.endDate ? `${words}, until ${formatShortDate(repeat.endDate)}` : `${words}, no end date`;
}

/** The lower-case form without the end, for use inside a sentence: "every 2 weeks". */
export function repeatPhrase(repeat) {
  const words = pattern(repeat);
  return words.charAt(0).toLowerCase() + words.slice(1);
}

/** Reads a typed interval: a whole number of weeks from 1 to 52. Returns { value } or { error }. */
export function parseIntervalWeeks(text) {
  const cleaned = text.trim();
  if (!/^\d+$/.test(cleaned)) {
    return { error: INTERVAL_WEEKS_ERROR };
  }
  const value = Number(cleaned);
  if (value < 1 || value > 52) {
    return { error: INTERVAL_WEEKS_ERROR };
  }
  return { value };
}
