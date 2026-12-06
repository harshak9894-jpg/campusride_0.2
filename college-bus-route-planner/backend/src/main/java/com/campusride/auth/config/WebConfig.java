package com.campusride.auth.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import java.util.List;

@Configuration
public class WebConfig {
    @Bean
    CorsConfigurationSource corsConfigurationSource(
            @Value("${app.frontend-origin:http://localhost:3000}") String frontendOrigin) {
        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();

        CorsConfiguration auth = new CorsConfiguration();
        auth.setAllowedOrigins(List.of(frontendOrigin));
        auth.setAllowedMethods(List.of(HttpMethod.GET.name(), HttpMethod.POST.name(), HttpMethod.OPTIONS.name()));
        auth.setAllowedHeaders(List.of("Content-Type", "X-CSRF-TOKEN"));
        auth.setAllowCredentials(true);
        auth.setMaxAge(3600L);
        source.registerCorsConfiguration("/api/auth/**", auth);

        CorsConfiguration graph = new CorsConfiguration();
        graph.setAllowedOrigins(List.of(frontendOrigin));
        graph.setAllowedMethods(List.of(HttpMethod.GET.name(), HttpMethod.POST.name(),
                HttpMethod.DELETE.name(), HttpMethod.OPTIONS.name()));
        graph.setAllowedHeaders(List.of("Content-Type", "X-CSRF-TOKEN"));
        graph.setAllowCredentials(true);
        graph.setMaxAge(3600L);
        source.registerCorsConfiguration("/api/graph/**", graph);

        return source;
    }
}
