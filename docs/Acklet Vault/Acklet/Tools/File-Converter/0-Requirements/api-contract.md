---
tool: File Converter
phase: 9
last-updated: 2026-11-29
status: Complete
---

# File Converter — REST & Platform API Contract

Base path: `/api/file-converter`  
Controllers: [FileConverterJobController.java](../../../../../../server/acklet/src/main/java/com/code/acklet/converter/FileConverterJobController.java), [PlatformOpenController.java](../../../../../../server/acklet/src/main/java/com/code/acklet/converter/platform/PlatformOpenController.java)

---

## 1. Capabilities & Batch Jobs

| Method & Path | Purpose | Key Request / Response Fields |
|---|---|---|
| `GET /api/file-converter/capabilities` | Fetch tested conversion matrix, option schemas, limits | Returns `pairs[]` (`source`, `target`, `status`, `tier`, `recommendedScore`, `beta`), max sizes, batch limit (`20`). |
| `POST /api/file-converter/jobs` | Create & enqueue batch conversion job (`multipart/form-data`) | Parts: `files[]`, `targetFormat`, `fileTargets` (JSON map `fileId/index -> target`), `fidelity`, `ocr`, `keepImages`, `pageRange`, `dpi`, `flatten`, `bitrate`, `resolution`, `pageFit`, `worksheets`. Returns `jobId`, `files[]` with per-file `fileId` and initial `processingStage`. |
| `GET /api/file-converter/jobs/{jobId}` | Poll job & per-file statuses | Returns `status`, per-file `progress`, `processingStage` (`UPLOADING`..`COMPLETED`/`FAILED`/`CANCELLED`), `errorCode`, friendly `errorMessage`, `outputFileId`, `outputSha256`, `convertedSizeBytes`, `pageCount`. |
| `GET /api/file-converter/jobs/{jobId}/events` | Stream Server-Sent Events (`text/event-stream`) | Live per-file stage & progress updates; falls back gracefully to `pollServerBatchJob`. |
| `PATCH /api/file-converter/jobs/{jobId}/files/{fileId}/rename` | Rename output display filename | Body `{ "newFileName": "..." }`. Preserves target extension and updates stored output metadata for downloads & ZIPs. |
| `POST /api/file-converter/jobs/{jobId}/files/{fileId}/cancel` | Cancel an in-progress or queued file | Marks item `CANCELLED`; RabbitMQ workers acknowledge without retrying. |
| `DELETE /api/file-converter/jobs/{jobId}` | Cancel/delete entire batch job | Stops remaining tasks and releases staged workspace files. |
| `GET /api/file-converter/jobs/{jobId}/files/{fileId}` | Download or inline-preview converted output | Optional `?filename=...` and `?inline=true` query params; sets `Content-Disposition` using sanitized latest renamed filename. |
| `GET /api/file-converter/jobs/{jobId}/zip` | Download batch ZIP archive | Packages all ready files using each file's latest renamed filename inside the ZIP. |

---

## 2. Google Workspace Platform Open Endpoints

| Method & Path | Purpose | Security & Behavior |
|---|---|---|
| `GET /api/file-converter/platforms/status` | Report configured providers (`google`) | Indicates whether `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` are active (`Setup needed` tooltip when unset). |
| `GET /api/file-converter/platforms/google/auth` | Start OAuth 2.0 flow (`drive.file` scope) | Requests `access_type=offline` & `prompt=consent` on first sign-in for persistent 7-day refresh token support. |
| `GET /api/file-converter/platforms/google/callback` | Exchange OAuth code for tokens | Encrypts access & refresh tokens with AES-256-GCM into Redis (`acklet:fc:platform:token:*`) and sets sliding 7-day `HttpOnly` `ACKLET_FC_SESSION` cookie. |
| `POST /api/file-converter/platforms/google/open` | Upload converted output & open or save in Drive | Body `{ jobId, fileId, outputFileId, sha256, app, filename }`. `app` is `docs`, `sheets`, `slides`, or `gdrive`. Verifies SHA-256, refreshes expired access tokens transparently, ensures/creates `Acklet` Drive folder, returns `{ webViewLink }`. |

---

## Related Documents
- [../2-Implementation/service-design.md](../2-Implementation/service-design.md) — Backend service & RabbitMQ design
- [../1-Progress/issues-and-fixes.md](../1-Progress/issues-and-fixes.md) — API & worker bug fixes
