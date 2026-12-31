package com.code.acklet.tool.tools.compiler.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public final class CompilerModels {
    private CompilerModels() {}

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class LanguageDto {
        private String id;
        private String name;
        private Integer judge0LanguageId;
        private String version;
        private String extension;
        private String defaultFilename;
        private String status;
        private int sortOrder;
    }

    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    public static class CreateExecutionRequest {
        @NotBlank(message = "languageId is required")
        @Size(max = 24)
        private String languageId;

        @Size(max = 120)
        private String filename;

        @NotBlank(message = "code must not be empty")
        private String code;

        private String stdin = "";
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class ExecutionResponse {
        private UUID id;
        private String languageId;
        private String filename;
        private String status; // QUEUED | RUNNING | COMPLETED | COMPILE_ERROR | RUNTIME_ERROR | TIMEOUT | CANCELED | SANDBOX_UNAVAILABLE
        private String stdout;
        private String stderr;
        private String compileOutput;
        private Integer exitCode;
        private Integer errorLine;
        private Integer runtimeMs;
        private Integer memoryKb;
        private String message;
        private Map<String, Object> trace; // Reserved for Phase 6 Visualize
        private Instant createdAt;
        private Instant completedAt;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class ExecutionTaskMessage {
        private UUID executionId;
        private String languageId;
        private Integer judge0LanguageId;
        private String filename;
        private String code;
        private String stdin;
        private int cpuTimeLimitSeconds;
        private int memoryLimitKb;
        private int maxOutputBytes;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class ExecutionResultMessage {
        private UUID executionId;
        private String status;
        private String stdout;
        private String stderr;
        private String compileOutput;
        private Integer exitCode;
        private Integer runtimeMs;
        private Integer memoryKb;
        private String message;
        private Map<String, Object> trace;
    }

    // ── Phase 4: Snippets & Sharing ──────────────────────────────────────

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class SnippetFileDto {
        @NotBlank(message = "filename is required")
        @Size(max = 120)
        private String filename;

        @NotBlank(message = "languageId is required")
        @Size(max = 24)
        private String languageId;

        private String code;
    }

    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    public static class CreateSnippetRequest {
        @Size(max = 120)
        private String title;

        @NotBlank(message = "languageId is required")
        @Size(max = 24)
        private String languageId;

        private List<SnippetFileDto> files;

        private String stdin = "";

        private boolean isPublic = true;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class SnippetDto {
        private UUID id;
        private String shortCode;
        private String title;
        private String languageId;
        private List<SnippetFileDto> files;
        private String stdin;
        private boolean isPublic;
        private UUID forkedFromId;
        private int viewCount;
        private String shareUrl;
        private boolean ownedByCurrentUser;
        private Instant createdAt;
        private Instant updatedAt;
    }

    // ── Phase 5: Whitelisted Packages & Contact ──────────────────────────

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class PackageDto {
        private String id;
        private String languageId;
        private String name;
        private String version;
        private String description;
        private boolean enabled;
    }

    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    public static class PackageInstallRequest {
        @NotBlank(message = "languageId is required")
        private String languageId;

        @NotBlank(message = "name is required")
        private String name;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class PackageInstallResponse {
        private String packageId;
        private String languageId;
        private String name;
        private String version;
        private boolean installed;
        private String message;
    }

    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    public static class ContactMessageRequest {
        @NotBlank(message = "Name is required")
        @Size(max = 100)
        private String name;

        @NotBlank(message = "Email is required")
        @jakarta.validation.constraints.Email(message = "Enter a valid email address")
        @Size(max = 160)
        private String email;

        @NotBlank(message = "Subject is required")
        @Size(max = 160)
        private String subject;

        @NotBlank(message = "Message is required")
        @Size(max = 4000)
        private String message;

        @Size(max = 24)
        private String languageId;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class ContactMessageResponse {
        private UUID id;
        private boolean emailSent;
        private String message;
        private Instant createdAt;
    }
}
