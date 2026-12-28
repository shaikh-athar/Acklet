package com.code.acklet.tool.tools.gifmaker.dto;

import java.util.List;

public record GiphySearchResponseDto(
        List<GiphyItemDto> items,
        int count,
        int totalCount,
        int offset,
        boolean hasMore,
        String attribution
) {}
