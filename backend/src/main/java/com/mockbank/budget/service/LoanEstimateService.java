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
        int term = LoanInputs.check(loanAmount, termMonths, interestRate);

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
}
