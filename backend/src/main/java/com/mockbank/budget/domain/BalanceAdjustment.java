package com.mockbank.budget.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.math.BigDecimal;
import java.time.LocalDate;

/**
 * One income or expense on a given day: one row of the "balance_adjustments" table.
 * The amount is always positive; the type says whether it adds to or subtracts from the balance.
 */
@Entity
@Table(name = "balance_adjustments")
public class BalanceAdjustment {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id")
    private User user;

    @Column(name = "adjustment_date", nullable = false)
    private LocalDate adjustmentDate;

    @Column(nullable = false, precision = 12, scale = 2)
    private BigDecimal amount;

    // Stored as text ("INCOME"/"EXPENSE"). @JdbcTypeCode keeps Hibernate from expecting a MySQL ENUM column.
    @Enumerated(EnumType.STRING)
    @JdbcTypeCode(SqlTypes.VARCHAR)
    @Column(nullable = false, length = 10)
    private AdjustmentType type;

    @Column(nullable = false)
    private boolean planned;

    @Column(length = 100)
    private String description;

    // True for the one entry that is the user's starting balance (at most one per user).
    @Column(name = "starting_balance", nullable = false)
    private boolean startingBalance;

    // The repeat this entry is a copy of; null for a single entry.
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "series_id")
    private RecurringSeries series;

    // The date the repeat's rule gave this copy. It stays put when the copy's own date is edited.
    @Column(name = "scheduled_date")
    private LocalDate scheduledDate;

    protected BalanceAdjustment() {
        // Required by JPA
    }

    public BalanceAdjustment(User user, LocalDate adjustmentDate, BigDecimal amount,
                             AdjustmentType type, boolean planned, String description) {
        this.user = user;
        this.adjustmentDate = adjustmentDate;
        this.amount = amount;
        this.type = type;
        this.planned = planned;
        this.description = description;
    }

    public Long getId() {
        return id;
    }

    public User getUser() {
        return user;
    }

    public LocalDate getAdjustmentDate() {
        return adjustmentDate;
    }

    public BigDecimal getAmount() {
        return amount;
    }

    public AdjustmentType getType() {
        return type;
    }

    public boolean isPlanned() {
        return planned;
    }

    public String getDescription() {
        return description;
    }

    public boolean isStartingBalance() {
        return startingBalance;
    }

    public RecurringSeries getSeries() {
        return series;
    }

    public LocalDate getScheduledDate() {
        return scheduledDate;
    }

    public void markStartingBalance() {
        this.startingBalance = true;
    }

    /** Edits this entry in place. The repeat it belongs to, if any, and its scheduled date stay as they are. */
    public void update(LocalDate date, BigDecimal amount, AdjustmentType type, boolean planned,
                       String description) {
        this.adjustmentDate = date;
        this.amount = amount;
        this.type = type;
        this.planned = planned;
        this.description = description;
    }
}
