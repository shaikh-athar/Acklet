package com.code.acklet.feedback.dto;

import lombok.*;

import java.time.Instant;
import java.util.UUID;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ToolFeedbackResponse {
    private UUID id;
    private String scope;
    private String toolId;
    private String type;
    private String quickRating;
    private Instant createdAt;
}
