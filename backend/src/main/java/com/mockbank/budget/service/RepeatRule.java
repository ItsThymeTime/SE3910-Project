package com.mockbank.budget.service;

import com.mockbank.budget.domain.RepeatKind;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.util.Comparator;
import java.util.List;

/**
 * A repeat as the user describes it. Only the fields for the chosen kind are used.
 *
 * @param kind          which of the three repeat kinds this is
 * @param intervalWeeks weeks between entries (EVERY_N_WEEKS)
 * @param monthDays     "1" to "31" and "LAST" (MONTHLY_DAYS)
 * @param weekday       the weekday to repeat on (MONTHLY_WEEKDAYS)
 * @param weekOrdinals  "1" to "4" and "LAST" (MONTHLY_WEEKDAYS)
 * @param start         the first date a repeat may fall on
 * @param end           the last date a repeat may fall on, or null for no end
 */
public record RepeatRule(
        RepeatKind kind,
        Integer intervalWeeks,
        List<String> monthDays,
        DayOfWeek weekday,
        List<String> weekOrdinals,
        LocalDate start,
        LocalDate end) {

    private static final String LAST = "LAST";

    /** Removes repeats and sorts: numbers ascending, "LAST" at the end. */
    public static List<String> normalise(List<String> values) {
        return values.stream()
                .distinct()
                .sorted(Comparator.comparing((String v) -> LAST.equals(v))
                        .thenComparing(v -> LAST.equals(v) ? 0 : Integer.parseInt(v)))
                .toList();
    }
}
