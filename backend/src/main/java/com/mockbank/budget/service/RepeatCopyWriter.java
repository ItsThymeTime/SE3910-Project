package com.mockbank.budget.service;

import com.mockbank.budget.domain.AdjustmentType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * Writes the copies of a repeat with multi-row INSERTs. A repeat can have tens of thousands of copies, which
 * is far too slow to save one entity at a time. It uses the transaction of the caller, who must have saved
 * (and flushed) the series first so its id exists.
 */
@Component
public class RepeatCopyWriter {

    private static final int CHUNK_SIZE = 1000;
    private static final String ROW = "(?, ?, ?, ?, TRUE, ?, FALSE, ?, ?)";

    private final JdbcTemplate jdbc;

    public RepeatCopyWriter(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * Inserts one planned entry per date, each with {@code scheduled_date} equal to its date.
     *
     * @return the number of rows written
     */
    public int insertCopies(Long userId, Long seriesId, List<LocalDate> dates, BigDecimal amount,
                            AdjustmentType type, String description) {
        int written = 0;
        for (int from = 0; from < dates.size(); from += CHUNK_SIZE) {
            List<LocalDate> chunk = dates.subList(from, Math.min(from + CHUNK_SIZE, dates.size()));
            String sql = "INSERT INTO balance_adjustments (user_id, adjustment_date, amount, type, planned,"
                    + " description, starting_balance, series_id, scheduled_date) VALUES "
                    + String.join(", ", Collections.nCopies(chunk.size(), ROW));
            List<Object> args = new ArrayList<>(chunk.size() * 7);
            for (LocalDate date : chunk) {
                args.add(userId);
                args.add(date);
                args.add(amount);
                args.add(type.name());
                args.add(description);
                args.add(seriesId);
                args.add(date);
            }
            written += jdbc.update(sql, args.toArray());
        }
        return written;
    }
}
