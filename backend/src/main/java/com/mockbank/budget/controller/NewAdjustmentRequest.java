package com.mockbank.budget.controller;

import com.mockbank.budget.domain.AdjustmentType;

import java.math.BigDecimal;
import java.time.LocalDate;

/**
 * JSON body for POST /api/adjustments:
 * {"date": "2026-12-15", "amount": "950.00", "type": "EXPENSE", "planned": true, "description": "Rent"}.
 * planned is a Boolean (not boolean) so a missing choice arrives as null and can be reported.
 */
public record NewAdjustmentRequest(LocalDate date, BigDecimal amount, AdjustmentType type, Boolean planned,
                                   String description) {
}
