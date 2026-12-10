import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import AddAdjustmentDialog from './AddAdjustmentDialog';
import { addAdjustment } from '../services/adjustmentService';
import { ApiError } from '../services/apiClient';

jest.mock('../services/adjustmentService');

function renderDialog(props = {}) {
  const callbacks = { onSaved: jest.fn(), onClose: jest.fn(), onSessionExpired: jest.fn() };
  render(<AddAdjustmentDialog initialDate="2026-12-08" todayKey="2026-12-08" {...callbacks} {...props} />);
  return callbacks;
}

const field = (label) => screen.getByLabelText(label);
const type = (label, value) => fireEvent.change(field(label), { target: { value } });
const choose = (name) => fireEvent.click(screen.getByRole('radio', { name }));
const click = (name) => fireEvent.click(screen.getByRole('button', { name }));
const pressEsc = () => fireEvent.keyDown(document, { key: 'Escape' });
const formIsShown = () => screen.queryByRole('dialog', { name: 'Add income or expense' }) !== null;
const summary = () => screen.getByRole('dialog', { name: 'Check your entry' });
const tick = (name) => fireEvent.click(screen.getByRole('checkbox', { name }));
const radio = (name) => screen.getByRole('radio', { name });
const box = (name) => screen.getByRole('checkbox', { name });

function fillValid() {
  type('Amount ($)', '950');
  type('Description (optional)', 'Rent');
  choose('Expense');
  choose('Planned');
}

beforeEach(() => {
  addAdjustment.mockReset();
});

test("opens on the form with the cursor in Amount, today's date and nothing chosen", () => {
  renderDialog();

  expect(screen.getByRole('dialog', { name: 'Add income or expense' })).toBeInTheDocument();
  expect(field('Amount ($)')).toHaveFocus();
  expect(field('Date')).toHaveValue('2026-12-08');
  ['Income', 'Expense', 'Planned', 'Unplanned'].forEach((name) =>
    expect(screen.getByRole('radio', { name })).not.toBeChecked()
  );
});

test('choosing one option clears the other in its group', () => {
  renderDialog();

  choose('Income');
  choose('Expense');
  expect(screen.getByRole('radio', { name: 'Income' })).not.toBeChecked();
  expect(screen.getByRole('radio', { name: 'Expense' })).toBeChecked();

  choose('Planned');
  choose('Unplanned');
  expect(screen.getByRole('radio', { name: 'Planned' })).not.toBeChecked();
  expect(screen.getByRole('radio', { name: 'Unplanned' })).toBeChecked();
});

test('Submit with nothing filled shows all four messages and sends nothing', () => {
  renderDialog();
  type('Date', '');

  click('Submit');

  expect(screen.getByText('Enter an amount')).toBeInTheDocument();
  expect(screen.getByText('Enter a date')).toBeInTheDocument();
  expect(screen.getByText('Choose Income or Expense')).toBeInTheDocument();
  expect(screen.getByText('Choose Planned or Unplanned')).toBeInTheDocument();
  expect(formIsShown()).toBe(true);
  expect(addAdjustment).not.toHaveBeenCalled();
  expect(field('Amount ($)')).toHaveFocus();
});

test('moves focus to the first field with a problem', () => {
  renderDialog();
  type('Amount ($)', '5');

  click('Submit');

  expect(screen.getByRole('radio', { name: 'Income' })).toHaveFocus();
});

test('rejects a date outside 2000–2100', () => {
  renderDialog();
  fillValid();
  type('Date', '1999-12-31');

  click('Submit');

  expect(screen.getByText('Enter a date between 2000 and 2100')).toBeInTheDocument();
  expect(formIsShown()).toBe(true);
});

test('rejects an amount over the limit', () => {
  renderDialog();
  fillValid();
  type('Amount ($)', '10000000000');

  click('Submit');

  expect(screen.getByText('Amount is too large')).toBeInTheDocument();
});

test("valid Submit shows the summary with marker and today's sentence", () => {
  renderDialog();
  fillValid();

  click('Submit');

  const dialog = summary();
  expect(within(dialog).getByText('$950.00')).toBeInTheDocument();
  expect(within(dialog).getByText('Expense')).toBeInTheDocument();
  expect(within(dialog).getByText('Planned')).toBeInTheDocument();
  expect(within(dialog).getByText('Tuesday, December 8, 2026')).toBeInTheDocument();
  expect(within(dialog).getByText('Rent')).toBeInTheDocument();
  expect(dialog.querySelector('.marker--planned-expense')).not.toBeNull();
  expect(within(dialog).getByText('This will subtract $950.00 from your balance now.')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Confirm' })).toHaveFocus();
});

test('a future date says when it counts', () => {
  renderDialog();
  type('Amount ($)', '50');
  type('Date', '2026-12-15');
  choose('Income');
  choose('Unplanned');

  click('Submit');

  expect(within(summary()).getByText('This will add $50.00 to your balance on December 15, 2026.')).toBeInTheDocument();
});

test('a blank description shows None', () => {
  renderDialog();
  fillValid();
  type('Description (optional)', '   ');

  click('Submit');

  expect(within(summary()).getByText('None')).toBeInTheDocument();
});

test('Continue editing keeps every value', () => {
  renderDialog();
  fillValid();
  type('Date', '2026-12-15');
  click('Submit');

  click('Continue editing');

  expect(formIsShown()).toBe(true);
  expect(field('Amount ($)')).toHaveValue('950');
  expect(field('Description (optional)')).toHaveValue('Rent');
  expect(field('Date')).toHaveValue('2026-12-15');
  expect(screen.getByRole('radio', { name: 'Expense' })).toBeChecked();
  expect(screen.getByRole('radio', { name: 'Planned' })).toBeChecked();
  expect(field('Amount ($)')).toHaveFocus();
});

test('Esc and × on the summary go back to the form instead of closing', () => {
  const { onClose } = renderDialog();
  fillValid();
  click('Submit');

  pressEsc();
  expect(formIsShown()).toBe(true);
  expect(field('Amount ($)')).toHaveValue('950');

  click('Submit');
  click('Close dialog');
  expect(formIsShown()).toBe(true);
  expect(onClose).not.toHaveBeenCalled();
});

test('Cancel, Esc and × on the form call onClose', () => {
  const { onClose } = renderDialog();

  click('Cancel');
  pressEsc();
  click('Close dialog');

  expect(onClose).toHaveBeenCalledTimes(3);
});

test('Confirm saves the entry and calls onSaved', async () => {
  const saved = { id: 7, date: '2026-12-08', amount: '950.00', type: 'EXPENSE', planned: true, description: 'Rent' };
  addAdjustment.mockResolvedValue(saved);
  const { onSaved } = renderDialog();
  fillValid();
  type('Description (optional)', '  Rent  ');
  click('Submit');

  click('Confirm');

  await waitFor(() => expect(onSaved).toHaveBeenCalledWith(saved));
  expect(addAdjustment).toHaveBeenCalledWith({
    date: '2026-12-08',
    amount: '950.00',
    type: 'EXPENSE',
    planned: true,
    description: 'Rent',
    repeat: null,
  });
});

test('a blank description is sent as null', async () => {
  addAdjustment.mockResolvedValue({ id: 8 });
  const { onSaved } = renderDialog();
  fillValid();
  type('Description (optional)', '');
  click('Submit');

  click('Confirm');

  await waitFor(() => expect(onSaved).toHaveBeenCalled());
  expect(addAdjustment.mock.calls[0][0].description).toBeNull();
});

test('Confirm sends the request once even if clicked twice', () => {
  addAdjustment.mockReturnValue(new Promise(() => {}));
  renderDialog();
  fillValid();
  click('Submit');

  click('Confirm');
  fireEvent.click(screen.getByRole('button', { name: 'Saving…' }));

  expect(addAdjustment).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled();
});

test("can't go back while saving", () => {
  addAdjustment.mockReturnValue(new Promise(() => {}));
  const { onClose } = renderDialog();
  fillValid();
  click('Submit');
  click('Confirm');

  pressEsc();
  click('Continue editing');
  click('Close dialog');

  expect(summary()).toBeInTheDocument();
  expect(onClose).not.toHaveBeenCalled();
});

test('shows a server error on the summary and allows retry', async () => {
  addAdjustment.mockRejectedValue(new ApiError(500, 'Request failed (error 500)'));
  const { onSaved } = renderDialog();
  fillValid();
  click('Submit');

  click('Confirm');

  expect(await screen.findByRole('alert')).toHaveTextContent('Request failed (error 500)');
  expect(screen.getByRole('button', { name: 'Confirm' })).toBeEnabled();
  expect(summary()).toBeInTheDocument();
  expect(onSaved).not.toHaveBeenCalled();
});

test('a 401 calls onSessionExpired', async () => {
  addAdjustment.mockRejectedValue(new ApiError(401, 'Not logged in'));
  const { onSessionExpired, onSaved } = renderDialog();
  fillValid();
  click('Submit');

  click('Confirm');

  await waitFor(() => expect(onSessionExpired).toHaveBeenCalled());
  expect(onSaved).not.toHaveBeenCalled();
});

describe('repeats', () => {
  /** A $1,200.00 paycheck from Friday December 4, 2026, every 2 weeks with no end date. */
  function fillPaycheck() {
    type('Amount ($)', '1200');
    type('Description (optional)', 'Paycheck');
    type('Date', '2026-12-04');
    choose('Income');
    type('Repeat', 'EVERY_N_WEEKS');
    type('Number of weeks', '2');
    choose('No end date');
  }

  test('Repeat starts at Does not repeat and Ends is greyed out', () => {
    renderDialog();

    expect(field('Repeat')).toHaveDisplayValue('Does not repeat');
    expect(radio('No end date')).toBeDisabled();
    expect(radio('Until')).toBeDisabled();
    expect(field('End date')).toBeDisabled();
    expect(screen.queryByLabelText('Number of weeks')).toBeNull();
    expect(screen.queryByText('Repeats are always planned.')).toBeNull();
  });

  test('offers the repeat kinds', () => {
    renderDialog();

    expect(within(field('Repeat')).getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Does not repeat',
      'Every N weeks',
      'Monthly on day(s)',
      'Monthly on weekday(s)',
    ]);
  });

  test('choosing a repeat selects Planned, disables Unplanned and says why', () => {
    renderDialog();
    choose('Unplanned');

    type('Repeat', 'EVERY_N_WEEKS');

    expect(radio('Planned')).toBeChecked();
    expect(radio('Unplanned')).toBeDisabled();
    expect(screen.getByText('Repeats are always planned.')).toBeInTheDocument();
    expect(field('Number of weeks')).toHaveValue(null);
    expect(screen.getByText('Every')).toBeInTheDocument();
    expect(screen.getByText('weeks')).toBeInTheDocument();
    expect(radio('No end date')).toBeEnabled();
    expect(radio('No end date')).not.toBeChecked();
    expect(radio('Until')).not.toBeChecked();
    expect(field('End date')).toBeDisabled();
  });

  test('End date is enabled only with Until', () => {
    renderDialog();
    type('Repeat', 'EVERY_N_WEEKS');

    choose('Until');
    expect(field('End date')).toBeEnabled();

    choose('No end date');
    expect(field('End date')).toBeDisabled();
  });

  test('back to Does not repeat clears Ends, greys it again and keeps Planned', () => {
    renderDialog();
    type('Repeat', 'EVERY_N_WEEKS');
    choose('Until');
    type('End date', '2027-01-01');

    type('Repeat', 'NONE');

    expect(radio('Until')).not.toBeChecked();
    expect(radio('Until')).toBeDisabled();
    expect(field('End date')).toHaveValue('');
    expect(field('End date')).toBeDisabled();
    expect(radio('Planned')).toBeChecked();
    expect(radio('Unplanned')).toBeEnabled();
    expect(screen.queryByText('Repeats are always planned.')).toBeNull();
  });

  test("Monthly on day(s) ticks the Date's day and shows the note", () => {
    renderDialog();
    type('Date', '2026-12-04');

    type('Repeat', 'MONTHLY_DAYS');

    const days = within(screen.getByRole('group', { name: 'Days of the month' }));
    expect(days.getAllByRole('checkbox')).toHaveLength(32);
    expect(box('4')).toBeChecked();
    expect(days.getAllByRole('checkbox').filter((checkbox) => checkbox.checked)).toHaveLength(1);
    expect(box('Last day')).not.toBeChecked();
    expect(
      screen.getByText('Months without a chosen day skip it. Use Last day for the end of every month.')
    ).toBeInTheDocument();
  });

  test('Monthly on day(s) keeps days already chosen', () => {
    renderDialog();
    type('Date', '2026-12-04');
    type('Repeat', 'MONTHLY_DAYS');
    tick('4');
    tick('15');
    tick('Last day');

    type('Repeat', 'EVERY_N_WEEKS');
    type('Repeat', 'MONTHLY_DAYS');

    expect(box('4')).not.toBeChecked();
    expect(box('15')).toBeChecked();
    expect(box('Last day')).toBeChecked();
  });

  test('Monthly on weekday(s) shows a weekday and the weeks of the month', () => {
    renderDialog();

    type('Repeat', 'MONTHLY_WEEKDAYS');

    expect(field('Weekday')).toHaveDisplayValue('Choose a weekday…');
    expect(within(field('Weekday')).getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Choose a weekday…',
      'Monday',
      'Tuesday',
      'Wednesday',
      'Thursday',
      'Friday',
      'Saturday',
      'Sunday',
    ]);
    const weeks = within(screen.getByRole('group', { name: 'Weeks of the month' }));
    expect(weeks.getAllByRole('checkbox').map((checkbox) => checkbox.parentElement.textContent)).toEqual([
      '1st',
      '2nd',
      '3rd',
      '4th',
      'Last',
    ]);
    weeks.getAllByRole('checkbox').forEach((checkbox) => expect(checkbox).not.toBeChecked());
  });

  test('Submit with a repeat and nothing else filled shows its messages, focus in screen order', () => {
    renderDialog();
    type('Repeat', 'EVERY_N_WEEKS');

    click('Submit');

    expect(screen.getByText('Enter an amount')).toBeInTheDocument();
    expect(screen.getByText('Repeat every 1 to 52 weeks')).toBeInTheDocument();
    expect(screen.getByText('Choose when it ends')).toBeInTheDocument();
    expect(field('Number of weeks')).toHaveAttribute('aria-invalid', 'true');
    expect(field('Number of weeks')).toHaveAccessibleDescription('Repeat every 1 to 52 weeks');
    expect(field('Amount ($)')).toHaveFocus();

    type('Amount ($)', '1200');
    choose('Income');
    click('Submit');
    expect(field('Number of weeks')).toHaveFocus();

    type('Number of weeks', '2');
    click('Submit');
    expect(screen.queryByText('Repeat every 1 to 52 weeks')).toBeNull();
    expect(radio('No end date')).toHaveFocus();

    choose('Until');
    click('Submit');
    expect(screen.getByText('Enter an end date')).toBeInTheDocument();
    expect(field('End date')).toHaveFocus();
    expect(addAdjustment).not.toHaveBeenCalled();
  });

  test('the monthly fields check their choices in screen order', () => {
    renderDialog();
    type('Amount ($)', '1200');
    choose('Income');
    type('Repeat', 'MONTHLY_WEEKDAYS');
    choose('No end date');

    click('Submit');
    expect(screen.getByText('Choose a weekday')).toBeInTheDocument();
    expect(screen.getByText('Choose at least one week')).toBeInTheDocument();
    expect(field('Weekday')).toHaveFocus();

    type('Weekday', 'FRIDAY');
    click('Submit');
    expect(box('1st')).toHaveFocus();

    type('Repeat', 'MONTHLY_DAYS');
    tick('8');
    click('Submit');
    expect(screen.getByText('Choose at least one day')).toBeInTheDocument();
    expect(box('1')).toHaveFocus();
  });

  test('shows when a repeat has no dates before its end date', () => {
    renderDialog();
    type('Amount ($)', '1200');
    choose('Income');
    type('Date', '2026-12-10');
    type('Repeat', 'MONTHLY_DAYS');
    tick('10');
    tick('1');
    choose('Until');
    type('End date', '2026-12-25');

    click('Submit');

    expect(screen.getByText('This repeat has no dates before its end date')).toBeInTheDocument();
    expect(field('End date')).toHaveFocus();
  });

  test('the summary shows the repeat, its first three dates and when it starts', () => {
    renderDialog();
    fillPaycheck();

    click('Submit');

    const dialog = summary();
    expect(within(dialog).getByText('Repeats')).toBeInTheDocument();
    expect(within(dialog).getByText('Every 2 weeks, no end date')).toBeInTheDocument();
    expect(within(dialog).getByText('First dates')).toBeInTheDocument();
    expect(within(dialog).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'December 4, 2026',
      'December 18, 2026',
      'January 1, 2027',
    ]);
    expect(
      within(dialog).getByText('This will add $1,200.00 to your balance every 2 weeks, starting December 4, 2026.')
    ).toBeInTheDocument();
  });

  test('an expense repeat subtracts, starting on its first date, and lists fewer dates when there are fewer', () => {
    renderDialog();
    type('Amount ($)', '1200');
    type('Date', '2026-12-10');
    choose('Expense');
    type('Repeat', 'MONTHLY_WEEKDAYS');
    type('Weekday', 'FRIDAY');
    tick('1st');
    choose('Until');
    type('End date', '2027-03-01');

    click('Submit');

    const dialog = summary();
    expect(within(dialog).getByText('Monthly on the 1st Friday, until March 1, 2027')).toBeInTheDocument();
    expect(within(dialog).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'January 1, 2027',
      'February 5, 2027',
    ]);
    expect(
      within(dialog).getByText(
        'This will subtract $1,200.00 from your balance monthly on the 1st Friday, starting January 1, 2027.'
      )
    ).toBeInTheDocument();
  });

  test('a single entry has no repeat rows', () => {
    renderDialog();
    fillValid();

    click('Submit');

    expect(within(summary()).queryByText('Repeats')).toBeNull();
    expect(within(summary()).queryByText('First dates')).toBeNull();
  });

  test('Confirm sends the repeat and calls onSaved', async () => {
    const saved = { id: 9, date: '2026-12-04', amount: '1200.00', repeatCount: 657 };
    addAdjustment.mockResolvedValue(saved);
    const { onSaved } = renderDialog();
    fillPaycheck();
    click('Submit');

    click('Confirm');

    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(saved));
    expect(addAdjustment).toHaveBeenCalledWith({
      date: '2026-12-04',
      amount: '1200.00',
      type: 'INCOME',
      planned: true,
      description: 'Paycheck',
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

  test('a double Confirm sends a repeat once', () => {
    addAdjustment.mockReturnValue(new Promise(() => {}));
    renderDialog();
    fillPaycheck();
    click('Submit');

    click('Confirm');
    fireEvent.click(screen.getByRole('button', { name: 'Saving…' }));

    expect(addAdjustment).toHaveBeenCalledTimes(1);
  });

  test('Continue editing keeps the repeat choices', () => {
    renderDialog();
    fillPaycheck();
    click('Submit');

    click('Continue editing');

    expect(field('Repeat')).toHaveDisplayValue('Every N weeks');
    expect(field('Number of weeks')).toHaveValue(2);
    expect(radio('No end date')).toBeChecked();
    expect(radio('Unplanned')).toBeDisabled();
  });
});
