import { apiRequest } from './apiClient';

// "Savings goal summary" (also in /api/me as savingsGoal, or null) =
//   { monthlyAmount: "300.00", months: 12, startDate: "2026-12-01", lastMonth: "2027-11",
//     target: "600.00", difference: "73.60", status: "ON_TARGET" | "UNDER_BUDGET" | "OVER_BUDGET" }

/**
 * Sets a goal starting today, replacing any running goal: { monthlyAmount: "300.00", months: 12 }.
 * Resolves with today's summary. 409 when the user has no entries yet.
 */
export function setSavingsGoal({ monthlyAmount, months }) {
  return apiRequest('/api/savings-goal', { method: 'POST', body: { monthlyAmount, months } });
}

/** Stops today's goal. Resolves with null (the server answers 204); 404 when there is none. */
export function removeSavingsGoal() {
  return apiRequest('/api/savings-goal', { method: 'DELETE' });
}
