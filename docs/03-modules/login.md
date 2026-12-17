---
title: "Login & Cross-Host Authentication"
type: module
status: done
created: 2026-12-16
last_updated: 2026-12-16
owner: "Acklet Platform Team"
related:
  - "[[00-index/features-map]]"
  - "[[00-index/modules-moc]]"
  - "[[03-modules/acklet-portal]]"
  - "[[03-modules/share]]"
  - "[[03-modules/i18n-system]]"
  - "[[03-modules/backend-core]]"
  - "[[03-modules/tool-shell-and-registry]]"
depends_on:
  - "[[03-modules/acklet-portal]]"
  - "[[03-modules/backend-core]]"
tags:
  - module
  - auth
  - login
  - oauth
  - pkce
  - cookies
---

# Login & Cross-Host Authentication

## 1. Overview
- **Purpose:** Authenticate users with Google OAuth 2.0 + PKCE using HttpOnly cookies shared across `acklet.com` and `tools.acklet.com` while keeping all tools fully usable as a guest.
- **Who uses it:** Any Acklet user signing in from the Tools Host topbar (`TsHeaderUtilityBarComponent`) or the Acklet Portal (`/auth/login`).
- **Status:** **Done** — Google PKCE sign-in, silent refresh-cookie rotation, and sign-out work across both hosts.

## 2. How It Works (User Journey)
1. **Guest Bootstrap (`ToolAuthService.init()`):**
   - Runs on shell initialization (`TsShellComponent` / `TsHeaderUtilityBarComponent`).
   - Strips any `authError` query param into an `authNotice` banner, purges legacy `acklet_access_token`/`acklet_refresh_token` `localStorage` keys, and calls `GET /api/v1/auth/session` (`credentials: 'include'`).
   - If authenticated (or if `acklet_refresh_token` cookie silently rotates a new access cookie), `user` populates and `<ts-profile-menu />` replaces the `Sign in` button.
2. **Tools-Host Sign-In (`ToolAuthService.signIn('google')`):**
   - Captures current `pathname + search + hash` (excluding `authError`), validates it via `validateReturnUrl()`, and navigates to `${getPortalUrl()}/auth/login?returnUrl=<safe>&source=tools`.
3. **Portal OAuth PKCE Flow (`LoginComponent` -> `AuthCallbackComponent`):**
   - When `source === 'tools'`, `LoginComponent` checks `/api/v1/auth/session`; if already signed in, it immediately redirects back to `tools.acklet.com<returnUrl>`.
   - Otherwise, it calls `GET /api/v1/auth/google/authorize`, stores `acklet_oauth_state`, `acklet_code_verifier`, `acklet_oauth_return_url`, and `acklet_oauth_source` in `sessionStorage`, and redirects to Google.
   - `AuthCallbackComponent` receives `code` + `state`, calls `POST /api/v1/auth/google/code`, and backend `AuthController` sets `acklet_access_token` (`Path=/api/v1`) and `acklet_refresh_token` (`Path=/api/v1/auth`) HttpOnly cookies on `COOKIE_DOMAIN`.
   - Callback redirects back to `buildToolsReturnUrl(safeReturnUrl)` (or `?authError=cancelled|failed` on denial/error).
4. **Sign Out (`ToolAuthService.signOut()`):**
   - Calls `POST /api/v1/auth/logout` (`credentials: 'include'`), blacklists/revokes tokens on the backend, expires both cookies (`maxAge=0`), clears `user`, and keeps the user on their current tool page.

## 3. Auth Sequence Diagram

```mermaid
sequenceDiagram
  participant User as "User / Tool Page"
  participant ToolAuth as "ToolAuthService (tools.acklet.com)"
  participant Portal as "Portal Login/Callback (acklet.com)"
  participant API as "AuthController (/api/v1/auth)"
  participant Google as "Google OAuth + PKCE"

  User->>ToolAuth: "Click Sign in"
  ToolAuth->>Portal: "Redirect /auth/login?returnUrl=...&source=tools"
  Portal->>API: "GET /google/authorize"
  API-->>Portal: "authUrl + state + codeChallenge"
  Portal->>Google: "Full-page OAuth + PKCE consent"
  Google-->>Portal: "Callback ?code=...&state=..."
  Portal->>API: "POST /google/code (code, codeVerifier)"
  API-->>Portal: "Set HttpOnly acklet_access_token & acklet_refresh_token"
  Portal->>ToolAuth: "Redirect to tools.acklet.com<returnUrl>"
  ToolAuth->>API: "GET /session (credentials: include)"
  API-->>ToolAuth: "{ authenticated: true, profile }"
```

## 4. Data Model & What Is Saved Per User
- **Server Session Profile (`ToolAuthUser` / `UserProfileResponse`):**
  - `id` (`string`), `email` (`string`), `displayName` (`string`), optional `avatarUrl` (`string | null`), optional `provider` (`string`), optional `createdAt` (`string`). Portal `UserProfileResponse` also includes `role`, `status`, `preferences`, `notificationSettings`.
- **Cookies (Server-Managed):**
  - `acklet_access_token` (`HttpOnly`, `SameSite=Lax`, `Path=/api/v1`, `Secure` via `COOKIE_SECURE`).
  - `acklet_refresh_token` (`HttpOnly`, `SameSite=Lax`, `Path=/api/v1/auth`, `Secure` via `COOKIE_SECURE`).
- **Guest vs Logged-In Storage:**
  - **Tools Host (`ToolAuthService`):** Saved tools (`favoriteSlugs`) live **only** in browser `localStorage` (`acklet.tools.favorites`) for both guests and logged-in users (`tool-auth.service.ts:112`: guest saved tools are **not** merged into the user account at sign-in).
  - **Acklet Portal (`SyncService`):** Portal stores `acklet:v1:{prefs,activity,favorites,sync-meta,tool-prefs:<slug>}` in `localStorage` and calls `POST /api/v1/preferences/sync` on Portal login (`AuthService.setSession()`), merging `mergedPrefs`, `mergedFavorites`, and `mergedToolPrefs`.

## 5. Rules and Edge Cases
- **Open-Redirect Protection (`validateReturnUrl` in `auth-redirect.util.ts`):** Only relative paths starting with `/` are allowed; `//`, `\`, control characters, `/http:`, `/https:`, `/javascript:`, `/data:`, and `/vbscript:` fall back to `'/'`.
- **Provider Restriction:** `TOOL_AUTH_PROVIDERS` enables only `'google'`; calling `signIn` with another provider sets an informational `authNotice`.
- **Silent Token Refresh:** `GET /api/v1/auth/session` always returns `200 OK` (`{ authenticated: false, profile: null }` for guests) and transparently rotates expired access tokens using a valid `acklet_refresh_token` cookie, avoiding `401` console noise.
- **Offline / Error Handling:** Network failures during `checkSession()` fail safe to `user = null` (guest mode); `signOut()` always clears `user` locally even if the logout request fails.
- **Drawer Coordination:** Opening the Profile Menu calls `auth.closeDrawer()` and `auth.openProfileInfo()` closes any open Bento drawer/Share panel.

## 6. Configuration
- **Tools Auth & Providers (`client/packages/tool-shell/src/services/tool-auth.service.ts`):** `TOOL_AUTH_PROVIDERS`, `TOOLS_FAVORITES_STORAGE_KEY`.
- **Redirect & API Base (`client/packages/shared/src/auth-redirect.util.ts`):** `resolveAuthApiBaseUrl()`, `buildPortalLoginRedirectUrl()`, `buildToolsReturnUrl()`.
- **Backend Security & Cookies (`server/acklet/src/main/java/com/code/acklet/shared/security/SecurityConfig.java`, `AuthController.java`, `JwtTokenProvider.java`):** `COOKIE_DOMAIN`, `COOKIE_SECURE`, CORS `allowCredentials(true)`.

## 7. Tests
- `client/packages/tool-shell/src/services/tool-auth.service.spec.ts` — session check, `signIn` redirect construction, `signOut` cookie clear, `authError` URL consumption, avatar initials/color helpers.
- `client/packages/shared/src/auth-redirect.util.spec.ts` — `validateReturnUrl` anti-open-redirect vectors, `buildPortalLoginRedirectUrl`, `buildToolsReturnUrl`.
- `server/acklet/src/test/java/com/code/acklet/...` — `CryptoUtilsTest`, `JwtTokenProviderTest`.

## 8. Known Limits and Open Items
- **No Tools-Host Preference Sync:** Unlike the Portal (`SyncService`), Tools-Host `acklet.tools.favorites` (and suggestion settings) remain strictly device-local and do not merge on sign-in.
- **Unlocalized Notice Strings:** `ToolAuthService` notice strings (`'Only Google sign-in...'`, `'You have been signed out.'`, `'Google sign-in was cancelled...'`, `'Sign-in could not be completed...'`) in `tool-auth.service.ts:215,247,315,320` are currently plain English rather than `ToolI18nService` keys.

## 9. Change History

| date | change | reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-16 | Created dedicated Login & Cross-Host Authentication module doc with sequence diagram, cookie/storage model, open-redirect rules, and known limits | Document Tools-Host + Portal Google PKCE cookie authentication independently | `docs/03-modules/login.md`, `docs/00-index/features-map.md`, `docs/00-index/modules-moc.md`, `docs/05-changelog/CHANGELOG.md` | Delete `docs/03-modules/login.md` and remove links in MOCs and changelog |

**Previous behavior (superseded 2026-12-15):** Legacy auth stored `acklet_access_token` and `acklet_refresh_token` in `localStorage` and did not support cross-host `?source=tools&returnUrl=...` PKCE redirects back to `tools.acklet.com`. Both `ToolAuthService` and `AuthService` now purge legacy `localStorage` tokens on startup.

## Related
- [[00-index/features-map]]
- [[00-index/modules-moc]]
- [[03-modules/acklet-portal]]
- [[03-modules/share]]
- [[03-modules/i18n-system]]
- [[03-modules/backend-core]]
- [[03-modules/tool-shell-and-registry]]
