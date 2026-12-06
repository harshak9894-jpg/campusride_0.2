package com.campusride.auth.model;

import java.util.UUID;

public final class AuthResponses {
    private AuthResponses() {}

    public record CurrentUser(UUID userId, String fullName, String email, String role) {}
    public record CsrfToken(String token) {}
    public record ApiError(String error) {}
}
