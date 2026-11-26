# Acklet File Converter — Google Workspace Integration Research & Setup Guide

Related documents:
- [File Converter Architecture & Spec](file-converter.md)
- [File Converter Format Inventory](file-converter-inventory.md)
- [Integration & Reliability](integration-and-reliability.md)
- [Build Configuration](build-configuration.md)

This guide defines the complete Google Cloud Console configuration, API contracts, OAuth 2.0 security architecture, Acklet backend/frontend adaptation plan, quota/pricing boundaries, and production verification checklist for integrating **Google Docs**, **Google Sheets**, **Google Slides**, and **Google Drive** into Acklet File Converter.

> **Status Note (Codebase Audit):** Acklet already contains a scaffold for Google Drive `drive.file` uploads ([PlatformOpenController.java](../server/acklet/src/main/java/com/code/acklet/converter/platform/PlatformOpenController.java), [PlatformOpenService.java](../server/acklet/src/main/java/com/code/acklet/converter/platform/PlatformOpenService.java), [PlatformTokenStore.java](../server/acklet/src/main/java/com/code/acklet/converter/platform/PlatformTokenStore.java), [ConverterProperties.java](../server/acklet/src/main/java/com/code/acklet/converter/ConverterProperties.java), and [platform-registry.config.ts](../client/apps/tool-file-converter/src/config/platform-registry.config.ts)). Sections 5–7 below distinguish between **already implemented** behavior and **required production upgrades**.

---

## 1. Platforms & Format Compatibility Matrix

When uploading via the Google Drive API v3 `files.create` endpoint, Google uses two MIME types:
1. **Source content MIME type** (the uploaded bytes, e.g., `application/vnd.openxmlformats-officedocument.wordprocessingml.document`).
2. **Destination `mimeType` metadata field**:
   - Set to a **Google Workspace native MIME type** to convert on import (e.g., `application/vnd.google-apps.document`).
   - Omit (or set to the source MIME type) to store as an **unconverted binary file in Google Drive** (`application/pdf`, `application/zip`, etc.).

### 1.1 Google Docs (`application/vnd.google-apps.document`)

| Format | Source MIME Type | Opening Behavior | Known Limitations |
|---|---|---|---|
| **DOCX** (`.docx`) | `application/vnd.openxmlformats-officedocument.wordprocessingml.document` | Converts cleanly on upload to native editable Google Doc | Complex macros, ActiveX controls, custom XML, and advanced Floating WordArt/SmartArt may simplify; max **50 MB** |
| **DOC** (`.doc`) | `application/msword` | Converts on upload to native editable Google Doc | Legacy binary styling/macros may degrade; max **50 MB** *(Acklet does not output `.doc` from `.docx`, only from `.pdf` when office engine is active)* |
| **ODT** (`.odt`) | `application/vnd.oasis.opendocument.text` | Converts on upload to native editable Google Doc | Complex ODF page headers/custom fields may normalize; max **50 MB** |
| **RTF** (`.rtf`) | `application/rtf` | Converts on upload to native editable Google Doc | Nested RTF drawing objects or embedded OLE items are dropped; max **50 MB** |
| **TXT** (`.txt`) | `text/plain` | Converts cleanly on upload to native editable Google Doc | Unstyled plain text only; character limit **1.02M chars** |
| **HTML** (`.html`) | `text/html` | Converts on upload to native editable Google Doc | External `<link>` stylesheets, `<script>`, and complex CSS Grid/Flexbox layouts are stripped; inline CSS & basic semantic tags convert best |
| **MD** (`.md`) *(optional extension)* | `text/markdown` | Supported by Google Drive import into Google Docs | Supported natively by Drive API v3 import alongside `text/plain`; Acklet [platform-registry.config.ts](../client/apps/tool-file-converter/src/config/platform-registry.config.ts) currently excludes `md`/`txt`/`html` intentionally (review product scope before enabling) |
| **PDF** (`.pdf`) | `application/pdf` | **Option A (Native Viewer):** Store as `application/pdf` → opens in Drive's PDF Viewer.<br>**Option B (Editable Google Doc):** Set `mimeType=application/vnd.google-apps.document` → Google Drive runs OCR/text extraction | Converting multi-page styled PDFs to a Google Doc heavily alters exact visual layout (especially tables/columns) and fails above **50 MB** or **1.02M chars**. Recommended: default to **Drive PDF Viewer** or label clearly as *"Open as editable Google Doc"* |

### 1.2 Google Sheets (`application/vnd.google-apps.spreadsheet`)

| Format | Source MIME Type | Opening Behavior | Known Limitations |
|---|---|---|---|
| **XLSX** (`.xlsx`) | `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` | Converts on upload to native editable Google Sheet | VBA macros are ignored; unsupported Excel-only functions convert or show `#NAME?`; max **100 MB** / **20M cells**; cell text truncated above **50,000 chars/cell** |
| **XLS** (`.xls`) | `application/vnd.ms-excel` | Converts on upload to native editable Google Sheet | Legacy Excel 97–2004 charts/pivot formatting may simplify; max **100 MB** |
| **ODS** (`.ods`) | `application/vnd.oasis.opendocument.spreadsheet` | Converts on upload to native editable Google Sheet | OpenFormula edge functions may normalize; max **100 MB** |
| **CSV** (`.csv`) | `text/csv` | Converts cleanly to a single-sheet native Google Sheet | UTF-8 recommended; single worksheet only; no styles/formulas; max **100 MB** |
| **TSV** (`.tsv`) | `text/tab-separated-values` | Converts cleanly to a single-sheet native Google Sheet | Single worksheet; note [PlatformOpenService.java](../server/acklet/src/main/java/com/code/acklet/converter/platform/PlatformOpenService.java#L314) currently falls through unless `app=gsheets` is passed (needs explicit `"tsv"` check) |

### 1.3 Google Slides (`application/vnd.google-apps.presentation`)

| Format | Source MIME Type | Opening Behavior | Known Limitations |
|---|---|---|---|
| **PPTX** (`.pptx`) | `application/vnd.openxmlformats-officedocument.presentationml.presentation` | Converts on upload to native editable Google Slides deck | Proprietary PowerPoint SmartArt/3D models/embedded fonts & audio/video transitions may flatten or omit; max **100 MB** |
| **PPT** (`.ppt`) | `application/vnd.ms-powerpoint` | Converts on upload to native editable Google Slides deck | Legacy master layouts and animations may shift; max **100 MB** |
| **ODP** (`.odp`) | `application/vnd.oasis.opendocument.presentation` | Converts on upload to native editable Google Slides deck | Slide master animations and vector shapes may normalize; max **100 MB** |

### 1.4 Google Drive (`Save to Google Drive` — Binary Storage Without Conversion)

For **any converted output** (including formats with no Workspace editor such as `.pdf`, `.zip`, `.png`, `.jpg`, `.webp`, `.svg`, `.json`, `.yaml`, `.xml`, `.srt`, `.vtt`, `.vcf`, `.epub`, or unmodified `.docx`/`.xlsx`/`.pptx`):
- Upload without a `application/vnd.google-apps.*` target `mimeType` (use the file's real MIME type).
- Google Drive stores the exact byte-for-byte converted artifact (verified via Acklet SHA-256) and returns `webViewLink` opening the file in **Google Drive's previewer/folder**, where the user can download, share, or click *"Open with"* inside Drive.
- Size limit: up to **5 TB** per file (`750 GB/day` user upload limit); Acklet caps per-file converter uploads at **50 MB**.

### 1.5 Formats Requiring Special Handling or Unsupported for Native Editors

- **Archive & Raster/Data/Subtitle/Contact formats** (`zip`, `png`, `jpg`, `webp`, `bmp`, `gif`, `tiff`, `svg`, `json`, `yaml`, `xml`, `srt`, `vtt`, `vcf`, `epub`): Cannot convert to native Google Docs/Sheets/Slides. Must only offer **"Save to Google Drive"** (no Docs/Sheets/Slides editor conversion).
- **Large converted files (> 5 MB)**: Google Drive API **`uploadType=multipart` strictly fails above 5 MB**. Because Acklet supports files up to **50 MB**, all uploads > 5 MB must use **`uploadType=resumable`** (or use `uploadType=resumable` uniformly for all files).

---

## 2. Google Cloud Console Setup Guide

Google Cloud Console currently organizes OAuth configuration under the **Google Auth platform** menu (formerly split across *OAuth consent screen* and *Credentials*).

Official Console root: [https://console.cloud.google.com/](https://console.cloud.google.com/)

### Step 1: Create a Google Cloud Project
1. Open [Google Cloud Console](https://console.cloud.google.com/).
2. Click the **Project Selector** dropdown in the top navigation bar → **New Project**.
3. Set **Project name** (e.g., `Acklet File Converter Prod` and a separate `Acklet File Converter Dev` project so dev test credentials never mix with production).
4. Select **Organization** (if your domain uses Google Workspace) and **Location** → **Create**.
5. Confirm the newly created project is active in the top bar.

### Step 2: Enable Required APIs
1. Navigate to **APIs & Services → Library** ([https://console.cloud.google.com/apis/library](https://console.cloud.google.com/apis/library)).
2. Search for **Google Drive API** → select **Google Drive API** (`drive.googleapis.com`) → click **Enable**.
3. *Optional (Only if you ever add in-browser Drive folder selection or programmatic Docs/Sheets/Slides JSON edits later):*
   - Google Docs API / Sheets API / Slides API / Google Picker API are **NOT required** for Acklet's upload-convert-and-open workflow. The **Google Drive API v3** alone creates native Docs, Sheets, and Slides via `mimeType` import and returns the editor `webViewLink`.

### Step 3: Configure Branding (OAuth Consent Screen)
1. Navigate to **Google Auth platform → Overview** (or **APIs & Services → OAuth consent screen**) → click **Get started** if uninitialized.
2. Open **Google Auth platform → Branding**:
   - **App name**: `Acklet File Converter`
   - **User support email**: e.g., `support@acklet.com`
   - **Application home page**: `https://acklet.com` (or `https://file-converter.acklet.com`)
   - **Application privacy policy link**: `https://acklet.com/privacy`
   - **Application terms of service link**: `https://acklet.com/terms`
   - **Authorized domains**: add `acklet.com` (and any API root domain hosting the callback, e.g., `acklet.dev` — top-level domains only, no subdomains or ports).
   - **Developer contact information**: `support@acklet.com` (or engineering alias).
   - Click **Save**.

### Step 4: Configure Audience (Internal vs External Publishing)
Navigate to **Google Auth platform → Audience**:

| Option | Who Can Authenticate | Verification Needed? | Refresh Token / User Limits | Use For Acklet |
|---|---|---|---|---|
| **Internal** | Only users inside your own Google Workspace organization domain | **No** Google verification required | No user cap; long-lived refresh tokens | Internal team/company testing only |
| **External — Testing** | Explicitly listed Gmail & Workspace test emails | **No** Google verification required | Capped at **100 test users**; **refresh tokens expire every 7 days** | Local & staging QA before launch |
| **External — In Production** | Any consumer Gmail (`@gmail.com`) or Workspace user worldwide | **Brand verification** required if branding uses custom logo/name; full scope review **only if** sensitive/restricted scopes are added | Unlimited users; persistent refresh tokens until revoked or 6 months unused | **Public Acklet production** |

- **Initial setup**: Choose **External**, keep Publishing status in **Testing**.

### Step 5: Configure Test Users (Testing Mode)
1. Under **Google Auth platform → Audience**, locate **Test users** → **+ Add users**.
2. Add the Gmail / Google Workspace addresses of developers and QA testers (up to 100 total).
3. Click **Save**. Non-listed accounts will receive `Error 403: access_denied` while status is **Testing**.

### Step 6: Configure Required Scopes & Permissions (Data Access)
1. Navigate to **Google Auth platform → Data Access → Add or remove scopes**.
2. Manually add or select:
   - `https://www.googleapis.com/auth/drive.file` (*See, edit, create, and delete only the specific Google Drive files you use with this app*) — **Non-sensitive**.
   - `openid`, `email`, `profile` *(Optional — only if displaying the connected user's Google email/avatar in Acklet's UI, e.g., "Connected as user@gmail.com")* — **Non-sensitive**.
3. **Do NOT select** `https://www.googleapis.com/auth/drive`, `drive.readonly`, `documents`, `spreadsheets`, or `presentations` — those are **Sensitive/Restricted** scopes requiring an expensive annual CASA security audit and video review.

### Step 7: Create OAuth 2.0 Client ID
1. Navigate to **Google Auth platform → Clients → + Create client** (or **APIs & Services → Credentials → + Create Credentials → OAuth client ID**).
2. **Application type**: **Web application** (Acklet runs confidential backend token exchange on Spring Boot).
3. **Name**: `Acklet File Converter Web Backend (Dev)` / `(Prod)`.

### Step 8: Configure Authorized JavaScript Origins
Under **Authorized JavaScript origins** (strict origin match: scheme + host + port, no trailing slash, no paths):
- **Development**:
  - `http://localhost:4200`
  - `http://file-converter.localhost:4200`
  - `http://localhost:8080`
- **Production**:
  - `https://acklet.com`
  - `https://file-converter.acklet.com` *(exact public frontend origins)*

*(Note: Google does **not** allow wildcard origins such as `https://*.acklet.com` or `http://*.localhost:4200`.)*

### Step 9: Configure Authorized Redirect URIs
Under **Authorized redirect URIs** (must match Acklet's Spring Boot callback endpoint character-for-character):
- **Development**:
  - `http://localhost:8080/api/file-converter/platforms/google/callback`
  - *(If frontend proxies `/api` from `localhost:4200` or `file-converter.localhost:4200` to `:8080`, add those exact proxy URIs too if `redirectUri` points through the proxy.)*
- **Production**:
  - `https://api.acklet.com/api/file-converter/platforms/google/callback` *(or `https://file-converter.acklet.com/api/file-converter/platforms/google/callback` matching `GOOGLE_REDIRECT_URI`)*

Click **Create** and securely save the generated **Client ID** (`*.apps.googleusercontent.com`) and **Client Secret** (`GOCSPX-*`). Never commit these to Git or bundle the Client Secret into Angular.

### Step 10: Production OAuth Verification & Publishing
1. Verify domain ownership of your homepage and authorized domains in [Google Search Console](https://search.google.com/search-console) under the same Google account/project owner.
2. Confirm live public URLs exist for Privacy Policy and Terms of Service explaining that Acklet uploads converted files to the user's Google Drive via `drive.file` only upon explicit user consent and does not inspect or store unrelated Drive files.
3. Navigate to **Google Auth platform → Audience → Publish app** → **Confirm**.
4. Navigate to **Google Auth platform → Verification Center** and complete **Brand Verification** (if custom app name/logo triggers review). Because `drive.file` is **non-sensitive**, Acklet avoids CASA Tier 2/3 restricted-scope assessments. *(Google may still ask for a brief app overview/branding verification before removing the "unverified app" warning on External production apps.)*

### Official Google Console & Auth Documentation
- [Google Auth platform — Configure OAuth Consent](https://developers.google.com/workspace/guides/configure-oauth-consent)
- [Google Cloud — Setting up OAuth 2.0](https://support.google.com/cloud/answer/6158849)
- [OAuth API Verification FAQ](https://support.google.com/cloud/answer/13463073)
- [Google Identity — OAuth 2.0 for Web Server Applications](https://developers.google.com/identity/protocols/oauth2/web-server)

---

## 3. API Requirements

Only **Google Drive API v3** + **Google OAuth 2.0 endpoints** are needed. Google Docs/Sheets/Slides REST APIs are not required because Drive v3 handles upload + format conversion + editor link generation atomically.

| Operation | HTTP Method & Endpoint | Required Scope | Limits & Notes |
|---|---|---|---|
| **Authorize User** | `GET https://accounts.google.com/o/oauth2/v2/auth` | `drive.file` *(+ optional `openid email`)* | Server-generated `state` + PKCE (`S256`) recommended |
| **Exchange Auth Code / Refresh Token** | `POST https://oauth2.googleapis.com/token` | N/A (`client_secret` + `code` or `refresh_token`) | `application/x-www-form-urlencoded`; Google returns `access_token` (~3600s) and `refresh_token` on initial `offline` + `consent` grant |
| **Revoke Access / Disconnect** | `POST https://oauth2.googleapis.com/revoke` | N/A (`token=<refresh_or_access_token>`) | Returns `200 OK`; invalidates both access and refresh tokens |
| **Small Upload + Convert (<= 5 MB)** | `POST https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,webViewLink` | `https://www.googleapis.com/auth/drive.file` | **Strict 5 MB total payload ceiling** (JSON metadata + binary bytes) |
| **Resumable Session Init (> 5 MB or All Files)** | `POST https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,mimeType,webViewLink` | `https://www.googleapis.com/auth/drive.file` | Sends JSON metadata + `X-Upload-Content-Type` + `X-Upload-Content-Length`; returns `Location` upload session URI |
| **Resumable Chunk / File Upload** | `PUT <Location session URI>` | Same upload URI token | Streams binary chunks up to 50 MB (Acklet max); converts on final chunk and returns `id` + `webViewLink` |
| **PDF → Editable Doc (OCR) *(optional mode)*** | `POST https://www.googleapis.com/upload/drive/v3/files?uploadType=...&ocrLanguage=en&fields=id,name,mimeType,webViewLink` | `https://www.googleapis.com/auth/drive.file` | Setting metadata `mimeType=application/vnd.google-apps.document` triggers conversion; `ocrLanguage` (BCP 47) hints OCR language |
| **Verify Existing Uploaded File *(dedup check)*** | `GET https://www.googleapis.com/drive/v3/files/{fileId}?fields=id,trashed,webViewLink` | `https://www.googleapis.com/auth/drive.file` | Confirms cached Drive file still exists and is not trashed before reusing its `webViewLink` |
| **Fetch Connected Account Info *(optional UI label)*** | `GET https://www.googleapis.com/drive/v3/about?fields=user(displayName,emailAddress,photoLink)` | `drive.file` (or `openid email` via `userinfo`) | Note: `about.get` works with `drive.file` if restricted only to `user` fields, or use OIDC `id_token` from token exchange (`openid email profile`) |

### Native Application Opening URLs (`webViewLink`)
Never construct Docs/Sheets/Slides URLs manually by guessing URL templates — always use the `webViewLink` returned by `files.create(..., fields=id,webViewLink)`. For native Workspace MIME types, Drive automatically returns:
- **Google Docs**: `https://docs.google.com/document/d/<fileId>/edit?...`
- **Google Sheets**: `https://docs.google.com/spreadsheets/d/<fileId>/edit?...`
- **Google Slides**: `https://docs.google.com/presentation/d/<fileId>/edit?...`
- **Google Drive (binary `.pdf`, `.zip`, images, data)**: `https://drive.google.com/file/d/<fileId>/view?...`

---

## 4. OAuth Authentication Architecture

### 4.1 Flow Choice: Confidential Authorization Code Flow (+ PKCE)
Acklet already uses a confidential Spring Boot backend exchange ([PlatformOpenService.java](../server/acklet/src/main/java/com/code/acklet/converter/platform/PlatformOpenService.java)), which keeps `client_secret` strictly server-side. Upgrade the existing flow with **PKCE (`S256`)** as defense-in-depth against authorization code interception.

### 4.2 Minimum Scope Evaluation (`drive.file`)
`https://www.googleapis.com/auth/drive.file` is **sufficient and strongly recommended**:
- **Least Privilege**: Acklet can access **only** the files Acklet itself uploads to the user's Drive. Acklet cannot list, read, modify, or delete any of the user's existing personal or company Drive files.
- **Compliance & Trust**: Classified by Google as **Non-sensitive**, avoiding restricted-scope CASA Tier 2/3 audits and reducing user consent friction.
- **Limitation**: If a user deletes an Acklet-uploaded file in Drive or revokes permission, `drive.file` stops working for that file; deduplication must verify existence or re-upload gracefully.

### 4.3 Token Lifecycle, Refresh Tokens, & Storage
Current gap: [PlatformOpenService.java](../server/acklet/src/main/java/com/code/acklet/converter/platform/PlatformOpenService.java#L93) currently sets `access_type=online` and [PlatformTokenStore.java](../server/acklet/src/main/java/com/code/acklet/converter/platform/PlatformTokenStore.java) stores tokens **only in JVM memory** (`ConcurrentHashMap`) using a random ephemeral AES key if `CryptoUtils` is absent.

For production readiness:
1. **Access & Refresh Tokens**:
   - Use `access_type=offline` and `include_granted_scopes=true`. Request `prompt=consent` on first connection (or if no valid `refresh_token` is stored) so Google issues a `refresh_token`.
   - Store encrypted `access_token`, `refresh_token`, and `expires_at` in PostgreSQL (see Schema in Section 6).
   - Proactively refresh 60 seconds before `expires_at` using `grant_type=refresh_token`. If Google returns `invalid_grant` (user revoked access in Google Account Security or 7-day Testing expiration hit), delete the local connection record and return `needsAuth: true`.
2. **Encryption at Rest**:
   - Always encrypt tokens with Acklet's persistent master key via [CryptoUtils](../server/acklet/src/main/java/com/code/acklet/shared/security/) (`AES-256-GCM` with random 12-byte IV per ciphertext) rather than an ephemeral in-memory fallback key.
3. **Anonymous vs Authenticated Users (`ACKLET_FC_SESSION` + Optional `user_id`)**:
   - File Converter endpoints are public (`.permitAll()` in [SecurityConfig.java](../server/acklet/src/main/java/com/code/acklet/shared/security/SecurityConfig.java#L52)).
   - Keep supporting anonymous sessions via an `HttpOnly`, `Secure` (in HTTPS prod), `SameSite=Lax` (or `None; Secure` if cross-domain frontend→API) `ACKLET_FC_SESSION` cookie, while binding to `user_id` automatically when an authenticated Acklet JWT is present.
4. **Account Disconnection & Token Revocation**:
   - Expose `POST /api/file-converter/platforms/google/disconnect`.
   - Server decrypts stored `refresh_token` (falling back to `access_token`), calls `POST https://oauth2.googleapis.com/revoke` (`token=...`), and deletes the DB token row + Drive upload cache entries for that session/user. Even if Google returns `400 invalid_token` (already expired/revoked), delete local records idempotently and return `200 OK`.
5. **CSRF & Origin Hardening**:
   - Bind OAuth `state` cryptographically to the caller's session hash (`HMAC-SHA256`), single-use with 10-minute TTL (`pendingStates` in DB/Redis for multi-instance deployments).
   - Replace `window.opener.postMessage(..., '*')` in [PlatformOpenController.java](../server/acklet/src/main/java/com/code/acklet/converter/platform/PlatformOpenController.java#L75) with the exact configured frontend origin (`app.converter.platforms.allowed-frontend-origins`) and validate `event.origin` on the Angular listener.
   - Update CSP `connect-src` / `img-src` in [SecurityConfig.java](../server/acklet/src/main/java/com/code/acklet/shared/security/SecurityConfig.java#L84) as needed if OAuth origins change.

---

## 5. Acklet Integration Workflow

```text
Conversion Complete (status=DONE, outputSha256 persisted on FileJobItem)
  │
  ▼
User clicks "Open in Google Docs / Sheets / Slides" (or "Save to Google Drive")
  │  (Preview modal header dropdown or Topbar "Open in" menu)
  ▼
Frontend checks session consent (acklet_fc_platform_consent)
  ├── Not accepted ─► Show inline consent bar ("Acklet deletes its own copy after 1 hour") ─► Accept
  │
  ▼
POST /api/file-converter/platforms/google/open { jobId, fileId, app, consentAccepted: true }
  │
  ├── No valid access_token (and refresh fails) ──► Return { needsAuth: true, authUrl }
  │      │
  │      ▼
  │   Frontend opens popup ─► User consents on accounts.google.com
  │      │
  │      ▼
  │   GET /api/file-converter/platforms/google/callback
  │      ├─ Verify state + PKCE code_verifier
  │      ├─ Exchange code at oauth2.googleapis.com/token
  │      ├─ Store AES-GCM encrypted tokens in PostgreSQL
  │      └─ postMessage(origin-restricted) ─► Frontend retries POST .../open
  │
  ▼
Backend verifies output file exists & matches expected outputSha256
  │
  ├── Cache HIT in platform_uploaded_files for (session/user, outputSha256, targetMimeType)?
  │      └─ Optional lightweight GET /drive/v3/files/{driveFileId}?fields=trashed,webViewLink
  │         ├─ Exists & not trashed ─► Return cached { webViewLink, outputSha256 } (Zero duplicate upload!)
  │         └─ Trashed / 404        ─► Proceed to upload
  │
  ▼
Cache MISS ─► Upload converted output bytes directly to Google Drive API v3
  │  - Size <= 5 MB: uploadType=multipart
  │  - Size >  5 MB: uploadType=resumable (chunked PUT up to 50 MB)
  │  - Metadata mimeType = native Google Workspace MIME (or source MIME for Save to Drive)
  │  - Acklet keeps its own converted temp file untouched until its 1-hour TTL purge
  │
  ▼
Persist (outputSha256, driveFileId, webViewLink) & return JSON { url: webViewLink, outputSha256 }
  │
  ▼
Frontend verifies SHA-256 match and opens webViewLink in new tab (window.open(url, '_blank', 'noopener,noreferrer'))
```

### Preserving Original Files & Avoiding Duplicate Uploads
- **Original & Converted Output Preservation**: `PlatformOpenService` reads bytes via `jobService.getConvertedFile(jobId, fileId)` as read-only stream (`InputStream`), never mutating or re-converting the file and never deleting it early (standard 1-hour TTL cleanup applies).
- **Duplicate Upload Prevention**: Key cached Drive uploads by `(connection_id, output_sha256, target_mime_type)`. Repeated clicks by the same user on *"Open in Google Docs"* for the same converted file reuse the existing `webViewLink` instead of cluttering the user's My Drive with `Report (1)`, `Report (2)` copies. Clear/invalidate the cache entry if the user explicitly clicks *Disconnect* or if Drive returns `404` on verification.

---

## 6. Architecture & Repository Adaptation Plan

### 6.1 End-to-End Architecture Diagram

```mermaid
flowchart LR
    subgraph Frontend ["Angular Client (tool-file-converter)"]
        UI["ConverterComponent & TsTopbarComponent<br/>Open in Dropdown + Consent Bar + Popup Launcher"]
        API_SVC["ConverterApiService<br/>getPlatformStatus / openInPlatform / disconnectPlatform"]
    end

    subgraph Backend ["Spring Boot Backend (server/acklet)"]
        CTRL["PlatformOpenController<br/>/api/file-converter/platforms/*"]
        OPEN_SVC["PlatformOpenService<br/>Validation + SHA-256 + Dedup + Orchestration"]
        DRIVE_CLIENT["GoogleDriveUploadClient<br/>Multipart <=5MB / Resumable >5MB + Backoff"]
        TOK_SVC["PlatformTokenService<br/>AES-256-GCM + Refresh + Revoke + PKCE State"]
        JOB_SVC["FileConverterJobService<br/>Converted File Store (1h TTL)"]
        PG[("PostgreSQL<br/>platform_connections<br/>platform_oauth_states<br/>platform_uploaded_files")]
    end

    subgraph Google ["Google Cloud / Workspace"]
        OAUTH["Google OAuth 2.0<br/>accounts.google.com / oauth2.googleapis.com"]
        DRIVE_API["Google Drive API v3<br/>www.googleapis.com/upload/drive/v3/files"]
        EDITORS["Google Docs / Sheets / Slides / Drive UI"]
    end

    UI --> API_SVC
    API_SVC -->|HTTPS + Cookie ACKLET_FC_SESSION| CTRL
    CTRL --> OPEN_SVC
    OPEN_SVC --> JOB_SVC
    OPEN_SVC --> TOK_SVC
    TOK_SVC --> PG
    TOK_SVC -->|Exchange / Refresh / Revoke| OAUTH
    OPEN_SVC --> DRIVE_CLIENT
    DRIVE_CLIENT -->|files.create + webViewLink| DRIVE_API
    UI -->|Popup Auth| OAUTH
    OAUTH -->|Callback Code| CTRL
    UI -->|window.open webViewLink| EDITORS
```

### 6.2 Existing Repository Modules vs Needed Extensions

| Layer | Existing File | Target Role / Extension Needed |
|---|---|---|
| Config | [ConverterProperties.java](../server/acklet/src/main/java/com/code/acklet/converter/ConverterProperties.java) | Add `allowedFrontendOrigins`, `cookieSecure`, optional `appFolderName` (e.g., `"Acklet Converted Files"`), and Drive resumable chunk settings |
| Properties | [application.properties](../server/acklet/src/main/resources/application.properties) / [application.yaml](../server/acklet/src/main/resources/application.yaml) | Bind `app.converter.platforms.google.*` to environment variables (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, etc.) |
| Controller | [PlatformOpenController.java](../server/acklet/src/main/java/com/code/acklet/converter/platform/PlatformOpenController.java) | Add `POST /{platform}/disconnect`, pass PKCE state, harden `ACKLET_FC_SESSION` cookie flags (`Secure`), restrict `postMessage` target origin |
| Orchestrator | [PlatformOpenService.java](../server/acklet/src/main/java/com/code/acklet/converter/platform/PlatformOpenService.java) | Fix `resolveGoogleTargetMime` (`tsv`, `pdf` viewer vs OCR option, `html`/`txt`), check upload dedup cache, handle `401` refresh retry, add disconnect/revoke flow |
| Upload Client | *(extract from `PlatformOpenService`)* `GoogleDriveClient.java` | Support `uploadType=multipart` (`<= 5 MB`) AND **`uploadType=resumable`** (`> 5 MB` up to 50 MB) + exponential backoff on `403`/`429`/`5xx` |
| Token & State Store | [PlatformTokenStore.java](../server/acklet/src/main/java/com/code/acklet/converter/platform/PlatformTokenStore.java) | Back with JPA repositories + PostgreSQL (with `CryptoUtils` AES-GCM encryption), store `refresh_token` + PKCE `code_verifier`, expose `revokeAndDelete(...)` |
| Frontend Registry | [platform-registry.config.ts](../client/apps/tool-file-converter/src/config/platform-registry.config.ts) | Add `gdrive` ("Save to Google Drive") option or wire `onDownloadSaveItemClick('drive')` cleanly |
| Frontend Service & UI | [converter.service.ts](../client/apps/tool-file-converter/src/converter.service.ts), [converter.component.ts](../client/apps/tool-file-converter/src/converter.component.ts) | Add `disconnectPlatform('google')`, show connected status + *"Disconnect Google"* control, enable Google Drive save handler |

### 6.3 Recommended PostgreSQL Schema (Next Flyway Migration: `V60__platform_oauth_connections.sql`)

Matches existing repository conventions (`UUID PRIMARY KEY DEFAULT uuid_generate_v4()`, `TIMESTAMP WITH TIME ZONE`, `VARCHAR` sizes per [V24__github_accounts.sql](../server/acklet/src/main/resources/db/migration/V24__github_accounts.sql)):

```sql
-- V60__platform_oauth_connections.sql
CREATE TABLE IF NOT EXISTS platform_connections (
    id                      UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    session_id              VARCHAR(128) NOT NULL,
    user_id                 UUID REFERENCES users(id) ON DELETE CASCADE,
    provider                VARCHAR(32)  NOT NULL, -- 'google' | 'microsoft'
    provider_account_email  VARCHAR(320),
    encrypted_access_token  TEXT         NOT NULL,
    encrypted_refresh_token TEXT,
    scopes                  VARCHAR(500),
    expires_at              TIMESTAMP WITH TIME ZONE NOT NULL,
    created_at              TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at              TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (session_id, provider)
);

CREATE INDEX IF NOT EXISTS idx_platform_connections_user ON platform_connections(user_id, provider);
CREATE INDEX IF NOT EXISTS idx_platform_connections_exp  ON platform_connections(expires_at);

CREATE TABLE IF NOT EXISTS platform_oauth_states (
    state_token             VARCHAR(128) PRIMARY KEY,
    session_id              VARCHAR(128) NOT NULL,
    provider                VARCHAR(32)  NOT NULL,
    code_verifier           VARCHAR(256) NOT NULL,
    expires_at              TIMESTAMP WITH TIME ZONE NOT NULL,
    created_at              TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_platform_oauth_states_exp ON platform_oauth_states(expires_at);

CREATE TABLE IF NOT EXISTS platform_uploaded_files (
    id                      UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    connection_id           UUID NOT NULL REFERENCES platform_connections(id) ON DELETE CASCADE,
    output_sha256           CHAR(64)     NOT NULL,
    target_mime_type        VARCHAR(160) NOT NULL,
    remote_file_id          VARCHAR(256) NOT NULL,
    remote_web_url          TEXT         NOT NULL,
    created_at              TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (connection_id, output_sha256, target_mime_type)
);
```

### 6.4 API Endpoint Specifications

| Endpoint | Method | Request | Response |
|---|---|---|---|
| `/api/file-converter/platforms/status` | `GET` | Cookie `ACKLET_FC_SESSION` | `200 OK`: `{ "google": { "configured": true, "connected": true, "accountEmail": "user@gmail.com" }, "microsoft": { ... } }` |
| `/api/file-converter/platforms/google/auth-url` | `GET` | Cookie `ACKLET_FC_SESSION` | `200 OK`: `{ "authUrl": "https://accounts.google.com/o/oauth2/v2/auth?..." }` |
| `/api/file-converter/platforms/google/callback` | `GET` | Query: `code`, `state`, optional `error` | `200 OK` HTML popup bridge posting `{ type: 'acklet-platform-auth', platform: 'google', ok: true }` to `ALLOWED_ORIGIN` |
| `/api/file-converter/platforms/google/open` | `POST` | JSON: `{ "jobId": "...", "fileId": "...", "app": "gdocs\|gsheets\|gslides\|gdrive", "consentAccepted": true, "convertPdfToDoc": false }` | `200 OK`: `{ "needsAuth": false, "url": "https://docs.google.com/.../edit", "outputSha256": "...", "fileName": "report.docx", "sizeBytes": 48200 }` *or* `{ "needsAuth": true, "authUrl": "..." }` |
| `/api/file-converter/platforms/google/disconnect` | `POST` | Cookie `ACKLET_FC_SESSION` | `200 OK`: `{ "disconnected": true }` |

### 6.5 Error & Retry Strategy
- **Rate Limits / Transient Google API Failures (`403 userRateLimitExceeded` / `rateLimitExceeded`, `429`, `500`, `502`, `503`)**: Retry idempotently up to 3 times with truncated exponential backoff + jitter (`500ms`, `1500ms`, `3500ms`).
- **Expired / Revoked Access (`401 invalid_token`)**: Attempt single refresh via stored `refresh_token`; if refresh succeeds, retry upload once; if refresh fails (`invalid_grant`), clear connection row and return `{ needsAuth: true, authUrl }` instead of failing opaquely.
- **Storage Quota Exceeded (`403 storageQuotaExceeded`)**: Do not retry; return user-friendly actionable message (`"Your Google Drive storage is full. Free up space or download the file to your device."`).
- **Conversion Payload Too Large / Unconvertible (`400 conversionUnsupported` / `fileSizeLimitExceeded`)**: Fall back cleanly to prompting user or offering raw Drive upload (`webViewLink` preview) + device Download.
- **Security Hygiene**: Never log `access_token`, `refresh_token`, `code`, or `client_secret`; never leak Google raw JSON error traces to the frontend UI.

---

## 7. Platform-Specific Implementation Details

### 7.1 Google Docs
- **Target MIME**: `application/vnd.google-apps.document`
- **Formats**:
  - `.docx`, `.odt`, `.rtf` (plus `.doc`, `.txt`, `.html`): Convert natively to Google Docs. Strip extension from `name` in metadata so the file appears cleanly as `"Quarterly Report"` rather than `"Quarterly Report.docx"` (Google Docs assigns native document icon).
  - **`.pdf` Nuance**: Decide between:
    1. Storing as PDF (`mimeType: "application/pdf"`) for lossless viewing + commenting + manual *"Open with Google Docs"* inside Drive UI, **or**
    2. Converting to editable Google Doc (`mimeType: "application/vnd.google-apps.document"`) with optional `ocrLanguage`. *(Acklet's UI currently labels the button `Open in Google Docs`; clarify via copy or default behavior so users know layout shifts on complex PDFs.)*
- **Opening URL**: `webViewLink` (`https://docs.google.com/document/d/<id>/edit`).
- **Permissions & Editing**: Created directly inside the authorizing user's **My Drive** (private to that user; not shared publicly). Full Google Docs editing works immediately.

### 7.2 Google Sheets
- **Target MIME**: `application/vnd.google-apps.spreadsheet`
- **Formats**: `.xlsx`, `.xls`, `.ods`, `.csv`, `.tsv`. *(Ensure [PlatformOpenService.java](../server/acklet/src/main/java/com/code/acklet/converter/platform/PlatformOpenService.java#L314) explicitly includes `"tsv"` alongside `"xlsx"`, `"xls"`, `"ods"`, `"csv"`.)*
- **Opening URL**: `webViewLink` (`https://docs.google.com/spreadsheets/d/<id>/edit`).
- **Permissions & Editing**: Private to the user's My Drive; full formula/cell/chart editing works immediately. Formulas from Excel/ODS are re-evaluated by Google Sheets upon opening.

### 7.3 Google Slides
- **Target MIME**: `application/vnd.google-apps.presentation`
- **Formats**: `.pptx`, `.ppt`, `.odp`.
- **Opening URL**: `webViewLink` (`https://docs.google.com/presentation/d/<id>/edit`).
- **Permissions & Editing**: Private to the user's My Drive; full slide text, layout, and presenter editing works immediately.

### 7.4 Google Drive (`Save to Google Drive`)
- **Target MIME**: Omit `application/vnd.google-apps.*` (set `mimeType` to source MIME such as `application/pdf`, `application/zip`, `image/png`, `application/json`, `text/vtt`). Keep the file extension in metadata `name` (`report.pdf`, `slides.zip`).
- **Opening URL**: `webViewLink` (`https://drive.google.com/file/d/<id>/view`).

---

## 8. Cost, Quotas, & Restrictions

| Category | Confirmed Official Limit / Rule | Notes for Acklet |
|---|---|---|
| **API Billing Tier** | **Free** (Standard Tier enabled by default) | No GCP billing card required for Standard Tier Google Drive API usage within published quotas |
| **Drive API Rate Limits** | **1,000,000 quota units / min / project**<br>**325,000 quota units / min / user / project** | `403` / `429` returned on bursts; handle with exponential backoff. Scaled Tier exists only for extreme enterprise volume and requires GCP billing |
| **Daily Project Egress** | **1 TB / day** egress threshold | Acklet uploads files *to* Drive and opens Drive URLs directly in the browser — negligible Drive egress from Acklet's servers |
| **Multipart vs Resumable Upload** | **`multipart` max: 5 MB** (`<= 5 MB`)<br>**`resumable` max: 5 TB** (`<= 50 MB` Acklet limit) | **Blocking bug in current Acklet code**: must add `uploadType=resumable` for converted files between 5 MB and 50 MB |
| **Native Conversion Ceilings** | Docs: **50 MB** & **1.02M chars**<br>Sheets: **100 MB** & **20M cells** (50k chars/cell)<br>Slides: **100 MB** | Acklet's 50 MB upload cap fits completely inside Sheets/Slides limits and matches Docs' 50 MB limit |
| **User Storage Quota & Accounts** | Personal `@gmail.com` (**15 GB free** shared across Gmail/Drive/Photos) OR Google Workspace; **750 GB/day** upload limit per user | **Users do NOT need a paid Google Workspace subscription.** Any free `@gmail.com` account can edit uploaded files in Google Docs, Sheets, and Slides |
| **OAuth Verification (`drive.file`)** | `drive.file` is **Non-sensitive** | No CASA Tier 2/3 security assessment needed. External Production still requires **Google Search Console domain verification**, live **Privacy Policy & Terms URLs**, and **Brand Verification** |
| **Testing Restrictions** | Max **100 test users**; External Testing refresh tokens expire after **7 days** | Must publish to **External — In Production** before general release |
| **Privacy & Compliance** | Acklet already displays user consent: *"This copy is stored in your Google or Microsoft account. Acklet deletes its own copy after 1 hour."* | Update Privacy Policy & Google API User Data disclosure; retain zero unencrypted tokens and purge expired tokens cleanly |

---

## 9. Required Environment Variables

Add to deployment secrets / [application.properties](../server/acklet/src/main/resources/application.properties) when ready to wire:

```properties
# Google Workspace / Drive OAuth 2.0
GOOGLE_OAUTH_CLIENT_ID=<client-id>.apps.googleusercontent.com
GOOGLE_OAUTH_CLIENT_SECRET=<client-secret>
GOOGLE_OAUTH_REDIRECT_URI=https://api.acklet.com/api/file-converter/platforms/google/callback

# Acklet Platform Security & CORS
PLATFORM_ALLOWED_FRONTEND_ORIGINS=https://acklet.com,https://file-converter.acklet.com
PLATFORM_COOKIE_SECURE=true
TOKEN_ENCRYPTION_MASTER_KEY=<existing 256-bit AES key used by CryptoUtils>
```

Local development defaults:
- `GOOGLE_OAUTH_REDIRECT_URI=http://localhost:8080/api/file-converter/platforms/google/callback`
- `PLATFORM_ALLOWED_FRONTEND_ORIGINS=http://localhost:4200,http://file-converter.localhost:4200`
- `PLATFORM_COOKIE_SECURE=false`

---

## 10. Estimated Development Complexity

Because Acklet already has the core UI flow, consent banner, `Open in` dropdowns, controller routes, and AES-GCM encryption utility (`CryptoUtils`), productionizing Google Workspace integration is **Medium complexity (~3–5 engineering days)**:

| Workstream | Effort | Key Tasks |
|---|---|---|
| Google Cloud Console Setup & Domain Verification | ~0.5 day | Create dev/prod projects, enable Drive API, Branding/Audience/Client ID, Search Console verification |
| Resumable Upload (> 5 MB) + Format Fixes (`tsv`, `pdf` mode, `gdrive`) | ~1 day | Implement `uploadType=resumable` client, backoff retry, native MIME mapping polish |
| PostgreSQL Token Persistence + Refresh + Disconnect/Revoke + PKCE | ~1.5 days | Flyway `V60` migration, JPA entities/repos, refresh token rotation, `/revoke` disconnect, origin-locked `postMessage` |
| Upload Deduplication & Frontend Connected/Disconnect UX | ~0.5 day | `platform_uploaded_files` SHA-256 lookup, *"Connected as..."* + *"Disconnect"* button, *"Save to Google Drive"* wiring |
| Integration Tests + E2E QA + Verification Submission | ~1 day | Mock/WireMock resumable + 401 refresh tests, real browser E2E with `@gmail.com` + Workspace accounts, OAuth Brand Verification submission |

---

## 11. Testing & Production Deployment Checklist

### Local Development & OAuth Testing
- [ ] Separate **Dev** and **Prod** Google Cloud projects created; Google Drive API enabled in both.
- [ ] `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET` loaded via env vars (not hardcoded or committed).
- [ ] Local origins (`http://localhost:4200`, `http://file-converter.localhost:4200`) and exact redirect URI (`http://localhost:8080/api/file-converter/platforms/google/callback`) match Console settings.
- [ ] Personal `@gmail.com` AND Google Workspace test accounts added to **Audience → Test users** while in Testing mode.
- [ ] Consent screen displays only `drive.file` (*non-sensitive* per-file access), never full Drive read/write.
- [ ] Disconnect / Revoke test passes: disconnecting clears DB row and calls `oauth2.googleapis.com/revoke`; subsequent *Open in* prompts fresh OAuth cleanly.

### File Upload, Native Conversion & Format Edge Cases
- [ ] Multipart (`<= 5 MB`) AND Resumable (`> 5 MB`, e.g., 12 MB `.docx` / `.pptx` / `.pdf`) uploads succeed cleanly.
- [ ] **Google Docs**: `.docx`, `.odt`, `.rtf`, `.txt`, `.html` convert cleanly to editable Google Docs and open via `webViewLink`.
- [ ] **Google Sheets**: `.xlsx`, `.xls`, `.ods`, `.csv`, `.tsv` convert cleanly to editable Google Sheets and open via `webViewLink`.
- [ ] **Google Slides**: `.pptx`, `.ppt`, `.odp` convert cleanly to editable Google Slides and open via `webViewLink`.
- [ ] **PDF**: Verified intended mode (Drive PDF preview vs editable Google Doc conversion) handles multi-page PDFs cleanly.
- [ ] **SHA-256 Integrity & Dedup**: Converted output bytes match stored `outputSha256`; repeated clicks reuse existing Drive `webViewLink` without creating duplicate files.

### Failure Scenarios & Browser Compatibility
- [ ] Popup blocker handling: graceful fallback message if `window.open` returns `null`.
- [ ] User clicks **Cancel** on Google Consent Screen (`?error=access_denied`): popup closes cleanly and UI returns to Idle without fake connected state.
- [ ] Expired `access_token` silently refreshes via `refresh_token` without interrupting the user; revoked `refresh_token` (`invalid_grant`) prompts re-auth cleanly.
- [ ] Full Google Drive (`403 storageQuotaExceeded`) and rate limit (`429`) return user-friendly messages (zero stack traces or internal IDs exposed).
- [ ] Cross-browser popup `postMessage` + cookie tested in Chrome, Safari (ITP strict third-party cookie behavior — verify same-site `/api` proxy or `SameSite=Lax`/`None; Secure`), Firefox, and Edge.

### Security & Production Verification
- [ ] PKCE (`S256`) + cryptographically bound `state` verified on every OAuth callback.
- [ ] Access & refresh tokens encrypted at rest in PostgreSQL with `AES-256-GCM`; zero tokens in logs.
- [ ] `postMessage` uses explicit `ALLOWED_FRONTEND_ORIGINS` (no `'*'`).
- [ ] Production homepage domain verified in Google Search Console; live Privacy Policy & Terms of Service linked.
- [ ] Google Auth Platform Publishing Status moved from **Testing** to **In Production** and **Brand Verification** approved.

---

## 12. Official Google Documentation References

1. [Google Drive API v3 Overview](https://developers.google.com/workspace/drive/api/guides/about-sdk)
2. [Choose Google Drive API Scopes (`drive.file` Non-sensitive classification)](https://developers.google.com/workspace/drive/api/guides/api-specific-auth)
3. [Manage File Uploads (`multipart` 5 MB limit vs `resumable`, OCR import)](https://developers.google.com/workspace/drive/api/guides/manage-uploads)
4. [Supported Google Workspace Import / Export MIME Types](https://developers.google.com/workspace/drive/api/guides/ref-export-formats)
5. [Google Drive & Docs/Sheets/Slides File Size Limits](https://support.google.com/drive/answer/37603)
6. [Drive API v3 `files.create` & `webViewLink` Reference](https://developers.google.com/workspace/drive/api/reference/rest/v3/files/create)
7. [Google Drive API Usage Limits & Quotas (Standard vs Scaled Tier)](https://developers.google.com/workspace/drive/api/guides/limits)
8. [Configure OAuth Consent Screen (Google Auth Platform)](https://developers.google.com/workspace/guides/configure-oauth-consent)
9. [Using OAuth 2.0 for Web Server Applications (`offline`, `prompt=consent`, `revoke`)](https://developers.google.com/identity/protocols/oauth2/web-server)
10. [OAuth API Verification FAQ](https://support.google.com/cloud/answer/13463073)
