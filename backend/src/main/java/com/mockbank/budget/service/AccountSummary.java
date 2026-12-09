package com.mockbank.budget.service;

import com.fasterxml.jackson.annotation.JsonFormat;

import java.math.BigDecimal;

/**
 * What the app shows about the logged-in user: returned by POST /api/login and GET /api/me.
 * The balance is sent as a string ("1663.60") so no rounding happens on the way to the browser.
 * savingsGoal is today's goal, target and over/under result, or null when no goal is in force today.
 */
public record AccountSummary(
        String username,
        String firstName,
        String lastName,
        @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal balance,
        boolean hasAdjustments,
        SavingsGoalSummary savingsGoal) {
}
