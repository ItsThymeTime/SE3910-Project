package com.mockbank.budget;

import com.mockbank.budget.domain.AdjustmentType;
import com.mockbank.budget.domain.BalanceAdjustment;
import com.mockbank.budget.domain.User;
import com.mockbank.budget.repository.BalanceAdjustmentRepository;
import com.mockbank.budget.repository.RecurringSeriesRepository;
import com.mockbank.budget.repository.SavingsGoalRepository;
import com.mockbank.budget.repository.UserRepository;
import com.mockbank.budget.service.BalanceService;
import com.mockbank.budget.service.ChangeScope;
import com.mockbank.budget.service.EntryValues;
import com.mockbank.budget.service.RepeatRequest;
import com.mockbank.budget.service.RepeatSchedule;
import com.mockbank.budget.service.SavedEntry;
import com.mockbank.budget.service.StartingBalanceAlreadySetException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;

import static com.mockbank.budget.domain.AdjustmentType.EXPENSE;
import static com.mockbank.budget.domain.AdjustmentType.INCOME;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@SpringBootTest
@Import(FixedClockConfig.class)
@Transactional
class BalanceServiceTest {

    @Autowired
    private BalanceService balanceService;

    @Autowired
    private UserRepository users;

    @Autowired
    private BalanceAdjustmentRepository adjustments;

    @Autowired
    private RecurringSeriesRepository series;

    @Autowired
    private SavingsGoalRepository goals;

    private User user;

    @BeforeEach
    void setUp() {
        goals.deleteAll(); // goals reference users
        adjustments.deleteAll();
        series.deleteAll(); // series reference users
        users.deleteAll();
        user = users.save(new User("alice", "{noop}pw", "Alice", "Smith"));
    }

    private void add(String date, String amount, AdjustmentType type) {
        adjustments.save(new BalanceAdjustment(user, LocalDate.parse(date), new BigDecimal(amount), type, true, "x"));
    }

    @Test
    void currentBalanceIsZeroWithTwoDecimalsWhenNoAdjustments() {
        assertThat(balanceService.currentBalance(user.getId())).isEqualTo(new BigDecimal("0.00"));
    }

    @Test
    void currentBalanceUsesTodayFromClock() {
        add("2026-12-08", "10.00", INCOME);
        add("2026-12-09", "5.00", INCOME);

        assertThat(balanceService.currentBalance(user.getId())).isEqualTo(new BigDecimal("10.00"));
    }

    @Test
    void addStartingBalanceCreatesUnplannedIncomeDatedToday() {
        BalanceAdjustment created = balanceService.addStartingBalance(user, new BigDecimal("1500.00"));

        assertThat(created.getAdjustmentDate()).isEqualTo(LocalDate.parse("2026-12-08"));
        assertThat(created.getType()).isEqualTo(INCOME);
        assertThat(created.isPlanned()).isFalse();
        assertThat(created.getDescription()).isEqualTo("Starting balance");
        assertThat(created.getAmount()).isEqualByComparingTo("1500.00");
        assertThat(balanceService.hasAdjustments(user.getId())).isTrue();
    }

    @Test
    void addStartingBalanceRejectsSecondTime() {
        balanceService.addStartingBalance(user, new BigDecimal("1500.00"));

        assertThatThrownBy(() -> balanceService.addStartingBalance(user, new BigDecimal("20.00")))
                .isInstanceOf(StartingBalanceAlreadySetException.class);
    }

    @ParameterizedTest
    @ValueSource(strings = {"0", "-5", "1500.555", "10000000000.00"})
    void addStartingBalanceRejectsBadAmounts(String amount) {
        assertThatThrownBy(() -> balanceService.addStartingBalance(user, new BigDecimal(amount)))
                .isInstanceOf(IllegalArgumentException.class);
        assertThat(balanceService.hasAdjustments(user.getId())).isFalse();
    }

    @Test
    void addStartingBalanceRejectsNull() {
        assertThatThrownBy(() -> balanceService.addStartingBalance(user, null))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void adjustmentsForMonthDelegatesWithFirstAndLastDay() {
        add("2028-02-29", "1.00", INCOME);  // leap day
        add("2028-03-01", "1.00", INCOME);  // next month

        assertThat(balanceService.adjustmentsForMonth(user.getId(), YearMonth.of(2028, 2)))
                .extracting(a -> a.getAdjustmentDate().toString())
                .containsExactly("2028-02-29");
    }

    // ---- starting-balance flag ----

    private BalanceAdjustment addVia(String date, String amount, AdjustmentType type) {
        return balanceService.addAdjustment(user, LocalDate.parse(date), new BigDecimal(amount), type, true, "x");
    }

    private boolean markerOn() {
        return users.findById(user.getId()).orElseThrow().isAwaitingStartingBalance();
    }

    private long flaggedCount() {
        return adjustments.findAll().stream().filter(BalanceAdjustment::isStartingBalance).count();
    }

    @Test
    void startingBalancePopupEntryIsFlagged() {
        BalanceAdjustment created = balanceService.addStartingBalance(user, new BigDecimal("500.00"));

        assertThat(created.isStartingBalance()).isTrue();
        assertThat(markerOn()).isFalse();
    }

    @Test
    void firstIncomeIsFlaggedWhateverItsDescription() {
        BalanceAdjustment created = balanceService.addAdjustment(
                user, LocalDate.parse("2026-12-20"), new BigDecimal("1200.00"), INCOME, true, "Paycheck");

        assertThat(created.isStartingBalance()).isTrue();
        assertThat(markerOn()).isFalse();
    }

    @Test
    void expenseFirstThenIncome() {
        BalanceAdjustment expense = addVia("2026-12-01", "50.00", EXPENSE);
        BalanceAdjustment income = addVia("2026-12-02", "1200.00", INCOME);

        assertThat(expense.isStartingBalance()).isFalse();
        assertThat(income.isStartingBalance()).isTrue();
    }

    @Test
    void secondIncomeIsNotFlagged() {
        BalanceAdjustment first = addVia("2026-12-01", "500.00", INCOME);
        BalanceAdjustment second = addVia("2026-12-02", "200.00", INCOME);

        assertThat(first.isStartingBalance()).isTrue();
        assertThat(second.isStartingBalance()).isFalse();
    }

    @Test
    void deletingTheFlaggedEntryDoesNotMoveTheFlag() {
        BalanceAdjustment first = addVia("2026-12-01", "500.00", INCOME);
        addVia("2026-12-02", "200.00", INCOME);
        addVia("2026-12-03", "100.00", EXPENSE);

        balanceService.deleteAdjustment(user, first.getId());

        assertThat(flaggedCount()).isZero();
        assertThat(balanceService.currentBalance(user.getId())).isEqualByComparingTo("100.00");
        assertThat(markerOn()).isFalse();
        assertThat(addVia("2026-12-04", "50.00", INCOME).isStartingBalance()).isFalse();
    }

    @Test
    void deleteThatLeavesTodaysBalanceAtZeroTurnsTheMarkerOn() {
        BalanceAdjustment first = addVia("2026-12-01", "500.00", INCOME);
        addVia("2026-12-02", "200.00", INCOME);
        addVia("2026-12-03", "200.00", EXPENSE);

        balanceService.deleteAdjustment(user, first.getId());

        assertThat(balanceService.currentBalance(user.getId())).isEqualByComparingTo("0.00");
        assertThat(markerOn()).isTrue();
        BalanceAdjustment next = addVia("2026-12-05", "300.00", INCOME);
        assertThat(next.isStartingBalance()).isTrue();
        assertThat(flaggedCount()).isEqualTo(1);
    }

    @Test
    void zeroTodayCountsEvenWithFutureEntries() {
        BalanceAdjustment first = addVia("2026-12-08", "500.00", INCOME);
        addVia("2026-12-20", "900.00", INCOME);

        balanceService.deleteAdjustment(user, first.getId());

        assertThat(balanceService.currentBalance(user.getId())).isEqualByComparingTo("0.00");
        assertThat(markerOn()).isTrue();
    }

    @Test
    void spendingDownToZeroDoesNotTurnTheMarkerOn() {
        addVia("2026-12-01", "500.00", INCOME);
        addVia("2026-12-02", "500.00", EXPENSE);

        assertThat(markerOn()).isFalse();
        assertThat(addVia("2026-12-03", "50.00", INCOME).isStartingBalance()).isFalse();
    }

    @Test
    void newFlagClearsTheOldOne() {
        BalanceAdjustment first = addVia("2026-12-01", "500.00", INCOME);
        addVia("2026-12-02", "500.00", EXPENSE);
        BalanceAdjustment hundred = addVia("2026-12-03", "100.00", INCOME);

        balanceService.deleteAdjustment(user, hundred.getId());
        assertThat(balanceService.currentBalance(user.getId())).isEqualByComparingTo("0.00");
        assertThat(markerOn()).isTrue();

        BalanceAdjustment next = addVia("2026-12-04", "50.00", INCOME);

        assertThat(next.isStartingBalance()).isTrue();
        assertThat(adjustments.findById(first.getId()).orElseThrow().isStartingBalance()).isFalse();
        assertThat(flaggedCount()).isEqualTo(1);
    }

    @Test
    void deleteThatLeavesANonZeroBalanceKeepsTheMarkerOff() {
        addVia("2026-12-01", "500.00", INCOME);
        BalanceAdjustment other = addVia("2026-12-02", "200.00", INCOME);

        balanceService.deleteAdjustment(user, other.getId());

        assertThat(balanceService.currentBalance(user.getId())).isEqualByComparingTo("500.00");
        assertThat(markerOn()).isFalse();
    }

    @Test
    void savingsForMonthLeavesOutTheStartingBalance() {
        balanceService.addStartingBalance(user, new BigDecimal("1500.00"));
        add("2026-12-01", "950.00", EXPENSE);
        add("2026-12-20", "1200.00", INCOME);
        add("2026-12-31", "86.40", EXPENSE);
        add("2026-11-30", "5.00", INCOME);
        add("2027-01-01", "5.00", INCOME);

        assertThat(balanceService.savingsForMonth(user.getId(), YearMonth.of(2026, 12))).isEqualTo(new BigDecimal("163.60"));
    }

    @Test
    void savingsForMonthIsZeroWithNoEntries() {
        assertThat(balanceService.savingsForMonth(user.getId(), YearMonth.of(2026, 12))).isEqualTo(new BigDecimal("0.00"));
    }

    @Test
    void savingsForMonthCanBeNegative() {
        add("2026-12-03", "20.00", EXPENSE);

        assertThat(balanceService.savingsForMonth(user.getId(), YearMonth.of(2026, 12))).isEqualTo(new BigDecimal("-20.00"));
    }

    private RepeatRequest everyWeeks(int weeks) {
        return new RepeatRequest("EVERY_N_WEEKS", weeks, null, null, null, "NEVER", null);
    }

    private EntryValues planned(String date, String amount, AdjustmentType type) {
        return new EntryValues(LocalDate.parse(date), new BigDecimal(amount), type, true, "Pay");
    }

    @Test
    void repeatSavesEveryCopy() {
        RepeatRequest repeat = everyWeeks(2);

        SavedEntry saved = balanceService.addEntry(user, planned("2026-12-04", "10.00", EXPENSE), repeat);

        int expected = RepeatSchedule.dates(repeat.toRule(LocalDate.parse("2026-12-04"))).size();
        assertThat(saved.repeatCount()).isEqualTo(expected);
        assertThat(adjustments.count()).isEqualTo(expected);
        assertThat(series.count()).isEqualTo(1);
        assertThat(saved.first().getAdjustmentDate()).isEqualTo(LocalDate.parse("2026-12-04"));
        assertThat(saved.first().getSeries()).isNotNull();
        assertThat(saved.first().isPlanned()).isTrue();
    }

    @Test
    void singleEntryHasNoRepeatCount() {
        SavedEntry saved = balanceService.addEntry(user, planned("2026-12-04", "10.00", EXPENSE), null);

        assertThat(saved.repeatCount()).isNull();
        assertThat(saved.first().getSeries()).isNull();
    }

    @Test
    void pastCopiesCountToday() {
        balanceService.addEntry(user, planned("2026-11-10", "10.00", INCOME),
                new RepeatRequest("EVERY_N_WEEKS", 1, null, null, null, "ON_DATE", LocalDate.parse("2027-01-31")));

        // 11-10, 11-17, 11-24, 12-01 and 12-08 are on or before today (2026-12-08)
        assertThat(balanceService.currentBalance(user.getId())).isEqualTo(new BigDecimal("50.00"));
    }

    @Test
    void unplannedRepeatRejected() {
        EntryValues unplanned = new EntryValues(LocalDate.parse("2026-12-04"), new BigDecimal("10"), EXPENSE, false, null);

        assertThatThrownBy(() -> balanceService.addEntry(user, unplanned, everyWeeks(1)))
                .isInstanceOf(IllegalArgumentException.class).hasMessage("Repeats are always planned");
    }

    @Test
    void noDatesRejected() {
        RepeatRequest repeat = new RepeatRequest("MONTHLY_DAYS", null, List.of("1"), null, null, "ON_DATE",
                LocalDate.parse("2026-12-25"));
        long adjustmentsBefore = adjustments.count();
        long seriesBefore = series.count();

        assertThatThrownBy(() -> balanceService.addEntry(user, planned("2026-12-10", "10", EXPENSE), repeat))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("This repeat has no dates before its end date");
        assertThat(adjustments.count()).isEqualTo(adjustmentsBefore);
        assertThat(series.count()).isEqualTo(seriesBefore);
    }

    @Test
    void firstIncomeCopyIsStartingBalance() {
        SavedEntry saved = balanceService.addEntry(user, planned("2026-12-04", "10.00", INCOME), everyWeeks(2));

        assertThat(saved.first().isStartingBalance()).isTrue();
        assertThat(adjustments.findAll().stream().filter(BalanceAdjustment::isStartingBalance)).hasSize(1);
        assertThat(users.findById(user.getId()).orElseThrow().isAwaitingStartingBalance()).isFalse();
    }

    @Test
    void expenseRepeatDoesNotTakeFlag() {
        SavedEntry saved = balanceService.addEntry(user, planned("2026-12-04", "10.00", EXPENSE), everyWeeks(2));

        assertThat(saved.first().isStartingBalance()).isFalse();
        assertThat(adjustments.findAll().stream().filter(BalanceAdjustment::isStartingBalance)).isEmpty();
        assertThat(users.findById(user.getId()).orElseThrow().isAwaitingStartingBalance()).isTrue();
    }

    // ----- deleting with a scope -----

    private RepeatRequest weeklyUntil(String end) {
        return new RepeatRequest("EVERY_N_WEEKS", 1, null, null, null, "ON_DATE", LocalDate.parse(end));
    }

    private BalanceAdjustment copyScheduled(String date) {
        return adjustments.findAll().stream()
                .filter(a -> a.getSeries() != null && LocalDate.parse(date).equals(a.getScheduledDate()))
                .findFirst().orElseThrow();
    }

    private List<LocalDate> remainingDates() {
        return adjustments.findAll().stream().map(BalanceAdjustment::getAdjustmentDate).sorted().toList();
    }

    @Test
    void futureDeletesFromScheduledDate() {
        balanceService.addEntry(user, planned("2026-12-01", "10.00", EXPENSE), weeklyUntil("2027-01-26"));
        Long seriesId = series.findAll().get(0).getId();

        balanceService.deleteAdjustment(user, copyScheduled("2026-12-15").getId(), ChangeScope.FUTURE);

        assertThat(remainingDates()).containsExactly(LocalDate.parse("2026-12-01"), LocalDate.parse("2026-12-08"));
        assertThat(series.findById(seriesId).orElseThrow().getEndDate()).isEqualTo(LocalDate.parse("2026-12-14"));
    }

    @Test
    void movedCopyGoesBySchedule() {
        balanceService.addEntry(user, planned("2026-12-01", "10.00", EXPENSE), weeklyUntil("2027-01-26"));
        BalanceAdjustment moved = copyScheduled("2026-12-22");
        moved.update(LocalDate.parse("2026-12-09"), new BigDecimal("10.00"), EXPENSE, true, "Pay");
        adjustments.save(moved);

        balanceService.deleteAdjustment(user, copyScheduled("2026-12-15").getId(), ChangeScope.FUTURE);

        assertThat(remainingDates()).containsExactly(LocalDate.parse("2026-12-01"), LocalDate.parse("2026-12-08"));
    }

    @Test
    void futureFromFirstCopyDeletesSeries() {
        balanceService.addEntry(user, planned("2026-12-01", "10.00", EXPENSE), weeklyUntil("2027-01-26"));

        balanceService.deleteAdjustment(user, copyScheduled("2026-12-01").getId(), ChangeScope.FUTURE);

        assertThat(adjustments.count()).isZero();
        assertThat(series.count()).isZero();
    }

    @Test
    void oneDeletesOnlyThatCopy() {
        balanceService.addEntry(user, planned("2026-12-01", "10.00", EXPENSE), weeklyUntil("2026-12-22"));

        balanceService.deleteAdjustment(user, copyScheduled("2026-12-08").getId(), ChangeScope.ONE);

        assertThat(remainingDates()).containsExactly(LocalDate.parse("2026-12-01"), LocalDate.parse("2026-12-15"),
                LocalDate.parse("2026-12-22"));
        assertThat(series.count()).isEqualTo(1);
    }

    @Test
    void onlyCopyDeletedRemovesSeries() {
        balanceService.addEntry(user, planned("2026-12-01", "10.00", EXPENSE), weeklyUntil("2026-12-02"));

        balanceService.deleteAdjustment(user, copyScheduled("2026-12-01").getId(), ChangeScope.ONE);

        assertThat(adjustments.count()).isZero();
        assertThat(series.count()).isZero();
    }

    @Test
    void futureOnSingleActsLikeOne() {
        add("2026-12-01", "10.00", EXPENSE);
        add("2026-12-15", "10.00", EXPENSE);
        Long id = adjustments.findAll().stream()
                .filter(a -> a.getAdjustmentDate().equals(LocalDate.parse("2026-12-01"))).findFirst().orElseThrow().getId();

        balanceService.deleteAdjustment(user, id, ChangeScope.FUTURE);

        assertThat(remainingDates()).containsExactly(LocalDate.parse("2026-12-15"));
    }

    @Test
    void scopeParsing() {
        assertThat(ChangeScope.parse(null, "bad")).isEqualTo(ChangeScope.ONE);
        assertThat(ChangeScope.parse("ONE", "bad")).isEqualTo(ChangeScope.ONE);
        assertThat(ChangeScope.parse("FUTURE", "bad")).isEqualTo(ChangeScope.FUTURE);
        assertThatThrownBy(() -> ChangeScope.parse("ALL", "bad"))
                .isInstanceOf(IllegalArgumentException.class).hasMessage("bad");
        assertThatThrownBy(() -> ChangeScope.parse("future", "bad")).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void zeroCheckRunsOnceAfterFuture() {
        balanceService.addEntry(user, planned("2026-11-01", "10.00", INCOME), null);
        balanceService.addEntry(user, planned("2026-12-01", "10.00", EXPENSE), weeklyUntil("2026-12-15"));
        assertThat(users.findById(user.getId()).orElseThrow().isAwaitingStartingBalance()).isFalse();

        // balance today: 10 - 20 = -10; dropping the 12-08 and 12-15 copies leaves 10 - 10 = 0.00
        balanceService.deleteAdjustment(user, copyScheduled("2026-12-08").getId(), ChangeScope.FUTURE);

        assertThat(balanceService.currentBalance(user.getId())).isEqualTo(new BigDecimal("0.00"));
        assertThat(users.findById(user.getId()).orElseThrow().isAwaitingStartingBalance()).isTrue();
    }

    // ----- editing -----

    private SavedEntry edit(Long id, ChangeScope scope, EntryValues values, RepeatRequest repeat) {
        return balanceService.editEntry(user, id, scope, values, repeat);
    }

    @Test
    void singleEditedInPlaceKeepsId() {
        BalanceAdjustment single = addVia("2026-12-01", "10.00", EXPENSE);

        SavedEntry saved = edit(single.getId(), ChangeScope.ONE,
                new EntryValues(LocalDate.parse("2026-12-03"), new BigDecimal("12.5"), INCOME, false, "  Edited  "), null);

        assertThat(saved.first().getId()).isEqualTo(single.getId());
        assertThat(saved.repeatCount()).isNull();
        BalanceAdjustment stored = adjustments.findById(single.getId()).orElseThrow();
        assertThat(stored.getAdjustmentDate()).isEqualTo(LocalDate.parse("2026-12-03"));
        assertThat(stored.getAmount()).isEqualTo(new BigDecimal("12.50"));
        assertThat(stored.getType()).isEqualTo(INCOME);
        assertThat(stored.isPlanned()).isFalse();
        assertThat(stored.getDescription()).isEqualTo("Edited");
        assertThat(adjustments.count()).isEqualTo(1);
        // an in-place edit never changes a flag, even an expense turned into an income while waiting
        assertThat(stored.isStartingBalance()).isFalse();
        assertThat(markerOn()).isTrue();
    }

    @Test
    void singleBecomesRepeat() {
        BalanceAdjustment single = addVia("2026-12-01", "10.00", EXPENSE);

        // the scope is ignored for a single entry
        SavedEntry saved = edit(single.getId(), ChangeScope.FUTURE, planned("2026-12-02", "20.00", EXPENSE),
                weeklyUntil("2026-12-23"));

        assertThat(saved.repeatCount()).isEqualTo(4); // 12-02, 12-09, 12-16 and 12-23
        assertThat(saved.first().getAdjustmentDate()).isEqualTo(LocalDate.parse("2026-12-02"));
        assertThat(saved.first().getSeries()).isNotNull();
        assertThat(adjustments.findById(single.getId())).isEmpty();
        assertThat(remainingDates()).containsExactly(LocalDate.parse("2026-12-02"), LocalDate.parse("2026-12-09"),
                LocalDate.parse("2026-12-16"), LocalDate.parse("2026-12-23"));
    }

    @Test
    void flaggedSingleBecomesRepeatMovesFlagToFirstCopy() {
        BalanceAdjustment first = addVia("2026-12-01", "500.00", INCOME);
        assertThat(first.isStartingBalance()).isTrue();

        SavedEntry saved = edit(first.getId(), ChangeScope.ONE, planned("2026-12-04", "500.00", INCOME),
                weeklyUntil("2026-12-25"));

        assertThat(saved.first().getAdjustmentDate()).isEqualTo(LocalDate.parse("2026-12-04"));
        assertThat(saved.first().isStartingBalance()).isTrue();
        assertThat(flaggedCount()).isEqualTo(1);
        assertThat(markerOn()).isFalse();
    }

    @Test
    void flaggedTypeChange400() {
        BalanceAdjustment first = addVia("2026-12-01", "500.00", INCOME);

        assertThatThrownBy(() -> edit(first.getId(), ChangeScope.ONE, planned("2026-12-01", "500.00", EXPENSE), null))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("The starting balance is always an income");

        BalanceAdjustment stored = adjustments.findById(first.getId()).orElseThrow();
        assertThat(stored.getType()).isEqualTo(INCOME);
        assertThat(stored.isStartingBalance()).isTrue();
    }

    @Test
    void oneMovesCopyKeepsSchedule() {
        balanceService.addEntry(user, planned("2026-12-01", "10.00", EXPENSE), weeklyUntil("2026-12-22"));
        BalanceAdjustment copy = copyScheduled("2026-12-15");
        Long seriesId = copy.getSeries().getId();

        SavedEntry saved = edit(copy.getId(), ChangeScope.ONE,
                new EntryValues(LocalDate.parse("2026-12-17"), new BigDecimal("12"), EXPENSE, true, "Moved"), null);

        assertThat(saved.first().getId()).isEqualTo(copy.getId());
        assertThat(saved.repeatCount()).isNull();
        BalanceAdjustment stored = adjustments.findById(copy.getId()).orElseThrow();
        assertThat(stored.getAdjustmentDate()).isEqualTo(LocalDate.parse("2026-12-17"));
        assertThat(stored.getAmount()).isEqualTo(new BigDecimal("12.00"));
        assertThat(stored.getDescription()).isEqualTo("Moved");
        assertThat(stored.getSeries().getId()).isEqualTo(seriesId);
        assertThat(stored.getScheduledDate()).isEqualTo(LocalDate.parse("2026-12-15"));
        assertThat(remainingDates()).containsExactly(LocalDate.parse("2026-12-01"), LocalDate.parse("2026-12-08"),
                LocalDate.parse("2026-12-17"), LocalDate.parse("2026-12-22"));
        assertThat(adjustments.findAll().stream().filter(a -> !a.getId().equals(copy.getId())))
                .allSatisfy(a -> {
                    assertThat(a.getAmount()).isEqualTo(new BigDecimal("10.00"));
                    assertThat(a.getDescription()).isEqualTo("Pay");
                    assertThat(a.getAdjustmentDate()).isEqualTo(a.getScheduledDate());
                });
    }

    @Test
    void oneIgnoresTypeAndRepeat() {
        balanceService.addEntry(user, planned("2026-12-01", "10.00", EXPENSE), weeklyUntil("2026-12-22"));
        BalanceAdjustment copy = copyScheduled("2026-12-08");
        Long seriesId = copy.getSeries().getId();

        SavedEntry saved = edit(copy.getId(), ChangeScope.ONE,
                new EntryValues(LocalDate.parse("2026-12-08"), new BigDecimal("10.00"), INCOME, false, "Pay"),
                everyWeeks(1));

        assertThat(saved.repeatCount()).isNull();
        BalanceAdjustment stored = adjustments.findById(copy.getId()).orElseThrow();
        assertThat(stored.getType()).isEqualTo(EXPENSE);
        assertThat(stored.isPlanned()).isTrue();
        assertThat(stored.getSeries().getId()).isEqualTo(seriesId);
        assertThat(adjustments.count()).isEqualTo(4);
        assertThat(series.count()).isEqualTo(1);
    }

    @Test
    void futureWithoutRepeatLeavesOneEntry() {
        balanceService.addEntry(user, planned("2026-12-01", "10.00", EXPENSE), weeklyUntil("2027-01-26"));
        Long seriesId = series.findAll().get(0).getId();

        SavedEntry saved = edit(copyScheduled("2026-12-15").getId(), ChangeScope.FUTURE,
                planned("2026-12-16", "15.00", EXPENSE), null);

        assertThat(saved.repeatCount()).isNull();
        assertThat(saved.first().getSeries()).isNull();
        assertThat(saved.first().getAmount()).isEqualTo(new BigDecimal("15.00"));
        assertThat(remainingDates()).containsExactly(LocalDate.parse("2026-12-01"), LocalDate.parse("2026-12-08"),
                LocalDate.parse("2026-12-16"));
        assertThat(series.findById(seriesId).orElseThrow().getEndDate()).isEqualTo(LocalDate.parse("2026-12-14"));
    }

    @Test
    void futureInvalidBodyChangesNothing() {
        balanceService.addEntry(user, planned("2026-12-01", "10.00", EXPENSE), weeklyUntil("2027-01-26"));
        Long seriesId = series.findAll().get(0).getId();
        long before = adjustments.count();
        Long chosenId = copyScheduled("2026-12-15").getId();

        assertThatThrownBy(() -> edit(chosenId, ChangeScope.FUTURE, planned("2026-12-16", "15.00", EXPENSE),
                everyWeeks(53)))
                .isInstanceOf(IllegalArgumentException.class).hasMessage("Repeat every 1 to 52 weeks");
        assertThatThrownBy(() -> edit(chosenId, ChangeScope.FUTURE, planned("2026-12-08", "15.00", EXPENSE), null))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Start after December 8, 2026, the last earlier entry of this repeat");

        assertThat(adjustments.count()).isEqualTo(before);
        assertThat(adjustments.findById(chosenId)).isPresent();
        assertThat(series.findById(seriesId).orElseThrow().getEndDate()).isEqualTo(LocalDate.parse("2027-01-26"));
    }

    @Test
    void editNeverTurnsWaitingOn() {
        balanceService.addEntry(user, planned("2026-11-01", "10.00", INCOME), null);
        balanceService.addEntry(user, planned("2026-12-01", "10.00", EXPENSE), weeklyUntil("2026-12-15"));

        // balance today: 10 - 20 = -10; replacing the 12-08 and 12-15 copies with one entry on 12-09 leaves 0.00
        edit(copyScheduled("2026-12-08").getId(), ChangeScope.FUTURE, planned("2026-12-09", "10.00", EXPENSE), null);

        assertThat(balanceService.currentBalance(user.getId())).isEqualTo(new BigDecimal("0.00"));
        assertThat(markerOn()).isFalse();
    }

    @Test
    void awaitingUserFutureIncomeTakesFlag() {
        balanceService.addEntry(user, planned("2026-12-01", "10.00", EXPENSE), weeklyUntil("2027-01-26"));
        assertThat(markerOn()).isTrue();

        SavedEntry saved = edit(copyScheduled("2026-12-15").getId(), ChangeScope.FUTURE,
                planned("2026-12-16", "900.00", INCOME), weeklyUntil("2027-01-27"));

        assertThat(saved.first().isStartingBalance()).isTrue();
        assertThat(flaggedCount()).isEqualTo(1);
        assertThat(markerOn()).isFalse();
    }

    @Test
    void movedCopyFutureEditGoesBySchedule() {
        balanceService.addEntry(user, planned("2026-12-01", "10.00", EXPENSE), weeklyUntil("2027-01-26"));
        Long movedId = copyScheduled("2026-12-22").getId();
        edit(movedId, ChangeScope.ONE, planned("2026-12-09", "10.00", EXPENSE), null);

        edit(copyScheduled("2026-12-15").getId(), ChangeScope.FUTURE, planned("2026-12-15", "20.00", EXPENSE), null);

        assertThat(adjustments.findById(movedId)).isEmpty();
        assertThat(remainingDates()).containsExactly(LocalDate.parse("2026-12-01"), LocalDate.parse("2026-12-08"),
                LocalDate.parse("2026-12-15"));
    }

    // ----- a FUTURE change also reaches the repeats split off from the chosen one -----

    private List<BalanceAdjustment> copiesOnOrAfter(String date) {
        return adjustments.findAll().stream().filter(a -> a.getSeries() != null
                && !a.getAdjustmentDate().isBefore(LocalDate.parse(date))).toList();
    }

    private Long weeklyPaySeries() {
        balanceService.addEntry(user, planned("2026-12-04", "100.00", EXPENSE), weeklyUntil("2027-02-26"));
        return series.findAll().get(0).getId();
    }

    private void splitAt(String date, String amount) {
        edit(copyScheduled(date).getId(), ChangeScope.FUTURE, planned(date, amount, EXPENSE),
                weeklyUntil("2027-02-26"));
    }

    private Long otherSeriesThan(Long a) {
        return series.findAll().stream().map(s -> s.getId()).filter(id -> !id.equals(a)).findFirst().orElseThrow();
    }

    @Test
    void futureEditFromBeforeAnEarlierSplitReplacesTheSplitOffRepeat() {
        Long a = weeklyPaySeries();
        splitAt("2027-01-01", "120.00");
        Long b = otherSeriesThan(a);

        splitAt("2026-12-18", "130.00");

        assertThat(series.findById(b)).isEmpty();
        assertThat(series.count()).isEqualTo(2);
        List<BalanceAdjustment> onJan1 = adjustments.findAll().stream()
                .filter(x -> x.getAdjustmentDate().equals(LocalDate.parse("2027-01-01"))).toList();
        assertThat(onJan1).hasSize(1);
        assertThat(onJan1.get(0).getAmount()).isEqualTo(new BigDecimal("130.00"));
        Long c = onJan1.get(0).getSeries().getId();
        assertThat(series.findById(c).orElseThrow().getPreviousSeriesId()).isEqualTo(a);
        assertThat(adjustments.findAll().stream().map(BalanceAdjustment::getAdjustmentDate).distinct().count())
                .isEqualTo(adjustments.count());
    }

    @Test
    void futureDeleteFromBeforeAnEarlierSplitDeletesTheSplitOffRepeat() {
        Long a = weeklyPaySeries();
        splitAt("2027-01-01", "120.00");

        balanceService.deleteAdjustment(user, copyScheduled("2026-12-18").getId(), ChangeScope.FUTURE);

        assertThat(copiesOnOrAfter("2026-12-18")).isEmpty();
        assertThat(series.count()).isEqualTo(1);
        assertThat(series.findById(a)).isPresent();
        assertThat(remainingDates()).containsExactly(LocalDate.parse("2026-12-04"), LocalDate.parse("2026-12-11"));
    }

    @Test
    void futureEditSetsThePreviousSeries() {
        Long a = weeklyPaySeries();

        splitAt("2026-12-18", "120.00");

        Long b = otherSeriesThan(a);
        assertThat(series.findById(b).orElseThrow().getPreviousSeriesId()).isEqualTo(a);
        assertThat(series.findById(a).orElseThrow().getPreviousSeriesId()).isNull();
    }

    @Test
    void futureEditFromTheFirstCopyLeavesNoLinkToTheDeletedRepeat() {
        Long a = weeklyPaySeries();

        splitAt("2026-12-04", "150.00"); // every copy of A goes, so A itself is deleted

        assertThat(series.findById(a)).isEmpty();
        assertThat(series.findAll()).singleElement()
                .satisfies(s -> assertThat(s.getPreviousSeriesId()).isNull());
    }

    @Test
    void futureEditOfAWholeSplitOffRepeatLinksToItsPredecessor() {
        Long a = weeklyPaySeries();
        splitAt("2027-01-01", "120.00");
        Long b = otherSeriesThan(a);

        splitAt("2027-01-01", "125.00"); // B's first copy: B is deleted and replaced

        assertThat(series.findById(b)).isEmpty();
        Long c = otherSeriesThan(a);
        assertThat(series.findById(c).orElseThrow().getPreviousSeriesId()).isEqualTo(a);

        splitAt("2026-12-18", "130.00"); // from before both splits: the replacement must go too

        List<BalanceAdjustment> onJan1 = adjustments.findAll().stream()
                .filter(x -> x.getAdjustmentDate().equals(LocalDate.parse("2027-01-01"))).toList();
        assertThat(onJan1).singleElement()
                .satisfies(x -> assertThat(x.getAmount()).isEqualTo(new BigDecimal("130.00")));
    }

    @Test
    void futureDeleteFollowsAChainOfSplits() {
        weeklyPaySeries();
        splitAt("2026-12-25", "110.00");
        splitAt("2027-01-15", "120.00");
        assertThat(series.count()).isEqualTo(3);

        balanceService.deleteAdjustment(user, copyScheduled("2026-12-11").getId(), ChangeScope.FUTURE);

        assertThat(series.count()).isEqualTo(1);
        assertThat(remainingDates()).containsExactly(LocalDate.parse("2026-12-04"));
    }

    @Test
    void futureEditOfTheFlaggedCopyKeepsTheFlag() {
        balanceService.addEntry(user, planned("2026-12-04", "100.00", INCOME), weeklyUntil("2027-02-26"));
        assertThat(flaggedCount()).isEqualTo(1);

        SavedEntry saved = edit(copyScheduled("2026-12-04").getId(), ChangeScope.FUTURE,
                planned("2026-12-04", "150.00", INCOME), weeklyUntil("2027-02-26"));

        assertThat(saved.first().isStartingBalance()).isTrue();
        assertThat(saved.first().getScheduledDate()).isEqualTo(LocalDate.parse("2026-12-04"));
        assertThat(flaggedCount()).isEqualTo(1);
        assertThat(markerOn()).isFalse();
    }

    @Test
    void flagInASplitOffRepeatPassesToTheNewEntry() {
        balanceService.addEntry(user, planned("2026-12-04", "100.00", EXPENSE), weeklyUntil("2027-02-26"));
        // the user is awaiting a starting balance, so the first copy of the split-off income repeat is flagged
        edit(copyScheduled("2027-01-01").getId(), ChangeScope.FUTURE, planned("2027-01-01", "900.00", INCOME),
                weeklyUntil("2027-02-26"));
        assertThat(flaggedCount()).isEqualTo(1);

        SavedEntry saved = edit(copyScheduled("2026-12-18").getId(), ChangeScope.FUTURE,
                planned("2026-12-18", "950.00", INCOME), weeklyUntil("2027-02-26"));

        assertThat(saved.first().isStartingBalance()).isTrue();
        assertThat(saved.first().getScheduledDate()).isEqualTo(LocalDate.parse("2026-12-18"));
        assertThat(flaggedCount()).isEqualTo(1);
    }
}
