import {
  buildMonthWeeks,
  dateKeyError,
  formatLongDate,
  formatMoney,
  formatYearMonth,
  groupByDate,
  markerKind,
  markerKinds,
  MARKER_KINDS,
  monthLabel,
  parseAmountInput,
  parseDateKey,
  parseMonthsInput,
  toDateKey,
} from './calendarDates';

const keysOf = (weeks) => weeks.flat().filter(Boolean).map((cell) => cell.key);

describe('buildMonthWeeks', () => {
  test('December 2026 starts on Tuesday; its 5 weeks are padded with a blank sixth week', () => {
    const weeks = buildMonthWeeks(2026, 12);

    expect(weeks).toHaveLength(6);
    expect(weeks[0].slice(0, 3)).toEqual([null, null, { key: '2026-12-01', day: 1 }]);
    expect(keysOf(weeks).at(-1)).toBe('2026-12-31');
    expect(weeks[5]).toEqual(Array(7).fill(null));
    weeks.forEach((week) => expect(week).toHaveLength(7));
  });

  test('every month has 6 weeks, so the calendar keeps the same height', () => {
    expect(buildMonthWeeks(2026, 8)).toHaveLength(6); // starts on Saturday: needs all 6
    expect(buildMonthWeeks(2026, 2)).toHaveLength(6); // 28 days starting on Sunday: needs only 4
    expect(keysOf(buildMonthWeeks(2026, 2))).toHaveLength(28);
  });

  test('a month starting on Sunday has no leading blanks', () => {
    expect(buildMonthWeeks(2026, 11)[0][0]).toEqual({ key: '2026-11-01', day: 1 });
  });

  test('February in a leap year includes the 29th', () => {
    expect(keysOf(buildMonthWeeks(2028, 2))).toContain('2028-02-29');
    expect(keysOf(buildMonthWeeks(2027, 2))).not.toContain('2027-02-29');
  });
});

describe('date keys', () => {
  test('parseDateKey reads the key as a local date, not UTC', () => {
    const date = parseDateKey('2026-12-01');
    expect(date.getFullYear()).toBe(2026);
    expect(date.getMonth()).toBe(11);
    expect(date.getDate()).toBe(1);
  });

  test('toDateKey pads month and day', () => {
    expect(toDateKey(new Date(2026, 0, 5))).toBe('2026-01-05');
  });

  test('formatLongDate shows the same calendar day as the key', () => {
    expect(formatLongDate('2026-12-01')).toBe('Tuesday, December 1, 2026');
  });

  test('monthLabel', () => {
    expect(monthLabel(2026, 12)).toBe('December 2026');
  });
});

describe('formatMoney', () => {
  test.each([
    ['1663.6', '$1,663.60'],
    ['-86.40', '-$86.40'],
    ['0.00', '$0.00'],
  ])('%s -> %s', (input, expected) => {
    expect(formatMoney(input)).toBe(expected);
  });
});

describe('markers', () => {
  const adj = (type, planned) => ({ type, planned });

  test('markerKind names the four kinds', () => {
    expect(markerKind(adj('INCOME', true))).toBe('planned-income');
    expect(markerKind(adj('INCOME', false))).toBe('unplanned-income');
    expect(markerKind(adj('EXPENSE', true))).toBe('planned-expense');
    expect(markerKind(adj('EXPENSE', false))).toBe('unplanned-expense');
  });

  test('markerKinds lists each kind once, in legend order', () => {
    expect(markerKinds([adj('EXPENSE', true), adj('INCOME', false), adj('EXPENSE', true)]))
      .toEqual(['unplanned-income', 'planned-expense']);
    expect(MARKER_KINDS).toEqual(['planned-income', 'unplanned-income', 'planned-expense', 'unplanned-expense']);
  });

  test('groupByDate groups adjustments by their date key', () => {
    const a = { id: 1, date: '2026-12-01' };
    const b = { id: 2, date: '2026-12-01' };
    const c = { id: 3, date: '2026-12-05' };
    expect(groupByDate([a, b, c])).toEqual({ '2026-12-01': [a, b], '2026-12-05': [c] });
  });
});

describe('parseAmountInput', () => {
  test.each([
    ['1,500', '1500.00'],
    ['$1500.5', '1500.50'],
    [' 20 ', '20.00'],
    ['0.01', '0.01'],
  ])('accepts %p as %p', (input, value) => {
    expect(parseAmountInput(input)).toEqual({ value });
  });

  test.each([
    ['', 'Enter an amount'],
    ['   ', 'Enter an amount'],
    ['abc', 'Enter a number, like 1500 or 1500.00'],
    ['-5', 'Enter a number, like 1500 or 1500.00'],
    ['1500.555', 'Use at most 2 decimal places'],
    ['0', 'Amount must be more than $0.00'],
    ['0.00', 'Amount must be more than $0.00'],
  ])('rejects %p with %p', (input, error) => {
    expect(parseAmountInput(input)).toEqual({ error });
  });

  test('the caller can word the zero message', () => {
    expect(parseAmountInput('0', { zeroMessage: 'Starting balance must be more than $0.00' })).toEqual({
      error: 'Starting balance must be more than $0.00',
    });
  });

  test.each(['10000000000', '$10,000,000,000.00', '00010000000000'])('rejects %p as too large', (input) => {
    expect(parseAmountInput(input)).toEqual({ error: 'Amount is too large' });
  });

  test('accepts the largest amount', () => {
    expect(parseAmountInput('9,999,999,999.99')).toEqual({ value: '9999999999.99' });
  });
});

describe('dateKeyError', () => {
  test.each([
    ['', 'Enter a date'],
    ['2026-1-5', 'Enter a date'],
    ['2026-02-30', 'Enter a date'],
    ['1999-12-31', 'Enter a date between 2000 and 2100'],
    ['2101-01-01', 'Enter a date between 2000 and 2100'],
    ['0202-02-02', 'Enter a date between 2000 and 2100'],
    ['0026-12-08', 'Enter a date between 2000 and 2100'],
    ['20266-12-08', 'Enter a date between 2000 and 2100'],
    ['2028-02-29', null],
    ['2027-02-29', 'Enter a date'],
    ['2026-13-01', 'Enter a date'],
    ['2000-01-01', null],
    ['2100-12-31', null],
    ['2026-12-08', null],
  ])('%p -> %p', (key, expected) => {
    expect(dateKeyError(key)).toBe(expected);
  });
});

describe('parseMonthsInput', () => {
  test.each([
    ['1', 1],
    [' 12 ', 12],
    ['120', 120],
    ['012', 12],
  ])('%p -> %p', (text, value) => {
    expect(parseMonthsInput(text)).toEqual({ value });
  });

  test.each(['', '0', '121', '1.5', '12.0', 'abc', '1e2', '-3'])('rejects %p', (text) => {
    expect(parseMonthsInput(text)).toEqual({ error: 'Enter a length from 1 to 120 months' });
  });
});

describe('formatYearMonth', () => {
  test('names the month and year', () => {
    expect(formatYearMonth('2027-11')).toBe('November 2027');
  });
});
