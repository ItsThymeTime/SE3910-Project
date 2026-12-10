import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import DeleteAdjustmentDialog from './DeleteAdjustmentDialog';
import { deleteAdjustment } from '../services/adjustmentService';
import { ApiError } from '../services/apiClient';

jest.mock('../services/adjustmentService');

const day = [
  { id: 11, date: '2026-12-03', amount: '45.00', type: 'EXPENSE', planned: false, description: 'Groceries' },
  { id: 12, date: '2026-12-03', amount: '950.00', type: 'INCOME', planned: true, description: null },
];

function makeCallbacks() {
  return {
    onDeleted: jest.fn(),
    onEntryMissing: jest.fn(),
    onBack: jest.fn(),
    onDone: jest.fn(),
    onSessionExpired: jest.fn(),
  };
}

function renderDialog(props = {}) {
  const callbacks = makeCallbacks();
  const view = render(<DeleteAdjustmentDialog dateKey="2026-12-03" adjustments={day} {...callbacks} {...props} />);
  const rerenderWith = (adjustments) =>
    view.rerender(<DeleteAdjustmentDialog dateKey="2026-12-03" adjustments={adjustments} {...callbacks} {...props} />);
  return { ...callbacks, rerenderWith };
}

const select = () => screen.getByLabelText('Entry');
const box = () => screen.getByLabelText('Type DELETE to confirm');
const button = (name) => screen.getByRole('button', { name });
const click = (name) => fireEvent.click(button(name));
const choose = (id) => fireEvent.change(select(), { target: { value: String(id) } });
const typeText = (text) => fireEvent.change(box(), { target: { value: text } });
const pressEsc = () => fireEvent.keyDown(document, { key: 'Escape' });
const submitForm = () => fireEvent.submit(box().closest('form'));
const buttonNames = () =>
  within(screen.getByRole('dialog'))
    .getAllByRole('button')
    .map((b) => b.getAttribute('aria-label') ?? b.textContent);

/** Chooses entry 11 and goes to step 2. */
function toStepTwo(id = 11) {
  choose(id);
  click('Delete');
}

beforeEach(() => {
  deleteAdjustment.mockReset();
});

test('starts on step 1 with nothing chosen and Delete disabled', () => {
  renderDialog();

  expect(screen.getByRole('dialog', { name: 'Delete an entry' })).toBeInTheDocument();
  expect(screen.getByText('Entries on Thursday, December 3, 2026')).toBeInTheDocument();
  expect(select()).toHaveValue('');
  expect(select()).toHaveFocus();
  expect(button('Delete')).toBeDisabled();
});

test('each option shows name, type and signed amount, and no description reads Balance change', () => {
  renderDialog();

  expect(within(select()).getAllByRole('option').map((o) => o.textContent)).toEqual([
    'Choose an entry…',
    'Groceries · Expense · −$45.00',
    'Balance change · Income · +$950.00',
  ]);
});

test('choosing an entry shows its summary and enables Delete', () => {
  renderDialog();

  choose(11);

  expect(screen.getByText('Expense · Unplanned')).toBeInTheDocument();
  expect(screen.getByText('−$45.00')).toBeInTheDocument();
  expect(button('Delete')).toBeEnabled();
  expect(screen.getByRole('option', { name: 'Choose an entry…' })).toBeDisabled();
});

test.each([
  ['Cancel', () => click('Cancel')],
  ['Esc', pressEsc],
  ['×', () => click('Close dialog')],
])('%s on step 1 calls onBack', (_, act) => {
  const { onBack } = renderDialog();

  act();

  expect(onBack).toHaveBeenCalledTimes(1);
});

test('Delete moves to step 2 with an empty, focused box and the entry summary', () => {
  renderDialog();

  toStepTwo();

  expect(screen.getByRole('dialog', { name: 'Confirm deletion' })).toBeInTheDocument();
  expect(screen.getByText("This can't be undone.")).toBeInTheDocument();
  expect(screen.getByText('Groceries')).toBeInTheDocument();
  expect(box()).toHaveValue('');
  expect(box()).toHaveFocus();
  expect(box()).toHaveAttribute('autocapitalize', 'characters');
  expect(box()).toHaveAttribute('autocomplete', 'off');
  expect(box()).toHaveAttribute('autocorrect', 'off');
  expect(box()).toHaveAttribute('spellcheck', 'false');
});

test.each([
  ['delete', false],
  ['DELETE ', false],
  [' DELETE', false],
  ['DELET', false],
  ['DELETE', true],
])('Delete entry is enabled only for exactly DELETE (%j → %s)', (text, enabled) => {
  renderDialog();
  toStepTwo();

  typeText(text);

  expect(button('Delete entry').disabled).toBe(!enabled);
});

test('submitting the form only deletes when the text matches', () => {
  deleteAdjustment.mockReturnValue(new Promise(() => {}));
  renderDialog();
  toStepTwo();

  typeText('DELET');
  submitForm();
  expect(deleteAdjustment).not.toHaveBeenCalled();

  typeText('DELETE');
  submitForm();
  expect(deleteAdjustment).toHaveBeenCalledTimes(1);
  expect(deleteAdjustment).toHaveBeenCalledWith(11, 'ONE');
});

test.each([
  ['Cancel', () => click('Cancel')],
  ['Esc', pressEsc],
  ['×', () => click('Close dialog')],
])('%s on step 2 goes back to step 1 with the same entry chosen, and step 2 starts empty again', (_, act) => {
  const { onBack } = renderDialog();
  toStepTwo();
  typeText('DELETE');

  act();

  expect(screen.getByRole('dialog', { name: 'Delete an entry' })).toBeInTheDocument();
  expect(select()).toHaveValue('11');
  expect(select()).toHaveFocus();
  expect(onBack).not.toHaveBeenCalled();
  click('Delete');
  expect(box()).toHaveValue('');
});

test('while deleting, the buttons are disabled, the button reads Deleting…, and Esc is ignored', () => {
  deleteAdjustment.mockReturnValue(new Promise(() => {}));
  renderDialog();
  toStepTwo();
  typeText('DELETE');

  click('Delete entry');

  expect(button('Deleting…')).toBeDisabled();
  expect(button('Cancel')).toBeDisabled();
  pressEsc();
  click('Close dialog');
  expect(screen.getByRole('dialog', { name: 'Confirm deletion' })).toBeInTheDocument();
});

test('sends one request even if the form is submitted twice', () => {
  deleteAdjustment.mockReturnValue(new Promise(() => {}));
  renderDialog();
  toStepTwo();
  typeText('DELETE');

  submitForm();
  submitForm();

  expect(deleteAdjustment).toHaveBeenCalledTimes(1);
});

test('success calls onDeleted with the entry and shows step 3, even after the list drops it', async () => {
  deleteAdjustment.mockResolvedValue(null);
  const { onDeleted, rerenderWith } = renderDialog();
  toStepTwo();
  typeText('DELETE');

  click('Delete entry');

  await screen.findByRole('dialog', { name: 'Entry deleted' });
  expect(onDeleted).toHaveBeenCalledWith(day[0]);
  rerenderWith([day[1]]);
  expect(screen.getByText('Groceries', { selector: 'strong' })).toBeInTheDocument();
  expect(
    screen.getByText(
      (_, element) =>
        element.tagName === 'P' &&
        element.textContent === 'Groceries (−$45.00) on Thursday, December 3, 2026 was deleted.'
    )
  ).toBeInTheDocument();
  expect(button('OK')).toHaveFocus();
});

test.each([
  ['OK', () => click('OK')],
  ['Esc', pressEsc],
  ['×', () => click('Close dialog')],
])('%s on step 3 calls onDone', async (_, act) => {
  deleteAdjustment.mockResolvedValue(null);
  const { onDone, onBack } = renderDialog();
  toStepTwo();
  typeText('DELETE');
  click('Delete entry');
  await screen.findByRole('dialog', { name: 'Entry deleted' });

  act();

  expect(onDone).toHaveBeenCalledTimes(1);
  expect(onBack).not.toHaveBeenCalled();
});

test('a 401 calls onSessionExpired', async () => {
  deleteAdjustment.mockRejectedValue(new ApiError(401, 'x'));
  const { onSessionExpired, onDeleted } = renderDialog();
  toStepTwo();
  typeText('DELETE');

  click('Delete entry');

  await waitFor(() => expect(onSessionExpired).toHaveBeenCalledTimes(1));
  expect(onDeleted).not.toHaveBeenCalled();
});

test('a 404 calls onEntryMissing and returns to step 1 with the message and nothing chosen', async () => {
  deleteAdjustment.mockRejectedValue(new ApiError(404, 'This entry no longer exists'));
  const { onEntryMissing, onDeleted } = renderDialog();
  toStepTwo();
  typeText('DELETE');

  click('Delete entry');

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'This entry no longer exists. It may have been deleted already.'
  );
  expect(onEntryMissing).toHaveBeenCalledTimes(1);
  expect(onDeleted).not.toHaveBeenCalled();
  expect(screen.getByRole('dialog', { name: 'Delete an entry' })).toBeInTheDocument();
  expect(select()).toHaveValue('');
  expect(button('Delete')).toBeDisabled();
});

test('with no entries left, step 1 says so and offers only Cancel', () => {
  renderDialog({ adjustments: [] });

  expect(screen.getByText('There are no entries left on this day.')).toBeInTheDocument();
  expect(screen.queryByRole('combobox')).toBeNull();
  expect(buttonNames()).toEqual(['Close dialog', 'Cancel']);
});

test('other errors stay on step 2 with an alert and keep the typed text', async () => {
  deleteAdjustment.mockRejectedValue(new ApiError(0, 'Could not reach the server. Is the backend running?'));
  renderDialog();
  toStepTwo();
  typeText('DELETE');

  click('Delete entry');

  expect(await screen.findByRole('alert')).toHaveTextContent('Could not reach the server. Is the backend running?');
  expect(screen.getByRole('dialog', { name: 'Confirm deletion' })).toBeInTheDocument();
  expect(box()).toHaveValue('DELETE');
  expect(button('Delete entry')).toBeEnabled();
});

test('two identical entries: deleting the second sends its id', () => {
  deleteAdjustment.mockReturnValue(new Promise(() => {}));
  const coffee = { date: '2026-12-03', amount: '3.00', type: 'EXPENSE', planned: false, description: 'Coffee' };
  renderDialog({ adjustments: [{ id: 21, ...coffee }, { id: 22, ...coffee }] });

  toStepTwo(22);
  typeText('DELETE');
  click('Delete entry');

  expect(deleteAdjustment).toHaveBeenCalledWith(22, 'ONE');
});

test('if the chosen entry leaves the list, the choice is cleared', () => {
  const { rerenderWith } = renderDialog();
  choose(11);

  rerenderWith([day[1]]);

  expect(select()).toHaveValue('');
  expect(button('Delete')).toBeDisabled();
});

const repeat = {
  seriesId: 7, kind: 'EVERY_N_WEEKS', intervalWeeks: 2, monthDays: null, weekday: null,
  weekOrdinals: null, startDate: '2026-12-04', endDate: null, scheduledDate: '2026-12-18',
};
const copy = { id: 31, date: '2026-12-18', amount: '1200.00', type: 'INCOME', planned: true, description: 'Paycheck', repeat };
const withCopy = { dateKey: '2026-12-18', adjustments: [copy] };

function toScope() {
  choose(31);
  click('Delete');
}

test('a single entry skips the scope step', () => {
  renderDialog({ adjustments: [{ ...day[0], repeat: null }] });
  toStepTwo();
  expect(screen.getByRole('dialog', { name: 'Confirm deletion' })).toBeInTheDocument();
});

test('a copy shows the scope step, with the repeat line and focus on Delete only this entry', () => {
  renderDialog(withCopy);
  toScope();

  expect(screen.getByRole('dialog', { name: 'This entry repeats' })).toBeInTheDocument();
  expect(screen.getByText('Repeats Every 2 weeks, no end date')).toBeInTheDocument();
  expect(button('Delete only this entry')).toHaveFocus();
  expect(button('Delete this and all future entries')).toBeInTheDocument();
});

test.each([
  ['Cancel', () => click('Cancel')],
  ['Esc', pressEsc],
  ['×', () => click('Close dialog')],
])('%s on the scope step returns to the pick with the entry still chosen', (_, act) => {
  const { onBack } = renderDialog(withCopy);
  toScope();

  act();

  expect(screen.getByRole('dialog', { name: 'Delete an entry' })).toBeInTheDocument();
  expect(select()).toHaveValue('31');
  expect(onBack).not.toHaveBeenCalled();
});

test('the drop-down label ends with Repeats for copies', () => {
  renderDialog(withCopy);
  expect(within(select()).getAllByRole('option')[1].textContent).toBe('Paycheck · Income · +$1,200.00 · Repeats');
});

test('FUTURE shows the warning, sends FUTURE and reports Repeat stopped', async () => {
  deleteAdjustment.mockResolvedValue(null);
  const { onDeleted } = renderDialog(withCopy);
  toScope();
  click('Delete this and all future entries');

  expect(screen.getByRole('dialog', { name: 'Confirm deletion' })).toBeInTheDocument();
  expect(
    screen.getByText("This will delete this entry and every later one in this repeat. Earlier ones stay. This can't be undone.")
  ).toBeInTheDocument();
  typeText('DELETE');
  click('Delete entry');

  await screen.findByRole('dialog', { name: 'Repeat stopped' });
  expect(deleteAdjustment).toHaveBeenCalledWith(31, 'FUTURE');
  expect(onDeleted).toHaveBeenCalledWith(copy);
  expect(
    screen.getByText(
      (_, element) =>
        element.tagName === 'P' &&
        element.textContent === 'Paycheck (+$1,200.00) on December 18, 2026 and every later one were deleted.'
    )
  ).toBeInTheDocument();
  expect(button('OK')).toHaveFocus();
});

test('ONE on a copy sends ONE and keeps the Entry deleted text', async () => {
  deleteAdjustment.mockResolvedValue(null);
  renderDialog(withCopy);
  toScope();
  click('Delete only this entry');
  typeText('DELETE');
  click('Delete entry');

  await screen.findByRole('dialog', { name: 'Entry deleted' });
  expect(deleteAdjustment).toHaveBeenCalledWith(31, 'ONE');
});

test.each(['Cancel', 'Esc'])('%s on confirm returns to the scope step for a copy', (how) => {
  renderDialog(withCopy);
  toScope();
  click('Delete this and all future entries');

  if (how === 'Cancel') {
    click('Cancel');
  } else {
    pressEsc();
  }

  expect(screen.getByRole('dialog', { name: 'This entry repeats' })).toBeInTheDocument();
  expect(button('Delete only this entry')).toHaveFocus();
});

test.each(['ONE', 'FUTURE'])('a 404 for scope %s returns to the pick with the message', async (scope) => {
  deleteAdjustment.mockRejectedValue(new ApiError(404, 'gone'));
  const { onEntryMissing } = renderDialog(withCopy);
  toScope();
  click(scope === 'ONE' ? 'Delete only this entry' : 'Delete this and all future entries');
  typeText('DELETE');
  click('Delete entry');

  expect(await screen.findByRole('alert')).toHaveTextContent('This entry no longer exists. It may have been deleted already.');
  expect(onEntryMissing).toHaveBeenCalledTimes(1);
  expect(select()).toHaveValue('');
});

test.each(['ONE', 'FUTURE'])('a 401 for scope %s calls onSessionExpired', async (scope) => {
  deleteAdjustment.mockRejectedValue(new ApiError(401, 'x'));
  const { onSessionExpired } = renderDialog(withCopy);
  toScope();
  click(scope === 'ONE' ? 'Delete only this entry' : 'Delete this and all future entries');
  typeText('DELETE');
  click('Delete entry');

  await waitFor(() => expect(onSessionExpired).toHaveBeenCalledTimes(1));
});
