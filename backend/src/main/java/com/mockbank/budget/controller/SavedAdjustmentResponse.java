package com.mockbank.budget.controller;

import com.fasterxml.jackson.annotation.JsonFormat;
import com.fasterxml.jackson.annotation.JsonInclude;
import com.mockbank.budget.domain.AdjustmentType;
import com.mockbank.budget.domain.BalanceAdjustment;
import com.mockbank.budget.service.SavedEntry;

import java.math.BigDecimal;
import java.time.LocalDate;

/**
 * The answer to adding an entry: the entry (the first copy of a repeat) and how many copies were saved.
 * repeatCount is always written, as null for a single entry.
 */
public record SavedAdjustmentResponse(
        Long id,
        LocalDate date,
        @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal amount,
        AdjustmentType type,
        boolean planned,
        String description,
        @JsonInclude(JsonInclude.Include.ALWAYS) Integer repeatCount) {

    public static SavedAdjustmentResponse from(SavedEntry saved) {
        BalanceAdjustment a = saved.first();
        return new SavedAdjustmentResponse(a.getId(), a.getAdjustmentDate(), a.getAmount(),
                a.getType(), a.isPlanned(), a.getDescription(), saved.repeatCount());
    }
}
