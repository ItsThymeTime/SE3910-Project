import { render, screen, fireEvent } from '@testing-library/react';
import App from './App';
import { login } from './services/authService';

// Replace the real backend call with a fake we control.
jest.mock('./services/authService');

function fillAndSubmit(username, password) {
  fireEvent.change(screen.getByLabelText('Username'), { target: { value: username } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: password } });
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
}

beforeEach(() => {
  sessionStorage.clear();
  login.mockReset();
});

test('shows the login form when nobody is logged in', () => {
  render(<App />);
  expect(screen.getByRole('heading', { name: 'Personal Budget' })).toBeInTheDocument();
  expect(screen.getByLabelText('Username')).toBeInTheDocument();
  expect(screen.getByLabelText('Password')).toBeInTheDocument();
});

test('successful login shows the welcome page and remembers the user for the session', async () => {
  login.mockResolvedValue('testuser');
  render(<App />);

  fillAndSubmit('testuser', 'password123');

  expect(await screen.findByRole('heading', { name: 'Welcome, testuser' })).toBeInTheDocument();
  expect(login).toHaveBeenCalledWith('testuser', 'password123');
  expect(sessionStorage.getItem('budgetUsername')).toBe('testuser');
});

test('failed login shows the error and stays on the login page', async () => {
  login.mockRejectedValue(new Error('Invalid username or password'));
  render(<App />);

  fillAndSubmit('testuser', 'wrong');

  expect(await screen.findByRole('alert')).toHaveTextContent('Invalid username or password');
  expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled();
  expect(sessionStorage.getItem('budgetUsername')).toBeNull();
});

test('log out returns to the login page', () => {
  sessionStorage.setItem('budgetUsername', 'testuser');
  render(<App />);

  fireEvent.click(screen.getByRole('button', { name: 'Log out' }));

  expect(screen.getByRole('heading', { name: 'Personal Budget' })).toBeInTheDocument();
  expect(sessionStorage.getItem('budgetUsername')).toBeNull();
});
