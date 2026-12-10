package com.mockbank.budget.repository;

import com.mockbank.budget.domain.RecurringSeries;
import org.springframework.data.jpa.repository.JpaRepository;

/**
 * Database access for repeats.
 */
public interface RecurringSeriesRepository extends JpaRepository<RecurringSeries, Long> {
}
