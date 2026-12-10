package com.mockbank.budget.controller;

import com.fasterxml.jackson.annotation.JsonFormat;
import com.fasterxml.jackson.annotation.JsonInclude;
import com.mockbank.budget.domain.AdjustmentType;
import com.mockbank.budget.service.SavedEntry;

import java.math.BigDecimal;
import java.time.LocalDate;

/**
 * The answer to adding or editing an entry: the entry (the first copy of a repeat) and how many copies were saved.
 * repeatCount is always written, as null for a single entry.
 */
public record SavedAdjustmentResponse(
        Long id,
        LocalDate date,
        @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal amount,
        AdjustmentType type,
        boolean planned,
        String description,
        boolean startingBalance,
        RepeatResponse repeat,
        @JsonInclude(JsonInclude.Include.ALWAYS) Integer repeatCount) {

    public static SavedAdjustmentResponse from(SavedEntry saved) {
        AdjustmentResponse a = AdjustmentResponse.from(saved.first());
        return new SavedAdjustmentResponse(a.id(), a.date(), a.amount(),
                a.type(), a.planned(), a.description(), a.startingBalance(), a.repeat(), saved.repeatCount());
    }
}
