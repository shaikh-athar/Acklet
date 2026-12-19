package com.code.acklet.vision;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Comparator;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.stream.Stream;

@Slf4j
@Component
@RequiredArgsConstructor
public class VisionCleanupScheduler {

    public interface ExpirableJobRegistry {
        int purgeExpiredJobs();
    }

    private final List<ExpirableJobRegistry> registries = new CopyOnWriteArrayList<>();

    public void register(ExpirableJobRegistry registry) {
        registries.add(registry);
    }

    @Scheduled(fixedDelay = 300_000L)
    public void purgeExpired() {
        int totalPurged = 0;
        for (ExpirableJobRegistry reg : registries) {
            try {
                totalPurged += reg.purgeExpiredJobs();
            } catch (Exception e) {
                log.warn("Error purging expired vision jobs: {}", e.getMessage());
            }
        }
        if (totalPurged > 0) {
            log.info("Purged {} expired vision job(s)", totalPurged);
        }
    }

    public static void deleteDirectoryQuietly(Path dir) {
        if (dir == null || !Files.exists(dir)) {
            return;
        }
        try (Stream<Path> walk = Files.walk(dir)) {
            walk.sorted(Comparator.reverseOrder()).forEach(path -> {
                try {
                    Files.deleteIfExists(path);
                } catch (IOException ignored) {
                }
            });
        } catch (IOException ignored) {
        }
    }
}
