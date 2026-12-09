package com.mockbank.budget.service;

/**
 * Thrown when a user with no entries tries to set a savings goal. A starting balance comes first, because a
 * starting balance entered after the goal would otherwise count as saving.
 */
public class NoStartingBalanceException extends RuntimeException {

    public NoStartingBalanceException() {
        super("Add your starting balance before setting a savings goal");
    }
}
