package com.mockbank.budget;

import com.mockbank.budget.domain.AdjustmentType;
import com.mockbank.budget.domain.User;
import com.mockbank.budget.repository.BalanceAdjustmentRepository;
import com.mockbank.budget.repository.RecurringSeriesRepository;
import com.mockbank.budget.repository.SavingsGoalRepository;
import com.mockbank.budget.repository.UserRepository;
import com.mockbank.budget.service.BalanceService;
import com.mockbank.budget.service.SavingsGoalService;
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
import org.springframework.test.web.servlet.ResultActions;

import java.math.BigDecimal;
import java.time.LocalDate;

import static com.mockbank.budget.TestData.login;
import static com.mockbank.budget.domain.AdjustmentType.EXPENSE;
import static com.mockbank.budget.domain.AdjustmentType.INCOME;
import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * POST /api/loan-estimate, through real HTTP requests. Today is 2026-12-08 (FixedClockConfig).
 * demouser: starting balance 1500.00 (flagged, left out of savings), then this month's other entries net 843.60.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(FixedClockConfig.class)
class LoanEstimateApiTest {

    private static final String GOOD_BODY = "{\"loanAmount\":\"5000.00\",\"termMonths\":36,\"interestRate\":\"7.5\"}";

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

    @Autowired
    private BalanceService balanceService;

    @Autowired
    private SavingsGoalService savingsGoalService;

    private User demo;
    private MockHttpSession demoSession;

    @BeforeEach
    void setUp() throws Exception {
        goals.deleteAll();
        adjustments.deleteAll();
        series.deleteAll(); // series reference users
        users.deleteAll();
        demo = users.save(new User("demouser", "{noop}password123", "Demo", "User"));
        balanceService.addStartingBalance(demo, new BigDecimal("1500.00"));
        add("2026-12-20", "1200.00", INCOME);
        add("2026-12-01", "356.40", EXPENSE);
        demoSession = login(mvc, "demouser", "password123");
    }

    private void add(String date, String amount, AdjustmentType type) {
        balanceService.addAdjustment(demo, LocalDate.parse(date), new BigDecimal(amount), type, false, "x");
    }

    private ResultActions estimate(MockHttpSession session, String json) throws Exception {
        return mvc.perform(post("/api/loan-estimate").with(csrf()).session(session)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json));
    }

    @Test
    void estimateWithAGoal() throws Exception {
        savingsGoalService.setGoal(demo, new BigDecimal("300.00"), new BigDecimal("12"));

        estimate(demoSession, GOOD_BODY)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.monthlyPayment").value("155.54"))
                .andExpect(jsonPath("$.monthlySavings").value("843.60"))
                .andExpect(jsonPath("$.savingsAfterPayment").value("688.06"))
                .andExpect(jsonPath("$.savingsGoal").value("300.00"))
                .andExpect(jsonPath("$.advice").value("MEETS_GOAL"))
                .andExpect(jsonPath("$.adviceLevel").value("GOOD"))
                .andExpect(jsonPath("$.message").value("You'd still meet your savings goal. "
                        + "You'd save $688.06 this month, $388.06 more than your $300.00 goal."));
    }

    @Test
    void estimateWithoutAGoal() throws Exception {
        estimate(demoSession, GOOD_BODY)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.savingsGoal").value(nullValue()))
                .andExpect(jsonPath("$.advice").value("STILL_SAVING"))
                .andExpect(jsonPath("$.adviceLevel").value("GOOD"));
    }

    @Test
    void aWarning() throws Exception {
        estimate(demoSession, "{\"loanAmount\":\"100000.00\",\"termMonths\":12,\"interestRate\":\"7.5\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.adviceLevel").value("WARNING"));
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
        "{\"termMonths\":36,\"interestRate\":7.5}|Enter a loan amount",
        "{\"loanAmount\":\"0\",\"termMonths\":36,\"interestRate\":7.5}|Loan amount must be more than $0.00",
        "{\"loanAmount\":\"-5\",\"termMonths\":36,\"interestRate\":7.5}|Loan amount must be more than $0.00",
        "{\"loanAmount\":\"10.001\",\"termMonths\":36,\"interestRate\":7.5}|Use at most 2 decimal places",
        "{\"loanAmount\":\"1000000.01\",\"termMonths\":36,\"interestRate\":7.5}|Loan amount can be at most $1,000,000.00",
        "{\"loanAmount\":\"abc\",\"termMonths\":36,\"interestRate\":7.5}|Loan amount must be a number",
        "{\"loanAmount\":\"5000\",\"interestRate\":7.5}|Enter a loan term from 1 to 360 months",
        "{\"loanAmount\":\"5000\",\"termMonths\":0,\"interestRate\":7.5}|Enter a loan term from 1 to 360 months",
        "{\"loanAmount\":\"5000\",\"termMonths\":1.5,\"interestRate\":7.5}|Enter a loan term from 1 to 360 months",
        "{\"loanAmount\":\"5000\",\"termMonths\":361,\"interestRate\":7.5}|Enter a loan term from 1 to 360 months",
        "{\"loanAmount\":\"5000\",\"termMonths\":\"abc\",\"interestRate\":7.5}|Enter a loan term from 1 to 360 months",
        "{\"loanAmount\":\"5000\",\"termMonths\":36}|Enter an interest rate",
        "{\"loanAmount\":\"5000\",\"termMonths\":36,\"interestRate\":-1}|Interest rate can't be below 0%",
        "{\"loanAmount\":\"5000\",\"termMonths\":36,\"interestRate\":7.1255}|Use at most 3 decimal places",
        "{\"loanAmount\":\"5000\",\"termMonths\":36,\"interestRate\":100.001}|Interest rate can be at most 100%",
        "{\"loanAmount\":\"5000\",\"termMonths\":36,\"interestRate\":\"abc\"}|Interest rate must be a number",
    })
    void invalidInputs(String json, String message) throws Exception {
        estimate(demoSession, json)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value(message));
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
        "{\"loanAmount\":\"5000.00\",\"termMonths\":1,\"interestRate\":\"7.5\"}",
        "{\"loanAmount\":\"5000.00\",\"termMonths\":360,\"interestRate\":\"7.5\"}",
        "{\"loanAmount\":\"1000000.00\",\"termMonths\":36,\"interestRate\":\"7.5\"}",
        "{\"loanAmount\":\"5000.00\",\"termMonths\":36,\"interestRate\":100}",
        "{\"loanAmount\":\"5000.00\",\"termMonths\":36,\"interestRate\":0}",
    })
    void acceptedBoundaries(String json) throws Exception {
        estimate(demoSession, json)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.monthlyPayment").exists());
    }

    @Test
    void notLoggedIn() throws Exception {
        mvc.perform(post("/api/loan-estimate").with(csrf()).contentType(MediaType.APPLICATION_JSON).content(GOOD_BODY))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void withoutCsrf() throws Exception {
        mvc.perform(post("/api/loan-estimate").session(demoSession).contentType(MediaType.APPLICATION_JSON)
                        .content(GOOD_BODY))
                .andExpect(status().isForbidden());
    }

    @Test
    void estimateSavesNothing() throws Exception {
        savingsGoalService.setGoal(demo, new BigDecimal("300.00"), new BigDecimal("12"));
        long entries = adjustments.count();
        long goalRows = goals.count();

        estimate(demoSession, GOOD_BODY).andExpect(status().isOk());

        assertThat(adjustments.count()).isEqualTo(entries);
        assertThat(goals.count()).isEqualTo(goalRows);
    }
}
