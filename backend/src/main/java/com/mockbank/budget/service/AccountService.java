package com.mockbank.budget.service;

import com.mockbank.budget.domain.User;
import com.mockbank.budget.repository.UserRepository;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.stereotype.Service;

/**
 * Looks up the logged-in user. Callers pass the username from the session (Principal), never from the request.
 */
@Service
public class AccountService {

    private final UserRepository users;
    private final BalanceService balanceService;

    public AccountService(UserRepository users, BalanceService balanceService) {
        this.users = users;
        this.balanceService = balanceService;
    }

    public User requireUser(String username) {
        return users.findByUsername(username)
                .orElseThrow(() -> new UsernameNotFoundException("Unknown user"));
    }

    public AccountSummary summary(String username) {
        User user = requireUser(username);
        return new AccountSummary(
                user.getUsername(),
                user.getFirstName(),
                user.getLastName(),
                balanceService.currentBalance(user.getId()),
                balanceService.hasAdjustments(user.getId()));
    }
}
