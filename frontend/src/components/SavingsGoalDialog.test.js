import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import SavingsGoalDialog from './SavingsGoalDialog';
import { setSavingsGoal } from '../services/savingsGoalService';
import { ApiError } from '../services/apiClient';

jest.mock('../services/savingsGoalService');

const currentGoal = {
  monthlyAmount: '300.00',
  months: 12,
  startDate: '2026-12-01',
  lastMonth: '2027-11',
  target: '600.00',
  difference: '0.00',
  status: 'ON_TARGET',
};

function renderDialog(props = {}) {
  const callbacks = { onSaved: jest.fn(), onClose: jest.fn(), onSessionExpired: jest.fn() };
  render(<SavingsGoalDialog currentGoal={null} {...callbacks} {...props} />);
  return callbacks;
}

const field = (label) => screen.getByLabelText(label);
const type = (label, value) => fireEvent.change(field(label), { target: { value } });
const click = (name) => fireEvent.click(screen.getByRole('button', { name }));
const pressEsc = () => fireEvent.keyDown(document, { key: 'Escape' });
const totalLine = () => screen.queryByText(/in total$/);

function fillValid() {
  type('Amount per month ($)', '300');
  type('Length (months)', '12');
}

beforeEach(() => {
  setSavingsGoal.mockReset();
});

test('opens titled Set savings goal with nothing filled and the cursor in Amount per month', () => {
  renderDialog();

  expect(screen.getByRole('dialog', { name: 'Set savings goal' })).toBeInTheDocument();
  expect(field('Amount per month ($)')).toHaveValue('');
  expect(field('Length (months)')).toHaveValue('');
  expect(field('Amount per month ($)')).toHaveFocus();
  expect(screen.queryByText(/Your current goal/)).not.toBeInTheDocument();
});

test('Change savings goal shows the current goal line', () => {
  renderDialog({ currentGoal });

  expect(screen.getByRole('dialog', { name: 'Change savings goal' })).toBeInTheDocument();
  expect(
    screen.getByText('Your current goal: $300.00 a month through November 2027. The new goal replaces it from today.')
  ).toBeInTheDocument();
  expect(field('Amount per month ($)')).toHaveValue('');
});

test('Save with nothing filled shows both field errors and sends nothing', () => {
  renderDialog();

  click('Save');

  expect(screen.getByText('Enter an amount')).toBeInTheDocument();
  expect(screen.getByText('Enter a length from 1 to 120 months')).toBeInTheDocument();
  expect(field('Amount per month ($)')).toHaveFocus();
  expect(setSavingsGoal).not.toHaveBeenCalled();
});

test('focus goes to Length when only the length has a problem', () => {
  renderDialog();
  type('Amount per month ($)', '300');
  type('Length (months)', '121');

  click('Save');

  expect(field('Length (months)')).toHaveFocus();
  expect(field('Length (months)')).toHaveAttribute('aria-invalid', 'true');
  expect(setSavingsGoal).not.toHaveBeenCalled();
});

test('shows the total only when both fields are valid', () => {
  renderDialog();
  expect(totalLine()).not.toBeInTheDocument();

  type('Amount per month ($)', '300');
  expect(totalLine()).not.toBeInTheDocument();

  type('Length (months)', '12');
  expect(screen.getByText('$300.00 a month for 12 months = $3,600.00 in total')).toBeInTheDocument();

  type('Length (months)', '0');
  expect(totalLine()).not.toBeInTheDocument();
});

test('total is exact to the cent', () => {
  renderDialog();

  type('Amount per month ($)', '0.10');
  type('Length (months)', '3');

  expect(screen.getByText('$0.10 a month for 3 months = $0.30 in total')).toBeInTheDocument();
});

test('a one-month goal says "1 month"', () => {
  renderDialog();

  type('Amount per month ($)', '50');
  type('Length (months)', '1');

  expect(screen.getByText('$50.00 a month for 1 month = $50.00 in total')).toBeInTheDocument();
});

test('Save sends the cleaned values, then calls onSaved', async () => {
  const summary = { ...currentGoal, startDate: '2026-12-08' };
  setSavingsGoal.mockResolvedValue(summary);
  const { onSaved, onClose } = renderDialog();
  type('Amount per month ($)', ' $300 ');
  type('Length (months)', ' 12 ');

  click('Save');

  await waitFor(() => expect(onSaved).toHaveBeenCalledWith(summary));
  expect(setSavingsGoal).toHaveBeenCalledWith({ monthlyAmount: '300.00', months: 12 });
  expect(onClose).not.toHaveBeenCalled();
});

test('sends one request even if Save is pressed twice', () => {
  setSavingsGoal.mockReturnValue(new Promise(() => {}));
  renderDialog();
  fillValid();

  const form = field('Amount per month ($)').closest('form');
  fireEvent.submit(form);
  fireEvent.submit(form);

  expect(setSavingsGoal).toHaveBeenCalledTimes(1);
});

test('while saving, both buttons are disabled and Esc is ignored', () => {
  setSavingsGoal.mockReturnValue(new Promise(() => {}));
  const { onClose } = renderDialog();
  fillValid();

  click('Save');

  expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
  pressEsc();
  click('Close dialog');
  expect(onClose).not.toHaveBeenCalled();
  expect(screen.getByRole('dialog', { name: 'Set savings goal' })).toBeInTheDocument();
});

test('a 401 calls onSessionExpired', async () => {
  setSavingsGoal.mockRejectedValue(new ApiError(401, 'Not logged in'));
  const { onSessionExpired, onSaved } = renderDialog();
  fillValid();

  click('Save');

  await waitFor(() => expect(onSessionExpired).toHaveBeenCalled());
  expect(onSaved).not.toHaveBeenCalled();
});

test.each([
  [409, 'Add your starting balance before setting a savings goal'],
  [500, 'Request failed (error 500)'],
])('a %p error shows the message in an alert and stays open', async (status, message) => {
  setSavingsGoal.mockRejectedValue(new ApiError(status, message));
  const { onSaved, onClose } = renderDialog();
  fillValid();

  click('Save');

  expect(await screen.findByRole('alert')).toHaveTextContent(message);
  expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
  expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled();
  expect(field('Amount per month ($)')).toHaveValue('300');
  expect(onSaved).not.toHaveBeenCalled();
  expect(onClose).not.toHaveBeenCalled();
});

test('Cancel, Esc and × call onClose', () => {
  const { onClose } = renderDialog();

  click('Cancel');
  pressEsc();
  click('Close dialog');

  expect(onClose).toHaveBeenCalledTimes(3);
});
