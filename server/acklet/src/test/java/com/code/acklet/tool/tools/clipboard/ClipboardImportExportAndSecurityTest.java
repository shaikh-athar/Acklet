package com.code.acklet.tool.tools.clipboard;

import com.code.acklet.shared.exception.ForbiddenException;
import com.code.acklet.shared.exception.UnauthorizedException;
import com.code.acklet.tool.tools.clipboard.controller.ClipboardController;
import com.code.acklet.tool.tools.clipboard.dto.*;
import com.code.acklet.tool.tools.clipboard.entity.ClipboardShareEntity;
import com.code.acklet.tool.tools.clipboard.repository.ClipboardShareRepository;
import com.code.acklet.tool.tools.clipboard.service.ClipboardService;
import com.code.acklet.user.entity.User;
import com.code.acklet.user.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.ResponseEntity;
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:clipboardimportexport;DB_CLOSE_DELAY=-1;MODE=PostgreSQL",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.flyway.enabled=false",
        "spring.data.redis.repositories.enabled=false",
        "app.security.jwt.secret=Mzg1OTM4OTVhNzM5NDgzOTBhNzM5NDgzOTBhNzM5NDgzOTBhNzM9",
        "app.security.encryption.key=MTIzNDU2Nzg5MDEyMzQ1Njc4OTAxMjM0NTY3ODkwMTI=",
        "giphy.api-key=test-giphy-key-placeholder"
})
class ClipboardImportExportAndSecurityTest {

    @Autowired
    private ClipboardService clipboardService;

    @Autowired
    private ClipboardController clipboardController;

    @Autowired
    private ClipboardShareRepository shareRepository;

    @Autowired
    private UserRepository userRepository;

    private User ownerUser;
    private User otherUser;

    @BeforeEach
    void setUp() {
        long ts = System.nanoTime();
        ownerUser = userRepository.save(User.builder()
                .email("clip-owner-" + ts + "@example.com")
                .provider("GOOGLE")
                .build());
        otherUser = userRepository.save(User.builder()
                .email("clip-other-" + ts + "@example.com")
                .provider("GOOGLE")
                .build());
    }

    @Test
    void testSearchAndMetadataProtectPrivateAndPinClipboardsWithoutPrefetchingContents() {
        CreateShareRequest req = new CreateShareRequest();
        req.setRequestedCode("priv" + (System.nanoTime() % 100000));
        req.setTitle("Secret Finance Notes");
        req.setVisibility("PRIVATE");

        ClipboardShareDto created = clipboardService.createShare(req, ownerUser);
        clipboardService.addTextItem(created.getCode(), "Sensitive token payload", null, created.getOwnerToken(), false, ownerUser, null);

        // Unauthorized user sees masked UNAUTHORIZED metadata only (no title, no owner email, no items)
        List<ClipboardSearchMetadataDto> otherSearch = clipboardService.searchClipboards(created.getCode(), otherUser, null);
        assertEquals(1, otherSearch.size());
        ClipboardSearchMetadataDto masked = otherSearch.get(0);
        assertEquals("UNAUTHORIZED", masked.getStatus());
        assertNull(masked.getTitle());
        assertNull(masked.getOwnerDisplayName());
        assertEquals(0, masked.getItemCount());

        // Anonymous/wrong user cannot read items from private share
        assertThrows(UnauthorizedException.class, () ->
                clipboardService.getShare(created.getCode(), null, false, null, null));
        assertThrows(ForbiddenException.class, () ->
                clipboardService.getShare(created.getCode(), null, false, otherUser, null));

        // Owner sees full metadata and can fetch contents on demand
        ClipboardSearchMetadataDto ownerMeta = clipboardService.getShareMetadata(created.getCode(), null, ownerUser, null);
        assertEquals("ACTIVE", ownerMeta.getStatus());
        assertEquals("Secret Finance Notes", ownerMeta.getTitle());
        assertTrue(ownerMeta.isOwnedByCurrentUser());
        assertEquals(1, ownerMeta.getTextCount());

        // Non-owner public PIN-protected room redacts ownerToken and enforces PIN
        CreateShareRequest pinReq = new CreateShareRequest();
        pinReq.setRequestedCode("pin" + (System.nanoTime() % 100000));
        pinReq.setPin("4321");
        ClipboardShareDto pinShare = clipboardService.createShare(pinReq, null);
        assertNotNull(pinShare.getOwnerToken());

        assertThrows(UnauthorizedException.class, () ->
                clipboardService.getShare(pinShare.getCode(), null, false, null, null));
        assertThrows(ForbiddenException.class, () ->
                clipboardService.getShare(pinShare.getCode(), "9999", false, null, null));

        ClipboardShareDto unlocked = clipboardService.getShare(pinShare.getCode(), "4321", false, null, null).orElseThrow();
        assertNull(unlocked.getOwnerToken(), "ownerToken must not be exposed to non-owner guests");
    }

    @Test
    void testExpiredAndMissingClipboardMetadataHandledCleanlyWithoutAutoProvisioning() {
        String missingCode = "missing" + (System.nanoTime() % 100000);
        ClipboardSearchMetadataDto missingMeta = clipboardService.getShareMetadata(missingCode, null, null, null);
        assertEquals("NOT_FOUND", missingMeta.getStatus());
        assertTrue(clipboardService.getShare(missingCode, null, false, null, null).isEmpty());

        String expiredCode = "exp" + (System.nanoTime() % 100000);
        shareRepository.save(ClipboardShareEntity.builder()
                .code(expiredCode)
                .wordCode(expiredCode + "-clip")
                .expiresAt(Instant.now().minus(2, ChronoUnit.HOURS))
                .build());

        ClipboardSearchMetadataDto expiredMeta = clipboardService.getShareMetadata(expiredCode, null, null, null);
        assertEquals("EXPIRED", expiredMeta.getStatus());
    }

    @Test
    void testTransferImportExportConflictHandlingDuplicatesAndPartialFailures() throws Exception {
        CreateShareRequest srcReq = new CreateShareRequest();
        srcReq.setRequestedCode("src" + (System.nanoTime() % 100000));
        ClipboardShareDto srcShare = clipboardService.createShare(srcReq, ownerUser);

        CreateShareRequest dstReq = new CreateShareRequest();
        dstReq.setRequestedCode("dst" + (System.nanoTime() % 100000));
        ClipboardShareDto dstShare = clipboardService.createShare(dstReq, ownerUser);

        ClipboardItemDto srcText = clipboardService.addTextItem(
                srcShare.getCode(), "Imported text snippet", null, srcShare.getOwnerToken(), false, ownerUser, null
        );
        byte[] fileBytes = "Acklet Transfer File Bytes".getBytes(StandardCharsets.UTF_8);
        ClipboardItemDto srcFile = clipboardService.addFileItem(
                srcShare.getCode(), "report.pdf", fileBytes, "application/pdf", false, false, null, ownerUser, srcShare.getOwnerToken(), null
        );

        // Pre-populate destination with existing text to verify no silent overwrite
        clipboardService.addTextItem(
                dstShare.getCode(), "Existing destination note", null, dstShare.getOwnerToken(), false, ownerUser, null
        );

        // First import: text SKIPs to avoid overwriting, file imports, non-existent ID fails partially
        ClipboardTransferDtos.ClipboardTransferResponse firstResp = clipboardService.transferItems(
                ClipboardTransferDtos.ClipboardTransferRequest.builder()
                        .sourceCode(srcShare.getCode())
                        .targetCode(dstShare.getCode())
                        .itemIds(List.of(srcText.getId(), srcFile.getId(), "non_existent_item"))
                        .textConflictMode("SKIP")
                        .fileConflictMode("SKIP")
                        .build(),
                ownerUser,
                srcShare.getOwnerToken(),
                dstShare.getOwnerToken()
        );

        assertEquals(1, firstResp.getSucceededCount());
        assertEquals(1, firstResp.getSkippedCount());
        assertEquals(1, firstResp.getFailedCount());

        // Second transfer with APPEND text + RENAME duplicate file
        ClipboardTransferDtos.ClipboardTransferResponse secondResp = clipboardService.transferItems(
                ClipboardTransferDtos.ClipboardTransferRequest.builder()
                        .sourceCode(srcShare.getCode())
                        .targetCode(dstShare.getCode())
                        .itemIds(List.of(srcText.getId(), srcFile.getId()))
                        .textConflictMode("APPEND")
                        .fileConflictMode("RENAME")
                        .build(),
                ownerUser,
                srcShare.getOwnerToken(),
                dstShare.getOwnerToken()
        );

        assertEquals(2, secondResp.getSucceededCount());
        Optional<ClipboardShareDto> updatedDst = clipboardService.getShare(dstShare.getCode(), null, false, ownerUser, dstShare.getOwnerToken());
        assertTrue(updatedDst.isPresent());
        String mergedText = updatedDst.get().getItems().stream()
                .filter(i -> "TEXT".equalsIgnoreCase(i.getItemType()))
                .findFirst().orElseThrow().getTextContent();
        assertTrue(mergedText.contains("Existing destination note"));
        assertTrue(mergedText.contains("Imported text snippet"));

        List<String> fileNames = updatedDst.get().getItems().stream()
                .filter(i -> !"TEXT".equalsIgnoreCase(i.getItemType()))
                .map(ClipboardItemDto::getOriginalName)
                .toList();
        assertTrue(fileNames.contains("report.pdf"));
        assertTrue(fileNames.contains("report (2).pdf"));
    }

    @Test
    void testZipDownloadIncludesSelectedFilesAndTextSafely() throws Exception {
        CreateShareRequest req = new CreateShareRequest();
        req.setRequestedCode("zip" + (System.nanoTime() % 100000));
        ClipboardShareDto share = clipboardService.createShare(req, ownerUser);

        ClipboardItemDto textItem = clipboardService.addTextItem(share.getCode(), "Zip exported text", null, share.getOwnerToken(), false, ownerUser, null);
        ClipboardItemDto fileItem = clipboardService.addFileItem(share.getCode(), "notes.md", "# Notes".getBytes(StandardCharsets.UTF_8), "text/markdown", false, false, null, ownerUser, share.getOwnerToken(), null);

        ResponseEntity<StreamingResponseBody> resp = clipboardController.downloadZip(
                share.getCode(),
                textItem.getId() + "," + fileItem.getId(),
                true,
                null,
                share.getOwnerToken(),
                ownerUser
        );
        assertEquals(200, resp.getStatusCode().value());

        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        assertNotNull(resp.getBody());
        resp.getBody().writeTo(baos);

        List<String> entryNames = new ArrayList<>();
        try (ZipInputStream zis = new ZipInputStream(new ByteArrayInputStream(baos.toByteArray()))) {
            ZipEntry entry;
            while ((entry = zis.getNextEntry()) != null) {
                entryNames.add(entry.getName());
            }
        }
        assertTrue(entryNames.contains("clipboard-text.txt"));
        assertTrue(entryNames.contains("notes.md"));
    }
}
