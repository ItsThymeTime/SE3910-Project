import { describeRepeat, parseIntervalWeeks, repeatDates, repeatPhrase, REPEAT_KINDS } from './repeats';

const weeks = (intervalWeeks, startDate, endDate = null) => ({
  kind: 'EVERY_N_WEEKS', intervalWeeks, monthDays: null, weekday: null, weekOrdinals: null, startDate, endDate,
});
const days = (monthDays, startDate, endDate = null) => ({
  kind: 'MONTHLY_DAYS', intervalWeeks: null, monthDays, weekday: null, weekOrdinals: null, startDate, endDate,
});
const weekdays = (weekday, weekOrdinals, startDate, endDate = null) => ({
  kind: 'MONTHLY_WEEKDAYS', intervalWeeks: null, monthDays: null, weekday, weekOrdinals, startDate, endDate,
});

describe('repeatDates', () => {
  test('every 2 weeks', () => {
    expect(repeatDates(weeks(2, '2026-12-04'))).toEqual(['2026-12-04', '2026-12-18', '2027-01-01']);
  });

  test('31 and last day never doubles', () => {
    expect(repeatDates(days(['31', 'LAST'], '2026-12-01', '2027-04-30'), 10)).toEqual([
      '2026-12-31', '2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30',
    ]);
  });

  test('limits to 3 by default', () => {
    expect(repeatDates(days(['31', 'LAST'], '2026-12-01', '2027-04-30'))).toEqual([
      '2026-12-31', '2027-01-31', '2027-02-28',
    ]);
  });

  test('a missing day is skipped', () => {
    expect(repeatDates(days(['31'], '2027-01-01', '2027-04-30'))).toEqual(['2027-01-31', '2027-03-31']);
  });

  test('first Friday starts on or after the start', () => {
    expect(repeatDates(weekdays('FRIDAY', ['1'], '2026-12-10'), 1)).toEqual(['2027-01-01']);
  });

  test('4th and last Thursday in a four-Thursday month is one date', () => {
    expect(repeatDates(weekdays('THURSDAY', ['4', 'LAST'], '2026-11-01', '2026-11-30'))).toEqual(['2026-11-26']);
  });

  test('last day in a leap February', () => {
    expect(repeatDates(days(['LAST'], '2028-02-01', '2028-02-29'))).toEqual(['2028-02-29']);
  });

  test('an end before the first match gives nothing', () => {
    expect(repeatDates(days(['1'], '2026-12-10', '2026-12-25'))).toEqual([]);
  });

  test('every week from a no-end start stops at the limit', () => {
    expect(repeatDates(weeks(1, '2026-12-08'), 2)).toEqual(['2026-12-08', '2026-12-15']);
  });

  test('stops at the end date, inclusive', () => {
    expect(repeatDates(weeks(1, '2026-12-08', '2026-12-15'))).toEqual(['2026-12-08', '2026-12-15']);
  });

  test('dstSafe: weekly across the March 2027 clock change', () => {
    expect(repeatDates(weeks(1, '2027-03-07'))).toEqual(['2027-03-07', '2027-03-14', '2027-03-21']);
  });

  test('sorts unsorted days', () => {
    expect(repeatDates(days(['LAST', '15', '1'], '2026-12-01'))).toEqual(['2026-12-01', '2026-12-15', '2026-12-31']);
  });
});

describe('describeRepeat', () => {
  const none = { endDate: null };
  test.each([
    [{ ...weeks(1, '2026-12-04'), ...none }, 'Every week, no end date'],
    [{ ...weeks(2, '2026-12-04'), ...none }, 'Every 2 weeks, no end date'],
    [days(['1'], '2026-12-01'), 'Monthly on the 1st, no end date'],
    [days(['1', '15'], '2026-12-01'), 'Monthly on the 1st and 15th, no end date'],
    [days(['12', '24'], '2026-12-01'), 'Monthly on the 12th and 24th, no end date'],
    [days(['1', '15', 'LAST'], '2026-12-01'), 'Monthly on the 1st, 15th and last day, no end date'],
    [days(['1', 'LAST'], '2026-12-01'), 'Monthly on the 1st and last day, no end date'],
    [days(['LAST'], '2026-12-01'), 'Monthly on the last day, no end date'],
    [days(['2', '3', '11', '21', '22', '23'], '2026-12-01'),
      'Monthly on the 2nd, 3rd, 11th, 21st, 22nd and 23rd, no end date'],
    [weekdays('FRIDAY', ['1'], '2026-12-01'), 'Monthly on the 1st Friday, no end date'],
    [weekdays('TUESDAY', ['2', '4'], '2026-12-01'), 'Monthly on the 2nd and 4th Tuesday, no end date'],
    [weekdays('MONDAY', ['LAST'], '2026-12-01'), 'Monthly on the last Monday, no end date'],
    [weekdays('FRIDAY', ['1', 'LAST'], '2026-12-01'), 'Monthly on the 1st and last Friday, no end date'],
    [weekdays('FRIDAY', ['1'], '2026-12-01', '2027-03-01'), 'Monthly on the 1st Friday, until March 1, 2027'],
    [weeks(2, '2026-12-04', '2027-03-01'), 'Every 2 weeks, until March 1, 2027'],
  ])('%j', (repeat, words) => {
    expect(describeRepeat(repeat)).toBe(words);
  });

  test('withEnd false leaves the end out', () => {
    expect(describeRepeat(weeks(2, '2026-12-04', '2027-03-01'), { withEnd: false })).toBe('Every 2 weeks');
  });
});

describe('repeatPhrase', () => {
  test('lower-case without the end', () => {
    expect(repeatPhrase(weeks(2, '2026-12-04', '2027-03-01'))).toBe('every 2 weeks');
    expect(repeatPhrase(days(['1'], '2026-12-01'))).toBe('monthly on the 1st');
  });
});

describe('parseIntervalWeeks', () => {
  test('reads a whole number from 1 to 52', () => {
    expect(parseIntervalWeeks('2')).toEqual({ value: 2 });
    expect(parseIntervalWeeks(' 52 ')).toEqual({ value: 52 });
  });

  test.each(['0', '53', '1.5', '', 'x'])('rejects %j', (text) => {
    expect(parseIntervalWeeks(text)).toEqual({ error: 'Repeat every 1 to 52 weeks' });
  });
});

test('REPEAT_KINDS', () => {
  expect(REPEAT_KINDS.map(([value]) => value)).toEqual(['NONE', 'EVERY_N_WEEKS', 'MONTHLY_DAYS', 'MONTHLY_WEEKDAYS']);
});
