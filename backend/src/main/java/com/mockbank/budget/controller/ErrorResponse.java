package com.mockbank.budget.controller;

/** JSON body for any error the API reports: {"message": "..."} */
public record ErrorResponse(String message) {
}
