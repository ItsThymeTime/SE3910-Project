import { apiRequest } from './apiClient';

// "Loan estimate" =
//   { monthlyPayment: "155.54", monthlySavings: "843.60", savingsAfterPayment: "688.06",
//     savingsGoal: "300.00" | null, advice: "MEETS_GOAL", adviceLevel: "GOOD" | "WARNING", message: "..." }

/**
 * Works out a loan's payment and what it does to this month's savings; saves nothing.
 * { loanAmount: "5000.00", termMonths: 36, interestRate: "7.5" }. 400 with a message for bad values.
 */
export function estimateLoan({ loanAmount, termMonths, interestRate }) {
  return apiRequest('/api/loan-estimate', { method: 'POST', body: { loanAmount, termMonths, interestRate } });
}
