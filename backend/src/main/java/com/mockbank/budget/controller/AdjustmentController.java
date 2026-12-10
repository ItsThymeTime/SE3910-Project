package com.mockbank.budget.controller;

import com.mockbank.budget.domain.User;
import com.mockbank.budget.service.AccountService;
import com.mockbank.budget.service.BalanceService;
import com.mockbank.budget.service.ChangeScope;
import com.mockbank.budget.service.EntryValues;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.security.Principal;
import java.time.YearMonth;
import java.util.List;

/**
 * Balance adjustments of the logged-in user (always taken from the session, never from the request).
 *
 * GET  /api/adjustments?month=2026-12        that month's adjustments, in date order
 * POST /api/adjustments                      {"date", "amount", "type", "planned", "description"}:
 *                                            adds one income or expense (201 + the saved adjustment);
 *                                            an optional "repeat" saves a series of planned copies instead
 *                                            (201 + the first copy and "repeatCount")
 * PUT  /api/adjustments/{id}?scope=ONE|FUTURE
 *                                            the same body as POST: edits one of the user's own entries
 *                                            (200 + the saved entry, as for POST); FUTURE replaces the later
 *                                            copies of its repeat; bad scope 400; 404 as for DELETE
 * POST /api/adjustments/starting-balance     {"amount": "1500.00"}: unplanned income dated today;
 *                                            only allowed while the user has no adjustments (else 409)
 * DELETE /api/adjustments/{id}?scope=ONE|FUTURE
 *                                            deletes one of the user's own adjustments (204); FUTURE also
 *                                            deletes the later copies of its repeat; bad scope 400;
 *                                            404 if it doesn't exist or belongs to someone else
 */
@RestController
@RequestMapping("/api/adjustments")
public class AdjustmentController {

    private final AccountService accountService;
    private final BalanceService balanceService;

    public AdjustmentController(AccountService accountService, BalanceService balanceService) {
        this.accountService = accountService;
        this.balanceService = balanceService;
    }

    @GetMapping
    public List<AdjustmentResponse> month(@RequestParam String month, Principal principal) {
        User user = accountService.requireUser(principal.getName());
        return balanceService.adjustmentsForMonth(user.getId(), YearMonth.parse(month)).stream()
                .map(AdjustmentResponse::from)
                .toList();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public SavedAdjustmentResponse add(@RequestBody NewAdjustmentRequest body, Principal principal) {
        User user = accountService.requireUser(principal.getName());
        return SavedAdjustmentResponse.from(balanceService.addEntry(user, valuesOf(body), body.repeat()));
    }

    @PutMapping("/{id}")
    public SavedAdjustmentResponse edit(@PathVariable Long id, @RequestParam(required = false) String scope,
                                        @RequestBody NewAdjustmentRequest body, Principal principal) {
        User user = accountService.requireUser(principal.getName());
        ChangeScope changeScope = ChangeScope.parse(scope, "Unknown edit choice");
        return SavedAdjustmentResponse.from(
                balanceService.editEntry(user, id, changeScope, valuesOf(body), body.repeat()));
    }

    private static EntryValues valuesOf(NewAdjustmentRequest body) {
        return new EntryValues(body.date(), body.amount(), body.type(), body.planned(), body.description());
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable Long id, @RequestParam(required = false) String scope, Principal principal) {
        User user = accountService.requireUser(principal.getName());
        balanceService.deleteAdjustment(user, id, ChangeScope.parse(scope, "Unknown delete choice"));
    }

    @PostMapping("/starting-balance")
    @ResponseStatus(HttpStatus.CREATED)
    public AdjustmentResponse startingBalance(@RequestBody StartingBalanceRequest body, Principal principal) {
        User user = accountService.requireUser(principal.getName());
        return AdjustmentResponse.from(balanceService.addStartingBalance(user, body.amount()));
    }
}
