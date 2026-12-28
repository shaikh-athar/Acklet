package com.code.acklet.tool.tools.gifmaker.dto;

public record GiphyItemDto(
        String id,
        String title,
        String previewUrl,
        String animatedUrl,
        int width,
        int height,
        String attribution
) {}
