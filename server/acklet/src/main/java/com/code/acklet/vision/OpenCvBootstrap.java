package com.code.acklet.vision;

import jakarta.annotation.PostConstruct;
import lombok.extern.slf4j.Slf4j;
import nu.pattern.OpenCV;
import org.opencv.core.Core;
import org.springframework.stereotype.Component;

import java.util.concurrent.atomic.AtomicBoolean;

@Slf4j
@Component
public class OpenCvBootstrap {

    private static final AtomicBoolean LOADED = new AtomicBoolean(false);

    @PostConstruct
    public void init() {
        ensureLoaded();
    }

    public static void ensureLoaded() {
        if (LOADED.compareAndSet(false, true)) {
            OpenCV.loadLocally();
            log.info("Loaded OpenCV native library version {}", Core.VERSION);
        }
    }
}
