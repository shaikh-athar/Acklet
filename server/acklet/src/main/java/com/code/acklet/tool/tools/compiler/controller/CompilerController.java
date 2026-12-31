package com.code.acklet.tool.tools.compiler.controller;

import com.code.acklet.shared.security.RateLimitingService;
import com.code.acklet.tool.tools.compiler.dto.CompilerModels.*;
import com.code.acklet.tool.tools.compiler.service.CompilerContactService;
import com.code.acklet.tool.tools.compiler.service.CompilerExecutionService;
import com.code.acklet.tool.tools.compiler.service.CompilerPackageService;
import com.code.acklet.tool.tools.compiler.service.CompilerSnippetService;
import com.code.acklet.user.entity.User;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/compiler")
public class CompilerController {

    private static final int GUEST_EXEC_LIMIT_PER_MIN = 30;
    private static final int AUTH_EXEC_LIMIT_PER_MIN = 120;

    private final CompilerExecutionService executionService;
    private final CompilerSnippetService snippetService;
    private final CompilerPackageService packageService;
    private final CompilerContactService contactService;
    private final RateLimitingService rateLimitingService;

    @Autowired
    public CompilerController(
        CompilerExecutionService executionService,
        CompilerSnippetService snippetService,
        CompilerPackageService packageService,
        CompilerContactService contactService,
        @Autowired(required = false) RateLimitingService rateLimitingService
    ) {
        this.executionService = executionService;
        this.snippetService = snippetService;
        this.packageService = packageService;
        this.contactService = contactService;
        this.rateLimitingService = rateLimitingService;
    }

    @GetMapping("/languages")
    public List<LanguageDto> listLanguages() {
        return executionService.getLanguages();
    }

    @GetMapping("/health")
    public Map<String, Object> health() {
        return Map.of(
            "enabled", true,
            "sandboxConfigured", executionService.isSandboxConfigured(),
            "rateLimitGuestPerMin", GUEST_EXEC_LIMIT_PER_MIN,
            "rateLimitAuthPerMin", AUTH_EXEC_LIMIT_PER_MIN
        );
    }

    @PostMapping("/executions")
    public ResponseEntity<?> createExecution(
        @Valid @RequestBody CreateExecutionRequest request,
        @AuthenticationPrincipal User currentUser,
        HttpServletRequest httpRequest
    ) {
        if (rateLimitingService != null) {
            boolean isAuth = currentUser != null && currentUser.getId() != null;
            int max = isAuth ? AUTH_EXEC_LIMIT_PER_MIN : GUEST_EXEC_LIMIT_PER_MIN;
            String key = isAuth
                ? "compiler:exec:user:" + currentUser.getId()
                : "compiler:exec:guest:" + resolveClientIp(httpRequest);
            if (!rateLimitingService.isAllowed(key, max, 60)) {
                long retryAfter = rateLimitingService.getRetryAfterSeconds(key, 60);
                return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                    .header(HttpHeaders.RETRY_AFTER, String.valueOf(retryAfter))
                    .body(Map.of(
                        "message",
                        "Rate limit reached (" + max + " runs/min). " +
                            (isAuth ? "Please wait a moment." : "Sign in for 120 runs/min.")
                    ));
            }
        }
        ExecutionResponse res = executionService.submit(request);
        return ResponseEntity.accepted().body(res);
    }

    @GetMapping("/executions/{id}")
    public ExecutionResponse getExecution(@PathVariable UUID id) {
        return executionService.getExecution(id);
    }

    @PostMapping("/executions/{id}/cancel")
    public ExecutionResponse cancelExecution(@PathVariable UUID id) {
        return executionService.cancelExecution(id);
    }

    // ── Phase 4: Snippets & /c/{shortCode} Sharing ───────────────────────

    @PostMapping("/snippets")
    public ResponseEntity<SnippetDto> createSnippet(
        @Valid @RequestBody CreateSnippetRequest request,
        @AuthenticationPrincipal User currentUser,
        HttpServletRequest httpRequest
    ) {
        SnippetDto created = snippetService.createSnippet(request, currentUser, resolveClientIp(httpRequest));
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @GetMapping("/snippets/{code}")
    public SnippetDto getSnippet(
        @PathVariable String code,
        @AuthenticationPrincipal User currentUser
    ) {
        return snippetService.getByShortCode(code, currentUser);
    }

    @PostMapping("/snippets/{code}/fork")
    public ResponseEntity<SnippetDto> forkSnippet(
        @PathVariable String code,
        @AuthenticationPrincipal User currentUser,
        HttpServletRequest httpRequest
    ) {
        SnippetDto forked = snippetService.forkSnippet(code, currentUser, resolveClientIp(httpRequest));
        return ResponseEntity.status(HttpStatus.CREATED).body(forked);
    }

    @GetMapping("/my-snippets")
    public List<SnippetDto> listMySnippets(@AuthenticationPrincipal User currentUser) {
        return snippetService.listMySnippets(currentUser);
    }

    @DeleteMapping("/snippets/{id}")
    public ResponseEntity<Void> deleteSnippet(
        @PathVariable UUID id,
        @AuthenticationPrincipal User currentUser
    ) {
        snippetService.deleteSnippet(id, currentUser);
        return ResponseEntity.noContent().build();
    }

    // ── Phase 5: Whitelisted Packages & Contact ──────────────────────────

    @GetMapping("/packages")
    public List<PackageDto> listPackages(@RequestParam(required = false) String languageId) {
        return packageService.listPackages(languageId);
    }

    @PostMapping("/packages/install")
    public PackageInstallResponse installPackage(@Valid @RequestBody PackageInstallRequest request) {
        return packageService.installWhitelistedPackage(request.getLanguageId(), request.getName());
    }

    @PostMapping("/contact")
    public ResponseEntity<ContactMessageResponse> submitContact(
        @Valid @RequestBody ContactMessageRequest request,
        @AuthenticationPrincipal User currentUser,
        HttpServletRequest httpRequest
    ) {
        ContactMessageResponse res = contactService.submit(request, currentUser, resolveClientIp(httpRequest));
        return ResponseEntity.status(HttpStatus.CREATED).body(res);
    }

    private String resolveClientIp(HttpServletRequest request) {
        if (request == null) return "unknown";
        String xf = request.getHeader("X-Forwarded-For");
        if (xf != null && !xf.isBlank()) {
            return xf.split(",")[0].trim();
        }
        return request.getRemoteAddr() != null ? request.getRemoteAddr() : "unknown";
    }
}
