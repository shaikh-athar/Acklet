package com.code.acklet.shared.security;

import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
import org.springframework.security.web.csrf.CsrfTokenRequestAttributeHandler;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import java.util.List;

@Configuration
@EnableWebSecurity
@EnableMethodSecurity
@RequiredArgsConstructor
public class SecurityConfig {

    private final JwtAuthenticationFilter jwtAuthFilter;
    private final RateLimitingFilter rateLimitingFilter;

    @Bean
    public SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {
        CsrfTokenRequestAttributeHandler requestHandler = new CsrfTokenRequestAttributeHandler();
        requestHandler.setCsrfRequestAttributeName(null);

        http
            .cors(cors -> cors.configurationSource(corsConfigurationSource()))
            .csrf(csrf -> csrf
                .csrfTokenRepository(CookieCsrfTokenRepository.withHttpOnlyFalse())
                .csrfTokenRequestHandler(requestHandler)
                .ignoringRequestMatchers("/api/v1/auth/**", "/api/v1/github/webhooks", "/.well-known/**", "/api/v1/publish/**", "/api/v1/clipboard/**", "/api/v1/qr/**", "/api/v1/qr-links/**", "/q/**", "/qr", "/qr/**", "/s/**", "/api/v1/short-links/**", "/api/v1/temp-codes/**", "/v/**", "/api/v1/converter/**", "/api/file-converter/**", "/api/v1/translate/**", "/api/background-remover/**", "/api/watermark-remover/**", "/api/v1/compiler/**", "/ws/compiler/**", "/api/v1/cloud/**", "/api/v1/integrations/**", "/integrations/**", "/api/feedback", "/api/feedback/**")
            )
            .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            .authorizeHttpRequests(auth -> auth
                // OpenAPI & JWKS documentation
                .requestMatchers("/v3/api-docs/**", "/swagger-ui/**", "/swagger-ui.html", "/.well-known/**").permitAll()
                // Public auth endpoints
                .requestMatchers("/api/v1/auth/**").permitAll()
                // Public privacy-preserving feedback endpoints
                .requestMatchers(HttpMethod.POST, "/api/feedback", "/api/feedback/**").permitAll()
                // Public cloud storage import/export endpoints (anonymous session cookie & authenticated)
                .requestMatchers("/api/v1/cloud/**", "/api/v1/integrations/**", "/integrations/**").permitAll()
                // Public file converter endpoints
                .requestMatchers("/api/v1/converter/**", "/api/file-converter/**").permitAll()
                // Public translate files endpoints
                .requestMatchers("/api/v1/translate/**").permitAll()
                // Public online compiler endpoints (isolated sandboxed execution & shell WS)
                .requestMatchers("/api/v1/compiler/**", "/ws/compiler/**").permitAll()
                // Public background remover & watermark remover endpoints
                .requestMatchers("/api/background-remover/**", "/api/watermark-remover/**").permitAll()
                // Public online clipboard endpoints (anonymous cross-device sharing)
                .requestMatchers("/api/v1/clipboard/**").permitAll()
                // Public dynamic QR short links & anonymous QR generation
                .requestMatchers("/q/**", "/qr", "/qr/**").permitAll()
                .requestMatchers("/api/v1/qr/**").permitAll()
                .requestMatchers("/api/v1/qr-links/**").permitAll()
                // Public temporary expiring barcodes & QR codes
                .requestMatchers("/v/**", "/api/v1/temp-codes/**").permitAll()
                // Public static assets & favicon
                .requestMatchers("/assets/**", "/favicon.ico", "/error").permitAll()
                // Public URL Shortener & redirection
                .requestMatchers("/s/**", "/api/v1/short-links/**").permitAll()
                // Public tools retrieval
                .requestMatchers(HttpMethod.GET, "/api/v1/tools/**").permitAll()
                .requestMatchers(HttpMethod.GET, "/api/v1/categories/**").permitAll()
                // Public community discussions
                .requestMatchers(HttpMethod.GET, "/api/v1/community/**").permitAll()
                // Public blog posts
                .requestMatchers(HttpMethod.GET, "/api/v1/blog/**").permitAll()
                // Public reviews
                .requestMatchers(HttpMethod.GET, "/api/v1/tools/*/reviews").permitAll()
                // Public GitHub webhooks
                .requestMatchers("/api/v1/github/webhooks").permitAll()
                // Fallback: any other request requires authentication
                .anyRequest().authenticated()
            )
            .headers(headers -> headers
                .frameOptions(frame -> frame.deny())
                .contentTypeOptions(contentType -> {})
                .referrerPolicy(referrer -> referrer.policy(org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter.ReferrerPolicy.NO_REFERRER))
                .httpStrictTransportSecurity(hsts -> hsts.includeSubDomains(true).maxAgeInSeconds(31536000))
                .contentSecurityPolicy(csp -> csp.policyDirectives("default-src 'self'; script-src 'self' 'unsafe-inline' https://accounts.google.com https://apis.google.com https://www.gstatic.com https://challenges.cloudflare.com; frame-src 'self' https://accounts.google.com https://docs.google.com https://drive.google.com https://login.microsoftonline.com https://onedrive.live.com https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https:; connect-src 'self' https://acklet.com https://tools.acklet.com https://tool.acklet.com https://api.acklet.com http://localhost:4200 http://tools.localhost:4200 http://tool.localhost:4200 http://tools.localhost:3000 http://localhost:8080 http://*.localhost:8080 https://accounts.google.com https://apis.google.com https://www.googleapis.com https://login.microsoftonline.com https://graph.microsoft.com https://onedrive.live.com https://challenges.cloudflare.com"))
                .permissionsPolicy(permissions -> permissions.policy("camera=(), microphone=(), geolocation=()"))
            )
            .addFilterBefore(rateLimitingFilter, UsernamePasswordAuthenticationFilter.class)
            .addFilterBefore(jwtAuthFilter, UsernamePasswordAuthenticationFilter.class);

        return http.build();
    }

    @Bean
    public CorsConfigurationSource corsConfigurationSource() {
        CorsConfiguration configuration = new CorsConfiguration();
        configuration.setAllowedOriginPatterns(List.of("*"));
        configuration.setAllowedMethods(List.of("GET", "POST", "PUT", "DELETE", "OPTIONS", "PATCH", "HEAD"));
        configuration.setAllowedHeaders(List.of("Authorization", "Content-Type", "X-Requested-With", "Accept", "Origin", "X-Correlation-ID", "X-XSRF-TOKEN", "X-Turnstile-Token", "X-Owner-Token", "X-Manage-Token", "Cache-Control", "Pragma"));
        configuration.setExposedHeaders(List.of("Authorization", "X-Correlation-ID", "X-XSRF-TOKEN", "Retry-After", "X-Owner-Token", "X-Manage-Token", "X-Dropbox-Filename", "X-Dropbox-Path", "X-Drive-Filename", "X-Drive-FileId", "X-Cloud-Provider", "X-Cloud-AccountId", "X-Cloud-Filename", "X-Cloud-FileId", "Content-Disposition"));
        configuration.setAllowCredentials(true);

        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/**", configuration);
        return source;
    }

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }
}
