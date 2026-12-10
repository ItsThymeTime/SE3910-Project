import { addAdjustment, deleteAdjustment, editAdjustment } from './adjustmentService';
import { apiRequest } from './apiClient';

jest.mock('./apiClient');

test('addAdjustment posts the entry and returns the saved adjustment', async () => {
  apiRequest.mockResolvedValue({ id: 9 });
  const entry = { date: '2026-12-15', amount: '950.00', type: 'EXPENSE', planned: true, description: 'Rent' };

  await expect(addAdjustment(entry)).resolves.toEqual({ id: 9 });
  expect(apiRequest).toHaveBeenCalledWith('/api/adjustments', { method: 'POST', body: entry });
});

test('addAdjustment passes a repeat rule through in the body', async () => {
  apiRequest.mockResolvedValue({ id: 9, repeatCount: 12 });
  const entry = {
    date: '2026-12-15', amount: '950.00', type: 'EXPENSE', planned: true, description: 'Rent',
    repeat: { kind: 'MONTHLY', intervalWeeks: null, monthDays: [15], weekday: null, weekOrdinals: null,
      ends: 'ON_DATE', endDate: '2027-11-15' },
  };

  await expect(addAdjustment(entry)).resolves.toEqual({ id: 9, repeatCount: 12 });
  expect(apiRequest).toHaveBeenCalledWith('/api/adjustments', { method: 'POST', body: entry });
});

test('deleteAdjustment defaults to scope ONE', async () => {
  apiRequest.mockResolvedValue(null);

  await expect(deleteAdjustment(7)).resolves.toBeNull();
  expect(apiRequest).toHaveBeenCalledWith('/api/adjustments/7?scope=ONE', { method: 'DELETE' });
});

test('deleteAdjustment sends the given scope', async () => {
  apiRequest.mockResolvedValue(null);

  await expect(deleteAdjustment(7, 'FUTURE')).resolves.toBeNull();
  expect(apiRequest).toHaveBeenCalledWith('/api/adjustments/7?scope=FUTURE', { method: 'DELETE' });
});

test('editAdjustment puts the entry to that id and scope and returns the saved adjustment', async () => {
  apiRequest.mockResolvedValue({ id: 7, repeatCount: null });
  const entry = { date: '2026-12-16', amount: '975.00', type: 'EXPENSE', planned: true, description: 'Rent', repeat: null };

  await expect(editAdjustment(7, 'FUTURE', entry)).resolves.toEqual({ id: 7, repeatCount: null });
  expect(apiRequest).toHaveBeenCalledWith('/api/adjustments/7?scope=FUTURE', { method: 'PUT', body: entry });
});
