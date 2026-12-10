package com.mockbank.budget.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/**
 * One row of the "users" table. Users are pre-established in the database (see database/setup.sql).
 */
@Entity
@Table(name = "users")
public class User {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true, length = 50)
    private String username;

    // Stored as plain text with a "{noop}" label, as allowed by the project requirements.
    @Column(nullable = false, length = 100)
    private String password;

    @Column(name = "first_name", nullable = false, length = 50)
    private String firstName;

    @Column(name = "last_name", nullable = false, length = 50)
    private String lastName;

    // True while the user's next income should become their starting balance (a new user, or after a
    // delete left the balance at $0).
    @Column(name = "awaiting_starting_balance", nullable = false)
    private boolean awaitingStartingBalance = true;

    protected User() {
        // Required by JPA
    }

    public User(String username, String password, String firstName, String lastName) {
        this.username = username;
        this.password = password;
        this.firstName = firstName;
        this.lastName = lastName;
    }

    public Long getId() {
        return id;
    }

    public String getUsername() {
        return username;
    }

    public String getPassword() {
        return password;
    }

    public String getFirstName() {
        return firstName;
    }

    public String getLastName() {
        return lastName;
    }

    public boolean isAwaitingStartingBalance() {
        return awaitingStartingBalance;
    }

    public void setAwaitingStartingBalance(boolean awaitingStartingBalance) {
        this.awaitingStartingBalance = awaitingStartingBalance;
    }
}
