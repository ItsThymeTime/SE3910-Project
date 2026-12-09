import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import RemoveGoalDialog from './RemoveGoalDialog';
import { removeSavingsGoal } from '../services/savingsGoalService';
import { ApiError } from '../services/apiClient';

jest.mock('../services/savingsGoalService');

function renderDialog() {
  const callbacks = { onRemoved: jest.fn(), onClose: jest.fn(), onSessionExpired: jest.fn() };
  render(<RemoveGoalDialog {...callbacks} />);
  return callbacks;
}

const button = (name) => screen.getByRole('button', { name });
const click = (name) => fireEvent.click(button(name));
const pressEsc = () => fireEvent.keyDown(document, { key: 'Escape' });

beforeEach(() => {
  removeSavingsGoal.mockReset();
});

test('shows the title, the text, and Cancel and Remove', () => {
  renderDialog();

  expect(screen.getByRole('dialog', { name: 'Remove savings goal' })).toBeInTheDocument();
  expect(screen.getByText('Remove your savings goal? Past months keep their goal.')).toBeInTheDocument();
  expect(button('Cancel')).toBeInTheDocument();
  expect(button('Remove')).toHaveClass('delete-danger');
});

test('focus starts on Cancel, so a stray Enter does not remove', () => {
  renderDialog();

  expect(button('Cancel')).toHaveFocus();
});

test('Remove calls removeSavingsGoal then onRemoved', async () => {
  removeSavingsGoal.mockResolvedValue(null);
  const { onRemoved, onClose } = renderDialog();

  click('Remove');

  await waitFor(() => expect(onRemoved).toHaveBeenCalledTimes(1));
  expect(removeSavingsGoal).toHaveBeenCalledTimes(1);
  expect(onClose).not.toHaveBeenCalled();
});

test('a 404 also counts as removed', async () => {
  removeSavingsGoal.mockRejectedValue(new ApiError(404, "You don't have a savings goal"));
  const { onRemoved } = renderDialog();

  click('Remove');

  await waitFor(() => expect(onRemoved).toHaveBeenCalledTimes(1));
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

test('while removing, the button reads Removing…, both are disabled, and Esc and × are ignored', () => {
  removeSavingsGoal.mockReturnValue(new Promise(() => {}));
  const { onClose } = renderDialog();

  click('Remove');

  expect(button('Removing…')).toBeDisabled();
  expect(button('Cancel')).toBeDisabled();
  pressEsc();
  click('Close dialog');
  expect(onClose).not.toHaveBeenCalled();
  expect(screen.getByRole('dialog', { name: 'Remove savings goal' })).toBeInTheDocument();
});

test('sends one request even if Remove is clicked twice', () => {
  removeSavingsGoal.mockReturnValue(new Promise(() => {}));
  renderDialog();
  const remove = button('Remove');

  fireEvent.click(remove);
  fireEvent.click(remove);

  expect(removeSavingsGoal).toHaveBeenCalledTimes(1);
});

test('a 401 calls onSessionExpired', async () => {
  removeSavingsGoal.mockRejectedValue(new ApiError(401, 'Not logged in'));
  const { onSessionExpired, onRemoved } = renderDialog();

  click('Remove');

  await waitFor(() => expect(onSessionExpired).toHaveBeenCalled());
  expect(onRemoved).not.toHaveBeenCalled();
});

test('other errors show an alert and stay open', async () => {
  removeSavingsGoal.mockRejectedValue(new ApiError(500, 'Request failed (error 500)'));
  const { onRemoved, onClose } = renderDialog();

  click('Remove');

  expect(await screen.findByRole('alert')).toHaveTextContent('Request failed (error 500)');
  expect(button('Remove')).toBeEnabled();
  expect(button('Cancel')).toBeEnabled();
  expect(onRemoved).not.toHaveBeenCalled();
  expect(onClose).not.toHaveBeenCalled();
});

test('Cancel, Esc and × call onClose', () => {
  const { onClose } = renderDialog();

  click('Cancel');
  pressEsc();
  click('Close dialog');

  expect(onClose).toHaveBeenCalledTimes(3);
});
