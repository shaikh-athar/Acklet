package com.code.acklet.tool.tools.clipboard.service;

import com.code.acklet.airvault.entity.AirVaultClipboardItem;
import com.code.acklet.airvault.entity.AirVaultSharedClipboard;
import com.code.acklet.airvault.repository.AirVaultClipboardItemRepository;
import com.code.acklet.airvault.repository.AirVaultSharedClipboardRepository;
import com.code.acklet.shared.exception.BadRequestException;
import com.code.acklet.shared.exception.ConflictException;
import com.code.acklet.shared.exception.ForbiddenException;
import com.code.acklet.shared.exception.ResourceNotFoundException;
import com.code.acklet.shared.exception.UnauthorizedException;
import com.code.acklet.tool.tools.clipboard.dto.*;
import com.code.acklet.tool.tools.clipboard.entity.ClipboardItemEntity;
import com.code.acklet.tool.tools.clipboard.entity.ClipboardShareEntity;
import com.code.acklet.tool.tools.clipboard.entity.ClipboardTextRevisionEntity;
import com.code.acklet.tool.tools.clipboard.entity.ClipboardUploadSessionEntity;
import com.code.acklet.tool.tools.clipboard.repository.ClipboardItemRepository;
import com.code.acklet.tool.tools.clipboard.repository.ClipboardShareRepository;
import com.code.acklet.tool.tools.clipboard.repository.ClipboardTextRevisionRepository;
import com.code.acklet.tool.tools.clipboard.repository.ClipboardUploadSessionRepository;
import com.code.acklet.tool.tools.clipboard.storage.ClipboardFileStorageService;
import com.code.acklet.tool.tools.clipboard.storage.ClipboardStorageProperties;
import com.code.acklet.tool.tools.clipboard.util.ClipboardSecurityUtil;
import com.code.acklet.user.entity.User;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.core.env.Environment;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.stream.Collectors;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

@Service
@RequiredArgsConstructor
@Slf4j
public class ClipboardService {

    private static final String CODE_CHARS = "23456789abcdefghjkmnpqrstuvwxyz";
    private static final SecureRandom RANDOM = new SecureRandom();

    private final ClipboardShareRepository shareRepository;
    private final ClipboardItemRepository itemRepository;
    private final ClipboardUploadSessionRepository sessionRepository;
    private final ClipboardTextRevisionRepository revisionRepository;
    private final ClipboardFileStorageService storageService;
    private final ClipboardStorageProperties properties;
    private final ObjectMapper objectMapper;
    private final Environment environment;
    private final ObjectProvider<AirVaultSharedClipboardRepository> airVaultShareRepoProvider;
    private final ObjectProvider<AirVaultClipboardItemRepository> airVaultItemRepoProvider;

    private final Map<String, List<SseEmitter>> sseEmitters = new ConcurrentHashMap<>();

    private boolean isAirVaultEnabled() {
        return Boolean.TRUE.equals(environment.getProperty("airvault.enabled", Boolean.class, false));
    }

    public SseEmitter subscribeEvents(String code) {
        String clean = code.trim().toLowerCase();
        SseEmitter emitter = new SseEmitter(180_000L); // 3 minutes timeout
        sseEmitters.computeIfAbsent(clean, k -> new CopyOnWriteArrayList<>()).add(emitter);

        emitter.onCompletion(() -> removeEmitter(clean, emitter));
        emitter.onTimeout(() -> removeEmitter(clean, emitter));
        emitter.onError(e -> removeEmitter(clean, emitter));

        try {
            emitter.send(SseEmitter.event().name("INIT").data("{\"shareCode\":\"" + clean + "\"}"));
        } catch (Exception e) {
            removeEmitter(clean, emitter);
        }

        return emitter;
    }

    private void removeEmitter(String code, SseEmitter emitter) {
        List<SseEmitter> list = sseEmitters.get(code);
        if (list != null) {
            list.remove(emitter);
            if (list.isEmpty()) {
                sseEmitters.remove(code);
            }
        }
    }

    public void broadcastEvent(String code, String eventType, Object data) {
        String clean = code.trim().toLowerCase();
        List<SseEmitter> list = sseEmitters.get(clean);
        if (list == null || list.isEmpty()) return;

        for (SseEmitter emitter : list) {
            try {
                emitter.send(SseEmitter.event().name(eventType).data(data));
            } catch (Exception e) {
                removeEmitter(clean, emitter);
            }
        }
    }

    public ClipboardConfigDto getConfig() {
        return ClipboardConfigDto.builder()
                .codeLength(5)
                .maxCodeLength(8)
                .maxFileSizeBytes(properties.getMaxFileSizeBytes())
                .maxTextSizeBytes(50L * 1024 * 1024)
                .maxItemsPerType(100)
                .maxTotalShareSizeBytes(properties.getMaxTotalShareSizeBytes())
                .retentionDays(properties.getRetentionDays())
                .chunkSize((long) properties.getChunkSize())
                .build();
    }

    @Transactional
    public ClipboardShareDto createShare(CreateShareRequest request) {
        return createShare(request, null);
    }

    @Transactional
    public ClipboardShareDto createShare(CreateShareRequest request, User currentUser) {
        String code;
        if (request != null && request.getRequestedCode() != null && !request.getRequestedCode().isBlank()) {
            code = request.getRequestedCode().trim().toLowerCase();
            if (!ClipboardSecurityUtil.isValidClipboardCode(code)) {
                throw new BadRequestException("Clipboard ID must be 3-24 letters, numbers, underscores, or dashes");
            }
            Optional<ClipboardShareEntity> existingOpt = shareRepository.findById(code);
            if (existingOpt.isPresent()) {
                ClipboardShareEntity existing = existingOpt.get();
                if (existing.getExpiresAt().isAfter(Instant.now())) {
                    throw new IllegalStateException("Clipboard ID \"" + code + "\" is already taken");
                } else {
                    itemRepository.deleteByShare_Code(code);
                    sessionRepository.deleteByShare_Code(code);
                    shareRepository.delete(existing);
                }
            }
        } else {
            code = generateUniqueCode();
        }

        int expiryHours = (request != null && request.getExpiryHours() != null)
                ? Math.max(1, Math.min(request.getExpiryHours(), 720))
                : (properties.getRetentionDays() * 24);
        Instant now = Instant.now();
        Instant expiresAt = now.plus(expiryHours, ChronoUnit.HOURS);

        String visibility = ClipboardSecurityUtil.normalizeVisibility(request != null ? request.getVisibility() : null);
        if ("PRIVATE".equals(visibility) && currentUser == null) {
            throw new UnauthorizedException("Sign in to create a private owner-only clipboard");
        }

        String rawPin = (request != null && request.getPin() != null && !request.getPin().isBlank()) ? request.getPin().trim() : null;
        String title = ClipboardSecurityUtil.sanitizeTitle(request != null ? request.getTitle() : null);
        String ownerToken = "tok_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);

        ClipboardShareEntity entity = ClipboardShareEntity.builder()
                .code(code)
                .wordCode(code + "-clip")
                .ownerToken(ownerToken)
                .ownerUserId(currentUser != null ? currentUser.getId() : null)
                .ownerDisplayName(currentUser != null ? ClipboardSecurityUtil.maskOwnerDisplayName(currentUser.getEmail()) : null)
                .title(title)
                .visibility(visibility)
                .createdAt(now)
                .updatedAt(now)
                .expiresAt(expiresAt)
                .burnAfterReading(request != null && Boolean.TRUE.equals(request.getBurnAfterReading()))
                .liveMode(request == null || !Boolean.FALSE.equals(request.getLiveMode()))
                .hasPin(rawPin != null)
                .pinHash(rawPin != null ? ClipboardSecurityUtil.hashPin(rawPin) : null)
                .items(new ArrayList<>())
                .build();

        shareRepository.save(entity);
        return mapToShareDto(entity, Collections.emptyList(), currentUser, ownerToken, true);
    }

    @Transactional
    public ClipboardShareDto updateShareSettings(String code, ClipboardTransferDtos.UpdateShareSettingsRequest request, User currentUser, String ownerToken) {
        String clean = normalizeCode(code);
        ClipboardShareEntity share = shareRepository.findById(clean)
                .orElseThrow(() -> new ResourceNotFoundException("Clipboard not found"));

        if (share.getExpiresAt().isBefore(Instant.now())) {
            throw new ResourceNotFoundException("Clipboard has expired");
        }
        assertCanModify(share, currentUser, ownerToken, null);

        if (request != null) {
            if (request.getTitle() != null) {
                share.setTitle(ClipboardSecurityUtil.sanitizeTitle(request.getTitle()));
            }
            if (request.getVisibility() != null) {
                String normalizedVis = ClipboardSecurityUtil.normalizeVisibility(request.getVisibility());
                if ("PRIVATE".equals(normalizedVis) && currentUser == null && share.getOwnerUserId() == null) {
                    throw new UnauthorizedException("Sign in to mark this clipboard as private");
                }
                if ("PRIVATE".equals(normalizedVis) && share.getOwnerUserId() == null && currentUser != null) {
                    share.setOwnerUserId(currentUser.getId());
                    share.setOwnerDisplayName(ClipboardSecurityUtil.maskOwnerDisplayName(currentUser.getEmail()));
                }
                share.setVisibility(normalizedVis);
            }
            if (request.isClearPin()) {
                share.setHasPin(false);
                share.setPinHash(null);
            } else if (request.getPin() != null && !request.getPin().isBlank()) {
                share.setHasPin(true);
                share.setPinHash(ClipboardSecurityUtil.hashPin(request.getPin()));
            }
        }
        share.setUpdatedAt(Instant.now());
        shareRepository.save(share);

        List<ClipboardItemEntity> items = itemRepository.findByShare_CodeOrderByCreatedAtDesc(clean);
        return mapToShareDto(share, items, currentUser, ownerToken, true);
    }

    @Transactional
    public ClipboardShareDto renameShare(String currentCode, String newCode, String ownerToken) {
        String oldClean = currentCode.trim().toLowerCase();
        String newClean = newCode.trim().toLowerCase();

        if (oldClean.equals(newClean)) {
            return getShare(oldClean, null, false, null, ownerToken).orElseThrow();
        }

        if (!ClipboardSecurityUtil.isValidClipboardCode(newClean)) {
            throw new BadRequestException("Clipboard ID must be 3-24 letters, numbers, underscores, or dashes");
        }

        // Check if new ID is already taken
        Optional<ClipboardShareEntity> targetOpt = shareRepository.findById(newClean);
        if (targetOpt.isPresent()) {
            ClipboardShareEntity target = targetOpt.get();
            if (target.getExpiresAt().isAfter(Instant.now())) {
                throw new IllegalStateException("Clipboard ID \"" + newClean + "\" is already taken");
            } else {
                itemRepository.deleteByShare_Code(newClean);
                sessionRepository.deleteByShare_Code(newClean);
                shareRepository.delete(target);
            }
        }

        ClipboardShareEntity oldShare = shareRepository.findById(oldClean)
                .orElseThrow(() -> new IllegalArgumentException("Clipboard not found"));

        if (oldShare.getOwnerToken() != null && ownerToken != null && !oldShare.getOwnerToken().equals(ownerToken)) {
            throw new SecurityException("Unauthorized to rename this clipboard");
        }

        Instant now = Instant.now();
        // Create new share copying ALL settings exactly ("ditto copy with as well settings")
        ClipboardShareEntity newShare = ClipboardShareEntity.builder()
                .code(newClean)
                .wordCode(newClean + "-clip")
                .ownerToken(oldShare.getOwnerToken())
                .ownerUserId(oldShare.getOwnerUserId())
                .ownerDisplayName(oldShare.getOwnerDisplayName())
                .title(oldShare.getTitle())
                .visibility(oldShare.getVisibility() != null ? oldShare.getVisibility() : "PUBLIC_CODE")
                .pinHash(oldShare.getPinHash())
                .hasPin(oldShare.getHasPin())
                .burnAfterReading(oldShare.getBurnAfterReading())
                .liveMode(oldShare.getLiveMode())
                .expiresAt(oldShare.getExpiresAt())
                .createdAt(oldShare.getCreatedAt())
                .updatedAt(now)
                .items(new ArrayList<>())
                .build();
        newShare = shareRepository.save(newShare);

        // Move all items (files, images, text) to new share
        List<ClipboardItemEntity> items = itemRepository.findByShare_CodeOrderByCreatedAtDesc(oldClean);
        for (ClipboardItemEntity item : items) {
            item.setShare(newShare);
            itemRepository.save(item);
        }

        // Move all upload sessions to new share
        List<ClipboardUploadSessionEntity> sessions = sessionRepository.findByShare_Code(oldClean);
        for (ClipboardUploadSessionEntity session : sessions) {
            session.setShare(newShare);
            sessionRepository.save(session);
        }

        // Leave redirect item in old share so other open tabs/devices follow
        String redirectJson = "{\"__acklet_redirect__\":\"" + newClean + "\"}";
        ClipboardItemEntity redirectItem = ClipboardItemEntity.builder()
                .id("redir_" + UUID.randomUUID().toString().replace("-", "").substring(0, 10))
                .share(oldShare)
                .itemType("TEXT")
                .textContent(redirectJson)
                .sizeBytes((long) redirectJson.length())
                .detectedMime("text/plain")
                .createdAt(now)
                .expiresAt(oldShare.getExpiresAt())
                .isEncrypted(false)
                .build();
        itemRepository.save(redirectItem);

        List<ClipboardItemEntity> newItems = itemRepository.findByShare_CodeOrderByCreatedAtDesc(newClean);
        return mapToShareDto(newShare, newItems, null, ownerToken, true);
    }

    public boolean isCodeAvailable(String code) {
        String clean = normalizeCode(code);
        Optional<ClipboardShareEntity> existing = shareRepository.findById(clean);
        if (existing.isEmpty()) {
            return true;
        }
        return existing.get().getExpiresAt().isBefore(Instant.now());
    }

    @Transactional
    public Optional<ClipboardShareDto> getShare(String code, String pin) {
        return getShare(code, pin, false, null, null);
    }

    @Transactional
    public Optional<ClipboardShareDto> getShare(String code, String pin, boolean createIfMissing, User currentUser, String ownerToken) {
        String clean = normalizeCode(code);
        Optional<ClipboardShareEntity> shareOpt = shareRepository.findById(clean);

        ClipboardShareEntity share;
        if (shareOpt.isEmpty()) {
            if (!createIfMissing) {
                return checkAirVaultShareAsDto(clean, currentUser);
            }
            share = autoProvisionShare(clean, currentUser);
        } else {
            share = shareOpt.get();
            if (share.getExpiresAt().isBefore(Instant.now())) {
                if (!createIfMissing) {
                    return Optional.empty();
                }
                itemRepository.deleteByShare_Code(clean);
                sessionRepository.deleteByShare_Code(clean);
                shareRepository.delete(share);
                share = autoProvisionShare(clean, currentUser);
            }
        }

        assertCanRead(share, currentUser, ownerToken, pin);

        List<ClipboardItemEntity> items = itemRepository.findByShare_CodeOrderByCreatedAtDesc(clean);
        boolean includeToken = isOwner(share, currentUser, ownerToken);
        return Optional.of(mapToShareDto(share, items, currentUser, ownerToken, includeToken));
    }

    /**
     * Searches clipboards by code/wordCode or owned title/code. Returns lightweight metadata only — never item payloads.
     */
    @Transactional(readOnly = true)
    public List<ClipboardSearchMetadataDto> searchClipboards(String query, User currentUser, String ownerToken) {
        String raw = query != null ? query.trim() : "";
        if (raw.length() < 2) {
            throw new BadRequestException("Enter at least 2 characters to search clipboards");
        }
        String clean = raw.toLowerCase();
        Map<String, ClipboardSearchMetadataDto> results = new LinkedHashMap<>();
        Instant now = Instant.now();

        // 1. Exact code / wordCode lookup on Acklet shares
        Optional<ClipboardShareEntity> exactOpt = shareRepository.findById(clean)
                .or(() -> shareRepository.findByWordCodeIgnoreCase(clean));
        exactOpt.ifPresent(share -> results.put(share.getCode(), buildSearchMetadata(share, null, currentUser, ownerToken, now)));

        // 2. Owned active clipboards matching query for signed-in users
        if (currentUser != null) {
            List<ClipboardShareEntity> owned = shareRepository
                    .findTop10ByOwnerUserIdAndExpiresAtAfterAndCodeContainingIgnoreCaseOrderByUpdatedAtDesc(
                            currentUser.getId(), now, clean
                    );
            for (ClipboardShareEntity share : owned) {
                results.putIfAbsent(share.getCode(), buildSearchMetadata(share, null, currentUser, ownerToken, now));
            }
        }

        // 3. Connected AirVault clipboards only if AIRVAULT_ENABLED=true
        if (isAirVaultEnabled() && currentUser != null) {
            AirVaultSharedClipboardRepository avRepo = airVaultShareRepoProvider.getIfAvailable();
            if (avRepo != null) {
                avRepo.findByIdAndDeletedAtIsNull(clean).ifPresent(av ->
                        results.putIfAbsent(av.getId(), buildAirVaultSearchMetadata(av, currentUser, now))
                );
                List<AirVaultSharedClipboard> avList = avRepo.findAllByOwnerIdentityIdAndDeletedAtIsNullOrderByCreatedAtDesc(currentUser.getId());
                for (AirVaultSharedClipboard av : avList) {
                    boolean matches = (av.getId() != null && av.getId().toLowerCase().contains(clean))
                            || (av.getTitle() != null && av.getTitle().toLowerCase().contains(clean));
                    if (matches) {
                        results.putIfAbsent(av.getId(), buildAirVaultSearchMetadata(av, currentUser, now));
                    }
                }
            }
        }

        return new ArrayList<>(results.values());
    }

    /**
     * Fetches lightweight metadata for a single clipboard code (used on explicit click of Recent or Search items).
     */
    @Transactional(readOnly = true)
    public ClipboardSearchMetadataDto getShareMetadata(String code, String pin, User currentUser, String ownerToken) {
        String clean = normalizeCode(code);
        Optional<ClipboardShareEntity> shareOpt = shareRepository.findById(clean)
                .or(() -> shareRepository.findByWordCodeIgnoreCase(clean));
        Instant now = Instant.now();

        if (shareOpt.isPresent()) {
            return buildSearchMetadata(shareOpt.get(), pin, currentUser, ownerToken, now);
        }

        if (isAirVaultEnabled() && currentUser != null) {
            AirVaultSharedClipboardRepository avRepo = airVaultShareRepoProvider.getIfAvailable();
            if (avRepo != null) {
                Optional<AirVaultSharedClipboard> avOpt = avRepo.findByIdAndDeletedAtIsNull(clean);
                if (avOpt.isPresent()) {
                    return buildAirVaultSearchMetadata(avOpt.get(), currentUser, now);
                }
            }
        }

        return ClipboardSearchMetadataDto.builder()
                .code(clean)
                .sourceType("ACKLET")
                .status("NOT_FOUND")
                .maxTotalShareSizeBytes(properties.getMaxTotalShareSizeBytes())
                .remainingBytes(0)
                .build();
    }

    /**
     * Transfers explicitly selected items (text and/or CAS-backed files) from a source clipboard to a destination clipboard.
     * Supports partial failures cleanly, enforces quotas/ownership/PINs, and never silently overwrites existing content.
     */
    @Transactional
    public ClipboardTransferDtos.ClipboardTransferResponse transferItems(
            ClipboardTransferDtos.ClipboardTransferRequest request,
            User currentUser,
            String sourceOwnerToken,
            String targetOwnerToken
    ) {
        if (request == null || request.getItemIds() == null || request.getItemIds().isEmpty()) {
            throw new BadRequestException("Select at least one item to transfer");
        }
        String srcCode = normalizeCode(request.getSourceCode());
        String dstCode = normalizeCode(request.getTargetCode());
        if (srcCode.isBlank() || dstCode.isBlank()) {
            throw new BadRequestException("Source and destination clipboard IDs are required");
        }
        if (srcCode.equals(dstCode)) {
            throw new BadRequestException("Source and destination clipboards must be different");
        }
        if (!ClipboardSecurityUtil.isValidClipboardCode(dstCode)) {
            throw new BadRequestException("Destination clipboard ID must be 3-24 letters, numbers, underscores, or dashes");
        }

        ClipboardShareEntity srcShare = shareRepository.findById(srcCode)
                .orElseThrow(() -> new ResourceNotFoundException("Source clipboard not found or expired"));
        Instant now = Instant.now();
        if (srcShare.getExpiresAt().isBefore(now)) {
            throw new ResourceNotFoundException("Source clipboard has expired");
        }
        assertCanRead(srcShare, currentUser, sourceOwnerToken, request.getSourcePin());

        boolean targetCreated = false;
        ClipboardShareEntity dstShare;
        Optional<ClipboardShareEntity> dstOpt = shareRepository.findById(dstCode);
        if (dstOpt.isEmpty() || dstOpt.get().getExpiresAt().isBefore(now)) {
            if (!request.isCreateTargetIfMissing()) {
                throw new ResourceNotFoundException("Destination clipboard \"" + dstCode + "\" does not exist or has expired");
            }
            CreateShareRequest createReq = new CreateShareRequest();
            createReq.setRequestedCode(dstCode);
            createReq.setPin(request.getTargetPin());
            createReq.setTitle(request.getTargetTitle());
            createReq.setVisibility(request.getTargetVisibility());
            createShare(createReq, currentUser);
            dstShare = shareRepository.findById(dstCode).orElseThrow();
            targetCreated = true;
        } else {
            dstShare = dstOpt.get();
            assertCanWrite(dstShare, currentUser, targetOwnerToken, request.getTargetPin());
        }

        List<ClipboardItemEntity> srcItems = itemRepository.findByShare_CodeOrderByCreatedAtDesc(srcCode);
        Map<String, ClipboardItemEntity> srcItemMap = srcItems.stream()
                .collect(Collectors.toMap(ClipboardItemEntity::getId, it -> it, (a, b) -> a));

        List<ClipboardItemEntity> dstItems = itemRepository.findByShare_CodeOrderByCreatedAtDesc(dstCode);
        long dstTotalBytes = dstItems.stream().mapToLong(i -> i.getSizeBytes() != null ? i.getSizeBytes() : 0L).sum();

        Set<String> existingHashes = dstItems.stream()
                .map(ClipboardItemEntity::getContentHash)
                .filter(Objects::nonNull)
                .collect(Collectors.toSet());
        Set<String> existingNames = dstItems.stream()
                .map(ClipboardItemEntity::getOriginalName)
                .filter(Objects::nonNull)
                .map(String::toLowerCase)
                .collect(Collectors.toSet());
        Set<String> existingNameSizeSigs = dstItems.stream()
                .filter(i -> i.getOriginalName() != null)
                .map(i -> i.getOriginalName().toLowerCase() + "|" + (i.getSizeBytes() != null ? i.getSizeBytes() : 0L))
                .collect(Collectors.toSet());

        Optional<ClipboardItemEntity> existingDstTextOpt = dstItems.stream()
                .filter(i -> "TEXT".equalsIgnoreCase(i.getItemType()) || "LINK".equalsIgnoreCase(i.getItemType()))
                .filter(i -> i.getTextContent() != null && !i.getTextContent().isBlank() && !i.getTextContent().contains("__acklet_redirect__"))
                .findFirst();

        String textMode = request.getTextConflictMode() != null ? request.getTextConflictMode().trim().toUpperCase() : "SKIP";
        String fileMode = request.getFileConflictMode() != null ? request.getFileConflictMode().trim().toUpperCase() : "SKIP";

        List<ClipboardTransferDtos.ClipboardTransferItemResult> results = new ArrayList<>();
        int succeeded = 0;
        int skipped = 0;
        int failed = 0;

        for (String itemId : request.getItemIds()) {
            ClipboardItemEntity srcItem = srcItemMap.get(itemId);
            if (srcItem == null) {
                failed++;
                results.add(ClipboardTransferDtos.ClipboardTransferItemResult.builder()
                        .sourceItemId(itemId)
                        .itemType("UNKNOWN")
                        .status("FAILED")
                        .message("Item no longer exists in source clipboard")
                        .build());
                continue;
            }

            if ("TEXT".equalsIgnoreCase(srcItem.getItemType()) || "LINK".equalsIgnoreCase(srcItem.getItemType())) {
                String incomingText = srcItem.getTextContent() != null ? srcItem.getTextContent() : "";
                if (incomingText.contains("__acklet_redirect__")) {
                    skipped++;
                    results.add(ClipboardTransferDtos.ClipboardTransferItemResult.builder()
                            .sourceItemId(itemId)
                            .name("Text content")
                            .itemType("TEXT")
                            .status("SKIPPED_DUPLICATE")
                            .message("Internal redirect marker skipped")
                            .build());
                    continue;
                }

                if (existingDstTextOpt.isPresent()) {
                    ClipboardItemEntity existingDstText = existingDstTextOpt.get();
                    if ("SKIP".equals(textMode)) {
                        skipped++;
                        results.add(ClipboardTransferDtos.ClipboardTransferItemResult.builder()
                                .sourceItemId(itemId)
                                .name("Clipboard text")
                                .itemType("TEXT")
                                .status("SKIPPED_DUPLICATE")
                                .message("Destination already contains text; skipped to prevent silent overwrite")
                                .build());
                        continue;
                    }
                    if ("APPEND".equals(textMode) && (Boolean.TRUE.equals(srcItem.getIsEncrypted()) || Boolean.TRUE.equals(existingDstText.getIsEncrypted()))) {
                        failed++;
                        results.add(ClipboardTransferDtos.ClipboardTransferItemResult.builder()
                                .sourceItemId(itemId)
                                .name("Clipboard text")
                                .itemType("TEXT")
                                .status("CONFLICT")
                                .message("Encrypted clipboard text must be merged client-side before saving")
                                .build());
                        continue;
                    }
                    if ("APPEND".equals(textMode)) {
                        incomingText = (existingDstText.getTextContent() != null ? existingDstText.getTextContent() : "") + "\n\n" + incomingText;
                    }
                }

                long textBytes = incomingText.getBytes(StandardCharsets.UTF_8).length;
                if (textBytes > 50L * 1024 * 1024) {
                    failed++;
                    results.add(ClipboardTransferDtos.ClipboardTransferItemResult.builder()
                            .sourceItemId(itemId)
                            .name("Clipboard text")
                            .itemType("TEXT")
                            .status("FAILED")
                            .message("Combined text exceeds the 50 MB text limit")
                            .build());
                    continue;
                }

                ClipboardItemDto savedText = addTextItemInternal(dstShare, incomingText, Boolean.TRUE.equals(srcItem.getIsEncrypted()), now);
                existingDstTextOpt = itemRepository.findById(savedText.getId());
                succeeded++;
                results.add(ClipboardTransferDtos.ClipboardTransferItemResult.builder()
                        .sourceItemId(itemId)
                        .targetItemId(savedText.getId())
                        .name("Clipboard text")
                        .itemType("TEXT")
                        .status("IMPORTED")
                        .message("Text transferred successfully")
                        .item(savedText)
                        .build());
                continue;
            }

            // IMAGE / FILE transfer reusing CAS storage
            String rawName = srcItem.getOriginalName() != null ? srcItem.getOriginalName() : ("item_" + itemId);
            String sanitizedName = ClipboardSecurityUtil.sanitizeFilename(rawName);
            if (ClipboardSecurityUtil.isDangerousExtension(sanitizedName)) {
                failed++;
                results.add(ClipboardTransferDtos.ClipboardTransferItemResult.builder()
                        .sourceItemId(itemId)
                        .name(sanitizedName)
                        .itemType(srcItem.getItemType())
                        .status("FAILED")
                        .message("Blocked hazardous file extension")
                        .build());
                continue;
            }

            long itemBytes = srcItem.getSizeBytes() != null ? srcItem.getSizeBytes() : 0L;
            if (itemBytes > properties.getMaxFileSizeBytes()) {
                failed++;
                results.add(ClipboardTransferDtos.ClipboardTransferItemResult.builder()
                        .sourceItemId(itemId)
                        .name(sanitizedName)
                        .itemType(srcItem.getItemType())
                        .status("FAILED")
                        .message("Exceeds maximum per-file limit (200 MB)")
                        .build());
                continue;
            }

            boolean isDuplicate = (srcItem.getContentHash() != null && existingHashes.contains(srcItem.getContentHash()))
                    || existingNameSizeSigs.contains(sanitizedName.toLowerCase() + "|" + itemBytes);
            if (isDuplicate && !"RENAME".equals(fileMode)) {
                skipped++;
                results.add(ClipboardTransferDtos.ClipboardTransferItemResult.builder()
                        .sourceItemId(itemId)
                        .name(sanitizedName)
                        .itemType(srcItem.getItemType())
                        .status("SKIPPED_DUPLICATE")
                        .message("Identical file already exists in destination clipboard")
                        .build());
                continue;
            }

            if (dstTotalBytes + itemBytes > properties.getMaxTotalShareSizeBytes()) {
                failed++;
                results.add(ClipboardTransferDtos.ClipboardTransferItemResult.builder()
                        .sourceItemId(itemId)
                        .name(sanitizedName)
                        .itemType(srcItem.getItemType())
                        .status("FAILED")
                        .message("Destination clipboard storage quota exceeded (500 MB max)")
                        .build());
                continue;
            }

            String targetName = isDuplicate || existingNames.contains(sanitizedName.toLowerCase())
                    ? ClipboardSecurityUtil.makeUniqueFilename(sanitizedName, existingNames)
                    : sanitizedName;
            String newId = "file_" + UUID.randomUUID().toString().replace("-", "").substring(0, 10);
            ClipboardItemEntity cloned = ClipboardItemEntity.builder()
                    .id(newId)
                    .share(dstShare)
                    .itemType(srcItem.getItemType())
                    .originalName(targetName)
                    .sizeBytes(itemBytes)
                    .detectedMime(srcItem.getDetectedMime())
                    .storagePath(srcItem.getStoragePath())
                    .contentHash(srcItem.getContentHash())
                    .isCompressed(Boolean.TRUE.equals(srcItem.getIsCompressed()))
                    .isEncrypted(Boolean.TRUE.equals(srcItem.getIsEncrypted()))
                    .createdAt(now)
                    .expiresAt(dstShare.getExpiresAt())
                    .downloadCount(0)
                    .viewCount(0)
                    .build();

            itemRepository.save(cloned);
            dstTotalBytes += itemBytes;
            existingNames.add(targetName.toLowerCase());
            existingNameSizeSigs.add(targetName.toLowerCase() + "|" + itemBytes);
            if (cloned.getContentHash() != null) {
                existingHashes.add(cloned.getContentHash());
            }

            ClipboardItemDto dto = mapToItemDto(cloned);
            Map<String, Object> evt = new HashMap<>();
            evt.put("eventType", "ITEM_ADDED");
            evt.put("shareCode", dstCode);
            evt.put("item", dto);
            broadcastEvent(dstCode, "ITEM_ADDED", evt);

            succeeded++;
            results.add(ClipboardTransferDtos.ClipboardTransferItemResult.builder()
                    .sourceItemId(itemId)
                    .targetItemId(newId)
                    .name(targetName)
                    .itemType(cloned.getItemType())
                    .status("IMPORTED")
                    .message("Transferred successfully")
                    .item(dto)
                    .build());
        }

        dstShare.setUpdatedAt(now);
        shareRepository.save(dstShare);
        List<ClipboardItemEntity> updatedDstItems = itemRepository.findByShare_CodeOrderByCreatedAtDesc(dstCode);
        ClipboardShareDto dstDto = mapToShareDto(dstShare, updatedDstItems, currentUser, targetOwnerToken, targetCreated || isOwner(dstShare, currentUser, targetOwnerToken));

        return ClipboardTransferDtos.ClipboardTransferResponse.builder()
                .sourceCode(srcCode)
                .targetCode(dstCode)
                .targetCreated(targetCreated)
                .succeededCount(succeeded)
                .skippedCount(skipped)
                .failedCount(failed)
                .results(results)
                .targetShare(dstDto)
                .build();
    }

    @Transactional(readOnly = true)
    public void writeZipArchive(
            String code,
            List<String> itemIds,
            String pin,
            boolean includeText,
            User currentUser,
            String ownerToken,
            OutputStream outputStream
    ) throws IOException {
        String clean = normalizeCode(code);
        ClipboardShareEntity share = shareRepository.findById(clean)
                .orElseThrow(() -> new ResourceNotFoundException("Clipboard not found or expired"));
        if (share.getExpiresAt().isBefore(Instant.now())) {
            throw new ResourceNotFoundException("Clipboard has expired");
        }
        assertCanRead(share, currentUser, ownerToken, pin);

        List<ClipboardItemEntity> allItems = itemRepository.findByShare_CodeOrderByCreatedAtDesc(clean);
        Set<String> requestedIds = (itemIds != null && !itemIds.isEmpty()) ? new HashSet<>(itemIds) : null;

        List<ClipboardItemEntity> selected = allItems.stream()
                .filter(i -> requestedIds == null || requestedIds.contains(i.getId()))
                .filter(i -> i.getTextContent() == null || !i.getTextContent().contains("__acklet_redirect__"))
                .toList();

        if (selected.isEmpty()) {
            throw new BadRequestException("No downloadable items found in clipboard");
        }

        Set<String> usedZipNames = new HashSet<>();
        try (ZipOutputStream zos = new ZipOutputStream(outputStream, StandardCharsets.UTF_8)) {
            int count = 0;
            for (ClipboardItemEntity item : selected) {
                if ("TEXT".equalsIgnoreCase(item.getItemType()) || "LINK".equalsIgnoreCase(item.getItemType())) {
                    if (!includeText && requestedIds == null) continue;
                    if (item.getTextContent() == null) continue;
                    String name = ClipboardSecurityUtil.makeUniqueFilename("clipboard-text.txt", usedZipNames);
                    usedZipNames.add(name.toLowerCase());
                    zos.putNextEntry(new ZipEntry(name));
                    zos.write(item.getTextContent().getBytes(StandardCharsets.UTF_8));
                    zos.closeEntry();
                    count++;
                } else if (item.getStoragePath() != null && !item.getStoragePath().isBlank()) {
                    String baseName = item.getOriginalName() != null ? item.getOriginalName() : (item.getId() + ".bin");
                    String safeName = ClipboardSecurityUtil.makeUniqueFilename(baseName, usedZipNames);
                    usedZipNames.add(safeName.toLowerCase());
                    zos.putNextEntry(new ZipEntry(safeName));
                    try (InputStream is = storageService.getFileStream(item.getStoragePath(), Boolean.TRUE.equals(item.getIsCompressed()))) {
                        is.transferTo(zos);
                    }
                    zos.closeEntry();
                    count++;
                }
            }
            if (count == 0) {
                zos.putNextEntry(new ZipEntry("README.txt"));
                zos.write("No files selected for archive export.".getBytes(StandardCharsets.UTF_8));
                zos.closeEntry();
            }
            zos.finish();
        }
    }

    @Transactional
    public ClipboardItemDto addTextItem(String code, String text, String ownerToken, boolean isEncrypted) {
        return addTextItem(code, text, null, ownerToken, isEncrypted);
    }

    @Transactional
    public ClipboardItemDto addTextItem(String code, String text, Long expectedVersion, String ownerToken, boolean isEncrypted) {
        return addTextItem(code, text, expectedVersion, ownerToken, isEncrypted, null, null);
    }

    @Transactional
    public ClipboardItemDto addTextItem(
            String code,
            String text,
            Long expectedVersion,
            String ownerToken,
            boolean isEncrypted,
            User currentUser,
            String pin
    ) {
        String clean = normalizeCode(code);
        ClipboardShareEntity share = getOrAutoProvision(clean);

        assertCanWrite(share, currentUser, ownerToken, pin);
        if (share.getOwnerToken() != null && ownerToken != null && !share.getOwnerToken().equals(ownerToken)
                && (currentUser == null || share.getOwnerUserId() == null || !share.getOwnerUserId().equals(currentUser.getId()))) {
            throw new SecurityException("Unauthorized to modify this clipboard");
        }

        // Optimistic concurrency / conflict detection
        if (expectedVersion != null && share.getVersion() != null && !expectedVersion.equals(share.getVersion())) {
            throw new ConflictException("Conflict: Clipboard was modified by another session (expected version " + expectedVersion + ", current version " + share.getVersion() + ")");
        }

        // Archive previous text item into revision history
        List<ClipboardItemEntity> existingTexts = itemRepository.findByShare_CodeOrderByCreatedAtDesc(clean).stream()
                .filter(i -> "TEXT".equalsIgnoreCase(i.getItemType()))
                .toList();
        if (!existingTexts.isEmpty()) {
            ClipboardItemEntity oldText = existingTexts.get(0);
            if (oldText.getTextContent() != null && !oldText.getTextContent().isBlank() && !oldText.getTextContent().contains("__acklet_redirect__")) {
                ClipboardTextRevisionEntity revision = ClipboardTextRevisionEntity.builder()
                        .id("rev_" + UUID.randomUUID().toString().replace("-", "").substring(0, 10))
                        .share(share)
                        .version(share.getVersion() != null ? share.getVersion() : 1L)
                        .textContent(oldText.getTextContent())
                        .isEncrypted(Boolean.TRUE.equals(oldText.getIsEncrypted()))
                        .createdAt(oldText.getCreatedAt() != null ? oldText.getCreatedAt() : Instant.now())
                        .build();
                revisionRepository.save(revision);
            }
        }

        // Replace previous text items
        itemRepository.deleteTextItemsByShareCode(clean);

        long sizeBytes = text != null ? text.getBytes().length : 0;
        String itemId = "item_" + UUID.randomUUID().toString().replace("-", "").substring(0, 10);
        Instant now = Instant.now();

        ClipboardItemEntity item = ClipboardItemEntity.builder()
                .id(itemId)
                .share(share)
                .itemType("TEXT")
                .textContent(text != null ? text : "")
                .sizeBytes(sizeBytes)
                .detectedMime("text/plain")
                .createdAt(now)
                .expiresAt(share.getExpiresAt())
                .downloadCount(0)
                .viewCount(1)
                .isEncrypted(isEncrypted)
                .isCompressed(false)
                .build();

        itemRepository.save(item);

        long nextVersion = (share.getVersion() != null ? share.getVersion() : 1L) + 1;
        share.setVersion(nextVersion);
        share.setUpdatedAt(now);
        shareRepository.save(share);

        Map<String, Object> eventData = new HashMap<>();
        eventData.put("eventType", "ITEM_ADDED");
        eventData.put("shareCode", clean);
        eventData.put("version", nextVersion);
        eventData.put("item", mapToItemDto(item));
        broadcastEvent(clean, "ITEM_ADDED", eventData);

        return mapToItemDto(item);
    }

    public List<ClipboardTextRevisionDto> getTextRevisions(String code) {
        String clean = code.trim().toLowerCase();
        List<ClipboardTextRevisionDto> result = new ArrayList<>();

        // 1. Current active text item
        Optional<ClipboardShareEntity> shareOpt = shareRepository.findById(clean);
        if (shareOpt.isPresent()) {
            ClipboardShareEntity share = shareOpt.get();
            List<ClipboardItemEntity> currentTexts = itemRepository.findByShare_CodeOrderByCreatedAtDesc(clean).stream()
                    .filter(i -> "TEXT".equalsIgnoreCase(i.getItemType()))
                    .toList();
            if (!currentTexts.isEmpty()) {
                ClipboardItemEntity current = currentTexts.get(0);
                if (current.getTextContent() != null && !current.getTextContent().isBlank() && !current.getTextContent().contains("__acklet_redirect__")) {
                    result.add(ClipboardTextRevisionDto.builder()
                            .id(current.getId())
                            .shareCode(clean)
                            .version(share.getVersion() != null ? share.getVersion() : 1L)
                            .textContent(current.getTextContent())
                            .isEncrypted(Boolean.TRUE.equals(current.getIsEncrypted()))
                            .createdAt(current.getCreatedAt() != null ? current.getCreatedAt().toString() : Instant.now().toString())
                            .isCurrent(true)
                            .build());
                }
            }
        }

        // 2. Archived historical revisions
        List<ClipboardTextRevisionEntity> past = revisionRepository.findByShare_CodeOrderByVersionDesc(clean);
        for (ClipboardTextRevisionEntity r : past) {
            result.add(ClipboardTextRevisionDto.builder()
                    .id(r.getId())
                    .shareCode(clean)
                    .version(r.getVersion())
                    .textContent(r.getTextContent())
                    .isEncrypted(r.getIsEncrypted())
                    .createdAt(r.getCreatedAt().toString())
                    .isCurrent(false)
                    .build());
        }
        return result;
    }

    @Transactional
    public ClipboardItemDto restoreTextRevision(String code, String revisionId, String ownerToken) {
        String clean = code.trim().toLowerCase();
        ClipboardShareEntity share = shareRepository.findById(clean)
                .orElseThrow(() -> new IllegalArgumentException("Clipboard not found: " + clean));

        if (share.getOwnerToken() != null && ownerToken != null && !share.getOwnerToken().equals(ownerToken)) {
            throw new SecurityException("Unauthorized to restore revision on this clipboard");
        }

        ClipboardTextRevisionEntity revision = revisionRepository.findById(revisionId)
                .orElseThrow(() -> new IllegalArgumentException("Revision not found: " + revisionId));

        if (!revision.getShare().getCode().equalsIgnoreCase(clean)) {
            throw new SecurityException("Revision does not belong to clipboard " + clean);
        }

        return addTextItem(clean, revision.getTextContent(), null, ownerToken, Boolean.TRUE.equals(revision.getIsEncrypted()));
    }

    @Transactional
    public boolean deleteItem(String code, String itemId, String ownerToken) {
        return deleteItem(code, itemId, ownerToken, null, null);
    }

    @Transactional
    public boolean deleteItem(String code, String itemId, String ownerToken, User currentUser, String pin) {
        String clean = normalizeCode(code);
        Optional<ClipboardShareEntity> shareOpt = shareRepository.findById(clean);
        if (shareOpt.isPresent()) {
            assertCanWrite(shareOpt.get(), currentUser, ownerToken, pin);
        }
        Optional<ClipboardItemEntity> itemOpt = itemRepository.findByIdAndShare_Code(itemId, clean);
        if (itemOpt.isEmpty()) {
            return false;
        }

        ClipboardItemEntity item = itemOpt.get();
        String storagePath = item.getStoragePath();

        itemRepository.delete(item);

        // If it was a stored file, check if orphaned
        if (storagePath != null && !storagePath.isBlank()) {
            List<ClipboardItemEntity> referencing = itemRepository.findByContentHash(item.getContentHash());
            if (referencing.isEmpty()) {
                storageService.deleteBlobIfOrphaned(storagePath);
            }
        }

        return true;
    }

    @Transactional
    public ClipboardItemDto addFileItem(String code, String filename, byte[] content, String mimeType, boolean isImage, boolean isEncrypted, String contentHash) throws IOException {
        return addFileItem(code, filename, content, mimeType, isImage, isEncrypted, contentHash, null, null, null);
    }

    @Transactional
    public ClipboardItemDto addFileItem(
            String code,
            String filename,
            byte[] content,
            String mimeType,
            boolean isImage,
            boolean isEncrypted,
            String contentHash,
            User currentUser,
            String ownerToken,
            String pin
    ) throws IOException {
        String clean = normalizeCode(code);
        ClipboardShareEntity share = getOrAutoProvision(clean);
        assertCanWrite(share, currentUser, ownerToken, pin);

        String sanitizedName = ClipboardSecurityUtil.sanitizeFilename(filename);
        if (ClipboardSecurityUtil.isDangerousExtension(sanitizedName)) {
            throw new IllegalArgumentException("Uploading executable or hazardous files is prohibited for security reasons");
        }

        long size = content != null ? content.length : 0;
        if (size > properties.getMaxFileSizeBytes()) {
            throw new IllegalArgumentException("File size exceeds maximum permitted limit (" + (properties.getMaxFileSizeBytes() / (1024 * 1024)) + " MB)");
        }

        List<ClipboardItemEntity> currentItems = itemRepository.findByShare_CodeOrderByCreatedAtDesc(clean);
        long currentTotalBytes = currentItems.stream().mapToLong(i -> i.getSizeBytes() != null ? i.getSizeBytes() : 0L).sum();
        if (currentTotalBytes + size > properties.getMaxTotalShareSizeBytes()) {
            throw new IllegalArgumentException("Clipboard storage capacity limit (500 MB) exceeded");
        }

        // Store file with safe compression and deduplication
        ClipboardFileStorageService.StorageResult storageResult = storageService.storeDirectFile(
                sanitizedName, content != null ? content : new byte[0], mimeType, isImage, contentHash
        );

        String itemId = "file_" + UUID.randomUUID().toString().replace("-", "").substring(0, 10);
        Instant now = Instant.now();

        // Deduplicate in this share: remove existing item matching hash or name+size
        List<ClipboardItemEntity> existingItems = itemRepository.findByShare_CodeOrderByCreatedAtDesc(clean);
        for (ClipboardItemEntity existing : existingItems) {
            boolean match = (storageResult.getContentHash().equals(existing.getContentHash()))
                    || (sanitizedName.equals(existing.getOriginalName()) && size == existing.getSizeBytes());
            if (match) {
                itemRepository.delete(existing);
            }
        }

        ClipboardItemEntity item = ClipboardItemEntity.builder()
                .id(itemId)
                .share(share)
                .itemType(isImage ? "IMAGE" : "FILE")
                .originalName(sanitizedName)
                .sizeBytes(storageResult.getOriginalSizeBytes())
                .detectedMime(mimeType != null && !mimeType.isBlank() ? mimeType : (isImage ? "image/png" : "application/octet-stream"))
                .storagePath(storageResult.getStoragePath())
                .contentHash(storageResult.getContentHash())
                .isCompressed(storageResult.isCompressed())
                .isEncrypted(isEncrypted)
                .createdAt(now)
                .expiresAt(share.getExpiresAt())
                .downloadCount(0)
                .viewCount(0)
                .build();

        itemRepository.save(item);
        share.setUpdatedAt(now);
        shareRepository.save(share);

        return mapToItemDto(item);
    }

    @Transactional
    public UploadSessionResponse initChunkedUpload(String code, UploadSessionInitRequest request, String ownerToken) {
        String clean = code.trim().toLowerCase();
        ClipboardShareEntity share = getOrAutoProvision(clean);

        if (request.getTotalSize() > properties.getMaxFileSizeBytes()) {
            throw new IllegalArgumentException("File size exceeds maximum limit of " + (properties.getMaxFileSizeBytes() / (1024 * 1024)) + " MB");
        }

        String sanitizedName = ClipboardSecurityUtil.sanitizeFilename(request.getFileName());
        if (ClipboardSecurityUtil.isDangerousExtension(sanitizedName)) {
            throw new IllegalArgumentException("Uploading executable or hazardous files is prohibited for security reasons");
        }

        int chunkSize = request.getChunkSize() > 0 ? request.getChunkSize() : properties.getChunkSize();
        int totalChunks = request.getTotalChunks() > 0 ? request.getTotalChunks() : (int) Math.ceil((double) request.getTotalSize() / chunkSize);

        Instant now = Instant.now();
        Instant sessionExpires = now.plus(properties.getUploadSessionExpiryHours(), ChronoUnit.HOURS);

        // Check if an active resumable session already exists for this (shareCode, fileHash, totalSize)
        if (request.getFileHash() != null && !request.getFileHash().isBlank()) {
            List<ClipboardUploadSessionEntity> existingSessions = sessionRepository.findActiveResumableSessions(
                    clean, request.getFileHash().toLowerCase(), request.getTotalSize(), now
            );

            if (!existingSessions.isEmpty()) {
                ClipboardUploadSessionEntity existing = existingSessions.get(0);
                List<Integer> verifiedChunks = parseUploadedChunks(existing.getUploadedChunks());
                log.info("[ClipboardService] Resuming upload session {} with {}/{} verified chunks",
                        existing.getId(), verifiedChunks.size(), existing.getTotalChunks());

                return UploadSessionResponse.builder()
                        .uploadId(existing.getId())
                        .shareCode(clean)
                        .fileName(existing.getFileName())
                        .totalSize(existing.getTotalSize())
                        .chunkSize(existing.getChunkSize())
                        .totalChunks(existing.getTotalChunks())
                        .uploadedChunks(verifiedChunks)
                        .isComplete(verifiedChunks.size() >= existing.getTotalChunks())
                        .expiresAt(existing.getExpiresAt().toString())
                        .build();
            }
        }

        String uploadId = "upsess_" + UUID.randomUUID().toString().replace("-", "");
        ClipboardUploadSessionEntity session = ClipboardUploadSessionEntity.builder()
                .id(uploadId)
                .share(share)
                .fileName(sanitizedName)
                .totalSize(request.getTotalSize())
                .chunkSize(chunkSize)
                .totalChunks(totalChunks)
                .uploadedChunks("[]")
                .fileHash(request.getFileHash() != null ? request.getFileHash().toLowerCase() : null)
                .isImage(Boolean.TRUE.equals(request.getIsImage()))
                .isEncrypted(Boolean.TRUE.equals(request.getIsEncrypted()))
                .status("IN_PROGRESS")
                .createdAt(now)
                .updatedAt(now)
                .expiresAt(sessionExpires)
                .build();

        sessionRepository.save(session);

        return UploadSessionResponse.builder()
                .uploadId(uploadId)
                .shareCode(clean)
                .fileName(sanitizedName)
                .totalSize(request.getTotalSize())
                .chunkSize(chunkSize)
                .totalChunks(totalChunks)
                .uploadedChunks(Collections.emptyList())
                .isComplete(false)
                .expiresAt(sessionExpires.toString())
                .build();
    }

    @Transactional
    public UploadChunkResponse uploadChunk(String code, String uploadId, int chunkNumber, byte[] chunkBytes) throws IOException {
        String clean = code.trim().toLowerCase();
        Optional<ClipboardUploadSessionEntity> sessionOpt = sessionRepository.findByIdAndShare_Code(uploadId, clean);
        if (sessionOpt.isEmpty()) {
            throw new IllegalArgumentException("Upload session not found or invalid room");
        }

        ClipboardUploadSessionEntity session = sessionOpt.get();
        if (!"IN_PROGRESS".equalsIgnoreCase(session.getStatus())) {
            throw new IllegalStateException("Upload session is no longer active");
        }

        if (session.getExpiresAt().isBefore(Instant.now())) {
            session.setStatus("EXPIRED");
            sessionRepository.save(session);
            throw new IllegalStateException("Upload session has expired");
        }

        if (chunkNumber < 0 || chunkNumber >= session.getTotalChunks()) {
            throw new IllegalArgumentException("Chunk number out of bounds: " + chunkNumber + " (total " + session.getTotalChunks() + ")");
        }

        // Store chunk part on filesystem
        storageService.storeChunk(uploadId, chunkNumber, chunkBytes);

        // Update verified chunks set
        Set<Integer> verified = new TreeSet<>(parseUploadedChunks(session.getUploadedChunks()));
        verified.add(chunkNumber);

        session.setUploadedChunks(serializeUploadedChunks(verified));
        session.setUpdatedAt(Instant.now());
        sessionRepository.save(session);

        boolean complete = verified.size() >= session.getTotalChunks();

        return UploadChunkResponse.builder()
                .chunkNumber(chunkNumber)
                .totalChunks(session.getTotalChunks())
                .uploadedChunks(new ArrayList<>(verified))
                .isComplete(complete)
                .build();
    }

    @Transactional
    public ClipboardItemDto completeChunkedUpload(String code, String uploadId) throws IOException {
        String clean = code.trim().toLowerCase();
        Optional<ClipboardUploadSessionEntity> sessionOpt = sessionRepository.findByIdAndShare_Code(uploadId, clean);
        if (sessionOpt.isEmpty()) {
            throw new IllegalArgumentException("Upload session not found");
        }

        ClipboardUploadSessionEntity session = sessionOpt.get();
        List<Integer> verified = parseUploadedChunks(session.getUploadedChunks());
        if (verified.size() < session.getTotalChunks()) {
            throw new IllegalStateException("Cannot complete upload: missing chunks (" + verified.size() + "/" + session.getTotalChunks() + " uploaded)");
        }

        String mime = session.getIsImage() ? "image/png" : "application/octet-stream";

        // Assemble chunks with deduplication and safe compression
        ClipboardFileStorageService.StorageResult storageResult = storageService.assembleChunks(
                uploadId,
                session.getTotalChunks(),
                session.getFileName(),
                mime,
                session.getFileHash()
        );

        session.setStatus("COMPLETED");
        session.setUpdatedAt(Instant.now());
        sessionRepository.save(session);

        String itemId = "file_" + UUID.randomUUID().toString().replace("-", "").substring(0, 10);
        Instant now = Instant.now();

        // Deduplicate in this share
        List<ClipboardItemEntity> existingItems = itemRepository.findByShare_CodeOrderByCreatedAtDesc(clean);
        for (ClipboardItemEntity existing : existingItems) {
            boolean match = (storageResult.getContentHash().equals(existing.getContentHash()))
                    || (session.getFileName().equals(existing.getOriginalName()) && session.getTotalSize() == existing.getSizeBytes());
            if (match) {
                itemRepository.delete(existing);
            }
        }

        ClipboardItemEntity item = ClipboardItemEntity.builder()
                .id(itemId)
                .share(session.getShare())
                .itemType(session.getIsImage() ? "IMAGE" : "FILE")
                .originalName(session.getFileName())
                .sizeBytes(storageResult.getOriginalSizeBytes())
                .detectedMime(mime)
                .storagePath(storageResult.getStoragePath())
                .contentHash(storageResult.getContentHash())
                .isCompressed(storageResult.isCompressed())
                .isEncrypted(session.getIsEncrypted())
                .createdAt(now)
                .expiresAt(session.getShare().getExpiresAt())
                .downloadCount(0)
                .viewCount(0)
                .build();

        itemRepository.save(item);
        return mapToItemDto(item);
    }

    public Optional<ClipboardItemEntity> getItem(String code, String itemId) {
        return getItem(code, itemId, null, null, null);
    }

    public Optional<ClipboardItemEntity> getItem(String code, String itemId, User currentUser, String ownerToken, String pin) {
        String clean = normalizeCode(code);
        Optional<ClipboardShareEntity> shareOpt = shareRepository.findById(clean);
        if (shareOpt.isPresent()) {
            ClipboardShareEntity share = shareOpt.get();
            if (share.getExpiresAt().isBefore(Instant.now())) {
                return Optional.empty();
            }
            assertCanRead(share, currentUser, ownerToken, pin);
        }
        return itemRepository.findByIdAndShare_Code(itemId, clean);
    }

    public InputStream getFileStream(ClipboardItemEntity item) throws IOException {
        return storageService.getFileStream(item.getStoragePath(), Boolean.TRUE.equals(item.getIsCompressed()));
    }

    public byte[] readByteRange(ClipboardItemEntity item, long start, long end) throws IOException {
        return storageService.readByteRange(
                item.getStoragePath(),
                Boolean.TRUE.equals(item.getIsCompressed()),
                start,
                end,
                item.getSizeBytes()
        );
    }

    @Transactional
    public void incrementDownloadCount(String itemId) {
        itemRepository.findById(itemId).ifPresent(item -> {
            item.setDownloadCount(item.getDownloadCount() + 1);
            itemRepository.save(item);
        });
    }

    @Scheduled(fixedDelay = 3600000) // Hourly background cleanup
    @Transactional
    public void cleanupExpiredData() {
        Instant now = Instant.now();
        log.info("[ClipboardCleanup] Running scheduled cleanup of expired sessions and rooms...");

        // 1. Clean up expired upload sessions (> 24 hours)
        List<ClipboardUploadSessionEntity> expiredSessions = sessionRepository.findByStatusAndExpiresAtBefore("IN_PROGRESS", now);
        for (ClipboardUploadSessionEntity session : expiredSessions) {
            try {
                storageService.deleteChunkSession(session.getId());
                session.setStatus("EXPIRED");
                sessionRepository.save(session);
                log.info("[ClipboardCleanup] Expired incomplete upload session {}", session.getId());
            } catch (Exception e) {
                log.warn("[ClipboardCleanup] Error cleaning upload session {}: {}", session.getId(), e.getMessage());
            }
        }

        // 2. Clean up expired rooms and orphaned blobs
        List<ClipboardShareEntity> expiredShares = shareRepository.findByExpiresAtBefore(now);
        for (ClipboardShareEntity share : expiredShares) {
            try {
                List<ClipboardItemEntity> items = itemRepository.findByShare_CodeOrderByCreatedAtDesc(share.getCode());
                for (ClipboardItemEntity item : items) {
                    if (item.getStoragePath() != null) {
                        storageService.deleteBlobIfOrphaned(item.getStoragePath());
                    }
                }
                shareRepository.delete(share);
                log.info("[ClipboardCleanup] Expired clipboard room {}", share.getCode());
            } catch (Exception e) {
                log.warn("[ClipboardCleanup] Error deleting expired room {}: {}", share.getCode(), e.getMessage());
            }
        }
    }

    private ClipboardShareEntity getOrAutoProvision(String cleanCode) {
        return shareRepository.findById(cleanCode).orElseGet(() -> autoProvisionShare(cleanCode, null));
    }

    private ClipboardShareEntity autoProvisionShare(String cleanCode, User ownerUser) {
        Instant now = Instant.now();
        Instant expiresAt = now.plus(properties.getRetentionDays(), ChronoUnit.DAYS);

        ClipboardShareEntity share = ClipboardShareEntity.builder()
                .code(cleanCode)
                .wordCode(cleanCode + "-clip")
                .ownerToken("tok_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12))
                .ownerUserId(ownerUser != null ? ownerUser.getId() : null)
                .ownerDisplayName(ownerUser != null ? ClipboardSecurityUtil.maskOwnerDisplayName(ownerUser.getEmail()) : null)
                .visibility("PUBLIC_CODE")
                .createdAt(now)
                .updatedAt(now)
                .expiresAt(expiresAt)
                .burnAfterReading(false)
                .liveMode(true)
                .hasPin(false)
                .items(new ArrayList<>())
                .build();

        return shareRepository.save(share);
    }

    private String normalizeCode(String code) {
        return code != null ? code.trim().toLowerCase() : "";
    }

    private boolean isOwner(ClipboardShareEntity share, User currentUser, String providedOwnerToken) {
        if (currentUser != null && share.getOwnerUserId() != null && share.getOwnerUserId().equals(currentUser.getId())) {
            return true;
        }
        return share.getOwnerToken() != null && providedOwnerToken != null && !providedOwnerToken.isBlank()
                && ClipboardSecurityUtil.constantTimeEquals(share.getOwnerToken(), providedOwnerToken.trim());
    }

    private void assertCanRead(ClipboardShareEntity share, User currentUser, String ownerToken, String pin) {
        if ("PRIVATE".equalsIgnoreCase(share.getVisibility()) && !isOwner(share, currentUser, ownerToken)) {
            if (currentUser == null) {
                throw new UnauthorizedException("Sign in to access this private clipboard");
            }
            throw new ForbiddenException("You do not have permission to access this private clipboard");
        }
        if (Boolean.TRUE.equals(share.getHasPin()) && !isOwner(share, currentUser, ownerToken)) {
            if (pin == null || pin.isBlank()) {
                throw new UnauthorizedException("PIN required to access this clipboard");
            }
            if (!ClipboardSecurityUtil.verifyPin(share.getPinHash(), pin)) {
                throw new ForbiddenException("Incorrect PIN for this clipboard");
            }
        }
    }

    private void assertCanWrite(ClipboardShareEntity share, User currentUser, String ownerToken, String pin) {
        if ("PRIVATE".equalsIgnoreCase(share.getVisibility()) && !isOwner(share, currentUser, ownerToken)) {
            if (currentUser == null) {
                throw new UnauthorizedException("Sign in to modify this private clipboard");
            }
            throw new ForbiddenException("You do not have permission to modify this private clipboard");
        }
        if (Boolean.TRUE.equals(share.getHasPin()) && !isOwner(share, currentUser, ownerToken)) {
            if (pin == null || pin.isBlank()) {
                throw new UnauthorizedException("PIN required to modify this clipboard");
            }
            if (!ClipboardSecurityUtil.verifyPin(share.getPinHash(), pin)) {
                throw new ForbiddenException("Incorrect PIN for this clipboard");
            }
        }
    }

    private void assertCanModify(ClipboardShareEntity share, User currentUser, String ownerToken, String pin) {
        if (!isOwner(share, currentUser, ownerToken)) {
            if (currentUser == null && share.getOwnerUserId() != null) {
                throw new UnauthorizedException("Sign in to manage settings for this clipboard");
            }
            throw new ForbiddenException("Only the clipboard owner can change clipboard settings");
        }
    }

    private ClipboardItemDto addTextItemInternal(ClipboardShareEntity share, String text, boolean isEncrypted, Instant now) {
        String clean = share.getCode();
        List<ClipboardItemEntity> existingTexts = itemRepository.findByShare_CodeOrderByCreatedAtDesc(clean).stream()
                .filter(i -> "TEXT".equalsIgnoreCase(i.getItemType()))
                .toList();
        if (!existingTexts.isEmpty()) {
            ClipboardItemEntity oldText = existingTexts.get(0);
            if (oldText.getTextContent() != null && !oldText.getTextContent().isBlank() && !oldText.getTextContent().contains("__acklet_redirect__")) {
                ClipboardTextRevisionEntity revision = ClipboardTextRevisionEntity.builder()
                        .id("rev_" + UUID.randomUUID().toString().replace("-", "").substring(0, 10))
                        .share(share)
                        .version(share.getVersion() != null ? share.getVersion() : 1L)
                        .textContent(oldText.getTextContent())
                        .isEncrypted(Boolean.TRUE.equals(oldText.getIsEncrypted()))
                        .createdAt(oldText.getCreatedAt() != null ? oldText.getCreatedAt() : now)
                        .build();
                revisionRepository.save(revision);
            }
        }
        itemRepository.deleteTextItemsByShareCode(clean);

        long sizeBytes = text != null ? text.getBytes(StandardCharsets.UTF_8).length : 0;
        String itemId = "item_" + UUID.randomUUID().toString().replace("-", "").substring(0, 10);
        ClipboardItemEntity item = ClipboardItemEntity.builder()
                .id(itemId)
                .share(share)
                .itemType("TEXT")
                .textContent(text != null ? text : "")
                .sizeBytes(sizeBytes)
                .detectedMime("text/plain")
                .createdAt(now)
                .expiresAt(share.getExpiresAt())
                .downloadCount(0)
                .viewCount(1)
                .isEncrypted(isEncrypted)
                .isCompressed(false)
                .build();
        itemRepository.save(item);

        long nextVersion = (share.getVersion() != null ? share.getVersion() : 1L) + 1;
        share.setVersion(nextVersion);
        share.setUpdatedAt(now);
        shareRepository.save(share);

        ClipboardItemDto dto = mapToItemDto(item);
        Map<String, Object> eventData = new HashMap<>();
        eventData.put("eventType", "ITEM_ADDED");
        eventData.put("shareCode", clean);
        eventData.put("version", nextVersion);
        eventData.put("item", dto);
        broadcastEvent(clean, "ITEM_ADDED", eventData);
        return dto;
    }

    private ClipboardSearchMetadataDto buildSearchMetadata(
            ClipboardShareEntity share,
            String pin,
            User currentUser,
            String ownerToken,
            Instant now
    ) {
        if (share.getExpiresAt().isBefore(now)) {
            return ClipboardSearchMetadataDto.builder()
                    .code(share.getCode())
                    .wordCode(share.getWordCode())
                    .sourceType("ACKLET")
                    .status("EXPIRED")
                    .visibility(share.getVisibility() != null ? share.getVisibility() : "PUBLIC_CODE")
                    .maxTotalShareSizeBytes(properties.getMaxTotalShareSizeBytes())
                    .expiresAt(share.getExpiresAt().toString())
                    .build();
        }

        boolean owned = isOwner(share, currentUser, ownerToken);
        if ("PRIVATE".equalsIgnoreCase(share.getVisibility()) && !owned) {
            return ClipboardSearchMetadataDto.builder()
                    .code(share.getCode())
                    .sourceType("ACKLET")
                    .status("UNAUTHORIZED")
                    .visibility("PRIVATE")
                    .ownedByCurrentUser(false)
                    .hasPin(Boolean.TRUE.equals(share.getHasPin()))
                    .maxTotalShareSizeBytes(properties.getMaxTotalShareSizeBytes())
                    .build();
        }

        boolean pinLocked = Boolean.TRUE.equals(share.getHasPin())
                && !owned
                && (pin == null || !ClipboardSecurityUtil.verifyPin(share.getPinHash(), pin));

        List<ClipboardItemEntity> items = itemRepository.findByShare_CodeOrderByCreatedAtDesc(share.getCode());
        long totalBytes = items.stream().mapToLong(i -> i.getSizeBytes() != null ? i.getSizeBytes() : 0L).sum();
        int textCount = (int) items.stream()
                .filter(i -> "TEXT".equalsIgnoreCase(i.getItemType()) || "LINK".equalsIgnoreCase(i.getItemType()))
                .filter(i -> i.getTextContent() != null && !i.getTextContent().contains("__acklet_redirect__"))
                .count();
        int imageCount = (int) items.stream().filter(i -> "IMAGE".equalsIgnoreCase(i.getItemType())).count();
        int fileCount = (int) items.stream().filter(i -> "FILE".equalsIgnoreCase(i.getItemType())).count();
        boolean anyEncrypted = items.stream().anyMatch(i -> Boolean.TRUE.equals(i.getIsEncrypted()));

        return ClipboardSearchMetadataDto.builder()
                .code(share.getCode())
                .wordCode(share.getWordCode())
                .title(share.getTitle())
                .ownerDisplayName(share.getOwnerDisplayName())
                .ownedByCurrentUser(owned)
                .visibility(share.getVisibility() != null ? share.getVisibility() : "PUBLIC_CODE")
                .sourceType("ACKLET")
                .status(pinLocked ? "PIN_REQUIRED" : "ACTIVE")
                .hasPin(Boolean.TRUE.equals(share.getHasPin()))
                .isEncrypted(anyEncrypted)
                .itemCount(textCount + imageCount + fileCount)
                .textCount(textCount)
                .imageCount(imageCount)
                .fileCount(fileCount)
                .totalSizeBytes(totalBytes)
                .maxTotalShareSizeBytes(properties.getMaxTotalShareSizeBytes())
                .remainingBytes(Math.max(0L, properties.getMaxTotalShareSizeBytes() - totalBytes))
                .createdAt(share.getCreatedAt().toString())
                .updatedAt(share.getUpdatedAt().toString())
                .expiresAt(share.getExpiresAt().toString())
                .build();
    }

    private Optional<ClipboardShareDto> checkAirVaultShareAsDto(String code, User currentUser) {
        if (!isAirVaultEnabled() || currentUser == null) return Optional.empty();
        AirVaultSharedClipboardRepository avShareRepo = airVaultShareRepoProvider.getIfAvailable();
        AirVaultClipboardItemRepository avItemRepo = airVaultItemRepoProvider.getIfAvailable();
        if (avShareRepo == null || avItemRepo == null) return Optional.empty();

        Optional<AirVaultSharedClipboard> avOpt = avShareRepo.findByIdAndDeletedAtIsNull(code);
        if (avOpt.isEmpty()) return Optional.empty();
        AirVaultSharedClipboard av = avOpt.get();
        if (av.getOwnerIdentityId() == null || !av.getOwnerIdentityId().equals(currentUser.getId())) {
            throw new ForbiddenException("Unauthorized to access this AirVault clipboard");
        }
        if (av.getExpiresAt() != null && av.getExpiresAt().isBefore(Instant.now())) {
            return Optional.empty();
        }

        List<AirVaultClipboardItem> avItems = avItemRepo.findByClipboardIdAndDeletedAtIsNullOrderBySeqAsc(av.getId());
        List<ClipboardItemDto> mapped = avItems.stream().map(it -> {
            String payload = it.getPayload() != null ? it.getPayload() : "";
            long byteLen = payload.getBytes(StandardCharsets.UTF_8).length;
            return ClipboardItemDto.builder()
                    .id(it.getId() != null ? it.getId().toString() : UUID.randomUUID().toString())
                    .shareCode(av.getId())
                    .itemType("TEXT")
                    .textContent(payload)
                    .originalName(it.getAuthorName() != null ? it.getAuthorName() : ("AirVault item #" + it.getSeq()))
                    .sizeBytes(byteLen)
                    .detectedMime("text/plain")
                    .createdAt(it.getCreatedAt() != null ? it.getCreatedAt().toString() : Instant.now().toString())
                    .isEncrypted(false)
                    .build();
        }).toList();

        long totalBytes = mapped.stream().mapToLong(ClipboardItemDto::getSizeBytes).sum();
        int textCount = (int) mapped.stream().filter(i -> "TEXT".equalsIgnoreCase(i.getItemType())).count();
        int imageCount = (int) mapped.stream().filter(i -> "IMAGE".equalsIgnoreCase(i.getItemType())).count();
        int fileCount = (int) mapped.stream().filter(i -> "FILE".equalsIgnoreCase(i.getItemType())).count();

        return Optional.of(ClipboardShareDto.builder()
                .code(av.getId())
                .title(av.getTitle())
                .ownerDisplayName(av.getOwnerUsername())
                .ownedByCurrentUser(true)
                .visibility("PRIVATE")
                .createdAt(av.getCreatedAt().toString())
                .expiresAt(av.getExpiresAt() != null ? av.getExpiresAt().toString() : Instant.now().plus(7, ChronoUnit.DAYS).toString())
                .liveMode(true)
                .hasPin(false)
                .items(mapped)
                .textCount(textCount)
                .imageCount(imageCount)
                .fileCount(fileCount)
                .totalSizeBytes(totalBytes)
                .build());
    }

    private ClipboardSearchMetadataDto buildAirVaultSearchMetadata(AirVaultSharedClipboard av, User currentUser, Instant now) {
        if (av.getExpiresAt() != null && av.getExpiresAt().isBefore(now)) {
            return ClipboardSearchMetadataDto.builder()
                    .code(av.getId())
                    .sourceType("AIRVAULT")
                    .status("EXPIRED")
                    .maxTotalShareSizeBytes(properties.getMaxTotalShareSizeBytes())
                    .expiresAt(av.getExpiresAt().toString())
                    .build();
        }
        boolean owned = av.getOwnerIdentityId() != null && av.getOwnerIdentityId().equals(currentUser.getId());
        if (!owned) {
            return ClipboardSearchMetadataDto.builder()
                    .code(av.getId())
                    .sourceType("AIRVAULT")
                    .status("UNAUTHORIZED")
                    .visibility("PRIVATE")
                    .ownedByCurrentUser(false)
                    .maxTotalShareSizeBytes(properties.getMaxTotalShareSizeBytes())
                    .build();
        }
        AirVaultClipboardItemRepository avItemRepo = airVaultItemRepoProvider.getIfAvailable();
        long count = avItemRepo != null ? avItemRepo.countByClipboardIdAndDeletedAtIsNull(av.getId()) : 0L;
        return ClipboardSearchMetadataDto.builder()
                .code(av.getId())
                .title(av.getTitle())
                .ownerDisplayName(av.getOwnerUsername())
                .ownedByCurrentUser(true)
                .visibility("PRIVATE")
                .sourceType("AIRVAULT")
                .status("ACTIVE")
                .itemCount((int) count)
                .maxTotalShareSizeBytes(properties.getMaxTotalShareSizeBytes())
                .remainingBytes(properties.getMaxTotalShareSizeBytes())
                .createdAt(av.getCreatedAt().toString())
                .updatedAt(av.getUpdatedAt().toString())
                .expiresAt(av.getExpiresAt() != null ? av.getExpiresAt().toString() : null)
                .build();
    }

    private String generateUniqueCode() {
        for (int attempts = 0; attempts < 100; attempts++) {
            StringBuilder sb = new StringBuilder(5);
            for (int i = 0; i < 5; i++) {
                sb.append(CODE_CHARS.charAt(RANDOM.nextInt(CODE_CHARS.length())));
            }
            String code = sb.toString();
            if (!shareRepository.existsById(code)) {
                return code;
            }
        }
        return UUID.randomUUID().toString().substring(0, 5);
    }

    private List<Integer> parseUploadedChunks(String json) {
        if (json == null || json.isBlank()) return Collections.emptyList();
        try {
            return objectMapper.readValue(json, new TypeReference<List<Integer>>() {});
        } catch (Exception e) {
            return Collections.emptyList();
        }
    }

    private String serializeUploadedChunks(Set<Integer> chunks) {
        try {
            return objectMapper.writeValueAsString(new ArrayList<>(chunks));
        } catch (Exception e) {
            return "[]";
        }
    }

    private ClipboardShareDto mapToShareDto(ClipboardShareEntity entity, List<ClipboardItemEntity> items) {
        return mapToShareDto(entity, items, null, entity.getOwnerToken(), true);
    }

    private ClipboardShareDto mapToShareDto(
            ClipboardShareEntity entity,
            List<ClipboardItemEntity> items,
            User currentUser,
            String providedOwnerToken,
            boolean exposeOwnerToken
    ) {
        List<ClipboardItemDto> itemDtos = items.stream().map(this::mapToItemDto).collect(Collectors.toList());
        long totalSize = itemDtos.stream().mapToLong(ClipboardItemDto::getSizeBytes).sum();
        int textCount = (int) itemDtos.stream().filter(i -> "TEXT".equalsIgnoreCase(i.getItemType())).count();
        int imageCount = (int) itemDtos.stream().filter(i -> "IMAGE".equalsIgnoreCase(i.getItemType())).count();
        int fileCount = (int) itemDtos.stream().filter(i -> "FILE".equalsIgnoreCase(i.getItemType())).count();

        boolean owned = isOwner(entity, currentUser, providedOwnerToken);

        return ClipboardShareDto.builder()
                .code(entity.getCode())
                .wordCode(entity.getWordCode())
                .ownerToken(exposeOwnerToken ? entity.getOwnerToken() : null)
                .title(entity.getTitle())
                .ownerDisplayName(entity.getOwnerDisplayName())
                .ownedByCurrentUser(owned)
                .visibility(entity.getVisibility() != null ? entity.getVisibility() : "PUBLIC_CODE")
                .createdAt(entity.getCreatedAt().toString())
                .expiresAt(entity.getExpiresAt().toString())
                .burnAfterReading(entity.getBurnAfterReading())
                .liveMode(entity.getLiveMode())
                .hasPin(entity.getHasPin())
                .version(entity.getVersion() != null ? entity.getVersion() : 1L)
                .items(itemDtos)
                .textCount(textCount)
                .imageCount(imageCount)
                .fileCount(fileCount)
                .totalSizeBytes(totalSize)
                .build();
    }

    private ClipboardItemDto mapToItemDto(ClipboardItemEntity item) {
        String clean = item.getShare().getCode();
        return ClipboardItemDto.builder()
                .id(item.getId())
                .shareCode(clean)
                .itemType(item.getItemType())
                .textContent(item.getTextContent())
                .originalName(item.getOriginalName())
                .sizeBytes(item.getSizeBytes())
                .detectedMime(item.getDetectedMime())
                .createdAt(item.getCreatedAt().toString())
                .previewUrl("/api/v1/clipboard/shares/" + clean + "/items/" + item.getId() + "/download")
                .downloadUrl("/api/v1/clipboard/shares/" + clean + "/items/" + item.getId() + "/download")
                .downloadCount(item.getDownloadCount())
                .viewCount(item.getViewCount())
                .isEncrypted(item.getIsEncrypted())
                .contentHash(item.getContentHash())
                .build();
    }
}
