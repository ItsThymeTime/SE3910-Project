package com.mockbank.budget.service;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.List;
import java.util.TreeSet;
import java.util.function.Function;

/** Turns a {@link RepeatRule} into the ordered list of dates it produces. */
public final class RepeatSchedule {

    /** A repeat with no end date runs through this day. */
    public static final LocalDate LAST_DATE = LocalDate.of(2100, 12, 31);

    private static final String LAST = "LAST";

    private RepeatSchedule() {
    }

    /** The dates from the rule's start through its end (or {@link #LAST_DATE}): sorted, no duplicates. */
    public static List<LocalDate> dates(RepeatRule rule) {
        LocalDate end = rule.end() == null ? LAST_DATE : rule.end();
        return switch (rule.kind()) {
            case EVERY_N_WEEKS -> everyNWeeks(rule.start(), end, rule.intervalWeeks());
            case MONTHLY_DAYS -> monthly(rule.start(), end, month -> monthDays(month, rule.monthDays()));
            case MONTHLY_WEEKDAYS -> monthly(rule.start(), end,
                    month -> monthWeekdays(month, rule.weekday(), rule.weekOrdinals()));
        };
    }

    private static List<LocalDate> everyNWeeks(LocalDate start, LocalDate end, int interval) {
        List<LocalDate> dates = new ArrayList<>();
        for (LocalDate d = start; !d.isAfter(end); d = d.plusWeeks(interval)) {
            dates.add(d);
        }
        return dates;
    }

    /** Collects each month's dates that fall within start..end. */
    private static List<LocalDate> monthly(LocalDate start, LocalDate end,
                                           Function<YearMonth, List<LocalDate>> datesInMonth) {
        TreeSet<LocalDate> dates = new TreeSet<>();
        for (YearMonth m = YearMonth.from(start); !m.atDay(1).isAfter(end); m = m.plusMonths(1)) {
            for (LocalDate d : datesInMonth.apply(m)) {
                if (!d.isBefore(start) && !d.isAfter(end)) {
                    dates.add(d);
                }
            }
        }
        return new ArrayList<>(dates);
    }

    private static List<LocalDate> monthDays(YearMonth month, List<String> days) {
        List<LocalDate> dates = new ArrayList<>();
        for (String day : days) {
            if (LAST.equals(day)) {
                dates.add(month.atEndOfMonth());
            } else if (Integer.parseInt(day) <= month.lengthOfMonth()) {
                dates.add(month.atDay(Integer.parseInt(day)));
            }
        }
        return dates;
    }

    private static List<LocalDate> monthWeekdays(YearMonth month, DayOfWeek weekday, List<String> ordinals) {
        LocalDate first = month.atDay(1);
        List<LocalDate> dates = new ArrayList<>();
        for (String ordinal : ordinals) {
            dates.add(first.with(LAST.equals(ordinal)
                    ? TemporalAdjusters.lastInMonth(weekday)
                    : TemporalAdjusters.dayOfWeekInMonth(Integer.parseInt(ordinal), weekday)));
        }
        return dates;
    }
}
