import { addAdjustment, deleteAdjustment } from './adjustmentService';
import { apiRequest } from './apiClient';

jest.mock('./apiClient');

test('addAdjustment posts the entry and returns the saved adjustment', async () => {
  apiRequest.mockResolvedValue({ id: 9 });
  const entry = { date: '2026-12-15', amount: '950.00', type: 'EXPENSE', planned: true, description: 'Rent' };

  await expect(addAdjustment(entry)).resolves.toEqual({ id: 9 });
  expect(apiRequest).toHaveBeenCalledWith('/api/adjustments', { method: 'POST', body: entry });
});

test('deleteAdjustment sends DELETE for that id', async () => {
  apiRequest.mockResolvedValue(null);

  await expect(deleteAdjustment(7)).resolves.toBeNull();
  expect(apiRequest).toHaveBeenCalledWith('/api/adjustments/7', { method: 'DELETE' });
});
