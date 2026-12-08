package com.mockbank.budget.controller;

import java.math.BigDecimal;

/** JSON body for POST /api/adjustments/starting-balance: {"amount": "1500.00"} */
public record StartingBalanceRequest(BigDecimal amount) {
}
