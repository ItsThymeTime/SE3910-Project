package com.mockbank.budget;

import com.mockbank.budget.domain.BalanceAdjustment;
import com.mockbank.budget.domain.User;
import com.mockbank.budget.repository.BalanceAdjustmentRepository;
import com.mockbank.budget.repository.RecurringSeriesRepository;
import com.mockbank.budget.repository.SavingsGoalRepository;
import com.mockbank.budget.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import static com.mockbank.budget.TestData.login;
import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * PUT /api/adjustments/{id}?scope=ONE|FUTURE, through real HTTP requests.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(FixedClockConfig.class)
class EditApiTest {

    // A paycheck every 2 weeks from Friday, December 4, 2026: 12-04, 12-18, 2027-01-01, ...
    private static final String PAYCHECK = "{\"date\":\"2026-12-04\",\"amount\":\"1200.00\",\"type\":\"INCOME\","
            + "\"planned\":true,\"description\":\"Paycheck\","
            + "\"repeat\":{\"kind\":\"EVERY_N_WEEKS\",\"intervalWeeks\":2,\"ends\":\"NEVER\"}}";

    private static final String WEEKLY_PAYCHECK = "{\"date\":\"%s\",\"amount\":\"1300.00\",\"type\":\"INCOME\","
            + "\"planned\":true,\"description\":\"Paycheck\","
            + "\"repeat\":{\"kind\":\"EVERY_N_WEEKS\",\"intervalWeeks\":1,\"ends\":\"ON_DATE\",\"endDate\":\"2027-01-14\"}}";

    @Autowired
    private MockMvc mvc;

    @Autowired
    private UserRepository users;

    @Autowired
    private BalanceAdjustmentRepository adjustments;

    @Autowired
    private RecurringSeriesRepository series;

    @Autowired
    private SavingsGoalRepository goals;

    private MockHttpSession demoSession;
    private MockHttpSession testSession;

    @BeforeEach
    void setUp() throws Exception {
        goals.deleteAll(); // goals reference users
        adjustments.deleteAll();
        series.deleteAll(); // series reference users
        users.deleteAll();
        users.save(new User("demouser", "{noop}password123", "Demo", "User"));
        users.save(new User("testuser", "{noop}password123", "Test", "User"));
        demoSession = login(mvc, "demouser", "password123");
        testSession = login(mvc, "testuser", "password123");
        mvc.perform(post("/api/adjustments").with(csrf()).session(demoSession)
                        .contentType(MediaType.APPLICATION_JSON).content(PAYCHECK))
                .andExpect(status().isCreated());
    }

    private ResultActions putEdit(MockHttpSession session, String idAndQuery, String json) throws Exception {
        return mvc.perform(put("/api/adjustments/" + idAndQuery).with(csrf()).session(session)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json));
    }

    private BalanceAdjustment copyScheduled(String date) {
        return adjustments.findAll().stream()
                .filter(a -> a.getSeries() != null && LocalDate.parse(date).equals(a.getScheduledDate()))
                .findFirst().orElseThrow();
    }

    private List<BalanceAdjustment> copiesOf(Long seriesId) {
        return adjustments.findAll().stream()
                .filter(a -> a.getSeries() != null && seriesId.equals(a.getSeries().getId()))
                .toList();
    }

    @Test
    void futureReplacesFromScheduledDate() throws Exception {
        BalanceAdjustment chosen = copyScheduled("2026-12-18");
        Long oldSeriesId = chosen.getSeries().getId();

        putEdit(demoSession, chosen.getId() + "?scope=FUTURE", WEEKLY_PAYCHECK.formatted("2026-12-17"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.date").value("2026-12-17"))
                .andExpect(jsonPath("$.amount").value("1300.00"))
                .andExpect(jsonPath("$.startingBalance").value(false))
                .andExpect(jsonPath("$.repeat.kind").value("EVERY_N_WEEKS"))
                .andExpect(jsonPath("$.repeat.intervalWeeks").value(1))
                .andExpect(jsonPath("$.repeat.startDate").value("2026-12-17"))
                .andExpect(jsonPath("$.repeatCount").value(5)); // 12-17, 12-24, 12-31, 01-07 and 01-14

        assertThat(copiesOf(oldSeriesId)).extracting(BalanceAdjustment::getAdjustmentDate)
                .containsExactly(LocalDate.parse("2026-12-04"));
        assertThat(series.findById(oldSeriesId).orElseThrow().getEndDate()).isEqualTo(LocalDate.parse("2026-12-17"));
        Long newSeriesId = series.findAll().stream().map(s -> s.getId()).filter(id -> !id.equals(oldSeriesId))
                .findFirst().orElseThrow();
        assertThat(series.findById(newSeriesId).orElseThrow().toRule().start()).isEqualTo(LocalDate.parse("2026-12-17"));
        assertThat(copiesOf(newSeriesId)).hasSize(5)
                .allSatisfy(a -> assertThat(a.getAmount()).isEqualTo(new BigDecimal("1300.00")));
    }

    @Test
    void futureOverlap400() throws Exception {
        BalanceAdjustment chosen = copyScheduled("2026-12-18");
        long adjustmentsBefore = adjustments.count();

        putEdit(demoSession, chosen.getId() + "?scope=FUTURE", WEEKLY_PAYCHECK.formatted("2026-12-04"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message")
                        .value("Start after December 4, 2026, the last earlier entry of this repeat"));

        assertThat(adjustments.count()).isEqualTo(adjustmentsBefore);
        assertThat(series.count()).isEqualTo(1);
        assertThat(series.findAll().get(0).getEndDate()).isNull();
    }

    /** A raise from January 1, 2027 (every 2 weeks, ending as given) splits the paycheck in two. */
    private void raiseFromJanuary(String ends) throws Exception {
        String raise = PAYCHECK.replace("2026-12-04", "2027-01-01").replace("1200.00", "1400.00")
                .replace("\"ends\":\"NEVER\"", ends);
        putEdit(demoSession, copyScheduled("2027-01-01").getId() + "?scope=FUTURE", raise)
                .andExpect(status().isOk());
    }

    @Test
    void monthShowsWhereASplitRepeatReallyEnds() throws Exception {
        raiseFromJanuary("\"ends\":\"NEVER\"");

        mvc.perform(get("/api/adjustments").param("month", "2026-12").session(demoSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[1].date").value("2026-12-18"))
                .andExpect(jsonPath("$[1].repeat.endDate").value(nullValue())); // not its cut-off, December 31
    }

    @Test
    void monthShowsTheEndOfTheLastSplitOffRepeat() throws Exception {
        raiseFromJanuary("\"ends\":\"ON_DATE\",\"endDate\":\"2027-03-26\"");

        mvc.perform(get("/api/adjustments").param("month", "2026-12").session(demoSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[1].repeat.endDate").value("2027-03-26"));
        mvc.perform(get("/api/adjustments").param("month", "2027-01").session(demoSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].repeat.endDate").value("2027-03-26"));
    }

    @Test
    void oneEditBeforeASplitAnswersWhereTheRepeatReallyEnds() throws Exception {
        raiseFromJanuary("\"ends\":\"NEVER\"");

        putEdit(demoSession, copyScheduled("2026-12-18").getId() + "?scope=ONE", WEEKLY_PAYCHECK.formatted("2026-12-18"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.repeat.endDate").value(nullValue()));
    }

    @Test
    void oneAnswersWithTheCopyAndItsRepeat() throws Exception {
        BalanceAdjustment chosen = copyScheduled("2026-12-18");

        putEdit(demoSession, chosen.getId() + "?scope=ONE", WEEKLY_PAYCHECK.formatted("2026-12-17"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(chosen.getId()))
                .andExpect(jsonPath("$.date").value("2026-12-17"))
                .andExpect(jsonPath("$.amount").value("1300.00"))
                .andExpect(jsonPath("$.repeat.intervalWeeks").value(2))
                .andExpect(jsonPath("$.repeat.scheduledDate").value("2026-12-18"))
                .andExpect(jsonPath("$.repeatCount").value(nullValue()));
    }

    @Test
    void otherUsersId404() throws Exception {
        BalanceAdjustment chosen = copyScheduled("2026-12-18");
        long adjustmentsBefore = adjustments.count();

        putEdit(testSession, chosen.getId() + "?scope=FUTURE", WEEKLY_PAYCHECK.formatted("2026-12-17"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.message").value("This entry no longer exists"));
        putEdit(demoSession, "999999", WEEKLY_PAYCHECK.formatted("2026-12-17"))
                .andExpect(status().isNotFound());

        assertThat(adjustments.count()).isEqualTo(adjustmentsBefore);
        assertThat(series.count()).isEqualTo(1);
        assertThat(adjustments.findById(chosen.getId()).orElseThrow().getAmount())
                .isEqualTo(new BigDecimal("1200.00"));
    }

    @Test
    void unknownScope400() throws Exception {
        BalanceAdjustment chosen = copyScheduled("2026-12-18");
        long adjustmentsBefore = adjustments.count();

        putEdit(demoSession, chosen.getId() + "?scope=ALL", WEEKLY_PAYCHECK.formatted("2026-12-17"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Unknown edit choice"));

        assertThat(adjustments.count()).isEqualTo(adjustmentsBefore);
        assertThat(series.count()).isEqualTo(1);
    }
}
