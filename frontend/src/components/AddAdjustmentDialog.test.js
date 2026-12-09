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
