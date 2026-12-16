---
title: "Acklet Unified Feedback System"
type: module
status: done
created: 2026-10-20
last_updated: 2026-12-16
owner: "Acklet Platform Team"
related:
  - "[[00-index/modules-moc]]"
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[02-features/online-clipboard/README]]"
  - "[[02-features/data-lens/README]]"
depends_on:
  - "[[03-modules/backend-core]]"
  - "[[03-modules/acklet-portal]]"
tags: [module, feedback, postgres, flyway, rest-api, moderation]
---

# Acklet Unified Feedback System

## 1. Basic Information
- **Summary:** Centralized platform-wide feedback collection, storage, user tracking, and admin triage system shared across Acklet tools and the main portal.
- **Purpose:** Captures bug reports, feature requests, ratings, and device/route context in one standardized workflow without per-tool feedback backends.
- **Scope:** Covers the `feedbacks` schema (`V45__unified_feedback_system.sql`), `/api/v1/feedback` REST endpoints, portal dashboard/admin triage views, and the `<app-feedback-modal>` client component.
- **Entry Point / URL:** Backend [FeedbackController.java](../../server/acklet/src/main/java/com/code/acklet/feedback/controller/FeedbackController.java) at `/api/v1/feedback`; frontend [feedback-modal.component.ts](../../client/src/app/shared/components/feedback-modal/feedback-modal.component.ts); indexed via [[00-index/modules-moc]].

## 2. Advanced Information
- **Code Roots & Surface:**
  - `slug:` `feedback-system`
  - `surface:` `acklet`
  - `execution_mode:` `cloud`
  - `code_roots:` `server/acklet/src/main/java/com/code/acklet/feedback/`, [feedback-modal.component.ts](../../client/src/app/shared/components/feedback-modal/feedback-modal.component.ts), [feedback.service.ts](../../client/src/app/core/services/feedback.service.ts)
- **Architecture & Component Map:**
  - Built on [[03-modules/backend-core]] and [[03-modules/acklet-portal]]:
    - Any tool or portal view opens `<app-feedback-modal [isOpen] [toolId] [toolName] (closeModal)>`.
    - Submits `POST /api/v1/feedback` with rating (`1–5`), category, message, optional email, and auto-captured `pageUrl`, `userAgent`, and `deviceType`.
    - Authenticated users view their submissions in `/workspace`; admins filter, reassign `toolId`, add internal `adminNotes`, and transition statuses in `/workspace/admin`.
- **Interfaces, APIs & Data Model:**
  - **Table (`V45__unified_feedback_system.sql`):** `feedbacks` (`id` UUID PK, `user_id` UUID nullable FK -> `users`, `rating`, `message`, `category` [`BUG | FEATURE_REQUEST | IMPROVEMENT | USABILITY | GENERAL | PERFORMANCE`], `tool_id`, `tool_name`, `email`, `source` [`IN_APP | EMAIL | EXTERNAL | API | MANUAL`], `page_url`, `user_agent`, `device_type`, `status` [`NEW | REVIEWING | PLANNED | RESOLVED | REJECTED`], `admin_notes`, `created_at`, `updated_at`).
  - **Endpoints:**
    - `POST /api/v1/feedback` (`permitAll` — public & authenticated) -> `201 Created` `ApiResponse<FeedbackResponse>`.
    - `GET /api/v1/feedback` (Admin paginated query with `toolId`, `category`, `status`, `source`, `search`).
    - `GET /api/v1/feedback/my` (User's own feedback; strips internal `admin_notes`).
    - `PATCH /api/v1/feedback/{id}` (Admin triage: update `status`, `adminNotes`, `toolId`, `toolName`).
- **Dependencies & Licensing:**
  - Uses existing Spring Data JPA, Bean Validation, and Angular `HttpClient`. No third-party feedback SaaS dependencies.
- **Design System, Accessibility & Responsive Constraints:**
  - Modal conforms to dual-theme contrast, Escape/backdrop dismissal, and keyboard form navigation.
- **Security, Privacy & Performance:**
  - Anonymous submissions are supported (`user_id` nullable); `admin_notes` are strictly excluded from `/api/v1/feedback/my` responses.

## 3. Goals
- Provide a single triage inbox for all 20 live tools and the Acklet portal.
- Keep submission friction minimal while automatically capturing actionable route and device metadata.

## 4. What We Have Done
- `2026-10-20` — Implemented `feedbacks` Flyway migration (`V45`), `FeedbackController`, `FeedbackService`, and `<app-feedback-modal>`.
- `2026-12-09` — Migrated doc to Master Template and linked actual backend/frontend code roots.
- `2026-12-16` — Updated `@acklet/tool-shell` step-by-step feedback flow (`TsFeedbackDialogComponent`, `FeedbackContextService`, `feedback.config.ts`) to remove the close-button border/outline, remove static `"Takes about 1 minute."` and evidence hint copy while retaining strict file type/size validation errors, and ensure dialogs start with `rating = null` (`preselectedType = null` unless explicitly triggered from quick-rating/error-report links).

## 5. What Remains
- Expose a lightweight feedback trigger hook inside `@acklet/tool-shell` so standalone subdomain tools can submit feedback without importing from `client/src/`.

## 6. What We Need To Do
- Move or bridge `FeedbackModalComponent` into `@acklet/tool-shell` (or an HTTP-only widget) to keep `check-shell-isolation.mjs` clean when standalone `tool-*` apps adopt in-app feedback.

## 7. What Can We Enhance
- Emit RabbitMQ notification events when an admin marks a user's submitted feedback `PLANNED` or `RESOLVED`.

## 8. Future Plans
- Add public tool-level roadmap/changelog counts linked to resolved feedback items.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-16 | Removed close-button focus/hover outline, static `"Takes about 1 minute."` ETA, and evidence format hint copy (keeping invalid type/5 MB validation alerts) and stopped pre-setting 5-star ratings when opening feedback (`TsFeedbackDialogComponent`, `FeedbackContextService`, `feedback.config.ts`) | Ensure feedback starts from user preference without default star bias and declutter dialog header/upload step | `client/packages/tool-shell/src/{components/feedback/ts-feedback-dialog.component.ts,services/feedback-context.service.ts,config/feedback.config.ts}`, `client/public/assets/i18n/*.json`, `docs/03-modules/feedback-system.md` | Restore `.ts-fb-close-btn` outline, ETA/hint nodes, and `typeOptions[0]` fallback in `FeedbackContextService`/`feedback.config.ts` |
| 2026-12-09 | Migrated to Master Template; linked `FeedbackController.java`, `feedback-modal.component.ts`, `backend-core`, and `acklet-portal` | Phase 2 vault migration | `docs/03-modules/feedback-system.md` | Restore from `git checkout HEAD -- docs/` |
