package com.code.acklet.cloud;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.*;

class GoogleDriveApiClientTest {

    private HttpServer mockDriveServer;
    private GoogleDriveApiClient client;
    private final AtomicReference<String> lastRequestPath = new AtomicReference<>("");
    private final AtomicInteger statusToReturn = new AtomicInteger(200);
    private final AtomicReference<String> responseBody = new AtomicReference<>("{}");
    private final AtomicReference<String> retryAfterHeader = new AtomicReference<>(null);

    @BeforeEach
    void setUp() throws IOException {
        mockDriveServer = HttpServer.create(new InetSocketAddress(0), 0);
        mockDriveServer.createContext("/", exchange -> {
            lastRequestPath.set(exchange.getRequestURI().toString());
            int code = statusToReturn.get();
            String body = responseBody.get();
            if (retryAfterHeader.get() != null) {
                exchange.getResponseHeaders().add("Retry-After", retryAfterHeader.get());
            }
            byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(code, bytes.length);
            try (OutputStream os = exchange.getResponseBody()) {
                os.write(bytes);
            }
        });
        mockDriveServer.start();

        CloudStorageProperties props = new CloudStorageProperties();
        String baseUrl = "http://localhost:" + mockDriveServer.getAddress().getPort();
        props.getGoogle().setDriveApiBaseUrl(baseUrl);
        props.getGoogle().setUserInfoUrl(baseUrl + "/oauth2/v2/userinfo");
        client = new GoogleDriveApiClient(props, new ObjectMapper());
    }

    @AfterEach
    void tearDown() {
        if (mockDriveServer != null) {
            mockDriveServer.stop(0);
        }
    }

    @Test
    void listsFilesWithPaginationAndParsesUserInfoSubAndAvatar() {
        statusToReturn.set(200);
        responseBody.set("""
                {
                  "id": "10987654321",
                  "email": "ada@gmail.com",
                  "name": "Ada Lovelace",
                  "picture": "https://lh3.googleusercontent.com/ada.jpg"
                }
                """);
        DropboxApiClient.GoogleAccountInfo info = client.getCurrentGoogleAccount("acc-1");
        assertEquals("10987654321", info.sub());
        assertEquals("ada@gmail.com", info.email());
        assertEquals("Ada Lovelace", info.displayName());
        assertEquals("https://lh3.googleusercontent.com/ada.jpg", info.avatarUrl());

        responseBody.set("""
                {
                  "nextPageToken": "page-2-token",
                  "files": [
                    {
                      "id": "folder-1",
                      "name": "Design Assets",
                      "mimeType": "application/vnd.google-apps.folder",
                      "modifiedTime": "2026-12-10T10:00:00Z",
                      "parents": ["root"]
                    },
                    {
                      "id": "file-1",
                      "name": "logo.png",
                      "mimeType": "image/png",
                      "size": "4096",
                      "modifiedTime": "2026-12-11T12:00:00Z",
                      "parents": ["root"]
                    }
                  ]
                }
                """);
        GoogleDriveApiClient.DriveFileListing listing = client.listFiles("acc-1", "root", "tok-1", null, 20);
        assertEquals(2, listing.files().size());
        assertTrue(listing.files().get(0).folder());
        assertFalse(listing.files().get(1).folder());
        assertEquals(4096L, listing.files().get(1).size());
        assertEquals("page-2-token", listing.nextPageToken());
        assertTrue(lastRequestPath.get().contains("pageToken=tok-1"));
        assertTrue(lastRequestPath.get().contains("pageSize=20"));
    }

    @Test
    void maps401_403_429_and_404_errorsCorrectly() {
        // 401 -> UnauthorizedTokenException
        statusToReturn.set(401);
        assertThrows(DropboxApiClient.UnauthorizedTokenException.class,
                () -> client.listFiles("expired", "root", null, null, null));

        // 403 insufficient scope -> SCOPE_MISSING
        statusToReturn.set(403);
        responseBody.set("""
                {
                  "error": {
                    "code": 403,
                    "status": "PERMISSION_DENIED",
                    "errors": [{ "reason": "insufficientPermissions", "message": "Insufficient Permission" }]
                  }
                }
                """);
        DropboxApiClient.CloudApiException scopeEx = assertThrows(DropboxApiClient.CloudApiException.class,
                () -> client.listFiles("limited", "root", null, null, null));
        assertEquals(403, scopeEx.getStatus());
        assertEquals("SCOPE_MISSING", scopeEx.getErrorCode());

        // 429 rate limit with Retry-After
        statusToReturn.set(429);
        retryAfterHeader.set("12");
        responseBody.set("{}");
        DropboxApiClient.CloudApiException rateEx = assertThrows(DropboxApiClient.CloudApiException.class,
                () -> client.listFiles("busy", "root", null, null, null));
        assertEquals(429, rateEx.getStatus());
        assertEquals("RATE_LIMITED", rateEx.getErrorCode());
        assertEquals(12L, rateEx.getRetryAfterSeconds());

        // 404 deleted file -> FILE_NOT_FOUND
        retryAfterHeader.set(null);
        statusToReturn.set(404);
        DropboxApiClient.CloudApiException notFoundEx = assertThrows(DropboxApiClient.CloudApiException.class,
                () -> client.streamDownloadFile("acc", "deleted-id", null, null));
        assertEquals(404, notFoundEx.getStatus());
        assertEquals("FILE_NOT_FOUND", notFoundEx.getErrorCode());
    }
}
