---
title: "Dropbox Cloud Import & Export Integration"
type: operations
status: done
created: 2026-12-11
last_updated: 2026-12-12
owner: "Acklet Platform Team"
related:
  - "[[00-index/operations-moc]]"
  - "[[03-modules/backend-core]]"
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[07-operations/google-workspace-integration]]"
  - "[[07-operations/setup-and-local-dev]]"
depends_on:
  - "[[04-decisions/ADR-009-path-based-tools-host-migration]]"
tags:
  - acklet
  - operations
  - dropbox
  - oauth
  - cloud-storage
---

# Dropbox Cloud Import & Export Integration

## 1. Basic Information
- **Summary:** End-to-end Dropbox OAuth 2.0 (PKCE `S256` + offline refresh tokens), AES-256-GCM encrypted token persistence (`V60__cloud_oauth_connections.sql`), backend `/api/v1/cloud/dropbox/*` APIs, and shared `@acklet/tool-shell` picker/save modals enabling direct Dropbox import and export for both **anonymous visitors** and signed-in users across Acklet file, image, PDF, audio, clipboard, and data tools. OneDrive remains disabled/ignored.
- **Purpose:** Lets any user import files directly from Dropbox and save processed outputs back to Dropbox without requiring an Acklet account or exposing `DROPBOX_APP_SECRET` to the browser.
- **Scope:** Covers backend `com.code.acklet.cloud.*`, Flyway `V60`, Spring `SecurityConfig`, `@acklet/tool-shell` (`CloudDropboxService`, `TsDropboxModalComponent`, `TsDropboxButtonComponent`, `ToolHeroComponent`, `TsFileDropzoneComponent`), `@acklet/audio` (`AudioOutputViewComponent`), and all wired file/media/data tools.

## 2. Advanced Information

### 2.1 Backend Architecture & REST Contract (`/api/v1/cloud`)
- **Code Roots:**
  - [CloudStorageProperties.java](../../server/acklet/src/main/java/com/code/acklet/cloud/CloudStorageProperties.java) (`app.cloud.*`, `DROPBOX_APP_KEY`, `DROPBOX_APP_SECRET`, `DROPBOX_REDIRECT_URI`, `TOKEN_ENCRYPTION_MASTER_KEY`; `onedrive.isConfigured() == false`)
  - [CloudTokenStore.java](../../server/acklet/src/main/java/com/code/acklet/cloud/CloudTokenStore.java) (AES-256-GCM encrypted token & PKCE state store backed by Redis + PostgreSQL `cloud_oauth_connections` / `cloud_oauth_states` via [V60__cloud_oauth_connections.sql](../../server/acklet/src/main/resources/db/migration/V60__cloud_oauth_connections.sql) + in-memory fallback)
  - [DropboxApiClient.java](../../server/acklet/src/main/java/com/code/acklet/cloud/DropboxApiClient.java) (Dropbox OAuth2 token/refresh/revoke, `list_folder`, `search_v2`, `download`, `upload`, `get_current_account`)
  - [CloudStorageService.java](../../server/acklet/src/main/java/com/code/acklet/cloud/CloudStorageService.java)
  - [CloudStorageController.java](../../server/acklet/src/main/java/com/code/acklet/cloud/CloudStorageController.java)
- **Endpoints (`.permitAll()` + `HttpOnly SameSite=Lax` `ACKLET_CLOUD_SESSION` cookie):**
  - `GET /api/v1/cloud/status` -> `{ dropbox: { configured, connected, appKey?, accountName?, accountEmail? }, onedrive: { configured: false, connected: false } }`
  - `GET /api/v1/cloud/dropbox/auth-url?origin=...` -> returns PKCE `S256` Dropbox authorization URL (`token_access_type=offline`)
  - `GET /api/v1/cloud/dropbox/callback` -> exchanges `code`, saves encrypted access + refresh tokens for the anonymous session (and `user_id` if signed in), and posts `{ type: 'acklet-cloud-auth', provider: 'dropbox', ok }` only to allowlisted origins (`tools.acklet.com`, `acklet.com`, `tools.localhost:4200`, `localhost:4200`, `:3000`)
  - `POST /api/v1/cloud/dropbox/disconnect` -> revokes Dropbox token & purges local session/user record
  - `GET /api/v1/cloud/dropbox/files?path=&cursor=&query=` -> lists or searches Dropbox entries
  - `POST /api/v1/cloud/dropbox/import` (`{ path }`) -> downloads binary payload with CORS-exposed `X-Dropbox-Filename` & `X-Dropbox-Path`
  - `POST /api/v1/cloud/dropbox/export` (`multipart/form-data`: `file`, `folderPath`, `fileName`) -> uploads converted output to Dropbox
  - `POST /api/v1/cloud/dropbox/export-job` (`{ jobId, fileId, folderPath, fileName }`) -> uploads server-side File Converter job output directly without client re-upload

### 2.2 Frontend Shared Primitives & Tools Covered
- **Shared `@acklet/tool-shell`:**
  - `CloudFilePickerComponent` (`<cloud-file-picker>` in [cloud-file-picker.component.ts](../../client/packages/tool-shell/src/components/cloud/cloud-file-picker.component.ts)) — unified modal/sheet file browser shared across Dropbox and Google Drive (and ready for OneDrive) with account chip, hover/focus email tooltip, account menu, breadcrumbs, search, pagination, accept filtering, and full-screen mobile sheet.
  - `CloudDropboxService` ([cloud-dropbox.service.ts](../../client/packages/tool-shell/src/services/cloud-dropbox.service.ts))
  - `TsDropboxModalComponent` ([ts-dropbox-modal.component.ts](../../client/packages/tool-shell/src/components/cloud/ts-dropbox-modal.component.ts)), globally mounted in `TsShellComponent` (`<ts-shell>`) delegating to `<cloud-file-picker>`
  - `TsDropboxButtonComponent` ([ts-dropbox-button.component.ts](../../client/packages/tool-shell/src/components/cloud/ts-dropbox-button.component.ts))
  - Built-in import integration in `ToolHeroComponent` (`<ts-tool-hero>`) and `TsFileDropzoneComponent` (`<ts-file-dropzone>`)
- **Tools Wired for Import & Export:**
  - `file-converter` (`FileConverterComponent`) & `image-converter` (`ImageConverterV2Component`)
  - `image-compressor` (`ImageCompressorComponent` + `UploadLandingComponent`)
  - `passport-photo` (`PassportPhotoComponent` + `PassportUploadLandingComponent`)
  - `photo-metadata` (`MetadataUploadLandingComponent` + `MetadataOutputComponent`)
  - `watermark-remover` (`UploadZoneComponent` + `ExportModalComponent` + `WatermarkRemoverComponent`)
  - `pdf-merge`, `pdf-split`, `pdf-compress` (import via `ToolHeroComponent` / `TsFileDropzoneComponent` + export buttons in page components)
  - `audio-trimmer`, `audio-converter` (import via `ToolHeroComponent` + export in shared `AudioOutputViewComponent`)
  - `datalens` (`JsonLensEditorComponent` import + `JsonLensInspectorComponent` export)
  - `clipboard` (`ClipboardComponent` upload from Dropbox + save clipboard files to Dropbox)
  - `color-studio/image-extractor` (`ImageExtractorModuleComponent` import from Dropbox & Google Drive)

### 2.3 Dropbox App Console Redirect URIs & Local `.env`
- **Dropbox App Console -> OAuth 2 -> Redirect URIs:**
  - Local dev: `http://localhost:8080/api/v1/cloud/dropbox/callback`
  - Production: `https://api.acklet.com/api/v1/cloud/dropbox/callback`
- **Environment Variables (store real secrets ONLY in gitignored `.env`, never commit):**
  - `DROPBOX_APP_KEY`, `DROPBOX_APP_SECRET`, `DROPBOX_REDIRECT_URI`, `TOKEN_ENCRYPTION_MASTER_KEY`

## 3. Goals
- Provide unified, anonymous-compatible Dropbox import and export across every Acklet file/media/data tool using one shared backend OAuth service and one shared `@acklet/tool-shell` modal.

## 4. What We Have Done
- `2026-12-11` — Implemented backend `com.code.acklet.cloud.*`, Flyway `V60__cloud_oauth_connections.sql`, CORS/CSRF/security updates, `CloudDropboxService`, `TsDropboxModalComponent`, `TsDropboxButtonComponent`, wired all file/media/PDF/audio/data/clipboard tools, configured gitignored local `.env`, and verified with JUnit (`CloudStorageServiceTest`, `AckletApplicationTests`) and Vitest (`cloud-dropbox.service.spec.ts`).
- `2026-12-12` — Added Dropbox & Google Drive import/export to Image Converter V1 (`file-converter.component.*`), fixed `is-disabled` flags in Image Converter V2, wired live cloud pickers into `FileListComponent` `"Add more"` and `ImageExtractorModuleComponent`, and replaced leftover green/teal accents with Acklet Blue (`#2563EB`).
- `2026-12-12` — Extended Dropbox integration for unified multi-account support (`V62__unified_multi_account_cloud.sql`, `DropboxApiClient.AccountInfo` `account_id` extraction, `force_reapprove=true` account addition, `DropboxProvider` streamed download, per-account selection/reconnect/disconnect in `CloudDropboxService`, `<cloud-file-picker>`, and `<cloud-accounts-manager>`).

## 5. What Remains
- Add production `https://api.acklet.com/api/v1/cloud/dropbox/callback` in Dropbox App Console when deploying to production.

## 6. What We Need To Do
- Keep `DROPBOX_APP_SECRET` and `TOKEN_ENCRYPTION_MASTER_KEY` strictly in server/local gitignored `.env` files.

## 7. What Can We Enhance
- Enable `OneDriveProperties` in `CloudStorageProperties` when Microsoft Entra credentials are ready (mirroring the Dropbox provider flow in `CloudStorageController`).

## 8. Future Plans
- Add chunked `upload_session` support for files larger than 150 MB if max tool upload caps increase.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-11 | Created Dropbox import/export backend (`V60`, `com.code.acklet.cloud.*`), `@acklet/tool-shell` Dropbox service/modals, and wired all file/image/PDF/audio/data/clipboard tools (anonymous + signed-in) | Enable direct Dropbox import and export across Acklet tools without OneDrive | `server/acklet/src/main/java/com/code/acklet/cloud/**`, `V60__cloud_oauth_connections.sql`, `SecurityConfig.java`, `application*.{properties,yaml}`, `.env.example`, `client/packages/{tool-shell,audio}/**`, `client/apps/tool-{file-converter,image-compressor,passport-photo,photo-metadata,watermark-remover,pdf,datalens,online-clipboard}/**`, `docs/` | Revert commit(s) for Dropbox cloud integration and drop/archive `V60` tables if unused |
| 2026-12-12 | Unified multi-account Dropbox + OneDrive gating (`V62`, `DropboxProvider`, `DropboxApiClient` `account_id` + streaming download, `CloudDropboxService`, `<cloud-accounts-manager>`) | Support connecting, selecting, reconnecting, and disconnecting multiple Dropbox accounts per user alongside unified provider management | `V62__unified_multi_account_cloud.sql`, `DropboxApiClient.java`, `DropboxProvider.java`, `CloudAccountController.java`, `client/packages/tool-shell/src/**`, `docs/` | Revert multi-account Dropbox updates and `V62` indexes |
