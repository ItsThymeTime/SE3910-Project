package com.mockbank.budget;

import com.mockbank.budget.domain.AdjustmentType;
import com.mockbank.budget.domain.BalanceAdjustment;
import com.mockbank.budget.domain.User;
import com.mockbank.budget.repository.BalanceAdjustmentRepository;
import com.mockbank.budget.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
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

import static com.mockbank.budget.TestData.login;
import static com.mockbank.budget.domain.AdjustmentType.EXPENSE;
import static com.mockbank.budget.domain.AdjustmentType.INCOME;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The month listing and starting-balance endpoints, through real HTTP requests.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(FixedClockConfig.class)
class AdjustmentApiTest {

    @Autowired
    private MockMvc mvc;

    @Autowired
    private UserRepository users;

    @Autowired
    private BalanceAdjustmentRepository adjustments;

    private MockHttpSession testSession;
    private MockHttpSession demoSession;

    @BeforeEach
    void setUp() throws Exception {
        adjustments.deleteAll();
        users.deleteAll();
        users.save(new User("testuser", "{noop}password123", "Test", "User"));
        User demo = users.save(new User("demouser", "{noop}password123", "Demo", "User"));
        add(demo, "2026-12-01", "1500.00", INCOME, false, "Starting balance");
        add(demo, "2026-12-01", "950.00", EXPENSE, true, "Rent");
        add(demo, "2026-11-30", "5.00", INCOME, false, "Previous month");
        add(demo, "2027-01-01", "5.00", INCOME, false, "Next month");
        testSession = login(mvc, "testuser", "password123");
        demoSession = login(mvc, "demouser", "password123");
    }

    private void add(User user, String date, String amount, AdjustmentType type, boolean planned, String description) {
        adjustments.save(new BalanceAdjustment(user, LocalDate.parse(date), new BigDecimal(amount), type, planned, description));
    }

    private ResultActions postStartingBalance(MockHttpSession session, String json) throws Exception {
        return mvc.perform(post("/api/adjustments/starting-balance").with(csrf()).session(session)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json));
    }

    @Test
    void monthListsOnlyThatMonthInDateOrder() throws Exception {
        mvc.perform(get("/api/adjustments").param("month", "2026-12").session(demoSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].description").value("Starting balance"))
                .andExpect(jsonPath("$[0].amount").value("1500.00"))
                .andExpect(jsonPath("$[0].date").value("2026-12-01"))
                .andExpect(jsonPath("$[0].type").value("INCOME"))
                .andExpect(jsonPath("$[0].planned").value(false))
                .andExpect(jsonPath("$[1].type").value("EXPENSE"))
                .andExpect(jsonPath("$[1].planned").value(true));
    }

    @Test
    void monthNeverShowsAnotherUsersData() throws Exception {
        mvc.perform(get("/api/adjustments").param("month", "2026-12").session(testSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void monthWithoutSessionIs401() throws Exception {
        mvc.perform(get("/api/adjustments").param("month", "2026-12"))
                .andExpect(status().isUnauthorized());
    }

    @ParameterizedTest
    @ValueSource(strings = {"2026-13", "abc", ""})
    void badMonthIs400(String month) throws Exception {
        mvc.perform(get("/api/adjustments").param("month", month).session(demoSession))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("month must look like 2026-12"));
    }

    @Test
    void missingMonthIs400() throws Exception {
        mvc.perform(get("/api/adjustments").session(demoSession))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("month must look like 2026-12"));
    }

    @Test
    void startingBalanceCreatesAdjustmentAndUpdatesMe() throws Exception {
        postStartingBalance(testSession, "{\"amount\":\"1500.00\"}")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.date").value("2026-12-08"))
                .andExpect(jsonPath("$.amount").value("1500.00"))
                .andExpect(jsonPath("$.type").value("INCOME"))
                .andExpect(jsonPath("$.planned").value(false))
                .andExpect(jsonPath("$.description").value("Starting balance"));

        mvc.perform(get("/api/me").session(testSession))
                .andExpect(jsonPath("$.balance").value("1500.00"))
                .andExpect(jsonPath("$.hasAdjustments").value(true));
    }

    @Test
    void startingBalanceTwiceIs409() throws Exception {
        postStartingBalance(testSession, "{\"amount\":\"1500.00\"}").andExpect(status().isCreated());

        postStartingBalance(testSession, "{\"amount\":\"20.00\"}")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.message").value("Starting balance has already been set"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"{\"amount\":\"0\"}", "{\"amount\":\"-5\"}", "{\"amount\":\"1.555\"}", "{}"})
    void startingBalanceRejectsBadAmounts(String json) throws Exception {
        postStartingBalance(testSession, json)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").exists());
    }

    @Test
    void startingBalanceRejectsNonNumber() throws Exception {
        postStartingBalance(testSession, "{\"amount\":\"abc\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Amount must be a number"));
    }

    @Test
    void startingBalanceWithoutCsrfIs403() throws Exception {
        mvc.perform(post("/api/adjustments/starting-balance").session(testSession)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"amount\":\"1500.00\"}"))
                .andExpect(status().isForbidden());
    }
}
