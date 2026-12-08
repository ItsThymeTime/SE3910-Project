package com.mockbank.budget.controller;

import com.mockbank.budget.service.AuthService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * HTTP endpoint for logging in.
 *
 * POST /api/login  {"username": "...", "password": "..."}
 *   200 OK           {"username": "..."}
 *   401 Unauthorized {"message": "Invalid username or password"}
 */
@RestController
@RequestMapping("/api")
@CrossOrigin(origins = "${app.cors.allowed-origins}")
public class AuthController {

    private final AuthService authService;

    public AuthController(AuthService authService) {
        this.authService = authService;
    }

    @PostMapping("/login")
    public ResponseEntity<?> login(@RequestBody LoginRequest request) {
        return authService.authenticate(request.username(), request.password())
                .<ResponseEntity<?>>map(user -> ResponseEntity.ok(new LoginResponse(user.getUsername())))
                .orElseGet(() -> ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                        .body(new ErrorResponse("Invalid username or password")));
    }

    /** JSON body sent by the login form. */
    public record LoginRequest(String username, String password) {
    }

    /** JSON body returned on a successful login. The password is never sent back. */
    public record LoginResponse(String username) {
    }

    /** JSON body returned on a failed login. */
    public record ErrorResponse(String message) {
    }
}
