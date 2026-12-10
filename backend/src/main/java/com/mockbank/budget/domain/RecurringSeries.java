package com.mockbank.budget.domain;

import com.mockbank.budget.service.RepeatRule;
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

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.util.List;

/**
 * One repeat: one row of the "recurring_series" table. Its copies are balance adjustments that point back
 * here. Only the columns for the chosen kind are filled in; the others stay null.
 */
@Entity
@Table(name = "recurring_series")
public class RecurringSeries {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id")
    private User user;

    // Stored as text. @JdbcTypeCode keeps Hibernate from expecting a MySQL ENUM column.
    @Enumerated(EnumType.STRING)
    @JdbcTypeCode(SqlTypes.VARCHAR)
    @Column(nullable = false, length = 20)
    private RepeatKind kind;

    @Column(name = "interval_weeks")
    private Integer intervalWeeks;

    // Comma-joined, e.g. "1,15,LAST".
    @Column(name = "month_days", length = 100)
    private String monthDays;

    // The DayOfWeek name, e.g. "FRIDAY".
    @Column(length = 9)
    private String weekday;

    // Comma-joined, e.g. "1,3,LAST".
    @Column(name = "week_ordinals", length = 20)
    private String weekOrdinals;

    @Column(name = "start_date", nullable = false)
    private LocalDate startDate;

    @Column(name = "end_date")
    private LocalDate endDate;

    // The repeat this one was split off from by a "this and all future" edit; null for a first repeat.
    @Column(name = "previous_series_id")
    private Long previousSeriesId;

    protected RecurringSeries() {
        // Required by JPA
    }

    public static RecurringSeries from(User user, RepeatRule rule) {
        RecurringSeries series = new RecurringSeries();
        series.user = user;
        series.kind = rule.kind();
        series.intervalWeeks = rule.intervalWeeks();
        series.monthDays = rule.monthDays() == null ? null : String.join(",", rule.monthDays());
        series.weekday = rule.weekday() == null ? null : rule.weekday().name();
        series.weekOrdinals = rule.weekOrdinals() == null ? null : String.join(",", rule.weekOrdinals());
        series.startDate = rule.start();
        series.endDate = rule.end();
        return series;
    }

    public RepeatRule toRule() {
        return new RepeatRule(kind, intervalWeeks, split(monthDays),
                weekday == null ? null : DayOfWeek.valueOf(weekday), split(weekOrdinals), startDate, endDate);
    }

    private static List<String> split(String joined) {
        return joined == null ? null : List.of(joined.split(","));
    }

    public Long getId() {
        return id;
    }

    public LocalDate getEndDate() {
        return endDate;
    }

    public Long getPreviousSeriesId() {
        return previousSeriesId;
    }

    public void setPreviousSeriesId(Long previousSeriesId) {
        this.previousSeriesId = previousSeriesId;
    }

    public void setEndDate(LocalDate endDate) {
        this.endDate = endDate;
    }
}
