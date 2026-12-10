import { firstProblemField, NO_REPEAT, toRequestBody, validateEntry } from './entryForm';

/** A valid single entry; pass overrides to change fields. */
const entry = (overrides = {}) => ({
  amount: '1200',
  description: ' Paycheck ',
  date: '2026-12-04',
  type: 'INCOME',
  planned: true,
  ...NO_REPEAT,
  ...overrides,
});

const weekly = (overrides = {}) =>
  entry({ repeatKind: 'EVERY_N_WEEKS', intervalWeeks: '2', ends: 'NEVER', ...overrides });
const monthlyDays = (overrides = {}) =>
  entry({ repeatKind: 'MONTHLY_DAYS', monthDays: ['1', 'LAST'], ends: 'NEVER', ...overrides });
const monthlyWeekdays = (overrides = {}) =>
  entry({ repeatKind: 'MONTHLY_WEEKDAYS', weekday: 'FRIDAY', weekOrdinals: ['1', '3'], ends: 'NEVER', ...overrides });

describe('validateEntry', () => {
  test('a valid single entry has no errors and gives the cleaned amount', () => {
    expect(validateEntry(entry())).toEqual({ errors: {}, amount: '1200.00' });
  });

  test("today's messages for amount, date, type and timing", () => {
    const { errors } = validateEntry(entry({ amount: '', date: '', type: null, planned: null }));

    expect(errors).toEqual({
      amount: 'Enter an amount',
      date: 'Enter a date',
      type: 'Choose Income or Expense',
      planned: 'Choose Planned or Unplanned',
    });
  });

  test('a valid repeat of each kind has no errors', () => {
    expect(validateEntry(weekly()).errors).toEqual({});
    expect(validateEntry(monthlyDays()).errors).toEqual({});
    expect(validateEntry(monthlyWeekdays({ ends: 'ON_DATE', endDate: '2027-03-01' })).errors).toEqual({});
  });

  test.each(['', '0', '53', '1.5', 'x'])('weeks "%s" is rejected', (intervalWeeks) => {
    expect(validateEntry(weekly({ intervalWeeks })).errors).toEqual({ intervalWeeks: 'Repeat every 1 to 52 weeks' });
  });

  test('monthly on days needs a day', () => {
    expect(validateEntry(monthlyDays({ monthDays: [] })).errors).toEqual({ monthDays: 'Choose at least one day' });
  });

  test('monthly on weekdays needs a weekday and a week', () => {
    expect(validateEntry(monthlyWeekdays({ weekday: '', weekOrdinals: [] })).errors).toEqual({
      weekday: 'Choose a weekday',
      weekOrdinals: 'Choose at least one week',
    });
  });

  test('a repeat needs to know when it ends', () => {
    expect(validateEntry(weekly({ ends: null })).errors).toEqual({ ends: 'Choose when it ends' });
  });

  test('Until needs an end date', () => {
    expect(validateEntry(weekly({ ends: 'ON_DATE', endDate: '' })).errors).toEqual({ endDate: 'Enter an end date' });
  });

  test("the end date can't be before the start date", () => {
    expect(validateEntry(weekly({ ends: 'ON_DATE', endDate: '2026-12-03' })).errors).toEqual({
      endDate: "The end date can't be before the start date",
    });
  });

  test('the end date must be in 2000–2100', () => {
    expect(validateEntry(weekly({ ends: 'ON_DATE', endDate: '2101-01-01' })).errors).toEqual({
      endDate: 'Enter a date between 2000 and 2100',
    });
  });

  test('a repeat with no dates before its end date', () => {
    const form = monthlyDays({ date: '2026-12-10', monthDays: ['1'], ends: 'ON_DATE', endDate: '2026-12-25' });

    expect(validateEntry(form).errors).toEqual({ endDate: 'This repeat has no dates before its end date' });
  });

  test('the end date on the start date itself is allowed', () => {
    expect(validateEntry(weekly({ ends: 'ON_DATE', endDate: '2026-12-04' })).errors).toEqual({});
  });

  test("Does not repeat ignores the repeat fields", () => {
    expect(validateEntry(entry({ intervalWeeks: 'x', ends: null })).errors).toEqual({});
  });
});

describe('firstProblemField', () => {
  test('goes in screen order', () => {
    expect(firstProblemField({ endDate: 'x', intervalWeeks: 'x' })).toBe('intervalWeeks');
    expect(firstProblemField({ ends: 'x', planned: 'x' })).toBe('planned');
    expect(firstProblemField({ weekOrdinals: 'x', weekday: 'x' })).toBe('weekday');
    expect(firstProblemField({ date: 'x', amount: 'x' })).toBe('amount');
  });

  test('is undefined with no problems', () => {
    expect(firstProblemField({})).toBeUndefined();
  });
});

describe('toRequestBody', () => {
  const single = {
    date: '2026-12-04',
    amount: '1200.00',
    type: 'INCOME',
    planned: true,
    description: 'Paycheck',
  };

  test('Does not repeat sends repeat null and a trimmed description', () => {
    expect(toRequestBody(entry(), '1200.00')).toEqual({ ...single, repeat: null });
  });

  test('a blank description is sent as null', () => {
    expect(toRequestBody(entry({ description: '   ' }), '1200.00').description).toBeNull();
  });

  test('every N weeks', () => {
    expect(toRequestBody(weekly({ monthDays: ['5'], weekday: 'MONDAY' }), '1200.00')).toEqual({
      ...single,
      repeat: {
        kind: 'EVERY_N_WEEKS',
        intervalWeeks: 2,
        monthDays: null,
        weekday: null,
        weekOrdinals: null,
        ends: 'NEVER',
        endDate: null,
      },
    });
  });

  test('monthly on days, with an end date', () => {
    expect(toRequestBody(monthlyDays({ intervalWeeks: '3', ends: 'ON_DATE', endDate: '2027-06-30' }), '1200.00')).toEqual({
      ...single,
      repeat: {
        kind: 'MONTHLY_DAYS',
        intervalWeeks: null,
        monthDays: ['1', 'LAST'],
        weekday: null,
        weekOrdinals: null,
        ends: 'ON_DATE',
        endDate: '2027-06-30',
      },
    });
  });

  test('monthly on weekdays; an end date left over from Until is not sent with No end date', () => {
    expect(toRequestBody(monthlyWeekdays({ endDate: '2027-06-30' }), '1200.00')).toEqual({
      ...single,
      repeat: {
        kind: 'MONTHLY_WEEKDAYS',
        intervalWeeks: null,
        monthDays: null,
        weekday: 'FRIDAY',
        weekOrdinals: ['1', '3'],
        ends: 'NEVER',
        endDate: null,
      },
    });
  });
});
