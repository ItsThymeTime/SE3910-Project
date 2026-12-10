import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import EditAdjustmentDialog from './EditAdjustmentDialog';
import { editAdjustment } from '../services/adjustmentService';
import { ApiError } from '../services/apiClient';

jest.mock('../services/adjustmentService');

const single = {
  id: 11, date: '2026-12-19', amount: '45.00', type: 'EXPENSE', planned: false,
  description: 'Groceries', startingBalance: false, repeat: null,
};
const everyTwoWeeks = {
  seriesId: 7, kind: 'EVERY_N_WEEKS', intervalWeeks: 2, monthDays: null, weekday: null,
  weekOrdinals: null, startDate: '2026-12-04', endDate: null, scheduledDate: '2026-12-18',
};
/** A copy of a paycheck repeat that was moved from its scheduled Dec 18 to Dec 19. */
const copy = {
  id: 31, date: '2026-12-19', amount: '1200.00', type: 'INCOME', planned: true,
  description: 'Paycheck', startingBalance: false, repeat: everyTwoWeeks,
};
const monthlyRent = {
  id: 32, date: '2026-12-19', amount: '950.00', type: 'EXPENSE', planned: true, description: 'Rent',
  startingBalance: false,
  repeat: {
    seriesId: 8, kind: 'MONTHLY_DAYS', intervalWeeks: null, monthDays: ['1', 'LAST'], weekday: null,
    weekOrdinals: null, startDate: '2026-12-01', endDate: '2027-06-30', scheduledDate: '2026-12-19',
  },
};
const startingBalance = {
  id: 41, date: '2026-12-19', amount: '1500.00', type: 'INCOME', planned: false,
  description: 'Starting balance', startingBalance: true, repeat: null,
};

function renderDialog(adjustments = [single, copy]) {
  const callbacks = {
    onEdited: jest.fn(),
    onEntryMissing: jest.fn(),
    onBack: jest.fn(),
    onDone: jest.fn(),
    onSessionExpired: jest.fn(),
  };
  const view = render(<EditAdjustmentDialog dateKey="2026-12-19" adjustments={adjustments} {...callbacks} />);
  const rerenderWith = (list) =>
    view.rerender(<EditAdjustmentDialog dateKey="2026-12-19" adjustments={list} {...callbacks} />);
  return { ...callbacks, rerenderWith };
}

const dialog = (name) => screen.getByRole('dialog', { name });
const button = (name) => screen.getByRole('button', { name });
const click = (name) => fireEvent.click(button(name));
const field = (label) => screen.getByLabelText(label);
const type = (label, value) => fireEvent.change(field(label), { target: { value } });
const radio = (name) => screen.getByRole('radio', { name });
const box = (name) => screen.getByRole('checkbox', { name });
const pressEsc = () => fireEvent.keyDown(document, { key: 'Escape' });
const select = () => screen.getByLabelText('Entry');
const choose = (id) => fireEvent.change(select(), { target: { value: String(id) } });
/** The detail shown next to a term in the "Check your changes" list, or null. */
const row = (term) => {
  const dt = within(dialog('Check your changes')).queryByText(term, { selector: 'dt' });
  return dt ? dt.nextElementSibling.textContent : null;
};
const ONE_NOTE = "Changes only this entry. To change the repeat, choose 'Edit this and all future entries'.";

/** Picks the entry and goes to the form (for a copy, through the scope step). */
function toForm(id, scopeButton) {
  choose(id);
  click('Next');
  if (scopeButton) {
    click(scopeButton);
  }
}

function toCheck(id, scopeButton) {
  toForm(id, scopeButton);
  click('Submit');
}

beforeEach(() => {
  editAdjustment.mockReset();
});

describe('pick', () => {
  test('starts on "Edit an entry" with nothing chosen, Next disabled and focus in the drop-down', () => {
    renderDialog();

    expect(dialog('Edit an entry')).toBeInTheDocument();
    expect(screen.getByText('Entries on Saturday, December 19, 2026')).toBeInTheDocument();
    expect(select()).toHaveValue('');
    expect(select()).toHaveFocus();
    expect(button('Next')).toBeDisabled();
    expect(within(select()).getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Choose an entry…',
      'Groceries · Expense · −$45.00',
      'Paycheck · Income · +$1,200.00 · Repeats',
    ]);
  });

  test('choosing an entry shows its summary and enables Next', () => {
    renderDialog();

    choose(31);

    expect(screen.getByText('Repeats every 2 weeks, no end date')).toBeInTheDocument();
    expect(button('Next')).toBeEnabled();
  });

  test.each([
    ['Cancel', () => click('Cancel')],
    ['Esc', pressEsc],
    ['×', () => click('Close dialog')],
  ])('%s calls onBack', (_, act) => {
    const { onBack } = renderDialog();

    act();

    expect(onBack).toHaveBeenCalledTimes(1);
  });
});

describe('scope', () => {
  test('a single entry goes straight to the form', () => {
    renderDialog();

    toForm(11);

    expect(dialog('Edit entry')).toBeInTheDocument();
  });

  test('a copy asks first, with focus on Edit only this entry', () => {
    renderDialog();

    choose(31);
    click('Next');

    expect(dialog('This entry repeats')).toBeInTheDocument();
    expect(screen.getByText('Paycheck')).toBeInTheDocument();
    expect(button('Edit only this entry')).toHaveFocus();
    expect(button('Edit this and all future entries')).toBeInTheDocument();
  });

  test.each([
    ['Cancel', () => click('Cancel')],
    ['Esc', pressEsc],
  ])('%s goes back to the pick with the copy still chosen', (_, act) => {
    const { onBack } = renderDialog();
    choose(31);
    click('Next');

    act();

    expect(dialog('Edit an entry')).toBeInTheDocument();
    expect(select()).toHaveValue('31');
    expect(onBack).not.toHaveBeenCalled();
  });
});

describe('form pre-fill and locks', () => {
  test("a single entry: its own values, Does not repeat, no Ends, nothing locked, cursor in Amount", () => {
    renderDialog();

    toForm(11);

    expect(field('Amount ($)')).toHaveValue('45.00');
    expect(field('Amount ($)')).toHaveFocus();
    expect(field('Description (optional)')).toHaveValue('Groceries');
    expect(field('Date')).toHaveValue('2026-12-19');
    expect(radio('Expense')).toBeChecked();
    expect(radio('Unplanned')).toBeChecked();
    expect(field('Repeat')).toHaveValue('NONE');
    expect(radio('No end date')).not.toBeChecked();
    expect(radio('Until')).not.toBeChecked();
    [radio('Income'), radio('Expense'), radio('Planned'), radio('Unplanned'), field('Repeat')].forEach((control) =>
      expect(control).toBeEnabled()
    );
    expect(screen.queryByText(ONE_NOTE)).toBeNull();
  });

  test('only this entry: its own date, the repeat shown, and type, timing, repeat and ends greyed out with the note', () => {
    renderDialog();

    toForm(31, 'Edit only this entry');

    expect(dialog('Edit entry')).toBeInTheDocument();
    expect(field('Date')).toHaveValue('2026-12-19');
    expect(field('Amount ($)')).toHaveValue('1200.00');
    expect(radio('Income')).toBeChecked();
    expect(radio('Planned')).toBeChecked();
    expect(field('Repeat')).toHaveValue('EVERY_N_WEEKS');
    expect(field('Number of weeks')).toHaveValue(2);
    expect(radio('No end date')).toBeChecked();
    [
      radio('Income'), radio('Expense'), radio('Planned'), radio('Unplanned'),
      field('Repeat'), field('Number of weeks'), radio('No end date'), radio('Until'),
    ].forEach((control) => expect(control).toBeDisabled());
    [field('Amount ($)'), field('Description (optional)'), field('Date')].forEach((control) =>
      expect(control).toBeEnabled()
    );
    expect(screen.getByText(ONE_NOTE)).toBeInTheDocument();
  });

  test("this and all future: the scheduled date and the series' repeat, nothing locked", () => {
    renderDialog();

    toForm(31, 'Edit this and all future entries');

    expect(field('Date')).toHaveValue('2026-12-18');
    expect(field('Repeat')).toHaveValue('EVERY_N_WEEKS');
    expect(field('Number of weeks')).toHaveValue(2);
    expect(radio('No end date')).toBeChecked();
    [radio('Income'), radio('Expense'), field('Repeat'), field('Number of weeks'), radio('Until')].forEach((control) =>
      expect(control).toBeEnabled()
    );
    expect(screen.queryByText(ONE_NOTE)).toBeNull();
  });

  test('this and all future of a repeat with an end date: Until and its date, and the chosen days', () => {
    renderDialog([monthlyRent]);

    toForm(32, 'Edit this and all future entries');

    expect(field('Repeat')).toHaveValue('MONTHLY_DAYS');
    expect(box('1')).toBeChecked();
    expect(box('Last day')).toBeChecked();
    expect(box('15')).not.toBeChecked();
    expect(radio('Until')).toBeChecked();
    expect(field('End date')).toHaveValue('2027-06-30');
  });

  test('the starting balance: Income/Expense greyed out, the rest editable', () => {
    renderDialog([startingBalance]);

    toForm(41);

    expect(radio('Income')).toBeChecked();
    expect(radio('Income')).toBeDisabled();
    expect(radio('Expense')).toBeDisabled();
    expect(radio('Unplanned')).toBeEnabled();
    expect(field('Repeat')).toBeEnabled();
  });

  test.each([
    ['a single entry', 11, null, 'Edit an entry'],
    ['only this entry', 31, 'Edit only this entry', 'This entry repeats'],
    ['this and all future', 31, 'Edit this and all future entries', 'This entry repeats'],
  ])('Cancel on the form of %s goes back one step', (_, id, scopeButton, previous) => {
    const { onBack } = renderDialog();
    toForm(id, scopeButton);

    click('Cancel');

    expect(dialog(previous)).toBeInTheDocument();
    expect(onBack).not.toHaveBeenCalled();
  });

  test('a problem keeps the form and focuses the field', () => {
    renderDialog();
    toForm(11);
    type('Amount ($)', '');

    click('Submit');

    expect(screen.getByText('Enter an amount')).toBeInTheDocument();
    expect(field('Amount ($)')).toHaveFocus();
    expect(dialog('Edit entry')).toBeInTheDocument();
  });

  test("only this entry can move past the repeat's end date: the greyed-out repeat isn't checked", () => {
    renderDialog([monthlyRent]);
    toForm(32, 'Edit only this entry');
    type('Date', '2027-07-15');

    click('Submit');

    expect(dialog('Check your changes')).toBeInTheDocument();
  });
});

describe('check', () => {
  test('a single entry: the new values, a Before row, "Only this entry changes." and focus on Confirm', () => {
    renderDialog();
    toForm(11);
    type('Amount ($)', '50');

    click('Submit');

    expect(dialog('Check your changes')).toBeInTheDocument();
    expect(row('Amount')).toBe('$50.00');
    expect(row('Before')).toBe('Groceries, −$45.00, December 19, 2026');
    expect(row('Repeats')).toBeNull();
    expect(row('Part of')).toBeNull();
    expect(screen.getByText('Only this entry changes.')).toBeInTheDocument();
    expect(button('Confirm')).toHaveFocus();
  });

  test('a single entry turned into a repeat says so, with its first date', () => {
    renderDialog();
    toForm(11);
    type('Repeat', 'EVERY_N_WEEKS');
    type('Number of weeks', '2');
    fireEvent.click(radio('No end date'));

    click('Submit');

    expect(row('Repeats')).toBe('Every 2 weeks, no end date');
    expect(
      screen.getByText(
        'This entry becomes a repeat: it will subtract $45.00 from your balance every 2 weeks, starting December 19, 2026.'
      )
    ).toBeInTheDocument();
  });

  test('only this entry: Part of replaces Repeats and First dates, and only this entry changes', () => {
    renderDialog();

    toCheck(31, 'Edit only this entry');

    expect(row('Part of')).toBe('Repeats every 2 weeks');
    expect(row('Repeats')).toBeNull();
    expect(row('First dates')).toBeNull();
    expect(row('Before')).toBe('Paycheck, +$1,200.00, December 19, 2026');
    expect(screen.getByText('Only this entry changes.')).toBeInTheDocument();
  });

  test('this and all future, still repeating', () => {
    renderDialog();

    toCheck(31, 'Edit this and all future entries');

    expect(row('Repeats')).toBe('Every 2 weeks, no end date');
    expect(row('Part of')).toBeNull();
    expect(
      screen.getByText(
        'Entries of this repeat from December 18, 2026 on are replaced. Earlier ones stay. From then on it will add $1,200.00 to your balance every 2 weeks, starting December 18, 2026.'
      )
    ).toBeInTheDocument();
  });

  test('this and all future, changed to Does not repeat', () => {
    renderDialog();
    toForm(31, 'Edit this and all future entries');
    type('Repeat', 'NONE');

    click('Submit');

    expect(row('Repeats')).toBeNull();
    expect(
      screen.getByText(
        'Entries of this repeat from December 18, 2026 on are replaced by this one entry. Earlier ones stay.'
      )
    ).toBeInTheDocument();
  });

  test.each([
    ['Continue editing', () => click('Continue editing')],
    ['Esc', pressEsc],
  ])('%s goes back to the form with the typed values', (_, act) => {
    renderDialog();
    toForm(11);
    type('Amount ($)', '50');
    click('Submit');

    act();

    expect(dialog('Edit entry')).toBeInTheDocument();
    expect(field('Amount ($)')).toHaveValue('50');
    expect(field('Amount ($)')).toHaveFocus();
  });
});

describe('saving', () => {
  test('a single entry sends scope ONE with the whole body, then shows Entry updated', async () => {
    const saved = { ...single, amount: '50.00', repeatCount: null };
    editAdjustment.mockResolvedValue(saved);
    const { onEdited, onDone } = renderDialog();
    toForm(11);
    type('Amount ($)', '50');
    click('Submit');

    click('Confirm');

    await screen.findByRole('dialog', { name: 'Entry updated' });
    expect(editAdjustment).toHaveBeenCalledWith(11, 'ONE', {
      date: '2026-12-19',
      amount: '50.00',
      type: 'EXPENSE',
      planned: false,
      description: 'Groceries',
      repeat: null,
    });
    expect(onEdited).toHaveBeenCalledWith(saved);
    expect(screen.getByText((_, el) => el.tagName === 'P' && el.textContent === 'Groceries was updated.')).toBeInTheDocument();
    expect(button('OK')).toHaveFocus();
    click('OK');
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  test('a single entry turned into a repeat sends its repeat, still with scope ONE', async () => {
    editAdjustment.mockResolvedValue({ ...single, repeatCount: 100 });
    renderDialog();
    toForm(11);
    type('Repeat', 'EVERY_N_WEEKS');
    type('Number of weeks', '2');
    fireEvent.click(radio('No end date'));
    click('Submit');

    click('Confirm');

    await screen.findByRole('dialog', { name: 'Entry updated' });
    const [id, scope, body] = editAdjustment.mock.calls[0];
    expect([id, scope]).toEqual([11, 'ONE']);
    expect(body.planned).toBe(true);
    expect(body.repeat).toEqual({
      kind: 'EVERY_N_WEEKS', intervalWeeks: 2, monthDays: null, weekday: null, weekOrdinals: null,
      ends: 'NEVER', endDate: null,
    });
  });

  test('only this entry sends scope ONE with its own date and no repeat', async () => {
    editAdjustment.mockResolvedValue({ ...copy, repeatCount: null });
    renderDialog();
    toForm(31, 'Edit only this entry');
    type('Description (optional)', 'Bonus paycheck');
    click('Submit');

    click('Confirm');

    await screen.findByRole('dialog', { name: 'Entry updated' });
    expect(editAdjustment).toHaveBeenCalledWith(31, 'ONE', {
      date: '2026-12-19',
      amount: '1200.00',
      type: 'INCOME',
      planned: true,
      description: 'Bonus paycheck',
      repeat: null,
    });
    expect(screen.getByText((_, el) => el.tagName === 'P' && el.textContent === 'Bonus paycheck was updated.')).toBeInTheDocument();
  });

  test('this and all future sends scope FUTURE with the repeat, then shows Repeat updated', async () => {
    editAdjustment.mockResolvedValue({ ...copy, date: '2026-12-18', repeatCount: 100 });
    renderDialog();
    toCheck(31, 'Edit this and all future entries');

    click('Confirm');

    await screen.findByRole('dialog', { name: 'Repeat updated' });
    expect(editAdjustment).toHaveBeenCalledWith(31, 'FUTURE', {
      date: '2026-12-18',
      amount: '1200.00',
      type: 'INCOME',
      planned: true,
      description: 'Paycheck',
      repeat: {
        kind: 'EVERY_N_WEEKS', intervalWeeks: 2, monthDays: null, weekday: null, weekOrdinals: null,
        ends: 'NEVER', endDate: null,
      },
    });
    expect(screen.getByText((_, el) => el.tagName === 'P' && el.textContent === 'Paycheck was updated.')).toBeInTheDocument();
  });

  test('the done step keeps its text after the month reloads without the entry', async () => {
    editAdjustment.mockResolvedValue({ ...single, repeatCount: null });
    const { rerenderWith } = renderDialog();
    toCheck(11);
    click('Confirm');
    await screen.findByRole('dialog', { name: 'Entry updated' });

    rerenderWith([]);

    expect(screen.getByText((_, el) => el.tagName === 'P' && el.textContent === 'Groceries was updated.')).toBeInTheDocument();
  });

  test('a double Confirm sends once, and nothing can leave the step while saving', () => {
    editAdjustment.mockReturnValue(new Promise(() => {}));
    renderDialog();
    toCheck(11);

    click('Confirm');
    fireEvent.click(button('Saving…'));
    pressEsc();
    click('Close dialog');

    expect(editAdjustment).toHaveBeenCalledTimes(1);
    expect(button('Saving…')).toBeDisabled();
    expect(button('Continue editing')).toBeDisabled();
    expect(dialog('Check your changes')).toBeInTheDocument();
  });

  test("the server's overlap error shows on the check step, and Confirm can be tried again", async () => {
    editAdjustment.mockRejectedValue(
      new ApiError(400, 'Start after December 4, 2026, the last earlier entry of this repeat')
    );
    const { onEdited } = renderDialog();
    toForm(31, 'Edit this and all future entries');
    type('Date', '2026-12-01');
    click('Submit');

    click('Confirm');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Start after December 4, 2026, the last earlier entry of this repeat'
    );
    expect(dialog('Check your changes')).toBeInTheDocument();
    expect(button('Confirm')).toBeEnabled();
    expect(onEdited).not.toHaveBeenCalled();
  });

  test.each([
    ['a single entry', 11, null],
    ['only this entry', 31, 'Edit only this entry'],
    ['this and all future', 31, 'Edit this and all future entries'],
  ])('a 404 for %s returns to the pick with the message and nothing chosen', async (_, id, scopeButton) => {
    editAdjustment.mockRejectedValue(new ApiError(404, 'This entry no longer exists'));
    const { onEntryMissing, onEdited } = renderDialog();
    toCheck(id, scopeButton);

    click('Confirm');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This entry no longer exists. It may have been deleted already.'
    );
    expect(dialog('Edit an entry')).toBeInTheDocument();
    expect(select()).toHaveValue('');
    expect(button('Next')).toBeDisabled();
    expect(onEntryMissing).toHaveBeenCalledTimes(1);
    expect(onEdited).not.toHaveBeenCalled();
  });

  test('a 401 calls onSessionExpired', async () => {
    editAdjustment.mockRejectedValue(new ApiError(401, 'Not logged in'));
    const { onSessionExpired, onEdited } = renderDialog();
    toCheck(31, 'Edit this and all future entries');

    click('Confirm');

    await waitFor(() => expect(onSessionExpired).toHaveBeenCalledTimes(1));
    expect(onEdited).not.toHaveBeenCalled();
  });
});
