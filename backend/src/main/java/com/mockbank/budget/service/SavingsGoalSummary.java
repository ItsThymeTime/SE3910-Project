package com.mockbank.budget.service;

import com.fasterxml.jackson.annotation.JsonFormat;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;

/**
 * Today's savings goal as the panel shows it, sent inside /api/me as "savingsGoal".
 * Money values travel as strings ("1590.00"). difference is never negative: status gives the direction.
 * JSON dates: startDate "2026-12-09", lastMonth "2027-11".
 */
public record SavingsGoalSummary(
        @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal monthlyAmount,
        int months,
        LocalDate startDate,
        YearMonth lastMonth,
        @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal target,
        @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal difference,
        GoalStatus status) {
}
