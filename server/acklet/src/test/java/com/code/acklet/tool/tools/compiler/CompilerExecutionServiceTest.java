package com.code.acklet.tool.tools.compiler;

import com.code.acklet.tool.tools.compiler.config.CompilerProperties;
import com.code.acklet.tool.tools.compiler.dto.CompilerModels.CreateExecutionRequest;
import com.code.acklet.tool.tools.compiler.dto.CompilerModels.ExecutionResponse;
import com.code.acklet.tool.tools.compiler.dto.CompilerModels.ExecutionResultMessage;
import com.code.acklet.tool.tools.compiler.service.CompilerErrorLineParser;
import com.code.acklet.tool.tools.compiler.service.CompilerExecutionService;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

class CompilerExecutionServiceTest {

    @Test
    void extractsErrorLinesAcrossMvpLanguages() {
        assertEquals(7, CompilerErrorLineParser.extractErrorLine(
            "python", "", "Traceback (most recent call last):\n  File \"main.py\", line 7, in <module>\nNameError: name 'x' is not defined"
        ));
        assertEquals(4, CompilerErrorLineParser.extractErrorLine(
            "javascript", "", "/sandbox/main.js:4:9\nReferenceError: foo is not defined"
        ));
        assertEquals(5, CompilerErrorLineParser.extractErrorLine(
            "java", "Main.java:5: error: ';' expected", ""
        ));
        assertEquals(6, CompilerErrorLineParser.extractErrorLine(
            "cpp", "main.cpp:6:5: error: expected ';' before 'return'", ""
        ));
        assertEquals(3, CompilerErrorLineParser.extractErrorLine(
            "c", "main.c:3:12: error: undeclared identifier", ""
        ));
        assertNull(CompilerErrorLineParser.extractErrorLine("python", "", ""));
    }

    @Test
    void failsSafelyWithoutHostExecutionWhenSandboxUnconfigured() {
        CompilerProperties props = new CompilerProperties();
        props.setJudge0Url("");
        CompilerExecutionService svc = new CompilerExecutionService(props, null);

        CreateExecutionRequest req = new CreateExecutionRequest("python", "main.py", "print('hi')", "");
        ExecutionResponse res = svc.submit(req);

        assertEquals("SANDBOX_UNAVAILABLE", res.getStatus());
        assertNotNull(res.getId());
        assertEquals(res.getId(), svc.getExecution(res.getId()).getId());
    }

    @Test
    void rejectsComingSoonLanguagesAndOversizedCode() {
        CompilerProperties props = new CompilerProperties();
        props.setMaxCodeBytes(64);
        CompilerExecutionService svc = new CompilerExecutionService(props, null);

        assertThrows(ResponseStatusException.class, () ->
            svc.submit(new CreateExecutionRequest("rust", "main.rs", "fn main() {}", ""))
        );
        assertThrows(ResponseStatusException.class, () ->
            svc.submit(new CreateExecutionRequest("python", "main.py", "x".repeat(200), ""))
        );
    }

    @Test
    void appliesResultMessageWithErrorLineAndTruncatesLargeOutput() {
        CompilerProperties props = new CompilerProperties();
        props.setMaxOutputBytes(32);
        CompilerExecutionService svc = new CompilerExecutionService(props, null);

        ExecutionResponse submitted = svc.submit(new CreateExecutionRequest("python", "main.py", "print(1)", ""));
        UUID id = submitted.getId();

        svc.applyResult(ExecutionResultMessage.builder()
            .executionId(id)
            .status("RUNTIME_ERROR")
            .stdout("a".repeat(100))
            .stderr("  File \"main.py\", line 12, in <module>\nZeroDivisionError")
            .exitCode(1)
            .runtimeMs(45)
            .memoryKb(12000)
            .build());

        ExecutionResponse updated = svc.getExecution(id);
        assertEquals("RUNTIME_ERROR", updated.getStatus());
        assertEquals(12, updated.getErrorLine());
        assertEquals(1, updated.getExitCode());
        assertTrue(updated.getStdout().contains("truncated"));
    }
}
