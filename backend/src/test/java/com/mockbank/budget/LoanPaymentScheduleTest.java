package com.mockbank.budget;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.mockbank.budget.service.LoanPaymentSchedule;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.Test;

class LoanPaymentScheduleTest {

    @Test
    void dayFifteenFor36Months() {
        LocalDate first = LocalDate.of(2027, 1, 15);
        List<LocalDate> dates = LoanPaymentSchedule.dates(first, 36);
        assertThat(dates).hasSize(36);
        assertThat(dates.subList(0, 3)).containsExactly(
                LocalDate.of(2027, 1, 15), LocalDate.of(2027, 2, 15), LocalDate.of(2027, 3, 15));
        assertThat(dates.get(35)).isEqualTo(LocalDate.of(2029, 12, 15));
        assertThat(LoanPaymentSchedule.monthDay(first)).isEqualTo("15");
    }

    @Test
    void lastDayOfJanuary() {
        LocalDate first = LocalDate.of(2027, 1, 31);
        assertThat(LoanPaymentSchedule.dates(first, 3)).containsExactly(
                LocalDate.of(2027, 1, 31), LocalDate.of(2027, 2, 28), LocalDate.of(2027, 3, 31));
        assertThat(LoanPaymentSchedule.monthDay(first)).isEqualTo("LAST");
    }

    @Test
    void lastDayOfApril() {
        assertThat(LoanPaymentSchedule.dates(LocalDate.of(2027, 4, 30), 2)).containsExactly(
                LocalDate.of(2027, 4, 30), LocalDate.of(2027, 5, 31));
    }

    @Test
    void leapFebruary29() {
        assertThat(LoanPaymentSchedule.dates(LocalDate.of(2028, 2, 29), 2)).containsExactly(
                LocalDate.of(2028, 2, 29), LocalDate.of(2028, 3, 31));
    }

    @Test
    void february28InALeapYearIsDay28() {
        LocalDate first = LocalDate.of(2028, 2, 28);
        assertThat(LoanPaymentSchedule.dates(first, 2)).containsExactly(
                LocalDate.of(2028, 2, 28), LocalDate.of(2028, 3, 28));
        assertThat(LoanPaymentSchedule.monthDay(first)).isEqualTo("28");
    }

    @Test
    void february28InACommonYearIsTheLastDay() {
        assertThat(LoanPaymentSchedule.dates(LocalDate.of(2027, 2, 28), 2)).containsExactly(
                LocalDate.of(2027, 2, 28), LocalDate.of(2027, 3, 31));
    }

    @Test
    void the30thThatIsNotTheLastDayIsRefused() {
        assertThatThrownBy(() -> LoanPaymentSchedule.dates(LocalDate.of(2027, 1, 30), 2))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage(LoanPaymentSchedule.DAY_MESSAGE);
    }

    @Test
    void the29thIsRefused() {
        assertThatThrownBy(() -> LoanPaymentSchedule.dates(LocalDate.of(2027, 3, 29), 2))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage(LoanPaymentSchedule.DAY_MESSAGE);
    }

    @Test
    void oneMonth() {
        assertThat(LoanPaymentSchedule.dates(LocalDate.of(2027, 1, 15), 1))
                .containsExactly(LocalDate.of(2027, 1, 15));
    }

    @Test
    void lateLoanEndsIn2100() {
        LocalDate first = LocalDate.of(2098, 1, 15);
        assertThat(LoanPaymentSchedule.dates(first, 36).get(35)).isEqualTo(LocalDate.of(2100, 12, 15));
        assertThat(LoanPaymentSchedule.dates(first, 37).get(36)).isEqualTo(LocalDate.of(2101, 1, 15));
    }
}
