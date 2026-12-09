package com.mockbank.budget.controller;

import java.math.BigDecimal;

/**
 * Body of POST /api/savings-goal: {"monthlyAmount": "300.00", "months": 12}.
 * months is a BigDecimal so that 1.5 is rejected by the service instead of being silently cut to 1 by Jackson.
 */
public record NewSavingsGoalRequest(BigDecimal monthlyAmount, BigDecimal months) {
}
