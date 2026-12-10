package com.mockbank.budget;

import com.mockbank.budget.domain.BalanceAdjustment;
import com.mockbank.budget.domain.User;
import com.mockbank.budget.repository.BalanceAdjustmentRepository;
import com.mockbank.budget.repository.RecurringSeriesRepository;
import com.mockbank.budget.repository.SavingsGoalRepository;
import com.mockbank.budget.repository.UserRepository;
import com.mockbank.budget.service.LoanEstimateService;
import com.mockbank.budget.service.LoanPaymentPlan;
import com.mockbank.budget.service.LoanPaymentSchedule;
import com.mockbank.budget.service.LoanPaymentsService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.stream.Stream;

import static com.mockbank.budget.domain.AdjustmentType.EXPENSE;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@SpringBootTest
@Import(FixedClockConfig.class)
@Transactional
class LoanPaymentsServiceTest {

    private static final BigDecimal AMOUNT = new BigDecimal("5000.00");
    private static final BigDecimal TERM = new BigDecimal("36");
    private static final BigDecimal RATE = new BigDecimal("7.5");
    private static final LocalDate JAN_15 = LocalDate.parse("2027-01-15");

    @Autowired
    private LoanPaymentsService service;

    @Autowired
    private LoanEstimateService estimateService;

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
        goals.deleteAll();
        adjustments.deleteAll();
        series.deleteAll();
        users.deleteAll();
        user = users.save(new User("alice", "{noop}pw", "Alice", "Smith"));
    }

    private List<BalanceAdjustment> saved() {
        return adjustments.findAll().stream()
                .sorted(java.util.Comparator.comparing(BalanceAdjustment::getAdjustmentDate)).toList();
    }

    @Test
    void checkReturnsThePlanAndSavesNothing() {
        LoanPaymentPlan plan = service.check(AMOUNT, TERM, RATE, JAN_15, "Loan payment");

        assertThat(plan.monthlyPayment()).isEqualTo(new BigDecimal("155.54"));
        assertThat(plan.paymentCount()).isEqualTo(36);
        assertThat(plan.firstPaymentDate()).isEqualTo(JAN_15);
        assertThat(plan.lastPaymentDate()).isEqualTo(LocalDate.parse("2029-12-15"));
        assertThat(plan.firstDates()).containsExactly(JAN_15, LocalDate.parse("2027-02-15"),
                LocalDate.parse("2027-03-15"));
        assertThat(plan.description()).isEqualTo("Loan payment");
        assertThat(adjustments.count()).isZero();
        assertThat(series.count()).isZero();
    }

    @Test
    void addSavesOneMonthlyRepeatOfPlannedExpenses() {
        service.add(user, AMOUNT, TERM, RATE, JAN_15, "Loan payment");

        List<BalanceAdjustment> rows = saved();
        assertThat(rows).hasSize(36);
        assertThat(rows).allSatisfy(row -> {
            assertThat(row.getType()).isEqualTo(EXPENSE);
            assertThat(row.isPlanned()).isTrue();
            assertThat(row.getAmount()).isEqualTo(new BigDecimal("155.54"));
            assertThat(row.getDescription()).isEqualTo("Loan payment");
        });
        assertThat(rows.stream().map(BalanceAdjustment::getAdjustmentDate).toList())
                .isEqualTo(LoanPaymentSchedule.dates(JAN_15, 36));
        assertThat(rows.get(0).getAdjustmentDate()).isEqualTo(JAN_15);
        assertThat(rows.get(35).getAdjustmentDate()).isEqualTo(LocalDate.parse("2029-12-15"));
        assertThat(series.count()).isEqualTo(1);
        var rule = rows.get(0).getSeries().toRule();
        assertThat(rule.kind().name()).isEqualTo("MONTHLY_DAYS");
        assertThat(rule.monthDays()).containsExactly("15");
        assertThat(rule.end()).isEqualTo(LocalDate.parse("2029-12-15"));
    }

    @Test
    void addOnTheLastDayUsesTheLastDay() {
        service.add(user, AMOUNT, new BigDecimal("3"), RATE, LocalDate.parse("2027-01-31"), null);

        List<BalanceAdjustment> rows = saved();
        assertThat(rows.stream().map(BalanceAdjustment::getAdjustmentDate).toList()).containsExactly(
                LocalDate.parse("2027-01-31"), LocalDate.parse("2027-02-28"), LocalDate.parse("2027-03-31"));
        assertThat(rows.get(0).getSeries().toRule().monthDays()).containsExactly("LAST");
    }

    @Test
    void aOneMonthLoanIsASingleEntry() {
        LoanPaymentPlan plan = service.add(user, AMOUNT, BigDecimal.ONE, RATE, JAN_15, null);

        List<BalanceAdjustment> rows = saved();
        assertThat(rows).hasSize(1);
        assertThat(rows.get(0).getSeries()).isNull();
        assertThat(plan.paymentCount()).isEqualTo(1);
        assertThat(plan.firstDates()).containsExactly(JAN_15);
        assertThat(plan.lastPaymentDate()).isEqualTo(JAN_15);
    }

    @Test
    void aDescriptionOfOnlyUnicodeSpacesBecomesLoanPayment() {
        LoanPaymentPlan plan = service.add(user, AMOUNT, BigDecimal.ONE, RATE, JAN_15, "  ");
        assertThat(plan.description()).isEqualTo("Loan payment");
        assertThat(saved().get(0).getDescription()).isEqualTo("Loan payment");
    }

    @Test
    void blankDescriptionBecomesLoanPayment() {
        LoanPaymentPlan blank = service.add(user, AMOUNT, BigDecimal.ONE, RATE, JAN_15, "   ");
        assertThat(blank.description()).isEqualTo("Loan payment");
        assertThat(saved().get(0).getDescription()).isEqualTo("Loan payment");

        LoanPaymentPlan named = service.check(AMOUNT, BigDecimal.ONE, RATE, JAN_15, "  Car loan  ");
        assertThat(named.description()).isEqualTo("Car loan");
        service.add(user, AMOUNT, BigDecimal.ONE, RATE, JAN_15.plusMonths(1), "  Car loan  ");
        assertThat(saved().get(1).getDescription()).isEqualTo("Car loan");
    }

    static Stream<Arguments> refusals() {
        BigDecimal term37 = new BigDecimal("37");
        return Stream.of(
                Arguments.of(null, TERM, null, "Loan payment", "Enter a loan amount"),
                Arguments.of(AMOUNT, TERM, null, "Loan payment", "Enter a first payment date"),
                Arguments.of(AMOUNT, TERM, LocalDate.parse("1999-12-31"), "Loan payment",
                        "Enter a date between 2000 and 2100"),
                Arguments.of(AMOUNT, TERM, LocalDate.parse("2027-01-30"), "Loan payment",
                        LoanPaymentSchedule.DAY_MESSAGE),
                Arguments.of(AMOUNT, term37, LocalDate.parse("2098-01-15"), "Loan payment",
                        LoanPaymentsService.LAST_PAYMENT_MESSAGE),
                Arguments.of(AMOUNT, TERM, JAN_15, "x".repeat(101), "Description can be at most 100 characters"));
    }

    @ParameterizedTest
    @MethodSource("refusals")
    void refusals(BigDecimal amount, BigDecimal term, LocalDate first, String description, String message) {
        assertThatThrownBy(() -> service.check(amount, term, RATE, first, description))
                .isInstanceOf(IllegalArgumentException.class).hasMessage(message);
        assertThatThrownBy(() -> service.add(user, amount, term, RATE, first, description))
                .isInstanceOf(IllegalArgumentException.class).hasMessage(message);
        assertThat(adjustments.count()).isZero();
        assertThat(series.count()).isZero();
    }

    @Test
    void lateLoanEndingInDecember2100IsAllowed() {
        LoanPaymentPlan plan = service.add(user, AMOUNT, TERM, RATE, LocalDate.parse("2098-01-15"), null);

        assertThat(saved()).hasSize(36);
        assertThat(plan.lastPaymentDate()).isEqualTo(LocalDate.parse("2100-12-15"));
    }

    @Test
    void paymentsNeverBecomeTheStartingBalance() {
        user.setAwaitingStartingBalance(true);
        users.save(user);

        service.add(user, AMOUNT, TERM, RATE, JAN_15, null);

        assertThat(saved()).noneMatch(BalanceAdjustment::isStartingBalance);
        assertThat(users.findById(user.getId()).orElseThrow().isAwaitingStartingBalance()).isTrue();
    }

    @Test
    void estimatorStillChecksInTheSameOrder() {
        assertThatThrownBy(() -> estimateService.estimate(user, BigDecimal.ZERO, BigDecimal.ZERO, RATE))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Loan amount must be more than $0.00");
    }
}
