package com.mockbank.budget.controller;

import com.mockbank.budget.domain.User;
import com.mockbank.budget.service.AccountService;
import com.mockbank.budget.service.LoanPaymentPlan;
import com.mockbank.budget.service.LoanPaymentsService;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.security.Principal;

/**
 * POST /api/loan-payments/check works out a loan's monthly payments and saves nothing;
 * POST /api/loan-payments saves them to the logged-in user's calendar as planned expenses.
 */
@RestController
@RequestMapping("/api/loan-payments")
public class LoanPaymentsController {

    private final AccountService accountService;
    private final LoanPaymentsService loanPaymentsService;

    public LoanPaymentsController(AccountService accountService, LoanPaymentsService loanPaymentsService) {
        this.accountService = accountService;
        this.loanPaymentsService = loanPaymentsService;
    }

    @PostMapping("/check")
    public LoanPaymentPlan check(@RequestBody LoanPaymentsRequest body) {
        return loanPaymentsService.check(body.loanAmount(), body.termMonths(), body.interestRate(),
                body.firstPaymentDate(), body.description());
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public LoanPaymentPlan add(@RequestBody LoanPaymentsRequest body, Principal principal) {
        User user = accountService.requireUser(principal.getName());
        return loanPaymentsService.add(user, body.loanAmount(), body.termMonths(), body.interestRate(),
                body.firstPaymentDate(), body.description());
    }
}
