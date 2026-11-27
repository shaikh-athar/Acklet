package com.code.acklet.publisher.controller;

import com.code.acklet.docs.dto.MediaUploadResponse;
import com.code.acklet.publisher.service.PublisherService;
import com.code.acklet.shared.exception.GlobalExceptionHandler;
import com.code.acklet.tool.dto.SaveToolDocumentationRequest;
import com.code.acklet.tool.dto.ToolResponse;
import com.code.acklet.tool.mapper.ToolMapper;
import com.code.acklet.tool.service.ToolPublishingService;
import com.code.acklet.user.entity.User;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.core.MethodParameter;
import org.springframework.http.MediaType;
import org.springframework.http.converter.json.MappingJackson2HttpMessageConverter;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.support.WebDataBinderFactory;
import org.springframework.web.context.request.NativeWebRequest;
import org.springframework.web.method.support.HandlerMethodArgumentResolver;
import org.springframework.web.method.support.ModelAndViewContainer;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@ExtendWith(MockitoExtension.class)
class PublisherControllerTest {

    private MockMvc mockMvc;
    private final ObjectMapper objectMapper = new ObjectMapper();

    @Mock private PublisherService publisherService;
    @Mock private ToolPublishingService toolPublishingService;
    @Mock private ToolMapper toolMapper;

    @InjectMocks
    private PublisherController controller;

    private User publisherUser;

    @BeforeEach
    void setUp() {
        publisherUser = User.builder()
                .id(UUID.randomUUID())
                .email("publisher@acklet.com")
                .role(User.Role.PUBLISHER)
                .build();

        HandlerMethodArgumentResolver authResolver = new HandlerMethodArgumentResolver() {
            @Override
            public boolean supportsParameter(MethodParameter parameter) {
                return parameter.hasParameterAnnotation(AuthenticationPrincipal.class);
            }

            @Override
            public Object resolveArgument(MethodParameter parameter, ModelAndViewContainer mavContainer,
                                          NativeWebRequest webRequest, WebDataBinderFactory binderFactory) {
                return publisherUser;
            }
        };

        mockMvc = MockMvcBuilders.standaloneSetup(controller)
                .setMessageConverters(new MappingJackson2HttpMessageConverter())
                .setControllerAdvice(new GlobalExceptionHandler())
                .setCustomArgumentResolvers(authResolver)
                .build();
    }

    @Test
    void publisherToolDocumentationWorkflowEndpointsRespondCleanly() throws Exception {
        when(toolPublishingService.checkSlugAvailability("datalens"))
                .thenReturn(Map.of("slug", "datalens", "available", true));

        mockMvc.perform(get("/api/v1/publisher/tools/check-slug").param("slug", "datalens"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.available").value(true));

        ToolResponse detail = ToolResponse.builder()
                .name("DataLens")
                .slug("datalens")
                .status("DRAFT")
                .docVersion(2L)
                .build();

        when(toolPublishingService.getMyToolDetail(publisherUser.getId(), "datalens")).thenReturn(detail);
        mockMvc.perform(get("/api/v1/publisher/tools/datalens"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.slug").value("datalens"))
                .andExpect(jsonPath("$.data.docVersion").value(2));

        SaveToolDocumentationRequest saveReq = new SaveToolDocumentationRequest();
        saveReq.setName("DataLens");
        saveReq.setDocVersion(2L);
        saveReq.setDocSections(List.of(objectMapper.readTree("{\"id\":\"s1\",\"type\":\"overview\",\"title\":\"Overview\",\"body\":\"JSON inspector\"}")));

        ToolResponse saved = ToolResponse.builder().name("DataLens").slug("datalens").status("DRAFT").docVersion(3L).build();
        when(toolPublishingService.saveDocumentation(eq(publisherUser.getId()), eq("datalens"), any(SaveToolDocumentationRequest.class)))
                .thenReturn(saved);

        mockMvc.perform(put("/api/v1/publisher/tools/datalens/documentation")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(saveReq)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.docVersion").value(3));

        ToolResponse published = ToolResponse.builder().name("DataLens").slug("datalens").status("ACTIVE").docVersion(3L).build();
        when(toolPublishingService.publish(publisherUser.getId(), "datalens")).thenReturn(published);

        mockMvc.perform(post("/api/v1/publisher/tools/datalens/publish"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("ACTIVE"));

        MockMultipartFile file = new MockMultipartFile("file", "screen.png", "image/png", new byte[]{(byte) 0x89, 0x50, 0x4E, 0x47});
        when(toolPublishingService.uploadToolMedia(eq(publisherUser.getId()), eq("datalens"), any(), eq("IMAGE")))
                .thenReturn(MediaUploadResponse.builder().url("/api/v1/tools/media/screen.png").mediaType("IMAGE").build());

        mockMvc.perform(multipart("/api/v1/publisher/tools/datalens/media").file(file).param("type", "IMAGE"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.url").value("/api/v1/tools/media/screen.png"));
    }
}
