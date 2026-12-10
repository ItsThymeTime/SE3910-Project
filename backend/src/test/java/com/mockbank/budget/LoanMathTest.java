package com.mockbank.budget;

import com.mockbank.budget.service.AdviceLevel;
import com.mockbank.budget.service.LoanAdvice;
import com.mockbank.budget.service.LoanMath;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.MethodSource;

import java.math.BigDecimal;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The monthly payment (rounded up to the cent) and the savings advice for a loan. Plain JUnit, no Spring.
 */
class LoanMathTest {

    @ParameterizedTest
    @CsvSource({
            "5000.00, 36, 7.5, 155.54",
            "10000.00, 60, 5, 188.72",
            "2500.00, 24, 7.125, 112.08",
            "1000000.00, 360, 100, 83333.34",
            "1200.00, 12, 0, 100.00",
            "1000.00, 7, 0, 142.86",
            "1.00, 360, 0, 0.01",
            "0.01, 360, 0, 0.01",
            "1000000.00, 1, 0, 1000000.00",
            "1200.00, 1, 12, 1212.00"
    })
    void monthlyPaymentIsRoundedUpToTheCent(String amount, int months, String rate, String expected) {
        BigDecimal payment = LoanMath.monthlyPayment(new BigDecimal(amount), months, new BigDecimal(rate));

        assertThat(payment).isEqualByComparingTo(expected);
        assertThat(payment.scale()).isEqualTo(2);
    }

    static Stream<Arguments> adviceCases() {
        return Stream.of(
                Arguments.of("843.60", "155.54", "300.00", LoanAdvice.MEETS_GOAL,
                        "You'd still meet your savings goal. You'd save $688.06 this month, $388.06 more than your $300.00 goal."),
                Arguments.of("455.54", "155.54", "300.00", LoanAdvice.MEETS_GOAL,
                        "You'd still meet your savings goal. You'd save $300.00 this month, $0.00 more than your $300.00 goal."),
                Arguments.of("400.00", "155.54", "300.00", LoanAdvice.BELOW_GOAL,
                        "This loan would drop your savings this month to $244.46, $55.54 below your $300.00 savings goal."),
                Arguments.of("300.00", "300.00", "300.00", LoanAdvice.BELOW_GOAL,
                        "This loan would drop your savings this month to $0.00, $300.00 below your $300.00 savings goal."),
                Arguments.of("400.00", "500.00", "300.00", LoanAdvice.BELOW_ZERO,
                        "This loan would drop your savings this month below zero, to -$100.00. That's $400.00 below your $300.00 savings goal."),
                Arguments.of("200.00", "50.00", "300.00", LoanAdvice.ALREADY_BELOW_GOAL,
                        "You're already $100.00 below your $300.00 savings goal this month. This loan would put you $50.00 further below."),
                Arguments.of("200.00", "250.00", "300.00", LoanAdvice.ALREADY_BELOW_GOAL_NOW_BELOW_ZERO,
                        "You're already $100.00 below your $300.00 savings goal this month. This loan would put you $250.00 further below, and below zero, to -$50.00."),
                // $0 with a goal is "not below zero yet", so a payment takes it below zero from there
                Arguments.of("0.00", "10.00", "300.00", LoanAdvice.ALREADY_BELOW_GOAL_NOW_BELOW_ZERO,
                        "You're already $300.00 below your $300.00 savings goal this month. This loan would put you $10.00 further below, and below zero, to -$10.00."),
                // landing exactly on $0 when already below the goal is not "below zero"
                Arguments.of("100.00", "100.00", "300.00", LoanAdvice.ALREADY_BELOW_GOAL,
                        "You're already $200.00 below your $300.00 savings goal this month. This loan would put you $100.00 further below."),
                Arguments.of("-20.00", "100.00", "300.00", LoanAdvice.ALREADY_BELOW_ZERO,
                        "Your savings this month are already below zero, at -$20.00. This loan would put you $100.00 further below zero."),
                Arguments.of("843.60", "155.54", null, LoanAdvice.STILL_SAVING,
                        "You'd still save $688.06 this month."),
                Arguments.of("155.54", "155.54", null, LoanAdvice.STILL_SAVING,
                        "You'd still save $0.00 this month."),
                Arguments.of("0.00", "10.00", null, LoanAdvice.NO_GOAL_BELOW_ZERO,
                        "This loan would drop your savings this month below zero, to -$10.00."),
                Arguments.of("-20.00", "100.00", null, LoanAdvice.ALREADY_BELOW_ZERO,
                        "Your savings this month are already below zero, at -$20.00. This loan would put you $100.00 further below zero."),
                Arguments.of("12000.00", "100.00", null, LoanAdvice.STILL_SAVING,
                        "You'd still save $11,900.00 this month.")
        );
    }

    @ParameterizedTest
    @MethodSource("adviceCases")
    void adviceAndMessage(String savings, String payment, String goal, LoanAdvice expectedAdvice, String expectedMessage) {
        BigDecimal s = new BigDecimal(savings);
        BigDecimal p = new BigDecimal(payment);
        BigDecimal g = goal == null ? null : new BigDecimal(goal);

        LoanAdvice advice = LoanMath.advice(s, p, g);

        assertThat(advice).isEqualTo(expectedAdvice);
        assertThat(LoanMath.message(advice, s, p, g)).isEqualTo(expectedMessage);
    }

    @Test
    void onlyMeetingTheGoalAndStillSavingAreGood() {
        for (LoanAdvice advice : LoanAdvice.values()) {
            AdviceLevel expected = advice == LoanAdvice.MEETS_GOAL || advice == LoanAdvice.STILL_SAVING
                    ? AdviceLevel.GOOD : AdviceLevel.WARNING;
            assertThat(advice.level()).as(advice.name()).isEqualTo(expected);
        }
    }
}
