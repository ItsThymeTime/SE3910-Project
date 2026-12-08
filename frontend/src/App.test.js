import { render, screen, fireEvent, within } from '@testing-library/react';
import App from './App';
import { getMe, login, logout } from './services/authService';
import { getMonth, saveStartingBalance } from './services/adjustmentService';
import { ApiError } from './services/apiClient';

// Replace the real backend calls with fakes we control.
jest.mock('./services/authService');
jest.mock('./services/adjustmentService');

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
