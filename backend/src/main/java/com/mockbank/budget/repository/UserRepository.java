package com.mockbank.budget.repository;

import com.mockbank.budget.domain.User;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

/**
 * Database access for users. Spring Data generates the implementation, including a
 * parameterized SQL query for findByUsername, so no SQL strings are written by hand.
 */
public interface UserRepository extends JpaRepository<User, Long> {

    Optional<User> findByUsername(String username);
}
