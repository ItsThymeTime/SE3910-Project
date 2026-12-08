package com.mockbank.budget.service;

import com.mockbank.budget.domain.User;
import com.mockbank.budget.repository.UserRepository;
import org.springframework.stereotype.Service;

import java.util.Optional;

/**
 * Login rules: a login succeeds when a user with the given username exists
 * and the given password matches the stored one exactly.
 */
@Service
public class AuthService {

    private final UserRepository userRepository;

    public AuthService(UserRepository userRepository) {
        this.userRepository = userRepository;
    }

    /**
     * @return the matching user, or empty if the username or password is wrong or missing
     */
    public Optional<User> authenticate(String username, String password) {
        if (username == null || username.isBlank() || password == null || password.isEmpty()) {
            return Optional.empty();
        }
        return userRepository.findByUsername(username.trim())
                .filter(user -> user.getPassword().equals(password));
    }
}
