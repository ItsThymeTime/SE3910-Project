package com.mockbank.budget.service;

import com.mockbank.budget.domain.SavingsGoal;
import com.mockbank.budget.domain.User;
import com.mockbank.budget.repository.SavingsGoalRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.Optional;

/**
 * Savings goals and today's target balance.
 *
 * Today is day d of a month with D days, and goal is the monthly amount:
 *  - normal month (the goal started in an earlier month):
 *      target = balance before the 1st + goal × d / D          (the README's formula)
 *  - the goal's first month, when it was set on day s (the 1st included):
 *      target = balance before day s + day s's entries as they were when the goal was set + goal × (d − s) / D
 *    so nobody is judged on days before the goal existed, a starting balance entered that day isn't counted
 *    as saving, anything added for day s afterwards counts, and the target grows at the same daily pace.
 * The target is rounded to cents; difference = actual − rounded target, so the numbers on screen add up.
 */
@Service
public class SavingsGoalService {

    public static final String MONTHS_MESSAGE = "Enter a length from 1 to 120 months";
    private static final int MAX_MONTHS = 120;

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

    /**
     * Sets a goal starting today. A goal already running is stopped today first, so its row stays as history.
     * Checks, in order: the amount, the length, then that the user has at least one entry (a starting balance).
     */
    @Transactional
    public SavingsGoalSummary setGoal(User user, BigDecimal monthlyAmount, BigDecimal months) {
        balanceService.checkAmount(monthlyAmount, "Amount must be more than $0.00");
        int length = checkMonths(months);
        if (!balanceService.hasAdjustments(user.getId())) {
            throw new NoStartingBalanceException();
        }
        LocalDate today = LocalDate.now(clock);
        goalFor(user.getId(), today).ifPresent(running -> running.setStoppedOn(today));
        goals.save(new SavingsGoal(user, monthlyAmount.setScale(2, RoundingMode.UNNECESSARY), today, length,
                balanceService.totalOn(user.getId(), today)));
        return summaryFor(user.getId(), today).orElseThrow();
    }

    /** Stops today's goal (the row stays as history). */
    @Transactional
    public void removeGoal(User user) {
        LocalDate today = LocalDate.now(clock);
        SavingsGoal running = goalFor(user.getId(), today).orElseThrow(SavingsGoalNotFoundException::new);
        running.setStoppedOn(today);
    }

    private static int checkMonths(BigDecimal months) {
        if (months == null
                || months.stripTrailingZeros().scale() > 0
                || months.compareTo(BigDecimal.ONE) < 0
                || months.compareTo(BigDecimal.valueOf(MAX_MONTHS)) > 0) {
            throw new IllegalArgumentException(MONTHS_MESSAGE);
        }
        return months.intValueExact();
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
        boolean firstMonth = YearMonth.from(start).equals(YearMonth.from(today));

        BigDecimal base;
        int daysCounted;
        if (firstMonth) {
            base = balanceService.balanceAsOf(userId, start.minusDays(1)).add(goal.getStartDayTotal());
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
