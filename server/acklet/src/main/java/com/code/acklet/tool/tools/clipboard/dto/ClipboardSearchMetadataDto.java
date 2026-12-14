package com.code.acklet.tool.tools.clipboard.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ClipboardSearchMetadataDto {
    private String code;
    private String wordCode;
    private String title;
    private String ownerDisplayName;
    private boolean ownedByCurrentUser;
    private String visibility; // PUBLIC_CODE | PRIVATE
    private String sourceType; // ACKLET | AIRVAULT
    private String status; // ACTIVE | EXPIRED | PIN_REQUIRED | UNAUTHORIZED | NOT_FOUND
    private boolean hasPin;
    private boolean isEncrypted;
    private int itemCount;
    private int textCount;
    private int imageCount;
    private int fileCount;
    private long totalSizeBytes;
    private long maxTotalShareSizeBytes;
    private long remainingBytes;
    private String createdAt;
    private String updatedAt;
    private String expiresAt;
}
