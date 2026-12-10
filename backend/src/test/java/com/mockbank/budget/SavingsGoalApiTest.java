package com.mockbank.budget;

import com.mockbank.budget.domain.AdjustmentType;
import com.mockbank.budget.domain.BalanceAdjustment;
import com.mockbank.budget.domain.SavingsGoal;
import com.mockbank.budget.domain.User;
import com.mockbank.budget.repository.BalanceAdjustmentRepository;
import com.mockbank.budget.repository.RecurringSeriesRepository;
import com.mockbank.budget.repository.SavingsGoalRepository;
import com.mockbank.budget.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import static com.mockbank.budget.TestData.login;
import static com.mockbank.budget.domain.AdjustmentType.EXPENSE;
import static com.mockbank.budget.domain.AdjustmentType.INCOME;
import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * POST and DELETE /api/savings-goal, through real HTTP requests. Today is 2026-12-08 (FixedClockConfig).
 * testuser has no entries; demouser has entries and a balance of 555.00 today.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(FixedClockConfig.class)
class SavingsGoalApiTest {

    private static final LocalDate TODAY = FixedClockConfig.TODAY;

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

    private User test;
    private User demo;
    private MockHttpSession testSession;
    private MockHttpSession demoSession;

    @BeforeEach
    void setUp() throws Exception {
        goals.deleteAll();
        adjustments.deleteAll();
        series.deleteAll(); // series reference users
        users.deleteAll();
        test = users.save(new User("testuser", "{noop}password123", "Test", "User"));
        demo = users.save(new User("demouser", "{noop}password123", "Demo", "User"));
        add(demo, "2026-12-01", "1500.00", INCOME);
        add(demo, "2026-12-01", "950.00", EXPENSE);
        add(demo, "2026-11-30", "5.00", INCOME);
        add(demo, "2027-01-01", "5.00", INCOME);
        testSession = login(mvc, "testuser", "password123");
        demoSession = login(mvc, "demouser", "password123");
    }

    private void add(User user, String date, String amount, AdjustmentType type) {
        adjustments.save(new BalanceAdjustment(user, LocalDate.parse(date), new BigDecimal(amount), type, false, "x"));
    }

    private ResultActions postGoal(MockHttpSession session, String json) throws Exception {
        return mvc.perform(post("/api/savings-goal").with(csrf()).session(session)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json));
    }

    private ResultActions deleteGoal(MockHttpSession session) throws Exception {
        return mvc.perform(delete("/api/savings-goal").with(csrf()).session(session));
    }

    @Test
    void setGoalReturnsTheSummaryAndShowsInMe() throws Exception {
        postGoal(demoSession, "{\"monthlyAmount\":\"300\",\"months\":12}")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.monthlyAmount").value("300.00"))
                .andExpect(jsonPath("$.months").value(12))
                .andExpect(jsonPath("$.startDate").value("2026-12-08"))
                .andExpect(jsonPath("$.lastMonth").value("2027-11"))
                .andExpect(jsonPath("$.status").value("ON_TARGET"))
                .andExpect(jsonPath("$.difference").value("0.00"));

        mvc.perform(get("/api/me").session(demoSession))
                .andExpect(jsonPath("$.balance").value("555.00"))
                .andExpect(jsonPath("$.savingsGoal.target").value("555.00"))
                .andExpect(jsonPath("$.savingsGoal.status").value("ON_TARGET"));
    }

    @Test
    void startingBalanceThenGoalOnTheSameDayIsOnTargetAndLaterSpendingCounts() throws Exception {
        mvc.perform(post("/api/adjustments/starting-balance").with(csrf()).session(testSession)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"amount\":\"5000\"}"))
                .andExpect(status().isCreated());
        postGoal(testSession, "{\"monthlyAmount\":\"300\",\"months\":12}")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("ON_TARGET"));
        mvc.perform(get("/api/me").session(testSession))
                .andExpect(jsonPath("$.savingsGoal.target").value("5000.00"))
                .andExpect(jsonPath("$.savingsGoal.status").value("ON_TARGET"));

        mvc.perform(post("/api/adjustments").with(csrf()).session(testSession)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"date\":\"2026-12-08\",\"amount\":\"200\",\"type\":\"EXPENSE\","
                                + "\"planned\":false,\"description\":\"x\"}"))
                .andExpect(status().isCreated());

        mvc.perform(get("/api/me").session(testSession))
                .andExpect(jsonPath("$.savingsGoal.target").value("5000.00"))
                .andExpect(jsonPath("$.savingsGoal.difference").value("200.00"))
                .andExpect(jsonPath("$.savingsGoal.status").value("OVER_BUDGET"));
    }

    @Test
    void settingAGoalNeedsAStartingBalance() throws Exception {
        postGoal(testSession, "{\"monthlyAmount\":\"300\",\"months\":12}")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.message").value("Add your starting balance before setting a savings goal"));
        assertThat(goals.findByUserIdOrderByIdAsc(test.getId())).isEmpty();
    }

    @Test
    void replacingStopsTheOldGoalAndKeepsItsRow() throws Exception {
        postGoal(demoSession, "{\"monthlyAmount\":\"300\",\"months\":12}").andExpect(status().isCreated());
        postGoal(demoSession, "{\"monthlyAmount\":\"150\",\"months\":6}").andExpect(status().isCreated());

        mvc.perform(get("/api/me").session(demoSession))
                .andExpect(jsonPath("$.savingsGoal.monthlyAmount").value("150.00"))
                .andExpect(jsonPath("$.savingsGoal.months").value(6));
        List<SavingsGoal> rows = goals.findByUserIdOrderByIdAsc(demo.getId());
        assertThat(rows).hasSize(2);
        assertThat(rows.get(0).getMonthlyAmount()).isEqualByComparingTo("300.00");
        assertThat(rows.get(0).getMonths()).isEqualTo(12);
        assertThat(rows.get(0).getStoppedOn()).isEqualTo(TODAY);
        assertThat(rows.get(1).getStoppedOn()).isNull();
    }

    @Test
    void removeStopsTheGoal() throws Exception {
        postGoal(demoSession, "{\"monthlyAmount\":\"300\",\"months\":12}").andExpect(status().isCreated());

        deleteGoal(demoSession).andExpect(status().isNoContent());

        mvc.perform(get("/api/me").session(demoSession)).andExpect(jsonPath("$.savingsGoal").value(nullValue()));
        List<SavingsGoal> rows = goals.findByUserIdOrderByIdAsc(demo.getId());
        assertThat(rows).hasSize(1);
        assertThat(rows.get(0).getStoppedOn()).isEqualTo(TODAY);
        deleteGoal(demoSession)
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.message").value("You don't have a savings goal"));
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
        "{\"months\":12}|Amount must be more than $0.00",
        "{\"monthlyAmount\":\"0\",\"months\":12}|Amount must be more than $0.00",
        "{\"monthlyAmount\":\"-5\",\"months\":12}|Amount must be more than $0.00",
        "{\"monthlyAmount\":\"1.234\",\"months\":12}|Use at most 2 decimal places",
        "{\"monthlyAmount\":\"10000000000.00\",\"months\":12}|Amount is too large",
        "{\"monthlyAmount\":\"300\"}|Enter a length from 1 to 120 months",
        "{\"monthlyAmount\":\"300\",\"months\":0}|Enter a length from 1 to 120 months",
        "{\"monthlyAmount\":\"300\",\"months\":121}|Enter a length from 1 to 120 months",
        "{\"monthlyAmount\":\"300\",\"months\":1.5}|Enter a length from 1 to 120 months",
        "{\"monthlyAmount\":\"300\",\"months\":\"abc\"}|Enter a length from 1 to 120 months",
        "{\"monthlyAmount\":\"abc\",\"months\":12}|Amount must be a number",
    })
    void rejectsBadGoals(String json, String message) throws Exception {
        postGoal(demoSession, json)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value(message));
        assertThat(goals.findByUserIdOrderByIdAsc(demo.getId())).isEmpty();
    }

    @Test
    void acceptsWholeNumberWrittenWithDecimalZero() throws Exception {
        postGoal(demoSession, "{\"monthlyAmount\":\"300\",\"months\":12.0}")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.months").value(12));
    }

    @Test
    void anotherUsersGoalIsUntouched() throws Exception {
        postGoal(demoSession, "{\"monthlyAmount\":\"300\",\"months\":12}").andExpect(status().isCreated());
        add(test, "2026-12-08", "100.00", INCOME); // testuser has a starting balance but no goal

        deleteGoal(testSession).andExpect(status().isNotFound());

        mvc.perform(get("/api/me").session(demoSession))
                .andExpect(jsonPath("$.savingsGoal.monthlyAmount").value("300.00"));
        mvc.perform(get("/api/me").session(testSession))
                .andExpect(jsonPath("$.savingsGoal").value(nullValue()));
    }

    @Test
    void goalRequestsWithoutSessionAre401() throws Exception {
        mvc.perform(post("/api/savings-goal").with(csrf()).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"monthlyAmount\":\"300\",\"months\":12}"))
                .andExpect(status().isUnauthorized());
        mvc.perform(delete("/api/savings-goal").with(csrf())).andExpect(status().isUnauthorized());
    }

    @Test
    void goalRequestsWithoutCsrfAre403AndChangeNothing() throws Exception {
        postGoal(demoSession, "{\"monthlyAmount\":\"300\",\"months\":12}").andExpect(status().isCreated());

        mvc.perform(post("/api/savings-goal").session(demoSession).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"monthlyAmount\":\"150\",\"months\":6}"))
                .andExpect(status().isForbidden());
        mvc.perform(delete("/api/savings-goal").session(demoSession)).andExpect(status().isForbidden());

        List<SavingsGoal> rows = goals.findByUserIdOrderByIdAsc(demo.getId());
        assertThat(rows).hasSize(1);
        assertThat(rows.get(0).getStoppedOn()).isNull();
    }
}
