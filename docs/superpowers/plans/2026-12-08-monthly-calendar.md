# Monthly Calendar View Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** After login, users land on a Monthly Calendar page (calendar in the left 2/3, welcome + calculated balance in the right 1/3) backed by a new `balance_adjustments` table and Spring Security sessions, with a skippable starting-balance pop-up for new users.

**Architecture:** The backend gains Spring Security (session cookie + SPA-style CSRF cookie), a `balance_adjustments` entity, and a balance calculated by one SUM query. The frontend talks to the backend through Create React App's dev proxy (same origin) via one `apiClient`, and the calendar is our own React grid built from small, tested date helpers.

**Tech Stack:** Java 17 / Spring Boot 3.5.16 (Spring Security 6.5.11, Spring Data JPA, H2 for tests), MySQL `budget_app`, React 19 via Create React App 5, Jest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-08-monthly-calendar-design.md` (read it first; this plan implements it).

## Global Constraints

- Package `com.mockbank.budget`, layered: `controller/`, `domain/`, `repository/`, `service/`, plus new `config/`.
- Passwords are plain text with the `{noop}` prefix (e.g. `{noop}password123`); checked by `PasswordEncoderFactories.createDelegatingPasswordEncoder()`.
- No endpoint accepts a user id or username for reading data; the user always comes from the session (`Principal.getName()`).
- Every `/api/**` route except `POST /api/login` requires a session; unauthenticated → `401` with JSON `{"message": "Not logged in"}`.
- CSRF stays on: token in readable cookie `XSRF-TOKEN`, sent back in header `X-XSRF-TOKEN` on non-GET requests.
- Money travels as decimal strings with 2 places (`"1663.60"`); stored as `DECIMAL(12,2)`, always positive; direction from `type` (`INCOME` / `EXPENSE`).
- Balance = sum of the user's adjustments dated **today or earlier** (income +, expense −), today from an injected `java.time.Clock`.
- Colours: logo green `#006648` (buttons, today outline), panel tint `#ebf3ee`, divider `#c9ddd1`, income marker `#2e8b57`, expense marker `#c0392b`. Filled marker = planned, hollow ring = unplanned.
- Breakpoint 768px: below it the calendar page stacks **panel first**, calendar below.
- Run backend tests with `backend\mvnw.cmd -B test` (from `backend/`), frontend tests with `$env:CI='true'; npm test` (from `frontend/`).
- Commits: the user commits their own work. At each "Commit" step, stage the files and **ask the user before running `git commit`**.
- Stay within the README; no stretch goals.

## Review Focus

1. **Logging in again right after logging out.** Logout clears the CSRF cookie, so the next login POST would have no token. Expected: login works. Pinned by the `apiClient` test "fetches a CSRF token first when the cookie is missing" (Task 5) and the end-to-end check (Task 11).
2. **Date keys in US time zones.** `new Date('2026-12-01')` is UTC midnight, which is Nov 30 in Missouri. Expected: Dec 1 shows as Dec 1. Pinned by `calendarDates` tests that parse keys as local dates (Task 6).
3. **Odd starting-balance input** (`"1,500"`, `"$1500"`, `"1500.555"`, `"0"`, `"-5"`, `"abc"`, empty). Expected: commas and a leading `$` are accepted. Everything else gets a clear message and **no request is sent**. Pinned by `parseAmountInput` tests (Task 6) and the dialog test (Task 9).
4. **Double-clicking Save on the starting balance.** Expected: one adjustment is created. Pinned by the dialog test "disables Save while saving" (Task 9) and the backend 409 test (Task 4).
5. **Session expires while the page is open.** Expected: the app returns to the login page instead of showing a broken page. Pinned by the `App` test "returns to login when a call answers 401" (Task 10).

---

## File Structure

**Backend (`backend/`)**

| File | Responsibility |
|---|---|
| `database/setup.sql` (modify) | Fresh install: schema for `users` (with names) + `balance_adjustments`, and `testuser` |
| `database/migrations/001-names-and-adjustments.sql` (create) | Upgrade an existing database in place |
| `database/seed-demo-data.sql` (create) | `demouser` + sample adjustments in the current month |
| `pom.xml` (modify) | add `spring-boot-starter-security`, `spring-security-test` |
| `src/main/resources/application.properties` (modify) | remove `app.cors.allowed-origins` |
| `domain/User.java` (modify) | add `firstName`, `lastName` |
| `domain/AdjustmentType.java` (create) | `INCOME`, `EXPENSE` |
| `domain/BalanceAdjustment.java` (create) | entity for `balance_adjustments` |
| `repository/BalanceAdjustmentRepository.java` (create) | month query, exists check, balance sum |
| `service/BalanceService.java` (create) | balance rule, month listing, starting balance |
| `service/StartingBalanceAlreadySetException.java` (create) | → 409 |
| `service/AccountService.java` + `service/AccountSummary.java` (create) | the `/api/me` payload |
| `service/AppUserDetailsService.java` (create) | loads users for Spring Security |
| `service/AuthService.java` (delete) | replaced by Spring Security |
| `config/SecurityConfig.java`, `config/CsrfCookieFilter.java`, `config/SpaCsrfTokenRequestHandler.java`, `config/TimeConfig.java` (create) | security + clock |
| `controller/AuthController.java` (rewrite), `controller/MeController.java`, `controller/AdjustmentController.java`, `controller/AdjustmentResponse.java`, `controller/StartingBalanceRequest.java`, `controller/ErrorResponse.java`, `controller/ApiExceptionHandler.java` (create) | HTTP layer |
| `src/test/.../FixedClockConfig.java`, `TestData.java` (create) | fixed "today" 2026-12-08 and helpers |
| `src/test/.../AuthApiTest.java` (replaces `AuthControllerTest.java`), `BalanceServiceTest.java`, `AdjustmentApiTest.java` (create) | tests |

**Frontend (`frontend/`)**

| File | Responsibility |
|---|---|
| `package.json` (modify) | `"proxy": "http://localhost:8080"` |
| `src/services/apiClient.js` (create) | fetch wrapper, JSON, CSRF header, `ApiError` |
| `src/services/authService.js` (rewrite) | `login`, `logout`, `getMe` |
| `src/services/adjustmentService.js` (create) | `getMonth`, `saveStartingBalance` |
| `src/utils/calendarDates.js` (create) | pure date/money/marker helpers |
| `src/components/Marker.js` + `Marker.css` (create) | one dot or ring |
| `src/components/CalendarGrid.js` + `CalendarGrid.css` (create) | month grid + legend |
| `src/components/Modal.js` + `Modal.css` (create) | shared pop-up shell |
| `src/components/DayDetailsDialog.js` (create) | a day's adjustments |
| `src/components/StartingBalanceDialog.js` (create) | starting-balance prompt |
| `src/pages/MonthlyCalendar/MonthlyCalendarPage.js` + `.css` (create) | the main page |
| `src/pages/Login/LoginPage.js` (modify) | `onLoginSuccess(me)` |
| `src/App.js` (rewrite), `src/App.test.js` (rewrite) | session-driven routing |
| `src/pages/Welcome/` (delete) | replaced |

---

### Task 1: Database scripts, entities and repository

**Files:**
- Modify: `backend/database/setup.sql`, `backend/src/main/java/com/mockbank/budget/domain/User.java`
- Create: `backend/database/migrations/001-names-and-adjustments.sql`, `backend/database/seed-demo-data.sql`, `domain/AdjustmentType.java`, `domain/BalanceAdjustment.java`, `repository/BalanceAdjustmentRepository.java`
- Test: `backend/src/test/java/com/mockbank/budget/BalanceAdjustmentRepositoryTest.java`

**Interfaces:**
- Produces:
  - `User(String username, String password, String firstName, String lastName)`; getters `getId()`, `getUsername()`, `getPassword()`, `getFirstName()`, `getLastName()`.
  - `enum AdjustmentType { INCOME, EXPENSE }`
  - `BalanceAdjustment(User user, LocalDate adjustmentDate, BigDecimal amount, AdjustmentType type, boolean planned, String description)`; getters `getId()`, `getUser()`, `getAdjustmentDate()`, `getAmount()`, `getType()`, `isPlanned()`, `getDescription()`.
  - `BalanceAdjustmentRepository extends JpaRepository<BalanceAdjustment, Long>`:
    - `List<BalanceAdjustment> findByUserIdAndAdjustmentDateBetweenOrderByAdjustmentDateAscIdAsc(Long userId, LocalDate start, LocalDate end)`
    - `boolean existsByUserId(Long userId)`
    - `BigDecimal balanceAsOf(Long userId, LocalDate asOf)`: returns `null` when there are no rows.

- [ ] **Step 1: Write the SQL scripts**

`setup.sql` (fresh install): `CREATE DATABASE IF NOT EXISTS budget_app; USE budget_app;`, then `users` with `first_name VARCHAR(50) NOT NULL`, `last_name VARCHAR(50) NOT NULL` added. Then `balance_adjustments` exactly as the spec's table: `user_id` FK `ON DELETE CASCADE`, `amount DECIMAL(12,2) NOT NULL CHECK (amount > 0)`, `type VARCHAR(10) NOT NULL`, `planned BOOLEAN NOT NULL`, `description VARCHAR(100) NULL`, index `idx_adjustments_user_date (user_id, adjustment_date)`. Finally `INSERT IGNORE` `testuser` / `{noop}password123` / `Test` / `User`. Keep the header comment with the PowerShell and cmd run commands.

`migrations/001-names-and-adjustments.sql` (existing database, run once):
```sql
USE budget_app;
ALTER TABLE users
    ADD COLUMN first_name VARCHAR(50) NOT NULL DEFAULT '',
    ADD COLUMN last_name  VARCHAR(50) NOT NULL DEFAULT '';
UPDATE users SET first_name = 'Test', last_name = 'User' WHERE username = 'testuser';
ALTER TABLE users ALTER COLUMN first_name DROP DEFAULT, ALTER COLUMN last_name DROP DEFAULT;
UPDATE users SET password = CONCAT('{noop}', password) WHERE password NOT LIKE '{%}%';
-- then the same CREATE TABLE IF NOT EXISTS balance_adjustments ... as setup.sql
```

`seed-demo-data.sql` (run after either script): `INSERT IGNORE` `demouser` / `{noop}password123` / `Demo` / `User`. Then insert all sample rows in **one** `INSERT ... SELECT` from a `UNION ALL` derived table, joined to `users` on `username = 'demouser'` and guarded by `WHERE NOT EXISTS (SELECT 1 FROM balance_adjustments b WHERE b.user_id = u.id)`, so re-running adds nothing. Dates are `DATE_FORMAT(CURDATE(), '%Y-%m-01') + INTERVAL n DAY`. Rows (n, description, amount, type, planned): (0, 'Starting balance', 1500.00, INCOME, false), (0, 'Rent', 950.00, EXPENSE, true), (4, 'Paycheck', 1200.00, INCOME, true), (7, 'Groceries', 86.40, EXPENSE, false), (14, 'Car payment', 320.00, EXPENSE, true), (18, 'Paycheck', 1200.00, INCOME, true), (23, 'Holiday gifts', 200.00, EXPENSE, true).

- [ ] **Step 2: Write the failing repository test** (`@DataJpaTest`, uses H2 from `src/test/resources/application.properties`)

```java
@DataJpaTest
class BalanceAdjustmentRepositoryTest {
    @Autowired UserRepository users;
    @Autowired BalanceAdjustmentRepository adjustments;
    User alice, bob;

    @BeforeEach void setUp() {
        alice = users.save(new User("alice", "{noop}pw", "Alice", "Smith"));
        bob   = users.save(new User("bob",   "{noop}pw", "Bob", "Jones"));
    }
    BalanceAdjustment add(User u, String date, String amount, AdjustmentType t, boolean planned) {
        return adjustments.save(new BalanceAdjustment(u, LocalDate.parse(date), new BigDecimal(amount), t, planned, "x"));
    }

    @Test void balanceAsOfIsNullWithNoAdjustments() {
        assertThat(adjustments.balanceAsOf(alice.getId(), LocalDate.parse("2026-12-08"))).isNull();
    }
    @Test void balanceAddsIncomeSubtractsExpenseAndIncludesToday() {
        add(alice, "2026-12-01", "1500.00", INCOME, false);
        add(alice, "2026-12-01", "950.00", EXPENSE, true);
        add(alice, "2026-12-08", "86.40", EXPENSE, false);   // today counts
        add(alice, "2026-12-09", "1200.00", INCOME, true);   // future: excluded
        add(bob,   "2026-12-01", "99999.00", INCOME, false); // other user: excluded
        assertThat(adjustments.balanceAsOf(alice.getId(), LocalDate.parse("2026-12-08")))
            .isEqualByComparingTo("463.60");
    }
    @Test void monthQueryIncludesFirstAndLastDayOnlyForThatUserInDateOrder() {
        add(alice, "2026-12-31", "5.00", EXPENSE, true);
        add(alice, "2026-12-01", "7.00", INCOME, false);
        add(alice, "2026-11-30", "1.00", INCOME, false);  // previous month
        add(alice, "2027-01-01", "1.00", INCOME, false);  // next month
        add(bob,   "2026-12-15", "1.00", INCOME, false);  // other user
        var result = adjustments.findByUserIdAndAdjustmentDateBetweenOrderByAdjustmentDateAscIdAsc(
            alice.getId(), LocalDate.parse("2026-12-01"), LocalDate.parse("2026-12-31"));
        assertThat(result).extracting(a -> a.getAdjustmentDate().toString())
            .containsExactly("2026-12-01", "2026-12-31");
    }
    @Test void existsByUserId() {
        assertThat(adjustments.existsByUserId(alice.getId())).isFalse();
        add(alice, "2026-12-01", "1.00", INCOME, false);
        assertThat(adjustments.existsByUserId(alice.getId())).isTrue();
        assertThat(adjustments.existsByUserId(bob.getId())).isFalse();
    }
}
```

- [ ] **Step 3: Run it to verify it fails**

Run: `backend\mvnw.cmd -B test -Dtest=BalanceAdjustmentRepositoryTest`
Expected: compilation FAIL (`BalanceAdjustment`, `AdjustmentType`, 4-arg `User` constructor don't exist).

- [ ] **Step 4: Implement the entities and repository**

- `User`: add `@Column(name = "first_name", nullable = false, length = 50) firstName` and the same for `lastName`. Replace the 2-arg constructor with the 4-arg one.
- `BalanceAdjustment`: `@Entity @Table(name = "balance_adjustments")`, `@ManyToOne(fetch = LAZY, optional = false) @JoinColumn(name = "user_id") User user`, `@Column(name = "adjustment_date", nullable = false) LocalDate`, `@Column(nullable = false, precision = 12, scale = 2) BigDecimal amount`, `boolean planned` (`nullable = false`), `@Column(length = 100) description`.
- The enum field **must** be annotated `@Enumerated(EnumType.STRING) @JdbcTypeCode(SqlTypes.VARCHAR) @Column(nullable = false, length = 10)`. Without `@JdbcTypeCode`, Hibernate's MySQL dialect expects a native `ENUM` column and `ddl-auto=validate` fails against our `VARCHAR(10)`.
- Balance query (unary minus is valid JPQL):
```java
@Query("select sum(case when a.type = com.mockbank.budget.domain.AdjustmentType.INCOME then a.amount else -a.amount end) " +
       "from BalanceAdjustment a where a.user.id = :userId and a.adjustmentDate <= :asOf")
BigDecimal balanceAsOf(@Param("userId") Long userId, @Param("asOf") LocalDate asOf);
```

- [ ] **Step 5: Run it to verify it passes**

Run: `backend\mvnw.cmd -B test -Dtest=BalanceAdjustmentRepositoryTest`
Expected: 4 tests PASS. (`AuthControllerTest` may now fail to compile because of the `User` constructor. Change its `new User("testuser", "password123")` to `new User("testuser", "password123", "Test", "User")`. Keep the plain password here, because the old `AuthService` compares plain text until Task 3 replaces both files. Then run `backend\mvnw.cmd -B test`; expect all PASS.)

- [ ] **Step 6: Commit** (ask the user first)

```bash
git add backend/database backend/src
git commit -m "Add names to users and the balance_adjustments table with balance query"
```

---

### Task 2: BalanceService and the fixed test clock

**Files:**
- Create: `config/TimeConfig.java`, `service/BalanceService.java`, `service/StartingBalanceAlreadySetException.java`
- Create (test): `src/test/java/com/mockbank/budget/FixedClockConfig.java`, `BalanceServiceTest.java`

**Interfaces:**
- Consumes: Task 1's repository and entities.
- Produces:
  - `@Bean Clock clock()` in `TimeConfig` → `Clock.systemDefaultZone()`.
  - Test `@TestConfiguration FixedClockConfig` with `@Bean @Primary Clock fixedClock()` = `Clock.fixed(LocalDate.of(2026,12,8).atTime(12,0).atZone(ZoneId.systemDefault()).toInstant(), ZoneId.systemDefault())`. Tests import it with `@Import(FixedClockConfig.class)`.
  - `BalanceService(BalanceAdjustmentRepository repo, Clock clock)`:
    - `BigDecimal currentBalance(Long userId)`: never null, always scale 2 (`0.00` when none).
    - `boolean hasAdjustments(Long userId)`
    - `List<BalanceAdjustment> adjustmentsForMonth(Long userId, YearMonth month)`
    - `BalanceAdjustment addStartingBalance(User user, BigDecimal amount)`: creates `INCOME`, `planned=false`, description `"Starting balance"`, date = today from the clock. Throws `IllegalArgumentException` with message `"Starting balance must be more than $0.00"` if `amount == null || amount <= 0`, `"Use at most 2 decimal places"` if `amount.stripTrailingZeros().scale() > 2`, or `"Amount is too large"` if `amount > 9999999999.99`. Throws `StartingBalanceAlreadySetException("Starting balance has already been set")` if the user has any adjustments.

- [ ] **Step 1: Write the failing test** (`@SpringBootTest @Import(FixedClockConfig.class) @Transactional`)

Tests (names and assertions):
- `currentBalanceIsZeroWithTwoDecimalsWhenNoAdjustments`: `currentBalance(id)` equals `new BigDecimal("0.00")` (use `isEqualTo`, so scale matters).
- `currentBalanceUsesTodayFromClock`: adjustments on 2026-12-08 (+10.00 income) and 2026-12-09 (+5.00 income) give `"10.00"`.
- `addStartingBalanceCreatesUnplannedIncomeDatedToday`: the result has date `2026-12-08`, type `INCOME`, `isPlanned()` false, description `"Starting balance"`, amount `1500.00`; afterwards `hasAdjustments` is true.
- `addStartingBalanceRejectsSecondTime`: second call throws `StartingBalanceAlreadySetException`.
- `addStartingBalanceRejectsBadAmounts`: parameterized over `"0"`, `"-5"`, `"1500.555"`, `"10000000000.00"`, each throwing `IllegalArgumentException`. Also `null` throws.
- `adjustmentsForMonthDelegatesWithFirstAndLastDay`: February 2028 (a leap year) includes a 2028-02-29 adjustment and excludes 2028-03-01.

- [ ] **Step 2: Run to verify it fails**

Run: `backend\mvnw.cmd -B test -Dtest=BalanceServiceTest`. Expected: compilation FAIL.

- [ ] **Step 3: Implement** `TimeConfig`, `StartingBalanceAlreadySetException extends RuntimeException`, and `BalanceService` (`@Service`, `@Transactional` on `addStartingBalance`). Use `month.atDay(1)` and `month.atEndOfMonth()`; null sum → `BigDecimal.ZERO`; then `setScale(2, RoundingMode.UNNECESSARY)`.

- [ ] **Step 4: Run to verify it passes.** Expected: all `BalanceServiceTest` tests PASS.

- [ ] **Step 5: Commit** (ask the user first): `git commit -m "Add BalanceService with the balance rule and starting balance"`

---

### Task 3: Spring Security, login/logout and `/api/me`

**Files:**
- Modify: `backend/pom.xml`, `src/main/resources/application.properties`, `src/test/resources/application.properties` (remove `app.cors.allowed-origins`), `controller/AuthController.java` (rewrite)
- Create: `config/SecurityConfig.java`, `config/CsrfCookieFilter.java`, `config/SpaCsrfTokenRequestHandler.java`, `service/AppUserDetailsService.java`, `service/AccountService.java`, `service/AccountSummary.java`, `controller/MeController.java`, `controller/ErrorResponse.java`
- Delete: `service/AuthService.java`, `src/test/java/com/mockbank/budget/AuthControllerTest.java`
- Test: `src/test/java/com/mockbank/budget/TestData.java`, `AuthApiTest.java`

**Interfaces:**
- Consumes: `BalanceService.currentBalance`, `hasAdjustments` (Task 2); `UserRepository.findByUsername`.
- Produces:
  - `record AccountSummary(String username, String firstName, String lastName, @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal balance, boolean hasAdjustments)`. This is the JSON for `/api/login` and `/api/me`.
  - `AccountService.summary(String username) → AccountSummary`; `AccountService.requireUser(String username) → User` (throws `UsernameNotFoundException`).
  - `record ErrorResponse(String message)` in `controller`.
  - Endpoints: `POST /api/login` `{username,password}` → 200 `AccountSummary` | 401 `{"message":"Invalid username or password"}`; `POST /api/logout` → 204; `GET /api/me` → 200 `AccountSummary` | 401 `{"message":"Not logged in"}`.
  - Test helper `TestData.login(MockMvc mvc, String username, String password) → MockHttpSession`: posts `/api/login` `.with(csrf())`, asserts 200, and returns `(MockHttpSession) result.getRequest().getSession(false)`.

- [ ] **Step 1: Add dependencies** `org.springframework.boot:spring-boot-starter-security` and `org.springframework.security:spring-security-test` (test scope) to `pom.xml`.

- [ ] **Step 2: Write the failing test** `AuthApiTest` (`@SpringBootTest @AutoConfigureMockMvc @Import(FixedClockConfig.class)`). `@BeforeEach` clears adjustments and users, then saves `testuser` (`{noop}password123`, Test User) and `demouser` (`{noop}password123`, Demo User), with demouser getting +1500.00 INCOME unplanned on 2026-12-01.

- `loginReturnsSummary`: POST valid → 200, `$.firstName`="Test", `$.lastName`="User", `$.balance`="0.00", `$.hasAdjustments`=false, `$.password` does not exist.
- `wrongPasswordIs401`, `passwordIsCaseSensitive` (`PASSWORD123`), `unknownUserIs401`, `blankFieldsAre401`: each 401 with `$.message`="Invalid username or password".
- `loginWithoutCsrfTokenIs403`: POST without `.with(csrf())` → 403.
- `meWithoutSessionIs401`: GET `/api/me` → 401, `$.message`="Not logged in".
- `meReturnsOnlyTheLoggedInUsersData`: with testuser's session `$.balance`="0.00"; with demouser's session `$.balance`="1500.00", `$.firstName`="Demo".
- `loginChangesSessionId`: GET `/api/me` creates session S1 (`MockHttpSession`), then login with `.session(S1)`. The session id after login differs from the one before.
- `logoutEndsSession`: login, POST `/api/logout` `.with(csrf()).session(s)` → 204; then GET `/api/me` with `s` → 401.
- `meSetsReadableCsrfCookie`: GET `/api/me` (no session) → response has cookie `XSRF-TOKEN` with `httpOnly` false.

- [ ] **Step 3: Run to verify it fails.** Run: `backend\mvnw.cmd -B test -Dtest=AuthApiTest`. Expected: FAIL (compile errors or 404s).

- [ ] **Step 4: Implement the security config.** Spring Security 6.5 has no `csrf.spa()`, so use the documented SPA pattern:

```java
// SecurityConfig.securityFilterChain(HttpSecurity http)
http
  .authorizeHttpRequests(a -> a.requestMatchers(HttpMethod.POST, "/api/login").permitAll().anyRequest().authenticated())
  .csrf(c -> c.csrfTokenRepository(CookieCsrfTokenRepository.withHttpOnlyFalse())
              .csrfTokenRequestHandler(new SpaCsrfTokenRequestHandler()))
  .addFilterAfter(new CsrfCookieFilter(), BasicAuthenticationFilter.class)
  .securityContext(s -> s.securityContextRepository(securityContextRepository()))
  .exceptionHandling(e -> e.authenticationEntryPoint((req, res, ex) -> {
      res.setStatus(401); res.setContentType("application/json");
      res.getWriter().write("{\"message\":\"Not logged in\"}"); }))
  .logout(l -> l.logoutUrl("/api/logout")
                .logoutSuccessHandler(new HttpStatusReturningLogoutSuccessHandler(HttpStatus.NO_CONTENT)))
  .formLogin(f -> f.disable()).httpBasic(b -> b.disable());
```
- `SpaCsrfTokenRequestHandler implements CsrfTokenRequestHandler`: it holds a `XorCsrfTokenRequestAttributeHandler` (for `handle`) and a `CsrfTokenRequestAttributeHandler` (plain). `handle(req,res,token)` delegates to the xor handler. `resolveCsrfTokenValue(req, token)` uses the **plain** handler when the request has the `X-XSRF-TOKEN` header (`token.getHeaderName()`), and the xor handler otherwise.
- `CsrfCookieFilter extends OncePerRequestFilter`: reads `request.getAttribute(CsrfToken.class.getName())` and calls `getToken()` if present (this makes the cookie get written), then continues the chain.
- Beans: `PasswordEncoder` = `PasswordEncoderFactories.createDelegatingPasswordEncoder()`; `SecurityContextRepository` = `new HttpSessionSecurityContextRepository()`; `AuthenticationManager` = `new ProviderManager(daoProvider)`, where `DaoAuthenticationProvider` uses `AppUserDetailsService` + the encoder.
- `AppUserDetailsService.loadUserByUsername`: finds by username, returning `org.springframework.security.core.userdetails.User.withUsername(u.getUsername()).password(u.getPassword()).roles("USER").build()`. A null or missing user throws `UsernameNotFoundException`.

- [ ] **Step 5: Implement the controllers**

`AuthController.login(@RequestBody LoginRequest body, HttpServletRequest req, HttpServletResponse res)` (keep nested `record LoginRequest(String username, String password)`):
1. `authenticationManager.authenticate(UsernamePasswordAuthenticationToken.unauthenticated(username, password))`. On `AuthenticationException`, return 401 `ErrorResponse("Invalid username or password")`.
2. If `req.getSession(false) != null`, call `req.changeSessionId()`.
3. Create an empty `SecurityContext`, set the auth, `SecurityContextHolder.setContext(ctx)`, `securityContextRepository.saveContext(ctx, req, res)`.
4. Return 200 `accountService.summary(auth.getName())`.

`MeController`: `GET /api/me` → `accountService.summary(principal.getName())`. Delete the old `@CrossOrigin`, the nested `LoginResponse`/`ErrorResponse`, and `service/AuthService.java`. Delete `AuthControllerTest.java`; `AuthApiTest` replaces it.

- [ ] **Step 6: Run all backend tests.** Run: `backend\mvnw.cmd -B test`. Expected: all PASS (repository, service, auth tests).

- [ ] **Step 7: Commit** (ask the user first): `git commit -m "Secure the API with Spring Security sessions and add /api/me"`

---

### Task 4: Adjustment endpoints

**Files:**
- Create: `controller/AdjustmentController.java`, `controller/AdjustmentResponse.java`, `controller/StartingBalanceRequest.java`, `controller/ApiExceptionHandler.java`
- Test: `src/test/java/com/mockbank/budget/AdjustmentApiTest.java`

**Interfaces:**
- Consumes: `BalanceService` (Task 2), `AccountService.requireUser` (Task 3), `TestData.login` (Task 3).
- Produces:
  - `GET /api/adjustments?month=YYYY-MM` → 200 `AdjustmentResponse[]`
  - `POST /api/adjustments/starting-balance` `{amount}` → 201 `AdjustmentResponse` | 400 `ErrorResponse` | 409 `ErrorResponse`
  - `record AdjustmentResponse(Long id, LocalDate date, @JsonFormat(shape = STRING) BigDecimal amount, AdjustmentType type, boolean planned, String description)` with `static AdjustmentResponse from(BalanceAdjustment a)`. JSON looks like `{"id":1,"date":"2026-12-01","amount":"950.00","type":"EXPENSE","planned":true,"description":"Rent"}`.
  - `record StartingBalanceRequest(BigDecimal amount)` (accepts `"1500.00"` or `1500`).
  - `ApiExceptionHandler` (`@RestControllerAdvice`) maps: `IllegalArgumentException` → 400 with its message; `StartingBalanceAlreadySetException` → 409 with its message; `MissingServletRequestParameterException`, `MethodArgumentTypeMismatchException` and `DateTimeParseException` → 400 `"month must look like 2026-12"`; `HttpMessageNotReadableException` → 400 `"Amount must be a number"`.

- [ ] **Step 1: Write the failing test.** `@BeforeEach` sets up the same two users as `AuthApiTest`. demouser gets: 2026-12-01 +1500 INCOME unplanned "Starting balance"; 2026-12-01 950 EXPENSE planned "Rent"; 2026-11-30 5 INCOME (previous month); 2027-01-01 5 INCOME (next month).

- `monthListsOnlyThatMonthInDateOrder`: demouser GET `?month=2026-12` → `$.length()`=2, `$[0].description`="Starting balance", `$[0].amount`="1500.00", `$[0].date`="2026-12-01", `$[1].type`="EXPENSE", `$[1].planned`=true.
- `monthNeverShowsAnotherUsersData`: testuser GET `?month=2026-12` → `$.length()`=0.
- `monthWithoutSessionIs401`; `badMonthIs400` (`?month=2026-13`, `?month=abc`, missing param), each with `$.message`.
- `startingBalanceCreatesAdjustmentAndUpdatesMe`: testuser POST `{"amount":"1500.00"}` `.with(csrf())` → 201, `$.date`="2026-12-08", `$.planned`=false, `$.type`="INCOME"; then `/api/me` → `$.balance`="1500.00", `$.hasAdjustments`=true.
- `startingBalanceTwiceIs409`: second POST → 409.
- `startingBalanceRejectsBadAmounts`: `{"amount":"0"}`, `{"amount":"-5"}`, `{"amount":"1.555"}` → 400; `{"amount":"abc"}` → 400 `"Amount must be a number"`.
- `startingBalanceWithoutCsrfIs403`.

- [ ] **Step 2: Run to verify it fails.** Run: `backend\mvnw.cmd -B test -Dtest=AdjustmentApiTest`. Expected: FAIL (404).

- [ ] **Step 3: Implement** the controller (`month` is parsed with `YearMonth.parse`, and the user comes from `accountService.requireUser(principal.getName())`), the response records and the exception handler.

- [ ] **Step 4: Run all backend tests.** Run: `backend\mvnw.cmd -B test`. Expected: all PASS.

- [ ] **Step 5: Commit** (ask the user first): `git commit -m "Add month adjustments and starting balance endpoints"`

---

### Task 5: Frontend API client, services, proxy and login

**Files:**
- Modify: `frontend/package.json` (add `"proxy": "http://localhost:8080"`), `src/pages/Login/LoginPage.js` (call `onLoginSuccess(me)`; update its doc comment)
- Create: `src/services/apiClient.js`, `src/services/adjustmentService.js`
- Rewrite: `src/services/authService.js`
- Test: `src/services/apiClient.test.js`

**Interfaces:**
- Produces:
  - `class ApiError extends Error { status: number }`
  - `apiRequest(path: string, { method = 'GET', body } = {}) → Promise<any|null>`: JSON in and out, `null` for 204. Non-2xx responses throw `ApiError(status, bodyMessage ?? 'Request failed (error N)')`. A network failure throws `ApiError(0, 'Could not reach the server. Is the backend running?')`. For non-GET it sends header `X-XSRF-TOKEN` = decoded `XSRF-TOKEN` cookie. If that cookie is missing, it first does `fetch('/api/me')` (result ignored) to obtain one.
  - `authService`: `login(username, password) → Promise<Me>`, `logout() → Promise<void>`, `getMe() → Promise<Me|null>` (`null` on 401; other errors rethrown).
  - `Me = { username, firstName, lastName, balance: string, hasAdjustments: boolean }`
  - `adjustmentService`: `getMonth(year: number, month: number /* 1-12 */) → Promise<Adjustment[]>` (calls `/api/adjustments?month=YYYY-MM` with zero-padding), `saveStartingBalance(amount: string) → Promise<Adjustment>`.
  - `Adjustment = { id, date: 'YYYY-MM-DD', amount: string, type: 'INCOME'|'EXPENSE', planned: boolean, description: string|null }`

- [ ] **Step 1: Write the failing test** `apiClient.test.js`, with `global.fetch = jest.fn()` and `document.cookie` set per test:
- `sends JSON and returns parsed body`
- `returns null for 204`
- `adds X-XSRF-TOKEN header from the cookie on POST` (cookie `XSRF-TOKEN=abc%3D` → header `abc=`)
- `fetches a CSRF token first when the cookie is missing` (expects the first fetch call to be `/api/me`, then the POST)
- `throws ApiError with the server message and status` (401 `{message:'Invalid username or password'}`)
- `throws ApiError(0) when the network fails`

- [ ] **Step 2: Run to verify it fails.** Run: `$env:CI='true'; npm test -- apiClient`. Expected: FAIL (module not found).

- [ ] **Step 3: Implement** `apiClient.js`, `authService.js`, `adjustmentService.js`, the proxy line and the LoginPage change.

- [ ] **Step 4: Run to verify it passes.** Run: `$env:CI='true'; npm test -- apiClient`. Expected: 6 PASS. (`App.test.js` is rewritten in Task 10, and may fail until then.)

- [ ] **Step 5: Commit** (ask the user first): `git commit -m "Add API client with CSRF handling and session-based auth service"`

---

### Task 6: Date, money and input helpers

**Files:**
- Create: `frontend/src/utils/calendarDates.js`
- Test: `frontend/src/utils/calendarDates.test.js`

**Interfaces:**
- Produces (all pure, local-time based; never `new Date('YYYY-MM-DD')`):
  - `toDateKey(date: Date) → 'YYYY-MM-DD'`
  - `parseDateKey(key) → Date` (local midnight, built with `new Date(y, m-1, d)`)
  - `buildMonthWeeks(year, month /*1-12*/) → Array<Array<{ key, day } | null>>`: Sunday-first, padded with `null`, 4–6 weeks
  - `monthLabel(year, month) → 'December 2026'`
  - `formatLongDate(key) → 'Tuesday, December 1, 2026'`
  - `formatMoney(amount: string) → '$1,663.60'` (`'-86.40'` → `'-$86.40'`)
  - `groupByDate(adjustments) → { [key]: Adjustment[] }`
  - `MARKER_KINDS = ['planned-income', 'unplanned-income', 'planned-expense', 'unplanned-expense']`
  - `markerKind(adjustment) → one of MARKER_KINDS`; `markerKinds(adjustments) → distinct kinds in MARKER_KINDS order`
  - `parseAmountInput(text) → { value: '1500.00' } | { error: string }`: trims and strips one leading `$` and all commas. It must match `^\d+(\.\d{1,2})?$` and be > 0. Errors are `'Enter an amount'` (empty), `'Enter a number, like 1500 or 1500.00'`, `'Use at most 2 decimal places'` and `'Starting balance must be more than $0.00'`. The value is normalised to 2 decimals.

- [ ] **Step 1: Write the failing tests:**
- `buildMonthWeeks(2026, 12)`: 5 weeks, the first week is `[null, null, {key:'2026-12-01',day:1}, …]`, and the last non-null is `'2026-12-31'`.
- `buildMonthWeeks(2026, 8)` (starts Saturday): 6 weeks. `buildMonthWeeks(2026, 11)` (starts Sunday): first cell is `'2026-11-01'`. `buildMonthWeeks(2028, 2)`: includes `'2028-02-29'`.
- `parseDateKey('2026-12-01').getDate()` is `1` and `formatLongDate('2026-12-01')` is `'Tuesday, December 1, 2026'`. Run this under `process.env.TZ` unchanged; the assertion catches the UTC bug in US zones.
- `formatMoney('1663.6')` → `'$1,663.60'`, `formatMoney('-86.40')` → `'-$86.40'`, `formatMoney('0.00')` → `'$0.00'`.
- `markerKinds` of [unplanned income, planned expense, planned expense] → `['unplanned-income', 'planned-expense']`.
- `parseAmountInput`: `'1,500'` → `{value:'1500.00'}`, `'$1500.5'` → `{value:'1500.50'}`, `' 20 '` → `{value:'20.00'}`. `''`, `'abc'`, `'-5'`, `'0'`, `'0.00'` and `'1500.555'` each give the matching error.

- [ ] **Step 2: Run to verify it fails.** Run: `$env:CI='true'; npm test -- calendarDates`. Expected: FAIL.

- [ ] **Step 3: Implement.** Use `Intl.NumberFormat('en-US', {style:'currency', currency:'USD'})` for money and `toLocaleDateString('en-US', {weekday:'long', month:'long', day:'numeric', year:'numeric'})` for the long date.

- [ ] **Step 4: Run to verify it passes.** Expected: all PASS.

- [ ] **Step 5: Commit** (ask the user first): `git commit -m "Add calendar date, money and amount input helpers"`

---

### Task 7: Calendar grid with markers and legend

**Files:**
- Create: `src/components/Marker.js`, `Marker.css`, `src/components/CalendarGrid.js`, `CalendarGrid.css`
- Test: `src/components/CalendarGrid.test.js`

**Interfaces:**
- Consumes: `buildMonthWeeks`, `monthLabel`, `markerKinds`, `MARKER_KINDS` (Task 6).
- Produces:
  - `<Marker kind="planned-income" />` → `<span class="marker marker--planned-income" aria-hidden="true">`. Size 9px. Planned kinds are filled; unplanned kinds are a 2px ring in the same colour.
  - `<CalendarGrid year month adjustmentsByDate todayKey onPrevMonth onNextMonth onSelectDay />`. `onSelectDay(key)` is called only for days with adjustments.

- [ ] **Step 1: Write the failing tests:**
- `shows the month label and Sunday-first weekday headers` ("December 2026"; the first header is "Sun").
- `highlights today`: the cell for `todayKey='2026-12-08'` has class `calendar-day--today` and `aria-current="date"`.
- `shows one marker per kind present`: `'2026-12-01'` with [unplanned income, planned expense] renders 2 markers with those classes in `MARKER_KINDS` order.
- `marked days are buttons that call onSelectDay`: clicking the Dec 1 button calls `onSelectDay('2026-12-01')`. Its accessible name is "December 1, 2 balance changes".
- `unmarked days are not buttons` (no button named "December 2…").
- `month arrows call onPrevMonth / onNextMonth` (buttons named "Previous month", "Next month").
- `shows the four-item legend` ("Planned income", "Unplanned income", "Planned expense", "Unplanned expense").

- [ ] **Step 2: Run to verify it fails.** Run: `$env:CI='true'; npm test -- CalendarGrid`. Expected: FAIL.

- [ ] **Step 3: Implement**, matching the approved mockup: a "‹ Month Year ›" header with bordered square arrow buttons, 7 equal columns, day boxes with a `#e3e8ec` border and the number top-left, markers centred along the bottom, today with a `2px solid #006648` border, `#ebf3ee` fill and bold green number, and the legend below the grid.

- [ ] **Step 4: Run to verify it passes.** Expected: all PASS.

- [ ] **Step 5: Commit** (ask the user first): `git commit -m "Add calendar grid with planned/unplanned markers"`

---

### Task 8: Modal shell and day details pop-up

**Files:**
- Create: `src/components/Modal.js`, `Modal.css`, `src/components/DayDetailsDialog.js`
- Test: `src/components/DayDetailsDialog.test.js`

**Interfaces:**
- Consumes: `Marker` (Task 7), `formatLongDate`, `formatMoney`, `markerKind` (Task 6).
- Produces:
  - `<Modal title onClose>{children}</Modal>`: dimmed backdrop `rgba(28,39,51,.45)`, white box with radius 8px, `role="dialog"`, `aria-modal="true"`, `aria-labelledby` the title, an × button named "Close dialog", Esc calls `onClose`, and a click on the backdrop (not the box) calls `onClose`. Focus moves to the first focusable element in the box when it opens.
  - `<DayDetailsDialog dateKey adjustments onClose />`

- [ ] **Step 1: Write the failing tests:**
- `shows the full date as the title` ("Tuesday, December 1, 2026").
- `lists each adjustment with marker, description, kind text and signed amount`: rows "Starting balance" / "Income · Unplanned" / "+$1,500.00" and "Rent" / "Expense · Planned" / "−$950.00". The minus is U+2212.
- `uses "Balance change" when description is empty`.
- `closes with the Close button, the × button, Esc, and a backdrop click`: `onClose` is called 4 times across the four actions.
- `does not close when clicking inside the dialog`.

- [ ] **Step 2: Run to verify it fails.** Run: `$env:CI='true'; npm test -- DayDetailsDialog`. Expected: FAIL.

- [ ] **Step 3: Implement**, following mockup A: rows separated by `#e3e8ec` lines, amount bold in `#2e8b57` (income) or `#c0392b` (expense), and a green "Close" button bottom-right.

- [ ] **Step 4: Run to verify it passes.** Expected: all PASS.

- [ ] **Step 5: Commit** (ask the user first): `git commit -m "Add modal shell and day details pop-up"`

---

### Task 9: Starting-balance pop-up

**Files:**
- Create: `src/components/StartingBalanceDialog.js`
- Test: `src/components/StartingBalanceDialog.test.js`

**Interfaces:**
- Consumes: `Modal` (Task 8), `parseAmountInput` (Task 6), `saveStartingBalance` (Task 5, mocked in tests).
- Produces: `<StartingBalanceDialog onSaved onSkip />`. `onSaved()` is called after a successful save. `onSkip()` is called for "Skip for now", ×, Esc or a backdrop click.

Copy (exact): title "Set your starting balance". Text: "Enter how much money you have right now. It is saved as your first balance change, dated today. You can skip this and do it later." Field label "Starting balance ($)", buttons "Save" and "Skip for now".

- [ ] **Step 1: Write the failing tests** (`jest.mock('../services/adjustmentService')`):
- `saves a valid amount and calls onSaved`: typing `"1,500"` and clicking Save calls `saveStartingBalance('1500.00')`, then `onSaved`.
- `shows the validation message and sends nothing for bad input`: for `"abc"` the alert reads "Enter a number, like 1500 or 1500.00", and `saveStartingBalance` is not called.
- `disables Save while saving`: with a pending promise, the Save button is disabled and reads "Saving…". A second click doesn't call the service again.
- `shows the server message on failure and re-enables Save`: a rejected `ApiError(409, 'Starting balance has already been set')` shows that text.
- `skip calls onSkip` ("Skip for now" button, and Esc).

- [ ] **Step 2: Run to verify it fails.** Run: `$env:CI='true'; npm test -- StartingBalanceDialog`. Expected: FAIL.

- [ ] **Step 3: Implement.**

- [ ] **Step 4: Run to verify it passes.** Expected: all PASS.

- [ ] **Step 5: Commit** (ask the user first): `git commit -m "Add starting balance pop-up"`

---

### Task 10: Monthly Calendar page and session-driven App

**Files:**
- Create: `src/pages/MonthlyCalendar/MonthlyCalendarPage.js`, `MonthlyCalendarPage.css`
- Rewrite: `src/App.js`, `src/App.test.js`
- Delete: `src/pages/Welcome/` (folder)

**Interfaces:**
- Consumes: everything above.
- Produces:
  - `<MonthlyCalendarPage me onLogout onMeChanged onSessionExpired />`. It owns the shown `{year, month}` (initially today's) and that month's adjustments (fetched with `getMonth` on mount and on month change), plus the selected day. It shows `StartingBalanceDialog` when `!me.hasAdjustments` and `sessionStorage['startingBalanceSkipped'] !== 'true'`. Skip sets that key. After a save, it calls `onMeChanged()` and refetches the month. Any `ApiError` with status 401 calls `onSessionExpired()`.
  - `App`: `me` state is `undefined` (loading, renders nothing), `null` (LoginPage) or a `Me` (MonthlyCalendarPage). On mount it calls `getMe()`. On login success and on logout it clears `sessionStorage['startingBalanceSkipped']`. `onLogout` calls `logout()` then sets `me=null`. `onMeChanged` refetches `getMe()`. `onSessionExpired` sets `me=null`.
  - Layout (`MonthlyCalendarPage.css`): `.calendar-layout { display:grid; grid-template-columns: 2fr 1fr; min-height:100vh }`. The panel is `background:#ebf3ee; border-left:1px solid #c9ddd1`, flex column with centred `<h1>Welcome, {firstName} {lastName}</h1>`, label "Current balance", amount `formatMoney(me.balance)`, and a "Log out" link-styled button at the bottom right (`align-self:flex-end; margin-top:auto`). Below 768px it becomes a single column with **the panel first** (`order:-1`), no left border, and Log out inline beside the balance.

- [ ] **Step 1: Write the failing tests** in `App.test.js` (mock `authService` and `adjustmentService`):
- `shows the login page when not logged in` (`getMe` → null; heading "Bank of SE3910").
- `logging in shows the calendar page with the welcome and balance`: `login` resolves a Me with Test User, balance `'0.00'`, `hasAdjustments:false`. Expect heading "Welcome, Test User", text "$0.00", and dialog "Set your starting balance".
- `skip hides the starting balance pop-up until the next login`: after skip the dialog is gone. Log out, log in again, and it shows again.
- `already-logged-in user goes straight to the calendar` (`getMe` → Me with `hasAdjustments:true`, balance `'1663.60'`: "$1,663.60", no starting-balance dialog).
- `clicking a marked day opens its details`: `getMonth` returns Dec 1 adjustments for today's month. Use `jest.useFakeTimers().setSystemTime(new Date(2026, 11, 8))`. Click "December 1, 2 balance changes", and the dialog "Tuesday, December 1, 2026" appears.
- `month arrows load the next month` (`getMonth` called with `(2027, 1)` after "Next month").
- `log out returns to the login page` (`logout` called).
- `returns to login when a call answers 401`: `getMonth` rejects `new ApiError(401, 'Not logged in')`, and the login heading appears.

- [ ] **Step 2: Run to verify it fails.** Run: `$env:CI='true'; npm test -- App`. Expected: FAIL.

- [ ] **Step 3: Implement** the page and `App`, and delete `src/pages/Welcome/`.

- [ ] **Step 4: Run the whole frontend suite and the build.** Run: `$env:CI='true'; npm test`, then `npm run build`. Expected: all suites PASS, and "Compiled successfully" (no ESLint warnings).

- [ ] **Step 5: Commit** (ask the user first): `git commit -m "Add Monthly Calendar page as the main page after login"`

---

### Task 11: Upgrade the real database and verify end to end

**Files:** none in the repo (the verification script lives in the session scratchpad).

- [ ] **Step 1: Start MySQL.** The `MySQL2610` service is Manual start and needs admin rights: ask the user, or run `Start-Process powershell -Verb RunAs -Wait -ArgumentList '-NoProfile','-Command','Start-Service MySQL2610'` (UAC prompt). Check that port 3306 is listening.

- [ ] **Step 2: Run the migration, then the demo seed**, from `backend/`. The password comes from `config/application.properties` via `MYSQL_PWD`; never print it. mysql.exe is at `C:\Program Files\MySQL\MySQL Server 26.10\bin\mysql.exe`:
`Get-Content database\migrations\001-names-and-adjustments.sql -Raw | & $mysql -u root`, then the same for `database\seed-demo-data.sql`. Verify with `SELECT username, first_name, last_name, LEFT(password,6) FROM budget_app.users; SELECT COUNT(*) FROM budget_app.balance_adjustments;`. Expect testuser and demouser with `{noop}`, and 7 adjustments.

- [ ] **Step 3: Start the backend** (`mvnw.cmd spring-boot:run`). Expected: "Started BudgetApplication" and no schema-validation error. A validation error means an entity mapping doesn't match the SQL; fix the mapping, not the database.

- [ ] **Step 4: Start the frontend** (`npm start`, `BROWSER=none`). If port 3000 is already in use, use the user's running server.

- [ ] **Step 5: Drive headless Edge** (CDP script, as in earlier sessions) and check:
- testuser login → "Welcome, Test User", "$0.00", starting-balance pop-up.
- Skip, then the page is usable with no pop-up. Refreshing keeps it hidden.
- Log out, then log back in immediately. It works (Review Focus 1), and the pop-up shows again.
- Save "1,500", then the balance is "$1,500.00" and today shows an unplanned-income ring.
- demouser login → markers on the current month's 1st, 5th, 8th, 15th, 19th and 24th. Clicking the 1st lists Starting balance (+$1,500.00) and Rent (−$950.00).
- Window 390×760 → panel stacked above the calendar.
- No browser console errors.

Take screenshots, look at them, and report the results to the user.

- [ ] **Step 6: Clean up the test data.** Ask the user whether to keep testuser's new $1,500 starting balance or delete it (`DELETE FROM budget_app.balance_adjustments WHERE user_id = (SELECT id FROM budget_app.users WHERE username='testuser')`). Stop any servers this session started.
