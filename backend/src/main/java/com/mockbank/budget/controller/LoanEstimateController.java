package com.mockbank.budget.controller;

import com.mockbank.budget.domain.User;
import com.mockbank.budget.service.AccountService;
import com.mockbank.budget.service.LoanEstimate;
import com.mockbank.budget.service.LoanEstimateService;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.security.Principal;

/**
 * POST /api/loan-estimate {"loanAmount": "5000.00", "termMonths": 36, "interestRate": "7.5"}:
 * the monthly payment and advice for the logged-in user. Nothing is saved.
 */
@RestController
@RequestMapping("/api/loan-estimate")
public class LoanEstimateController {

    private final AccountService accountService;
    private final LoanEstimateService loanEstimateService;

    public LoanEstimateController(AccountService accountService, LoanEstimateService loanEstimateService) {
        this.accountService = accountService;
        this.loanEstimateService = loanEstimateService;
    }

    @PostMapping
    public LoanEstimate estimate(@RequestBody LoanEstimateRequest body, Principal principal) {
        User user = accountService.requireUser(principal.getName());
        return loanEstimateService.estimate(user, body.loanAmount(), body.termMonths(), body.interestRate());
    }
}
