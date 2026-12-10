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
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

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
    private static final String AMOUNT_MESSAGE = "Amount must be more than $0.00";
    private static final DateTimeFormatter LONG_DATE = DateTimeFormatter.ofPattern("MMMM d, yyyy", Locale.US);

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

    /**
     * Where the repeat of each entry really ends, by repeat id: the end date of the last repeat split off from it
     * by "this and all future" edits (null for no end). A split cuts the earlier repeat off the day before, but
     * to the user it is still one repeat. Entries with no repeat are left out.
     */
    public Map<Long, LocalDate> repeatEnds(List<BalanceAdjustment> entries) {
        Map<Long, LocalDate> ends = new HashMap<>();
        for (BalanceAdjustment entry : entries) {
            RecurringSeries series = entry.getSeries();
            if (series != null && !ends.containsKey(series.getId())) {
                ends.put(series.getId(), lastSplitOff(series).getEndDate());
            }
        }
        return ends;
    }

    /** The repeat at the end of the split-off chain; a repeat has at most one, since a split deletes the older ones. */
    private RecurringSeries lastSplitOff(RecurringSeries series) {
        RecurringSeries last = series;
        List<Long> next = recurringSeries.findIdsByPreviousSeriesId(last.getId());
        while (!next.isEmpty()) {
            last = recurringSeries.findById(next.get(0)).orElseThrow();
            next = recurringSeries.findIdsByPreviousSeriesId(last.getId());
        }
        return last;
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
        deleteSplitOffRepeats(seriesId); // every repeat split off from this one starts after the chosen date
        adjustments.deleteSeriesFrom(seriesId, from); // clears the persistence context: reload the series below
        RecurringSeries series = recurringSeries.findById(seriesId).orElseThrow();
        series.setEndDate(from.minusDays(1));
        recurringSeries.save(series);
        deleteSeriesIfEmpty(seriesId);
    }

    /** The ids of every repeat split off from this one, directly or through other split-off repeats. */
    private List<Long> splitOffRepeatIds(Long seriesId) {
        List<Long> found = new ArrayList<>();
        List<Long> level = recurringSeries.findIdsByPreviousSeriesId(seriesId);
        while (!level.isEmpty()) {
            found.addAll(level);
            List<Long> next = new ArrayList<>();
            for (Long id : level) {
                next.addAll(recurringSeries.findIdsByPreviousSeriesId(id));
            }
            level = next;
        }
        return found;
    }

    /** Deletes every repeat split off from this one, with all of its copies. */
    private void deleteSplitOffRepeats(Long seriesId) {
        List<Long> ids = splitOffRepeatIds(seriesId);
        if (ids.isEmpty()) {
            return;
        }
        adjustments.deleteBySeriesIds(ids); // clears the persistence context
        recurringSeries.deleteAllById(ids);
        recurringSeries.flush();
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
        CheckedEntry entry = checkEntry(values, repeat);
        return saveEntry(user, entry, takesStartingBalance(user, entry.values()));
    }

    /**
     * Edits one of the user's own entries. A single entry is updated in place, or, when a repeat is sent,
     * replaced by that repeat (the scope is ignored). A copy of a repeat with ONE gets the new date, amount and
     * description and stays a copy of its repeat. A copy with FUTURE stops its repeat from the copy's scheduled
     * date on, and the body is then saved as if it were added. The whole body is checked before anything is
     * deleted. An edit never turns the wait for a starting balance on; when it replaces the starting-balance
     * entry with new rows, the first of them takes the flag. An id that doesn't exist and an id that belongs to
     * another user both throw AdjustmentNotFoundException, and nothing changes.
     */
    @Transactional
    public SavedEntry editEntry(User user, Long id, ChangeScope scope, EntryValues values, RepeatRequest repeat) {
        BalanceAdjustment found = adjustments.findWithSeriesByIdAndUserId(id, user.getId())
                .orElseThrow(AdjustmentNotFoundException::new);
        if (found.isStartingBalance() && values.type() != AdjustmentType.INCOME) {
            throw new IllegalArgumentException("The starting balance is always an income");
        }
        if (found.getSeries() == null) {
            return editSingle(user, found, values, repeat);
        }
        return scope == ChangeScope.FUTURE ? replaceFuture(user, found, values, repeat) : editOneCopy(found, values);
    }

    private SavedEntry editSingle(User user, BalanceAdjustment single, EntryValues values, RepeatRequest repeat) {
        CheckedEntry entry = checkEntry(values, repeat);
        if (!entry.isRepeat()) {
            EntryValues checked = entry.values();
            single.update(checked.date(), checked.amount(), checked.type(), checked.planned(), checked.description());
            return new SavedEntry(single, null);
        }
        boolean takesFlag = single.isStartingBalance() || takesStartingBalance(user, entry.values());
        adjustments.delete(single);
        adjustments.flush();
        return saveEntry(user, entry, takesFlag);
    }

    /** Only the date, amount and description change: the copy stays a planned entry of its repeat. */
    private SavedEntry editOneCopy(BalanceAdjustment copy, EntryValues values) {
        checkAmount(values.amount(), AMOUNT_MESSAGE);
        checkDate(values.date());
        copy.update(values.date(), twoDecimals(values.amount()), copy.getType(), true,
                cleanDescription(values.description()));
        return new SavedEntry(copy, null);
    }

    /** Stops the chosen copy's repeat from its scheduled date on, then saves the body as a new entry. */
    private SavedEntry replaceFuture(User user, BalanceAdjustment chosen, EntryValues values, RepeatRequest repeat) {
        CheckedEntry entry = checkEntry(values, repeat);
        LocalDate last = adjustments.lastScheduledBefore(chosen.getSeries().getId(), chosen.getScheduledDate());
        if (last != null && !entry.values().date().isAfter(last)) {
            throw new IllegalArgumentException(
                    "Start after " + LONG_DATE.format(last) + ", the last earlier entry of this repeat");
        }
        Long seriesId = chosen.getSeries().getId();
        List<Long> splitOff = splitOffRepeatIds(seriesId);
        boolean splitOffHoldsFlag = !splitOff.isEmpty() && adjustments.existsBySeriesIdInAndStartingBalanceTrue(splitOff);
        if (splitOffHoldsFlag && entry.values().type() != AdjustmentType.INCOME) {
            throw new IllegalArgumentException("The starting balance is always an income");
        }
        boolean takesFlag = chosen.isStartingBalance() || splitOffHoldsFlag || takesStartingBalance(user, entry.values());
        Long seriesBefore = chosen.getSeries().getPreviousSeriesId();
        stopSeriesFrom(chosen);
        // From its first copy the old repeat is deleted whole: link to what it replaced, never to a missing row.
        Long previous = recurringSeries.existsById(seriesId) ? seriesId : seriesBefore;
        return saveEntry(user, entry, takesFlag, previous);
    }

    /**
     * The values of a new entry after every check, and for a repeat also its rule and dates.
     *
     * @param rule  null for a single entry
     * @param dates null for a single entry, otherwise at least one date
     */
    private record CheckedEntry(EntryValues values, RepeatRule rule, List<LocalDate> dates) {
        boolean isRepeat() {
            return rule != null;
        }
    }

    /** Checks a new entry and its repeat, if any, without saving anything. */
    private CheckedEntry checkEntry(EntryValues values, RepeatRequest repeat) {
        EntryValues checked = checkValues(values);
        if (repeat == null) {
            return new CheckedEntry(checked, null, null);
        }
        if (!checked.planned()) {
            throw new IllegalArgumentException("Repeats are always planned");
        }
        RepeatRule rule = repeat.toRule(checked.date());
        List<LocalDate> dates = RepeatSchedule.dates(rule);
        if (dates.isEmpty()) {
            throw new IllegalArgumentException("This repeat has no dates before its end date");
        }
        return new CheckedEntry(checked, rule, dates);
    }

    /** True when a new income would become the starting balance by the add rules: the user is waiting for one. */
    private boolean takesStartingBalance(User user, EntryValues checked) {
        // Read the marker from the database, not from the passed-in User, which may be stale.
        return checked.type() == AdjustmentType.INCOME
                && users.findById(user.getId()).orElseThrow().isAwaitingStartingBalance();
    }

    /**
     * Saves a checked entry: one adjustment, or a series and one planned copy per date. With
     * {@code takesStartingBalance}, the entry (the first copy of a repeat) becomes the starting balance.
     */
    private SavedEntry saveEntry(User user, CheckedEntry entry, boolean takesStartingBalance) {
        return saveEntry(user, entry, takesStartingBalance, null);
    }

    /** As above; a new repeat is linked to {@code previousSeriesId}, the repeat it replaces (null for none). */
    private SavedEntry saveEntry(User user, CheckedEntry entry, boolean takesStartingBalance, Long previousSeriesId) {
        EntryValues checked = entry.values();
        if (!entry.isRepeat()) {
            BalanceAdjustment adjustment = new BalanceAdjustment(user, checked.date(), checked.amount(),
                    checked.type(), checked.planned(), checked.description());
            return new SavedEntry(takesStartingBalance ? saveAsStartingBalance(adjustment) : adjustments.save(adjustment),
                    null);
        }
        RecurringSeries created = RecurringSeries.from(user, entry.rule());
        created.setPreviousSeriesId(previousSeriesId);
        RecurringSeries saved = recurringSeries.saveAndFlush(created);
        copyWriter.insertCopies(user.getId(), saved.getId(), entry.dates(), checked.amount(), checked.type(),
                checked.description());
        Long firstId = adjustments.findFirstBySeriesIdOrderByScheduledDateAscIdAsc(saved.getId()).orElseThrow().getId();
        if (takesStartingBalance) {
            adjustments.clearStartingBalance(user.getId());
            adjustments.markStartingBalance(firstId);
            setAwaitingStartingBalance(user.getId(), false);
        }
        return new SavedEntry(adjustments.findWithSeriesByIdAndUserId(firstId, user.getId()).orElseThrow(),
                entry.dates().size());
    }

    /** Checks every value of a new entry and returns them cleaned up: two-decimal amount, trimmed description. */
    private EntryValues checkValues(EntryValues values) {
        checkAmount(values.amount(), AMOUNT_MESSAGE);
        checkDate(values.date());
        if (values.type() == null) {
            throw new IllegalArgumentException("Choose Income or Expense");
        }
        if (values.planned() == null) {
            throw new IllegalArgumentException("Choose Planned or Unplanned");
        }
        return new EntryValues(values.date(), twoDecimals(values.amount()), values.type(), values.planned(),
                cleanDescription(values.description()));
    }

    private static void checkDate(LocalDate date) {
        if (date == null) {
            throw new IllegalArgumentException("Enter a date");
        }
        if (date.isBefore(MIN_DATE) || date.isAfter(MAX_DATE)) {
            throw new IllegalArgumentException("Enter a date between 2000 and 2100");
        }
    }

    /** The description trimmed, null when blank; at most 100 characters. */
    private static String cleanDescription(String description) {
        String clean = description == null ? null : description.strip();
        if (clean != null && clean.isEmpty()) {
            clean = null;
        }
        if (clean != null && clean.length() > MAX_DESCRIPTION_LENGTH) {
            throw new IllegalArgumentException("Description can be at most 100 characters");
        }
        return clean;
    }

    private static BigDecimal twoDecimals(BigDecimal amount) {
        return amount.setScale(2, RoundingMode.UNNECESSARY);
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
