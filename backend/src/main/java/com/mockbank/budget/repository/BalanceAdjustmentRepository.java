package com.mockbank.budget.repository;

import com.mockbank.budget.domain.BalanceAdjustment;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Collection;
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

    /** One user's adjustments between two dates (inclusive), with their repeats loaded, in date order. */
    @Query("select a from BalanceAdjustment a left join fetch a.series"
            + " where a.user.id = :userId and a.adjustmentDate between :start and :end"
            + " order by a.adjustmentDate asc, a.id asc")
    List<BalanceAdjustment> findMonthWithSeries(@Param("userId") Long userId, @Param("start") LocalDate start,
                                                @Param("end") LocalDate end);

    /** The adjustment with this id, but only if it belongs to this user, with its repeat loaded. */
    @Query("select a from BalanceAdjustment a left join fetch a.series"
            + " where a.id = :id and a.user.id = :userId")
    Optional<BalanceAdjustment> findWithSeriesByIdAndUserId(@Param("id") Long id, @Param("userId") Long userId);

    /** The earliest copy of a repeat. */
    Optional<BalanceAdjustment> findFirstBySeriesIdOrderByScheduledDateAscIdAsc(Long seriesId);

    long countBySeriesId(Long seriesId);

    /** True when one of these repeats holds the starting-balance entry. */
    boolean existsBySeriesIdInAndStartingBalanceTrue(Collection<Long> seriesIds);

    /** Deletes every copy of these repeats. */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("delete from BalanceAdjustment a where a.series.id in :seriesIds")
    int deleteBySeriesIds(@Param("seriesIds") Collection<Long> seriesIds);

    /** Deletes the copies of a repeat scheduled on or after {@code scheduledFrom}. */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("delete from BalanceAdjustment a where a.series.id = :seriesId and a.scheduledDate >= :scheduledFrom")
    int deleteSeriesFrom(@Param("seriesId") Long seriesId, @Param("scheduledFrom") LocalDate scheduledFrom);

    /** The latest scheduled date of a repeat that is before {@code before}, or null when there is none. */
    @Query("select max(a.scheduledDate) from BalanceAdjustment a"
            + " where a.series.id = :seriesId and a.scheduledDate < :before")
    LocalDate lastScheduledBefore(@Param("seriesId") Long seriesId, @Param("before") LocalDate before);

    /** Flags one entry as the starting balance, without loading it. */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("update BalanceAdjustment a set a.startingBalance = true where a.id = :id")
    int markStartingBalance(@Param("id") Long id);
}
