package com.mockbank.budget;

import com.mockbank.budget.domain.RepeatKind;
import com.mockbank.budget.service.RepeatRule;
import com.mockbank.budget.service.RepeatSchedule;
import org.junit.jupiter.api.Test;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Which dates each kind of repeat produces. Plain JUnit, no Spring.
 */
class RepeatScheduleTest {

    private static RepeatRule weeks(int interval, LocalDate start, LocalDate end) {
        return new RepeatRule(RepeatKind.EVERY_N_WEEKS, interval, null, null, null, start, end);
    }

    private static RepeatRule days(List<String> monthDays, LocalDate start, LocalDate end) {
        return new RepeatRule(RepeatKind.MONTHLY_DAYS, null, monthDays, null, null, start, end);
    }

    private static RepeatRule weekdays(DayOfWeek weekday, List<String> ordinals, LocalDate start, LocalDate end) {
        return new RepeatRule(RepeatKind.MONTHLY_WEEKDAYS, null, null, weekday, ordinals, start, end);
    }

    @Test
    void everyTwoWeeks() {
        List<LocalDate> dates = RepeatSchedule.dates(weeks(2, LocalDate.of(2026, 12, 4), null));

        assertThat(dates.subList(0, 3)).containsExactly(
                LocalDate.of(2026, 12, 4), LocalDate.of(2026, 12, 18), LocalDate.of(2027, 1, 1));
    }

    @Test
    void thirtyFirstAndLastDayNeverDoubles() {
        List<LocalDate> dates = RepeatSchedule.dates(
                days(List.of("31", "LAST"), LocalDate.of(2026, 12, 1), LocalDate.of(2027, 4, 30)));

        assertThat(dates).containsExactly(
                LocalDate.of(2026, 12, 31), LocalDate.of(2027, 1, 31), LocalDate.of(2027, 2, 28),
                LocalDate.of(2027, 3, 31), LocalDate.of(2027, 4, 30));
    }

    @Test
    void missingDayIsSkipped() {
        List<LocalDate> dates = RepeatSchedule.dates(
                days(List.of("31"), LocalDate.of(2027, 1, 1), LocalDate.of(2027, 4, 30)));

        assertThat(dates).containsExactly(LocalDate.of(2027, 1, 31), LocalDate.of(2027, 3, 31));
    }

    @Test
    void firstFridayStartsOnOrAfterStart() {
        List<LocalDate> dates = RepeatSchedule.dates(
                weekdays(DayOfWeek.FRIDAY, List.of("1"), LocalDate.of(2026, 12, 10), null));

        assertThat(dates.get(0)).isEqualTo(LocalDate.of(2027, 1, 1));
    }

    @Test
    void fourthAndLastSameDayOnce() {
        List<LocalDate> dates = RepeatSchedule.dates(
                weekdays(DayOfWeek.THURSDAY, List.of("4", "LAST"), LocalDate.of(2026, 11, 1), LocalDate.of(2026, 11, 30)));

        assertThat(dates).containsExactly(LocalDate.of(2026, 11, 26));
    }

    @Test
    void lastDayInLeapFebruary() {
        List<LocalDate> dates = RepeatSchedule.dates(
                days(List.of("LAST"), LocalDate.of(2028, 2, 1), LocalDate.of(2028, 2, 29)));

        assertThat(dates).containsExactly(LocalDate.of(2028, 2, 29));
    }

    @Test
    void noEndRunsTo2100() {
        LocalDate start = LocalDate.of(2026, 12, 8);

        List<LocalDate> dates = RepeatSchedule.dates(weeks(1, start, null));

        LocalDate last = dates.get(dates.size() - 1);
        assertThat(last).isBeforeOrEqualTo(RepeatSchedule.LAST_DATE);
        assertThat(ChronoUnit.DAYS.between(last, RepeatSchedule.LAST_DATE)).isLessThan(7);
        for (int i = 1; i < dates.size(); i++) {
            assertThat(ChronoUnit.DAYS.between(dates.get(i - 1), dates.get(i))).isEqualTo(7);
        }
        assertThat(dates).hasSize((int) ChronoUnit.WEEKS.between(start, last) + 1);
    }

    @Test
    void worstCaseSize() {
        LocalDate start = LocalDate.of(2000, 1, 1);
        List<String> everyDay = new ArrayList<>();
        for (int d = 1; d <= 31; d++) {
            everyDay.add(String.valueOf(d));
        }
        everyDay.add("LAST");

        List<LocalDate> dates = RepeatSchedule.dates(days(everyDay, start, null));

        assertThat(dates).hasSize((int) ChronoUnit.DAYS.between(start, RepeatSchedule.LAST_DATE) + 1);
    }

    @Test
    void endBeforeFirstMatchIsEmpty() {
        List<LocalDate> dates = RepeatSchedule.dates(
                days(List.of("1"), LocalDate.of(2026, 12, 10), LocalDate.of(2026, 12, 25)));

        assertThat(dates).isEmpty();
    }

    @Test
    void normaliseSortsAndDedupes() {
        assertThat(RepeatRule.normalise(List.of("LAST", "15", "1", "15"))).containsExactly("1", "15", "LAST");
    }
}
