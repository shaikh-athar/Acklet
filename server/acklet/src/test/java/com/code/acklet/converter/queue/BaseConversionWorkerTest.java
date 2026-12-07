package com.code.acklet.converter.queue;

import com.code.acklet.converter.ConversionOptions;
import com.code.acklet.converter.ConversionStatus;
import com.code.acklet.converter.FileConverterJobService;
import com.code.acklet.converter.FileJobItem;
import com.code.acklet.converter.exception.JobNotFoundException;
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

    @Test
    @DisplayName("processTask maps NO_TABLE_FOUND spreadsheet rejection as permanent failure without retrying")
    void testProcessTask_PermanentNoTableFoundStopsWithoutRetry() throws Exception {
        ConversionTaskMessage msg = ConversionTaskMessage.builder()
                .jobId("job-456")
                .fileId("file-tableless")
                .attempt(1)
                .queue("fc.convert.excel")
                .options(new ConversionOptions())
                .build();

        when(jobService.getFileItem("job-456", "file-tableless")).thenReturn(
                FileJobItem.builder().status(ConversionStatus.PROCESSING).build()
        );

        doThrow(new RuntimeException("We couldn't find a table in this file, so there is nothing to put in a spreadsheet."))
                .when(jobService).processFileTask(any(), any(), any());

        worker.processTask(msg, channel, 103L);

        verify(jobService).markFileFailed(
                eq("job-456"),
                eq("file-tableless"),
                eq("NO_TABLE_FOUND"),
                eq("We couldn't find a table in this file, so there is nothing to put in a spreadsheet.")
        );
        verify(jobService, never()).recordFileAttempt(any(), any(), anyInt(), any());
        verify(producer, never()).routeToRetry(any(), any());
        verify(producer).routeToDlq(msg);
        verify(channel).basicAck(103L, false);
    }

    @Test
    @DisplayName("processTask skips CANCELLED files cleanly without running or retrying")
    void testProcessTask_SkipsCancelledFileCleanly() throws Exception {
        ConversionTaskMessage msg = ConversionTaskMessage.builder()
                .jobId("job-cancel")
                .fileId("file-cancel")
                .attempt(1)
                .queue("fc.convert.office")
                .options(new ConversionOptions())
                .build();

        when(jobService.getFileItem("job-cancel", "file-cancel")).thenReturn(
                FileJobItem.builder().status(ConversionStatus.CANCELLED).build()
        );

        worker.processTask(msg, channel, 104L);

        verify(jobService, never()).processFileTask(any(), any(), any());
        verify(producer, never()).routeToRetry(any(), any());
        verify(producer, never()).routeToDlq(any());
        verify(channel).basicAck(104L, false);
    }

    @Test
    @DisplayName("processTask maps unavailable runtime messages with word 'Conversion' to ENGINE_UNAVAILABLE instead of TEMP_IO")
    void testProcessTask_DoesNotMisclassifyConversionWordAsTempIo() throws Exception {
        ConversionTaskMessage msg = ConversionTaskMessage.builder()
                .jobId("job-789")
                .fileId("file-docx")
                .attempt(1)
                .queue("fc.convert.office")
                .options(new ConversionOptions())
                .build();

        when(jobService.getFileItem("job-789", "file-docx")).thenReturn(
                FileJobItem.builder().status(ConversionStatus.PROCESSING).build()
        );

        doThrow(new RuntimeException("CONVERSION_FAILED: Conversion failed: This conversion is not available right now. Choose another format."))
                .when(jobService).processFileTask(any(), any(), any());

        worker.processTask(msg, channel, 105L);

        verify(jobService).markFileFailed(
                eq("job-789"),
                eq("file-docx"),
                eq("ENGINE_UNAVAILABLE"),
                eq("This conversion is not available right now. Choose another format.")
        );
        verify(producer, never()).routeToRetry(any(), any());
        verify(producer).routeToDlq(msg);
        verify(channel).basicAck(105L, false);
    }

    @Test
    @DisplayName("processTask acks cleanly when JobNotFoundException is thrown for purged or cancelled job")
    void testProcessTask_AcksPurgedJobWithoutThrowingOrRetrying() throws Exception {
        ConversionTaskMessage msg = ConversionTaskMessage.builder()
                .jobId("job-purged")
                .fileId("file-purged")
                .attempt(1)
                .queue("fc.convert.office")
                .options(new ConversionOptions())
                .build();

        when(jobService.getFileItem("job-purged", "file-purged"))
                .thenThrow(new JobNotFoundException("Conversion job not found or expired: job-purged"));

        worker.processTask(msg, channel, 106L);

        verify(jobService, never()).processFileTask(any(), any(), any());
        verify(producer, never()).routeToRetry(any(), any());
        verify(producer, never()).routeToDlq(any());
        verify(channel).basicAck(106L, false);
    }

    @Test
    @DisplayName("processTask acks cleanly if job is purged mid-flight during conversion")
    void testProcessTask_AcksWhenPurgedMidFlight() throws Exception {
        ConversionTaskMessage msg = ConversionTaskMessage.builder()
                .jobId("job-mid")
                .fileId("file-mid")
                .attempt(1)
                .queue("fc.convert.office")
                .options(new ConversionOptions())
                .build();

        when(jobService.getFileItem("job-mid", "file-mid"))
                .thenReturn(FileJobItem.builder().status(ConversionStatus.PROCESSING).build())
                .thenThrow(new JobNotFoundException("Conversion job not found or expired: job-mid"));

        doThrow(new JobNotFoundException("Conversion job not found or expired: job-mid"))
                .when(jobService).processFileTask(any(), any(), any());

        worker.processTask(msg, channel, 107L);

        verify(producer, never()).routeToRetry(any(), any());
        verify(producer, never()).routeToDlq(any());
        verify(channel).basicAck(107L, false);
    }
}
