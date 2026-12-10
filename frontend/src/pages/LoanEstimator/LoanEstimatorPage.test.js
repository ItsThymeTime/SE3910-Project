import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import LoanEstimatorPage from './LoanEstimatorPage';
import { addLoanPayments, checkLoanPayments, estimateLoan } from '../../services/loanService';
import { ApiError } from '../../services/apiClient';

jest.mock('../../services/loanService');

const estimate = {
  monthlyPayment: '155.54',
  monthlySavings: '843.60',
  savingsAfterPayment: '688.06',
  savingsGoal: '300.00',
  advice: 'MEETS_GOAL',
  adviceLevel: 'GOOD',
  message: "You'd still meet your savings goal. You'd save $688.06 this month, $388.06 more than your $300.00 goal.",
};

const plan = {
  monthlyPayment: '155.54',
  paymentCount: 36,
  firstPaymentDate: '2027-01-15',
  lastPaymentDate: '2029-12-15',
  firstDates: ['2027-01-15', '2027-02-15', '2027-03-15'],
  description: 'Loan payment',
};
const ADD = 'Add payments to calendar';
const CONFIRMATION = 'Added to your calendar: 36 payments of $155.54 a month, starting January 15, 2027.';

const me = { username: 'sam' };
const AMOUNT = 'Loan amount ($)';
const TERM = 'Loan term (months)';
const RATE = 'Interest rate (% per year)';

function renderPage(props = {}) {
  const onSessionExpired = jest.fn();
  const utils = render(<LoanEstimatorPage me={me} onSessionExpired={onSessionExpired} {...props} />);
  return { onSessionExpired, ...utils };
}

const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const calculate = () => fireEvent.click(screen.getByRole('button', { name: 'Calculate' }));
function fillValid() {
  type(AMOUNT, '5000');
  type(TERM, '36');
  type(RATE, '7.5');
}
const figure = (label) => screen.getByText(label).nextElementSibling;

beforeEach(() => {
  estimateLoan.mockReset();
  estimateLoan.mockResolvedValue(estimate);
  checkLoanPayments.mockReset();
  addLoanPayments.mockReset();
  checkLoanPayments.mockResolvedValue(plan);
  addLoanPayments.mockResolvedValue(plan);
});

test('shows the heading, the labelled inputs and the Calculate button', () => {
  renderPage();
  expect(screen.getByRole('heading', { name: 'Personal Loan Estimator' })).toBeInTheDocument();
  [AMOUNT, TERM, RATE].forEach((label) => expect(screen.getByLabelText(label)).toBeInTheDocument());
  expect(screen.getByRole('button', { name: 'Calculate' })).toBeInTheDocument();
});

test('the result area is a polite live region', () => {
  renderPage();
  expect(document.querySelector('[aria-live="polite"]')).toBeInTheDocument();
});

test('the figures are announced through the live region', async () => {
  renderPage();
  fillValid();
  calculate();
  await screen.findByText(estimate.message);
  const region = document.querySelector('[aria-live="polite"]');
  expect(region).toContainElement(screen.getByText(estimate.message));
  expect(region).toContainElement(screen.getByText('Monthly payment'));
});

test('field errors sit right under their box; the request error keeps its old place above the result', async () => {
  // jsdom doesn't load CSS imports, so put the real stylesheet into the page to read the margins.
  const fs = require('fs');
  const path = require('path');
  const style = document.createElement('style');
  style.textContent = fs.readFileSync(path.join(__dirname, 'LoanEstimatorPage.css'), 'utf8');
  document.head.appendChild(style);
  try {
    estimateLoan.mockRejectedValue(new Error('Failed to fetch'));
    renderPage();
    type(AMOUNT, '5000');
    type(TERM, '361');
    type(RATE, '7.5');
    calculate();
    const fieldError = screen.getByText('Enter a loan term from 1 to 360 months');
    expect(getComputedStyle(fieldError).marginTop).toBe('6px');

    type(TERM, '36');
    calculate();
    const requestError = await screen.findByRole('alert');
    expect(getComputedStyle(requestError).marginTop).toBe('26px');
  } finally {
    style.remove();
  }
});

test('an error is an alert outside the live region, so it is announced once', async () => {
  estimateLoan.mockRejectedValue(new ApiError(400, 'Use at most 2 decimal places'));
  renderPage();
  fillValid();
  calculate();
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent('Use at most 2 decimal places');
  expect(document.querySelector('[aria-live="polite"]')).not.toContainElement(alert);
});

test('invalid inputs show errors under the fields, focus the first bad one and send nothing', () => {
  renderPage();
  type(TERM, '361');
  type(RATE, '7.5');
  calculate();

  const amount = screen.getByLabelText(AMOUNT);
  const term = screen.getByLabelText(TERM);
  expect(amount).toHaveAttribute('aria-invalid', 'true');
  expect(term).toHaveAttribute('aria-invalid', 'true');
  expect(screen.getByLabelText(RATE)).toHaveAttribute('aria-invalid', 'false');
  expect(amount).toHaveAccessibleDescription('Enter a loan amount');
  expect(term).toHaveAccessibleDescription('Enter a loan term from 1 to 360 months');
  expect(amount).toHaveFocus();
  expect(estimateLoan).not.toHaveBeenCalled();
});

test('focus goes to the first bad field when the amount is fine', () => {
  renderPage();
  type(AMOUNT, '5000');
  type(RATE, 'abc');
  calculate();
  expect(screen.getByLabelText(TERM)).toHaveFocus();
  expect(screen.getByLabelText(RATE)).toHaveAccessibleDescription('Enter a number, like 7.5');
});

test('valid inputs request the estimate and show the figures and message', async () => {
  renderPage();
  fillValid();
  calculate();

  expect(await screen.findByText(estimate.message)).toBeInTheDocument();
  expect(estimateLoan).toHaveBeenCalledWith({ loanAmount: '5000.00', termMonths: 36, interestRate: '7.5' });
  expect(figure('Monthly payment')).toHaveTextContent('$155.54');
  expect(figure("This month's savings")).toHaveTextContent('$843.60');
  expect(figure('Savings after the payment')).toHaveTextContent('$688.06');
  expect(figure('Savings goal')).toHaveTextContent('$300.00 a month');
  expect(screen.getByText(estimate.message)).toHaveClass('loan-message-good');
});

test('a WARNING estimate gets the warning class', async () => {
  estimateLoan.mockResolvedValue({ ...estimate, advice: 'BELOW_GOAL', adviceLevel: 'WARNING', message: 'Careful.' });
  renderPage();
  fillValid();
  calculate();
  expect(await screen.findByText('Careful.')).toHaveClass('loan-message-warning');
});

test('no savings goal means no Savings goal line', async () => {
  estimateLoan.mockResolvedValue({ ...estimate, savingsGoal: null });
  renderPage();
  fillValid();
  calculate();
  await screen.findByText(estimate.message);
  expect(screen.queryByText('Savings goal')).not.toBeInTheDocument();
});

test('negative figures show with a minus sign', async () => {
  estimateLoan.mockResolvedValue({ ...estimate, monthlySavings: '-50.00', savingsAfterPayment: '-205.54' });
  renderPage();
  fillValid();
  calculate();
  await screen.findByText(estimate.message);
  expect(figure("This month's savings")).toHaveTextContent('-$50.00');
  expect(figure('Savings after the payment')).toHaveTextContent('-$205.54');
});

test('Enter in a field submits', async () => {
  renderPage();
  fillValid();
  await userEvent.type(screen.getByLabelText(RATE), '{Enter}');
  await waitFor(() => expect(estimateLoan).toHaveBeenCalledTimes(1));
});

test.each([AMOUNT, TERM, RATE])('changing %s clears the result', async (label) => {
  renderPage();
  fillValid();
  calculate();
  await screen.findByText(estimate.message);

  type(label, label === TERM ? '12' : '1');
  expect(screen.queryByText(estimate.message)).not.toBeInTheDocument();
  expect(screen.queryByText('Monthly payment')).not.toBeInTheDocument();
});

test("a 400 shows the server's message", async () => {
  estimateLoan.mockRejectedValue(new ApiError(400, 'Use at most 2 decimal places'));
  renderPage();
  fillValid();
  calculate();
  expect(await screen.findByRole('alert')).toHaveTextContent('Use at most 2 decimal places');
});

test('a 401 sends the user back to login', async () => {
  estimateLoan.mockRejectedValue(new ApiError(401, 'Not logged in'));
  const { onSessionExpired } = renderPage();
  fillValid();
  calculate();
  await waitFor(() => expect(onSessionExpired).toHaveBeenCalledTimes(1));
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

test('a network error says the calculation failed', async () => {
  estimateLoan.mockRejectedValue(new Error('Failed to fetch'));
  renderPage();
  fillValid();
  calculate();
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not calculate: Failed to fetch');
});

test('a new me while a result is shown recalculates with the same inputs', async () => {
  const { rerender, onSessionExpired } = renderPage();
  fillValid();
  calculate();
  await screen.findByText(estimate.message);
  estimateLoan.mockResolvedValue({ ...estimate, message: 'Updated advice.', monthlyPayment: '160.00' });

  rerender(<LoanEstimatorPage me={{ username: 'sam', n: 2 }} onSessionExpired={onSessionExpired} />);

  expect(await screen.findByText('Updated advice.')).toBeInTheDocument();
  expect(estimateLoan).toHaveBeenCalledTimes(2);
  expect(estimateLoan).toHaveBeenLastCalledWith({ loanAmount: '5000.00', termMonths: 36, interestRate: '7.5' });
  expect(figure('Monthly payment')).toHaveTextContent('$160.00');
});

test('a new me with no result shown does not calculate', () => {
  const { rerender, onSessionExpired } = renderPage();
  fillValid();
  rerender(<LoanEstimatorPage me={{ username: 'sam', n: 2 }} onSessionExpired={onSessionExpired} />);
  expect(estimateLoan).not.toHaveBeenCalled();
});

test('a new me after a failed request (nothing shown, nothing in flight) does not calculate', async () => {
  estimateLoan.mockRejectedValue(new Error('Failed to fetch'));
  const { rerender, onSessionExpired } = renderPage();
  fillValid();
  calculate();
  await screen.findByRole('alert');
  rerender(<LoanEstimatorPage me={{ username: 'sam', n: 2 }} onSessionExpired={onSessionExpired} />);
  expect(estimateLoan).toHaveBeenCalledTimes(1);
});

test('a new me while the first Calculate is in flight asks again with the same inputs', async () => {
  let resolveFirst;
  let resolveSecond;
  estimateLoan
    .mockReturnValueOnce(new Promise((r) => (resolveFirst = r)))
    .mockReturnValueOnce(new Promise((r) => (resolveSecond = r)));
  const { rerender, onSessionExpired } = renderPage();
  fillValid();
  calculate();

  rerender(<LoanEstimatorPage me={{ username: 'sam', n: 2 }} onSessionExpired={onSessionExpired} />);

  expect(estimateLoan).toHaveBeenCalledTimes(2);
  expect(estimateLoan.mock.calls[1][0]).toEqual(estimateLoan.mock.calls[0][0]);
  resolveFirst({ ...estimate, message: 'Old advice.' });
  await new Promise((r) => setTimeout(r, 0));
  expect(screen.queryByText('Old advice.')).not.toBeInTheDocument();
  resolveSecond({ ...estimate, message: 'New advice.' });
  expect(await screen.findByText('New advice.')).toBeInTheDocument();
});

test('an edit during a recalculation shows no result from it', async () => {
  const { rerender, onSessionExpired } = renderPage();
  fillValid();
  calculate();
  await screen.findByText(estimate.message);
  let resolve;
  estimateLoan.mockReturnValueOnce(new Promise((r) => (resolve = r)));
  rerender(<LoanEstimatorPage me={{ username: 'sam', n: 2 }} onSessionExpired={onSessionExpired} />);
  expect(estimateLoan).toHaveBeenCalledTimes(2);

  type(AMOUNT, '6000');
  expect(screen.queryByText(estimate.message)).not.toBeInTheDocument();
  resolve({ ...estimate, message: 'Recalculated advice.' });
  await new Promise((r) => setTimeout(r, 0));
  expect(screen.queryByText('Recalculated advice.')).not.toBeInTheDocument();
});

test('an answer that arrives after the page is gone is ignored', async () => {
  let reject;
  estimateLoan.mockReturnValue(new Promise((_, r) => (reject = r)));
  const { onSessionExpired, unmount } = renderPage();
  fillValid();
  calculate();
  unmount();
  reject(new ApiError(401, 'Not logged in'));
  await new Promise((r) => setTimeout(r, 0));
  expect(onSessionExpired).not.toHaveBeenCalled();
});

test('an answer that arrives after an input changed is not shown', async () => {
  let resolve;
  estimateLoan.mockReturnValue(new Promise((r) => (resolve = r)));
  renderPage();
  fillValid();
  calculate();
  type(TERM, '48');
  resolve(estimate);

  await waitFor(() => expect(estimateLoan).toHaveBeenCalledTimes(1));
  await new Promise((r) => setTimeout(r, 0));
  expect(screen.queryByText(estimate.message)).not.toBeInTheDocument();
});

test('Calculate is ignored while a request is in flight', () => {
  estimateLoan.mockReturnValue(new Promise(() => {}));
  renderPage();
  fillValid();
  calculate();
  calculate();
  expect(estimateLoan).toHaveBeenCalledTimes(1);
});

// ---- Add payments to calendar ----

async function addPayments() {
  fireEvent.click(screen.getByRole('button', { name: ADD }));
  fireEvent.change(screen.getByLabelText('First payment'), { target: { value: '2027-01-15' } });
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  await screen.findByRole('dialog', { name: 'Check your loan payments' });
  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
  await screen.findByRole('status');
}

async function calculated(props) {
  const utils = renderPage(props);
  fillValid();
  calculate();
  await screen.findByText(estimate.message);
  return utils;
}

test('the Add payments to calendar button appears only with a result', async () => {
  renderPage();
  expect(screen.queryByRole('button', { name: ADD })).not.toBeInTheDocument();
  fillValid();
  calculate();
  await screen.findByText(estimate.message);
  expect(screen.getByRole('button', { name: ADD })).toBeInTheDocument();
  type(AMOUNT, '6000');
  expect(screen.queryByRole('button', { name: ADD })).not.toBeInTheDocument();
});

test('the pop-up gets the cleaned inputs of the shown result, not what is typed', async () => {
  renderPage();
  type(AMOUNT, '5,000');
  type(TERM, '36');
  type(RATE, '7.5');
  calculate();
  await screen.findByText(estimate.message);
  fireEvent.click(screen.getByRole('button', { name: ADD }));
  expect(screen.getByRole('dialog', { name: 'Add loan payments to your calendar' })).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('First payment'), { target: { value: '2027-01-15' } });
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  await screen.findByRole('dialog', { name: 'Check your loan payments' });
  expect(checkLoanPayments).toHaveBeenCalledWith({
    loanAmount: '5000.00',
    termMonths: 36,
    interestRate: '7.5',
    firstPaymentDate: '2027-01-15',
    description: 'Loan payment',
  });
});

test('Cancel closes the pop-up and keeps the result', async () => {
  await calculated();
  fireEvent.click(screen.getByRole('button', { name: ADD }));
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.getByText(estimate.message)).toBeInTheDocument();
});

test('after Confirm the result is replaced by the confirmation and onPaymentsAdded is called once', async () => {
  const onPaymentsAdded = jest.fn();
  await calculated({ onPaymentsAdded });
  await addPayments();

  expect(screen.getByRole('status')).toHaveTextContent(CONFIRMATION);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.queryByText(estimate.message)).not.toBeInTheDocument();
  expect(screen.queryByText('Monthly payment')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: ADD })).not.toBeInTheDocument();
  expect(onPaymentsAdded).toHaveBeenCalledTimes(1);
});

test('a single payment is worded in the singular', async () => {
  const one = { ...plan, paymentCount: 1, lastPaymentDate: '2027-01-15' };
  checkLoanPayments.mockResolvedValue(one);
  addLoanPayments.mockResolvedValue(one);
  await calculated();
  await addPayments();
  expect(screen.getByRole('status')).toHaveTextContent('Added to your calendar: 1 payment of $155.54 on January 15, 2027.');
});

test('works without onPaymentsAdded', async () => {
  await calculated();
  await addPayments();
  expect(screen.getByRole('status')).toHaveTextContent(CONFIRMATION);
});

test('a new me after adding does not calculate again or show a result', async () => {
  const { rerender, onSessionExpired } = await calculated();
  await addPayments();
  rerender(<LoanEstimatorPage me={{ username: 'sam', n: 2 }} onSessionExpired={onSessionExpired} />);
  await new Promise((r) => setTimeout(r, 0));
  expect(estimateLoan).toHaveBeenCalledTimes(1);
  expect(screen.queryByText(estimate.message)).not.toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveTextContent(CONFIRMATION);
});

test('a recalculation on its way when payments are added shows nothing', async () => {
  const { rerender, onSessionExpired } = await calculated();
  let resolve;
  estimateLoan.mockReturnValueOnce(new Promise((r) => (resolve = r)));
  rerender(<LoanEstimatorPage me={{ username: 'sam', n: 2 }} onSessionExpired={onSessionExpired} />);
  await addPayments();
  resolve({ ...estimate, message: 'Late advice.' });
  await new Promise((r) => setTimeout(r, 0));
  expect(screen.queryByText('Late advice.')).not.toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveTextContent(CONFIRMATION);
});

test('typing in an input after adding removes the confirmation', async () => {
  await calculated();
  await addPayments();
  type(AMOUNT, '6000');
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
});

test('Calculate after adding removes the confirmation', async () => {
  await calculated();
  await addPayments();
  calculate();
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
  expect(await screen.findByText(estimate.message)).toBeInTheDocument();
});

test('after Confirm keyboard focus moves to the confirmation', async () => {
  await calculated();
  await addPayments();

  expect(screen.getByRole('status')).toHaveFocus();
});

test('the confirmation is outside the polite live region', async () => {
  const { container } = await calculated();
  await addPayments();

  expect(container.querySelector('[aria-live="polite"]')).not.toContainElement(screen.getByRole('status'));
});

test('reports the pop-up opening and closing through onPopupChange', async () => {
  const onPopupChange = jest.fn();
  await calculated({ onPopupChange });
  fireEvent.click(screen.getByRole('button', { name: ADD }));
  expect(onPopupChange).toHaveBeenLastCalledWith(true);
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(onPopupChange).toHaveBeenLastCalledWith(false);
  await addPayments();
  expect(onPopupChange).toHaveBeenLastCalledWith(false);
});
