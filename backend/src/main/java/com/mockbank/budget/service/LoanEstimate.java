package com.mockbank.budget.service;

import com.fasterxml.jackson.annotation.JsonFormat;

import java.math.BigDecimal;

/**
 * The answer to POST /api/loan-estimate. savingsGoal is null when the user has no goal today.
 */
public record LoanEstimate(
        @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal monthlyPayment,
        @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal monthlySavings,
        @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal savingsAfterPayment,
        @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal savingsGoal,
        LoanAdvice advice,
        AdviceLevel adviceLevel,
        String message) {
}
