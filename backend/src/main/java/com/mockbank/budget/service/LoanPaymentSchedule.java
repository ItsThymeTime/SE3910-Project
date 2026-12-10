package com.mockbank.budget.service;

import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.List;

/** The dates of a loan's monthly payments, from the first payment and the term. */
public final class LoanPaymentSchedule {

    public static final String DAY_MESSAGE =
            "Choose a first payment date from the 1st to the 28th, or the last day of a month";

    private static final String LAST = "LAST";

    private LoanPaymentSchedule() {
    }

    /** "LAST" when the date is its month's last day, else the day of the month (1 to 28). */
    public static String monthDay(LocalDate first) {
        if (first.getDayOfMonth() == first.lengthOfMonth()) {
            return LAST;
        }
        if (first.getDayOfMonth() > 28) {
            throw new IllegalArgumentException(DAY_MESSAGE);
        }
        return String.valueOf(first.getDayOfMonth());
    }

    /** All the payment dates: one a month for {@code termMonths} months, starting with {@code first}. */
    public static List<LocalDate> dates(LocalDate first, int termMonths) {
        boolean lastDay = LAST.equals(monthDay(first));
        List<LocalDate> dates = new ArrayList<>(termMonths);
        for (int i = 0; i < termMonths; i++) {
            dates.add(lastDay ? YearMonth.from(first).plusMonths(i).atEndOfMonth() : first.plusMonths(i));
        }
        return dates;
    }
}
