package com.mockbank.budget;

import com.mockbank.budget.domain.AdjustmentType;
import com.mockbank.budget.domain.BalanceAdjustment;
import com.mockbank.budget.domain.User;
import com.mockbank.budget.repository.BalanceAdjustmentRepository;
import com.mockbank.budget.repository.SavingsGoalRepository;
import com.mockbank.budget.repository.UserRepository;
import com.mockbank.budget.service.BalanceService;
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
    private SavingsGoalRepository goals;

    private User user;

    @BeforeEach
    void setUp() {
        goals.deleteAll(); // goals reference users
        adjustments.deleteAll();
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
}
