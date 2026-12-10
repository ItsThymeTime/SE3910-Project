package com.mockbank.budget;

import com.mockbank.budget.domain.User;
import com.mockbank.budget.repository.BalanceAdjustmentRepository;
import com.mockbank.budget.repository.RecurringSeriesRepository;
import com.mockbank.budget.repository.SavingsGoalRepository;
import com.mockbank.budget.repository.UserRepository;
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
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import java.util.stream.Stream;

import static com.mockbank.budget.TestData.login;
import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * POST /api/adjustments with a "repeat", through real HTTP requests.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(FixedClockConfig.class)
class RepeatSaveApiTest {

    private static final String ENTRY = "{\"date\":\"2026-12-04\",\"amount\":\"10\",\"type\":\"EXPENSE\","
            + "\"planned\":true,\"description\":\"Pay\",\"repeat\":%s}";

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

    @BeforeEach
    void setUp() throws Exception {
        goals.deleteAll(); // goals reference users
        adjustments.deleteAll();
        series.deleteAll(); // series reference users
        users.deleteAll();
        users.save(new User("demouser", "{noop}password123", "Demo", "User"));
        demoSession = login(mvc, "demouser", "password123");
    }

    private ResultActions postBody(String json) throws Exception {
        return mvc.perform(post("/api/adjustments").with(csrf()).session(demoSession)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json));
    }

    private ResultActions postRepeat(String repeatJson) throws Exception {
        return postBody(ENTRY.formatted(repeatJson));
    }

    @Test
    void repeatSavesTheSeriesAndReportsTheCount() throws Exception {
        postRepeat("{\"kind\":\"EVERY_N_WEEKS\",\"intervalWeeks\":2,\"ends\":\"ON_DATE\",\"endDate\":\"2027-01-01\"}")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.date").value("2026-12-04"))
                .andExpect(jsonPath("$.planned").value(true))
                .andExpect(jsonPath("$.repeatCount").value(3)); // 12-04, 12-18 and 01-01

        assertThat(adjustments.count()).isEqualTo(3);
        assertThat(series.count()).isEqualTo(1);
    }

    @Test
    void singleEntryHasNullRepeatCount() throws Exception {
        postBody("{\"date\":\"2026-12-05\",\"amount\":\"5\",\"type\":\"INCOME\",\"planned\":false}")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.repeatCount").value(nullValue()));
    }

    @Test
    void extraFieldsIgnored() throws Exception {
        postRepeat("{\"kind\":\"MONTHLY_DAYS\",\"intervalWeeks\":99,\"monthDays\":[\"1\",\"LAST\"],"
                + "\"weekday\":\"FRIDAY\",\"ends\":\"ON_DATE\",\"endDate\":\"2027-01-31\"}")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.repeatCount").value(3)); // 12-31, 01-01, 01-31
    }

    @Test
    void endDateIsIgnoredWhenItNeverEnds() throws Exception {
        postRepeat("{\"kind\":\"EVERY_N_WEEKS\",\"intervalWeeks\":52,\"ends\":\"NEVER\",\"endDate\":\"2020-01-01\"}")
                .andExpect(status().isCreated());
    }

    static Stream<Arguments> badRepeats() {
        return Stream.of(
                Arguments.of("{}", "Choose how it repeats"),
                Arguments.of("{\"kind\":\"DAILY\"}", "Choose how it repeats"),
                Arguments.of("{\"kind\":\"EVERY_N_WEEKS\",\"ends\":\"NEVER\"}", "Repeat every 1 to 52 weeks"),
                Arguments.of("{\"kind\":\"EVERY_N_WEEKS\",\"intervalWeeks\":0,\"ends\":\"NEVER\"}", "Repeat every 1 to 52 weeks"),
                Arguments.of("{\"kind\":\"EVERY_N_WEEKS\",\"intervalWeeks\":53,\"ends\":\"NEVER\"}", "Repeat every 1 to 52 weeks"),
                Arguments.of("{\"kind\":\"EVERY_N_WEEKS\",\"intervalWeeks\":\"abc\",\"ends\":\"NEVER\"}", "Repeat every 1 to 52 weeks"),
                Arguments.of("{\"kind\":\"MONTHLY_DAYS\",\"ends\":\"NEVER\"}", "Choose at least one day"),
                Arguments.of("{\"kind\":\"MONTHLY_DAYS\",\"monthDays\":[],\"ends\":\"NEVER\"}", "Choose at least one day"),
                Arguments.of("{\"kind\":\"MONTHLY_DAYS\",\"monthDays\":[\"32\"],\"ends\":\"NEVER\"}", "Choose at least one day"),
                Arguments.of("{\"kind\":\"MONTHLY_DAYS\",\"monthDays\":[\"0\"],\"ends\":\"NEVER\"}", "Choose at least one day"),
                Arguments.of("{\"kind\":\"MONTHLY_DAYS\",\"monthDays\":[\"x\"],\"ends\":\"NEVER\"}", "Choose at least one day"),
                Arguments.of("{\"kind\":\"MONTHLY_WEEKDAYS\",\"weekOrdinals\":[\"1\"],\"ends\":\"NEVER\"}", "Choose a weekday"),
                Arguments.of("{\"kind\":\"MONTHLY_WEEKDAYS\",\"weekday\":\"FRIDAY\",\"ends\":\"NEVER\"}", "Choose at least one week"),
                Arguments.of("{\"kind\":\"MONTHLY_WEEKDAYS\",\"weekday\":\"FRIDAY\",\"weekOrdinals\":[\"5\"],\"ends\":\"NEVER\"}", "Choose at least one week"),
                Arguments.of("{\"kind\":\"EVERY_N_WEEKS\",\"intervalWeeks\":1}", "Choose when it ends"),
                Arguments.of("{\"kind\":\"EVERY_N_WEEKS\",\"intervalWeeks\":1,\"ends\":\"SOMETIME\"}", "Choose when it ends"),
                Arguments.of("{\"kind\":\"EVERY_N_WEEKS\",\"intervalWeeks\":1,\"ends\":\"ON_DATE\"}", "Enter an end date"),
                Arguments.of("{\"kind\":\"EVERY_N_WEEKS\",\"intervalWeeks\":1,\"ends\":\"ON_DATE\",\"endDate\":\"abc\"}", "Enter an end date"),
                Arguments.of("{\"kind\":\"EVERY_N_WEEKS\",\"intervalWeeks\":1,\"ends\":\"ON_DATE\",\"endDate\":\"2026-12-03\"}",
                        "The end date can't be before the start date"),
                Arguments.of("{\"kind\":\"EVERY_N_WEEKS\",\"intervalWeeks\":1,\"ends\":\"ON_DATE\",\"endDate\":\"2101-01-01\"}",
                        "Enter a date between 2000 and 2100"));
    }

    @ParameterizedTest
    @MethodSource("badRepeats")
    void rejectsBadRepeats(String repeatJson, String message) throws Exception {
        postRepeat(repeatJson)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value(message));
        assertThat(adjustments.count()).isZero();
        assertThat(series.count()).isZero();
    }

    @Test
    void unplannedRepeatIs400() throws Exception {
        postBody("{\"date\":\"2026-12-04\",\"amount\":\"10\",\"type\":\"EXPENSE\",\"planned\":false,"
                + "\"repeat\":{\"kind\":\"EVERY_N_WEEKS\",\"intervalWeeks\":1,\"ends\":\"NEVER\"}}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Repeats are always planned"));
    }

    @Test
    void repeatWithNoDatesIs400() throws Exception {
        postRepeat("{\"kind\":\"MONTHLY_DAYS\",\"monthDays\":[\"1\"],\"ends\":\"ON_DATE\",\"endDate\":\"2026-12-10\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("This repeat has no dates before its end date"));
    }
}
