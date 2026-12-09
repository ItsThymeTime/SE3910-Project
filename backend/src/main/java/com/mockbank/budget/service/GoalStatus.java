package com.mockbank.budget.service;

/**
 * How today's actual balance compares with today's target. "Over budget" means the user has spent more
 * than planned (balance below target); "under budget" means they have saved more (balance above target).
 */
public enum GoalStatus {
    ON_TARGET,
    UNDER_BUDGET,
    OVER_BUDGET
}
