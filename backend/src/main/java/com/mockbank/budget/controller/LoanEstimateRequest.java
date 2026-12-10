package com.mockbank.budget.controller;

import java.math.BigDecimal;

/**
 * Body of POST /api/loan-estimate: {"loanAmount": "5000.00", "termMonths": 36, "interestRate": "7.5"}.
 * termMonths is a BigDecimal so that 1.5 is rejected by the service instead of being silently cut to 1 by Jackson.
 */
public record LoanEstimateRequest(BigDecimal loanAmount, BigDecimal termMonths, BigDecimal interestRate) {
}
