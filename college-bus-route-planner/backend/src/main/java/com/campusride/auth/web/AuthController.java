package com.campusride.auth.web;

import com.campusride.auth.model.AuthRequests;
import com.campusride.auth.model.AuthResponses;
import com.campusride.auth.service.PasswordRegistrationService;
import com.campusride.auth.service.AuthSessionService;
import com.campusride.auth.model.AppUserPrincipal;
import jakarta.validation.Valid;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseCookie;
import org.springframework.web.bind.annotation.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.web.authentication.logout.SecurityContextLogoutHandler;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.beans.factory.annotation.Value;

@RestController
@RequestMapping("/api/auth")
public class AuthController {
    private final PasswordRegistrationService registrationService;
    private final AuthSessionService sessionService;
    private final boolean secureCookie;

    public AuthController(PasswordRegistrationService registrationService, AuthSessionService sessionService,
                          @Value("${server.servlet.session.cookie.secure:true}") boolean secureCookie) {
        this.registrationService = registrationService;
        this.sessionService = sessionService;
        this.secureCookie = secureCookie;
    }

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    public AuthResponses.CurrentUser register(@Valid @RequestBody AuthRequests.Register request,
                                              HttpServletRequest servletRequest,
                                              HttpServletResponse servletResponse) {
        var created = registrationService.register(request.email(), request.name(), request.password(), request.confirmPassword());
        AppUserPrincipal principal = sessionService.login(created.email(), request.password(), servletRequest, servletResponse);
        return toResponse(principal);
    }

    @PostMapping("/login")
    public AuthResponses.CurrentUser login(@Valid @RequestBody AuthRequests.Login request,
                                           HttpServletRequest servletRequest,
                                           HttpServletResponse servletResponse) {
        AppUserPrincipal user = sessionService.login(request.email(), request.password(), servletRequest, servletResponse);
        return toResponse(user);
    }

    @PostMapping("/logout")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void logout(HttpServletRequest request, HttpServletResponse response) {
        new SecurityContextLogoutHandler().logout(request, response, null);
        ResponseCookie expiredCookie = ResponseCookie.from("SESSION", "")
                .httpOnly(true).secure(secureCookie).sameSite("Lax").path("/").maxAge(0).build();
        response.addHeader("Set-Cookie", expiredCookie.toString());
    }

    @GetMapping("/me")
    public AuthResponses.CurrentUser currentUser(@AuthenticationPrincipal AppUserPrincipal user) {
        return toResponse(user);
    }

    @GetMapping("/csrf")
    public AuthResponses.CsrfToken csrf(CsrfToken csrfToken) {
        return new AuthResponses.CsrfToken(csrfToken.getToken());
    }

    private static AuthResponses.CurrentUser toResponse(AppUserPrincipal user) {
        return new AuthResponses.CurrentUser(user.id(), user.fullName(), user.email(), user.role().name());
    }
}
