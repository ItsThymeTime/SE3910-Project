package com.mockbank.budget.service;

import com.mockbank.budget.domain.RepeatKind;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.util.List;

/**
 * The "repeat" part of a new entry, as the user chose it. Every value is checked in {@link #toRule}.
 *
 * @param kind         a {@link RepeatKind} name
 * @param intervalWeeks weeks between entries, 1 to 52 (EVERY_N_WEEKS)
 * @param monthDays    "1" to "31" and "LAST" (MONTHLY_DAYS)
 * @param weekday      a {@link DayOfWeek} name (MONTHLY_WEEKDAYS)
 * @param weekOrdinals "1" to "4" and "LAST" (MONTHLY_WEEKDAYS)
 * @param ends         "NEVER" or "ON_DATE"
 * @param endDate      the last date, used only when {@code ends} is "ON_DATE"
 */
public record RepeatRequest(String kind, Integer intervalWeeks, List<String> monthDays, String weekday,
                            List<String> weekOrdinals, String ends, LocalDate endDate) {

    private static final String LAST = "LAST";

    /**
     * Checks the repeat and turns it into a rule starting on {@code start}. Fields that don't belong to
     * the chosen kind are ignored (they become null in the rule).
     *
     * @throws IllegalArgumentException with a message for the user when something is wrong
     */
    public RepeatRule toRule(LocalDate start) {
        RepeatKind repeatKind = parseKind();
        Integer weeks = null;
        List<String> days = null;
        DayOfWeek day = null;
        List<String> ordinals = null;
        switch (repeatKind) {
            case EVERY_N_WEEKS -> {
                if (intervalWeeks == null || intervalWeeks < 1 || intervalWeeks > 52) {
                    throw new IllegalArgumentException("Repeat every 1 to 52 weeks");
                }
                weeks = intervalWeeks;
            }
            case MONTHLY_DAYS -> {
                if (!allValid(monthDays, 31)) {
                    throw new IllegalArgumentException("Choose at least one day");
                }
                days = RepeatRule.normalise(monthDays);
            }
            case MONTHLY_WEEKDAYS -> {
                day = parseWeekday();
                if (!allValid(weekOrdinals, 4)) {
                    throw new IllegalArgumentException("Choose at least one week");
                }
                ordinals = RepeatRule.normalise(weekOrdinals);
            }
        }
        return new RepeatRule(repeatKind, weeks, days, day, ordinals, start, parseEnd(start));
    }

    private RepeatKind parseKind() {
        try {
            return RepeatKind.valueOf(kind);
        } catch (IllegalArgumentException | NullPointerException e) {
            throw new IllegalArgumentException("Choose how it repeats");
        }
    }

    private DayOfWeek parseWeekday() {
        try {
            return DayOfWeek.valueOf(weekday);
        } catch (IllegalArgumentException | NullPointerException e) {
            throw new IllegalArgumentException("Choose a weekday");
        }
    }

    /** The end date, or null when the repeat never ends. */
    private LocalDate parseEnd(LocalDate start) {
        if ("NEVER".equals(ends)) {
            return null;
        }
        if (!"ON_DATE".equals(ends)) {
            throw new IllegalArgumentException("Choose when it ends");
        }
        if (endDate == null) {
            throw new IllegalArgumentException("Enter an end date");
        }
        if (endDate.isBefore(start)) {
            throw new IllegalArgumentException("The end date can't be before the start date");
        }
        if (endDate.isAfter(RepeatSchedule.LAST_DATE)) {
            throw new IllegalArgumentException("Enter a date between 2000 and 2100");
        }
        return endDate;
    }

    /** True when the list has at least one value and every value is "LAST" or a whole number from 1 to max. */
    private static boolean allValid(List<String> values, int max) {
        return values != null && !values.isEmpty() && values.stream().allMatch(v -> isValid(v, max));
    }

    private static boolean isValid(String value, int max) {
        if (LAST.equals(value)) {
            return true;
        }
        if (value == null || !value.matches("\\d{1,2}")) {
            return false;
        }
        int number = Integer.parseInt(value);
        return number >= 1 && number <= max;
    }
}
