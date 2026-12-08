import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import StartingBalanceDialog from './StartingBalanceDialog';
import { saveStartingBalance } from '../services/adjustmentService';
import { ApiError } from '../services/apiClient';

jest.mock('../services/adjustmentService');

function renderDialog() {
  const onSaved = jest.fn();
  const onSkip = jest.fn();
  render(<StartingBalanceDialog onSaved={onSaved} onSkip={onSkip} />);
  return { onSaved, onSkip };
}

function typeAmount(text) {
  fireEvent.change(screen.getByLabelText('Starting balance ($)'), { target: { value: text } });
}

beforeEach(() => {
  saveStartingBalance.mockReset();
});

test('shows the prompt text', () => {
  renderDialog();

  expect(screen.getByRole('dialog', { name: 'Set your starting balance' })).toBeInTheDocument();
  expect(screen.getByText(
    'Enter how much money you have right now. It is saved as your first balance change, dated today. You can skip this and do it later.'
  )).toBeInTheDocument();
});

test('puts the cursor in the amount field when it opens', () => {
  renderDialog();

  expect(screen.getByLabelText('Starting balance ($)')).toHaveFocus();
});

test('saves a valid amount and calls onSaved', async () => {
  saveStartingBalance.mockResolvedValue({ id: 1 });
  const { onSaved } = renderDialog();

  typeAmount('1,500');
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));

  await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
  expect(saveStartingBalance).toHaveBeenCalledWith('1500.00');
});

test('shows the validation message and sends nothing for bad input', () => {
  renderDialog();

  typeAmount('abc');
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));

  expect(screen.getByRole('alert')).toHaveTextContent('Enter a number, like 1500 or 1500.00');
  expect(saveStartingBalance).not.toHaveBeenCalled();
});

test('disables Save while saving', async () => {
  let finish;
  saveStartingBalance.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
  const { onSaved } = renderDialog();

  typeAmount('1500');
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));

  const button = screen.getByRole('button', { name: 'Saving…' });
  expect(button).toBeDisabled();
  fireEvent.click(button);
  fireEvent.submit(button.closest('form'));
  expect(saveStartingBalance).toHaveBeenCalledTimes(1);

  finish({ id: 1 });
  await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
});

test('shows the server message on failure and re-enables Save', async () => {
  saveStartingBalance.mockRejectedValue(new ApiError(409, 'Starting balance has already been set'));
  const { onSaved } = renderDialog();

  typeAmount('1500');
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));

  expect(await screen.findByRole('alert')).toHaveTextContent('Starting balance has already been set');
  expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
  expect(onSaved).not.toHaveBeenCalled();
});

test('skip calls onSkip', () => {
  const { onSkip } = renderDialog();

  fireEvent.click(screen.getByRole('button', { name: 'Skip for now' }));
  fireEvent.keyDown(document, { key: 'Escape' });

  expect(onSkip).toHaveBeenCalledTimes(2);
  expect(saveStartingBalance).not.toHaveBeenCalled();
});
