package com.mockbank.budget.controller;

import com.mockbank.budget.service.AccountService;
import com.mockbank.budget.service.AccountSummary;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.security.Principal;

/**
 * GET /api/me: the logged-in user's name and current balance.
 * The user always comes from the session (Principal); there is no way to ask about someone else.
 */
@RestController
@RequestMapping("/api")
public class MeController {

    private final AccountService accountService;

    public MeController(AccountService accountService) {
        this.accountService = accountService;
    }

    @GetMapping("/me")
    public AccountSummary me(Principal principal) {
        return accountService.summary(principal.getName());
    }
}
