package com.mockbank.budget.service;

import java.math.BigDecimal;

/** The checks on a loan's amount, term and interest rate, shared by the estimate and the payments. */
final class LoanInputs {

    private static final BigDecimal MAX_LOAN = new BigDecimal("1000000.00");
    private static final BigDecimal MAX_RATE = new BigDecimal("100");
    private static final int MAX_TERM = 360;

    private LoanInputs() {
    }

    /**
     * Checks loan amount, term, then rate (first problem wins).
     *
     * @return the term in months
     * @throws IllegalArgumentException with a message for the user when something is wrong
     */
    static int check(BigDecimal loanAmount, BigDecimal termMonths, BigDecimal interestRate) {
        checkLoanAmount(loanAmount);
        int term = checkTerm(termMonths);
        checkRate(interestRate);
        return term;
    }

    private static void checkLoanAmount(BigDecimal amount) {
        if (amount == null) {
            throw new IllegalArgumentException("Enter a loan amount");
        }
        if (amount.signum() <= 0) {
            throw new IllegalArgumentException("Loan amount must be more than $0.00");
        }
        if (amount.stripTrailingZeros().scale() > 2) {
            throw new IllegalArgumentException("Use at most 2 decimal places");
        }
        if (amount.compareTo(MAX_LOAN) > 0) {
            throw new IllegalArgumentException("Loan amount can be at most $1,000,000.00");
        }
    }

    private static int checkTerm(BigDecimal months) {
        if (months == null
                || months.stripTrailingZeros().scale() > 0
                || months.compareTo(BigDecimal.ONE) < 0
                || months.compareTo(BigDecimal.valueOf(MAX_TERM)) > 0) {
            throw new IllegalArgumentException(LoanEstimateService.TERM_MESSAGE);
        }
        return months.intValueExact();
    }

    private static void checkRate(BigDecimal rate) {
        if (rate == null) {
            throw new IllegalArgumentException("Enter an interest rate");
        }
        if (rate.signum() < 0) {
            throw new IllegalArgumentException("Interest rate can't be below 0%");
        }
        if (rate.stripTrailingZeros().scale() > 3) {
            throw new IllegalArgumentException("Use at most 3 decimal places");
        }
        if (rate.compareTo(MAX_RATE) > 0) {
            throw new IllegalArgumentException("Interest rate can be at most 100%");
        }
    }
}
