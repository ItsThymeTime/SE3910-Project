package com.mockbank.budget.service;

import com.mockbank.budget.domain.AdjustmentType;

import java.math.BigDecimal;
import java.time.LocalDate;

/** The values of one new entry as the user typed them, before they are checked. */
public record EntryValues(LocalDate date, BigDecimal amount, AdjustmentType type, Boolean planned,
                          String description) {
}
