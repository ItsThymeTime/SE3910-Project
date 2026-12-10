package com.mockbank.budget.service;

import com.mockbank.budget.domain.AdjustmentType;
import com.mockbank.budget.domain.User;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/** Checks a loan's monthly payments and saves them to the calendar as planned expenses. */
@Service
public class LoanPaymentsService {

    public static final String DEFAULT_DESCRIPTION = "Loan payment";
    public static final String LAST_PAYMENT_MESSAGE =
            "The last payment would be after December 31, 2100. Choose an earlier first payment date";

    private static final LocalDate FIRST_ALLOWED = LocalDate.of(2000, 1, 1);
    private static final LocalDate LAST_ALLOWED = LocalDate.of(2100, 12, 31);
    private static final int MAX_DESCRIPTION = 100;

    private final BalanceService balanceService;

    public LoanPaymentsService(BalanceService balanceService) {
        this.balanceService = balanceService;
    }

    /** Checks everything and works out the payments. Saves nothing. */
    public LoanPaymentPlan check(BigDecimal loanAmount, BigDecimal termMonths, BigDecimal interestRate,
                                 LocalDate firstPaymentDate, String description) {
        int term = LoanInputs.check(loanAmount, termMonths, interestRate);
        if (firstPaymentDate == null) {
            throw new IllegalArgumentException("Enter a first payment date");
        }
        if (firstPaymentDate.isBefore(FIRST_ALLOWED) || firstPaymentDate.isAfter(LAST_ALLOWED)) {
            throw new IllegalArgumentException("Enter a date between 2000 and 2100");
        }
        List<LocalDate> dates = LoanPaymentSchedule.dates(firstPaymentDate, term);
        LocalDate last = dates.get(dates.size() - 1);
        if (last.isAfter(LAST_ALLOWED)) {
            throw new IllegalArgumentException(LAST_PAYMENT_MESSAGE);
        }
        String text = checkDescription(description);
        BigDecimal payment = LoanMath.monthlyPayment(loanAmount, term, interestRate);
        return new LoanPaymentPlan(payment, term, firstPaymentDate, last,
                dates.subList(0, Math.min(3, dates.size())), text);
    }

    /** Checks, then saves the payments: one planned expense, or one monthly repeat of them. */
    @Transactional
    public LoanPaymentPlan add(User user, BigDecimal loanAmount, BigDecimal termMonths, BigDecimal interestRate,
                               LocalDate firstPaymentDate, String description) {
        LoanPaymentPlan plan = check(loanAmount, termMonths, interestRate, firstPaymentDate, description);
        EntryValues values = new EntryValues(plan.firstPaymentDate(), plan.monthlyPayment(),
                AdjustmentType.EXPENSE, true, plan.description());
        if (plan.paymentCount() == 1) {
            balanceService.addEntry(user, values, null);
            return plan;
        }
        RepeatRequest repeat = new RepeatRequest("MONTHLY_DAYS", null,
                List.of(LoanPaymentSchedule.monthDay(plan.firstPaymentDate())), null, null, "ON_DATE",
                plan.lastPaymentDate());
        SavedEntry saved = balanceService.addEntry(user, values, repeat);
        if (saved.repeatCount() == null || saved.repeatCount() != plan.paymentCount()) {
            throw new IllegalStateException("The saved payments don't match the loan's payment dates");
        }
        return plan;
    }

    private static String checkDescription(String description) {
        String text = description == null ? "" : description.strip(); // strip(), like BalanceService, so Unicode spaces count as blank
        if (text.isEmpty()) {
            return DEFAULT_DESCRIPTION;
        }
        if (text.length() > MAX_DESCRIPTION) {
            throw new IllegalArgumentException("Description can be at most 100 characters");
        }
        return text;
    }
}
