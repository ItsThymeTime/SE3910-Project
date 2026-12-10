package com.mockbank.budget.service;

import com.fasterxml.jackson.annotation.JsonFormat;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/**
 * What a loan's payments on the calendar would be.
 *
 * @param firstDates the first three payment dates (fewer for a shorter loan)
 * @param description the checked description every payment gets
 */
public record LoanPaymentPlan(
        @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal monthlyPayment,
        int paymentCount,
        LocalDate firstPaymentDate,
        LocalDate lastPaymentDate,
        List<LocalDate> firstDates,
        String description) {
}
