package com.mockbank.budget.domain;

/** How a repeating balance entry picks its dates. */
public enum RepeatKind {
    EVERY_N_WEEKS,
    MONTHLY_DAYS,
    MONTHLY_WEEKDAYS
}
