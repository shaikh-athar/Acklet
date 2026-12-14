---
title: "Google Workspace & Drive Integration Guide"
type: operations
status: done
created: 2026-12-08
last_updated: 2026-12-12
owner: "Acklet File Converter & Backend"
related:
  - "[[00-index/operations-moc]]"
  - "[[02-features/file-converter/README]]"
  - "[[03-modules/backend-core]]"
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[03-modules/integration-and-reliability]]"
  - "[[07-operations/dropbox-integration]]"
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

# Google Workspace & Drive Integration Guide

## 1. Basic Information
- **Summary:** End-to-end Google Cloud Console setup, Drive API v3 contract, OAuth 2.0 + PKCE (`S256`) security architecture, AES-256-GCM PostgreSQL/Redis token persistence (`V60__cloud_oauth_connections.sql`), Google Picker import, and Google Drive upload/export across all Acklet file, image, PDF, audio, clipboard, and data tools — alongside File Converter's "Open in Google Docs/Sheets/Slides" workflow.
- **Purpose:** Enables both **anonymous visitors** (`ACKLET_CLOUD_SESSION` `HttpOnly` cookie) and signed-in users to import files from Google Drive via Google Picker and upload/save outputs back to Drive (and open converted docs in Google Workspace) using least-privilege `drive.file` consent without exposing `GOOGLE_CLIENT_SECRET`.
- **Scope:** Covers Google Cloud Console configuration, shared `/api/v1/cloud/google/*` endpoints (`CloudStorageController`, `CloudStorageService`, `GoogleDriveApiClient`, `CloudTokenStore`), `@acklet/tool-shell` (`CloudGoogleDriveService`, `TsDropboxModalComponent` / `ts-cloud-modal`, `TsDropboxButtonComponent` / `ts-cloud-button`, `ToolHeroComponent`, `TsFileDropzoneComponent`), `@acklet/audio` (`AudioOutputViewComponent`), all wired Acklet tools, and File Converter's `PlatformOpenController`.
- **Entry Point / URL:** [[00-index/operations-moc]], [CloudStorageController.java](../../server/acklet/src/main/java/com/code/acklet/cloud/CloudStorageController.java), [GoogleDriveApiClient.java](../../server/acklet/src/main/java/com/code/acklet/cloud/GoogleDriveApiClient.java), [cloud-google-drive.service.ts](../../client/packages/tool-shell/src/services/cloud-google-drive.service.ts), [PlatformOpenController.java](../../server/acklet/src/main/java/com/code/acklet/converter/platform/PlatformOpenController.java).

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
- **Scopes (Least-Privilege Picker + Export):**
  - Shared Cloud Drive Picker & Export now uses strictly **`https://www.googleapis.com/auth/drive.file` + `openid email profile`** (`GOOGLE_SCOPES` in `CloudStorageService.java`) — `drive.readonly` was verified unused elsewhere and removed cleanly to eliminate annual CASA Tier 2 audit costs in production.
  - Official Google Picker (`PickerBuilder`) runs with an on-demand short-lived account-specific access token returned strictly in JS memory from `GET /api/v1/cloud/accounts/{accountId}/picker-session` (`Cache-Control: no-store`, never stored in browser storage/logs), while selected files/Docs/Sheets/Slides download & export through the backend Drive API (`GoogleDriveProvider` + `CloudFileImportService`).
  - File Converter's "Open in Google Docs/Sheets/Slides" (`PlatformOpenService`) remains `drive.file` only, and Acklet Login (`AuthService`) remains `openid profile email`. Google Sign-In never automatically grants Google Drive consent.
5. **OAuth 2.0 Web Client & Google Picker Key:**
   - **Authorized JavaScript origins:** `http://localhost:4200`, `http://tools.localhost:4200`, `http://localhost:8080` (Dev); `https://acklet.com`, `https://tools.acklet.com` (Prod).
   - **Authorized redirect URIs (shared cloud connector):** `http://localhost:8080/api/v1/cloud/google/callback` (Dev); `https://api.acklet.com/api/v1/cloud/google/callback` (Prod) (plus File Converter platform open callback `/api/file-converter/platforms/google/callback` where enabled).
   - **API Key & App ID:** Create/restrict a Browser API Key (`GOOGLE_PICKER_API_KEY`) to **Google Picker API** + HTTP referrers (`http://tools.localhost:4200/*`, `https://tools.acklet.com/*`), and set `GOOGLE_APP_ID` to the Google Cloud project number.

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
- **Acklet Custom Google Drive Endpoints (`/api/v1/integrations/google/*` & `/integrations/google/*`, backed by `GoogleIntegrationController` + `CloudTokenStore` `V61`):**
  - `GET /accounts` -> returns `{ configured, signedInWithGoogle, activeSource, primary, temporary }` (`sub`, `email`, `name`, `avatarUrl`, `isDefault`/`isTemporary`, `active`) with strict owner isolation (`user_id` or anonymous `ACKLET_CLOUD_SESSION`) and **zero OAuth tokens**.
  - `POST /connect` -> starts primary Drive OAuth PKCE with `login_hint` pre-filled when the Acklet user signed in with Google.
  - `POST /switch-account` -> starts temporary Drive OAuth PKCE (`prompt=select_account consent`) stored separately with `is_temporary = true`, `1h` TTL, and cleared on logout without modifying the primary link.
  - `DELETE /temporary-account` -> revokes/drops only the temporary session account and restores the primary account.
  - `GET /files?folderId=&pageToken=&q=&pageSize=` -> lists Drive v3 folders/files for the active account with pagination (`nextPageToken`) and search.
  - `GET /files/:id/download` -> streams binary files (`alt=media`) or Workspace exports via `StreamingResponseBody` (bounded by `maxFileBytes`), exposing `X-Drive-Filename` and `X-Drive-FileId`.
  - `POST /upload` -> accepts `multipart/form-data` or converted-job JSON (`folderId` or `folderPath` / `"Acklet Exports"`) and uploads to the active account (`<= 5 MB` multipart, `> 5 MB` resumable).
  - Legacy `/api/v1/cloud/google/picker-token` was removed so OAuth tokens never leave the backend. HTTP `401` (`REAUTH_REQUIRED`), `403` (`SCOPE_MISSING`/`FORBIDDEN`), `404` (`FILE_NOT_FOUND`), and `429` (`RATE_LIMITED` + `Retry-After`) map to structured JSON errors.
- **File Converter Workspace Open Endpoints (`/api/file-converter/platforms/*`):**
  - `GET /status`, `GET /google/auth-url`, `GET /google/callback`, `POST /google/open`, `POST /google/disconnect`.

### 2.4 Architecture, Env Vars & Wired Tools
- **Backend Code Roots:** [CloudStorageProperties.java](../../server/acklet/src/main/java/com/code/acklet/cloud/CloudStorageProperties.java), [GoogleDriveApiClient.java](../../server/acklet/src/main/java/com/code/acklet/cloud/GoogleDriveApiClient.java), [CloudTokenStore.java](../../server/acklet/src/main/java/com/code/acklet/cloud/CloudTokenStore.java), [CloudStorageService.java](../../server/acklet/src/main/java/com/code/acklet/cloud/CloudStorageService.java), [CloudStorageController.java](../../server/acklet/src/main/java/com/code/acklet/cloud/CloudStorageController.java), [SecurityConfig.java](../../server/acklet/src/main/java/com/code/acklet/shared/security/SecurityConfig.java), [V60__cloud_oauth_connections.sql](../../server/acklet/src/main/resources/db/migration/V60__cloud_oauth_connections.sql).
- **Frontend Shared Primitives (`@acklet/tool-shell`, `@acklet/audio`):**
  - `CloudFilePickerComponent` (`<cloud-file-picker>` in [cloud-file-picker.component.ts](../../client/packages/tool-shell/src/components/cloud/cloud-file-picker.component.ts)) — unified custom cloud browser dialog (no Google Picker popup) with account chip + email hover/focus tooltip, `Default` / `This session only` / `Use another account` / `Return to default` menu, breadcrumbs, search, pagination, MIME/extension filter notes, `"Reconnect Google"` place preservation, focus trap, and mobile full-screen sheet.
  - `CloudGoogleDriveService` ([cloud-google-drive.service.ts](../../client/packages/tool-shell/src/services/cloud-google-drive.service.ts)) — calls `/api/v1/integrations/google/*` with Bearer JWT (`CLOUD_AUTH_TOKEN_PROVIDER` / silent refresh when `acklet_session_active === '1'`) + `ACKLET_CLOUD_SESSION` credentials.
  - `TsDropboxModalComponent` (`ts-dropbox-modal, ts-cloud-modal` delegating to `<cloud-file-picker>`), `TsDropboxButtonComponent`, `ToolHeroComponent`, `TsFileDropzoneComponent`, and `AudioOutputViewComponent`.
- **Wired Tools:** `file-converter`, `image-converter`, `image-compressor`, `passport-photo`, `photo-metadata`, `watermark-remover`, `pdf-merge`, `pdf-split`, `pdf-compress`, `audio-trimmer`, `audio-converter`, `datalens`, and `clipboard`.
- **Required Environment Variables (store real secrets ONLY in gitignored `.env`, never commit):**
  - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_PICKER_API_KEY`, `GOOGLE_APP_ID`, `GOOGLE_CLOUD_REDIRECT_URI`, `TOKEN_ENCRYPTION_MASTER_KEY` (plus `SecurityConfig` CSP allowing `https://apis.google.com`, `https://www.gstatic.com`, `https://accounts.google.com`, `https://docs.google.com`, `https://drive.google.com`, `https://www.googleapis.com`).
- **Quotas & Retries:** Standard Drive tier (`1,000,000` units/min/project); refresh access tokens automatically 60s before expiry or once on `401`.

## 3. Goals
- Ship frictionless one-click *"Open in Google Docs/Sheets/Slides"* and *"Save to Google Drive"* with zero duplicate Drive uploads and zero unencrypted tokens.
- Stay strictly within Google's non-sensitive `drive.file` scope (no CASA audit burden).

## 4. What We Have Done
- `2026-12-08` — Implemented backend scaffold (`PlatformOpenController`, `PlatformOpenService`, `PlatformTokenStore`, `ConverterProperties`), frontend registry (`platform-registry.config.ts`), and consent UX; completed full Google Cloud Console & OAuth production design.
- `2026-12-09` — Migrated guide to `07-operations/google-workspace-integration.md`, fixed all relative code links (`../../server/...`, `../../client/...`) and [[02-features/file-converter/README]] links, and applied Master Template.
- `2026-12-12` — Implemented shared Google Drive OAuth 2.0 PKCE + Google Picker import + multipart/resumable upload/export across `/api/v1/cloud/google/*` (`GoogleDriveApiClient`, `CloudStorageService`, `CloudStorageController`, `V60__cloud_oauth_connections.sql`), `SecurityConfig` CSP/CORS updates, `@acklet/tool-shell` (`CloudGoogleDriveService`, `ts-cloud-modal`, `ts-cloud-button`), `@acklet/audio`, and all file/media/PDF/audio/data/clipboard tools (supporting both anonymous and signed-in users).
- `2026-12-12` — Added explicit `GOOGLE_CLOUD_REDIRECT_URI=http://localhost:8080/api/v1/cloud/google/callback` to gitignored `.env` files to prevent `redirect_uri_mismatch` drift, centralized `CLOUD_BRAND_ICONS` in `@acklet/tool-shell`, and replaced all Lucide `hard-drive`/`folder-up` cloud provider icons in `ToolHeroComponent`, `TsIconMap`, `TsDropboxButtonComponent`, `TsDropboxModalComponent`, `clipboard`, `file-converter`, `image-compressor`, `photo-metadata`, `passport-photo`, `watermark-remover`, and `datalens` with official Google Drive / Dropbox / OneDrive brand logos (preserving colors in Dark theme).
- `2026-12-12` — Wired cloud import dropdown + cloud export actions (`Save to Google Drive`, `Save to Dropbox`) into Image Converter V1 (`file-converter.component.*`), fixed static `is-disabled` menu flags in Image Converter V2 (`image-converter-v2.component.*`), wired live cloud pickers into `FileListComponent` (`Add more`) and Color Studio `ImageExtractorModuleComponent`, and replaced all leftover `#0D9488`/`#7C3AED` green/teal/violet accents in `tool-file-converter` with unified Acklet Blue (`#2563EB`).

- `2026-12-12` — **Unified Multi-Account Cloud Storage & Official Google Picker Upgrade:** Added `V62__unified_multi_account_cloud.sql` (`provider_account_id`, `display_name`, `connection_status`, `is_active`, `(user_id, provider, provider_account_id)` uniqueness), `CloudAccountManager`, `CloudFileImportService`, `CloudStorageProvider` implementations (`GoogleDriveProvider`, `DropboxProvider`, `OneDriveProvider`, `LocalDeviceProvider`), isolated `OneDriveApiClient` (config-gated until `ONEDRIVE_CLIENT_ID`/`SECRET` are provided), and `CloudAccountController` (`/api/v1/cloud/accounts/**`, `/api/v1/cloud/import`, `/api/v1/cloud/onedrive/*`); removed `drive.readonly` in favor of `drive.file` + `GET /api/v1/cloud/accounts/{id}/picker-session` (`Cache-Control: no-store`); added frontend `CloudAccountsService`, `CloudFileImportService`, `CloudOneDriveService`, `<cloud-accounts-manager>` UI, and official Google Picker UI in `CloudGoogleDriveService` & `<cloud-file-picker>`.

## 5. What Remains
- Complete Google Search Console domain verification and OAuth Brand Verification (`drive.file` non-sensitive scope) when promoting from Testing to Production ([[07-operations/build-configuration]]).
- Add production redirect URIs (`https://api.acklet.com/api/v1/cloud/google/callback`, and `https://api.acklet.com/api/v1/cloud/onedrive/callback` when Entra creds are configured) and `https://tools.acklet.com` origin before prod launch.

## 6. What We Need To Do
- Keep `GOOGLE_CLIENT_SECRET` and `TOKEN_ENCRYPTION_MASTER_KEY` strictly inside gitignored `.env` files.

## 7. What Can We Enhance
- Add optional user-configurable target Drive folder (`"Acklet Converted Files"`) via `ConverterProperties.appFolderName`.

## 8. Future Plans
- Mirror the same `platform_connections` and `platform_uploaded_files` architecture for Microsoft OneDrive / Office Online (`provider = 'microsoft'`).

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-08 | Initial Google Workspace integration research & setup guide created | Define Google Cloud Console + OAuth + Drive v3 implementation | `docs/07-operations/google-workspace-integration.md` | Remove doc |
| 2026-12-09 | Applied Master Template (9 keys + Sections 1..9) and fixed relative links & wikilinks | Phase 2/3 docs vault restructuring | `docs/07-operations/google-workspace-integration.md` | Revert via git history |
| 2026-12-12 | Added shared Google Drive OAuth2 PKCE + Google Picker import & multipart/resumable export (`/api/v1/cloud/google/*`) across `@acklet/tool-shell` and all Acklet file/media/PDF/audio/data/clipboard tools | Enable anonymous and signed-in Google Drive import and upload across tools | `server/acklet/src/main/java/com/code/acklet/cloud/**`, `SecurityConfig.java`, `application*.{properties,yaml}`, `.env.example`, `client/packages/{tool-shell,audio}/**`, `client/apps/tool-{file-converter,image-compressor,passport-photo,photo-metadata,watermark-remover,pdf,datalens,online-clipboard}/**`, `docs/` | Revert Google Drive cloud additions and restore `google-workspace-integration.md` |
| 2026-12-12 | Phase 1 Custom Google Drive Backend: added `V61__cloud_oauth_multi_account_support.sql`, `GoogleIntegrationController` (`/api/v1/integrations/google/*` & `/integrations/google/*`), `CloudHttpSupport`, `drive.readonly` + `drive.file` scopes, streaming download & file pagination, primary vs 1h temporary account isolation (cleared on logout), 401/403/404/429 error mapping, and removed `/google/picker-token` token exposure | Replace Google Picker popup backend with custom backend-proxied Drive file browsing, streaming import, and multi-account switching | `V61__cloud_oauth_multi_account_support.sql`, `CloudTokenStore.java`, `DropboxApiClient.java`, `GoogleDriveApiClient.java`, `CloudStorageService.java`, `CloudStorageController.java`, `CloudHttpSupport.java`, `GoogleIntegrationController.java`, `AuthService.java`, `AuthController.java`, `SecurityConfig.java`, `client/proxy.conf.json`, `docs/` | Revert Phase 1 backend changes and roll back `V61` schema additions |
| 2026-12-12 | Phase 2 Custom Cloud File Picker UI: built shared `<cloud-file-picker>` (`CloudFilePickerComponent`), removed Google Picker JS SDK loader, wired `CloudGoogleDriveService` & `CloudDropboxService` pagination/MIME filters/reauth recovery/Bearer JWT forwarding, delegated `TsDropboxModalComponent`, and verified `tsc`, `ng build`, and Vitest specs | Provide Acklet-native Drive & Dropbox picker with temporary account switching, keyboard accessibility, and mobile sheet | `client/packages/tool-shell/src/{components/cloud/{cloud-file-picker,ts-dropbox-modal}.component.ts,services/{cloud-accept-filter,cloud-google-drive.service,cloud-dropbox.service}.ts,index.ts}`, `client/src/app/{app.config.ts,core/services/auth.service.ts}`, `docs/` | Revert Phase 2 frontend files |
| 2026-12-12 | Phase 3 Cloud Picker Verification Suite: added JUnit/MockMvc (`AuthServiceLogoutCloudTest`, `CloudStorageServiceTest` refresh failure, `GoogleDriveApiClientTest`, `GoogleIntegrationControllerTest`: 11/11) and Vitest DOM/A11y/Security suites (`cloud-accept-filter.spec.ts`, `cloud-file-picker.component.spec.ts`, service & isolation specs: 23/23) | Verify unit, integration, keyboard accessibility, and token/logout/cross-user security requirements | `server/acklet/src/test/java/com/code/acklet/{auth/service/AuthServiceLogoutCloudTest,cloud/*}.java`, `client/packages/tool-shell/src/**/{cloud-accept-filter.spec,cloud-google-drive.service.spec,cloud-file-picker.component.spec}.ts`, `docs/` | Remove or revert Phase 3 test files |
| 2026-12-12 | Unified Multi-Account Cloud Integration + Official Google Picker (`V62`, `CloudAccountManager`, `CloudAccountController`, `CloudFileImportService`, `GoogleDriveProvider`, `DropboxProvider`, `OneDriveProvider`, `LocalDeviceProvider`, `OneDriveApiClient`, `<cloud-accounts-manager>`, `CloudAccountsService`, `CloudOneDriveService`, `CloudFileImportService`) and removed `drive.readonly` | Support multiple connected accounts per provider (Google/Dropbox/OneDrive), centralized Cloud Accounts UI, official `drive.file` Google Picker without CASA tier cost, and unified streamed import pipeline | `V62__unified_multi_account_cloud.sql`, `server/acklet/src/main/java/com/code/acklet/cloud/**`, `SecurityConfig.java`, `application*.{properties,yaml}`, `.env.example`, `client/packages/tool-shell/src/**`, `docs/` | Revert unified multi-account cloud commits and roll back `V62` columns/indexes |
