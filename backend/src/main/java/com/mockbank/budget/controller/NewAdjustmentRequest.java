package com.mockbank.budget.controller;

import com.mockbank.budget.domain.AdjustmentType;
import com.mockbank.budget.service.RepeatRequest;

import java.math.BigDecimal;
import java.time.LocalDate;

/**
 * JSON body for POST /api/adjustments and PUT /api/adjustments/{id}:
 * {"date": "2026-12-15", "amount": "950.00", "type": "EXPENSE", "planned": true, "description": "Rent"}.
 * "repeat" is optional (see RepeatRequest); without it one entry is added.
 * planned is a Boolean (not boolean) so a missing choice arrives as null and can be reported.
 */
public record NewAdjustmentRequest(LocalDate date, BigDecimal amount, AdjustmentType type, Boolean planned,
                                   String description, RepeatRequest repeat) {
}
