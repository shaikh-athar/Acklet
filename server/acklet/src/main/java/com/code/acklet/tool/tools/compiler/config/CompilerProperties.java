package com.code.acklet.tool.tools.compiler.config;

import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

@Data
@Component
@ConfigurationProperties(prefix = "app.compiler")
public class CompilerProperties {
    /** Enables RabbitMQ + Judge0 CE sandboxed execution. Disabled safely until a sandbox URL is provided. */
    private boolean enabled = true;
    /** Base URL for the isolated Judge0 CE sandbox (e.g. http://127.0.0.1:2358). Never runs code on host JVM. */
    private String judge0Url = "";
    private String judge0ApiKey = "";
    private int maxCodeBytes = 102400; // 100 KB
    private int maxStdinBytes = 65536; // 64 KB
    private int maxOutputBytes = 65536; // 64 KB
    private int cpuTimeLimitSeconds = 10;
    private int memoryLimitKb = 262144; // 256 MB
    private int maxWallTimeSeconds = 15;
}
