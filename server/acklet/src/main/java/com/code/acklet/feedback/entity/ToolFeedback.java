package com.code.acklet.feedback.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "feedback")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ToolFeedback {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "scope", length = 16, nullable = false)
    private String scope; // "tool" | "app"

    @Column(name = "tool_id", length = 100)
    private String toolId;

    @Column(name = "tool_version", length = 32)
    private String toolVersion;

    @Column(name = "type", length = 64, nullable = false)
    private String type;

    @Column(name = "message", columnDefinition = "TEXT")
    private String message;

    @Column(name = "email", length = 255)
    private String email;

    @Column(name = "page_path", length = 500)
    private String pagePath;

    @Column(name = "locale", length = 32, nullable = false)
    private String locale;

    @Column(name = "theme", length = 16, nullable = false)
    private String theme;

    @Column(name = "quick_rating", length = 8)
    private String quickRating; // "up" | "down"

    @Column(name = "error_code", length = 64)
    private String errorCode;

    @Column(name = "rating")
    private Integer rating;

    @Column(name = "step_answers", columnDefinition = "TEXT")
    private String stepAnswers;

    @Column(name = "evidence_filename", length = 255)
    private String evidenceFilename;

    @Column(name = "evidence_content_type", length = 100)
    private String evidenceContentType;

    @Column(name = "evidence_size_bytes")
    private Long evidenceSizeBytes;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "user_agent_family", length = 64, nullable = false)
    private String userAgentFamily;

    @Column(name = "ip_hash", length = 64, nullable = false)
    private String ipHash;

    @PrePersist
    protected void onCreate() {
        if (createdAt == null) {
            createdAt = Instant.now();
        }
    }
}
