package com.mockbank.budget.controller;

import com.fasterxml.jackson.annotation.JsonFormat;
import com.mockbank.budget.domain.AdjustmentType;
import com.mockbank.budget.domain.BalanceAdjustment;

import java.math.BigDecimal;
import java.time.LocalDate;

/**
 * One balance adjustment as JSON, e.g.
 * {"id":1,"date":"2026-12-01","amount":"950.00","type":"EXPENSE","planned":true,"description":"Rent"}
 */
public record AdjustmentResponse(
        Long id,
        LocalDate date,
        @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal amount,
        AdjustmentType type,
        boolean planned,
        String description,
        boolean startingBalance,
        RepeatResponse repeat) {

    public static AdjustmentResponse from(BalanceAdjustment a) {
        return new AdjustmentResponse(a.getId(), a.getAdjustmentDate(), a.getAmount(),
                a.getType(), a.isPlanned(), a.getDescription(), a.isStartingBalance(), RepeatResponse.from(a));
    }
}
