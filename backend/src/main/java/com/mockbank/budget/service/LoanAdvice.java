package com.mockbank.budget.service;

/** Which sentence of savings advice a loan estimate gets. */
public enum LoanAdvice {
    MEETS_GOAL(AdviceLevel.GOOD),
    BELOW_GOAL(AdviceLevel.WARNING),
    BELOW_ZERO(AdviceLevel.WARNING),
    ALREADY_BELOW_GOAL(AdviceLevel.WARNING),
    ALREADY_BELOW_GOAL_NOW_BELOW_ZERO(AdviceLevel.WARNING),
    ALREADY_BELOW_ZERO(AdviceLevel.WARNING),
    STILL_SAVING(AdviceLevel.GOOD),
    NO_GOAL_BELOW_ZERO(AdviceLevel.WARNING);

    private final AdviceLevel level;

    LoanAdvice(AdviceLevel level) {
        this.level = level;
    }

    public AdviceLevel level() {
        return level;
    }
}
