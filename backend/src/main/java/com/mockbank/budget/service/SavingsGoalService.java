package com.mockbank.budget.service;

import com.mockbank.budget.domain.SavingsGoal;
import com.mockbank.budget.repository.SavingsGoalRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.LocalDate;
import java.util.Optional;

/**
 * Savings goals and today's target balance.
 *
 * Today is day d of a month with D days, and goal is the monthly amount:
 *  - normal month (the goal started in an earlier month, or on the 1st of this one):
 *      target = balance before the 1st + goal × d / D          (the README's formula)
 *  - the goal's first month, when it was set on day s > 1:
 *      target = balance at the end of day s + goal × (d − s) / D
 *    so nobody is judged on days before the goal existed, and the target grows at the same daily pace.
 * The target is rounded to cents; difference = actual − rounded target, so the numbers on screen add up.
 */
@Service
public class SavingsGoalService {

    private final SavingsGoalRepository goals;
    private final BalanceService balanceService;
    private final Clock clock;

    public SavingsGoalService(SavingsGoalRepository goals, BalanceService balanceService, Clock clock) {
        this.goals = goals;
        this.balanceService = balanceService;
        this.clock = clock;
    }

    /** The goal in force on that day, if any. There is at most one: setting a goal stops the previous one. */
    public Optional<SavingsGoal> goalFor(Long userId, LocalDate day) {
        return goals.findByUserIdAndStoppedOnIsNull(userId).stream()
                .filter(goal -> goal.runsOn(day))
                .findFirst();
    }

    @Transactional(readOnly = true)
    public Optional<SavingsGoalSummary> summaryFor(Long userId) {
        return summaryFor(userId, LocalDate.now(clock));
    }

    @Transactional(readOnly = true)
    public Optional<SavingsGoalSummary> summaryFor(Long userId, LocalDate today) {
        return goalFor(userId, today).map(goal -> summarize(userId, goal, today));
    }

    private SavingsGoalSummary summarize(Long userId, SavingsGoal goal, LocalDate today) {
        int day = today.getDayOfMonth();
        int daysInMonth = today.lengthOfMonth();
        LocalDate start = goal.getStartDate();
        boolean firstMonthMidway = start.getYear() == today.getYear()
                && start.getMonth() == today.getMonth()
                && start.getDayOfMonth() > 1;

        BigDecimal base;
        int daysCounted;
        if (firstMonthMidway) {
            base = balanceService.balanceAsOf(userId, start);
            daysCounted = day - start.getDayOfMonth();
        } else {
            base = balanceService.balanceAsOf(userId, today.withDayOfMonth(1).minusDays(1));
            daysCounted = day;
        }

        BigDecimal growth = goal.getMonthlyAmount()
                .multiply(BigDecimal.valueOf(daysCounted))
                .divide(BigDecimal.valueOf(daysInMonth), 10, RoundingMode.HALF_UP);
        BigDecimal target = base.add(growth).setScale(2, RoundingMode.HALF_UP);
        BigDecimal actual = balanceService.balanceAsOf(userId, today);
        BigDecimal difference = actual.subtract(target).setScale(2, RoundingMode.HALF_UP);

        GoalStatus status = switch (difference.signum()) {
            case 0 -> GoalStatus.ON_TARGET;
            case 1 -> GoalStatus.UNDER_BUDGET;
            default -> GoalStatus.OVER_BUDGET;
        };
        return new SavingsGoalSummary(
                goal.getMonthlyAmount().setScale(2, RoundingMode.UNNECESSARY),
                goal.getMonths(),
                start,
                goal.lastMonth(),
                target,
                difference.abs(),
                status);
    }
}
