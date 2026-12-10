package com.mockbank.budget.controller;

import com.mockbank.budget.domain.BalanceAdjustment;
import com.mockbank.budget.domain.RecurringSeries;
import com.mockbank.budget.domain.RepeatKind;
import com.mockbank.budget.service.RepeatRule;

import java.time.LocalDate;
import java.util.List;

/**
 * The repeat an entry belongs to, as JSON. Only the fields for its kind are filled in; the others are null.
 * scheduledDate is the date the repeat's rule gave this particular copy.
 */
public record RepeatResponse(
        Long seriesId,
        RepeatKind kind,
        Integer intervalWeeks,
        List<String> monthDays,
        String weekday,
        List<String> weekOrdinals,
        LocalDate startDate,
        LocalDate endDate,
        LocalDate scheduledDate) {

    /** Reads the entry's series, so the entry must have been loaded with it. */
    public static RepeatResponse from(BalanceAdjustment a) {
        return from(a, a.getSeries() == null ? null : a.getSeries().getEndDate());
    }

    /** As above, with {@code end} as the end date: where the repeat really ends once parts were split off from it. */
    public static RepeatResponse from(BalanceAdjustment a, LocalDate end) {
        RecurringSeries series = a.getSeries();
        if (series == null) {
            return null;
        }
        RepeatRule rule = series.toRule();
        return new RepeatResponse(series.getId(), rule.kind(), rule.intervalWeeks(), rule.monthDays(),
                rule.weekday() == null ? null : rule.weekday().name(), rule.weekOrdinals(),
                rule.start(), end, a.getScheduledDate());
    }
}
