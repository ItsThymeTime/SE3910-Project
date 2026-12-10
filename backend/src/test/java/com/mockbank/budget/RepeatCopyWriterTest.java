package com.mockbank.budget;

import com.mockbank.budget.domain.AdjustmentType;
import com.mockbank.budget.domain.BalanceAdjustment;
import com.mockbank.budget.domain.RecurringSeries;
import com.mockbank.budget.domain.RepeatKind;
import com.mockbank.budget.domain.User;
import com.mockbank.budget.repository.BalanceAdjustmentRepository;
import com.mockbank.budget.repository.RecurringSeriesRepository;
import com.mockbank.budget.repository.UserRepository;
import com.mockbank.budget.service.RepeatCopyWriter;
import com.mockbank.budget.service.RepeatRule;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest
@Transactional
class RepeatCopyWriterTest {

    @Autowired
    private UserRepository users;

    @Autowired
    private RecurringSeriesRepository seriesRepository;

    @Autowired
    private BalanceAdjustmentRepository adjustments;

    @Autowired
    private RepeatCopyWriter writer;

    @Test
    void writesEveryCopyAcrossSeveralChunks() {
        User user = users.save(new User("copywriter", "{noop}pw", "Copy", "Writer"));
        LocalDate first = LocalDate.of(2026, 12, 4);
        RepeatRule rule = new RepeatRule(RepeatKind.EVERY_N_WEEKS, 1, null, null, null, first, null);
        RecurringSeries series = seriesRepository.saveAndFlush(RecurringSeries.from(user, rule));
        List<LocalDate> dates = Stream.iterate(first, d -> d.plusDays(1)).limit(2500).toList();

        int written = writer.insertCopies(user.getId(), series.getId(), dates,
                new BigDecimal("12.50"), AdjustmentType.EXPENSE, "Gym");

        assertThat(written).isEqualTo(2500);
        assertThat(adjustments.countBySeriesId(series.getId())).isEqualTo(2500);
        List<BalanceAdjustment> rows = adjustments.findAll().stream()
                .filter(row -> series.getId().equals(row.getSeries() == null ? null : row.getSeries().getId())).toList();
        assertThat(rows).hasSize(2500).allSatisfy(row -> {
            assertThat(row.isPlanned()).isTrue();
            assertThat(row.isStartingBalance()).isFalse();
            assertThat(row.getScheduledDate()).isEqualTo(row.getAdjustmentDate());
            assertThat(row.getAmount()).isEqualByComparingTo("12.50");
            assertThat(row.getType()).isEqualTo(AdjustmentType.EXPENSE);
            assertThat(row.getDescription()).isEqualTo("Gym");
        });
        assertThat(adjustments.findFirstBySeriesIdOrderByScheduledDateAscIdAsc(series.getId()))
                .get().extracting(BalanceAdjustment::getScheduledDate).isEqualTo(first);
    }
}
