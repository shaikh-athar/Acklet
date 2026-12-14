package com.code.acklet.cloud;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class CloudStorageServiceTest {

    @Mock
    private DropboxApiClient dropboxApiClient;

    @Mock
    private GoogleDriveApiClient googleDriveApiClient;

    private CloudStorageProperties properties;
    private CloudTokenStore tokenStore;
    private CloudStorageService service;

    @BeforeEach
    void setUp() {
        properties = new CloudStorageProperties();
        properties.setEncryptionKey("MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=");
        properties.getDropbox().setAppKey("test-app-key");
        properties.getDropbox().setAppSecret("test-app-secret");
        properties.getDropbox().setRedirectUri("http://localhost:8080/api/v1/cloud/dropbox/callback");
        properties.getGoogle().setClientId("520922697605-test.apps.googleusercontent.com");
        properties.getGoogle().setClientSecret("test-google-secret");
        properties.getGoogle().setPickerApiKey("test-picker-key");

        tokenStore = new CloudTokenStore(properties, new ObjectMapper());
        tokenStore.initEncryptionKey();
        service = new CloudStorageService(properties, tokenStore, dropboxApiClient, googleDriveApiClient);
    }

    @Test
    @SuppressWarnings("unchecked")
    void anonymousSessionConnectsListsImportsExportsAndDisconnects() {
        String sessionId = "anon-session-123";

        // 1. Initial status is configured=true, connected=false (OneDrive ignored)
        Map<String, Object> statusBefore = service.getStatus(sessionId, null);
        Map<String, Object> dbxBefore = (Map<String, Object>) statusBefore.get("dropbox");
        Map<String, Object> odBefore = (Map<String, Object>) statusBefore.get("onedrive");
        assertTrue((Boolean) dbxBefore.get("configured"));
        assertFalse((Boolean) dbxBefore.get("connected"));
        assertFalse((Boolean) odBefore.get("configured"));

        // 2. PKCE Auth URL generation preserves origin in allowlist and disables disallowed origin
        String authUrl = service.buildDropboxAuthUrl(sessionId, null, "http://tools.localhost:4200");
        assertTrue(authUrl.contains("client_id=test-app-key"));
        assertTrue(authUrl.contains("code_challenge_method=S256"));
        assertTrue(authUrl.contains("token_access_type=offline"));
        String state = authUrl.substring(authUrl.indexOf("state=") + 6);

        // 3. Callback exchanges code + stores encrypted token for anonymous session
        when(dropboxApiClient.exchangeCode(eq("auth-code-1"), anyString()))
                .thenReturn(new DropboxApiClient.TokenExchangeResult("access-1", 14400, "refresh-1"));
        when(dropboxApiClient.getCurrentAccount("access-1"))
                .thenReturn(new DropboxApiClient.AccountInfo("Test User", "user@example.com"));

        CloudStorageService.CallbackOutcome outcome = service.handleDropboxCallback("auth-code-1", state, null);
        assertTrue(outcome.ok());
        assertEquals("http://tools.localhost:4200", outcome.targetOrigin());

        Map<String, Object> statusAfter = service.getStatus(sessionId, null);
        Map<String, Object> dbxAfter = (Map<String, Object>) statusAfter.get("dropbox");
        assertTrue((Boolean) dbxAfter.get("connected"));
        assertEquals("Test User", dbxAfter.get("accountName"));

        // 4. List & import
        when(dropboxApiClient.listFolder("access-1", "", null)).thenReturn(
                new DropboxApiClient.FolderListing(
                        List.of(new DropboxApiClient.DropboxEntry("id:1", "file", "doc.pdf", "/doc.pdf", "/doc.pdf", 120, "")),
                        null,
                        false
                )
        );
        DropboxApiClient.FolderListing listing = service.listDropboxFiles(sessionId, null, "", null, null);
        assertEquals(1, listing.entries().size());

        when(dropboxApiClient.downloadFile("access-1", "/doc.pdf"))
                .thenReturn(new DropboxApiClient.DownloadedFile("doc.pdf", "/doc.pdf", 3, "abc".getBytes(StandardCharsets.UTF_8)));
        DropboxApiClient.DownloadedFile imported = service.importDropboxFile(sessionId, null, "/doc.pdf");
        assertEquals("doc.pdf", imported.name());

        // 5. Export sanitizes filename and uploads into folder
        when(dropboxApiClient.uploadFile(eq("access-1"), eq("/Acklet Exports/my_report.pdf"), any()))
                .thenReturn(new DropboxApiClient.UploadedFile("id:2", "my_report.pdf", "/Acklet Exports/my_report.pdf", 4, "https://www.dropbox.com/home/Acklet%20Exports"));
        DropboxApiClient.UploadedFile exported = service.exportBytesToDropbox(
                sessionId,
                null,
                "data".getBytes(StandardCharsets.UTF_8),
                "/Acklet Exports",
                "bad/path/my:report.pdf"
        );
        assertEquals("/Acklet Exports/my_report.pdf", exported.pathDisplay());

        // 6. Disconnect revokes & clears token
        service.disconnectDropbox(sessionId, null);
        verify(dropboxApiClient).revokeToken("access-1");
        assertFalse((Boolean) ((Map<String, Object>) service.getStatus(sessionId, null).get("dropbox")).get("connected"));
    }

    @Test
    void refreshesExpiredTokenTransparentlyAndBlocksPathTraversal() {
        String sessionId = "anon-refresh-456";
        tokenStore.storeToken(sessionId, null, "dropbox", "stale-token", 120, "refresh-token-99", "Alex", "a@b.com");

        when(dropboxApiClient.listFolder("stale-token", "", null))
                .thenThrow(new DropboxApiClient.UnauthorizedTokenException("expired"));
        when(dropboxApiClient.refreshToken("refresh-token-99"))
                .thenReturn(new DropboxApiClient.TokenExchangeResult("fresh-token", 14400, ""));
        when(dropboxApiClient.listFolder("fresh-token", "", null))
                .thenReturn(new DropboxApiClient.FolderListing(List.of(), null, false));

        DropboxApiClient.FolderListing listing = service.listDropboxFiles(sessionId, null, "/", null, null);
        assertTrue(listing.entries().isEmpty());
        verify(dropboxApiClient).refreshToken("refresh-token-99");

        assertThrows(DropboxApiClient.CloudApiException.class,
                () -> service.importDropboxFile(sessionId, null, "/../../etc/passwd"));
        assertEquals("https://tools.acklet.com", service.sanitizeAllowedOrigin("https://evil.example.com"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void anonymousSessionConnectsGoogleDriveListsDownloadsExportsAndDisconnects() throws Exception {
        String sessionId = "anon-gdrive-789";

        String authUrl = service.buildGoogleAuthUrl(sessionId, null, "http://tools.localhost:4200");
        assertFalse(authUrl.contains("drive.readonly"));
        assertTrue(authUrl.contains("https%3A%2F%2Fwww.googleapis.com%2Fauth%2Fdrive.file"));
        assertTrue(authUrl.contains("code_challenge_method=S256"));
        assertTrue(authUrl.contains("access_type=offline"));
        String state = authUrl.substring(authUrl.indexOf("state=") + 6);

        when(googleDriveApiClient.exchangeCode(eq("g-code-1"), anyString()))
                .thenReturn(new DropboxApiClient.TokenExchangeResult("g-access-1", 3600, "g-refresh-1"));
        when(googleDriveApiClient.getCurrentGoogleAccount("g-access-1"))
                .thenReturn(new DropboxApiClient.GoogleAccountInfo("sub-1", "Drive User", "drive@example.com", "https://avatar/1.png"));

        CloudStorageService.CallbackOutcome outcome = service.handleGoogleCallback("g-code-1", state, null);
        assertTrue(outcome.ok());
        assertFalse(outcome.temporary());
        assertEquals("http://tools.localhost:4200", outcome.targetOrigin());

        Map<String, Object> status = service.getStatus(sessionId, null);
        Map<String, Object> gStatus = (Map<String, Object>) status.get("google");
        assertTrue((Boolean) gStatus.get("configured"));
        assertTrue((Boolean) gStatus.get("connected"));
        assertFalse(gStatus.containsKey("accessToken"));
        assertFalse(gStatus.containsKey("refreshToken"));
        assertEquals("sub-1", gStatus.get("sub"));
        assertEquals("https://avatar/1.png", gStatus.get("avatarUrl"));

        when(googleDriveApiClient.listFiles("g-access-1", "root", null, null, 25))
                .thenReturn(new GoogleDriveApiClient.DriveFileListing(
                        List.of(new GoogleDriveApiClient.DriveFileItem("f-1", "report.pdf", "application/pdf", false, 4, "2026-12-12T00:00:00Z", "", "", List.of("root"))),
                        "next-page-2",
                        "root",
                        "My Drive"
                ));
        GoogleDriveApiClient.DriveFileListing listing = service.listGoogleFiles(sessionId, null, "root", null, null, 25);
        assertEquals(1, listing.files().size());
        assertEquals("next-page-2", listing.nextPageToken());

        when(googleDriveApiClient.downloadFile("g-access-1", "drive-file-1", "report.pdf", "application/pdf"))
                .thenReturn(new DropboxApiClient.DownloadedFile("report.pdf", "/report.pdf", 4, "pdf!".getBytes(StandardCharsets.UTF_8)));
        DropboxApiClient.DownloadedFile imported = service.importGoogleDriveFile(sessionId, null, "drive-file-1", "report.pdf", "application/pdf");
        assertEquals("report.pdf", imported.name());

        when(googleDriveApiClient.uploadFile(eq("g-access-1"), isNull(), eq("Acklet Exports"), eq("out.png"), eq("image/png"), any()))
                .thenReturn(new DropboxApiClient.UploadedFile("g-out-1", "out.png", "/Acklet Exports/out.png", 3, "https://drive.google.com/file/d/g-out-1/view"));
        DropboxApiClient.UploadedFile exported = service.exportBytesToGoogleDrive(
                sessionId,
                null,
                "png".getBytes(StandardCharsets.UTF_8),
                "Acklet Exports",
                "out.png",
                "image/png"
        );
        assertEquals("g-out-1", exported.id());

        service.disconnectGoogle(sessionId, null);
        verify(googleDriveApiClient).revokeToken("g-access-1");
        assertFalse((Boolean) ((Map<String, Object>) service.getStatus(sessionId, null).get("google")).get("connected"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void loggedInUserAccountResolutionTemporarySwitchAndReturnToDefault() {
        java.util.UUID userId = java.util.UUID.randomUUID();
        com.code.acklet.user.entity.User googleUser = com.code.acklet.user.entity.User.builder()
                .id(userId)
                .email("primary@gmail.com")
                .googleId("primary-sub-123")
                .provider("GOOGLE")
                .build();

        // 1. Signed-in Google user sees their default account (needsConsent=true before Drive OAuth)
        Map<String, Object> before = service.getGoogleAccounts("sess-1", googleUser);
        assertTrue((Boolean) before.get("signedInWithGoogle"));
        assertEquals("none", before.get("activeSource"));
        Map<String, Object> primaryBefore = (Map<String, Object>) before.get("primary");
        assertNotNull(primaryBefore);
        assertEquals("primary@gmail.com", primaryBefore.get("email"));
        assertTrue((Boolean) primaryBefore.get("needsConsent"));

        // Primary auth URL pre-fills login_hint with user's Acklet Google email
        String primaryAuthUrl = service.buildGoogleAuthUrl("sess-1", googleUser, "http://tools.localhost:4200", false);
        assertTrue(primaryAuthUrl.contains("login_hint=primary%40gmail.com"));
        assertFalse(primaryAuthUrl.contains("select_account"));
        String primaryState = extractQueryParam(primaryAuthUrl, "state");

        when(googleDriveApiClient.exchangeCode(eq("p-code"), anyString()))
                .thenReturn(new DropboxApiClient.TokenExchangeResult("p-access", 3600, "p-refresh"));
        when(googleDriveApiClient.getCurrentGoogleAccount("p-access"))
                .thenReturn(new DropboxApiClient.GoogleAccountInfo("primary-sub-123", "Primary Name", "primary@gmail.com", "https://p-avatar"));
        assertTrue(service.handleGoogleCallback("p-code", primaryState, null).ok());

        // 2. Switch to another account (temporary) with prompt=select_account and NO login_hint
        String switchAuthUrl = service.buildGoogleAuthUrl("sess-1", googleUser, "http://tools.localhost:4200", true);
        assertTrue(switchAuthUrl.contains("prompt=select_account+consent"));
        assertFalse(switchAuthUrl.contains("login_hint="));
        String switchState = extractQueryParam(switchAuthUrl, "state");

        when(googleDriveApiClient.exchangeCode(eq("t-code"), anyString()))
                .thenReturn(new DropboxApiClient.TokenExchangeResult("t-access", 3600, "t-refresh"));
        when(googleDriveApiClient.getCurrentGoogleAccount("t-access"))
                .thenReturn(new DropboxApiClient.GoogleAccountInfo("temp-sub-999", "Work Temp", "work@company.com", "https://t-avatar"));
        CloudStorageService.CallbackOutcome switchOutcome = service.handleGoogleCallback("t-code", switchState, null);
        assertTrue(switchOutcome.ok());
        assertTrue(switchOutcome.temporary());

        // Active account is temporary; primary stays intact and unchanged
        Map<String, Object> switched = service.getGoogleAccounts("sess-1", googleUser);
        assertEquals("temporary", switched.get("activeSource"));
        Map<String, Object> primaryMid = (Map<String, Object>) switched.get("primary");
        Map<String, Object> tempMid = (Map<String, Object>) switched.get("temporary");
        assertEquals("primary@gmail.com", primaryMid.get("email"));
        assertFalse((Boolean) primaryMid.get("active"));
        assertEquals("work@company.com", tempMid.get("email"));
        assertTrue((Boolean) tempMid.get("active"));

        // Drive operations route to temporary access token, not primary
        when(googleDriveApiClient.listFiles("t-access", "root", null, null, null))
                .thenReturn(new GoogleDriveApiClient.DriveFileListing(List.of(), null, "root", "My Drive"));
        service.listGoogleFiles("sess-1", userId, "root", null, null, null);
        verify(googleDriveApiClient).listFiles("t-access", "root", null, null, null);

        // 3. Another user cannot access this user's accounts
        com.code.acklet.user.entity.User otherUser = com.code.acklet.user.entity.User.builder()
                .id(java.util.UUID.randomUUID())
                .email("other@gmail.com")
                .provider("LOCAL")
                .build();
        Map<String, Object> otherAccounts = service.getGoogleAccounts("sess-1", otherUser);
        assertEquals("none", otherAccounts.get("activeSource"));
        assertNull(otherAccounts.get("primary"));
        assertNull(otherAccounts.get("temporary"));

        // 4. Return to default drops temporary and restores primary as active
        service.dropTemporaryGoogleAccount("sess-1", userId);
        verify(googleDriveApiClient).revokeToken("t-access");
        Map<String, Object> restored = service.getGoogleAccounts("sess-1", googleUser);
        assertEquals("primary", restored.get("activeSource"));
        assertNull(restored.get("temporary"));
        assertTrue((Boolean) ((Map<String, Object>) restored.get("primary")).get("active"));
    }

    @Test
    void expiredTemporaryAccountFallsBackToPrimaryAndLogoutClearsTemporary() {
        java.util.UUID userId = java.util.UUID.randomUUID();
        tokenStore.storeAccountToken("sess-exp", userId, "google", "p-acc", 3600, "p-ref",
                "sub-p", "Primary", "p@gmail.com", null, false, java.time.Duration.ofDays(30));
        tokenStore.storeAccountToken("sess-exp", userId, "google", "t-acc", 3600, "t-ref",
                "sub-t", "Temp", "t@gmail.com", null, true, java.time.Duration.ofMillis(-5000));

        // Expired temp record should not be returned or used
        assertNull(tokenStore.getTemporaryTokenRecord("sess-exp", userId, "google"));
        assertEquals("p-acc", tokenStore.getActiveTokenRecord("sess-exp", userId, "google").accessToken());

        // Active temp record is cleared on logout
        tokenStore.storeAccountToken("sess-exp", userId, "google", "t-acc-2", 3600, "t-ref-2",
                "sub-t2", "Temp2", "t2@gmail.com", null, true, java.time.Duration.ofHours(1));
        assertNotNull(tokenStore.getTemporaryTokenRecord("sess-exp", userId, "google"));
        tokenStore.clearTemporaryTokensForUser(userId);
        assertNull(tokenStore.getTemporaryTokenRecord("sess-exp", userId, "google"));
        assertNotNull(tokenStore.getPrimaryTokenRecord("sess-exp", userId, "google"));
    }

    private static String extractQueryParam(String url, String key) {
        String marker = key + "=";
        int start = url.indexOf(marker);
        if (start < 0) return "";
        int valueStart = start + marker.length();
        int amp = url.indexOf('&', valueStart);
        return amp < 0 ? url.substring(valueStart) : url.substring(valueStart, amp);
    }

    @Test
    void refreshesTemporaryTokenWithoutOverwritingPrimaryRecord() {
        java.util.UUID userId = java.util.UUID.randomUUID();
        tokenStore.storeAccountToken("sess-ref", userId, "google", "p-valid", 3600, "p-ref",
                "sub-p", "Primary", "p@gmail.com", null, false, java.time.Duration.ofDays(30));
        // Store already-expired access token in temporary slot (triggers refresh)
        tokenStore.storeAccountToken("sess-ref", userId, "google", "t-stale", 60, "t-ref",
                "sub-t", "Temp", "t@gmail.com", null, true, java.time.Duration.ofHours(1));

        when(googleDriveApiClient.listFiles("t-stale", "root", null, null, null))
                .thenThrow(new DropboxApiClient.UnauthorizedTokenException("expired"));
        when(googleDriveApiClient.refreshToken("t-ref"))
                .thenReturn(new DropboxApiClient.TokenExchangeResult("t-fresh", 3600, ""));
        when(googleDriveApiClient.listFiles("t-fresh", "root", null, null, null))
                .thenReturn(new GoogleDriveApiClient.DriveFileListing(List.of(), null, "root", "My Drive"));

        service.listGoogleFiles("sess-ref", userId, "root", null, null, null);

        assertEquals("t-fresh", tokenStore.getTemporaryTokenRecord("sess-ref", userId, "google").accessToken());
        assertEquals("p-valid", tokenStore.getPrimaryTokenRecord("sess-ref", userId, "google").accessToken());
    }

    @Test
    void failedTemporaryTokenRefreshClearsTemporaryOnlyAndThrowsReauth() {
        java.util.UUID userId = java.util.UUID.randomUUID();
        tokenStore.storeAccountToken("sess-fail", userId, "google", "p-valid", 3600, "p-ref",
                "sub-p", "Primary", "p@gmail.com", null, false, java.time.Duration.ofDays(30));
        tokenStore.storeAccountToken("sess-fail", userId, "google", "t-stale", 60, "t-revoked-ref",
                "sub-t", "Temp", "t@gmail.com", null, true, java.time.Duration.ofHours(1));

        when(googleDriveApiClient.listFiles("t-stale", "root", null, null, null))
                .thenThrow(new DropboxApiClient.UnauthorizedTokenException("expired"));
        when(googleDriveApiClient.refreshToken("t-revoked-ref"))
                .thenThrow(new DropboxApiClient.UnauthorizedTokenException("revoked"));

        assertThrows(DropboxApiClient.UnauthorizedTokenException.class,
                () -> service.listGoogleFiles("sess-fail", userId, "root", null, null, null));

        // Temporary slot is cleared after refresh failure; primary remains untouched
        assertNull(tokenStore.getTemporaryTokenRecord("sess-fail", userId, "google"));
        assertNotNull(tokenStore.getPrimaryTokenRecord("sess-fail", userId, "google"));
        assertEquals("p-valid", tokenStore.getPrimaryTokenRecord("sess-fail", userId, "google").accessToken());
    }
}
