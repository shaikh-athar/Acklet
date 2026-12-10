---
title: "Google Workspace Integration Guide (File Converter)"
type: operations
status: in-progress
created: 2026-12-08
last_updated: 2026-12-09
owner: "Acklet File Converter & Backend"
related:
  - "[[00-index/operations-moc]]"
  - "[[02-features/file-converter/README]]"
  - "[[03-modules/integration-and-reliability]]"
  - "[[07-operations/build-configuration]]"
depends_on:
  - "[[01-overview/architecture-overview]]"
  - "[[07-operations/setup-and-local-dev]]"
tags:
  - acklet
  - operations
  - google-workspace
  - oauth
  - file-converter
---

# Google Workspace Integration Guide (File Converter)

## 1. Basic Information
- **Summary:** End-to-end Google Cloud Console setup, Drive API v3 contract, OAuth 2.0 + PKCE security architecture, PostgreSQL token/dedup schema, and production checklist for opening or saving converted files in Google Docs, Sheets, Slides, and Drive.
- **Purpose:** Enables users of [[02-features/file-converter/README]] to open converted outputs directly in Google Workspace editors or store binaries in Google Drive using least-privilege `drive.file` consent.
- **Scope:** Covers Google Cloud Console configuration, MIME mapping, confidential Spring Boot OAuth flow, frontend/backend adaptation, quotas, and launch QA, aligned with [[01-overview/architecture-overview]] and [[07-operations/setup-and-local-dev]].
- **Entry Point / URL:** [[00-index/operations-moc]], [PlatformOpenController.java](../../server/acklet/src/main/java/com/code/acklet/converter/platform/PlatformOpenController.java), [platform-registry.config.ts](../../client/apps/tool-file-converter/src/config/platform-registry.config.ts).

## 2. Advanced Information

### 2.1 Platforms & Format Compatibility Matrix
Google Drive API v3 `files.create` uses two MIME types: (1) the uploaded bytes' source MIME type, and (2) optional destination metadata `mimeType` (`application/vnd.google-apps.*` to convert on import, or source MIME to store unconverted in Drive).

| Target App | Target `mimeType` | Supported Formats | Key Limits & Notes |
|---|---|---|---|
| **Google Docs** | `application/vnd.google-apps.document` | `.docx`, `.doc`, `.odt`, `.rtf`, `.txt`, `.html` *(optional `.md`, `.pdf` OCR)* | Max **50 MB** (`1.02M` chars for text); PDF defaults to Drive PDF Viewer unless OCR edit mode is requested |
| **Google Sheets** | `application/vnd.google-apps.spreadsheet` | `.xlsx`, `.xls`, `.ods`, `.csv`, `.tsv` | Max **100 MB** / **20M cells** (`50k` chars/cell); ensure explicit `"tsv"` check in [PlatformOpenService.java](../../server/acklet/src/main/java/com/code/acklet/converter/platform/PlatformOpenService.java#L314) |
| **Google Slides** | `application/vnd.google-apps.presentation` | `.pptx`, `.ppt`, `.odp` | Max **100 MB**; proprietary SmartArt/animations may normalize |
| **Google Drive** | *(source MIME type)* | Any converted output (`.pdf`, `.zip`, images, `.json`, `.yaml`, `.xml`, `.srt`, `.vtt`, `.vcf`, `.epub`) | Stores exact SHA-256 verified artifact; opens via `webViewLink`; Acklet caps upload at **50 MB** |

- **Resumable Upload Rule:** Drive API `uploadType=multipart` strictly fails above **5 MB**. All uploads `> 5 MB` (up to Acklet's 50 MB cap) must use `uploadType=resumable`.

### 2.2 Google Cloud Console Setup Runbook
1. **Projects:** Create separate **Dev** and **Prod** projects in Google Cloud Console and enable **Google Drive API** (`drive.googleapis.com`). (Docs/Sheets/Slides APIs are unnecessary—Drive v3 handles import conversion and returns `webViewLink`.)
2. **Branding (OAuth Consent Screen):** Set App name (`Acklet File Converter`), support/dev email, homepage (`https://acklet.com`), privacy/terms URLs, and authorized top-level domains (`acklet.com`).
3. **Audience:** Use **External — Testing** (up to 100 test users; 7-day refresh token expiry) during QA, then publish to **External — In Production** after domain verification in Google Search Console and Brand Verification.
4. **Scopes (Non-Sensitive Only):** Add `https://www.googleapis.com/auth/drive.file` (plus optional `openid`, `email`, `profile`). **Never** add `drive`, `drive.readonly`, `documents`, `spreadsheets`, or `presentations` (which trigger annual CASA audits).
5. **OAuth 2.0 Web Client:**
   - **Authorized JavaScript origins:** `http://localhost:4200`, `http://file-converter.localhost:4200`, `http://localhost:8080` (Dev); `https://acklet.com`, `https://file-converter.acklet.com` (Prod).
   - **Authorized redirect URIs:** `http://localhost:8080/api/file-converter/platforms/google/callback` (Dev); `https://api.acklet.com/api/file-converter/platforms/google/callback` (Prod).

### 2.3 API Endpoints & OAuth Security Architecture
- **Flow:** Confidential Authorization Code Flow + **PKCE (`S256`)** + cryptographic HMAC-bound single-use `state` (10-minute TTL).
- **Required Google Endpoints:**
  - `GET https://accounts.google.com/o/oauth2/v2/auth` (`access_type=offline`, `include_granted_scopes=true`, `prompt=consent` on first grant)
  - `POST https://oauth2.googleapis.com/token` (code exchange & `refresh_token` rotation 60s before expiry)
  - `POST https://oauth2.googleapis.com/revoke` (disconnect/revoke)
  - `POST https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart|resumable&fields=id,name,mimeType,webViewLink`
  - `GET https://www.googleapis.com/drive/v3/files/{fileId}?fields=id,trashed,webViewLink` (dedup verification)
- **Token Security & Session Binding:**
  - Encrypt `access_token` and `refresh_token` at rest with persistent master key via [CryptoUtils](../../server/acklet/src/main/java/com/code/acklet/shared/security/CryptoUtils.java) (`AES-256-GCM`), replacing the in-memory `ConcurrentHashMap` in [PlatformTokenStore.java](../../server/acklet/src/main/java/com/code/acklet/converter/platform/PlatformTokenStore.java).
  - Bind anonymous callers via `HttpOnly` / `Secure` / `SameSite=Lax` `ACKLET_FC_SESSION` cookie (endpoints `.permitAll()` in [SecurityConfig.java](../../server/acklet/src/main/java/com/code/acklet/shared/security/SecurityConfig.java#L52)), linking `user_id` when authenticated.
  - Lock `window.opener.postMessage` in [PlatformOpenController.java](../../server/acklet/src/main/java/com/code/acklet/converter/platform/PlatformOpenController.java#L75) to `app.converter.platforms.allowed-frontend-origins` (no `'*'`).
- **Acklet Backend Endpoints (`/api/file-converter/platforms/*`):**
  - `GET /status`, `GET /google/auth-url`, `GET /google/callback`, `POST /google/open`, `POST /google/disconnect`.

### 2.4 Architecture, Code Roots & Target `V60` Schema
```mermaid
flowchart LR
    UI["tool-file-converter UI<br/>Open in + Consent Bar"] --> CTRL["PlatformOpenController"]
    CTRL --> SVC["PlatformOpenService<br/>SHA-256 + Dedup + Retry"]
    SVC --> DRIVE["GoogleDriveUploadClient<br/>Multipart <=5MB / Resumable >5MB"]
    SVC --> TOK["PlatformTokenService<br/>AES-256-GCM + PKCE + Refresh"]
    TOK --> PG[("PostgreSQL (V60)<br/>platform_connections<br/>platform_oauth_states<br/>platform_uploaded_files")]
    DRIVE --> GAPI["Google Drive API v3"]
```
- **Code Roots & Config:**
  - [ConverterProperties.java](../../server/acklet/src/main/java/com/code/acklet/converter/ConverterProperties.java), [application.properties](../../server/acklet/src/main/resources/application.properties), [application.yaml](../../server/acklet/src/main/resources/application.yaml)
  - [converter.service.ts](../../client/apps/tool-file-converter/src/converter.service.ts), [converter.component.ts](../../client/apps/tool-file-converter/src/converter.component.ts)
- **Planned Migration (`V60__platform_oauth_connections.sql`, following [V24__github_accounts.sql](../../server/acklet/src/main/resources/db/migration/V24__github_accounts.sql) conventions):**
  - `platform_connections` (`session_id`, `user_id`, `provider`, encrypted access/refresh tokens, `expires_at`)
  - `platform_oauth_states` (`state_token`, `session_id`, `provider`, `code_verifier`, `expires_at`)
  - `platform_uploaded_files` (`connection_id`, `output_sha256`, `target_mime_type`, `remote_file_id`, `remote_web_url` — prevents duplicate Drive copies on repeat clicks)
- **Required Environment Variables:** `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_OAUTH_REDIRECT_URI`, `PLATFORM_ALLOWED_FRONTEND_ORIGINS`, `PLATFORM_COOKIE_SECURE`, `TOKEN_ENCRYPTION_MASTER_KEY`.
- **Quotas & Retries:** Standard Drive tier is free (`1,000,000` units/min/project, `325,000`/min/user); retry `403 rateLimitExceeded` / `429` / `5xx` up to 3x with jittered exponential backoff; return actionable errors on `403 storageQuotaExceeded`; refresh once on `401 invalid_token` ([[03-modules/integration-and-reliability]]).

## 3. Goals
- Ship frictionless one-click *"Open in Google Docs/Sheets/Slides"* and *"Save to Google Drive"* with zero duplicate Drive uploads and zero unencrypted tokens.
- Stay strictly within Google's non-sensitive `drive.file` scope (no CASA audit burden).

## 4. What We Have Done
- `2026-12-08` — Implemented backend scaffold (`PlatformOpenController`, `PlatformOpenService`, `PlatformTokenStore`, `ConverterProperties`), frontend registry (`platform-registry.config.ts`), and consent UX; completed full Google Cloud Console & OAuth production design.
- `2026-12-09` — Migrated guide to `07-operations/google-workspace-integration.md`, fixed all relative code links (`../../server/...`, `../../client/...`) and [[02-features/file-converter/README]] links, and applied Master Template.

## 5. What Remains
- Implement `V60__platform_oauth_connections.sql` PostgreSQL token/state/dedup persistence (replacing in-memory `ConcurrentHashMap` in `PlatformTokenStore`).
- Implement `uploadType=resumable` for files `> 5 MB`, PKCE `S256`, origin-locked `postMessage`, explicit `"tsv"` MIME check, `"Save to Google Drive"` (`gdrive`), and `POST /google/disconnect`.
- Complete Google Search Console domain verification and OAuth Brand Verification ([[07-operations/build-configuration]]).

## 6. What We Need To Do
- Execute the ~3–5 day productionization plan:
  1. Provision Dev/Prod Google Cloud Console projects and set env vars.
  2. Ship `V60` migration + `GoogleDriveUploadClient` (resumable + backoff) + `PlatformTokenService`.
  3. Wire frontend connected-account badge, *"Disconnect Google"*, and `gdrive` action.
  4. Verify multipart (`<= 5 MB`), resumable (`> 5 MB`), cancel/revoke, popup blocker, and Safari/Chrome cookie behavior.

## 7. What Can We Enhance
- Add optional user-configurable target Drive folder (`"Acklet Converted Files"`) via `ConverterProperties.appFolderName`.

## 8. Future Plans
- Mirror the same `platform_connections` and `platform_uploaded_files` architecture for Microsoft OneDrive / Office Online (`provider = 'microsoft'`).

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-08 | Initial Google Workspace integration research & setup guide created | Define Google Cloud Console + OAuth + Drive v3 implementation | `docs/07-operations/google-workspace-integration.md` | Remove doc |
| 2026-12-09 | Applied Master Template (9 keys + Sections 1..9) and fixed relative links & wikilinks | Phase 2/3 docs vault restructuring | `docs/07-operations/google-workspace-integration.md` | Revert via git history |
