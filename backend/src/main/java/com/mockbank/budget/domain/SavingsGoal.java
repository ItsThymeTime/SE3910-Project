package com.mockbank.budget.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;

/**
 * A monthly savings goal: the amount the user wants their balance to grow by each month, for a number of
 * months starting with the month it was set. Goals are never deleted; replacing or removing one sets
 * stoppedOn, so every goal a user ever had stays as history.
 */
@Entity
@Table(name = "savings_goals")
public class SavingsGoal {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id")
    private User user;

    @Column(name = "monthly_amount", nullable = false, precision = 12, scale = 2)
    private BigDecimal monthlyAmount;

    /** The day the goal was set. */
    @Column(name = "start_date", nullable = false)
    private LocalDate startDate;

    /**
     * Income minus expense of the entries dated startDate, as they were when the goal was set. The first
     * month's target starts from the balance before that day plus this, so entries added for that day later count.
     */
    @Column(name = "start_day_total", nullable = false, precision = 12, scale = 2)
    private BigDecimal startDayTotal;

    /** How many months it runs, counting the month it was set (1-120). */
    @Column(nullable = false)
    private int months;

    /** The day it was replaced or removed; null while it runs its course. */
    @Column(name = "stopped_on")
    private LocalDate stoppedOn;

    protected SavingsGoal() {
        // for JPA
    }

    public SavingsGoal(User user, BigDecimal monthlyAmount, LocalDate startDate, int months,
                       BigDecimal startDayTotal) {
        this.user = user;
        this.monthlyAmount = monthlyAmount;
        this.startDate = startDate;
        this.months = months;
        this.startDayTotal = startDayTotal;
    }

    /** The last month the goal covers: the start month plus months - 1. */
    public YearMonth lastMonth() {
        return YearMonth.from(startDate).plusMonths(months - 1L);
    }

    /** True if this is the goal in force on that day: not stopped, already set, and not past its last month. */
    public boolean runsOn(LocalDate day) {
        return stoppedOn == null
                && !startDate.isAfter(day)
                && !YearMonth.from(day).isAfter(lastMonth());
    }

    public Long getId() {
        return id;
    }

    public User getUser() {
        return user;
    }

    public BigDecimal getMonthlyAmount() {
        return monthlyAmount;
    }

    public LocalDate getStartDate() {
        return startDate;
    }

    public BigDecimal getStartDayTotal() {
        return startDayTotal;
    }

    public int getMonths() {
        return months;
    }

    public LocalDate getStoppedOn() {
        return stoppedOn;
    }

    public void setStoppedOn(LocalDate stoppedOn) {
        this.stoppedOn = stoppedOn;
    }
}
