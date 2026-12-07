package com.code.acklet.converter.queue;

import com.code.acklet.converter.ConversionStatus;
import com.code.acklet.converter.FileConverterJobService;
import com.code.acklet.converter.FileJobItem;
import com.code.acklet.converter.exception.JobNotFoundException;
import com.rabbitmq.client.Channel;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.io.IOException;

@Slf4j
@Component
@RequiredArgsConstructor
public class BaseConversionWorker {

    private final FileConverterJobService jobService;
    private final ConversionMessageProducer producer;

    public void processTask(ConversionTaskMessage message, Channel channel, long deliveryTag) throws IOException {
        if (message == null) {
            safeBasicAck(channel, deliveryTag);
            return;
        }
        String jobId = message.getJobId();
        String fileId = message.getFileId();

        log.info("Worker received conversion task: job={}, file={}, attempt={}, queue={}",
                jobId, fileId, message.getAttempt(), message.getQueue());

        // 1. Idempotency & Missing-Job Guard: if job was cancelled/purged/expired or already finished, ack immediately
        FileJobItem item = lookupFileItem(jobId, fileId);
        if (item == null) {
            log.info("Skipping task for missing/purged job={}, file={}; acknowledging without retry.", jobId, fileId);
            safeBasicAck(channel, deliveryTag);
            return;
        }
        if (item.getStatus() == ConversionStatus.DONE
                || item.getStatus() == ConversionStatus.COMPLETED
                || item.getStatus() == ConversionStatus.FAILED
                || item.getStatus() == ConversionStatus.CANCELLED) {
            log.info("Skipping task for file {} in job {} (status={}).", fileId, jobId, item.getStatus());
            safeBasicAck(channel, deliveryTag);
            return;
        }

        try {
            // 2. Execute conversion
            jobService.processFileTask(jobId, fileId, message.getOptions());

            // 3. Output written & job row is DONE -> ack
            safeBasicAck(channel, deliveryTag);
            log.info("Message acked: job={}, file={}", jobId, fileId);

        } catch (JobNotFoundException notFound) {
            log.info("Job {} / file {} was purged during processing; acknowledging without retry.", jobId, fileId);
            safeBasicAck(channel, deliveryTag);
        } catch (Throwable e) {
            FileJobItem latest = lookupFileItem(jobId, fileId);
            if (latest == null || latest.getStatus() == ConversionStatus.CANCELLED) {
                log.info("Conversion cancelled/purged for file {} in job {}; acknowledging without retry.", fileId, jobId);
                safeBasicAck(channel, deliveryTag);
                return;
            }
            String errorCode = resolveErrorCode(e);

            try {
                if (ConverterErrorMapper.isPermanent(errorCode)) {
                    log.warn("Conversion stopped cleanly for file {} (job {}) with permanent code {}: {}", fileId, jobId, errorCode, e.getMessage());
                    jobService.markFileFailed(jobId, fileId, errorCode, ConverterErrorMapper.extractSafeUserMessage(errorCode, e));
                    producer.routeToDlq(message);
                } else {
                    log.error("Conversion failed for file {} (job {}) with code {}: {}", fileId, jobId, errorCode, e.getMessage());
                    if (message.getAttempt() < ConverterQueueConstants.MAX_RETRIES) {
                        String retryQueue = selectRetryQueue(message.getAttempt());
                        message.setAttempt(message.getAttempt() + 1);
                        jobService.recordFileAttempt(jobId, fileId, message.getAttempt(), errorCode);
                        producer.routeToRetry(message, retryQueue);
                    } else {
                        log.warn("Exhausted retries ({}/{}) for file {} in job {}", message.getAttempt(), ConverterQueueConstants.MAX_RETRIES, fileId, jobId);
                        jobService.markFileFailed(jobId, fileId, errorCode, ConverterErrorMapper.extractSafeUserMessage(errorCode, e));
                        producer.routeToDlq(message);
                    }
                }
            } catch (JobNotFoundException purged) {
                log.info("Job {} / file {} purged while recording failure; ignoring.", jobId, fileId);
            } catch (Exception dispatchEx) {
                log.error("Failed handling failure routing for job={}, file={}: {}", jobId, fileId, dispatchEx.getMessage());
            } finally {
                safeBasicAck(channel, deliveryTag);
            }
        }
    }

    private FileJobItem lookupFileItem(String jobId, String fileId) {
        if (jobId == null || fileId == null) {
            return null;
        }
        try {
            return jobService.getFileItem(jobId, fileId);
        } catch (JobNotFoundException ex) {
            return null;
        }
    }

    private void safeBasicAck(Channel channel, long deliveryTag) {
        if (channel == null) return;
        try {
            channel.basicAck(deliveryTag, false);
        } catch (Exception ackEx) {
            log.warn("Could not ack deliveryTag {}: {}", deliveryTag, ackEx.getMessage());
        }
    }

    private String selectRetryQueue(int attempt) {
        return switch (attempt) {
            case 1 -> ConverterQueueConstants.QUEUE_RETRY_5S;
            case 2 -> ConverterQueueConstants.QUEUE_RETRY_30S;
            case 3 -> ConverterQueueConstants.QUEUE_RETRY_120S;
            default -> ConverterQueueConstants.QUEUE_RETRY_5S;
        };
    }

    private String resolveErrorCode(Throwable e) {
        String msg = e.getMessage() != null ? e.getMessage().toUpperCase() : "";
        if (msg.contains("FIND A TABLE") || msg.contains("NO_TABLE_FOUND") || msg.contains("PUT IN A SPREADSHEET")) {
            return "NO_TABLE_FOUND";
        }
        if (msg.contains("NO_SUBTITLE_TIMESTAMPS") || msg.contains("NO VALID TIMESTAMPS") || msg.contains("NO VALID SUBTITLE TIMESTAMPS")) {
            return "NO_SUBTITLE_TIMESTAMPS";
        }
        if (msg.contains("AMBIGUOUS_GEO_COORDINATES")) {
            return "AMBIGUOUS_GEO_COORDINATES";
        }
        if (msg.contains("INVALID_GEO_COORDINATES")) {
            return "INVALID_GEO_COORDINATES";
        }
        if (msg.contains("NO_GEO_COORDINATES")) {
            return "NO_GEO_COORDINATES";
        }
        if (msg.contains("AMBIGUOUS_CALENDAR_DATE")) {
            return "AMBIGUOUS_CALENDAR_DATE";
        }
        if (msg.contains("INVALID_CALENDAR_EVENT")) {
            return "INVALID_CALENDAR_EVENT";
        }
        if (msg.contains("NO_CALENDAR_EVENTS")) {
            return "NO_CALENDAR_EVENTS";
        }
        if (msg.contains("INVALID_CONTACT_RECORD")) {
            return "INVALID_CONTACT_RECORD";
        }
        if (msg.contains("NO_CONTACT_FIELDS")) {
            return "NO_CONTACT_FIELDS";
        }
        if (msg.contains("NO_SELECTABLE_TEXT") || msg.contains("NO SELECTABLE TEXT") || msg.contains("NO TEXT FOUND")) {
            return "NO_SELECTABLE_TEXT";
        }
        if (msg.contains("ENOUGH TEXT") || msg.contains("ENOUGH CONTENT") || msg.contains("AT LEAST ONE SLIDE") || msg.contains("INSUFFICIENT_CONTENT")) {
            return "INSUFFICIENT_CONTENT";
        }
        if (msg.contains("OCR_FAILED") || msg.contains("EXTRACTED FROM THIS SCANNED")) {
            return "OCR_FAILED";
        }
        if (msg.contains("EMPTY_FILE") || msg.contains("IS EMPTY")) {
            return "EMPTY_FILE";
        }
        if (msg.contains("UNSUPPORTED") || e.getClass().getSimpleName().contains("Unsupported")) {
            return "UNSUPPORTED_PAIR";
        }
        if (msg.contains("CORRUPT") || msg.contains("INVALID FORMAT")) {
            return "CORRUPTED_FILE";
        }
        if (msg.contains("ENCRYPT") || msg.contains("PASSWORD")) {
            return "ENCRYPTED_FILE";
        }
        if (msg.contains("SIZE") || msg.contains("TOO LARGE")) {
            return "TOO_LARGE";
        }
        if (msg.contains("SIGNATURE")) {
            return "SIGNATURE_MISMATCH";
        }
        if (msg.contains("TIMEOUT") || e.getClass().getSimpleName().contains("Timeout")) {
            return "TIMEOUT";
        }
        if (msg.contains("BUSY")) {
            return "ENGINE_BUSY";
        }
        if (msg.contains("CRASH") || msg.contains("EXITED")) {
            return "ENGINE_CRASHED";
        }
        if (msg.contains("ENGINE_UNAVAILABLE") || msg.contains("NOT AVAILABLE") || msg.contains("ENGINE_NOT_READY") || msg.contains("NOT RUNNING")) {
            return "ENGINE_UNAVAILABLE";
        }
        if (msg.matches(".*\\b(IO|I/O|IOEXCEPTION)\\b.*") || msg.contains("STORAGE")) {
            return "TEMP_IO";
        }
        return "ENGINE_CRASHED";
    }
}
