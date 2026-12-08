package com.mockbank.budget.controller;

import com.mockbank.budget.service.StartingBalanceAlreadySetException;
import org.springframework.http.HttpStatus;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestControllerAdvice;

import java.time.format.DateTimeParseException;

/**
 * Turns expected errors into JSON {"message": "..."} responses with the right status code.
 */
@RestControllerAdvice
public class ApiExceptionHandler {

    @ExceptionHandler(IllegalArgumentException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    public ErrorResponse badRequest(IllegalArgumentException e) {
        return new ErrorResponse(e.getMessage());
    }

    @ExceptionHandler(StartingBalanceAlreadySetException.class)
    @ResponseStatus(HttpStatus.CONFLICT)
    public ErrorResponse conflict(StartingBalanceAlreadySetException e) {
        return new ErrorResponse(e.getMessage());
    }

    @ExceptionHandler({MissingServletRequestParameterException.class, DateTimeParseException.class})
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    public ErrorResponse badMonth(Exception e) {
        return new ErrorResponse("month must look like 2026-12");
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    public ErrorResponse unreadableBody(HttpMessageNotReadableException e) {
        return new ErrorResponse("Amount must be a number");
    }
}
