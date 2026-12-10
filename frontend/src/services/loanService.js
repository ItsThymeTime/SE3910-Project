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

// "Loan payment plan" =
//   { monthlyPayment: "155.54", paymentCount: 36, firstPaymentDate: "2027-01-15", lastPaymentDate: "2029-12-15",
//     firstDates: ["2027-01-15", "2027-02-15", "2027-03-15"], description: "Loan payment" }

/**
 * Works out a loan's payments from a first payment date; saves nothing.
 * { loanAmount, termMonths, interestRate, firstPaymentDate: "2027-01-15", description }. 400 with a message for bad values.
 */
export function checkLoanPayments({ loanAmount, termMonths, interestRate, firstPaymentDate, description }) {
  return apiRequest('/api/loan-payments/check', {
    method: 'POST',
    body: { loanAmount, termMonths, interestRate, firstPaymentDate, description },
  });
}

/** Puts the loan's payments on the calendar as one monthly repeat. Same body as checkLoanPayments; 201 with the plan. */
export function addLoanPayments({ loanAmount, termMonths, interestRate, firstPaymentDate, description }) {
  return apiRequest('/api/loan-payments', {
    method: 'POST',
    body: { loanAmount, termMonths, interestRate, firstPaymentDate, description },
  });
}
