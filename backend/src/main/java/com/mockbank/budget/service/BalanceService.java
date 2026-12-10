package com.mockbank.budget.service;

import com.mockbank.budget.domain.AdjustmentType;
import com.mockbank.budget.domain.BalanceAdjustment;
import com.mockbank.budget.domain.RecurringSeries;
import com.mockbank.budget.domain.User;
import com.mockbank.budget.repository.BalanceAdjustmentRepository;
import com.mockbank.budget.repository.RecurringSeriesRepository;
import com.mockbank.budget.repository.UserRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;

/**
 * Balance rules. The balance is never stored: it is the sum of a user's adjustments dated
 * today or earlier (incomes add, expenses subtract), so it always agrees with the adjustments.
 */
@Service
public class BalanceService {

    private static final BigDecimal MAX_AMOUNT = new BigDecimal("9999999999.99"); // fits DECIMAL(12,2)
    private static final LocalDate MIN_DATE = LocalDate.of(2000, 1, 1);
    private static final LocalDate MAX_DATE = LocalDate.of(2100, 12, 31);
    private static final int MAX_DESCRIPTION_LENGTH = 100; // the description column is VARCHAR(100)

    private final BalanceAdjustmentRepository adjustments;
    private final RecurringSeriesRepository recurringSeries;
    private final RepeatCopyWriter copyWriter;
    private final UserRepository users;
    private final Clock clock;

    public BalanceService(BalanceAdjustmentRepository adjustments, RecurringSeriesRepository recurringSeries,
                          RepeatCopyWriter copyWriter, UserRepository users, Clock clock) {
        this.adjustments = adjustments;
        this.recurringSeries = recurringSeries;
        this.copyWriter = copyWriter;
        this.users = users;
        this.clock = clock;
    }

    public BigDecimal currentBalance(Long userId) {
        return balanceAsOf(userId, today());
    }

    /** Incomes minus expenses dated on or before that day, with two decimals (0.00 when there are none). */
    public BigDecimal balanceAsOf(Long userId, LocalDate day) {
        BigDecimal sum = adjustments.balanceAsOf(userId, day);
        return (sum == null ? BigDecimal.ZERO : sum).setScale(2, RoundingMode.UNNECESSARY);
    }

    /**
     * Incomes minus expenses dated in that month (future days included), leaving out the starting balance,
     * with two decimals (0.00 when there are none). Negative when the month's spending is higher.
     */
    public BigDecimal savingsForMonth(Long userId, YearMonth month) {
        BigDecimal sum = adjustments.savingsBetween(userId, month.atDay(1), month.atEndOfMonth());
        return (sum == null ? BigDecimal.ZERO : sum).setScale(2, RoundingMode.UNNECESSARY);
    }

    /** Incomes minus expenses dated exactly that day, with two decimals. */
    public BigDecimal totalOn(Long userId, LocalDate day) {
        return balanceAsOf(userId, day).subtract(balanceAsOf(userId, day.minusDays(1)));
    }

    public boolean hasAdjustments(Long userId) {
        return adjustments.existsByUserId(userId);
    }

    public List<BalanceAdjustment> adjustmentsForMonth(Long userId, YearMonth month) {
        return adjustments.findMonthWithSeries(
                userId, month.atDay(1), month.atEndOfMonth());
    }

    /** Deletes one of the user's own adjustments (the same as {@link ChangeScope#ONE}). */
    @Transactional
    public void deleteAdjustment(User user, Long id) {
        deleteAdjustment(user, id, ChangeScope.ONE);
    }

    /**
     * Permanently deletes one of the user's own adjustments; with FUTURE, also every later copy of its repeat
     * (by scheduled date) and the repeat itself when nothing is left of it. An id that doesn't exist and an id
     * that belongs to another user both throw AdjustmentNotFoundException, and nothing is deleted.
     */
    @Transactional
    public void deleteAdjustment(User user, Long id, ChangeScope scope) {
        BalanceAdjustment found = adjustments.findWithSeriesByIdAndUserId(id, user.getId())
                .orElseThrow(AdjustmentNotFoundException::new);
        if (scope == ChangeScope.FUTURE && found.getSeries() != null) {
            stopSeriesFrom(found);
        } else {
            Long seriesId = found.getSeries() == null ? null : found.getSeries().getId();
            adjustments.delete(found);
            adjustments.flush();
            deleteSeriesIfEmpty(seriesId);
        }
        // The sum below flushes the delete first. A balance of exactly $0.00 today hands the flag out again.
        if (currentBalance(user.getId()).signum() == 0) {
            setAwaitingStartingBalance(user.getId(), true);
        }
    }

    /**
     * Deletes the chosen copy and every later copy of its repeat (by scheduled date), ends the repeat the day
     * before the chosen copy's scheduled date, and removes the repeat when no copy is left.
     */
    private void stopSeriesFrom(BalanceAdjustment chosen) {
        Long seriesId = chosen.getSeries().getId();
        LocalDate from = chosen.getScheduledDate();
        adjustments.deleteSeriesFrom(seriesId, from); // clears the persistence context: reload the series below
        RecurringSeries series = recurringSeries.findById(seriesId).orElseThrow();
        series.setEndDate(from.minusDays(1));
        recurringSeries.save(series);
        deleteSeriesIfEmpty(seriesId);
    }

    private void deleteSeriesIfEmpty(Long seriesId) {
        if (seriesId != null && adjustments.countBySeriesId(seriesId) == 0) {
            recurringSeries.deleteById(seriesId);
        }
    }

    /**
     * Records the user's starting balance as an unplanned income dated today.
     * Allowed only while the user has no adjustments at all.
     */
    @Transactional
    public BalanceAdjustment addStartingBalance(User user, BigDecimal amount) {
        checkAmount(amount, "Starting balance must be more than $0.00");
        if (hasAdjustments(user.getId())) {
            throw new StartingBalanceAlreadySetException("Starting balance has already been set");
        }
        return saveAsStartingBalance(new BalanceAdjustment(
                user, today(), amount.setScale(2, RoundingMode.UNNECESSARY),
                AdjustmentType.INCOME, false, "Starting balance"));
    }

    /**
     * Records one income or expense for the user. Every value is checked here, so nothing invalid
     * can be saved even by a request that didn't come from the app's screens.
     * A future date is allowed; it counts toward the balance from that date onward.
     */
    @Transactional
    public BalanceAdjustment addAdjustment(User user, LocalDate date, BigDecimal amount, AdjustmentType type,
                                           Boolean planned, String description) {
        return addEntry(user, new EntryValues(date, amount, type, planned, description), null).first();
    }

    /**
     * Records a new entry. Without a repeat that is one adjustment, exactly as {@link #addAdjustment}.
     * With a repeat it is one series and one planned copy per date, all or nothing; the returned entry is
     * the first copy. When the user is awaiting a starting balance and the repeat is an income, only the
     * first copy becomes the starting balance.
     */
    @Transactional
    public SavedEntry addEntry(User user, EntryValues values, RepeatRequest repeat) {
        EntryValues checked = checkEntry(values);
        // Read the marker from the database, not from the passed-in User, which may be stale.
        boolean awaiting = users.findById(user.getId()).orElseThrow().isAwaitingStartingBalance();
        boolean takesStartingBalance = checked.type() == AdjustmentType.INCOME && awaiting;
        if (repeat == null) {
            BalanceAdjustment adjustment = new BalanceAdjustment(user, checked.date(), checked.amount(),
                    checked.type(), checked.planned(), checked.description());
            return new SavedEntry(takesStartingBalance ? saveAsStartingBalance(adjustment) : adjustments.save(adjustment),
                    null);
        }
        if (!checked.planned()) {
            throw new IllegalArgumentException("Repeats are always planned");
        }
        RepeatRule rule = repeat.toRule(checked.date());
        List<LocalDate> dates = RepeatSchedule.dates(rule);
        if (dates.isEmpty()) {
            throw new IllegalArgumentException("This repeat has no dates before its end date");
        }
        RecurringSeries saved = recurringSeries.saveAndFlush(RecurringSeries.from(user, rule));
        copyWriter.insertCopies(user.getId(), saved.getId(), dates, checked.amount(), checked.type(),
                checked.description());
        Long firstId = adjustments.findFirstBySeriesIdOrderByScheduledDateAscIdAsc(saved.getId()).orElseThrow().getId();
        if (takesStartingBalance) {
            adjustments.clearStartingBalance(user.getId());
            adjustments.markStartingBalance(firstId);
            setAwaitingStartingBalance(user.getId(), false);
        }
        return new SavedEntry(adjustments.findWithSeriesByIdAndUserId(firstId, user.getId()).orElseThrow(),
                dates.size());
    }

    /** Checks every value of a new entry and returns them cleaned up: two-decimal amount, trimmed description. */
    private EntryValues checkEntry(EntryValues values) {
        checkAmount(values.amount(), "Amount must be more than $0.00");
        if (values.date() == null) {
            throw new IllegalArgumentException("Enter a date");
        }
        if (values.date().isBefore(MIN_DATE) || values.date().isAfter(MAX_DATE)) {
            throw new IllegalArgumentException("Enter a date between 2000 and 2100");
        }
        if (values.type() == null) {
            throw new IllegalArgumentException("Choose Income or Expense");
        }
        if (values.planned() == null) {
            throw new IllegalArgumentException("Choose Planned or Unplanned");
        }
        String cleanDescription = values.description() == null ? null : values.description().strip();
        if (cleanDescription != null && cleanDescription.isEmpty()) {
            cleanDescription = null;
        }
        if (cleanDescription != null && cleanDescription.length() > MAX_DESCRIPTION_LENGTH) {
            throw new IllegalArgumentException("Description can be at most 100 characters");
        }
        return new EntryValues(values.date(), values.amount().setScale(2, RoundingMode.UNNECESSARY), values.type(),
                values.planned(), cleanDescription);
    }

    /** Makes this income the user's one starting balance: the old flag is cleared and the marker turned off. */
    private BalanceAdjustment saveAsStartingBalance(BalanceAdjustment adjustment) {
        Long userId = adjustment.getUser().getId();
        adjustments.clearStartingBalance(userId);
        adjustment.markStartingBalance();
        BalanceAdjustment saved = adjustments.save(adjustment);
        setAwaitingStartingBalance(userId, false);
        return saved;
    }

    private void setAwaitingStartingBalance(Long userId, boolean awaiting) {
        User managed = users.findById(userId).orElseThrow();
        managed.setAwaitingStartingBalance(awaiting);
        users.save(managed);
    }

    /** More than $0.00, at most 2 decimal places, and small enough for DECIMAL(12,2). */
    /** The rules every money amount follows (also used for savings goals). */
    void checkAmount(BigDecimal amount, String notPositiveMessage) {
        if (amount == null || amount.signum() <= 0) {
            throw new IllegalArgumentException(notPositiveMessage);
        }
        if (amount.stripTrailingZeros().scale() > 2) {
            throw new IllegalArgumentException("Use at most 2 decimal places");
        }
        if (amount.compareTo(MAX_AMOUNT) > 0) {
            throw new IllegalArgumentException("Amount is too large");
        }
    }

    private LocalDate today() {
        return LocalDate.now(clock);
    }
}
