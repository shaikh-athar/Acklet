---
title: "Feedback System (Tools Host & Portal)"
type: module
status: done
created: 2026-10-20
last_updated: 2026-12-16
owner: "Acklet Platform Team"
related:
  - "[[00-index/features-map]]"
  - "[[00-index/modules-moc]]"
  - "[[03-modules/share]]"
  - "[[03-modules/i18n-system]]"
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[03-modules/smart-next-step-suggestions]]"
  - "[[03-modules/backend-core]]"
  - "[[03-modules/acklet-portal]]"
depends_on:
  - "[[03-modules/i18n-system]]"
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[03-modules/backend-core]]"
tags:
  - module
  - feedback
  - postgres
  - flyway
  - rest-api
  - tool-shell
---

# Feedback System (Tools Host & Portal)

## 1. Overview
- **Purpose:** Collect structured user feedback, bug reports (with optional screenshots/PDFs), quick helpfulness ratings, and post-action check-ins across all 20 standalone tools (`@acklet/tool-shell`) and the main Acklet portal (`client/src/`).
- **Who uses it:** Guest and authenticated tool users (via More drawer, How-to/FAQ rating row, post-action toast, and error banners) and Portal admins triaging submissions.
- **Status:** **Done** — Both the Tools-Host two-scope adaptive journey (`POST /api/feedback`, `V64`–`V65`) and the legacy Portal triage system (`POST /api/v1/feedback`, `V45`) are live.

## 2. How It Works (User Journey)
1. **Entry Points on Tools Host (`FeedbackContextService.syncFromRoute`):**
   - **More Drawer -> Feedback tile:** Opens `TsFeedbackDialogComponent` in `'tool'` scope on tool pages or `'app'` scope on hub/info pages (`ts-secondary-drawer.component.ts`).
   - **How-to / FAQ Helpful Row (`TsHelpfulRatingRowComponent`):** Submits quick `'up'`/`'down'` ratings (`submitQuickRating`) with a 24h per-tool cooldown and offers `"Tell us more"` preselecting `'Works well'` or `'Bug or error'`.
   - **Post-Action Toast (`TsPostActionFeedbackToastComponent`):** Triggered via `triggerSuccessEvent(eventName)` for allowlisted events (`FEEDBACK_SUCCESS_EVENTS_BY_TOOL`), capped at 1 per session, 7 days between shows, and 30 days after dismiss.
   - **Error Report Link (`TsErrorReportLinkComponent`):** Mounted inside `<ts-error-banner>`; opens the dialog in `'tool'` scope pre-bound to `rating = 1`, `wrongOption = 'Bug'`, and an allowlisted `FeedbackErrorCode`.
2. **One-Question-Per-Screen Adaptive Journey (`TsFeedbackDialogComponent`):**
   - On open (without an `errorCode`), `loadJourneyDraft()` restores any saved `localStorage` draft (`acklet.feedback.draft.v2.<scope>`).
   - Every input change saves immediately via `commitDraft()`.
   - `resolveFeedbackJourneySteps(draft, scope)` computes the remaining steps dynamically based on star rating or preselected topic.
   - Users can optionally attach 1 file (`<= 5 MB` PNG/JPG/WEBP/PDF) via explicit upload to `POST /api/feedback/evidence` (never auto-uploaded on file pick), review and jump back to edit any step, and submit to `POST /api/feedback`.
   - On success, `clearJourneyDraft()` wipes the saved draft and displays a confirmation summary.
3. **Portal Legacy Triage (`/api/v1/feedback`):** Portal `<app-feedback-modal>` submits to `FeedbackController`, stored in `feedbacks` (`V45`) for `/workspace` user history and `/workspace/admin` triage.

## 3. Architecture & Adaptive Flow Diagram

```mermaid
stateDiagram-v2
  [*] --> q_rating: "Open dialog (no errorCode)"
  [*] --> q_bug_action: "Open via Error Link / Bug"
  [*] --> q_feature_idea: "Open via Feature Request"

  q_rating --> q_wrong: "rating <= 2"
  q_rating --> q_liked: "rating >= 4"
  q_rating --> q_topic: "rating is 3 or null"

  q_wrong --> q_bug_action: "wrongOption = Bug"
  q_wrong --> q_feature_idea: "wrongOption = Missing feature"
  q_wrong --> q_details: "Slow / Confusing / Other"

  q_topic --> q_bug_action: "Bug or error"
  q_topic --> q_feature_idea: "Feature request"
  q_topic --> q_details: "Works well / Other"

  q_liked --> q_details
  q_bug_action --> q_bug_env
  q_bug_env --> q_evidence
  q_feature_idea --> q_evidence
  q_details --> q_evidence

  q_evidence --> q_email: "Optional upload <= 5 MB"
  q_email --> q_review: "Draft saved in localStorage"
  q_review --> [*]: "POST /api/feedback + clear draft"
```

## 4. Data Model & Payloads

### 4.1 Frontend Draft (`FeedbackJourneyDraft`, `feedback.config.ts`)
- Stored in `localStorage` under `acklet.feedback.draft.v2.<baseTool>` or `acklet.feedback.draft.v2.app`:
  - Required: `version` (`2`), `scope` (`'tool' | 'app'`), `toolId` (`string | null`), `currentStepId` (`FeedbackStepId`), `bugAction`, `bugEnv`, `featureIdea`, `details`, `email`, `updatedAt`.
  - Optional/nullable: `rating` (`number | null`), `wrongOption` (`FeedbackWrongChoice | null`), `likedOption` (`FeedbackLikedChoice | null`), `selectedType` (`string | null`), `evidenceId`, `evidenceName`, `evidenceSizeBytes`, `errorCode`.

### 4.2 API Request & Response (`POST /api/feedback`, `ToolFeedbackRequest.java` / `ToolFeedbackResponse.java`)
- **Request (`ToolFeedbackRequest`):**
  - Required: `scope` (`'tool' | 'app'`), `type` (`string`), `message` (`string`, `<= 1000` chars).
  - Optional: `toolId` (required when `scope === 'tool'`, validated against `ACTIVE_TOOL_ALLOWLIST`), `toolVersion`, `email`, `pagePath` (sent on `'app'` scope, query/hash stripped), `locale`, `theme`, `quickRating` (`'up' | 'down'`), `errorCode`, `rating` (`1..5`), `stepAnswers` (`Record<string, string | number | boolean>`, `<= 4000` chars JSON), `evidenceId` (`UUID`).
- **Evidence Upload (`POST /api/feedback/evidence`):** `multipart/form-data` (`file`) -> `201 Created` `{ evidenceId, filename, contentType, sizeBytes }`.
- **Response (`ToolFeedbackResponse`):** `{ id, scope, toolId, type, quickRating, createdAt }`.

### 4.3 Database Schema (`V64`, `V65`, and Legacy `V45`)
- `V64__create_feedback_table.sql`: `feedback` table (`id`, `scope`, `tool_id`, `tool_version`, `type`, `message`, `email`, `page_path`, `locale`, `theme`, `quick_rating`, `error_code`, `created_at`, `user_agent_family`, `ip_hash`).
- `V65__feedback_journey_fields.sql`: adds `rating`, `step_answers`, `evidence_filename`, `evidence_content_type`, `evidence_size_bytes` to `feedback` and creates `feedback_evidence` (`id`, `ip_hash`, `filename`, `content_type`, `size_bytes`, `data` `BYTEA`, `created_at`).
- `V45__unified_feedback_system.sql`: legacy `feedbacks` table used by `/api/v1/feedback` (`FeedbackController.java`).

## 5. Rules and Edge Cases
- **Validation & Privacy:** `message <= 1000` chars; `stepAnswers <= 4000` JSON chars; evidence `<= 5 MB` strictly restricted to PNG, JPG/JPEG, WebP, or PDF; raw client IP is never stored (HMAC-SHA256 `ip_hash`), user-agent is truncated to browser family, and evidence attachment requires matching `ip_hash`.
- **Rate Limits (`ToolFeedbackService.java` + `FEEDBACK_LIMITS`):** Max `5` submissions/hour per IP hash (`429` with `Retry-After`), max `5` evidence uploads/hour per IP hash, and max `1` quick rating per tool per 24 hours per IP hash.
- **Cooldowns:** Helpful row `24h` (`acklet.feedback.helpful.v1.*`); Post-action toast `1` per session (`acklet.feedback.toast.session.v1`), `7d` between shows (`acklet.feedback.toast.shown.v1.*`), `30d` on dismiss (`acklet.feedback.toast.dismissed.v1.*`).
- **Guest & Failure Recovery:** Works 100% without login (`permitAll()` and CSRF-ignored in `SecurityConfig.java`). If `POST /api/feedback` fails, `localStorage` draft is preserved so the user can retry.

## 6. Configuration
- **Frontend (`client/packages/tool-shell/src/config/feedback.config.ts`):** Safe to edit `FEEDBACK_LIMITS`, `FEEDBACK_SUCCESS_EVENTS_BY_TOOL`, `FEEDBACK_ERROR_CODES_BY_TOOL`, and `FEEDBACK_EVIDENCE_LIMITS`.
- **Backend (`server/acklet/src/main/java/com/code/acklet/feedback/service/ToolFeedbackService.java`):** `ACTIVE_TOOL_ALLOWLIST` must include any newly added tool IDs; `SecurityConfig.java` permits `/api/feedback/**`.
- **Copy (`client/public/assets/i18n/*.json`):** All labels come from `shell.feedback.*` and `shell.helpful.*` via `ToolI18nService`.

## 7. Tests
- `client/packages/tool-shell/src/services/feedback-context.service.spec.ts` — route scope resolution, session/7d/30d toast cooldowns, 24h helpful cooldown, allowlists, error codes.
- `client/packages/tool-shell/src/components/feedback/feedback-components.spec.ts` — `resolveFeedbackJourneySteps` adaptive branching, draft save/resume, evidence validation & explicit upload, failure retry preservation, and ARIA controls.

## 8. Known Limits and Open Items
- `FEEDBACK_PRIVACY_COPY.privacyPolicyUrl` in `feedback.config.ts:77` is `null` (TODO pending Portal `/privacy` route confirmation, whereas `ts-secondary-drawer.component.ts` links `privacy` to `${portalHomeUrl}/privacy`).
- `ToolFeedbackService.ACTIVE_TOOL_ALLOWLIST` is maintained separately in Java and must stay synced with `@acklet/tool-registry`.

## 9. Change History

| date | change | reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-16 | Updated doc to cover live Tools-Host two-scope adaptive journey (`TsFeedbackDialogComponent`, `FeedbackContextService`, `V64`, `V65`, `PublicFeedbackController`), state diagram, payloads, and limits; moved outdated Portal-only TODOs to Previous behavior | Align documentation with shipped `tool-shell` + Spring Boot `/api/feedback` code | `docs/03-modules/feedback-system.md`, `docs/05-changelog/CHANGELOG.md` | Restore prior `docs/03-modules/feedback-system.md` from git history |
| 2026-12-16 | Removed close-button outline, static `"Takes about 1 minute."` ETA, evidence hint copy, and 5-star presetting | Declutter dialog and prevent default star bias | `client/packages/tool-shell/src/{components/feedback/ts-feedback-dialog.component.ts,services/feedback-context.service.ts,config/feedback.config.ts}`, `client/public/assets/i18n/*.json`, `docs/03-modules/feedback-system.md` | Restore `.ts-fb-close-btn` outline, ETA/hint nodes, and `typeOptions[0]` fallback |
| 2026-12-09 | Migrated to Master Template | Phase 2 vault migration | `docs/03-modules/feedback-system.md` | Restore from `git checkout HEAD -- docs/` |

**Previous behavior (superseded 2026-12-16):** Earlier docs described feedback as Portal-only (`<app-feedback-modal>`, `/api/v1/feedback`, `V45`) and listed bridging feedback into `@acklet/tool-shell` as remaining work. Standalone tools now use `FeedbackContextService` and `/api/feedback` directly while Portal retains `/api/v1/feedback`.

## Related
- [[00-index/features-map]]
- [[00-index/modules-moc]]
- [[03-modules/share]]
- [[03-modules/i18n-system]]
- [[03-modules/tool-shell-and-registry]]
- [[03-modules/smart-next-step-suggestions]]
- [[03-modules/backend-core]]
- [[03-modules/acklet-portal]]
