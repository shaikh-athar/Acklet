package com.code.acklet.docs.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class UrlPreviewResponse {
    private String url;
    private boolean directImage;
    private boolean blockedLocal;
    private String title;
    private String description;
    private String previewImageUrl;
    private String faviconUrl;
}
