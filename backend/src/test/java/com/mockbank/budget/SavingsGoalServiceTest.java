package com.mockbank.budget;

import com.mockbank.budget.domain.AdjustmentType;
import com.mockbank.budget.domain.BalanceAdjustment;
import com.mockbank.budget.domain.SavingsGoal;
import com.mockbank.budget.domain.User;
import com.mockbank.budget.repository.BalanceAdjustmentRepository;
import com.mockbank.budget.repository.RecurringSeriesRepository;
import com.mockbank.budget.repository.SavingsGoalRepository;
import com.mockbank.budget.repository.UserRepository;
import com.mockbank.budget.service.BalanceService;
import com.mockbank.budget.service.GoalStatus;
import com.mockbank.budget.service.SavingsGoalService;
import com.mockbank.budget.service.SavingsGoalSummary;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;

import static com.mockbank.budget.domain.AdjustmentType.EXPENSE;
import static com.mockbank.budget.domain.AdjustmentType.INCOME;
import static org.assertj.core.api.Assertions.assertThat;

/**
 * Today's target balance and over/under-budget result. Today is 2026-12-08 (FixedClockConfig); December has 31 days.
 */
@SpringBootTest
@Import(FixedClockConfig.class)
@Transactional
class SavingsGoalServiceTest {

    @Autowired
    private SavingsGoalService service;

    @Autowired
    private BalanceService balances;

    @Autowired
    private UserRepository users;

    @Autowired
    private BalanceAdjustmentRepository adjustments;

    @Autowired
    private RecurringSeriesRepository series;

    @Autowired
    private SavingsGoalRepository goals;

    private User alice;

    @BeforeEach
    void setUp() {
        goals.deleteAll();
        adjustments.deleteAll();
        series.deleteAll(); // series reference users
        users.deleteAll();
        alice = users.save(new User("alice", "{noop}pw", "Alice", "Smith"));
    }

    private void add(String date, String amount, AdjustmentType type) {
        addAndKeep(date, amount, type);
    }

    private BalanceAdjustment addAndKeep(String date, String amount, AdjustmentType type) {
        return adjustments.save(
                new BalanceAdjustment(alice, LocalDate.parse(date), new BigDecimal(amount), type, true, "x"));
    }

    /** Saves a goal the way setGoal does: the start day's entries so far are frozen into it. */
    private SavingsGoal goal(String startDate, String amount, int months) {
        LocalDate start = LocalDate.parse(startDate);
        return goals.save(new SavingsGoal(alice, new BigDecimal(amount), start, months,
                balances.totalOn(alice.getId(), start)));
    }

    private SavingsGoalSummary today() {
        return service.summaryFor(alice.getId()).orElseThrow();
    }

    private SavingsGoalSummary on(String date) {
        return service.summaryFor(alice.getId(), LocalDate.parse(date)).orElseThrow();
    }

    private static BigDecimal money(String value) {
        return new BigDecimal(value);
    }

    @Test
    void noGoalGivesNoSummary() {
        assertThat(service.summaryFor(alice.getId())).isEmpty();
    }

    @Test
    void normalMonthUsesBalanceBeforeTheFirst() {
        add("2026-11-20", "500", INCOME);
        add("2026-12-03", "40", EXPENSE);
        goal("2026-11-05", "310.00", 12);

        SavingsGoalSummary s = today();

        assertThat(s.target()).isEqualTo(money("580.00")); // 500 + 310 × 8/31
        assertThat(s.difference()).isEqualTo(money("120.00")); // actual 460.00
        assertThat(s.status()).isEqualTo(GoalStatus.OVER_BUDGET);
        assertThat(s.monthlyAmount()).isEqualTo(money("310.00"));
        assertThat(s.months()).isEqualTo(12);
        assertThat(s.startDate()).isEqualTo(LocalDate.of(2026, 11, 5));
        assertThat(s.lastMonth()).isEqualTo(YearMonth.of(2027, 10));
    }

    @Test
    void readmeExample() {
        // Starting budget $500, goal $300, day 10 of a 30-day month: (10/30) × 300 + 500 = $600.
        add("2026-10-15", "500", INCOME);
        add("2026-11-02", "100", INCOME);
        goal("2026-10-01", "300.00", 3);

        SavingsGoalSummary s = on("2026-11-10");

        assertThat(s.target()).isEqualTo(money("600.00"));
        assertThat(s.difference()).isEqualTo(money("0.00"));
        assertThat(s.status()).isEqualTo(GoalStatus.ON_TARGET);
    }

    @Test
    void goalSetOnTheFirstStartsFromThatDaysBalance() {
        add("2026-12-01", "1000", INCOME); // a starting balance, dated the 1st
        goal("2026-12-01", "310.00", 12);

        SavingsGoalSummary first = on("2026-12-01");
        assertThat(first.target()).isEqualTo(money("1000.00"));
        assertThat(first.status()).isEqualTo(GoalStatus.ON_TARGET);

        SavingsGoalSummary s = today();
        assertThat(s.target()).isEqualTo(money("1070.00")); // 0 + 1000 + 310 × 7/31
        assertThat(s.difference()).isEqualTo(money("70.00")); // the $1,000 isn't counted as saving
        assertThat(s.status()).isEqualTo(GoalStatus.OVER_BUDGET);
    }

    @Test
    void expenseOnTheStartDayAfterTheGoalCounts() {
        add("2026-12-08", "700", INCOME);
        goal("2026-12-08", "310.00", 12);
        add("2026-12-08", "50", EXPENSE);

        SavingsGoalSummary s = today();

        assertThat(s.target()).isEqualTo(money("700.00"));
        assertThat(s.difference()).isEqualTo(money("50.00"));
        assertThat(s.status()).isEqualTo(GoalStatus.OVER_BUDGET);
    }

    @Test
    void entryForAnEarlierDayAddedAfterTheGoalChangesNothing() {
        add("2026-12-01", "1000", INCOME);
        goal("2026-12-08", "310.00", 12);
        add("2026-12-05", "50", EXPENSE);

        SavingsGoalSummary s = today();

        assertThat(s.target()).isEqualTo(money("950.00"));
        assertThat(s.difference()).isEqualTo(money("0.00"));
        assertThat(s.status()).isEqualTo(GoalStatus.ON_TARGET);
    }

    @Test
    void deletingAnEarlierDaysEntryChangesNothing() {
        BalanceAdjustment old = addAndKeep("2026-12-01", "1000", INCOME);
        add("2026-12-02", "200", INCOME);
        goal("2026-12-08", "310.00", 12);
        adjustments.delete(old);

        SavingsGoalSummary s = today();

        assertThat(s.target()).isEqualTo(money("200.00"));
        assertThat(s.status()).isEqualTo(GoalStatus.ON_TARGET);
    }

    @Test
    void deletingAStartDayEntryCounts() {
        add("2026-12-01", "1000", INCOME);
        BalanceAdjustment sameDay = addAndKeep("2026-12-08", "100", EXPENSE);
        goal("2026-12-08", "310.00", 12);
        adjustments.delete(sameDay);

        SavingsGoalSummary s = today();

        assertThat(s.target()).isEqualTo(money("900.00"));
        assertThat(s.difference()).isEqualTo(money("100.00"));
        assertThat(s.status()).isEqualTo(GoalStatus.UNDER_BUDGET);
    }

    @Test
    void goalSetOnTheLastDayHandsOverToTheNormalRule() {
        add("2026-11-10", "500", INCOME);
        add("2026-11-30", "40", INCOME);
        goal("2026-11-30", "310.00", 12);

        SavingsGoalSummary lastDay = on("2026-11-30");
        assertThat(lastDay.target()).isEqualTo(money("540.00"));
        assertThat(lastDay.status()).isEqualTo(GoalStatus.ON_TARGET);

        assertThat(on("2026-12-01").target()).isEqualTo(money("550.00")); // 540 + 310 × 1/31
    }

    @Test
    void setGoalSavesTheStartDaysTotal() {
        add("2026-12-07", "500", INCOME);
        add("2026-12-08", "200", INCOME);
        add("2026-12-08", "230", EXPENSE);
        add("2026-12-09", "1000", INCOME);
        User bob = users.save(new User("bob", "{noop}pw", "Bob", "Jones"));
        adjustments.save(new BalanceAdjustment(bob, LocalDate.of(2026, 12, 8), money("999"), INCOME, true, "x"));

        SavingsGoalSummary s = service.setGoal(alice, money("300"), money("12"));

        SavingsGoal saved = goals.findByUserIdOrderByIdAsc(alice.getId()).get(0);
        assertThat(saved.getStartDayTotal()).isEqualByComparingTo("-30.00");
        assertThat(s.target()).isEqualTo(money("470.00"));
        assertThat(s.status()).isEqualTo(GoalStatus.ON_TARGET);
    }

    @Test
    void replacingLaterTheSameDaySavesTheNewTotal() {
        add("2026-12-08", "700", INCOME);
        service.setGoal(alice, money("300"), money("12"));
        add("2026-12-08", "50", EXPENSE);

        SavingsGoalSummary s = service.setGoal(alice, money("150"), money("6"));

        assertThat(s.target()).isEqualTo(money("650.00"));
        assertThat(s.status()).isEqualTo(GoalStatus.ON_TARGET);
        assertThat(goals.findByUserIdOrderByIdAsc(alice.getId()).get(1).getStartDayTotal())
                .isEqualByComparingTo("650.00");
    }

    @Test
    void firstMonthStartsFromTheBalanceOnTheDayItWasSet() {
        add("2026-12-01", "1000", INCOME);
        add("2026-12-05", "200", EXPENSE);
        goal("2026-12-03", "310.00", 12);

        SavingsGoalSummary s = today();

        assertThat(s.target()).isEqualTo(money("1050.00")); // 1000 + 310 × 5/31
        assertThat(s.difference()).isEqualTo(money("250.00")); // actual 800.00
        assertThat(s.status()).isEqualTo(GoalStatus.OVER_BUDGET);
    }

    @Test
    void goalSetTodayIsOnTarget() {
        add("2026-12-08", "700", INCOME);
        goal("2026-12-08", "310.00", 12);

        SavingsGoalSummary s = today();

        assertThat(s.target()).isEqualTo(money("700.00"));
        assertThat(s.difference()).isEqualTo(money("0.00"));
        assertThat(s.status()).isEqualTo(GoalStatus.ON_TARGET);
    }

    @Test
    void futureEntriesAreIgnored() {
        add("2026-11-20", "500", INCOME);
        add("2026-12-03", "40", EXPENSE);
        add("2026-12-09", "5000", INCOME);
        goal("2026-11-05", "310.00", 12);

        SavingsGoalSummary s = today();

        assertThat(s.target()).isEqualTo(money("580.00"));
        assertThat(s.difference()).isEqualTo(money("120.00"));
        assertThat(s.status()).isEqualTo(GoalStatus.OVER_BUDGET);
    }

    @Test
    void goalShowsThroughItsLastMonthThenEnds() {
        goal("2026-10-01", "100.00", 3); // October, November, December

        assertThat(service.summaryFor(alice.getId(), LocalDate.of(2026, 12, 31))).isPresent();
        assertThat(service.summaryFor(alice.getId(), LocalDate.of(2027, 1, 1))).isEmpty();
    }

    @Test
    void stoppedGoalIsNotShown() {
        SavingsGoal stopped = goal("2026-11-01", "100.00", 12);
        stopped.setStoppedOn(LocalDate.of(2026, 12, 8));
        goals.save(stopped);

        assertThat(service.summaryFor(alice.getId())).isEmpty();
    }

    @Test
    void lastMonthCrossesTheYear() {
        goal("2026-12-08", "100.00", 12);

        assertThat(today().lastMonth()).isEqualTo(YearMonth.of(2027, 11));
    }

    @Test
    void targetOnLastDayOfFebruaryIsBasePlusFullGoal() {
        add("2027-01-10", "100", INCOME);
        goal("2027-01-01", "50.00", 6);
        assertThat(on("2027-02-28").target()).isEqualTo(money("150.00"));

        goals.deleteAll();
        adjustments.deleteAll();
        add("2028-01-10", "100", INCOME);
        goal("2028-01-01", "50.00", 6);
        assertThat(on("2028-02-29").target()).isEqualTo(money("150.00"));
    }

    @Test
    void negativeBaseStillGivesTheRightResult() {
        add("2026-11-10", "100", EXPENSE);
        goal("2026-11-01", "310.00", 12);

        SavingsGoalSummary s = today();

        assertThat(s.target()).isEqualTo(money("-20.00")); // -100 + 80
        assertThat(s.difference()).isEqualTo(money("80.00")); // actual -100.00
        assertThat(s.status()).isEqualTo(GoalStatus.OVER_BUDGET);
    }

    @Test
    void targetRoundsHalfUpAndDifferenceUsesTheRoundedTarget() {
        add("2026-11-10", "10", INCOME);
        goal("2026-11-01", "100.00", 12);

        SavingsGoalSummary s = on("2026-12-01");

        assertThat(s.target()).isEqualTo(money("13.23")); // 10 + 100 × 1/31 = 13.2258…
        assertThat(s.difference()).isEqualTo(money("3.23"));
        assertThat(s.status()).isEqualTo(GoalStatus.OVER_BUDGET);
    }

    @Test
    void anotherUsersGoalIsIgnored() {
        User bob = users.save(new User("bob", "{noop}pw", "Bob", "Jones"));
        goals.save(new SavingsGoal(bob, new BigDecimal("100.00"), LocalDate.of(2026, 12, 1), 12,
                BigDecimal.ZERO.setScale(2)));

        assertThat(service.summaryFor(alice.getId())).isEmpty();
    }
}
