package com.mockbank.budget.controller;

import java.math.BigDecimal;
import java.time.LocalDate;

/**
 * Body of POST /api/loan-payments and /api/loan-payments/check:
 * {"loanAmount": "5000.00", "termMonths": 36, "interestRate": "7.5", "firstPaymentDate": "2027-01-15",
 * "description": "Car loan"}. termMonths is a BigDecimal so that 1.5 is rejected by the service
 * instead of being silently cut to 1 by Jackson.
 */
public record LoanPaymentsRequest(BigDecimal loanAmount, BigDecimal termMonths, BigDecimal interestRate,
                                  LocalDate firstPaymentDate, String description) {
}
