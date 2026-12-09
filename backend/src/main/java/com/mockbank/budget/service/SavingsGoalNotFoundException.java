package com.mockbank.budget.service;

/** Thrown when a user asks to remove a savings goal but has none in force today. */
public class SavingsGoalNotFoundException extends RuntimeException {

    public SavingsGoalNotFoundException() {
        super("You don't have a savings goal");
    }
}
