package com.campusride.auth;

import org.springframework.boot.SpringApplication;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;

@SpringBootApplication(scanBasePackages = {"com.campusride.auth", "com.campusride.graph", "com.campusride.health"})
@EnableScheduling
public class AuthApiApplication {
    public static void main(String[] args) {
        boolean provisioning = isProvisioningRequested(args);
        if (provisioning) requireSafeProvisioningArguments(args);
        ConfigurableApplicationContext context = SpringApplication.run(AuthApiApplication.class, args);
        if (provisioning) {
            int exitCode = SpringApplication.exit(context);
            System.exit(exitCode);
        }
    }

    private static boolean isProvisioningRequested(String[] args) {
        return java.util.Arrays.stream(args).anyMatch(argument ->
                argument.equals("--provision-admin") || argument.startsWith("--provision-admin="));
    }

    private static void requireSafeProvisioningArguments(String[] args) {
        requireFlag(args, "--spring.main.web-application-type=none");
        requireFlag(args, "--spring.flyway.enabled=false");
        requireFlag(args, "--app.graph.initialize-on-startup=false");
    }

    private static void requireFlag(String[] args, String expected) {
        if (!java.util.Arrays.asList(args).contains(expected)) {
            throw new IllegalArgumentException("Admin provisioning requires " + expected + ".");
        }
    }
}
