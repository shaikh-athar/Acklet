package com.code.acklet.tool.tools.compiler.queue;

import com.code.acklet.tool.tools.compiler.dto.CompilerModels.ExecutionResultMessage;
import com.code.acklet.tool.tools.compiler.service.CompilerExecutionService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.amqp.rabbit.annotation.RabbitListener;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

@Slf4j
@Component
@RequiredArgsConstructor
@ConditionalOnProperty(name = "app.compiler.enabled", havingValue = "true", matchIfMissing = true)
public class CompilerResultListener {

    private final CompilerExecutionService executionService;

    @RabbitListener(queues = CompilerQueueConstants.QUEUE_EXEC_RESULTS)
    public void onResult(ExecutionResultMessage message) {
        if (message == null || message.getExecutionId() == null) return;
        log.debug("[Compiler] Received result for execution {} status={}", message.getExecutionId(), message.getStatus());
        executionService.applyResult(message);
    }
}
