package com.campusride.auth.web;

import com.campusride.auth.model.AuthResponses;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.dao.DataAccessException;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.server.ResponseStatusException;

@RestControllerAdvice
public class ApiExceptionHandler {
    @ExceptionHandler(MethodArgumentNotValidException.class)
    ResponseEntity<AuthResponses.ApiError> invalidRequest(MethodArgumentNotValidException exception) {
        FieldError fieldError = exception.getBindingResult().getFieldErrors().stream().findFirst().orElse(null);
        String message = fieldError == null ? "Please check the submitted information." : fieldError.getDefaultMessage();
        return ResponseEntity.badRequest().body(new AuthResponses.ApiError(message));
    }

    @ExceptionHandler(ResponseStatusException.class)
    ResponseEntity<AuthResponses.ApiError> statusError(ResponseStatusException exception) {
        HttpStatus status = HttpStatus.valueOf(exception.getStatusCode().value());
        String message = exception.getReason() == null ? "The request could not be completed." : exception.getReason();
        return ResponseEntity.status(status).body(new AuthResponses.ApiError(message));
    }

    @ExceptionHandler(DataAccessException.class)
    ResponseEntity<AuthResponses.ApiError> databaseUnavailable(DataAccessException exception) {
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                .body(new AuthResponses.ApiError("Authentication storage is temporarily unavailable."));
    }
}
