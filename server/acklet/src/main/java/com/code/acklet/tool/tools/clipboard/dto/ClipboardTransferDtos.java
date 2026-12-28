package com.code.acklet.tool.tools.clipboard.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.ArrayList;
import java.util.List;

public final class ClipboardTransferDtos {

    private ClipboardTransferDtos() {}

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class ClipboardTransferRequest {
        private String sourceCode;
        private String sourcePin;
        private String targetCode;
        private String targetPin;
        private boolean createTargetIfMissing;
        private String targetTitle;
        private String targetVisibility; // PUBLIC_CODE | PRIVATE
        @Builder.Default
        private List<String> itemIds = new ArrayList<>();
        @Builder.Default
        private String textConflictMode = "SKIP"; // SKIP | APPEND | REPLACE
        @Builder.Default
        private String fileConflictMode = "SKIP"; // SKIP | RENAME
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class ClipboardTransferItemResult {
        private String sourceItemId;
        private String targetItemId;
        private String name;
        private String itemType;
        private String status; // IMPORTED | EXPORTED | SKIPPED_DUPLICATE | CONFLICT | FAILED
        private String message;
        private ClipboardItemDto item;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class ClipboardTransferResponse {
        private String sourceCode;
        private String targetCode;
        private boolean targetCreated;
        private int succeededCount;
        private int skippedCount;
        private int failedCount;
        @Builder.Default
        private List<ClipboardTransferItemResult> results = new ArrayList<>();
        private ClipboardShareDto targetShare;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class UpdateShareSettingsRequest {
        private String title;
        private String visibility; // PUBLIC_CODE | PRIVATE
        private String pin;
        private boolean clearPin;
    }
}
