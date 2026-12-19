---
title: "Share Panel & More Menu (Bento Drawer)"
type: module
status: done
created: 2026-12-16
last_updated: 2026-12-16
owner: "Acklet Platform Team"
related:
  - "[[00-index/features-map]]"
  - "[[00-index/modules-moc]]"
  - "[[03-modules/i18n-system]]"
  - "[[03-modules/login]]"
  - "[[03-modules/feedback-system]]"
  - "[[03-modules/tool-shell-and-registry]]"
depends_on:
  - "[[03-modules/i18n-system]]"
  - "[[03-modules/login]]"
  - "[[03-modules/tool-shell-and-registry]]"
tags:
  - module
  - share
  - bento-drawer
  - qr
  - tool-shell
---

# Share Panel & More Menu (Bento Drawer)

## 1. Overview
- **Purpose:** Give users one consistent place in the topbar (`More` Bento popover) to share any Acklet tool page via direct URL copy, native OS share sheet, or scannable QR code, alongside Saved tools, Languages, Feedback, Help links, and All tools.
- **Who uses it:** Guest and logged-in users across `tools.acklet.com` and every standalone tool using `<ts-shell>`.
- **Status:** **Done** — Shipped in `TsSecondaryDrawerComponent` (`@acklet/tool-shell`).

## 2. How It Works (User Journey)
1. User clicks the topbar `Menu` grid button (`.ts-menu-btn` in `TsHeaderUtilityBarComponent`), toggling `ToolAuthService.drawerOpen` (`openDrawer(null)` / `closeDrawer()`).
2. The Bento root grid renders tiles configured in `SECONDARY_DRAWER_ITEMS` (`ts-secondary-drawer.config.ts`).
3. Clicking the **Share** tile invokes `onItemClick(item)` -> `openSubPanel('share')`, setting `auth.activeDrawerPanel.set('share')` and triggering `prepareSharePanel()`.
4. Inside the Share sub-panel, the user sees:
   - The current `window.location.href` (`currentUrl()`).
   - **Copy link** (`copyShareUrl()`): copies URL via `navigator.clipboard.writeText` and flips `shareCopied` to `true` for `1800 ms`.
   - **Native Share** (`triggerNativeShare()`, shown only when `canNativeShare()` is `true`): opens `navigator.share({ title: document.title, url })`.
   - **QR Code** (lazy-imported `qrcode.toDataURL` at `200px` rendered in a `116x116` preview).
5. Clicking the header **Back** chevron (`backToRoot()`) sets `activeDrawerPanel` back to `null` (Bento root). Pressing `Esc`, clicking the close `X` button, clicking the mobile scrim, or clicking outside closes the drawer and returns focus to `.ts-menu-btn`.

## 3. Architecture Flowchart

```mermaid
flowchart TD
  Btn["Topbar Menu Button"] --> Toggle["ToolAuthService.openDrawer(null)"]
  Toggle --> Bento["Bento Root Grid (SECONDARY_DRAWER_ITEMS)"]
  Bento -->|"Click Share"| OpenShare["openSubPanel('share')"]
  OpenShare --> Prep["prepareSharePanel()"]
  Prep --> Copy["copyShareUrl() -> navigator.clipboard"]
  Prep --> Native["triggerNativeShare() -> navigator.share"]
  Prep --> LazyQR["Lazy import('qrcode') -> toDataURL()"]
  OpenShare -->|"Header Back chevron"| Back["backToRoot() -> activeDrawerPanel = null"]
  Back --> Bento
  OpenShare -->|"Esc / Close / Outside click"| Close["closeDrawer() + focusMenuTrigger()"]
```

## 4. Data Model & State
- **`ToolAuthService` Signals (`tool-auth.service.ts`):**
  - `drawerOpen: WritableSignal<boolean>`
  - `activeDrawerPanel: WritableSignal<'saved' | 'share' | 'languages' | 'help' | null>`
- **`SecondaryDrawerItemConfig` (`ts-secondary-drawer.config.ts`):**
  - `id`, `icon`, `labelKey`, `descriptionKey`, `actionType` (`'panel' | 'feedback' | 'external'`), optional `panel`, optional `url`.
- **`TsSecondaryDrawerComponent` Share Signals:**
  - `currentUrl: Signal<string>`, `shareCopied: Signal<boolean>`, `shareQrDataUrl: Signal<string | null>`, `shareQrLoading: Signal<boolean>`, `canNativeShare: Signal<boolean>`, plus `effectivePanel` & `closingPanel` for exit animations.

## 5. Rules and Edge Cases
- **Exit Animation Stability:** `beginCloseAnimation()` freezes `closingPanel` for `170 ms` (`tsPopoverOut`, skipped when `prefers-reduced-motion: reduce`) so closing from `'share'` never flashes the Bento root grid mid-animation.
- **Non-Blocking Desktop Outside Click:** `onDocumentPointerDown` closes the drawer only when clicking outside `.ts-bento-popover` and `.ts-menu-btn`, leaving the left sidebar directly clickable while open.
- **Escape Precedence:** Global `Esc` closes an open Profile Info modal (`auth.profileModalOpen()`) first; otherwise closes the drawer.
- **Native Share Availability:** `canNativeShare()` hides the Share Sheet button on desktop browsers lacking `navigator.share`, avoiding broken actions; `triggerNativeShare()` ignores user-aborted `AbortError`s.
- **QR Fallback:** If dynamic `import('qrcode')` or `toDataURL` fails, `shareQrDataUrl` resets cleanly to `null` and `shareQrLoading` becomes `false`.
- **i18n & RTL:** All headings, buttons, and aria labels use `ToolI18nService` (`shell.share.*`, `shell.drawer.*`), with RTL alignment mirroring for `ar`.

## 6. Configuration
- **Tiles & Order (`client/packages/tool-shell/src/components/topbar/ts-secondary-drawer.config.ts`):** `SECONDARY_DRAWER_ITEMS` controls tiles, icons, and target panels.
- **Component (`client/packages/tool-shell/src/components/topbar/ts-secondary-drawer.component.ts`):** QR options (`width: 200`, `errorCorrectionLevel: 'M'`) and copy confirmation duration (`1800 ms`).
- **i18n (`client/public/assets/i18n/*.json`):** `shell.share.*` and `shell.drawer.*`.

## 7. Tests
- `client/apps/tool-temp-email/src/temp-email-i18n-share.spec.ts` — verifies Share sub-panel markup, copy/native-share/QR bindings, and multi-locale translations.
- `client/packages/tool-shell/src/components/feedback/feedback-components.spec.ts` — verifies `SECONDARY_DRAWER_ITEMS` includes unified `feedback` tile and drawer configuration integrity.

## 8. Known Limits and Open Items
- `copyShareUrl()` shares `window.location.href` (the active tool URL); it does not package in-memory user files (cross-device file sharing belongs to `tool-online-clipboard`).
- Requires a secure context (`HTTPS` or `localhost`) for `navigator.clipboard.writeText`.

## 9. Change History

| date | change | reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-16 | Created dedicated Share Panel & More Menu module doc with Mermaid flowchart, state model, edge cases, and test references | Document shipped Bento Share sub-panel independently from tool-shell summary notes | `docs/03-modules/share.md`, `docs/00-index/features-map.md`, `docs/00-index/modules-moc.md`, `docs/05-changelog/CHANGELOG.md` | Delete `docs/03-modules/share.md` and remove links in MOCs and changelog |

**Previous behavior (superseded 2026-12-16):** Before the dedicated Share sub-panel shipped on `2026-12-16`, the Bento `Share` tile copied the URL inline with a blue `.is-copied` border and lacked QR generation, native `navigator.share`, and sub-panel navigation.

## Related
- [[00-index/features-map]]
- [[00-index/modules-moc]]
- [[03-modules/i18n-system]]
- [[03-modules/login]]
- [[03-modules/feedback-system]]
- [[03-modules/tool-shell-and-registry]]
