package com.mockbank.budget.controller;

import com.mockbank.budget.domain.User;
import com.mockbank.budget.service.AccountService;
import com.mockbank.budget.service.SavingsGoalService;
import com.mockbank.budget.service.SavingsGoalSummary;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.security.Principal;

/**
 * The logged-in user's savings goal (always taken from the session; no request names a goal).
 *
 * POST   /api/savings-goal   {"monthlyAmount": "300.00", "months": 12}: sets a goal starting today, replacing any
 *                            running goal (201 + today's summary); 409 if the user has no entries yet
 * DELETE /api/savings-goal   stops today's goal (204); 404 if there is none
 * Today's goal, target and over/under result also come with GET /api/me as "savingsGoal".
 */
@RestController
@RequestMapping("/api/savings-goal")
public class SavingsGoalController {

    private final AccountService accountService;
    private final SavingsGoalService savingsGoalService;

    public SavingsGoalController(AccountService accountService, SavingsGoalService savingsGoalService) {
        this.accountService = accountService;
        this.savingsGoalService = savingsGoalService;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public SavingsGoalSummary set(@RequestBody NewSavingsGoalRequest body, Principal principal) {
        User user = accountService.requireUser(principal.getName());
        return savingsGoalService.setGoal(user, body.monthlyAmount(), body.months());
    }

    @DeleteMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void remove(Principal principal) {
        User user = accountService.requireUser(principal.getName());
        savingsGoalService.removeGoal(user);
    }
}
