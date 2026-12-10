import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import LoanPaymentsDialog from './LoanPaymentsDialog';
import { addLoanPayments, checkLoanPayments } from '../services/loanService';
import { ApiError } from '../services/apiClient';

jest.mock('../services/loanService');

const LOAN = { loanAmount: '5000.00', termMonths: 36, interestRate: '7.5' };
const PLAN = {
  monthlyPayment: '155.54',
  paymentCount: 36,
  firstPaymentDate: '2027-01-15',
  lastPaymentDate: '2029-12-15',
  firstDates: ['2027-01-15', '2027-02-15', '2027-03-15'],
  description: 'Loan payment',
};
const BODY = { ...LOAN, firstPaymentDate: '2027-01-15', description: 'Loan payment' };

function renderDialog() {
  const callbacks = { onAdded: jest.fn(), onClose: jest.fn(), onSessionExpired: jest.fn() };
  render(<LoanPaymentsDialog loan={LOAN} monthlyPayment="155.54" {...callbacks} />);
  return callbacks;
}

const field = (label) => screen.getByLabelText(label);
const type = (label, value) => fireEvent.change(field(label), { target: { value } });
const click = (name) => fireEvent.click(screen.getByRole('button', { name }));
const toCheckStep = async () => {
  type('First payment', '2027-01-15');
  click('Next');
  await screen.findByRole('dialog', { name: 'Check your loan payments' });
};

beforeEach(() => {
  checkLoanPayments.mockReset();
  addLoanPayments.mockReset();
  checkLoanPayments.mockResolvedValue(PLAN);
  addLoanPayments.mockResolvedValue(PLAN);
});

test('opens with the payment and term, an empty first payment and the default description', () => {
  renderDialog();

  expect(screen.getByRole('dialog', { name: 'Add loan payments to your calendar' })).toBeInTheDocument();
  expect(screen.getByText('$155.54')).toBeInTheDocument();
  expect(screen.getByText('36')).toBeInTheDocument();
  expect(field('First payment')).toHaveValue('');
  expect(field('Description (optional)')).toHaveValue('Loan payment');
});

test('Next with no date shows the message, focuses the date and sends nothing', () => {
  renderDialog();

  click('Next');

  expect(screen.getByText('Enter a first payment date')).toBeInTheDocument();
  expect(field('First payment')).toHaveAttribute('aria-invalid', 'true');
  expect(field('First payment')).toHaveFocus();
  expect(checkLoanPayments).not.toHaveBeenCalled();
});

test('Next sends the loan, date and description and shows the check step', async () => {
  renderDialog();

  await toCheckStep();

  expect(checkLoanPayments).toHaveBeenCalledWith(BODY);
  expect(screen.getByText('Friday, January 15, 2027')).toBeInTheDocument();
  expect(screen.getByText('Saturday, December 15, 2029')).toBeInTheDocument();
  ['January 15, 2027', 'February 15, 2027', 'March 15, 2027'].forEach((text) =>
    expect(screen.getAllByText(text).some((el) => el.tagName === 'LI')).toBe(true)
  );
  expect(
    screen.getByText(
      'This will add 36 payments of $155.54 to your calendar, from January 15, 2027 to December 15, 2029.'
    )
  ).toBeInTheDocument();
});

test('a one-payment plan says so', async () => {
  checkLoanPayments.mockResolvedValue({
    ...PLAN,
    paymentCount: 1,
    lastPaymentDate: '2027-01-15',
    firstDates: ['2027-01-15'],
  });
  renderDialog();

  await toCheckStep();

  expect(
    screen.getByText('This will add 1 payment of $155.54 to your calendar, on January 15, 2027.')
  ).toBeInTheDocument();
});

test.each([
  'Enter a date between 2000 and 2100',
  'Choose a first payment date from the 1st to the 28th, or the last day of a month',
  'The last payment would be after December 31, 2100. Choose an earlier first payment date',
])('a date message goes under First payment: %s', async (message) => {
  checkLoanPayments.mockRejectedValue(new ApiError(400, message));
  renderDialog();
  type('First payment', '2027-01-15');

  click('Next');

  const text = await screen.findByText(message);
  expect(text).toHaveAttribute('id', field('First payment').getAttribute('aria-describedby'));
  expect(field('First payment')).toHaveAttribute('aria-invalid', 'true');
  expect(field('First payment')).toHaveFocus();
});

test('the description message goes under Description', async () => {
  const message = 'Description can be at most 100 characters';
  checkLoanPayments.mockRejectedValue(new ApiError(400, message));
  renderDialog();
  type('First payment', '2027-01-15');

  click('Next');

  const text = await screen.findByText(message);
  expect(text).toHaveAttribute('id', field('Description (optional)').getAttribute('aria-describedby'));
  expect(field('Description (optional)')).toHaveFocus();
});

test('any other message goes in the alert at the top', async () => {
  checkLoanPayments.mockRejectedValue(new ApiError(400, 'Enter a loan amount'));
  renderDialog();
  type('First payment', '2027-01-15');

  click('Next');

  expect(await screen.findByRole('alert')).toHaveTextContent('Enter a loan amount');
});

test('Continue editing keeps the date and description', async () => {
  renderDialog();
  type('Description (optional)', 'Car loan');
  await toCheckStep();

  click('Continue editing');

  expect(screen.getByRole('dialog', { name: 'Add loan payments to your calendar' })).toBeInTheDocument();
  expect(field('First payment')).toHaveValue('2027-01-15');
  expect(field('Description (optional)')).toHaveValue('Car loan');
});

test('Confirm adds with the same body and reports the plan', async () => {
  const { onAdded } = renderDialog();
  await toCheckStep();

  click('Confirm');

  await waitFor(() => expect(onAdded).toHaveBeenCalledWith(PLAN));
  expect(addLoanPayments).toHaveBeenCalledWith(BODY);
  expect(onAdded).toHaveBeenCalledTimes(1);
});

// Both clicks land in one act(), so React has not re-rendered (and not disabled the button) in between:
// only the ref guard can stop the second one.
const clickTwice = (name) =>
  act(() => {
    const button = screen.getByRole('button', { name });
    fireEvent.click(button);
    fireEvent.click(button);
  });

test('a double click on Next sends one check', async () => {
  let resolveCheck;
  checkLoanPayments.mockReturnValue(new Promise((resolve) => (resolveCheck = resolve)));
  renderDialog();
  type('First payment', '2027-01-15');

  clickTwice('Next');
  await act(async () => resolveCheck(PLAN));

  await screen.findByRole('dialog', { name: 'Check your loan payments' });
  expect(checkLoanPayments).toHaveBeenCalledTimes(1);
});

test('a double click on Confirm sends one add', async () => {
  let resolveAdd;
  addLoanPayments.mockReturnValue(new Promise((resolve) => (resolveAdd = resolve)));
  const { onAdded } = renderDialog();
  await toCheckStep();

  clickTwice('Confirm');
  await act(async () => resolveAdd(PLAN));

  expect(addLoanPayments).toHaveBeenCalledTimes(1);
  expect(onAdded).toHaveBeenCalledTimes(1);
});

test('Confirm after a successful save sends no second add', async () => {
  const { onAdded } = renderDialog();
  await toCheckStep();
  click('Confirm');
  await waitFor(() => expect(onAdded).toHaveBeenCalledTimes(1));

  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));

  expect(screen.getByRole('button', { name: 'Confirm' })).toBeDisabled();
  expect(addLoanPayments).toHaveBeenCalledTimes(1);
  expect(onAdded).toHaveBeenCalledTimes(1);
});

test('a 401 on Next ends the session without an error', async () => {
  checkLoanPayments.mockRejectedValue(new ApiError(401, 'Not logged in'));
  const { onSessionExpired } = renderDialog();
  type('First payment', '2027-01-15');

  click('Next');

  await waitFor(() => expect(onSessionExpired).toHaveBeenCalledTimes(1));
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(screen.queryByText('Not logged in')).not.toBeInTheDocument();
});

test('a 401 on Confirm ends the session without an error', async () => {
  addLoanPayments.mockRejectedValue(new ApiError(401, 'Not logged in'));
  const { onSessionExpired, onAdded } = renderDialog();
  await toCheckStep();

  click('Confirm');

  await waitFor(() => expect(onSessionExpired).toHaveBeenCalledTimes(1));
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(onAdded).not.toHaveBeenCalled();
});

test('a server error on Confirm shows in an alert and Confirm works again', async () => {
  addLoanPayments.mockRejectedValueOnce(new ApiError(500, 'Something went wrong'));
  const { onAdded } = renderDialog();
  await toCheckStep();

  click('Confirm');

  expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong');
  expect(screen.getByRole('button', { name: 'Confirm' })).toBeEnabled();

  click('Confirm');
  await waitFor(() => expect(onAdded).toHaveBeenCalledWith(PLAN));
});

test('Cancel closes the pop-up', () => {
  const { onClose } = renderDialog();

  click('Cancel');

  expect(onClose).toHaveBeenCalledTimes(1);
});

test('Confirm saves what was checked, even if the fields changed while the check was on its way', async () => {
  let resolveCheck;
  checkLoanPayments.mockReturnValue(new Promise((resolve) => (resolveCheck = resolve)));
  renderDialog();
  type('First payment', '2027-01-15');
  click('Next');

  type('First payment', '2027-02-20');
  type('Description (optional)', 'Something else');
  await act(async () => resolveCheck(PLAN));
  await screen.findByRole('dialog', { name: 'Check your loan payments' });
  click('Confirm');

  await waitFor(() => expect(addLoanPayments).toHaveBeenCalledTimes(1));
  expect(addLoanPayments).toHaveBeenCalledWith(BODY);
});

test('an onAdded that throws is not shown as a save error and Confirm stays disabled', async () => {
  const onAdded = jest.fn(() => {
    throw new Error('parent failed');
  });
  render(<LoanPaymentsDialog loan={LOAN} monthlyPayment="155.54" onAdded={onAdded} onClose={jest.fn()} onSessionExpired={jest.fn()} />);
  await toCheckStep();
  // Run the button's own handler, so the caller's failure comes back here instead of becoming an unhandled rejection.
  const button = screen.getByRole('button', { name: 'Confirm' });
  const reactProps = button[Object.keys(button).find((key) => key.startsWith('__reactProps'))];

  let outcome;
  await act(async () => {
    outcome = await reactProps.onClick().catch((err) => err);
  });
  expect(outcome).toEqual(new Error('parent failed'));

  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(screen.queryByText('parent failed')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Confirm' })).toBeDisabled();
});
