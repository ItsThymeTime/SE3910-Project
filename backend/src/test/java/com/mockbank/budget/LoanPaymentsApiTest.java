package com.mockbank.budget;

import com.mockbank.budget.domain.User;
import com.mockbank.budget.repository.BalanceAdjustmentRepository;
import com.mockbank.budget.repository.RecurringSeriesRepository;
import com.mockbank.budget.repository.SavingsGoalRepository;
import com.mockbank.budget.repository.UserRepository;
import com.mockbank.budget.service.LoanEstimateService;
import com.mockbank.budget.service.LoanPaymentSchedule;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.json.JsonCompareMode;
import org.springframework.test.web.servlet.MockMvc;

import java.util.stream.Stream;

import static com.mockbank.budget.TestData.login;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * POST /api/loan-payments/check and POST /api/loan-payments, through real HTTP requests.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(FixedClockConfig.class)
class LoanPaymentsApiTest {

    private static final String PLAN = "{\"monthlyPayment\":\"155.54\",\"paymentCount\":36,"
            + "\"firstPaymentDate\":\"2027-01-15\",\"lastPaymentDate\":\"2029-12-15\","
            + "\"firstDates\":[\"2027-01-15\",\"2027-02-15\",\"2027-03-15\"],\"description\":\"Loan payment\"}";

    private static final String GOOD_BODY = "{\"loanAmount\":\"5000.00\",\"termMonths\":36,\"interestRate\":\"7.5\","
            + "\"firstPaymentDate\":\"2027-01-15\"}";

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
    }

    private long demoRows() {
        Long id = users.findByUsername("demouser").orElseThrow().getId();
        return adjustments.findAll().stream().filter(a -> a.getUser().getId().equals(id)).count();
    }

    private static String body(String fields) {
        return "{\"loanAmount\":\"5000.00\",\"termMonths\":36,\"interestRate\":\"7.5\"," + fields + "}";
    }

    @Test
    void checkAnswersThePlanAndSavesNothing() throws Exception {
        mvc.perform(post("/api/loan-payments/check").with(csrf()).session(demoSession)
                        .contentType(MediaType.APPLICATION_JSON).content(GOOD_BODY))
                .andExpect(status().isOk())
                .andExpect(content().json(PLAN, JsonCompareMode.STRICT));

        assertThat(adjustments.count()).isZero();
        assertThat(series.count()).isZero();
    }

    @Test
    void addAnswers201AndSavesForTheLoggedInUserOnly() throws Exception {
        mvc.perform(post("/api/loan-payments").with(csrf()).session(demoSession)
                        .contentType(MediaType.APPLICATION_JSON).content(GOOD_BODY))
                .andExpect(status().isCreated())
                .andExpect(content().json(PLAN, JsonCompareMode.STRICT));

        assertThat(demoRows()).isEqualTo(36);
        assertThat(adjustments.count()).isEqualTo(36);

        mvc.perform(get("/api/adjustments").param("month", "2027-01").session(demoSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].amount").value("155.54"))
                .andExpect(jsonPath("$[0].type").value("EXPENSE"))
                .andExpect(jsonPath("$[0].planned").value(true))
                .andExpect(jsonPath("$[0].repeat.kind").value("MONTHLY_DAYS"))
                .andExpect(jsonPath("$[0].repeat.monthDays[0]").value("15"))
                .andExpect(jsonPath("$[0].repeat.endDate").value("2029-12-15"));

        mvc.perform(get("/api/adjustments").param("month", "2027-01").session(testSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));
    }

    static Stream<Arguments> refusals() {
        return Stream.of(
                Arguments.of(body("\"description\":\"Car\""), "Enter a first payment date"),
                Arguments.of(body("\"firstPaymentDate\":\"2027-02-30\""), "Enter a first payment date"),
                Arguments.of(body("\"firstPaymentDate\":\"2027-01-30\""), LoanPaymentSchedule.DAY_MESSAGE),
                Arguments.of("{\"loanAmount\":\"5000.00\",\"termMonths\":1.5,\"interestRate\":\"7.5\","
                        + "\"firstPaymentDate\":\"2027-01-15\"}", LoanEstimateService.TERM_MESSAGE),
                Arguments.of(body("\"firstPaymentDate\":\"2027-01-15\",\"description\":\"" + "x".repeat(101) + "\""),
                        "Description can be at most 100 characters"));
    }

    @ParameterizedTest
    @MethodSource("refusals")
    void refusedWith400(String json, String message) throws Exception {
        for (String url : new String[]{"/api/loan-payments/check", "/api/loan-payments"}) {
            mvc.perform(post(url).with(csrf()).session(demoSession)
                            .contentType(MediaType.APPLICATION_JSON).content(json))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.message").value(message));
        }
        assertThat(adjustments.count()).isZero();
        assertThat(series.count()).isZero();
    }

    @Test
    void loggedOutIs401() throws Exception {
        for (String url : new String[]{"/api/loan-payments/check", "/api/loan-payments"}) {
            mvc.perform(post(url).with(csrf()).contentType(MediaType.APPLICATION_JSON).content(GOOD_BODY))
                    .andExpect(status().isUnauthorized());
        }
        assertThat(adjustments.count()).isZero();
    }
}
