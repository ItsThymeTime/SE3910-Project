package com.mockbank.budget.service;

/** Thrown when a user who already has balance adjustments tries to set a starting balance. */
public class StartingBalanceAlreadySetException extends RuntimeException {

    public StartingBalanceAlreadySetException(String message) {
        super(message);
    }
}
