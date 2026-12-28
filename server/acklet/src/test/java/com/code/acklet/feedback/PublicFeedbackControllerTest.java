package com.code.acklet.feedback;

import com.code.acklet.feedback.controller.PublicFeedbackController;
import com.code.acklet.feedback.entity.ToolFeedback;
import com.code.acklet.feedback.repository.ToolFeedbackRepository;
import com.code.acklet.feedback.service.ToolFeedbackService;
import com.code.acklet.shared.security.RateLimitingService;
import com.code.acklet.user.entity.User;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.MediaType;
import org.springframework.http.converter.json.MappingJackson2HttpMessageConverter;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.method.annotation.AuthenticationPrincipalArgumentResolver;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@ExtendWith(MockitoExtension.class)
class PublicFeedbackControllerTest {

    @Mock
    private ToolFeedbackRepository feedbackRepository;

    @Mock
    private RateLimitingService rateLimitingService;

    private ToolFeedbackService service;
    private MockMvc mockMvc;
    private final ObjectMapper objectMapper = new ObjectMapper().registerModule(new JavaTimeModule());

    @BeforeEach
    void setUp() {
        service = new ToolFeedbackService(
                feedbackRepository,
                rateLimitingService,
                "unit-test-salt-key-2026"
        );
        PublicFeedbackController controller = new PublicFeedbackController(service);
        mockMvc = MockMvcBuilders.standaloneSetup(controller)
                .setCustomArgumentResolvers(new AuthenticationPrincipalArgumentResolver())
                .setMessageConverters(new MappingJackson2HttpMessageConverter(objectMapper))
                .build();

        User mockUser = User.builder()
                .id(UUID.randomUUID())
                .email("reviewer@gmail.com")
                .provider("GOOGLE")
                .build();
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(mockUser, null, mockUser.getAuthorities())
        );

        lenient().when(feedbackRepository.countByIpHashAndCreatedAtAfter(anyString(), any(Instant.class)))
                .thenReturn(0L);
        lenient().when(feedbackRepository.existsByIpHashAndToolIdAndQuickRatingIsNotNullAndCreatedAtAfter(
                anyString(), anyString(), any(Instant.class))).thenReturn(false);
        lenient().when(rateLimitingService.isAllowed(anyString(), anyInt(), anyInt()))
                .thenReturn(true);
        lenient().when(feedbackRepository.save(any(ToolFeedback.class))).thenAnswer(inv -> {
            ToolFeedback entity = inv.getArgument(0);
            if (entity.getId() == null) entity.setId(UUID.randomUUID());
            return entity;
        });
    }

    @Test
    void acceptsValidToolFeedbackHashesIpAndParsesBrowserFamilyOnly() throws Exception {
        Map<String, Object> body = Map.of(
                "scope", "tool",
                "toolId", "qr-generator",
                "toolVersion", "1.0.0",
                "type", "Bug or error",
                "message", "Downloading SVG fails when high margin is enabled.",
                "errorCode", "VALIDATION_FAILED",
                "locale", "en-US",
                "theme", "dark"
        );

        mockMvc.perform(post("/api/feedback")
                        .contentType(MediaType.APPLICATION_JSON)
                        .header("User-Agent", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
                        .header("X-Forwarded-For", "203.0.113.42, 10.0.0.1")
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.scope").value("tool"))
                .andExpect(jsonPath("$.data.toolId").value("qr-generator"));

        ArgumentCaptor<ToolFeedback> captor = ArgumentCaptor.forClass(ToolFeedback.class);
        verify(feedbackRepository).save(captor.capture());
        ToolFeedback saved = captor.getValue();

        assertEquals("tool", saved.getScope());
        assertEquals("qr-generator", saved.getToolId());
        assertEquals("Chrome", saved.getUserAgentFamily());
        assertNull(saved.getPagePath());
        assertNotNull(saved.getIpHash());
        assertEquals(64, saved.getIpHash().length());
        assertFalse(saved.getIpHash().contains("203.0.113.42"));
    }

    @Test
    void acceptsAppFeedbackAndStripsQueryAndHashFromPagePath() throws Exception {
        Map<String, Object> body = Map.of(
                "scope", "app",
                "type", "Suggestion for Acklet",
                "message", "Add batch presets on the home grid.",
                "pagePath", "/?category=utilities#search",
                "locale", "en",
                "theme", "light"
        );

        mockMvc.perform(post("/api/feedback")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.scope").value("app"));

        ArgumentCaptor<ToolFeedback> captor = ArgumentCaptor.forClass(ToolFeedback.class);
        verify(feedbackRepository).save(captor.capture());
        assertNull(captor.getValue().getToolId());
        assertEquals("/", captor.getValue().getPagePath());
    }

    @Test
    void rejectsUnknownOrSoftDisabledToolIds() throws Exception {
        for (String badToolId : new String[]{"unknown-tool", "airvault", "does-not-exist"}) {
            Map<String, Object> body = Map.of(
                    "scope", "tool",
                    "toolId", badToolId,
                    "type", "Works well",
                    "message", "Testing unknown tool rejection."
            );

            mockMvc.perform(post("/api/feedback")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(body)))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.success").value(false));
        }

        verify(feedbackRepository, never()).save(any());
    }

    @Test
    void rejectsMessageOver1000Characters() throws Exception {
        String tooLong = "a".repeat(1001);
        Map<String, Object> body = Map.of(
                "scope", "app",
                "type", "Other",
                "message", tooLong
        );

        mockMvc.perform(post("/api/feedback")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.success").value(false));

        verify(feedbackRepository, never()).save(any());
    }

    @Test
    void rejectsUnknownTypeAndInvalidEmail() throws Exception {
        Map<String, Object> badType = Map.of(
                "scope", "tool",
                "toolId", "clipboard",
                "type", "NotARealType",
                "message", "Hello"
        );
        mockMvc.perform(post("/api/feedback")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(badType)))
                .andExpect(status().isBadRequest());

        Map<String, Object> badEmail = Map.of(
                "scope", "app",
                "type", "Other",
                "message", "Hello",
                "email", "not-an-email"
        );
        mockMvc.perform(post("/api/feedback")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(badEmail)))
                .andExpect(status().isBadRequest());
    }

    @Test
    void enforcesHourlyLimitAndPerToolQuickRatingCooldown() throws Exception {
        when(feedbackRepository.countByIpHashAndCreatedAtAfter(anyString(), any(Instant.class)))
                .thenReturn(5L);

        Map<String, Object> body = Map.of(
                "scope", "app",
                "type", "Something works well",
                "message", "Great platform!"
        );

        mockMvc.perform(post("/api/feedback")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isTooManyRequests())
                .andExpect(header().exists("Retry-After"));

        when(feedbackRepository.countByIpHashAndCreatedAtAfter(anyString(), any(Instant.class)))
                .thenReturn(1L);
        when(feedbackRepository.existsByIpHashAndToolIdAndQuickRatingIsNotNullAndCreatedAtAfter(
                anyString(), eq("clipboard"), any(Instant.class))).thenReturn(true);

        Map<String, Object> quickBody = Map.of(
                "scope", "tool",
                "toolId", "clipboard",
                "type", "works well",
                "quickRating", "up"
        );

        mockMvc.perform(post("/api/feedback")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(quickBody)))
                .andExpect(status().isTooManyRequests());
    }

    @Test
    void acceptsJourneyPayloadWithStepAnswersAndValidatesEvidenceUpload() throws Exception {
        Map<String, Object> journeyBody = Map.of(
                "scope", "tool",
                "toolId", "temp-email",
                "type", "Works well",
                "rating", 5,
                "stepAnswers", Map.of("q_rating", 5, "q_liked", "Fast & simple"),
                "locale", "fr",
                "theme", "light"
        );

        mockMvc.perform(post("/api/feedback")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(journeyBody)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.toolId").value("temp-email"));

        ArgumentCaptor<ToolFeedback> captor = ArgumentCaptor.forClass(ToolFeedback.class);
        verify(feedbackRepository).save(captor.capture());
        assertEquals(5, captor.getValue().getRating());
        assertNotNull(captor.getValue().getStepAnswers());
        assertTrue(captor.getValue().getStepAnswers().contains("Fast & simple"));

        MockMultipartFile validPng = new MockMultipartFile(
                "file", "issue.png", "image/png", new byte[]{1, 2, 3, 4}
        );
        mockMvc.perform(multipart("/api/feedback/evidence").file(validPng))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.filename").value("issue.png"));

        MockMultipartFile unsupportedTxt = new MockMultipartFile(
                "file", "notes.txt", "text/plain", new byte[]{1, 2, 3}
        );
        mockMvc.perform(multipart("/api/feedback/evidence").file(unsupportedTxt))
                .andExpect(status().isBadRequest());

        byte[] oversized = new byte[(5 * 1024 * 1024) + 1];
        MockMultipartFile tooBig = new MockMultipartFile(
                "file", "huge.png", "image/png", oversized
        );
        mockMvc.perform(multipart("/api/feedback/evidence").file(tooBig))
                .andExpect(status().isBadRequest());
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void acceptsTranslateFilesToolFeedbackAndRejectsUnauthenticatedWith401() throws Exception {
        Map<String, Object> translateBody = Map.of(
                "scope", "tool",
                "toolId", "translate-files",
                "type", "Works well",
                "message", "Gujarati to Hindi layout preservation worked cleanly."
        );
        mockMvc.perform(post("/api/feedback")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(translateBody)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.toolId").value("translate-files"));

        SecurityContextHolder.clearContext();

        mockMvc.perform(post("/api/feedback")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(translateBody)))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.success").value(false));

        MockMultipartFile validPng = new MockMultipartFile("file", "issue.png", "image/png", new byte[]{1, 2});
        mockMvc.perform(multipart("/api/feedback/evidence").file(validPng))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.success").value(false));
    }
}
