import { apiRequest } from './apiClient';

// "Adjustment" = { id, date: "2026-12-01", amount: "950.00", type: "INCOME" | "EXPENSE",
//                  planned: true | false, description: "Rent" | null }

/** The logged-in user's adjustments for one month (month is 1-12), in date order. */
export function getMonth(year, month) {
  const monthParam = `${year}-${String(month).padStart(2, '0')}`;
  return apiRequest(`/api/adjustments?month=${monthParam}`);
}

/**
 * Saves one income or expense: { date: "2026-12-15", amount: "950.00", type: "EXPENSE",
 * planned: true, description: "Rent" | null }. Resolves with the saved Adjustment.
 */
export function addAdjustment(entry) {
  return apiRequest('/api/adjustments', { method: 'POST', body: entry });
}

/** Permanently deletes one of the user's own adjustments. Resolves with null (the server answers 204). */
export function deleteAdjustment(id) {
  return apiRequest(`/api/adjustments/${id}`, { method: 'DELETE' });
}

/** Saves the starting balance (a string like "1500.00") as an unplanned income dated today. */
export function saveStartingBalance(amount) {
  return apiRequest('/api/adjustments/starting-balance', { method: 'POST', body: { amount } });
}
