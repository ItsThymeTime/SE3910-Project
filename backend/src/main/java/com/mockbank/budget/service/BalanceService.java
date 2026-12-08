package com.mockbank.budget.service;

import com.mockbank.budget.domain.AdjustmentType;
import com.mockbank.budget.domain.BalanceAdjustment;
import com.mockbank.budget.domain.User;
import com.mockbank.budget.repository.BalanceAdjustmentRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;

/**
 * Balance rules. The balance is never stored: it is the sum of a user's adjustments dated
 * today or earlier (incomes add, expenses subtract), so it always agrees with the adjustments.
 */
@Service
public class BalanceService {

    private static final BigDecimal MAX_AMOUNT = new BigDecimal("9999999999.99"); // fits DECIMAL(12,2)

    private final BalanceAdjustmentRepository adjustments;
    private final Clock clock;

    public BalanceService(BalanceAdjustmentRepository adjustments, Clock clock) {
        this.adjustments = adjustments;
        this.clock = clock;
    }

    public BigDecimal currentBalance(Long userId) {
        BigDecimal sum = adjustments.balanceAsOf(userId, today());
        return (sum == null ? BigDecimal.ZERO : sum).setScale(2, RoundingMode.UNNECESSARY);
    }

    public boolean hasAdjustments(Long userId) {
        return adjustments.existsByUserId(userId);
    }

    public List<BalanceAdjustment> adjustmentsForMonth(Long userId, YearMonth month) {
        return adjustments.findByUserIdAndAdjustmentDateBetweenOrderByAdjustmentDateAscIdAsc(
                userId, month.atDay(1), month.atEndOfMonth());
    }

    /**
     * Records the user's starting balance as an unplanned income dated today.
     * Allowed only while the user has no adjustments at all.
     */
    @Transactional
    public BalanceAdjustment addStartingBalance(User user, BigDecimal amount) {
        if (amount == null || amount.signum() <= 0) {
            throw new IllegalArgumentException("Starting balance must be more than $0.00");
        }
        if (amount.stripTrailingZeros().scale() > 2) {
            throw new IllegalArgumentException("Use at most 2 decimal places");
        }
        if (amount.compareTo(MAX_AMOUNT) > 0) {
            throw new IllegalArgumentException("Amount is too large");
        }
        if (hasAdjustments(user.getId())) {
            throw new StartingBalanceAlreadySetException("Starting balance has already been set");
        }
        return adjustments.save(new BalanceAdjustment(
                user, today(), amount.setScale(2, RoundingMode.UNNECESSARY),
                AdjustmentType.INCOME, false, "Starting balance"));
    }

    private LocalDate today() {
        return LocalDate.now(clock);
    }
}
