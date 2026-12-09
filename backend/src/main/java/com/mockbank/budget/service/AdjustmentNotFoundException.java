package com.mockbank.budget.service;

/**
 * Thrown when an adjustment doesn't exist or belongs to another user. Both cases look the same
 * to the caller, so the answer never reveals that someone else's entry exists.
 */
public class AdjustmentNotFoundException extends RuntimeException {

    public AdjustmentNotFoundException() {
        super("This entry no longer exists");
    }
}
