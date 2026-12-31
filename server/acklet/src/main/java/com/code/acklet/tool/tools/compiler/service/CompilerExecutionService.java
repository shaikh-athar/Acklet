package com.code.acklet.tool.tools.compiler.service;

import com.code.acklet.tool.tools.compiler.config.CompilerProperties;
import com.code.acklet.tool.tools.compiler.dto.CompilerModels.*;
import com.code.acklet.tool.tools.compiler.queue.CompilerQueueConstants;
import lombok.extern.slf4j.Slf4j;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

@Slf4j
@Service
public class CompilerExecutionService {

    private static final int MAX_IN_MEMORY_EXECUTIONS = 500;

    private static final List<LanguageDto> DEFAULT_CATALOG = List.of(
        new LanguageDto("python", "Python", 71, "3.12", "py", "main.py", "active", 1),
        new LanguageDto("javascript", "JavaScript", 63, "Node 20", "js", "main.js", "active", 2),
        new LanguageDto("java", "Java", 62, "21", "java", "Main.java", "active", 3),
        new LanguageDto("c", "C", 50, "GCC 13", "c", "main.c", "active", 4),
        new LanguageDto("cpp", "C++", 54, "G++ 13", "cpp", "main.cpp", "active", 5),
        new LanguageDto("typescript", "TypeScript", 74, "5.x", "ts", "main.ts", "coming_soon", 6),
        new LanguageDto("go", "Go", 60, "1.22", "go", "main.go", "coming_soon", 7),
        new LanguageDto("rust", "Rust", 73, "1.78", "rs", "main.rs", "coming_soon", 8),
        new LanguageDto("kotlin", "Kotlin", 78, "2.0", "kt", "Main.kt", "coming_soon", 9),
        new LanguageDto("r", "R", 80, "4.4", "R", "main.R", "coming_soon", 10),
        new LanguageDto("sql", "SQL", 82, "SQLite 3", "sql", "query.sql", "coming_soon", 11),
        new LanguageDto("html", "HTML", null, "5", "html", "index.html", "coming_soon", 12)
    );

    private final CompilerProperties properties;
    private final RabbitTemplate rabbitTemplate;
    private final Map<UUID, ExecutionResponse> executions = new ConcurrentHashMap<>();
    private final Deque<UUID> insertionOrder = new ArrayDeque<>();

    @Autowired
    public CompilerExecutionService(
        CompilerProperties properties,
        @Autowired(required = false) RabbitTemplate rabbitTemplate
    ) {
        this.properties = properties;
        this.rabbitTemplate = rabbitTemplate;
    }

    public List<LanguageDto> getLanguages() {
        return DEFAULT_CATALOG;
    }

    public boolean isSandboxConfigured() {
        return properties.isEnabled()
            && properties.getJudge0Url() != null
            && !properties.getJudge0Url().isBlank()
            && rabbitTemplate != null;
    }

    public ExecutionResponse submit(CreateExecutionRequest request) {
        String langId = request.getLanguageId().trim().toLowerCase(Locale.ROOT);
        LanguageDto lang = DEFAULT_CATALOG.stream()
            .filter(l -> l.getId().equals(langId))
            .findFirst()
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unsupported language: " + langId));

        if (!"active".equals(lang.getStatus()) || lang.getJudge0LanguageId() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, lang.getName() + " execution is coming soon.");
        }

        byte[] codeBytes = request.getCode().getBytes(StandardCharsets.UTF_8);
        if (codeBytes.length > properties.getMaxCodeBytes()) {
            throw new ResponseStatusException(
                HttpStatus.PAYLOAD_TOO_LARGE,
                "Code exceeds the " + (properties.getMaxCodeBytes() / 1024) + " KB limit."
            );
        }

        String stdin = request.getStdin() == null ? "" : request.getStdin();
        if (stdin.getBytes(StandardCharsets.UTF_8).length > properties.getMaxStdinBytes()) {
            throw new ResponseStatusException(
                HttpStatus.PAYLOAD_TOO_LARGE,
                "Input (stdin) exceeds the " + (properties.getMaxStdinBytes() / 1024) + " KB limit."
            );
        }

        String safeFilename = sanitizeFilename(request.getFilename(), lang.getDefaultFilename());
        UUID id = UUID.randomUUID();
        Instant now = Instant.now();

        // Fail safely without executing untrusted user code on the host JVM when Judge0 CE isn't configured.
        if (!isSandboxConfigured()) {
            log.warn("[Compiler] Sandbox worker not configured for execution {} ({}). Set JUDGE0_URL and start backend/code-exec-worker.", id, lang.getId());
            ExecutionResponse unavailable = ExecutionResponse.builder()
                .id(id)
                .languageId(lang.getId())
                .filename(safeFilename)
                .status("SANDBOX_UNAVAILABLE")
                .stdout("")
                .stderr("")
                .compileOutput("")
                .message("Live code execution is temporarily unavailable. You can still edit, format, visualize, or download your code.")
                .createdAt(now)
                .completedAt(now)
                .build();
            store(unavailable);
            return unavailable;
        }

        ExecutionResponse queued = ExecutionResponse.builder()
            .id(id)
            .languageId(lang.getId())
            .filename(safeFilename)
            .status("QUEUED")
            .stdout("")
            .stderr("")
            .compileOutput("")
            .createdAt(now)
            .build();
        store(queued);

        ExecutionTaskMessage msg = ExecutionTaskMessage.builder()
            .executionId(id)
            .languageId(lang.getId())
            .judge0LanguageId(lang.getJudge0LanguageId())
            .filename(safeFilename)
            .code(request.getCode())
            .stdin(stdin)
            .cpuTimeLimitSeconds(properties.getCpuTimeLimitSeconds())
            .memoryLimitKb(properties.getMemoryLimitKb())
            .maxOutputBytes(properties.getMaxOutputBytes())
            .build();

        try {
            rabbitTemplate.convertAndSend(
                CompilerQueueConstants.EXCHANGE_COMPILER,
                CompilerQueueConstants.QUEUE_EXEC_REQUESTS,
                msg
            );
        } catch (Exception ex) {
            log.error("[Compiler] Failed to enqueue execution {}: {}", id, ex.getMessage());
            ExecutionResponse failed = ExecutionResponse.builder()
                .id(id)
                .languageId(lang.getId())
                .filename(safeFilename)
                .status("SANDBOX_UNAVAILABLE")
                .stdout("")
                .stderr("")
                .compileOutput("")
                .message("Could not reach the execution queue. Please try again shortly.")
                .createdAt(now)
                .completedAt(Instant.now())
                .build();
            store(failed);
            return failed;
        }

        return queued;
    }

    public ExecutionResponse getExecution(UUID id) {
        ExecutionResponse res = executions.get(id);
        if (res == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Execution not found: " + id);
        }
        return res;
    }

    public ExecutionResponse cancelExecution(UUID id) {
        ExecutionResponse current = getExecution(id);
        if ("QUEUED".equals(current.getStatus()) || "RUNNING".equals(current.getStatus())) {
            ExecutionResponse canceled = ExecutionResponse.builder()
                .id(current.getId())
                .languageId(current.getLanguageId())
                .filename(current.getFilename())
                .status("CANCELED")
                .stdout(current.getStdout())
                .stderr(current.getStderr())
                .compileOutput(current.getCompileOutput())
                .message("Execution canceled.")
                .createdAt(current.getCreatedAt())
                .completedAt(Instant.now())
                .build();
            store(canceled);
            return canceled;
        }
        return current;
    }

    public void applyResult(ExecutionResultMessage result) {
        if (result == null || result.getExecutionId() == null) return;
        ExecutionResponse existing = executions.get(result.getExecutionId());
        if (existing == null || "CANCELED".equals(existing.getStatus())) return;

        String stdout = truncateUtf8(result.getStdout(), properties.getMaxOutputBytes());
        String stderr = truncateUtf8(result.getStderr(), properties.getMaxOutputBytes());
        String compileOutput = truncateUtf8(result.getCompileOutput(), properties.getMaxOutputBytes());
        Integer errorLine = CompilerErrorLineParser.extractErrorLine(existing.getLanguageId(), compileOutput, stderr);

        ExecutionResponse updated = ExecutionResponse.builder()
            .id(existing.getId())
            .languageId(existing.getLanguageId())
            .filename(existing.getFilename())
            .status(result.getStatus() == null ? "COMPLETED" : result.getStatus())
            .stdout(stdout)
            .stderr(stderr)
            .compileOutput(compileOutput)
            .exitCode(result.getExitCode())
            .errorLine(errorLine)
            .runtimeMs(result.getRuntimeMs())
            .memoryKb(result.getMemoryKb())
            .message(result.getMessage())
            .trace(result.getTrace())
            .createdAt(existing.getCreatedAt())
            .completedAt(Instant.now())
            .build();
        store(updated);
    }

    private void store(ExecutionResponse response) {
        synchronized (insertionOrder) {
            if (!executions.containsKey(response.getId())) {
                insertionOrder.addLast(response.getId());
                while (insertionOrder.size() > MAX_IN_MEMORY_EXECUTIONS) {
                    UUID oldest = insertionOrder.pollFirst();
                    if (oldest != null) executions.remove(oldest);
                }
            }
        }
        executions.put(response.getId(), response);
    }

    private static String sanitizeFilename(String raw, String fallback) {
        if (raw == null || raw.isBlank()) return fallback;
        String clean = raw.replaceAll("[\\\\/:*?\"<>|]", "").trim();
        return clean.isEmpty() ? fallback : clean.substring(0, Math.min(clean.length(), 120));
    }

    private static String truncateUtf8(String input, int maxBytes) {
        if (input == null) return "";
        byte[] bytes = input.getBytes(StandardCharsets.UTF_8);
        if (bytes.length <= maxBytes) return input;
        return new String(bytes, 0, maxBytes, StandardCharsets.UTF_8) + "\n… [output truncated at 64 KB]";
    }
}
