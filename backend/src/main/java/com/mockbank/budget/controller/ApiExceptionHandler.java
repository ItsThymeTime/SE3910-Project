package com.mockbank.budget.controller;

import com.fasterxml.jackson.databind.JsonMappingException;
import com.mockbank.budget.service.AdjustmentNotFoundException;
import com.mockbank.budget.service.LoanEstimateService;
import com.mockbank.budget.service.NoStartingBalanceException;
import com.mockbank.budget.service.SavingsGoalNotFoundException;
import com.mockbank.budget.service.SavingsGoalService;
import com.mockbank.budget.service.StartingBalanceAlreadySetException;
import org.springframework.http.HttpStatus;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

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

    @ExceptionHandler(NoStartingBalanceException.class)
    @ResponseStatus(HttpStatus.CONFLICT)
    public ErrorResponse noStartingBalance(NoStartingBalanceException e) {
        return new ErrorResponse(e.getMessage());
    }

    @ExceptionHandler(SavingsGoalNotFoundException.class)
    @ResponseStatus(HttpStatus.NOT_FOUND)
    public ErrorResponse noSavingsGoal(SavingsGoalNotFoundException e) {
        return new ErrorResponse(e.getMessage());
    }

    @ExceptionHandler(AdjustmentNotFoundException.class)
    @ResponseStatus(HttpStatus.NOT_FOUND)
    public ErrorResponse notFound(AdjustmentNotFoundException e) {
        return new ErrorResponse(e.getMessage());
    }

    /** A path value that can't be read as its type, e.g. /api/adjustments/abc or an id too big for a Long. */
    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    public ErrorResponse unreadablePathValue(MethodArgumentTypeMismatchException e) {
        return new ErrorResponse("Request is not valid");
    }

    @ExceptionHandler({MissingServletRequestParameterException.class, DateTimeParseException.class})
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    public ErrorResponse badMonth(Exception e) {
        return new ErrorResponse("month must look like 2026-12");
    }

    /**
     * A body that isn't valid JSON, or a field whose value can't be read (e.g. "amount": "abc",
     * "type": "SAVINGS", "date": "2026-13-45"). The message names the field's problem.
     */
    @ExceptionHandler(HttpMessageNotReadableException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    public ErrorResponse unreadableBody(HttpMessageNotReadableException e) {
        String field = "";
        if (e.getCause() instanceof JsonMappingException mapping && !mapping.getPath().isEmpty()) {
            String name = mapping.getPath().get(mapping.getPath().size() - 1).getFieldName();
            field = name == null ? "" : name;
        }
        return new ErrorResponse(switch (field) {
            case "amount", "monthlyAmount" -> "Amount must be a number";
            case "intervalWeeks" -> "Repeat every 1 to 52 weeks";
            case "endDate" -> "Enter an end date";
            case "months" -> SavingsGoalService.MONTHS_MESSAGE;
            case "loanAmount" -> "Loan amount must be a number";
            case "termMonths" -> LoanEstimateService.TERM_MESSAGE;
            case "interestRate" -> "Interest rate must be a number";
            case "date" -> "Enter a date";
            case "firstPaymentDate" -> "Enter a first payment date";
            case "type" -> "Choose Income or Expense";
            case "planned" -> "Choose Planned or Unplanned";
            default -> "Request body is not valid";
        });
    }
}
