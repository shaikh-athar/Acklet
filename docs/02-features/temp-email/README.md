---
title: "Temporary Email Generator & Inbox"
type: feature
status: done
created: 2026-11-04
last_updated: 2026-12-09
owner: "acklet-tools"
related:
  - "[[00-index/features-moc]]"
  - "[[03-modules/responsive-design-system]]"
  - "[[02-features/temp-email/0-Requirements/requirements]]"
  - "[[02-features/temp-email/1-Progress/implementation-log]]"
  - "[[02-features/temp-email/2-Implementation/service-design]]"
  - "[[02-features/temp-email/3-Reference/faq]]"
depends_on:
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[03-modules/design-system]]"
  - "[[03-modules/subdomain-routing]]"
  - "[[04-decisions/ADR-001-subdomain-routing-and-same-origin-audio]]"
  - "[[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]]"
tags:
  - acklet
  - feature
  - tool
  - temp-email
  - utilities
---

# Temporary Email Generator & Inbox

## 1. Basic Information
- **Summary:** Privacy-focused disposable email generator and real-time inbox powered directly by the Mail.tm REST API from the user's browser with zero Acklet backend persistence.
- **Purpose:** Lets users create instant throwaway email addresses, receive verification messages in real time, inspect HTML emails safely, and copy 4–8 digit OTP codes or verification links in one click without exposing personal inboxes.
- **Scope:**
  - **In scope:** Instant disposable address generation on load, custom username modal with conflict suggestions, up to 5 concurrent `localStorage` inboxes, Smart OTP & verification-link extractor, sandboxed HTML iframe rendering with `cid:` inline image resolution and 1×1 beacon neutralization, configurable auto-refresh (`5s`/`10s`/`15s`/`30s`/manual) with Page Visibility + `BroadcastChannel` leader election, QR cross-device sharing, and "Wipe Everything" reset.
  - **Out of scope:** Outgoing SMTP sending, permanent email archival, and Acklet server-side mailbox storage.
- **Entry Point / URL:** Indexed in [[00-index/features-moc]]. Canonical `TOOL_REGISTRY` id/slug `temp-email` (aliases `temp-mail`, `mail`, `tempmail`), subdomain `https://temp-email.acklet.com` (`http://temp-email.localhost:4200`), manifest in [temp-email.manifest.ts](../../../client/packages/tool-registry/src/manifests/temp-email.manifest.ts).

## 2. Advanced Information
- **Code Roots & Surface:**
  - `slug:` `temp-email`
  - `surface:` `tools`
  - `execution_mode:` `browser`
  - `code_roots:` `client/apps/tool-temp-email/src/`, `client/packages/tool-registry/src/manifests/temp-email.manifest.ts`, `client/proxy.conf.json`
- **Architecture & Component Map:**
  - Mounted in `<ts-shell>` ([[03-modules/tool-shell-and-registry]]) and served on its dedicated subdomain ([[03-modules/subdomain-routing]], [[04-decisions/ADR-001-subdomain-routing-and-same-origin-audio]]).
  - Single-centered workspace (`max-width: 880px`, List-then-Preview) inside `TempEmailComponent` coordinating `AddressBarComponent`, `InboxListComponent`, `EmailViewerComponent`, `CustomAddressModalComponent`, `QrModalComponent`, `LinkPreviewModalComponent`, and `WipeDataModalComponent`.
  - Services: `TempEmailService` (signals + `BroadcastChannel('acklet_temp_email_sync')` leader election), `TempEmailStorageService`, `TempEmailOtpService`, and `ITempEmailProvider` -> `TempEmailApiService` (Mail.tm `/domains`, `/accounts`, `/token`, `/messages`, `/me`, proxied via `/mail-api` in dev).
- **Interfaces, APIs & Data Model:**
  - Direct client-to-Mail.tm REST integration (`30 req/min` ceiling); full contract in [[02-features/temp-email/0-Requirements/requirements]] and [[02-features/temp-email/2-Implementation/service-design]].
  - Deep-dive docs: [[02-features/temp-email/1-Progress/implementation-log]] and [[02-features/temp-email/3-Reference/faq]].
- **Dependencies & Licensing:** Angular standalone signals, `qrcode` (`^1.5.4`, MIT) for mobile pairing QR codes, `lucide` / `@acklet/tool-shell` Spartan UI primitives, and Web `BroadcastChannel` / `crypto.getRandomValues` APIs.
- **Design System, Accessibility & Responsive Constraints:**
  - Historically prototyped with a Violet accent (`#8B5CF6` / `#7C3AED`), now standardized on the **unified Acklet Blue** (`BLUE_ACCENT`, `accent: 'blue'`) and Spartan UI Helm primitives per [[03-modules/design-system]] and [[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]].
  - Mobile (`<= 640px`): single-line address bar with icon-only copy button and 5-column action row (`Refresh`, `Custom`, `New`, `QR Code`, `Delete`), plus full Light/Dark WCAG AA contrast.
- **Security, Privacy & Performance:**
  - Sandboxed email HTML rendering in [email-viewer.component.ts](../../../client/apps/tool-temp-email/src/components/email-viewer/email-viewer.component.ts) uses `sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"` (strictly omitting `allow-same-origin` and `allow-forms`). All sender `<script>` tags and `on*` event handlers are stripped during HTML sanitization before rendering; `allow-scripts` runs exclusively in an opaque `null` origin to support parent `postMessage` link-destination inspection (`LinkPreviewModalComponent`) without access to parent DOM, cookies, or `localStorage`.
  - Automatic 401 session self-healing, tracking pixel neutralization, and `BroadcastChannel` leader election preventing multi-tab rate-limit exhaustion.
  - Verify with `node scripts/verify.mjs -A`, `node scripts/verify.mjs -B --app=tool-temp-email`, and Vitest unit tests (30 passing).

## 3. Goals
- Provide instant, zero-signup disposable email addresses and one-click OTP extraction with zero Acklet server storage.
- Protect users from malicious HTML emails, tracking beacons, and deceptive phishing links.

## 4. What We Have Done
- `2026-11-04` — Shipped Mail.tm API integration, 5-inbox switcher, Smart OTP extractor, single-centered List-then-Preview layout, `BroadcastChannel` leader election, link destination inspector, and custom-address conflict suggestions (30/30 Vitest passing, Tier A passed).
- `2026-12-09` — Migrated `temp-email` hub to Master Template, unified iframe `sandbox` documentation with `email-viewer.component.ts`, and aligned accent docs to [[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]].
- `2026-12-16` — Added full 26-language runtime UI & manifest translation (`en`, `es`, `fr`, `de`, `it`, `pt`, `ja`, `ru`, `ko`, `zh-CN`, `zh-TW`, `ar`, `bg`, `ca`, `nl`, `el`, `hi`, `id`, `ms`, `pl`, `sv`, `th`, `tr`, `uk`, `vi`, `sw` — with Gujarati `gu` removed, `dir="rtl"` for Arabic, `Intl` date/time/number/duration formatting, localized `<title>`/`<meta name="description">`, and state preservation without resetting active addresses, messages, filters, or drafts), plus upgraded shared `@acklet/tool-shell` `"More"` Share sub-panel (copy link, `navigator.share`, QR code via `qrcode`, explicit Back button) and adaptive step-by-step feedback journey with optional `5 MB` PNG/JPG/WEBP/PDF evidence upload.

## 5. What Remains
- Implement secondary provider fallback adapters (`GuerrillaMail` / `1secmail` or Cloudflare Email Worker) behind `ITempEmailProvider` if Mail.tm uptime or rate limits degrade.

## 6. What We Need To Do
- Add automated Playwright smoke coverage for multi-inbox switching, OTP extraction, and `LinkPreviewModalComponent` phishing alerts.

## 7. What Can We Enhance
- Add keyboard shortcuts (`R` refresh, `C` copy address, `Esc` back to inbox) and attachment preview for common image/PDF MIME parts.

## 8. Future Plans
- Self-hosted Cloudflare Email Worker + Redis/PostgreSQL ephemeral queue implementing `ITempEmailProvider` for provider independence.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-09 | Converted to Master Template, reconciled iframe `allow-scripts` sandbox spec with `email-viewer.component.ts`, aligned to `ADR-008` Acklet Blue, fixed `../README.md` link | Phase 2/3 vault migration & accuracy audit | `docs/02-features/temp-email/README.md` | `git checkout -- docs/02-features/temp-email/README.md` |
| 2026-12-16 | **26-Language Runtime Translation, `Intl.PluralRules` & CI Parity Checker (`scripts/check-i18n.mjs`):** wired `ToolI18nService` (`t()`, `getArray()`, `plural()` via `Intl.PluralRules`, `Intl.*` dates/numbers/relative times) across `temp-email` and shared `tool-shell` chrome (`emailRowAria`, `attachmentsPlural_{one,other}`), consolidated `en.ts` as direct `en.json` re-export, added RTL toast/arrow mirroring and mobile `min-width: 0` wrapping, and expanded `temp-email-i18n-share.spec.ts` (see [[03-modules/i18n-system]]) | Eliminate duplicate English maps, remaining hardcoded aria-labels, and unverified JSON edits with zero state loss across 26 locales | `client/apps/tool-temp-email/**`, `client/public/assets/i18n/*.json` (26 files), `client/packages/tool-shell/**`, `scripts/check-i18n.mjs`, `docs/03-modules/i18n-system.md` | Revert `ToolI18nService` wiring in `tool-temp-email` and delete `client/public/assets/i18n/*.json` & `scripts/check-i18n.mjs` |
