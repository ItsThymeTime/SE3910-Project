package com.mockbank.budget.repository;

import com.mockbank.budget.domain.BalanceAdjustment;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

/**
 * Database access for balance adjustments. Every query is scoped to one user id.
 */
public interface BalanceAdjustmentRepository extends JpaRepository<BalanceAdjustment, Long> {

    /** One user's adjustments between two dates (inclusive), in date order. */
    List<BalanceAdjustment> findByUserIdAndAdjustmentDateBetweenOrderByAdjustmentDateAscIdAsc(
            Long userId, LocalDate start, LocalDate end);

    boolean existsByUserId(Long userId);

    /** The adjustment with this id, but only if it belongs to this user. */
    Optional<BalanceAdjustment> findByIdAndUserId(Long id, Long userId);

    /**
     * Incomes minus expenses dated on or before {@code asOf}. Returns null when there are none.
     */
    @Query("select sum(case when a.type = com.mockbank.budget.domain.AdjustmentType.INCOME"
            + " then a.amount else -a.amount end)"
            + " from BalanceAdjustment a where a.user.id = :userId and a.adjustmentDate <= :asOf")
    BigDecimal balanceAsOf(@Param("userId") Long userId, @Param("asOf") LocalDate asOf);

    /**
     * Incomes minus expenses dated from {@code start} to {@code end} (inclusive), leaving out starting-balance
     * entries. Returns null when there are none.
     */
    @Query("select sum(case when a.type = com.mockbank.budget.domain.AdjustmentType.INCOME"
            + " then a.amount else -a.amount end)"
            + " from BalanceAdjustment a where a.user.id = :userId and a.startingBalance = false"
            + " and a.adjustmentDate between :start and :end")
    BigDecimal savingsBetween(@Param("userId") Long userId, @Param("start") LocalDate start,
                              @Param("end") LocalDate end);

    /**
     * Un-flags every starting-balance entry of this user. Pending changes are flushed first and the
     * persistence context is cleared afterwards, so no stale entity still shows the old flag.
     */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("update BalanceAdjustment a set a.startingBalance = false"
            + " where a.user.id = :userId and a.startingBalance = true")
    int clearStartingBalance(@Param("userId") Long userId);
}
