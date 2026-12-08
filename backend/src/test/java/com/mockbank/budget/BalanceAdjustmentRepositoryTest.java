package com.mockbank.budget;

import com.mockbank.budget.domain.AdjustmentType;
import com.mockbank.budget.domain.BalanceAdjustment;
import com.mockbank.budget.domain.User;
import com.mockbank.budget.repository.BalanceAdjustmentRepository;
import com.mockbank.budget.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;

import java.math.BigDecimal;
import java.time.LocalDate;

import static com.mockbank.budget.domain.AdjustmentType.EXPENSE;
import static com.mockbank.budget.domain.AdjustmentType.INCOME;
import static org.assertj.core.api.Assertions.assertThat;

/**
 * Checks the database queries behind the balance and the calendar against an in-memory database.
 */
@DataJpaTest
class BalanceAdjustmentRepositoryTest {

    @Autowired
    private UserRepository users;

    @Autowired
    private BalanceAdjustmentRepository adjustments;

    private User alice;
    private User bob;

    @BeforeEach
    void setUp() {
        alice = users.save(new User("alice", "{noop}pw", "Alice", "Smith"));
        bob = users.save(new User("bob", "{noop}pw", "Bob", "Jones"));
    }

    private BalanceAdjustment add(User user, String date, String amount, AdjustmentType type, boolean planned) {
        return adjustments.save(new BalanceAdjustment(
                user, LocalDate.parse(date), new BigDecimal(amount), type, planned, "x"));
    }

    @Test
    void balanceAsOfIsNullWithNoAdjustments() {
        assertThat(adjustments.balanceAsOf(alice.getId(), LocalDate.parse("2026-12-08"))).isNull();
    }

    @Test
    void balanceAddsIncomeSubtractsExpenseAndIncludesToday() {
        add(alice, "2026-12-01", "1500.00", INCOME, false);
        add(alice, "2026-12-01", "950.00", EXPENSE, true);
        add(alice, "2026-12-08", "86.40", EXPENSE, false);   // today counts
        add(alice, "2026-12-09", "1200.00", INCOME, true);   // future: excluded
        add(bob, "2026-12-01", "99999.00", INCOME, false);   // other user: excluded

        assertThat(adjustments.balanceAsOf(alice.getId(), LocalDate.parse("2026-12-08")))
                .isEqualByComparingTo("463.60");
    }

    @Test
    void monthQueryIncludesFirstAndLastDayOnlyForThatUserInDateOrder() {
        add(alice, "2026-12-31", "5.00", EXPENSE, true);
        add(alice, "2026-12-01", "7.00", INCOME, false);
        add(alice, "2026-11-30", "1.00", INCOME, false);  // previous month
        add(alice, "2027-01-01", "1.00", INCOME, false);  // next month
        add(bob, "2026-12-15", "1.00", INCOME, false);    // other user

        var result = adjustments.findByUserIdAndAdjustmentDateBetweenOrderByAdjustmentDateAscIdAsc(
                alice.getId(), LocalDate.parse("2026-12-01"), LocalDate.parse("2026-12-31"));

        assertThat(result).extracting(a -> a.getAdjustmentDate().toString())
                .containsExactly("2026-12-01", "2026-12-31");
    }

    @Test
    void existsByUserId() {
        assertThat(adjustments.existsByUserId(alice.getId())).isFalse();

        add(alice, "2026-12-01", "1.00", INCOME, false);

        assertThat(adjustments.existsByUserId(alice.getId())).isTrue();
        assertThat(adjustments.existsByUserId(bob.getId())).isFalse();
    }
}
