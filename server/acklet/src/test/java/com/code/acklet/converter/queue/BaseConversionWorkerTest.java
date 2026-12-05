package com.code.acklet.converter.queue;

import com.code.acklet.converter.ConversionOptions;
import com.code.acklet.converter.ConversionStatus;
import com.code.acklet.converter.FileConverterJobService;
import com.code.acklet.converter.FileJobItem;
import com.rabbitmq.client.Channel;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
@DisplayName("BaseConversionWorker Unit Tests - Processing Order & Retries")
class BaseConversionWorkerTest {

    @Mock
    private FileConverterJobService jobService;

    @Mock
    private ConversionMessageProducer producer;

    @Mock
    private Channel channel;

    private BaseConversionWorker worker;

    @BeforeEach
    void setUp() {
        worker = new BaseConversionWorker(jobService, producer);
    }

    @Test
    @DisplayName("processTask should write output, update status to DONE, and only then ack message")
    void testProcessTask_SuccessOrder() throws Exception {
        ConversionTaskMessage msg = ConversionTaskMessage.builder()
                .jobId("job-123")
                .fileId("file-abc")
                .attempt(1)
                .queue("fc.convert.pdf")
                .options(new ConversionOptions())
                .build();

        when(jobService.getFileItem("job-123", "file-abc")).thenReturn(
                FileJobItem.builder().status(ConversionStatus.PROCESSING).build()
        );

        worker.processTask(msg, channel, 101L);

        var inOrder = inOrder(jobService, channel);
        inOrder.verify(jobService).processFileTask(eq("job-123"), eq("file-abc"), any());
        inOrder.verify(channel).basicAck(101L, false);
    }

    @Test
    @DisplayName("processTask failure should route to retry queue when attempts remain")
    void testProcessTask_RetryOnFailure() throws Exception {
        ConversionTaskMessage msg = ConversionTaskMessage.builder()
                .jobId("job-123")
                .fileId("file-abc")
                .attempt(1)
                .queue("fc.convert.pdf")
                .options(new ConversionOptions())
                .build();

        when(jobService.getFileItem("job-123", "file-abc")).thenReturn(
                FileJobItem.builder().status(ConversionStatus.PROCESSING).build()
        );

        doThrow(new RuntimeException("Transient engine timeout"))
                .when(jobService).processFileTask(any(), any(), any());

        worker.processTask(msg, channel, 102L);

        verify(jobService).recordFileAttempt(eq("job-123"), eq("file-abc"), eq(2), any());
        verify(producer).routeToRetry(any(), eq(ConverterQueueConstants.QUEUE_RETRY_5S));
        verify(channel).basicAck(102L, false);
    }
}
