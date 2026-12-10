import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import App from './App';
import { getMe, login, logout } from './services/authService';
import { addAdjustment, deleteAdjustment, editAdjustment, getMonth, saveStartingBalance } from './services/adjustmentService';
import { ApiError } from './services/apiClient';
import { removeSavingsGoal, setSavingsGoal } from './services/savingsGoalService';
import { addLoanPayments, checkLoanPayments, estimateLoan } from './services/loanService';

// Replace the real backend calls with fakes we control.
jest.mock('./services/authService');
jest.mock('./services/adjustmentService');
jest.mock('./services/savingsGoalService');
jest.mock('./services/loanService');

// Matches a text line by everything it shows, even when part of it sits in a nested element.
const line = (text) => (_, el) => el?.tagName === 'P' && el.textContent === text;

const newUser = { username: 'testuser', firstName: 'Test', lastName: 'User', balance: '0.00', hasAdjustments: false };
const demoUser = { username: 'demouser', firstName: 'Demo', lastName: 'User', balance: '1663.60', hasAdjustments: true };

const decemberAdjustments = [
  { id: 1, date: '2026-12-01', amount: '1500.00', type: 'INCOME', planned: false, description: 'Starting balance' },
  { id: 2, date: '2026-12-01', amount: '950.00', type: 'EXPENSE', planned: true, description: 'Rent' },
];

function fillAndSubmit(username, password) {
  fireEvent.change(screen.getByLabelText('Username'), { target: { value: username } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: password } });
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
}

async function logInAs(me) {
  login.mockResolvedValue(me);
  fillAndSubmit(me.username, 'password123');
  await screen.findByRole('heading', { name: `Welcome, ${me.firstName} ${me.lastName}` });
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date(2026, 11, 8)); // "today" is Tuesday, December 8, 2026
  sessionStorage.clear();
  jest.resetAllMocks();
  getMe.mockResolvedValue(null);
  logout.mockResolvedValue(undefined);
  getMonth.mockResolvedValue([]);
});

afterEach(() => {
  jest.useRealTimers();
});

test('shows the login page when not logged in', async () => {
  render(<App />);

  expect(await screen.findByRole('heading', { name: 'Bank of SE3910' })).toBeInTheDocument();
  expect(getMe).toHaveBeenCalled();
});

test('shows the login page when the backend cannot be reached on load', async () => {
  getMe.mockRejectedValue(new ApiError(0, 'Could not reach the server. Is the backend running?'));
  render(<App />);

  expect(await screen.findByRole('heading', { name: 'Bank of SE3910' })).toBeInTheDocument();
});

test('logging in shows the calendar page with the welcome and balance', async () => {
  render(<App />);
  await screen.findByRole('heading', { name: 'Bank of SE3910' });

  await logInAs(newUser);

  expect(login).toHaveBeenCalledWith('testuser', 'password123');
  expect(screen.getByText('$0.00')).toBeInTheDocument();
  expect(screen.getByText('Current balance')).toBeInTheDocument();
  expect(await screen.findByRole('dialog', { name: 'Set your starting balance' })).toBeInTheDocument();
});

test('skip hides the starting balance pop-up until the next login', async () => {
  render(<App />);
  await screen.findByRole('heading', { name: 'Bank of SE3910' });
  await logInAs(newUser);

  fireEvent.click(await screen.findByRole('button', { name: 'Skip for now' }));
  expect(screen.queryByRole('dialog', { name: 'Set your starting balance' })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Log out' }));
  await screen.findByRole('heading', { name: 'Bank of SE3910' });
  await logInAs(newUser);

  expect(await screen.findByRole('dialog', { name: 'Set your starting balance' })).toBeInTheDocument();
});

test('saving the starting balance refreshes the balance and the month', async () => {
  render(<App />);
  await screen.findByRole('heading', { name: 'Bank of SE3910' });
  await logInAs(newUser);
  saveStartingBalance.mockResolvedValue({});
  getMe.mockResolvedValue({ ...newUser, balance: '1500.00', hasAdjustments: true });
  getMonth.mockResolvedValue([{ ...decemberAdjustments[0], date: '2026-12-08' }]);

  const dialog = await screen.findByRole('dialog', { name: 'Set your starting balance' });
  fireEvent.change(within(dialog).getByLabelText('Starting balance ($)'), { target: { value: '1500' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));

  expect(await screen.findByText('$1,500.00')).toBeInTheDocument();
  expect(saveStartingBalance).toHaveBeenCalledWith('1500.00');
  expect(screen.queryByRole('dialog', { name: 'Set your starting balance' })).not.toBeInTheDocument();
  expect(await screen.findByRole('button', { name: 'December 8, 1 balance change' })).toBeInTheDocument();
});

test('already-logged-in user goes straight to the calendar', async () => {
  getMe.mockResolvedValue(demoUser);
  render(<App />);

  expect(await screen.findByRole('heading', { name: 'Welcome, Demo User' })).toBeInTheDocument();
  expect(screen.getByText('$1,663.60')).toBeInTheDocument();
  expect(getMonth).toHaveBeenCalledWith(2026, 12);
  expect(screen.queryByRole('dialog', { name: 'Set your starting balance' })).not.toBeInTheDocument();
});

test('clicking a marked day opens its details', async () => {
  getMe.mockResolvedValue(demoUser);
  getMonth.mockResolvedValue(decemberAdjustments);
  render(<App />);

  fireEvent.click(await screen.findByRole('button', { name: 'December 1, 2 balance changes' }));

  const dialog = screen.getByRole('dialog', { name: 'Tuesday, December 1, 2026' });
  expect(within(dialog).getByText('Rent')).toBeInTheDocument();
});

test('month arrows load the next month', async () => {
  getMe.mockResolvedValue(demoUser);
  render(<App />);
  await screen.findByRole('heading', { name: 'December 2026' });

  fireEvent.click(screen.getByRole('button', { name: 'Next month' }));

  expect(await screen.findByRole('heading', { name: 'January 2027' })).toBeInTheDocument();
  expect(getMonth).toHaveBeenLastCalledWith(2027, 1);
});

test('shows an error when the month cannot be loaded', async () => {
  getMe.mockResolvedValue(demoUser);
  getMonth.mockRejectedValue(new ApiError(500, 'Request failed (error 500)'));
  render(<App />);

  expect(await screen.findByRole('alert')).toHaveTextContent('Request failed (error 500)');
});

test('log out returns to the login page', async () => {
  getMe.mockResolvedValue(demoUser);
  render(<App />);
  await screen.findByRole('heading', { name: 'Welcome, Demo User' });

  fireEvent.click(screen.getByRole('button', { name: 'Log out' }));

  expect(await screen.findByRole('heading', { name: 'Bank of SE3910' })).toBeInTheDocument();
  expect(logout).toHaveBeenCalled();
});

test('returns to login when saving the starting balance answers 401', async () => {
  render(<App />);
  await screen.findByRole('heading', { name: 'Bank of SE3910' });
  await logInAs(newUser);
  saveStartingBalance.mockRejectedValue(new ApiError(401, 'Not logged in'));

  const dialog = await screen.findByRole('dialog', { name: 'Set your starting balance' });
  fireEvent.change(within(dialog).getByLabelText('Starting balance ($)'), { target: { value: '1500' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));

  expect(await screen.findByRole('heading', { name: 'Bank of SE3910' })).toBeInTheDocument();
});

test('returns to login when a call answers 401', async () => {
  getMe.mockResolvedValue(demoUser);
  getMonth.mockRejectedValue(new ApiError(401, 'Not logged in'));
  render(<App />);

  expect(await screen.findByRole('heading', { name: 'Bank of SE3910' })).toBeInTheDocument();
});

// ----- Adding an income or expense -----

function fillAddForm(dialog, { amount, date, description, type, timing }) {
  fireEvent.change(within(dialog).getByLabelText('Amount ($)'), { target: { value: amount } });
  if (description !== undefined) {
    fireEvent.change(within(dialog).getByLabelText('Description (optional)'), { target: { value: description } });
  }
  if (date !== undefined) {
    fireEvent.change(within(dialog).getByLabelText('Date'), { target: { value: date } });
  }
  fireEvent.click(within(dialog).getByRole('radio', { name: type }));
  fireEvent.click(within(dialog).getByRole('radio', { name: timing }));
  fireEvent.click(within(dialog).getByRole('button', { name: 'Submit' }));
}

function confirmEntry() {
  const summary = screen.getByRole('dialog', { name: 'Check your entry' });
  fireEvent.click(within(summary).getByRole('button', { name: 'Confirm' }));
}

async function openDayThree() {
  fireEvent.click(await screen.findByRole('button', { name: 'December 3, no balance changes' }));
  const day = screen.getByRole('dialog', { name: 'Thursday, December 3, 2026' });
  fireEvent.click(within(day).getByRole('button', { name: 'Add income/expense' }));
  return screen.getByRole('dialog', { name: 'Add income or expense' });
}

test("the panel button opens the form with today's date", async () => {
  getMe.mockResolvedValue(demoUser);
  render(<App />);

  fireEvent.click(await screen.findByRole('button', { name: 'Add income/expense' }));

  const dialog = screen.getByRole('dialog', { name: 'Add income or expense' });
  expect(within(dialog).getByLabelText('Date')).toHaveValue('2026-12-08');
});

test('confirming an entry in another month refreshes the balance and month but stays on December', async () => {
  getMe.mockResolvedValue(demoUser);
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Add income/expense' }));
  addAdjustment.mockResolvedValue({ id: 50, date: '2027-01-10', amount: '20.00', type: 'INCOME', planned: true, description: null });

  fillAddForm(screen.getByRole('dialog', { name: 'Add income or expense' }), {
    amount: '20',
    date: '2027-01-10',
    type: 'Income',
    timing: 'Planned',
  });
  confirmEntry();

  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(addAdjustment).toHaveBeenCalledWith({
    date: '2027-01-10',
    amount: '20.00',
    type: 'INCOME',
    planned: true,
    description: null,
    repeat: null,
  });
  await waitFor(() => expect(getMe).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(getMonth).toHaveBeenCalledTimes(2));
  expect(getMonth).toHaveBeenLastCalledWith(2026, 12);
  expect(screen.getByRole('heading', { name: 'December 2026' })).toBeInTheDocument();
});

test('adding from an empty day returns to that day after Confirm, listing the new entry', async () => {
  getMe.mockResolvedValue(demoUser);
  render(<App />);
  const form = await openDayThree();
  expect(within(form).getByLabelText('Date')).toHaveValue('2026-12-03');
  const groceries = { id: 51, date: '2026-12-03', amount: '75.00', type: 'EXPENSE', planned: false, description: 'Groceries' };
  addAdjustment.mockResolvedValue(groceries);
  getMonth.mockResolvedValue([groceries]);

  fillAddForm(form, { amount: '75', description: 'Groceries', type: 'Expense', timing: 'Unplanned' });
  confirmEntry();

  const day = await screen.findByRole('dialog', { name: 'Thursday, December 3, 2026' });
  expect(await within(day).findByText('Groceries')).toBeInTheDocument();
});

test("Cancel from a day's form returns to that day's pop-up", async () => {
  getMe.mockResolvedValue(demoUser);
  render(<App />);
  const form = await openDayThree();

  fireEvent.click(within(form).getByRole('button', { name: 'Cancel' }));

  const day = screen.getByRole('dialog', { name: 'Thursday, December 3, 2026' });
  expect(within(day).getByText('No income or expenses on this day.')).toBeInTheDocument();
});

test("Cancel from the panel's form returns to the calendar", async () => {
  getMe.mockResolvedValue(demoUser);
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Add income/expense' }));

  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('the day pop-up lists the new entry right after Confirm, before the month finishes reloading', async () => {
  getMe.mockResolvedValue(demoUser);
  render(<App />);
  const form = await openDayThree();
  const groceries = { id: 52, date: '2026-12-03', amount: '75.00', type: 'EXPENSE', planned: false, description: 'Groceries' };
  addAdjustment.mockResolvedValue(groceries);
  getMonth.mockReturnValue(new Promise(() => {})); // the reload never finishes

  fillAddForm(form, { amount: '75', description: 'Groceries', type: 'Expense', timing: 'Unplanned' });
  confirmEntry();

  const day = await screen.findByRole('dialog', { name: 'Thursday, December 3, 2026' });
  expect(within(day).getByText('Groceries')).toBeInTheDocument();
  expect(within(day).queryByText('No income or expenses on this day.')).not.toBeInTheDocument();
});

test('a saved repeat is not listed at once: the day waits for the month to reload with all its copies', async () => {
  getMe.mockResolvedValue(demoUser);
  render(<App />);
  const form = await openDayThree();
  const paycheck = { id: 53, date: '2026-12-03', amount: '1200.00', type: 'INCOME', planned: true, description: 'Paycheck', repeatCount: 5 };
  addAdjustment.mockResolvedValue(paycheck);
  getMonth.mockReturnValue(new Promise(() => {})); // the reload never finishes

  fireEvent.change(within(form).getByLabelText('Amount ($)'), { target: { value: '1200' } });
  fireEvent.change(within(form).getByLabelText('Description (optional)'), { target: { value: 'Paycheck' } });
  fireEvent.click(within(form).getByRole('radio', { name: 'Income' }));
  fireEvent.change(within(form).getByLabelText('Repeat'), { target: { value: 'EVERY_N_WEEKS' } });
  fireEvent.change(within(form).getByLabelText('Number of weeks'), { target: { value: '1' } });
  fireEvent.click(within(form).getByRole('radio', { name: 'No end date' }));
  fireEvent.click(within(form).getByRole('button', { name: 'Submit' }));
  confirmEntry();

  const day = await screen.findByRole('dialog', { name: 'Thursday, December 3, 2026' });
  expect(within(day).queryByText('Paycheck')).not.toBeInTheDocument();
  expect(getMonth).toHaveBeenCalledTimes(2);
});

test('while a pop-up is open the page behind it is inert, so keyboard focus cannot open a second one', async () => {
  getMe.mockResolvedValue(demoUser);
  render(<App />);
  const panelButton = await screen.findByRole('button', { name: 'Add income/expense' });
  expect(panelButton.closest('[inert]')).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'December 3, no balance changes' }));

  expect(panelButton.closest('[inert]')).not.toBeNull();
  expect(screen.getByRole('button', { name: 'December 4, no balance changes' }).closest('[inert]')).not.toBeNull();
  expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }).closest('[inert]')).toBeNull();
});

// ----- Deleting an entry from a day's pop-up -----

async function openDecemberFirst(count) {
  fireEvent.click(await screen.findByRole('button', { name: `December 1, ${count}` }));
  return screen.getByRole('dialog', { name: 'Tuesday, December 1, 2026' });
}

function deleteViaPopup(entryId) {
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete entry' }));
  const pick = screen.getByRole('dialog', { name: 'Delete an entry' });
  fireEvent.change(within(pick).getByLabelText('Entry'), { target: { value: String(entryId) } });
  fireEvent.click(within(pick).getByRole('button', { name: 'Delete' }));
  const confirm = screen.getByRole('dialog', { name: 'Confirm deletion' });
  fireEvent.change(within(confirm).getByLabelText('Type DELETE to confirm'), { target: { value: 'DELETE' } });
  fireEvent.click(within(confirm).getByRole('button', { name: 'Delete entry' }));
}

test('deleting from a day: OK returns to the calendar on the same month, with the marker gone and the balance refreshed', async () => {
  getMe.mockResolvedValueOnce(demoUser).mockResolvedValue({ ...demoUser, balance: '2613.60' });
  getMonth.mockResolvedValueOnce(decemberAdjustments).mockResolvedValue([decemberAdjustments[0]]);
  deleteAdjustment.mockResolvedValue(null);
  render(<App />);
  await openDecemberFirst('2 balance changes');

  deleteViaPopup(2);

  const done = await screen.findByRole('dialog', { name: 'Entry deleted' });
  expect(deleteAdjustment).toHaveBeenCalledWith(2, 'ONE');
  fireEvent.click(within(done).getByRole('button', { name: 'OK' }));

  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'December 2026' })).toBeInTheDocument();
  expect(await screen.findByRole('button', { name: 'December 1, 1 balance change' })).toBeInTheDocument();
  expect(await screen.findByText('$2,613.60')).toBeInTheDocument();
});

test("Cancel on step 1 returns to that day's pop-up", async () => {
  getMe.mockResolvedValue(demoUser);
  getMonth.mockResolvedValue(decemberAdjustments);
  render(<App />);
  const day = await openDecemberFirst('2 balance changes');

  fireEvent.click(within(day).getByRole('button', { name: 'Delete entry' }));
  fireEvent.click(within(screen.getByRole('dialog', { name: 'Delete an entry' })).getByRole('button', { name: 'Cancel' }));

  expect(screen.getByRole('dialog', { name: 'Tuesday, December 1, 2026' })).toBeInTheDocument();
});

test('deleting the last entry does not bring back the starting-balance pop-up until the next login', async () => {
  getMe.mockResolvedValueOnce(demoUser).mockResolvedValue({ ...demoUser, balance: '0.00', hasAdjustments: false });
  getMonth.mockResolvedValueOnce([decemberAdjustments[0]]).mockResolvedValue([]);
  deleteAdjustment.mockResolvedValue(null);
  render(<App />);
  await openDecemberFirst('1 balance change');

  deleteViaPopup(1);
  const done = await screen.findByRole('dialog', { name: 'Entry deleted' });
  await waitFor(() => expect(getMe).toHaveBeenCalledTimes(2));
  fireEvent.click(within(done).getByRole('button', { name: 'OK' }));

  expect(await screen.findByRole('button', { name: 'December 1, no balance changes' })).toBeInTheDocument();
  expect(screen.queryByRole('dialog', { name: 'Set your starting balance' })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Log out' }));
  await screen.findByRole('heading', { name: 'Bank of SE3910' });
  await logInAs(newUser);

  expect(await screen.findByRole('dialog', { name: 'Set your starting balance' })).toBeInTheDocument();
});

test('a 404 reloads the month and the balance', async () => {
  getMe.mockResolvedValue(demoUser);
  getMonth.mockResolvedValue(decemberAdjustments);
  deleteAdjustment.mockRejectedValue(new ApiError(404, 'This entry no longer exists'));
  render(<App />);
  await openDecemberFirst('2 balance changes');
  const monthCalls = getMonth.mock.calls.length;
  const meCalls = getMe.mock.calls.length;

  deleteViaPopup(2);

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'This entry no longer exists. It may have been deleted already.'
  );
  await waitFor(() => expect(getMonth).toHaveBeenCalledTimes(monthCalls + 1));
  expect(getMe).toHaveBeenCalledTimes(meCalls + 1);
  expect(screen.queryByRole('dialog', { name: 'Set your starting balance' })).not.toBeInTheDocument();
});

test('while the delete pop-up is open, the page behind it is inert', async () => {
  getMe.mockResolvedValue(demoUser);
  getMonth.mockResolvedValue(decemberAdjustments);
  render(<App />);
  const day = await openDecemberFirst('2 balance changes');

  fireEvent.click(within(day).getByRole('button', { name: 'Delete entry' }));

  const pick = screen.getByRole('dialog', { name: 'Delete an entry' });
  expect(screen.getByRole('button', { name: 'Add income/expense' }).closest('[inert]')).not.toBeNull();
  expect(within(pick).getByRole('button', { name: 'Cancel' }).closest('[inert]')).toBeNull();
});

// ----- Editing an entry from a day's pop-up -----

test("Edit entry opens the edit pop-up, and Cancel on its first step returns to that day's pop-up", async () => {
  getMe.mockResolvedValue(demoUser);
  getMonth.mockResolvedValue(decemberAdjustments);
  render(<App />);
  const day = await openDecemberFirst('2 balance changes');

  fireEvent.click(within(day).getByRole('button', { name: 'Edit entry' }));
  const pick = screen.getByRole('dialog', { name: 'Edit an entry' });
  expect(screen.getByRole('button', { name: 'Add income/expense' }).closest('[inert]')).not.toBeNull();
  fireEvent.click(within(pick).getByRole('button', { name: 'Cancel' }));

  expect(screen.getByRole('dialog', { name: 'Tuesday, December 1, 2026' })).toBeInTheDocument();
  expect(screen.queryByRole('dialog', { name: 'Edit an entry' })).not.toBeInTheDocument();
});

test('editing from a day: OK returns to the calendar, with the month and the balance reloaded', async () => {
  getMe.mockResolvedValueOnce(demoUser).mockResolvedValue({ ...demoUser, balance: '1613.60' });
  getMonth
    .mockResolvedValueOnce(decemberAdjustments)
    .mockResolvedValue([decemberAdjustments[0], { ...decemberAdjustments[1], amount: '1000.00' }]);
  editAdjustment.mockResolvedValue({ ...decemberAdjustments[1], amount: '1000.00', repeatCount: null });
  render(<App />);
  const day = await openDecemberFirst('2 balance changes');
  const monthCalls = getMonth.mock.calls.length;

  fireEvent.click(within(day).getByRole('button', { name: 'Edit entry' }));
  const pick = screen.getByRole('dialog', { name: 'Edit an entry' });
  fireEvent.change(within(pick).getByLabelText('Entry'), { target: { value: '2' } });
  fireEvent.click(within(pick).getByRole('button', { name: 'Next' }));
  fireEvent.change(screen.getByLabelText('Amount ($)'), { target: { value: '1000' } });
  fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
  fireEvent.click(within(screen.getByRole('dialog', { name: 'Check your changes' })).getByRole('button', { name: 'Confirm' }));

  const done = await screen.findByRole('dialog', { name: 'Entry updated' });
  expect(editAdjustment).toHaveBeenCalledWith(2, 'ONE', expect.objectContaining({ amount: '1000.00' }));
  await waitFor(() => expect(getMonth).toHaveBeenCalledTimes(monthCalls + 1));
  expect(await screen.findByText('$1,613.60')).toBeInTheDocument();
  fireEvent.click(within(done).getByRole('button', { name: 'OK' }));

  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'December 2026' })).toBeInTheDocument();
});

test('a 404 while editing reloads the month and the balance', async () => {
  getMe.mockResolvedValue(demoUser);
  getMonth.mockResolvedValue(decemberAdjustments);
  editAdjustment.mockRejectedValue(new ApiError(404, 'This entry no longer exists'));
  render(<App />);
  const day = await openDecemberFirst('2 balance changes');
  const monthCalls = getMonth.mock.calls.length;
  const meCalls = getMe.mock.calls.length;

  fireEvent.click(within(day).getByRole('button', { name: 'Edit entry' }));
  fireEvent.change(screen.getByLabelText('Entry'), { target: { value: '2' } });
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'This entry no longer exists. It may have been deleted already.'
  );
  await waitFor(() => expect(getMonth).toHaveBeenCalledTimes(monthCalls + 1));
  expect(getMe).toHaveBeenCalledTimes(meCalls + 1);
});

// ----- Savings goal box in the panel -----

const goal = {
  monthlyAmount: '300.00',
  months: 12,
  startDate: '2026-12-08',
  lastMonth: '2027-11',
  target: '1663.60',
  difference: '0.00',
  status: 'ON_TARGET',
};

const panel = () => screen.getByRole('complementary');

test('setting a goal from the panel saves it and the refreshed balance shows the box', async () => {
  getMe.mockResolvedValueOnce(demoUser).mockResolvedValue({ ...demoUser, savingsGoal: goal });
  setSavingsGoal.mockResolvedValue(goal);
  render(<App />);

  fireEvent.click(await screen.findByRole('button', { name: 'Set savings goal' }));
  const dialog = screen.getByRole('dialog', { name: 'Set savings goal' });
  fireEvent.change(within(dialog).getByLabelText('Amount per month ($)'), { target: { value: '300' } });
  fireEvent.change(within(dialog).getByLabelText('Length (months)'), { target: { value: '12' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));

  expect(await within(panel()).findByText('Target for today')).toBeInTheDocument();
  expect(setSavingsGoal).toHaveBeenCalledWith({ monthlyAmount: '300.00', months: 12 });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(within(panel()).getByText('On target')).toBeInTheDocument();
  expect(within(panel()).getByText(line('Savings goal: $300.00 a month'))).toBeInTheDocument();
});

test('Change goal opens the pop-up with the current goal line', async () => {
  getMe.mockResolvedValue({ ...demoUser, savingsGoal: goal });
  render(<App />);

  fireEvent.click(await screen.findByRole('button', { name: 'Change goal' }));

  const dialog = screen.getByRole('dialog', { name: 'Change savings goal' });
  expect(within(dialog).getByText(/Your current goal: \$300\.00 a month through November 2027/)).toBeInTheDocument();
});

test('removing the goal returns the box to No savings goal', async () => {
  getMe.mockResolvedValueOnce({ ...demoUser, savingsGoal: goal }).mockResolvedValue({ ...demoUser, savingsGoal: null });
  removeSavingsGoal.mockResolvedValue(null);
  render(<App />);

  fireEvent.click(await screen.findByRole('button', { name: 'Remove goal' }));
  const dialog = screen.getByRole('dialog', { name: 'Remove savings goal' });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Remove' }));

  expect(await within(panel()).findByText('No savings goal')).toBeInTheDocument();
  expect(removeSavingsGoal).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(within(panel()).queryByText('Target for today')).not.toBeInTheDocument();
});

test('adding an entry refreshes the goal box', async () => {
  getMe
    .mockResolvedValueOnce({ ...demoUser, savingsGoal: goal })
    .mockResolvedValue({ ...demoUser, balance: '1683.60', savingsGoal: { ...goal, difference: '20.00', status: 'UNDER_BUDGET' } });
  addAdjustment.mockResolvedValue({ id: 51, date: '2026-12-08', amount: '20.00', type: 'INCOME', planned: false, description: null });
  render(<App />);
  expect(await within(await screen.findByRole('complementary')).findByText('On target')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Add income/expense' }));
  fillAddForm(screen.getByRole('dialog', { name: 'Add income or expense' }), {
    amount: '20',
    type: 'Income',
    timing: 'Unplanned',
  });
  confirmEntry();

  expect(await within(panel()).findByText('$20.00 under budget')).toBeInTheDocument();
  expect(within(panel()).queryByText('On target')).not.toBeInTheDocument();
});

test('a user from before savings goals (no savingsGoal field) sees No savings goal', async () => {
  getMe.mockResolvedValue(demoUser);
  render(<App />);

  expect(await within(await screen.findByRole('complementary')).findByText('No savings goal')).toBeInTheDocument();
});

test('while a goal pop-up is open the page behind it is inert', async () => {
  getMe.mockResolvedValue({ ...demoUser, savingsGoal: goal });
  render(<App />);
  const change = await screen.findByRole('button', { name: 'Change goal' });
  expect(change.closest('[inert]')).toBeNull();

  fireEvent.click(change);
  const setDialog = screen.getByRole('dialog', { name: 'Change savings goal' });
  expect(change.closest('[inert]')).not.toBeNull();
  expect(screen.getByRole('button', { name: 'Add income/expense' }).closest('[inert]')).not.toBeNull();
  expect(within(setDialog).getByRole('button', { name: 'Cancel' }).closest('[inert]')).toBeNull();
  fireEvent.click(within(setDialog).getByRole('button', { name: 'Cancel' }));

  fireEvent.click(screen.getByRole('button', { name: 'Remove goal' }));
  const removeDialog = screen.getByRole('dialog', { name: 'Remove savings goal' });
  expect(screen.getByRole('button', { name: 'Remove goal' }).closest('[inert]')).not.toBeNull();
  expect(within(removeDialog).getByRole('button', { name: 'Cancel' }).closest('[inert]')).toBeNull();
});

// ----- Focus after a goal pop-up -----

const goalRegion = () => screen.getByRole('region', { name: 'Savings goal' });

function saveGoal(dialogName, amount, months) {
  const dialog = screen.getByRole('dialog', { name: dialogName });
  fireEvent.change(within(dialog).getByLabelText('Amount per month ($)'), { target: { value: amount } });
  fireEvent.change(within(dialog).getByLabelText('Length (months)'), { target: { value: months } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
}

test('setting a goal focuses the goal box once it shows the new goal', async () => {
  getMe.mockResolvedValueOnce(demoUser).mockResolvedValue({ ...demoUser, savingsGoal: goal });
  setSavingsGoal.mockResolvedValue(goal);
  render(<App />);

  fireEvent.click(await screen.findByRole('button', { name: 'Set savings goal' }));
  saveGoal('Set savings goal', '300', '12');

  await waitFor(() => expect(goalRegion()).toHaveFocus());
  expect(within(goalRegion()).getByText('Target for today')).toBeInTheDocument();
});

test('changing a goal focuses the goal box', async () => {
  const changed = { ...goal, monthlyAmount: '150.00' };
  getMe.mockResolvedValueOnce({ ...demoUser, savingsGoal: goal }).mockResolvedValue({ ...demoUser, savingsGoal: changed });
  setSavingsGoal.mockResolvedValue(changed);
  render(<App />);

  fireEvent.click(await screen.findByRole('button', { name: 'Change goal' }));
  saveGoal('Change savings goal', '150', '12');

  await waitFor(() => expect(goalRegion()).toHaveFocus());
  expect(within(goalRegion()).getByText(line('Savings goal: $150.00 a month'))).toBeInTheDocument();
});

test('removing a goal focuses the goal box', async () => {
  getMe.mockResolvedValueOnce({ ...demoUser, savingsGoal: goal }).mockResolvedValue({ ...demoUser, savingsGoal: null });
  removeSavingsGoal.mockResolvedValue(null);
  render(<App />);

  fireEvent.click(await screen.findByRole('button', { name: 'Remove goal' }));
  fireEvent.click(within(screen.getByRole('dialog', { name: 'Remove savings goal' })).getByRole('button', { name: 'Remove' }));

  await waitFor(() => expect(goalRegion()).toHaveFocus());
  expect(within(goalRegion()).getByText('No savings goal')).toBeInTheDocument();
});

test('after setting a goal, the focused box describes the new goal', async () => {
  getMe.mockResolvedValueOnce(demoUser).mockResolvedValue({ ...demoUser, savingsGoal: goal });
  setSavingsGoal.mockResolvedValue(goal);
  render(<App />);

  fireEvent.click(await screen.findByRole('button', { name: 'Set savings goal' }));
  saveGoal('Set savings goal', '300', '12');

  await waitFor(() => expect(goalRegion()).toHaveFocus());
  expect(goalRegion()).toHaveAccessibleDescription(
    '$300.00 a month through November 2027 Target for today $1,663.60 On target'
  );
});

test('after removing a goal, the focused box describes "No savings goal"', async () => {
  getMe.mockResolvedValueOnce({ ...demoUser, savingsGoal: goal }).mockResolvedValue({ ...demoUser, savingsGoal: null });
  removeSavingsGoal.mockResolvedValue(null);
  render(<App />);

  fireEvent.click(await screen.findByRole('button', { name: 'Remove goal' }));
  fireEvent.click(within(screen.getByRole('dialog', { name: 'Remove savings goal' })).getByRole('button', { name: 'Remove' }));

  await waitFor(() => expect(goalRegion()).toHaveFocus());
  expect(goalRegion()).toHaveAccessibleDescription('No savings goal');
});

test('a remove that finds the goal already gone still focuses the goal box', async () => {
  getMe.mockResolvedValueOnce({ ...demoUser, savingsGoal: goal }).mockResolvedValue({ ...demoUser, savingsGoal: null });
  removeSavingsGoal.mockRejectedValue(new ApiError(404, "You don't have a savings goal"));
  render(<App />);

  fireEvent.click(await screen.findByRole('button', { name: 'Remove goal' }));
  fireEvent.click(within(screen.getByRole('dialog', { name: 'Remove savings goal' })).getByRole('button', { name: 'Remove' }));

  await waitFor(() => expect(goalRegion()).toHaveFocus());
  expect(within(goalRegion()).getByText('No savings goal')).toBeInTheDocument();
});

test('if the refresh fails, focus stays on the button and a later refresh does not move it', async () => {
  getMe
    .mockResolvedValueOnce(demoUser)
    .mockRejectedValueOnce(new ApiError(500, 'x'))
    .mockResolvedValue({ ...demoUser, savingsGoal: goal });
  setSavingsGoal.mockResolvedValue(goal);
  addAdjustment.mockResolvedValue({ id: 52, date: '2026-12-08', amount: '20.00', type: 'INCOME', planned: false, description: null });
  render(<App />);

  const setButton = await screen.findByRole('button', { name: 'Set savings goal' });
  setButton.focus(); // a real click or Tab puts focus here; fireEvent.click doesn't
  fireEvent.click(setButton);
  saveGoal('Set savings goal', '300', '12');
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  await waitFor(() => expect(getMe).toHaveBeenCalledTimes(2));
  expect(screen.getByRole('button', { name: 'Set savings goal' })).toHaveFocus();
  expect(goalRegion()).not.toHaveFocus();

  fireEvent.click(screen.getByRole('button', { name: 'Add income/expense' }));
  fillAddForm(screen.getByRole('dialog', { name: 'Add income or expense' }), {
    amount: '20',
    type: 'Income',
    timing: 'Unplanned',
  });
  confirmEntry();

  expect(await within(goalRegion()).findByText('Target for today')).toBeInTheDocument();
  expect(goalRegion()).not.toHaveFocus();
});

test('cancelling the goal pop-up returns focus to the button that opened it', async () => {
  getMe.mockResolvedValue(demoUser);
  render(<App />);

  const setButton = await screen.findByRole('button', { name: 'Set savings goal' });
  setButton.focus(); // a real click or Tab puts focus here; fireEvent.click doesn't
  fireEvent.click(setButton);
  fireEvent.click(within(screen.getByRole('dialog', { name: 'Set savings goal' })).getByRole('button', { name: 'Cancel' }));

  expect(screen.getByRole('button', { name: 'Set savings goal' })).toHaveFocus();
});

// ---- Calendar / Estimator folder tabs ----

const loanEstimate = {
  monthlyPayment: '155.54',
  monthlySavings: '843.60',
  savingsAfterPayment: '688.06',
  savingsGoal: null,
  advice: 'NO_GOAL',
  adviceLevel: 'GOOD',
  message: 'You can afford this loan.',
};
const AMOUNT = 'Loan amount ($)';

function fillLoan() {
  fireEvent.change(screen.getByLabelText(AMOUNT), { target: { value: '5000' } });
  fireEvent.change(screen.getByLabelText('Loan term (months)'), { target: { value: '36' } });
  fireEvent.change(screen.getByLabelText('Interest rate (% per year)'), { target: { value: '7.5' } });
}

test('after login the Calendar tab is selected, the calendar shows and the estimator is hidden', async () => {
  getMe.mockResolvedValue(demoUser);
  render(<App />);

  expect(await screen.findByRole('heading', { name: 'December 2026' })).toBeInTheDocument();
  expect(screen.getByRole('tab', { name: 'Calendar' })).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByRole('tab', { name: 'Estimator' })).toHaveAttribute('aria-selected', 'false');
  expect(screen.queryByRole('heading', { name: 'Personal Loan Estimator' })).not.toBeInTheDocument();
  expect(screen.getByRole('tabpanel', { name: 'Calendar' })).toBeVisible();
});

test('choosing Estimator shows the estimator, hides the calendar and leaves the panel alone', async () => {
  getMe.mockResolvedValue(demoUser);
  render(<App />);
  await screen.findByRole('heading', { name: 'December 2026' });

  fireEvent.click(screen.getByRole('tab', { name: 'Estimator' }));

  expect(screen.getByRole('heading', { name: 'Personal Loan Estimator' })).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'December 2026' })).not.toBeInTheDocument();
  expect(screen.getByRole('tab', { name: 'Estimator' })).toHaveAttribute('aria-selected', 'true');
  expect(within(panel()).getByRole('button', { name: 'Add income/expense' })).toBeInTheDocument();
  expect(within(panel()).getByText('No savings goal')).toBeInTheDocument();
});

test('the month being viewed is kept when switching to the Estimator and back', async () => {
  getMe.mockResolvedValue(demoUser);
  render(<App />);
  await screen.findByRole('heading', { name: 'December 2026' });
  fireEvent.click(screen.getByRole('button', { name: 'Next month' }));
  await screen.findByRole('heading', { name: 'January 2027' });

  fireEvent.click(screen.getByRole('tab', { name: 'Estimator' }));
  fireEvent.click(screen.getByRole('tab', { name: 'Calendar' }));

  expect(screen.getByRole('heading', { name: 'January 2027' })).toBeInTheDocument();
});

test('what was typed in the estimator is kept when switching to the Calendar and back', async () => {
  getMe.mockResolvedValue(demoUser);
  render(<App />);
  await screen.findByRole('heading', { name: 'December 2026' });
  fireEvent.click(screen.getByRole('tab', { name: 'Estimator' }));
  fireEvent.change(screen.getByLabelText(AMOUNT), { target: { value: '5000' } });

  fireEvent.click(screen.getByRole('tab', { name: 'Calendar' }));
  fireEvent.click(screen.getByRole('tab', { name: 'Estimator' }));

  expect(screen.getByLabelText(AMOUNT)).toHaveValue('5000');
});

test('logging out and back in starts on the Calendar with an empty estimator', async () => {
  getMe.mockResolvedValue(demoUser);
  render(<App />);
  await screen.findByRole('heading', { name: 'December 2026' });
  fireEvent.click(screen.getByRole('tab', { name: 'Estimator' }));
  fireEvent.change(screen.getByLabelText(AMOUNT), { target: { value: '5000' } });

  fireEvent.click(screen.getByRole('button', { name: 'Log out' }));
  await screen.findByRole('heading', { name: 'Bank of SE3910' });
  await logInAs(demoUser);

  expect(screen.getByRole('tab', { name: 'Calendar' })).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByRole('heading', { name: 'December 2026' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('tab', { name: 'Estimator' }));
  expect(screen.getByLabelText(AMOUNT)).toHaveValue('');
});

test('adding an entry while an estimate is shown requests it again', async () => {
  getMe.mockResolvedValueOnce(demoUser).mockResolvedValue({ ...demoUser, balance: '1683.60' });
  estimateLoan
    .mockResolvedValueOnce(loanEstimate)
    .mockResolvedValue({ ...loanEstimate, monthlySavings: '863.60', savingsAfterPayment: '708.06' });
  addAdjustment.mockResolvedValue({ id: 52, date: '2026-12-08', amount: '20.00', type: 'INCOME', planned: false, description: null });
  render(<App />);
  await screen.findByRole('heading', { name: 'December 2026' });
  fireEvent.click(screen.getByRole('tab', { name: 'Estimator' }));
  fillLoan();
  fireEvent.click(screen.getByRole('button', { name: 'Calculate' }));
  expect(await screen.findByText(loanEstimate.message)).toBeInTheDocument();
  expect(estimateLoan).toHaveBeenCalledTimes(1);

  fireEvent.click(screen.getByRole('button', { name: 'Add income/expense' }));
  fillAddForm(screen.getByRole('dialog', { name: 'Add income or expense' }), {
    amount: '20',
    type: 'Income',
    timing: 'Unplanned',
  });
  confirmEntry();

  await waitFor(() => expect(estimateLoan).toHaveBeenCalledTimes(2));
  expect(await screen.findByText('$708.06')).toBeInTheDocument();
});

test('adding loan payments from the Estimator refreshes the balance and calendar and stays on the Estimator tab', async () => {
  const plan = {
    monthlyPayment: '155.54',
    paymentCount: 36,
    firstPaymentDate: '2027-01-15',
    lastPaymentDate: '2029-12-15',
    firstDates: ['2027-01-15', '2027-02-15', '2027-03-15'],
    description: 'Loan payment',
  };
  getMe.mockResolvedValue(demoUser);
  estimateLoan.mockResolvedValue(loanEstimate);
  checkLoanPayments.mockResolvedValue(plan);
  addLoanPayments.mockResolvedValue(plan);
  render(<App />);
  await screen.findByRole('heading', { name: 'December 2026' });
  fireEvent.click(screen.getByRole('tab', { name: 'Estimator' }));
  fillLoan();
  fireEvent.click(screen.getByRole('button', { name: 'Calculate' }));
  await screen.findByText(loanEstimate.message);
  const meCalls = getMe.mock.calls.length;
  const monthCalls = getMonth.mock.calls.length;

  fireEvent.click(screen.getByRole('button', { name: 'Add payments to calendar' }));
  fireEvent.change(screen.getByLabelText('First payment'), { target: { value: '2027-01-15' } });
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  await screen.findByRole('dialog', { name: 'Check your loan payments' });
  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));

  expect(await screen.findByRole('status')).toHaveTextContent('Added to your calendar: 36 payments of $155.54 a month');
  await waitFor(() => expect(getMe).toHaveBeenCalledTimes(meCalls + 1));
  await waitFor(() => expect(getMonth).toHaveBeenCalledTimes(monthCalls + 1));
  expect(estimateLoan).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('tab', { name: 'Estimator' })).toHaveAttribute('aria-selected', 'true');
});

describe('the page behind the loan pop-up', () => {
  const plan = {
    monthlyPayment: '155.54',
    paymentCount: 36,
    firstPaymentDate: '2027-01-15',
    lastPaymentDate: '2029-12-15',
    firstDates: ['2027-01-15', '2027-02-15', '2027-03-15'],
    description: 'Loan payment',
  };

  async function openLoanPopup() {
    getMe.mockResolvedValue(demoUser);
    estimateLoan.mockResolvedValue(loanEstimate);
    checkLoanPayments.mockResolvedValue(plan);
    addLoanPayments.mockResolvedValue(plan);
    const { container } = render(<App />);
    await screen.findByRole('heading', { name: 'December 2026' });
    fireEvent.click(screen.getByRole('tab', { name: 'Estimator' }));
    fillLoan();
    fireEvent.click(screen.getByRole('button', { name: 'Calculate' }));
    await screen.findByText(loanEstimate.message);
    fireEvent.click(screen.getByRole('button', { name: 'Add payments to calendar' }));
    return container;
  }

  const expectInert = (container, inert) => {
    expect(container.querySelector('main').hasAttribute('inert')).toBe(inert);
    expect(container.querySelector('aside').hasAttribute('inert')).toBe(inert);
  };

  test('is inert while the loan pop-up is open and the pop-up is outside it', async () => {
    const container = await openLoanPopup();

    const dialog = screen.getByRole('dialog', { name: 'Add loan payments to your calendar' });
    expectInert(container, true);
    expect(container.querySelector('main')).not.toContainElement(dialog);
    expect(container.querySelector('aside')).not.toContainElement(dialog);
  });

  test('is usable again after Cancel', async () => {
    const container = await openLoanPopup();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expectInert(container, false);
  });

  test('is usable again after the payments are saved', async () => {
    const container = await openLoanPopup();
    fireEvent.change(screen.getByLabelText('First payment'), { target: { value: '2027-01-15' } });
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await screen.findByRole('dialog', { name: 'Check your loan payments' });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));

    await screen.findByRole('status');

    expectInert(container, false);
  });
});
