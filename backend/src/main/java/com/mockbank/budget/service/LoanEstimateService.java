package com.mockbank.budget.service;

import com.mockbank.budget.domain.SavingsGoal;
import com.mockbank.budget.domain.User;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.LocalDate;
import java.time.YearMonth;

/**
 * Works out a loan's monthly payment and how it would change this month's savings. Saves nothing.
 */
@Service
public class LoanEstimateService {

    public static final String TERM_MESSAGE = "Enter a loan term from 1 to 360 months";
    private static final BigDecimal MAX_LOAN = new BigDecimal("1000000.00");
    private static final BigDecimal MAX_RATE = new BigDecimal("100");
    private static final int MAX_TERM = 360;

    private final BalanceService balanceService;
    private final SavingsGoalService savingsGoalService;
    private final Clock clock;

    public LoanEstimateService(BalanceService balanceService, SavingsGoalService savingsGoalService, Clock clock) {
        this.balanceService = balanceService;
        this.savingsGoalService = savingsGoalService;
        this.clock = clock;
    }

    /** Checks loan amount, term, then rate (first problem wins), then builds the estimate. */
    @Transactional(readOnly = true)
    public LoanEstimate estimate(User user, BigDecimal loanAmount, BigDecimal termMonths, BigDecimal interestRate) {
        checkLoanAmount(loanAmount);
        int term = checkTerm(termMonths);
        checkRate(interestRate);

        LocalDate today = LocalDate.now(clock);
        BigDecimal payment = LoanMath.monthlyPayment(loanAmount, term, interestRate);
        BigDecimal savings = balanceService.savingsForMonth(user.getId(), YearMonth.from(today));
        BigDecimal goal = savingsGoalService.goalFor(user.getId(), today)
                .map(SavingsGoal::getMonthlyAmount)
                .map(amount -> amount.setScale(2, RoundingMode.UNNECESSARY))
                .orElse(null);
        LoanAdvice advice = LoanMath.advice(savings, payment, goal);
        return new LoanEstimate(payment, savings, savings.subtract(payment), goal, advice, advice.level(),
                LoanMath.message(advice, savings, payment, goal));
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
            throw new IllegalArgumentException(TERM_MESSAGE);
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
