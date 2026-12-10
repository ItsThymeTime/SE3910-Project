package com.mockbank.budget;

import com.mockbank.budget.domain.BalanceAdjustment;
import com.mockbank.budget.domain.User;
import com.mockbank.budget.repository.BalanceAdjustmentRepository;
import com.mockbank.budget.repository.RecurringSeriesRepository;
import com.mockbank.budget.repository.SavingsGoalRepository;
import com.mockbank.budget.repository.UserRepository;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.math.BigDecimal;
import java.time.LocalDate;

import static com.mockbank.budget.TestData.login;
import static com.mockbank.budget.TestData.loginJson;
import static com.mockbank.budget.domain.AdjustmentType.INCOME;
import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Login, logout and /api/me through real HTTP requests (controller, Spring Security, service, database).
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(FixedClockConfig.class)
class AuthApiTest {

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

    @BeforeEach
    void setUp() {
        goals.deleteAll(); // goals reference users
        adjustments.deleteAll();
        series.deleteAll(); // series reference users
        users.deleteAll();
        users.save(new User("testuser", "{noop}password123", "Test", "User"));
        User demo = users.save(new User("demouser", "{noop}password123", "Demo", "User"));
        adjustments.save(new BalanceAdjustment(demo, LocalDate.parse("2026-12-01"),
                new BigDecimal("1500.00"), INCOME, false, "Starting balance"));
    }

    private void expectLoginRejected(String username, String password) throws Exception {
        mvc.perform(post("/api/login").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(loginJson(username, password)))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.message").value("Invalid username or password"));
    }

    @Test
    void loginReturnsSummary() throws Exception {
        mvc.perform(post("/api/login").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(loginJson("testuser", "password123")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.username").value("testuser"))
                .andExpect(jsonPath("$.firstName").value("Test"))
                .andExpect(jsonPath("$.lastName").value("User"))
                .andExpect(jsonPath("$.balance").value("0.00"))
                .andExpect(jsonPath("$.hasAdjustments").value(false))
                .andExpect(jsonPath("$.savingsGoal").value(nullValue()))
                .andExpect(jsonPath("$.password").doesNotExist());
    }

    @Test
    void wrongPasswordIs401() throws Exception {
        expectLoginRejected("testuser", "wrong");
    }

    @Test
    void passwordIsCaseSensitive() throws Exception {
        expectLoginRejected("testuser", "PASSWORD123");
    }

    @Test
    void unknownUserIs401() throws Exception {
        expectLoginRejected("nobody", "password123");
    }

    @Test
    void blankFieldsAre401() throws Exception {
        expectLoginRejected("", "");
    }

    @Test
    void loginWithoutCsrfTokenIs403() throws Exception {
        mvc.perform(post("/api/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(loginJson("testuser", "password123")))
                .andExpect(status().isForbidden());
    }

    @Test
    void meWithoutSessionIs401() throws Exception {
        mvc.perform(get("/api/me"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.message").value("Not logged in"));
    }

    @Test
    void meReturnsOnlyTheLoggedInUsersData() throws Exception {
        MockHttpSession testSession = login(mvc, "testuser", "password123");
        MockHttpSession demoSession = login(mvc, "demouser", "password123");

        mvc.perform(get("/api/me").session(testSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.username").value("testuser"))
                .andExpect(jsonPath("$.balance").value("0.00"));
        mvc.perform(get("/api/me").session(demoSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.firstName").value("Demo"))
                .andExpect(jsonPath("$.balance").value("1500.00"))
                .andExpect(jsonPath("$.hasAdjustments").value(true));
    }

    @Test
    void loginChangesSessionId() throws Exception {
        MockHttpSession session = new MockHttpSession();
        String before = session.getId();

        mvc.perform(post("/api/login").with(csrf()).session(session)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(loginJson("testuser", "password123")))
                .andExpect(status().isOk());

        assertThat(session.getId()).isNotEqualTo(before);
    }

    @Test
    void logoutEndsSession() throws Exception {
        MockHttpSession session = login(mvc, "testuser", "password123");

        mvc.perform(post("/api/logout").with(csrf()).session(session))
                .andExpect(status().isNoContent());
        mvc.perform(get("/api/me").session(session))
                .andExpect(status().isUnauthorized());
    }

    // Fresh Spring context: spring-security-test's .with(csrf()) (used by the other tests) swaps the CSRF
    // filter's token store for a test-only one that never writes cookies, which would hide the real behavior.
    @Test
    @DirtiesContext(methodMode = DirtiesContext.MethodMode.BEFORE_METHOD)
    void meSetsReadableCsrfCookie() throws Exception {
        MvcResult result = mvc.perform(get("/api/me")).andReturn();

        Cookie cookie = result.getResponse().getCookie("XSRF-TOKEN");
        assertThat(cookie).isNotNull();
        assertThat(cookie.isHttpOnly()).isFalse();
    }
}
