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
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import static org.hamcrest.Matchers.hasSize;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@ExtendWith(MockitoExtension.class)
class UnifiedMultiAccountCloudTest {

    @Mock private DropboxApiClient dropboxApiClient;
    @Mock private GoogleDriveApiClient googleDriveApiClient;
    @Mock private OneDriveApiClient oneDriveApiClient;

    private CloudStorageProperties properties;
    private CloudTokenStore tokenStore;
    private CloudAccountManager accountManager;
    private CloudStorageService cloudService;
    private CloudFileImportService importService;
    private MockMvc mockMvc;
    private User userA;

    @BeforeEach
    void setUp() {
        properties = new CloudStorageProperties();
        properties.setEncryptionKey("MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=");
        properties.getGoogle().setClientId("g-client-1");
        properties.getGoogle().setClientSecret("g-secret-1");
        properties.getGoogle().setPickerApiKey("g-picker-key");
        properties.getGoogle().setAppId("520922697605");
        properties.getDropbox().setAppKey("dbx-key-1");
        properties.getDropbox().setAppSecret("dbx-secret-1");

        tokenStore = new CloudTokenStore(properties, new ObjectMapper());
        tokenStore.initEncryptionKey();
        accountManager = new CloudAccountManager(properties, tokenStore, dropboxApiClient, googleDriveApiClient, oneDriveApiClient);
        cloudService = new CloudStorageService(properties, tokenStore, dropboxApiClient, googleDriveApiClient, oneDriveApiClient, accountManager);

        List<CloudStorageProvider> providers = List.of(
                new GoogleDriveProvider(accountManager, googleDriveApiClient),
                new DropboxProvider(accountManager, dropboxApiClient),
                new OneDriveProvider(accountManager, oneDriveApiClient),
                new LocalDeviceProvider()
        );
        importService = new CloudFileImportService(properties, providers);
        CloudHttpSupport support = new CloudHttpSupport(cloudService);
        CloudAccountController controller = new CloudAccountController(accountManager, cloudService, importService, tokenStore, support);

        mockMvc = MockMvcBuilders.standaloneSetup(controller)
                .setCustomArgumentResolvers(new AuthenticationPrincipalArgumentResolver())
                .build();

        userA = User.builder().id(UUID.randomUUID()).email("owner@acklet.com").provider("LOCAL").build();
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(userA, null, userA.getAuthorities())
        );
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void multiAccountGoogleAndDropboxConnectActivatePickerSessionAndIsolateOwners() throws Exception {
        // Connect 2 Google accounts with distinct subs without overwriting
        CloudTokenStore.TokenRecord g1 = tokenStore.storeUnifiedAccountToken(
                "s1", userA.getId(), "GOOGLE", "sub-g1", "g-tok-1", 3600, "g-ref-1",
                "Personal Drive", "personal@gmail.com", null, false, true, CloudStorageService.GOOGLE_SCOPES, Duration.ofDays(30));
        CloudTokenStore.TokenRecord g2 = tokenStore.storeUnifiedAccountToken(
                "s1", userA.getId(), "GOOGLE", "sub-g2", "g-tok-2", 3600, "g-ref-2",
                "Work Drive", "work@company.com", null, false, true, CloudStorageService.GOOGLE_SCOPES, Duration.ofDays(30));

        // Connect 2 Dropbox accounts with distinct dbids
        CloudTokenStore.TokenRecord d1 = tokenStore.storeUnifiedAccountToken(
                "s1", userA.getId(), "DROPBOX", "dbid:1", "d-tok-1", 14400, "d-ref-1",
                "DBX Personal", "dbx1@mail.com", null, false, true, null, Duration.ofDays(30));
        CloudTokenStore.TokenRecord d2 = tokenStore.storeUnifiedAccountToken(
                "s1", userA.getId(), "DROPBOX", "dbid:2", "d-tok-2", 14400, "d-ref-2",
                "DBX Team", "dbx2@mail.com", null, false, true, null, Duration.ofDays(30));

        // OneDrive stays unconfigured until credentials are set
        mockMvc.perform(get("/api/v1/cloud/accounts"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.providers.google.configured").value(true))
                .andExpect(jsonPath("$.providers.google.accounts", hasSize(2)))
                .andExpect(jsonPath("$.providers.google.activeAccountId").value(g2.id()))
                .andExpect(jsonPath("$.providers.dropbox.accounts", hasSize(2)))
                .andExpect(jsonPath("$.providers.dropbox.activeAccountId").value(d2.id()))
                .andExpect(jsonPath("$.providers.onedrive.configured").value(false));

        // Activate g1 & obtain account-specific Picker session (no-store)
        mockMvc.perform(post("/api/v1/cloud/accounts/" + g1.id() + "/activate"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.active").value(true))
                .andExpect(jsonPath("$.email").value("personal@gmail.com"));

        mockMvc.perform(get("/api/v1/cloud/accounts/" + g1.id() + "/picker-session"))
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.accessToken").value("g-tok-1"))
                .andExpect(jsonPath("$.email").value("personal@gmail.com"))
                .andExpect(jsonPath("$.developerKey").value("g-picker-key"));

        // Common import from Google account g2 uses g-tok-2 (no cross-account token leakage)
        when(googleDriveApiClient.streamDownloadFile("g-tok-2", "file-9", "notes.docx", null))
                .thenReturn(new GoogleDriveApiClient.StreamedDriveFile(
                        "file-9", "notes.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                        5, new ByteArrayInputStream("hello".getBytes(StandardCharsets.UTF_8))));

        MvcResult importRes = mockMvc.perform(post("/api/v1/cloud/import")
                        .contentType("application/json")
                        .content("{\"provider\":\"google\",\"accountId\":\"" + g2.id() + "\",\"fileId\":\"file-9\",\"fileName\":\"notes.docx\"}"))
                .andExpect(request().asyncStarted())
                .andReturn();

        mockMvc.perform(asyncDispatch(importRes))
                .andExpect(status().isOk())
                .andExpect(header().string("X-Cloud-Provider", "google"))
                .andExpect(header().string("X-Cloud-AccountId", g2.id()))
                .andExpect(content().string("hello"));

        // Cross-user isolation: User B cannot activate, read picker-session, or disconnect User A's accounts
        User userB = User.builder().id(UUID.randomUUID()).email("other@acklet.com").provider("LOCAL").build();
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(userB, null, userB.getAuthorities())
        );
        mockMvc.perform(get("/api/v1/cloud/accounts/" + d1.id() + "/picker-session")).andExpect(status().isNotFound());
        mockMvc.perform(post("/api/v1/cloud/accounts/" + g1.id() + "/activate")).andExpect(status().isNotFound());
        mockMvc.perform(delete("/api/v1/cloud/accounts/" + g1.id())).andExpect(status().isNotFound());
    }

    @Test
    void expiredAndDisconnectedAccountsHandlingAndCommonPipelineValidation() {
        // Enable OneDrive credentials specifically for isolated provider test
        properties.getOnedrive().setClientId("od-client-1");
        properties.getOnedrive().setClientSecret("od-secret-1");

        String odUrl = cloudService.buildOneDriveAuthUrl("s-od", userA.getId(), "http://tools.localhost:4200", true, null, null);
        assertTrue(odUrl.contains("login.microsoftonline.com/common/oauth2/v2.0/authorize"));
        assertTrue(odUrl.contains("Files.Read"));

        CloudTokenStore.TokenRecord odAcc = tokenStore.storeUnifiedAccountToken(
                "s-od", userA.getId(), "ONEDRIVE", "ms-oid-1", "od-tok-1", 3600, "od-ref-1",
                "MS User", "ms@outlook.com", null, false, true, "Files.Read", Duration.ofDays(30));

        // Common batch import with OneDrive + partial failure handling
        when(oneDriveApiClient.streamDownloadFile("od-tok-1", "item-ok", "deck.pdf", "application/pdf"))
                .thenReturn(new OneDriveApiClient.StreamedOneDriveFile(
                        "item-ok", "deck.pdf", "application/pdf", 3,
                        new ByteArrayInputStream("pdf".getBytes(StandardCharsets.UTF_8))));
        when(oneDriveApiClient.streamDownloadFile("od-tok-1", "item-missing", "gone.pdf", "application/pdf"))
                .thenThrow(new DropboxApiClient.CloudApiException(404, "FILE_NOT_FOUND", "Missing in OneDrive", null));

        CloudFileImportService.ValidatedBatchSummary summary = importService.prepareBatch(
                CloudProviderType.ONEDRIVE, "s-od", userA.getId(), odAcc.id(),
                List.of(
                        new CloudFileImportService.ImportItemSpec("item-ok", "deck.pdf", "application/pdf"),
                        new CloudFileImportService.ImportItemSpec("item-missing", "gone.pdf", "application/pdf")
                ),
                Set.of("pdf"), Set.of("application/pdf")
        );
        assertEquals(1, summary.imported().size());
        assertEquals(1, summary.failed().size());
        assertEquals("FILE_NOT_FOUND", summary.failed().get(0).code());

        // LocalDeviceProvider returns unified CloudImportedFile shape
        LocalDeviceProvider localProvider = new LocalDeviceProvider();
        CloudImportedFile localFile = localProvider.wrapMultipart(
                new MockMultipartFile("file", "photo.png", "image/png", "img".getBytes(StandardCharsets.UTF_8)));
        assertEquals(CloudProviderType.LOCAL, localFile.provider());
        assertEquals("photo.png", localFile.fileName());

        // Failed refresh transitions account to RECONNECT_REQUIRED while keeping it visible (active=false)
        tokenStore.markAccountNeedsReconnect("s-od", userA.getId(), "ONEDRIVE", "ms-oid-1", CloudConnectionStatus.RECONNECT_REQUIRED);
        Map<String, Object> snap = accountManager.buildProviderSnapshot("s-od", userA.getId(), CloudProviderType.ONEDRIVE, java.time.Instant.now());
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> odList = (List<Map<String, Object>>) snap.get("accounts");
        assertEquals(1, odList.size());
        assertEquals("RECONNECT_REQUIRED", odList.get(0).get("status"));
        assertFalse((Boolean) odList.get(0).get("active"));
        assertNull(snap.get("activeAccountId"));

        // Disconnect removes individual account cleanly
        assertTrue(accountManager.disconnectAccount("s-od", userA.getId(), odAcc.id()));
        assertTrue(tokenStore.listAccounts("s-od", userA.getId(), "ONEDRIVE").isEmpty());
    }

    @Test
    void springInstantiatesCloudBeansWithPrimaryAutowiredConstructor() {
        try (var ctx = new org.springframework.context.annotation.AnnotationConfigApplicationContext()) {
            ctx.registerBean(CloudStorageProperties.class, () -> properties);
            ctx.registerBean(com.fasterxml.jackson.databind.ObjectMapper.class, () -> new com.fasterxml.jackson.databind.ObjectMapper());
            ctx.registerBean(CloudTokenStore.class, () -> tokenStore);
            ctx.registerBean(DropboxApiClient.class, () -> dropboxApiClient);
            ctx.registerBean(GoogleDriveApiClient.class, () -> googleDriveApiClient);
            ctx.registerBean(OneDriveApiClient.class, () -> oneDriveApiClient);
            ctx.register(CloudAccountManager.class, CloudStorageService.class, CloudAccountController.class, CloudHttpSupport.class, CloudFileImportService.class);
            ctx.refresh();

            assertNotNull(ctx.getBean(CloudAccountManager.class));
            assertNotNull(ctx.getBean(CloudStorageService.class));
            assertNotNull(ctx.getBean(CloudAccountController.class));
        }
    }
}
