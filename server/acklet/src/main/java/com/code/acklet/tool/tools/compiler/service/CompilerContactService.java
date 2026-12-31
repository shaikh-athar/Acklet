package com.code.acklet.tool.tools.compiler.service;

import com.code.acklet.shared.security.RateLimitingService;
import com.code.acklet.tool.tools.compiler.dto.CompilerModels.ContactMessageRequest;
import com.code.acklet.tool.tools.compiler.dto.CompilerModels.ContactMessageResponse;
import com.code.acklet.user.entity.User;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.UUID;

@Slf4j
@Service
public class CompilerContactService {

    private final JdbcTemplate jdbcTemplate;
    private final JavaMailSender mailSender;
    private final RateLimitingService rateLimitingService;
    private final String notifyTo;

    @Autowired
    public CompilerContactService(
        @Autowired(required = false) JdbcTemplate jdbcTemplate,
        @Autowired(required = false) JavaMailSender mailSender,
        @Autowired(required = false) RateLimitingService rateLimitingService,
        @Value("${app.compiler.contact-email:support@acklet.com}") String notifyTo
    ) {
        this.jdbcTemplate = jdbcTemplate;
        this.mailSender = mailSender;
        this.rateLimitingService = rateLimitingService;
        this.notifyTo = notifyTo;
    }

    public ContactMessageResponse submit(ContactMessageRequest request, User currentUser, String clientIp) {
        if (rateLimitingService != null) {
            String key = "compiler:contact:" + (clientIp == null ? "unknown" : clientIp);
            if (!rateLimitingService.isAllowed(key, 5, 600)) {
                throw new ResponseStatusException(
                    HttpStatus.TOO_MANY_REQUESTS,
                    "Too many contact requests. Please wait a few minutes."
                );
            }
        }

        UUID id = UUID.randomUUID();
        Instant now = Instant.now();
        UUID userId = currentUser != null ? currentUser.getId() : null;

        if (jdbcTemplate != null) {
            try {
                jdbcTemplate.update(
                    """
                    INSERT INTO compiler_contact_messages
                        (id, name, email, subject, message, language_id, user_id, client_ip, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    id,
                    request.getName().trim(),
                    request.getEmail().trim(),
                    request.getSubject().trim(),
                    request.getMessage().trim(),
                    request.getLanguageId(),
                    userId,
                    clientIp,
                    Timestamp.from(now)
                );
            } catch (Exception ex) {
                log.warn("[CompilerContact] DB insert failed for {}: {}", id, ex.getMessage());
            }
        }

        boolean emailSent = sendNotification(request, id);

        return ContactMessageResponse.builder()
            .id(id)
            .emailSent(emailSent)
            .message("Message received. Thank you for reaching out!")
            .createdAt(now)
            .build();
    }

    private boolean sendNotification(ContactMessageRequest request, UUID id) {
        if (mailSender == null) {
            log.info("[CompilerContact] SMTP not configured; stored contact message {}", id);
            return false;
        }
        try {
            SimpleMailMessage msg = new SimpleMailMessage();
            msg.setTo(notifyTo);
            msg.setReplyTo(request.getEmail().trim());
            msg.setSubject("[Online Compiler] " + request.getSubject().trim());
            msg.setText(
                "From: " + request.getName().trim() + " <" + request.getEmail().trim() + ">\n" +
                "Language: " + (request.getLanguageId() == null ? "n/a" : request.getLanguageId()) + "\n" +
                "Message ID: " + id + "\n\n" +
                request.getMessage().trim()
            );
            mailSender.send(msg);
            return true;
        } catch (Exception ex) {
            log.warn("[CompilerContact] Failed sending email for {}: {}", id, ex.getMessage());
            return false;
        }
    }
}
