package com.code.acklet.feedback.dto;

import lombok.*;

import java.util.Map;
import java.util.UUID;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ToolFeedbackRequest {
    private String scope;
    private String toolId;
    private String toolVersion;
    private String type;
    private String message;
    private String email;
    private String pagePath;
    private String locale;
    private String theme;
    private String quickRating;
    private String errorCode;
    private Integer rating;
    private Map<String, Object> stepAnswers;
    private UUID evidenceId;
}
