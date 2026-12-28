package com.code.acklet.cloud;

import com.code.acklet.user.entity.User;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.method.annotation.AuthenticationPrincipalArgumentResolver;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.UUID;

import static org.hamcrest.Matchers.containsString;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@ExtendWith(MockitoExtension.class)
class GoogleIntegrationControllerTest {

    @Mock
    private DropboxApiClient dropboxApiClient;

    @Mock
    private GoogleDriveApiClient googleDriveApiClient;

    private CloudTokenStore tokenStore;
    private CloudStorageService cloudService;
    private MockMvc mockMvc;
    private User userA;

    @BeforeEach
    void setUp() {
        CloudStorageProperties properties = new CloudStorageProperties();
        properties.setEncryptionKey("MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=");
        properties.getGoogle().setClientId("520922697605-test.apps.googleusercontent.com");
        properties.getGoogle().setClientSecret("test-secret");

        tokenStore = new CloudTokenStore(properties, new ObjectMapper());
        tokenStore.initEncryptionKey();
        cloudService = new CloudStorageService(properties, tokenStore, dropboxApiClient, googleDriveApiClient);
        CloudHttpSupport support = new CloudHttpSupport(cloudService);
        GoogleIntegrationController controller = new GoogleIntegrationController(cloudService, support);

        mockMvc = MockMvcBuilders.standaloneSetup(controller)
                .setCustomArgumentResolvers(new AuthenticationPrincipalArgumentResolver())
                .build();

        userA = User.builder()
                .id(UUID.randomUUID())
                .email("usera@gmail.com")
                .googleId("sub-a")
                .provider("GOOGLE")
                .build();
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(userA, null, userA.getAuthorities())
        );
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void endpointsExposeNoTokensSupportSwitchDropListStreamAndUpload() throws Exception {
        tokenStore.storeAccountToken("s1", userA.getId(), "google", "secret-primary-access", 3600,
                "secret-primary-refresh", "sub-a", "User A", "usera@gmail.com", "https://pic/a.png",
                false, Duration.ofDays(30));

        // 1. GET /integrations/google/accounts returns primary active and NEVER exposes tokens
        MvcResult accRes = mockMvc.perform(get("/integrations/google/accounts"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.activeSource").value("primary"))
                .andExpect(jsonPath("$.primary.email").value("usera@gmail.com"))
                .andExpect(jsonPath("$.primary.active").value(true))
                .andExpect(jsonPath("$.temporary").doesNotExist())
                .andReturn();
        String jsonBody = accRes.getResponse().getContentAsString();
        assertFalse(jsonBody.contains("secret-primary-access"));
        assertFalse(jsonBody.contains("secret-primary-refresh"));

        // 2. POST /integrations/google/switch-account returns OAuth URL with select_account prompt
        mockMvc.perform(post("/integrations/google/switch-account")
                        .contentType("application/json")
                        .content("{\"origin\":\"http://tools.localhost:4200\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.temporary").value(true))
                .andExpect(jsonPath("$.authUrl", containsString("select_account")));

        // Simulate callback saving temporary session account
        tokenStore.storeAccountToken("s1", userA.getId(), "google", "secret-temp-access", 3600,
                "secret-temp-refresh", "sub-b", "User B", "userb@gmail.com", "https://pic/b.png",
                true, Duration.ofHours(1));

        // 3. GET /integrations/google/files browses active (temporary) account
        when(googleDriveApiClient.listFiles("secret-temp-access", "root", "tok2", null, null))
                .thenReturn(new GoogleDriveApiClient.DriveFileListing(
                        List.of(new GoogleDriveApiClient.DriveFileItem("f1", "photo.jpg", "image/jpeg", false, 1024, "", "", "", List.of("root"))),
                        "tok3", "root", "My Drive"
                ));
        mockMvc.perform(get("/integrations/google/files").param("folderId", "root").param("pageToken", "tok2"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.files[0].id").value("f1"))
                .andExpect(jsonPath("$.nextPageToken").value("tok3"));

        // 4. GET /integrations/google/files/{id}/download streams file bytes
        byte[] imgBytes = "hello-drive".getBytes(StandardCharsets.UTF_8);
        when(googleDriveApiClient.streamDownloadFile("secret-temp-access", "f1", null, null))
                .thenReturn(new GoogleDriveApiClient.StreamedDriveFile(
                        "f1", "photo.jpg", "image/jpeg", imgBytes.length, new ByteArrayInputStream(imgBytes)));
        MvcResult dlRes = mockMvc.perform(get("/integrations/google/files/f1/download"))
                .andExpect(request().asyncStarted())
                .andReturn();
        mockMvc.perform(asyncDispatch(dlRes))
                .andExpect(status().isOk())
                .andExpect(header().string("X-Drive-Filename", "photo.jpg"))
                .andExpect(content().bytes(imgBytes));

        // 5. POST /integrations/google/upload uploads to active temporary account
        MockMultipartFile file = new MockMultipartFile("file", "out.png", "image/png", new byte[]{1, 2, 3});
        when(googleDriveApiClient.uploadFile(eq("secret-temp-access"), eq("folder-9"), anyString(), eq("out.png"), anyString(), any()))
                .thenReturn(new DropboxApiClient.UploadedFile("up-1", "out.png", "/Sub/out.png", 3, "https://drive.google.com/file/d/up-1/view"));
        mockMvc.perform(multipart("/integrations/google/upload").file(file).param("folderId", "folder-9"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.ok").value(true))
                .andExpect(jsonPath("$.id").value("up-1"));

        // 6. DELETE /integrations/google/temporary-account reverts active to primary
        mockMvc.perform(delete("/integrations/google/temporary-account"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.activeSource").value("primary"))
                .andExpect(jsonPath("$.primary.active").value(true))
                .andExpect(jsonPath("$.temporary").doesNotExist());

        // 7. Error mapping: 429 includes Retry-After header; 404 returns FILE_NOT_FOUND; 403 returns SCOPE_MISSING
        doThrow(new DropboxApiClient.CloudApiException(429, "RATE_LIMITED", "Rate limited.", 9L))
                .when(googleDriveApiClient).listFiles("secret-primary-access", "root", null, null, null);
        mockMvc.perform(get("/integrations/google/files"))
                .andExpect(status().isTooManyRequests())
                .andExpect(header().string("Retry-After", "9"))
                .andExpect(jsonPath("$.code").value("RATE_LIMITED"));

        doThrow(new DropboxApiClient.CloudApiException(404, "FILE_NOT_FOUND", "Deleted.", null))
                .when(googleDriveApiClient).streamDownloadFile("secret-primary-access", "missing", null, null);
        mockMvc.perform(get("/integrations/google/files/missing/download"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("FILE_NOT_FOUND"));

        doThrow(new DropboxApiClient.CloudApiException(403, "SCOPE_MISSING", "Missing scope.", null))
                .when(googleDriveApiClient).listFiles("secret-primary-access", "root", null, null, null);
        mockMvc.perform(get("/integrations/google/files"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("SCOPE_MISSING"))
                .andExpect(jsonPath("$.needsReconsent").value(true));

        // 8. Cross-user isolation: another authenticated user cannot see User A's accounts
        User userB = User.builder()
                .id(UUID.randomUUID())
                .email("userb@example.com")
                .provider("LOCAL")
                .build();
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(userB, null, userB.getAuthorities())
        );
        mockMvc.perform(get("/integrations/google/accounts"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.activeSource").value("none"))
                .andExpect(jsonPath("$.primary").doesNotExist())
                .andExpect(jsonPath("$.temporary").doesNotExist());

        // 9. Cloud export upload requires authenticated Google login (401 when anonymous)
        SecurityContextHolder.clearContext();
        mockMvc.perform(multipart("/integrations/google/upload").file(file).param("folderId", "folder-9"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("LOGIN_REQUIRED"));
    }
}
