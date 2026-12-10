package com.mockbank.budget;

import com.mockbank.budget.domain.AdjustmentType;
import com.mockbank.budget.domain.BalanceAdjustment;
import com.mockbank.budget.domain.User;
import com.mockbank.budget.repository.BalanceAdjustmentRepository;
import com.mockbank.budget.repository.RecurringSeriesRepository;
import com.mockbank.budget.repository.SavingsGoalRepository;
import com.mockbank.budget.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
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
import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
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

    @Autowired
    private RecurringSeriesRepository series;

    @Autowired
    private SavingsGoalRepository goals;

    private MockHttpSession testSession;
    private MockHttpSession demoSession;

    @BeforeEach
    void setUp() throws Exception {
        goals.deleteAll(); // goals reference users
        adjustments.deleteAll();
        series.deleteAll(); // series reference users
        users.deleteAll();
        users.save(new User("testuser", "{noop}password123", "Test", "User"));
        User demo = users.save(new User("demouser", "{noop}password123", "Demo", "User"));
        BalanceAdjustment start = new BalanceAdjustment(demo, LocalDate.parse("2026-12-01"),
                new BigDecimal("1500.00"), INCOME, false, "Starting balance");
        start.markStartingBalance();
        adjustments.save(start);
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
    void monthShowsRepeat() throws Exception {
        mvc.perform(post("/api/adjustments").with(csrf()).session(testSession)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"date\":\"2026-12-10\",\"amount\":\"10\",\"type\":\"EXPENSE\",\"planned\":true,"
                                + "\"repeat\":{\"kind\":\"MONTHLY_WEEKDAYS\",\"weekday\":\"FRIDAY\","
                                + "\"weekOrdinals\":[\"1\"],\"ends\":\"NEVER\"}}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.repeat.kind").value("MONTHLY_WEEKDAYS"));

        mvc.perform(get("/api/adjustments").param("month", "2027-01").session(testSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].startingBalance").value(false))
                .andExpect(jsonPath("$[0].repeat.kind").value("MONTHLY_WEEKDAYS"))
                .andExpect(jsonPath("$[0].repeat.weekday").value("FRIDAY"))
                .andExpect(jsonPath("$[0].repeat.weekOrdinals[0]").value("1"))
                .andExpect(jsonPath("$[0].repeat.endDate").value(nullValue()))
                .andExpect(jsonPath("$[0].repeat.scheduledDate").value("2027-01-01"));
    }

    @Test
    void singleHasNullRepeatAndFlag() throws Exception {
        mvc.perform(get("/api/adjustments").param("month", "2026-12").session(demoSession))
                .andExpect(jsonPath("$[0].startingBalance").value(true))
                .andExpect(jsonPath("$[0].repeat").value(nullValue()))
                .andExpect(jsonPath("$[1].startingBalance").value(false));
    }

    @Test
    void monthListHasNoRepeatCount() throws Exception {
        mvc.perform(get("/api/adjustments").param("month", "2026-12").session(demoSession))
                .andExpect(jsonPath("$[0].repeatCount").doesNotExist());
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
                .andExpect(jsonPath("$.hasAdjustments").value(true))
                .andExpect(jsonPath("$.savingsGoal").value(nullValue()));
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

    // ----- POST /api/adjustments: add an income or expense -----

    private ResultActions postAdjustment(MockHttpSession session, String json) throws Exception {
        return mvc.perform(post("/api/adjustments").with(csrf()).session(session)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json));
    }

    @Test
    void addAdjustmentSavesForTheSessionUser() throws Exception {
        postAdjustment(testSession, "{\"date\":\"2026-12-05\",\"amount\":\"950\",\"type\":\"EXPENSE\",\"planned\":true,"
                        + "\"description\":\"  Rent  \",\"username\":\"demouser\",\"userId\":1}")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").exists())
                .andExpect(jsonPath("$.date").value("2026-12-05"))
                .andExpect(jsonPath("$.amount").value("950.00"))
                .andExpect(jsonPath("$.type").value("EXPENSE"))
                .andExpect(jsonPath("$.planned").value(true))
                .andExpect(jsonPath("$.description").value("Rent"));
        mvc.perform(get("/api/adjustments").param("month", "2026-12").session(testSession))
                .andExpect(jsonPath("$.length()").value(1));
        mvc.perform(get("/api/adjustments").param("month", "2026-12").session(demoSession))
                .andExpect(jsonPath("$.length()").value(2)); // demouser untouched
    }

    @Test
    void blankDescriptionIsStoredAsNull() throws Exception {
        postAdjustment(testSession, "{\"date\":\"2026-12-05\",\"amount\":\"5\",\"type\":\"INCOME\",\"planned\":false,\"description\":\"   \"}")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.description").value(nullValue()));
    }

    @Test
    void descriptionOfExactly100CharactersIsAccepted() throws Exception {
        postAdjustment(testSession, "{\"date\":\"2026-12-05\",\"amount\":\"5\",\"type\":\"INCOME\",\"planned\":false,"
                        + "\"description\":\" " + "a".repeat(100) + " \"}")
                .andExpect(status().isCreated());
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
        "{\"date\":\"2026-12-05\",\"type\":\"INCOME\",\"planned\":true}|Amount must be more than $0.00",
        "{\"date\":\"2026-12-05\",\"amount\":\"0\",\"type\":\"INCOME\",\"planned\":true}|Amount must be more than $0.00",
        "{\"date\":\"2026-12-05\",\"amount\":\"-5\",\"type\":\"INCOME\",\"planned\":true}|Amount must be more than $0.00",
        "{\"date\":\"2026-12-05\",\"amount\":\"1.234\",\"type\":\"INCOME\",\"planned\":true}|Use at most 2 decimal places",
        "{\"date\":\"2026-12-05\",\"amount\":\"10000000000.00\",\"type\":\"INCOME\",\"planned\":true}|Amount is too large",
        "{\"amount\":\"5\",\"type\":\"INCOME\",\"planned\":true}|Enter a date",
        "{\"date\":\"1999-12-31\",\"amount\":\"5\",\"type\":\"INCOME\",\"planned\":true}|Enter a date between 2000 and 2100",
        "{\"date\":\"2101-01-01\",\"amount\":\"5\",\"type\":\"INCOME\",\"planned\":true}|Enter a date between 2000 and 2100",
        "{\"date\":\"2026-12-05\",\"amount\":\"5\",\"planned\":true}|Choose Income or Expense",
        "{\"date\":\"2026-12-05\",\"amount\":\"5\",\"type\":\"INCOME\"}|Choose Planned or Unplanned",
    })
    void rejectsBadEntries(String json, String message) throws Exception {
        postAdjustment(testSession, json)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value(message));
    }

    @Test
    void rejectsDescriptionOver100Characters() throws Exception {
        postAdjustment(testSession, "{\"date\":\"2026-12-05\",\"amount\":\"5\",\"type\":\"INCOME\",\"planned\":true,"
                        + "\"description\":\"" + "a".repeat(101) + "\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Description can be at most 100 characters"));
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
        "{\"date\":\"2026-13-45\",\"amount\":\"5\",\"type\":\"INCOME\",\"planned\":true}|Enter a date",
        "{\"date\":\"2026-12-05\",\"amount\":\"5\",\"type\":\"SAVINGS\",\"planned\":true}|Choose Income or Expense",
        "{\"date\":\"2026-12-05\",\"amount\":\"5\",\"type\":\"INCOME\",\"planned\":\"maybe\"}|Choose Planned or Unplanned",
        "{\"date\":\"2026-12-05\",\"amount\":\"abc\",\"type\":\"INCOME\",\"planned\":true}|Amount must be a number",
        "not json|Request body is not valid",
    })
    void unreadableFieldsGetTheirOwnMessage(String body, String message) throws Exception {
        postAdjustment(testSession, body)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value(message));
    }

    @Test
    void futureEntryDoesNotChangeBalanceButTodaysDoes() throws Exception {
        postAdjustment(testSession, "{\"date\":\"2026-12-09\",\"amount\":\"100\",\"type\":\"INCOME\",\"planned\":true}")
                .andExpect(status().isCreated());
        mvc.perform(get("/api/me").session(testSession))
                .andExpect(jsonPath("$.balance").value("0.00"))
                .andExpect(jsonPath("$.hasAdjustments").value(true));
        postAdjustment(testSession, "{\"date\":\"2026-12-08\",\"amount\":\"40\",\"type\":\"EXPENSE\",\"planned\":false}")
                .andExpect(status().isCreated());
        mvc.perform(get("/api/me").session(testSession))
                .andExpect(jsonPath("$.balance").value("-40.00"));
    }

    @Test
    void addAdjustmentWithoutSessionIs401() throws Exception {
        mvc.perform(post("/api/adjustments").with(csrf()).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"date\":\"2026-12-05\",\"amount\":\"5\",\"type\":\"INCOME\",\"planned\":true}"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void addAdjustmentWithoutCsrfIs403() throws Exception {
        mvc.perform(post("/api/adjustments").session(testSession).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"date\":\"2026-12-05\",\"amount\":\"5\",\"type\":\"INCOME\",\"planned\":true}"))
                .andExpect(status().isForbidden());
    }

    // ----- DELETE /api/adjustments/{id}: delete one of your own entries -----

    private ResultActions deleteAdjustment(MockHttpSession session, String id) throws Exception {
        return mvc.perform(delete("/api/adjustments/" + id).with(csrf()).session(session));
    }

    private String idOf(String description) {
        return adjustments.findAll().stream()
                .filter(a -> description.equals(a.getDescription()))
                .findFirst()
                .orElseThrow()
                .getId()
                .toString();
    }

    @Test
    void deleteOwnEntryRemovesItAndUpdatesBalance() throws Exception {
        deleteAdjustment(demoSession, idOf("Rent")).andExpect(status().isNoContent());
        mvc.perform(get("/api/adjustments").param("month", "2026-12").session(demoSession))
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].description").value("Starting balance"));
        mvc.perform(get("/api/me").session(demoSession)).andExpect(jsonPath("$.balance").value("1505.00"));
    }

    @Test
    void deleteFutureEntryLeavesBalance() throws Exception {
        deleteAdjustment(demoSession, idOf("Next month")).andExpect(status().isNoContent());
        mvc.perform(get("/api/adjustments").param("month", "2027-01").session(demoSession))
                .andExpect(jsonPath("$.length()").value(0));
        mvc.perform(get("/api/me").session(demoSession)).andExpect(jsonPath("$.balance").value("555.00"));
    }

    @Test
    void deleteAnotherUsersEntryIs404AndKeepsIt() throws Exception {
        String rentId = idOf("Rent");
        deleteAdjustment(testSession, rentId)
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.message").value("This entry no longer exists"));
        assertThat(adjustments.findById(Long.valueOf(rentId))).isPresent();
    }

    @Test
    void deleteMissingEntryIs404() throws Exception {
        deleteAdjustment(demoSession, "999999")
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.message").value("This entry no longer exists"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"abc", "99999999999999999999"})
    void badIdIs400(String id) throws Exception {
        deleteAdjustment(demoSession, id)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Request is not valid"));
    }

    @Test
    void deletingLastEntryReportsNoAdjustments() throws Exception {
        postAdjustment(testSession, "{\"date\":\"2026-12-05\",\"amount\":\"5\",\"type\":\"INCOME\",\"planned\":true,\"description\":\"Only\"}")
                .andExpect(status().isCreated());
        deleteAdjustment(testSession, idOf("Only")).andExpect(status().isNoContent());
        mvc.perform(get("/api/me").session(testSession))
                .andExpect(jsonPath("$.hasAdjustments").value(false))
                .andExpect(jsonPath("$.balance").value("0.00"));
    }

    @Test
    void deleteWithoutSessionIs401() throws Exception {
        mvc.perform(delete("/api/adjustments/" + idOf("Rent")).with(csrf())).andExpect(status().isUnauthorized());
    }

    @Test
    void deleteWithoutCsrfIs403AndKeepsIt() throws Exception {
        String rentId = idOf("Rent");
        mvc.perform(delete("/api/adjustments/" + rentId).session(demoSession)).andExpect(status().isForbidden());
        assertThat(adjustments.findById(Long.valueOf(rentId))).isPresent();
    }

    // ----- DELETE with a scope -----

    private void postWeekly(MockHttpSession session) throws Exception {
        mvc.perform(post("/api/adjustments").with(csrf()).session(session).contentType(MediaType.APPLICATION_JSON)
                .content("{\"date\":\"2026-12-01\",\"amount\":\"10\",\"type\":\"EXPENSE\",\"description\":\"Weekly\","
                        + "\"planned\":true,\"repeat\":{\"kind\":\"EVERY_N_WEEKS\",\"intervalWeeks\":1,"
                        + "\"ends\":\"ON_DATE\",\"endDate\":\"2027-01-26\"}}"))
                .andExpect(status().isCreated());
    }

    private String copyId(String date) {
        return adjustments.findAll().stream()
                .filter(a -> a.getSeries() != null && LocalDate.parse(date).equals(a.getScheduledDate()))
                .findFirst().orElseThrow().getId().toString();
    }

    @Test
    void deleteFutureKeepsEarlierCopiesAndEndsSeries() throws Exception {
        postWeekly(testSession);
        Long seriesId = series.findAll().get(0).getId();

        mvc.perform(delete("/api/adjustments/" + copyId("2026-12-15") + "?scope=FUTURE")
                        .with(csrf()).session(testSession))
                .andExpect(status().isNoContent());

        assertThat(adjustments.findAll().stream().filter(a -> a.getSeries() != null)).hasSize(2);
        assertThat(series.findById(seriesId).orElseThrow().getEndDate()).isEqualTo(LocalDate.parse("2026-12-14"));
    }

    @Test
    void deleteOneKeepsSeries() throws Exception {
        postWeekly(testSession);
        long before = adjustments.count();

        mvc.perform(delete("/api/adjustments/" + copyId("2026-12-15") + "?scope=ONE")
                        .with(csrf()).session(testSession))
                .andExpect(status().isNoContent());

        assertThat(adjustments.count()).isEqualTo(before - 1);
        assertThat(series.count()).isEqualTo(1);
    }

    @Test
    void unknownScope400() throws Exception {
        postWeekly(testSession);
        long before = adjustments.count();

        mvc.perform(delete("/api/adjustments/" + copyId("2026-12-15") + "?scope=ALL")
                        .with(csrf()).session(testSession))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Unknown delete choice"));

        assertThat(adjustments.count()).isEqualTo(before);
    }

    @Test
    void otherUsersIdFuture404() throws Exception {
        postWeekly(testSession);
        long adjustmentsBefore = adjustments.count();
        long seriesBefore = series.count();
        String id = copyId("2026-12-15");

        mvc.perform(delete("/api/adjustments/" + id + "?scope=FUTURE").with(csrf()).session(demoSession))
                .andExpect(status().isNotFound());

        assertThat(adjustments.count()).isEqualTo(adjustmentsBefore);
        assertThat(series.count()).isEqualTo(seriesBefore);
    }
}
