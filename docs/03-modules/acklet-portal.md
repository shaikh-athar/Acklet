---
title: "Acklet Portal Application (client/src)"
type: module
status: done
created: 2026-12-09
last_updated: 2026-12-11
owner: "Acklet Platform Team"
related:
  - "[[00-index/modules-moc]]"
  - "[[01-overview/architecture-overview]]"
  - "[[03-modules/feedback-system]]"
  - "[[03-modules/integration-and-reliability]]"
  - "[[07-operations/build-configuration]]"
depends_on:
  - "[[03-modules/backend-core]]"
  - "[[03-modules/subdomain-routing]]"
tags: [module, portal, angular, auth, workspace, oauth, github, routes]
---

# Acklet Portal Application (client/src)

## 1. Basic Information
- **Summary:** Main Acklet web platform Angular application (`acklet-portal`) providing marketing/discovery pages, user authentication & OAuth/GitHub flows, community & blog, and the authenticated `/workspace` cockpit.
- **Purpose:** Serves as the central account, repository import, tool publishing, analytics, and community portal at `acklet.com`, cleanly separated from standalone tool micro-apps.
- **Scope:** Covers `client/src/` (note: `client/apps/acklet-portal/` is an empty placeholder directory while portal sources live in `client/src/` and `client/angular.json` sets `"root": "."` for `acklet-portal`).
- **Entry Point / URL:** Root `https://acklet.com` (`http://localhost:4200`), configured in [app.config.ts](../../client/src/app/app.config.ts) and [app.routes.ts](../../client/src/app/app.routes.ts); indexed via [[00-index/modules-moc]].

## 2. Advanced Information
- **Code Roots & Surface:**
  - `slug:` `acklet-portal`
  - `surface:` `acklet`
  - `execution_mode:` `cloud`
  - `code_roots:` `client/src/app/`, [main.ts](../../client/src/main.ts), [styles.css](../../client/src/styles.css)
- **Architecture & Component Map:**
  - **Public Pages ([main-layout.ts](../../client/src/app/layout/main-layout/main-layout.ts)):**
    - `/`, `/about`, `/contact`, `/community/{discussions,discussions/:id,showcase,features,help}`, `/blog`, `/blog/:slug`.
    - Generic `/tools/**` and `/categories` (plus `/tools/json-formatter`) route to `ToolsRedirectComponent`, forwarding users to `tools.acklet.com` via [[03-modules/subdomain-routing]].
  - **Authentication & Onboarding:**
    - `/login`, `/signup`, `/register` -> `/auth/login`, `/auth/callback` (OAuth/PKCE via `pkce.utils.ts`), `/auth/onboarding`, `/auth/github/callback`.
    - Route guards in [auth.guard.ts](../../client/src/app/core/auth/auth.guard.ts): `authGuard`, `publisherGuard` (`PUBLISHER | ADMIN | developer`), `adminGuard` (`ADMIN`).
  - **Authenticated Workspace (`/workspace`, [shell.ts](../../client/src/app/layout/shell/shell.ts), `authGuard`):**
    - `repositories`, `tools`, `tools/import`, `tools/manage/:id`, `projects/publish/:repoId`, `projects/review/:toolId`, `store`, `ai-jobs`, `analytics`, `favorites`, `history`, `collections`, `notifications`, `publisher` (`publisherGuard`), `admin` (`adminGuard`), `settings`, `profile`.
  - **Core Services (`client/src/app/core/services/`):**
    - `AuthService`, `ToolsService`, `DiscoveryService`, `PublisherService`, `GitHubService`, `WorkspaceStateService`, `CommunityService`, `BlogService`, `ReviewsService`, `NotificationService`, `FeedbackService`, `AdminService`, `SeoService`, `ThemeService`.
    - Connects to [[03-modules/backend-core]] via `authInterceptor` (JWT access token, `withCredentials: true`, `X-Correlation-ID`, `X-XSRF-TOKEN`).
  - **Legacy Tool Redirects in `app.routes.ts`:**
    - Portal tool paths (`/qr`, `/qr-generator`, `/barcode`, `/barcode-generator`, `/datalens`, `/url-shortener`, `/tools/clipboard`, `/audio-trimmer`, `/audio-converter`, `/color-studio`, `/device-studio`, `/tools/app/:id`, etc.) forward to `https://tools.acklet.com/<slug>` (`http://tools.localhost:4200/<slug>` locally) via `ToolsRedirectComponent`. Legacy `/airvault` and `/tools/app/airvault` routes are gated (`AIRVAULT_ENABLED=false` default), returning `NotFoundComponent` (404) or redirecting `/tools/app/airvault` to Tools Hub.
- **Interfaces, APIs & Data Model:**
  - Consumes `/api/v1/{auth,users,tools,categories,collections,notifications,community,blog,feedback,github,publisher,admin,discovery,search}` using `environment.apiBaseUrl`.
- **Dependencies & Licensing:**
  - Angular `^22.0.0`, Tailwind CSS v4, GSAP `^3.15.0` (portal animations), `@tiptap/*` `^3.31.3` (rich text/markdown editing), `lowlight`, `@lucide/angular`.
- **Design System, Accessibility & Responsive Constraints:**
  - Portal typography (`Instrument Sans`, `Philosopher`, `Sorts Mill Goudy`, `Aboreto`) and `--vercel-*` / portal surface variables remain strictly isolated from tool-shell styles (`check-shell-isolation.mjs`).
- **Security, Privacy & Performance:**
  - HttpOnly refresh token cookie rotation (`acklet_refresh_token`), PKCE OAuth utils, role-based guards, and `security.utils.ts`.
  - Verified via `npm run check:scope -- acklet` and `ng build acklet-portal`.

## 3. Goals
- Maintain crisp separation between the authenticated portal/workspace and standalone tool apps.
- Provide reliable OAuth/GitHub import, publishing wizard, and community/admin management backed by Spring Boot APIs.

## 4. What We Have Done
- `2026-10-20` — Separated portal shell (`client/src/`) from standalone tool shell (`@acklet/tool-shell`) and added `ToolsRedirectComponent` for `/tools/**`.
- `2026-11-13` — Shipped GitHub repo import, publish wizard/preview, AI jobs, and role-guarded publisher/admin workspaces.
- `2026-12-09` — Created module doc mapping actual `client/src/` routes, guards, and services.
- `2026-12-11` — Gated `/airvault`, `/tools/app/airvault`, `DEFAULT_WORKSPACE_TOOLS`, workspace tool routing, and admin feedback options behind `airvaultEnabled` (`AIRVAULT_ENABLED=false` default) via `airvaultEnabledGuard` and `FeatureService`, added `app.routes.spec.ts`, and skipped the 3 Vitest specs under `client/src/tools/airvault/`.
- `2026-12-11` — Forwarded portal tool paths to `tools.acklet.com/<slug>` via `ToolsRedirectComponent`, kept `/airvault` returning 404, and updated `SeoService` to emit `https://tools.acklet.com/...` OG/canonical URLs ([[04-decisions/ADR-009-path-based-tools-host-migration]]).

## 5. What Remains
- Retire leftover legacy `client/src/tools/{airvault,data-lens}/`, `client/src/app/layout/tool-shell/`, and `client/src/app/pages/tools/standalone-tool-sandbox.ts`.
- Clean up empty `client/apps/acklet-portal/` directory or document why `angular.json` uses `root: "."`.

## 6. What We Need To Do
- Audit `client/src/styles.css` imports of `packages/tool-shell/src/styles/{tokens,base}.css` to confirm zero unintended cascade regressions on portal routes.

## 7. What Can We Enhance
- Trim direct `apps/tool-*` lazy imports from `client/src/app/app.routes.ts` once edge subdomain routing handles all non-audio tool paths exclusively.

## 8. Future Plans
- Add workspace-level telemetry & tool usage insights powered by `UserActivity` and `ShortLink` analytics.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-09 | Created module doc for `acklet-portal` (`client/src/`) | Phase 2 vault creation & codebase mapping | `docs/03-modules/acklet-portal.md` | Delete `docs/03-modules/acklet-portal.md` |
| 2026-12-11 | Gated frontend AirVault routes, workspace entries, and admin filter options behind `airvaultEnabled` (`false` by default) | AirVault soft-deletion ([[04-decisions/ADR-002-retire-airvault-to-online-clipboard]]) | `client/src/app/{app.routes.ts,app.routes.spec.ts,core/auth/auth.guard.ts,core/config/features.config.ts,core/services/feature.service.ts,core/services/workspace-state.service.ts,pages/workspace/tools/tools.ts,pages/workspace/admin/admin.ts}`, `client/src/environments/environment*.ts`, `docs/03-modules/acklet-portal.md` | Set `airvaultEnabled: true` in `features.config.ts` and `environment*.ts`, and remove `describe.skip` in `client/src/tools/airvault/services/*.spec.ts` |
| 2026-12-11 | Redirected portal tool routes to `tools.acklet.com/<slug>`, aligned `tool-manage.ts` preview links & `SeoService` canonicals, and kept `/airvault` at 404 | Path-based tools host migration ([[04-decisions/ADR-009-path-based-tools-host-migration]]) | `client/src/{main.ts,app/app.routes.ts,app/pages/tools-redirect/tools-redirect.ts,app/pages/workspace/tools/tool-manage/tool-manage.ts,app/core/services/seo.service.ts}`, `docs/03-modules/acklet-portal.md` | Revert path-based portal route commits listed in `ADR-009` |
