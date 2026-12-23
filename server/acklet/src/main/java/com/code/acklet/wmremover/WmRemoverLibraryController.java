package com.code.acklet.wmremover;

import com.code.acklet.user.entity.User;
import com.code.acklet.wmremover.WmSavedMarkService.GuestCandidate;
import com.code.acklet.wmremover.WmSavedMarkService.SavedMarkDto;
import com.code.acklet.wmremover.WmSavedMarkService.SavedMarkMatchResult;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/watermark-remover/library")
@RequiredArgsConstructor
@Tag(name = "Watermark Library API", description = "Per-user reusable watermark masks, templates, and multi-scale matching")
public class WmRemoverLibraryController {

    private final WmSavedMarkService libraryService;
    private final ObjectMapper objectMapper;

    public record RenameRequest(String name) {}

    @Operation(summary = "List saved watermark marks for the signed-in user")
    @GetMapping(produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<List<SavedMarkDto>> list(@AuthenticationPrincipal User currentUser) {
        if (currentUser == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        return ResponseEntity.ok(libraryService.listMarks(currentUser.getId()));
    }

    @Operation(summary = "Save a confirmed watermark mask/template to the signed-in user's library")
    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<SavedMarkDto> save(
            @AuthenticationPrincipal User currentUser,
            @RequestParam("image") MultipartFile image,
            @RequestParam(value = "mask", required = false) MultipartFile mask,
            @RequestParam(value = "name", required = false) String name,
            @RequestParam(value = "x", required = false) Integer x,
            @RequestParam(value = "y", required = false) Integer y,
            @RequestParam(value = "width", required = false) Integer width,
            @RequestParam(value = "height", required = false) Integer height
    ) throws Exception {
        if (currentUser == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        SavedMarkDto saved = libraryService.saveMark(
                currentUser.getId(),
                name,
                image.getBytes(),
                mask != null && !mask.isEmpty() ? mask.getBytes() : null,
                x, y, width, height
        );
        return ResponseEntity.status(HttpStatus.CREATED).body(saved);
    }

    @Operation(summary = "Rename a saved watermark mark")
    @PatchMapping(value = "/{id}", consumes = MediaType.APPLICATION_JSON_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<SavedMarkDto> rename(
            @AuthenticationPrincipal User currentUser,
            @PathVariable("id") UUID id,
            @RequestBody RenameRequest body
    ) {
        if (currentUser == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        return ResponseEntity.ok(libraryService.renameMark(currentUser.getId(), id, body != null ? body.name() : null));
    }

    @Operation(summary = "Delete a saved watermark mark")
    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(
            @AuthenticationPrincipal User currentUser,
            @PathVariable("id") UUID id
    ) {
        if (currentUser == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        libraryService.deleteMark(currentUser.getId(), id);
        return ResponseEntity.noContent().build();
    }

    @Operation(summary = "Match an uploaded image against the user's saved watermark marks (multi-scale coarse-to-fine)")
    @PostMapping(value = "/match", consumes = MediaType.MULTIPART_FORM_DATA_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<SavedMarkMatchResult> match(
            @AuthenticationPrincipal User currentUser,
            @RequestParam("image") MultipartFile image,
            @RequestParam(value = "candidates", required = false) String candidatesJson
    ) throws Exception {
        byte[] imageBytes = image.getBytes();
        if (currentUser != null) {
            return ResponseEntity.ok(libraryService.matchForUser(currentUser.getId(), imageBytes));
        }
        if (candidatesJson != null && !candidatesJson.isBlank()) {
            List<GuestCandidate> candidates = objectMapper.readValue(candidatesJson, new TypeReference<>() {});
            return ResponseEntity.ok(libraryService.matchGuestCandidates(imageBytes, candidates));
        }
        return ResponseEntity.ok(new SavedMarkMatchResult(false, null, null, 0, 0, 0, 0, null));
    }
}
