package com.code.acklet.tool.tools.compiler.service;

import com.code.acklet.shared.security.RateLimitingService;
import com.code.acklet.tool.tools.compiler.dto.CompilerModels.*;
import com.code.acklet.user.entity.User;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

@Slf4j
@Service
public class CompilerSnippetService {

    private static final String BASE62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
    private static final int SHORT_CODE_LEN = 7;
    private static final int MAX_FILES_PER_SNIPPET = 10;
    private static final int MAX_FILE_BYTES = 102400; // 100 KB

    private final SecureRandom random = new SecureRandom();
    private final ObjectMapper objectMapper;
    private final JdbcTemplate jdbcTemplate;
    private final RateLimitingService rateLimitingService;

    // In-memory fallback used only in isolated unit tests without DataSource.
    private final Map<String, SnippetDto> memoryByCode = new ConcurrentHashMap<>();
    private final Map<UUID, UUID> memoryOwners = new ConcurrentHashMap<>();

    @Autowired
    public CompilerSnippetService(
        ObjectMapper objectMapper,
        @Autowired(required = false) JdbcTemplate jdbcTemplate,
        @Autowired(required = false) RateLimitingService rateLimitingService
    ) {
        this.objectMapper = objectMapper;
        this.jdbcTemplate = jdbcTemplate;
        this.rateLimitingService = rateLimitingService;
    }

    public SnippetDto createSnippet(CreateSnippetRequest request, User currentUser, String clientIp) {
        enforceShareRateLimit(currentUser, clientIp);
        validateFiles(request.getFiles());

        String langId = normalizeLanguage(request.getLanguageId());
        String title = sanitizeTitle(request.getTitle(), request.getFiles().get(0).getFilename());
        String stdin = request.getStdin() == null ? "" : request.getStdin();
        String shortCode = generateUniqueShortCode();
        UUID id = UUID.randomUUID();
        Instant now = Instant.now();
        UUID userId = currentUser != null ? currentUser.getId() : null;

        SnippetDto dto = SnippetDto.builder()
            .id(id)
            .shortCode(shortCode)
            .title(title)
            .languageId(langId)
            .files(sanitizeFiles(request.getFiles()))
            .stdin(stdin)
            .isPublic(request.isPublic())
            .viewCount(0)
            .shareUrl("/c/" + shortCode)
            .ownedByCurrentUser(userId != null)
            .createdAt(now)
            .updatedAt(now)
            .build();

        persistSnippet(dto, userId, null);
        return dto;
    }

    public SnippetDto getByShortCode(String rawCode, User currentUser) {
        String code = normalizeCode(rawCode);
        if (jdbcTemplate != null) {
            try {
                jdbcTemplate.update(
                    "UPDATE compiler_snippets SET view_count = view_count + 1 WHERE short_code = ?",
                    code
                );
                List<SnippetRow> rows = jdbcTemplate.query(
                    """
                    SELECT id, short_code, user_id, title, language_id, files_json::text, stdin_text,
                           is_public, forked_from_id, view_count, created_at, updated_at
                    FROM compiler_snippets
                    WHERE short_code = ?
                    """,
                    (rs, rowNum) -> new SnippetRow(
                        (UUID) rs.getObject("id"),
                        rs.getString("short_code"),
                        (UUID) rs.getObject("user_id"),
                        rs.getString("title"),
                        rs.getString("language_id"),
                        rs.getString(6),
                        rs.getString("stdin_text"),
                        rs.getBoolean("is_public"),
                        (UUID) rs.getObject("forked_from_id"),
                        rs.getInt("view_count"),
                        rs.getTimestamp("created_at").toInstant(),
                        rs.getTimestamp("updated_at").toInstant()
                    ),
                    code
                );
                if (!rows.isEmpty()) {
                    return toDto(rows.get(0), currentUser);
                }
            } catch (Exception ex) {
                log.warn("[CompilerSnippet] DB read failed for {}: {}", code, ex.getMessage());
            }
        }

        SnippetDto mem = memoryByCode.get(code);
        if (mem == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Snippet not found: " + code);
        }
        SnippetDto updated = SnippetDto.builder()
            .id(mem.getId())
            .shortCode(mem.getShortCode())
            .title(mem.getTitle())
            .languageId(mem.getLanguageId())
            .files(mem.getFiles())
            .stdin(mem.getStdin())
            .isPublic(mem.isPublic())
            .forkedFromId(mem.getForkedFromId())
            .viewCount(mem.getViewCount() + 1)
            .shareUrl(mem.getShareUrl())
            .ownedByCurrentUser(isOwner(mem.getId(), currentUser))
            .createdAt(mem.getCreatedAt())
            .updatedAt(mem.getUpdatedAt())
            .build();
        memoryByCode.put(code, updated);
        return updated;
    }

    public SnippetDto forkSnippet(String rawCode, User currentUser, String clientIp) {
        SnippetDto source = getByShortCode(rawCode, currentUser);
        enforceShareRateLimit(currentUser, clientIp);

        UUID id = UUID.randomUUID();
        String newCode = generateUniqueShortCode();
        Instant now = Instant.now();
        UUID userId = currentUser != null ? currentUser.getId() : null;

        SnippetDto forked = SnippetDto.builder()
            .id(id)
            .shortCode(newCode)
            .title(source.getTitle().endsWith("(Fork)") ? source.getTitle() : source.getTitle() + " (Fork)")
            .languageId(source.getLanguageId())
            .files(source.getFiles())
            .stdin(source.getStdin())
            .isPublic(true)
            .forkedFromId(source.getId())
            .viewCount(0)
            .shareUrl("/c/" + newCode)
            .ownedByCurrentUser(userId != null)
            .createdAt(now)
            .updatedAt(now)
            .build();

        persistSnippet(forked, userId, source.getId());
        return forked;
    }

    public List<SnippetDto> listMySnippets(User currentUser) {
        if (currentUser == null || currentUser.getId() == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Sign in to view your saved snippets.");
        }
        UUID userId = currentUser.getId();
        if (jdbcTemplate != null) {
            try {
                List<SnippetRow> rows = jdbcTemplate.query(
                    """
                    SELECT id, short_code, user_id, title, language_id, files_json::text, stdin_text,
                           is_public, forked_from_id, view_count, created_at, updated_at
                    FROM compiler_snippets
                    WHERE user_id = ?
                    ORDER BY created_at DESC
                    LIMIT 50
                    """,
                    (rs, rowNum) -> new SnippetRow(
                        (UUID) rs.getObject("id"),
                        rs.getString("short_code"),
                        (UUID) rs.getObject("user_id"),
                        rs.getString("title"),
                        rs.getString("language_id"),
                        rs.getString(6),
                        rs.getString("stdin_text"),
                        rs.getBoolean("is_public"),
                        (UUID) rs.getObject("forked_from_id"),
                        rs.getInt("view_count"),
                        rs.getTimestamp("created_at").toInstant(),
                        rs.getTimestamp("updated_at").toInstant()
                    ),
                    userId
                );
                return rows.stream().map(r -> toDto(r, currentUser)).toList();
            } catch (Exception ex) {
                log.warn("[CompilerSnippet] DB list failed for user {}: {}", userId, ex.getMessage());
            }
        }

        return memoryByCode.values().stream()
            .filter(s -> userId.equals(memoryOwners.get(s.getId())))
            .sorted(Comparator.comparing(SnippetDto::getCreatedAt).reversed())
            .limit(50)
            .toList();
    }

    public void deleteSnippet(UUID id, User currentUser) {
        if (currentUser == null || currentUser.getId() == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Sign in to delete snippets.");
        }
        if (jdbcTemplate != null) {
            try {
                int updated = jdbcTemplate.update(
                    "DELETE FROM compiler_snippets WHERE id = ? AND user_id = ?",
                    id,
                    currentUser.getId()
                );
                if (updated == 0) {
                    throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Snippet not found.");
                }
                return;
            } catch (ResponseStatusException rse) {
                throw rse;
            } catch (Exception ex) {
                log.warn("[CompilerSnippet] DB delete failed for {}: {}", id, ex.getMessage());
            }
        }

        UUID owner = memoryOwners.get(id);
        if (owner == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Snippet not found.");
        }
        if (!owner.equals(currentUser.getId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You can only delete your own snippets.");
        }
        memoryOwners.remove(id);
        memoryByCode.values().removeIf(s -> s.getId().equals(id));
    }

    private void persistSnippet(SnippetDto dto, UUID userId, UUID forkedFromId) {
        if (jdbcTemplate != null) {
            try {
                String json = objectMapper.writeValueAsString(dto.getFiles());
                jdbcTemplate.update(
                    """
                    INSERT INTO compiler_snippets
                        (id, short_code, user_id, title, language_id, files_json, stdin_text, is_public, forked_from_id, view_count, created_at, updated_at)
                    VALUES
                        (?, ?, ?, ?, ?, CAST(? AS jsonb), ?, ?, ?, ?, ?, ?)
                    """,
                    dto.getId(),
                    dto.getShortCode(),
                    userId,
                    dto.getTitle(),
                    dto.getLanguageId(),
                    json,
                    dto.getStdin(),
                    dto.isPublic(),
                    forkedFromId,
                    dto.getViewCount(),
                    Timestamp.from(dto.getCreatedAt()),
                    Timestamp.from(dto.getUpdatedAt())
                );
                return;
            } catch (Exception ex) {
                log.warn("[CompilerSnippet] DB persist failed, using in-memory fallback: {}", ex.getMessage());
            }
        }
        memoryByCode.put(dto.getShortCode(), dto);
        if (userId != null) {
            memoryOwners.put(dto.getId(), userId);
        }
    }

    private void enforceShareRateLimit(User currentUser, String clientIp) {
        if (rateLimitingService == null) return;
        String key = currentUser != null
            ? "compiler:snippet:user:" + currentUser.getId()
            : "compiler:snippet:guest:" + (clientIp == null ? "unknown" : clientIp);
        int limit = currentUser != null ? 120 : 30;
        if (!rateLimitingService.isAllowed(key, limit, 60)) {
            throw new ResponseStatusException(
                HttpStatus.TOO_MANY_REQUESTS,
                "Rate limit exceeded (" + limit + "/min). Please wait a moment and try again."
            );
        }
    }

    private void validateFiles(List<SnippetFileDto> files) {
        if (files == null || files.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "At least one file is required.");
        }
        if (files.size() > MAX_FILES_PER_SNIPPET) {
            throw new ResponseStatusException(
                HttpStatus.BAD_REQUEST,
                "A snippet can include up to " + MAX_FILES_PER_SNIPPET + " files."
            );
        }
        for (SnippetFileDto file : files) {
            String code = file.getCode() == null ? "" : file.getCode();
            if (code.getBytes(StandardCharsets.UTF_8).length > MAX_FILE_BYTES) {
                throw new ResponseStatusException(
                    HttpStatus.PAYLOAD_TOO_LARGE,
                    "File " + file.getFilename() + " exceeds the 100 KB limit."
                );
            }
        }
    }

    private List<SnippetFileDto> sanitizeFiles(List<SnippetFileDto> files) {
        List<SnippetFileDto> out = new ArrayList<>();
        for (SnippetFileDto f : files) {
            String name = f.getFilename() == null ? "main.txt" : f.getFilename().replaceAll("[/\\\\:*?\"<>|]", "").trim();
            if (name.isEmpty()) name = "main.txt";
            if (name.length() > 80) name = name.substring(0, 80);
            out.add(SnippetFileDto.builder()
                .filename(name)
                .languageId(normalizeLanguage(f.getLanguageId()))
                .code(f.getCode() == null ? "" : f.getCode())
                .build());
        }
        return out;
    }

    private String normalizeLanguage(String lang) {
        String clean = lang == null ? "python" : lang.trim().toLowerCase(Locale.ROOT);
        return clean.isEmpty() ? "python" : clean;
    }

    private String sanitizeTitle(String title, String fallback) {
        String raw = (title == null || title.isBlank()) ? fallback : title.trim();
        if (raw == null || raw.isBlank()) return "Untitled snippet";
        return raw.length() > 120 ? raw.substring(0, 120) : raw;
    }

    private String normalizeCode(String code) {
        String clean = code == null ? "" : code.trim();
        if (!clean.matches("[A-Za-z0-9]{4,16}")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid snippet code.");
        }
        return clean;
    }

    private String generateUniqueShortCode() {
        for (int attempt = 0; attempt < 8; attempt++) {
            StringBuilder sb = new StringBuilder(SHORT_CODE_LEN);
            for (int i = 0; i < SHORT_CODE_LEN; i++) {
                sb.append(BASE62.charAt(random.nextInt(BASE62.length())));
            }
            String candidate = sb.toString();
            if (!existsCode(candidate)) return candidate;
        }
        return UUID.randomUUID().toString().replace("-", "").substring(0, 8);
    }

    private boolean existsCode(String code) {
        if (memoryByCode.containsKey(code)) return true;
        if (jdbcTemplate != null) {
            try {
                Integer cnt = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM compiler_snippets WHERE short_code = ?",
                    Integer.class,
                    code
                );
                return cnt != null && cnt > 0;
            } catch (Exception ignored) {
                return false;
            }
        }
        return false;
    }

    private boolean isOwner(UUID snippetId, User user) {
        return user != null && user.getId() != null && user.getId().equals(memoryOwners.get(snippetId));
    }

    private SnippetDto toDto(SnippetRow row, User currentUser) {
        List<SnippetFileDto> files = List.of();
        try {
            files = objectMapper.readValue(row.filesJson(), new TypeReference<>() {});
        } catch (Exception ex) {
            log.warn("[CompilerSnippet] Failed to parse files JSON for {}", row.shortCode());
        }
        boolean owned = currentUser != null && currentUser.getId() != null && currentUser.getId().equals(row.userId());
        return SnippetDto.builder()
            .id(row.id())
            .shortCode(row.shortCode())
            .title(row.title())
            .languageId(row.languageId())
            .files(files)
            .stdin(row.stdinText())
            .isPublic(row.isPublic())
            .forkedFromId(row.forkedFromId())
            .viewCount(row.viewCount())
            .shareUrl("/c/" + row.shortCode())
            .ownedByCurrentUser(owned)
            .createdAt(row.createdAt())
            .updatedAt(row.updatedAt())
            .build();
    }

    private record SnippetRow(
        UUID id,
        String shortCode,
        UUID userId,
        String title,
        String languageId,
        String filesJson,
        String stdinText,
        boolean isPublic,
        UUID forkedFromId,
        int viewCount,
        Instant createdAt,
        Instant updatedAt
    ) {}
}
