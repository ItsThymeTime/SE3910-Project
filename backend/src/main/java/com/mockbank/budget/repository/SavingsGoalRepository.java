package com.mockbank.budget.repository;

import com.mockbank.budget.domain.SavingsGoal;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

/**
 * Database access for savings goals. Every query is scoped to one user id.
 */
public interface SavingsGoalRepository extends JpaRepository<SavingsGoal, Long> {

    /** The user's goals that haven't been replaced or removed (they may still have run their course). */
    List<SavingsGoal> findByUserIdAndStoppedOnIsNull(Long userId);

    /** Every goal the user ever had, oldest first. */
    List<SavingsGoal> findByUserIdOrderByIdAsc(Long userId);
}
