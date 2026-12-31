package com.code.acklet.tool.tools.compiler.queue;

import org.springframework.amqp.core.Binding;
import org.springframework.amqp.core.BindingBuilder;
import org.springframework.amqp.core.DirectExchange;
import org.springframework.amqp.core.Queue;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.boot.autoconfigure.condition.ConditionalOnClass;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import static com.code.acklet.tool.tools.compiler.queue.CompilerQueueConstants.*;

@Configuration
@ConditionalOnClass(RabbitTemplate.class)
public class RabbitMqCompilerConfig {

    @Bean
    public DirectExchange compilerExecExchange() {
        return new DirectExchange(EXCHANGE_COMPILER, true, false);
    }

    @Bean
    public Queue compilerExecRequestsQueue() {
        return new Queue(QUEUE_EXEC_REQUESTS, true, false, false);
    }

    @Bean
    public Queue compilerExecResultsQueue() {
        return new Queue(QUEUE_EXEC_RESULTS, true, false, false);
    }

    @Bean
    public Binding bindingCompilerExecRequests(Queue compilerExecRequestsQueue, DirectExchange compilerExecExchange) {
        return BindingBuilder.bind(compilerExecRequestsQueue).to(compilerExecExchange).with(QUEUE_EXEC_REQUESTS);
    }

    @Bean
    public Binding bindingCompilerExecResults(Queue compilerExecResultsQueue, DirectExchange compilerExecExchange) {
        return BindingBuilder.bind(compilerExecResultsQueue).to(compilerExecExchange).with(QUEUE_EXEC_RESULTS);
    }
}
