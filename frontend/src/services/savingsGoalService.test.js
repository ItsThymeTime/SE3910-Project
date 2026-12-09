import { removeSavingsGoal, setSavingsGoal } from './savingsGoalService';
import { apiRequest } from './apiClient';

jest.mock('./apiClient');

test('setSavingsGoal posts the amount and length and returns the summary', async () => {
  apiRequest.mockResolvedValue({ status: 'ON_TARGET' });

  await expect(setSavingsGoal({ monthlyAmount: '300.00', months: 12 })).resolves.toEqual({ status: 'ON_TARGET' });
  expect(apiRequest).toHaveBeenCalledWith('/api/savings-goal', {
    method: 'POST',
    body: { monthlyAmount: '300.00', months: 12 },
  });
});

test('removeSavingsGoal sends DELETE', async () => {
  apiRequest.mockResolvedValue(null);

  await expect(removeSavingsGoal()).resolves.toBeNull();
  expect(apiRequest).toHaveBeenCalledWith('/api/savings-goal', { method: 'DELETE' });
});
