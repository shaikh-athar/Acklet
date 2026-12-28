package com.code.acklet.tool.tools.gifmaker.service;

import lombok.Getter;

@Getter
public class GiphyApiException extends RuntimeException {

    private final int status;
    private final String code;

    public GiphyApiException(int status, String code, String message) {
        super(message);
        this.status = status;
        this.code = code;
    }
}
