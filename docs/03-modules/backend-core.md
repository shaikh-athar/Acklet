---
title: "Acklet Backend Core Architecture"
type: module
status: done
created: 2026-10-01
last_updated: 2026-12-15
owner: "Acklet Backend Team"
related:
  - "[[00-index/modules-moc]]"
  - "[[01-overview/architecture-overview]]"
  - "[[01-overview/tech-stack]]"
  - "[[03-modules/acklet-portal]]"
  - "[[03-modules/backend-file-converter-workers]]"
  - "[[03-modules/feedback-system]]"
  - "[[03-modules/integration-and-reliability]]"
depends_on: []
tags: [module, backend, spring-boot, java, postgresql, flyway, redis, rabbitmq]
---

# Acklet Backend Core Architecture

## 1. Basic Information
- **Summary:** Feature-first Java 21 / Spring Boot 3.4.1 backend powering authentication, user profiles, tool catalog and execution, AI/GitHub repository import pipelines, community/blog, unified feedback, and tool-specific APIs.
- **Purpose:** Provides a unified, secure, event-driven REST API and persistence layer across the Acklet Portal and backend-backed standalone tools.
- **Scope:** Covers all 20 domain packages under `server/acklet/src/main/java/com/code/acklet/` and all 52 Flyway SQL migrations (`V1`–`V59`). RabbitMQ conversion worker details are documented in [[03-modules/backend-file-converter-workers]].
- **Entry Point / URL:** API Gateway base `http://localhost:8080/api/v1` (production `https://api.acklet.com/api/v1`), indexed via [[00-index/modules-moc]] and [[01-overview/architecture-overview]].

## 2. Advanced Information
- **Code Roots & Surface:**
  - `slug:` `backend-core`
  - `surface:` `acklet`
  - `execution_mode:` `cloud`
  - `code_roots:` `server/acklet/src/main/java/com/code/acklet/`, `server/acklet/src/main/resources/db/migration/`, [pom.xml](../../server/acklet/pom.xml)
- **Architecture & Component Map:**
  - Uses a **feature-first package layout** across **20 top-level Java packages** under `com.code.acklet`:
    - **Platform Core:** `shared` (auditing `Auditable`, `ApiResponse`, global exception handling, MDC `X-Correlation-ID` logging, `SecurityConfig` JWT/CORS/rate-limiting), `config`, `event` (Spring application events + RabbitMQ publisher).
    - **Identity & Users:** `auth` (`AuthController`, `JwksController`, OTP/OAuth/PKCE, enterprise refresh token rotation), `user` (`UserController`), `personalization` (`PersonalizationController`), `notification` (`NotificationController`).
    - **Catalog, Discovery & Publishing:** `tool` (`ToolController`, `ToolExecutionController`, `ToolReviewController`, `PublicToolKnowledgeController`), `discovery` (`PublicDiscoveryController`, `AdminDiscoveryController`), `search` (`SearchController`), `collection` (`CollectionController`), `publisher` (`PublisherController`, `PublishDraftController`), `admin` (`AdminModerationController`).
    - **AI & GitHub Pipeline:** `ai` (`AiGatewayController`, LangChain4j providers/prompts/events), `github` (`GitHubConnectController`, `GitHubIntegrationController`, `GitHubWebhookController`, `RepositoryImportPipelineController`).
    - **Community & Feedback:** `community` (`CommunityController`), `blog` (`BlogController`), `feedback` (`FeedbackController`).
    - **Tool Backends:** `converter` (`ConversionController`, `FileConverterJobController`, `PlatformOpenController`, conversion engines/queues), `airvault` (legacy AirVault sync/device/upload/cleanup/RabbitMQ/WebSocket beans, soft-disabled by default via `airvault.enabled=${AIRVAULT_ENABLED:false}` — see [[04-decisions/ADR-002-retire-airvault-to-online-clipboard]]), and `tool/tools/*`:
      - `tool/tools/barcode` (`TempCodeController`)
      - `tool/tools/clipboard` (`ClipboardController`)
      - `tool/tools/jsonlens` (`JsonLensController`)
      - `tool/tools/qr` (`QrLinkController`, `QrManagementController`, `QrRedirectController`)
      - `tool/tools/shortener` (`ShortLinkController`, `ShortRedirectController`)
  - Cross-module communication uses Spring events (`UserRegisteredEvent`, `EmailVerifiedEvent`) and RabbitMQ (`tools.exchange`, conversion queues) with graceful non-blocking fallback when the broker is unavailable.
- **Interfaces, APIs & Data Model:**
  - Standardized JSON envelope (`ApiResponse<T>`): `{ success, message, data, meta, timestamp, traceId }`.
  - **Flyway Migrations (52 files, `V1`, `V2`, `V10`–`V59`):**
    - Core & Discovery (`V1`–`V2`, `V10`–`V17`): `users`, `categories`, `tools`, `collections`, `reviews`, `pgvector` embeddings.
    - Auth, OAuth & GitHub Pipeline (`V18`–`V30`): OTP rate limits, simplified OAuth, onboarding flag, enterprise refresh tokens, trusted devices, GitHub accounts, repo knowledge graph & publish wizard.
    - AirVault Legacy (`V31`–`V44`, `V46`–`V50`): device pairing, uploads, shared clipboards, schema hardening.
    - Unified Feedback & Tool Backends (`V45`, `V51`–`V60`): `feedbacks` (`V45`), tool runtime/subdomain fields (`V51`), clipboard storage & versioning (`V52`–`V53`), dynamic QR & QR links (`V54`–`V55`), short links & analytics (`V56`–`V57`), temporary barcodes & batches (`V58`–`V59`), shared cloud OAuth connections & PKCE states (`V60`).
  - Core REST groups: `/api/v1/auth/*`, `/api/v1/cloud/*`, `/api/v1/users/*`, `/api/v1/tools/*`, `/api/v1/categories/*`, `/api/v1/collections/*`, `/api/v1/notifications/*`, `/api/v1/community/*`, `/api/v1/blog/*`, `/api/v1/feedback/*`, `/api/v1/clipboard/*`, `/api/v1/qr-links/*`, `/api/v1/short-links/*`, `/api/v1/temp-codes/*`, `/api/v1/converter/*`.
- **Dependencies & Licensing:**
  - Java 21, Spring Boot `3.4.1`, PostgreSQL (`pgvector/pgvector:pg16`), Redis 7, RabbitMQ 3.13, AWS SDK S3 `2.25.35` (Cloudflare R2), LangChain4j `0.36.2`, JODConverter `4.4.9`, MapStruct `1.6.3`, JJWT `0.12.6`, SpringDoc `2.8.1`, Testcontainers `1.20.4`. See [[01-overview/tech-stack]].
- **Design System, Accessibility & Responsive Constraints:**
  - N/A (headless backend); returns structured Bean Validation error maps (`data: { field: message }`) for accessible inline UI error rendering.
- **Security, Privacy & Performance:**
  - [SecurityConfig.java](../../server/acklet/src/main/java/com/code/acklet/shared/security/SecurityConfig.java) enforces stateless JWT auth, Redis-backed rate limiting (`RateLimitingService`), CORS/CSP origin rules (`https://acklet.com`, `https://tools.acklet.com`, `https://api.acklet.com`, `http://tools.localhost:4200`, `http://localhost:4200`, plus `X-Owner-Token`), and MDC `X-Correlation-ID` tracing. `AuthController` reads `app.security.cookie.{domain,secure}` (`COOKIE_DOMAIN=.acklet.com` and `COOKIE_SECURE=true` in production; empty/false locally).
  - Tool URL configs (`ShortenerProperties`, `QrProperties`, `TempCodeProperties`) default to `https://tools.acklet.com/{url-shortener,qr-generator,barcode-generator}` in prod and `http://tools.localhost:4200/...` locally.
  - Verified locally via `node scripts/verify.mjs --backend -B` (`./mvnw test-compile` and unit tests) and `-C` (`AckletApplicationTests`).

## 3. Goals
- Keep domain modules cleanly decoupled via feature-first packages and Spring/RabbitMQ events.
- Maintain strict schema evolution discipline via versioned Flyway migrations (`V1`–`V59`).
- Guarantee predictable `ApiResponse` contracts, correlation tracing, and safe CORS/auth boundaries across all subdomains.

## 4. What We Have Done
- `2026-10-01` — Established feature-first backend architecture with Spring Boot, PostgreSQL, Redis, and RabbitMQ.
- `2026-11-13` — Expanded backend to 20 Java packages and 52 Flyway migrations covering GitHub/AI pipelines, feedback (`V45`), subdomains (`V51`), clipboard (`V52`–`V53`), QR (`V54`–`V55`), URL shortener (`V56`–`V57`), and temporary barcodes (`V58`–`V59`).
- `2026-12-09` — Migrated and updated doc to reflect all 20 Java packages and Flyway `V1`–`V59` under the Phase 2 vault structure.
- `2026-12-11` — Soft-disabled all 42 Spring-managed `com.code.acklet.airvault` beans (controllers, WebSocket `/ws/airvault`, RabbitMQ queues/listeners, storage adapters, security filter, and `@Scheduled` cleanup crons) behind `@ConditionalOnProperty(name = "airvault.enabled", havingValue = "true")` (`AIRVAULT_ENABLED=false` default) and marked the 13 AirVault test classes `@Disabled`, preserving all `V31`–`V50` tables and audit data.
- `2026-12-11` — Aligned `SecurityConfig` CSP/CORS, `AuthController` configurable cookie domain/secure flags, `ShortenerProperties`/`QrProperties`/`TempCodeProperties`, `PublishDraftService`, and `ToolExecutionController` with `tools.acklet.com/<tool>` ([[04-decisions/ADR-009-path-based-tools-host-migration]]).
- `2026-12-11` — Added `com.code.acklet.cloud` (`/api/v1/cloud/status`, `/api/v1/cloud/dropbox/*`) and `V60__cloud_oauth_connections.sql` supporting anonymous (`ACKLET_CLOUD_SESSION`) and authenticated Dropbox OAuth 2.0 PKCE import/export with AES-256-GCM token encryption (`TOKEN_ENCRYPTION_MASTER_KEY`).
- `2026-12-12` — Upgraded `com.code.acklet.cloud` to unified multi-account cloud storage (`V62__unified_multi_account_cloud.sql` with `(user_id, provider, provider_account_id)` / `(session_id, provider, provider_account_id)` uniqueness, `CloudConnectionStatus`, `CloudProviderType`, `CloudAccountManager`, `CloudAccountController`, `CloudFileImportService`, `GoogleDriveProvider`, `DropboxProvider`, `OneDriveProvider`, `LocalDeviceProvider`, and config-gated `OneDriveApiClient`); removed `drive.readonly` in favor of `drive.file` + `GET /api/v1/cloud/accounts/{id}/picker-session`.
- `2026-12-15` — **Tools Redirect Session & Cookie Auth Hardening:** added silent `GET /api/v1/auth/session` (`SessionStatusResponse`), `HttpOnly` `acklet_access_token` cookie emission/clearing across `AuthController`, `JwtAuthenticationFilter` cookie fallback, server-side `sanitizeReturnUrl` (`OAuthPkceState.safeReturnUrl`), access JWT `jti` Redis blacklisting on `/api/v1/auth/logout`, `provider`/`createdAt` in `UserProfileResponse`, and PII log scrubbing across `AuthService`.

## 5. What Remains
- Document retired `airvault` package deprecation timeline alongside [[04-decisions/ADR-002-retire-airvault-to-online-clipboard]].
- Reconcile duplicate conversion queue/generator sources between `server/acklet/.../converter/` and `backend/file-converter/` (see [[03-modules/backend-file-converter-workers]]).

## 6. What We Need To Do
- Audit `V31`–`V50` `airvault_*` tables and `com.code.acklet.airvault` controllers to confirm whether any active routes still depend on them before scheduling removal.
- Add OpenAPI/SpringDoc endpoint summaries to `tool/tools/*` controllers.

## 7. What Can We Enhance
- Generate a live ER diagram directly from `V1`–`V59` schema metadata rather than maintaining static Mermaid diagrams.
- Standardize DTO validation error codes across `tool/tools/*` controllers.

## 8. Future Plans
- Extract high-throughput document conversion workers into an independently scalable worker profile using [[03-modules/backend-file-converter-workers]].

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-09 | Restructured to Master Template; documented all 20 Java packages, `tool/tools/*` controllers, and Flyway `V1`–`V59` | Phase 2 vault migration and codebase alignment | `docs/03-modules/backend-core.md` | Restore `docs/08-archive/` or `git checkout HEAD -- docs/` |
| 2026-12-11 | Gated `com.code.acklet.airvault` Spring beans, listeners, WebSockets, and crons behind `airvault.enabled=${AIRVAULT_ENABLED:false}` | AirVault soft-deletion without dropping tables or deleting code | `server/acklet/src/main/java/com/code/acklet/airvault/**`, `server/acklet/src/test/java/com/code/acklet/airvault/**`, `server/acklet/src/main/resources/application*.{properties,yaml}`, `docs/03-modules/backend-core.md` | Set `AIRVAULT_ENABLED=true` or restore from `archive/airvault` (`pre-airvault-removal`) |
| 2026-12-11 | Updated cookie domain/secure properties, CORS/CSP, and tool public base URLs to `tools.acklet.com/<tool>` | Path-based tools host migration ([[04-decisions/ADR-009-path-based-tools-host-migration]]) | `AuthController.java`, `SecurityConfig.java`, `PublishDraftService.java`, `ToolExecutionController.java`, `{Shortener,Qr,TempCode}Properties.java`, `application*.{properties,yaml}`, `.env.example`, `docs/03-modules/backend-core.md` | Revert commit `5d695a7` |
| 2026-12-11 | Added shared `com.code.acklet.cloud` Dropbox OAuth2 PKCE + import/export APIs and `V60__cloud_oauth_connections.sql` | Cross-tool Dropbox import/export for anonymous and signed-in users ([[07-operations/dropbox-integration]]) | `server/acklet/src/main/java/com/code/acklet/cloud/**`, `V60__cloud_oauth_connections.sql`, `SecurityConfig.java`, `application*.{properties,yaml}`, `.env.example`, `docs/03-modules/backend-core.md` | Revert cloud module commit and drop/archive `V60` tables |
| 2026-12-12 | Extended `com.code.acklet.cloud` with Google Drive (`GoogleDriveApiClient`, `/api/v1/cloud/google/*`) and CSP/CORS headers | Cross-tool Google Drive Picker import and Drive upload/export ([[07-operations/google-workspace-integration]]) | `server/acklet/src/main/java/com/code/acklet/cloud/{CloudStorageProperties,GoogleDriveApiClient,CloudStorageService,CloudStorageController}.java`, `SecurityConfig.java`, `application*.{properties,yaml}`, `.env.example`, `docs/03-modules/backend-core.md` | Revert Google Drive backend changes and remove `app.cloud.google.*` |
| 2026-12-12 | Unified Multi-Account Cloud Backend (`V62`, `CloudAccountManager`, `CloudAccountController`, `CloudFileImportService`, `GoogleDriveProvider`, `DropboxProvider`, `OneDriveProvider`, `LocalDeviceProvider`, `OneDriveApiClient`, `drive.file`-only Google scopes) | Support multiple connected accounts per provider (Google, Dropbox, config-gated OneDrive), official Google Picker sessions, and common streamed import validation | `V62__unified_multi_account_cloud.sql`, `server/acklet/src/main/java/com/code/acklet/cloud/**`, `SecurityConfig.java`, `application*.{properties,yaml}`, `docs/` | Revert unified cloud backend changes and roll back `V62` schema migration |
| 2026-12-15 | **HttpOnly Cookie Session, `/auth/session`, Server `returnUrl` Validation & Logout Blacklisting:** added `GET /api/v1/auth/session`, `acklet_access_token` HttpOnly cookie handling in `AuthController`/`JwtAuthenticationFilter`, Redis access-token revocation on `logout()`, `sanitizeReturnUrl` on `authorize`, `provider`/`createdAt` on `UserProfileResponse`, and unit tests | Support cookie-backed Tools sign-in without `localStorage` tokens, guest-safe session check, server-side session invalidation on logout, and relative `returnUrl` safety | `server/acklet/src/main/java/com/code/acklet/{auth/{controller/AuthController,dto/{OAuthPkceState,SessionStatusResponse},service/AuthService},shared/security/JwtAuthenticationFilter,user/{dto/UserProfileResponse,mapper/UserMapper}}.java`, `server/acklet/src/test/java/com/code/acklet/auth/**`, `docs/` | Revert `AuthController`, `AuthService`, `JwtAuthenticationFilter`, and auth DTO edits |
