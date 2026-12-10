package com.mockbank.budget.repository;

import com.mockbank.budget.domain.RecurringSeries;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

/**
 * Database access for repeats.
 */
public interface RecurringSeriesRepository extends JpaRepository<RecurringSeries, Long> {

    /** The ids of the repeats that were split off directly from this one. */
    @Query("select s.id from RecurringSeries s where s.previousSeriesId = :id")
    List<Long> findIdsByPreviousSeriesId(@Param("id") Long id);
}
