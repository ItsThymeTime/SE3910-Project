package com.mockbank.budget.service;

import java.math.BigDecimal;
import java.math.MathContext;
import java.math.RoundingMode;
import java.text.NumberFormat;
import java.util.Locale;

/** The loan's monthly payment and the savings advice that goes with it. No Spring, no database. */
public final class LoanMath {

    private static final BigDecimal MONTHLY_PERCENT_DIVISOR = BigDecimal.valueOf(1200);

    private LoanMath() {
    }

    /**
     * The fixed monthly payment, rounded up to the cent. The raw result is first rounded to 10 places so
     * DECIMAL128 noise can't push an exact-cent payment up by a cent.
     */
    public static BigDecimal monthlyPayment(BigDecimal loanAmount, int termMonths, BigDecimal interestRate) {
        MathContext mc = MathContext.DECIMAL128;
        BigDecimal r = interestRate.divide(MONTHLY_PERCENT_DIVISOR, mc);
        BigDecimal raw;
        if (r.signum() == 0) {
            raw = loanAmount.divide(BigDecimal.valueOf(termMonths), mc);
        } else {
            BigDecimal growth = BigDecimal.ONE.add(r).pow(termMonths, mc);
            BigDecimal denominator = BigDecimal.ONE.subtract(BigDecimal.ONE.divide(growth, mc));
            raw = loanAmount.multiply(r).divide(denominator, mc);
        }
        return raw.setScale(10, RoundingMode.HALF_UP).setScale(2, RoundingMode.CEILING);
    }

    /**
     * Picks the advice from this month's savings (S), the payment (P) and the goal (G, or null).
     * A is what's left after the loan: S - P.
     */
    public static LoanAdvice advice(BigDecimal savings, BigDecimal payment, BigDecimal goalOrNull) {
        if (savings.signum() < 0) {
            return LoanAdvice.ALREADY_BELOW_ZERO;
        }
        BigDecimal after = savings.subtract(payment);
        boolean afterNegative = after.signum() < 0;
        if (goalOrNull == null) {
            return afterNegative ? LoanAdvice.NO_GOAL_BELOW_ZERO : LoanAdvice.STILL_SAVING;
        }
        if (after.compareTo(goalOrNull) >= 0) {
            return LoanAdvice.MEETS_GOAL;
        }
        if (savings.compareTo(goalOrNull) >= 0) {
            return afterNegative ? LoanAdvice.BELOW_ZERO : LoanAdvice.BELOW_GOAL;
        }
        return afterNegative ? LoanAdvice.ALREADY_BELOW_GOAL_NOW_BELOW_ZERO : LoanAdvice.ALREADY_BELOW_GOAL;
    }

    /** The sentence shown to the user for the given advice. The goal may be null only for goal-free advice. */
    public static String message(LoanAdvice advice, BigDecimal savings, BigDecimal payment, BigDecimal goalOrNull) {
        BigDecimal after = savings.subtract(payment);
        return switch (advice) {
            case MEETS_GOAL -> "You'd still meet your savings goal. You'd save " + money(after)
                    + " this month, " + money(after.subtract(goalOrNull)) + " more than your "
                    + money(goalOrNull) + " goal.";
            case BELOW_GOAL -> "This loan would drop your savings this month to " + money(after) + ", "
                    + money(goalOrNull.subtract(after)) + " below your " + money(goalOrNull) + " savings goal.";
            case BELOW_ZERO -> "This loan would drop your savings this month below zero, to " + money(after)
                    + ". That's " + money(goalOrNull.subtract(after)) + " below your " + money(goalOrNull)
                    + " savings goal.";
            case ALREADY_BELOW_GOAL -> "You're already " + money(goalOrNull.subtract(savings)) + " below your "
                    + money(goalOrNull) + " savings goal this month. This loan would put you " + money(payment)
                    + " further below.";
            case ALREADY_BELOW_GOAL_NOW_BELOW_ZERO -> "You're already " + money(goalOrNull.subtract(savings))
                    + " below your " + money(goalOrNull) + " savings goal this month. This loan would put you "
                    + money(payment) + " further below, and below zero, to " + money(after) + ".";
            case ALREADY_BELOW_ZERO -> "Your savings this month are already below zero, at " + money(savings)
                    + ". This loan would put you " + money(payment) + " further below zero.";
            case STILL_SAVING -> "You'd still save " + money(after) + " this month.";
            case NO_GOAL_BELOW_ZERO -> "This loan would drop your savings this month below zero, to "
                    + money(after) + ".";
        };
    }

    /** "$1,234.56", or "-$1,234.56" for a negative amount (ordinary hyphen). */
    static String money(BigDecimal amount) {
        NumberFormat format = NumberFormat.getNumberInstance(Locale.US);
        format.setMinimumFractionDigits(2);
        format.setMaximumFractionDigits(2);
        String digits = format.format(amount.abs());
        return (amount.signum() < 0 ? "-$" : "$") + digits;
    }
}
