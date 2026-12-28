---
title: "Acklet Responsive Design System & Mobile Rollout"
type: module
status: done
created: 2026-10-27
last_updated: 2026-12-09
owner: "Acklet Frontend Team"
related:
  - "[[00-index/modules-moc]]"
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[03-modules/motion-system]]"
  - "[[02-features/qr-generator/README]]"
  - "[[07-operations/performance-optimization]]"
  - "[[07-operations/verification-guide]]"
depends_on:
  - "[[03-modules/design-system]]"
  - "[[03-modules/subdomain-routing]]"
tags: [module, responsive, mobile, gestures, accessibility, tool-shell]
---

# Acklet Responsive Design System & Mobile Rollout

## 1. Basic Information
- **Summary:** Capability-based responsive architecture, touch gesture directives, adaptive mobile primitives (`<ts-bottom-sheet>`, `<ts-sticky-action-bar>`, `<ts-adaptive-dropdown>`), and iOS/Android safeguards for Acklet tools.
- **Purpose:** Delivers thumb-friendly, native-feeling mobile workflows without user-agent sniffing or layout clipping across phone, tablet, and desktop viewports.
- **Scope:** Covers `ResponsiveService`, `DrawerGestureService`, `HapticService`, adaptive shell components in `@acklet/tool-shell`, and the multi-viewport rollout checklist.
- **Entry Point / URL:** Exported from [index.ts](../../client/packages/tool-shell/src/index.ts); built atop [[03-modules/design-system]] and [[03-modules/subdomain-routing]]; indexed via [[00-index/modules-moc]].

## 2. Advanced Information
- **Code Roots & Surface:**
  - `slug:` `responsive-design-system`
  - `surface:` `shared`
  - `execution_mode:` `browser`
  - `code_roots:` [responsive.service.ts](../../client/packages/tool-shell/src/services/responsive.service.ts), [drawer-gesture.service.ts](../../client/packages/tool-shell/src/services/drawer-gesture.service.ts), [haptic.service.ts](../../client/packages/tool-shell/src/services/haptic.service.ts)
- **Architecture & Component Map:**
  - **Breakpoint Classification (pure viewport geometry + pointer capability):**
    - `phone` (`<= 640px`): Single-column stacked / state-driven flow, 4-circles mobile nav sheet, segmented tabs.
    - `tablet-portrait` (`641px–1023px`): Stacked / wide column, mobile nav sheet.
    - `tablet-landscape` (`1024px–1279px`): Split two-column (`55% / 45%`), desktop topbar.
    - `desktop` (`>= 1280px`): Full workspace with collapsible sidebar (`HIDDEN` / `PEEK` / `PINNED`).
  - **Input Mode Detection:** `mouse` (`hover: hover` & `pointer: fine`), `touch` (`hover: none` & `pointer: coarse`), `hybrid`.
  - **Shared Primitives (`@acklet/tool-shell`):**
    - `ResponsiveService`: Signals for `deviceClass`, `inputMode`, `orientation`, `keyboardOpen` (`visualViewport` shrink >= 150px), `safeAreaInsets`, `prefersReducedMotion`, `shouldReduceEffects` (`isPhone() || prefersReducedMotion()`).
    - `<ts-bottom-sheet>`: Drag handle with `>= 75px` downward swipe dismiss, `Escape`/backdrop close, `env(safe-area-inset-bottom)`, solid dark scrim on phone (avoids expensive blur).
    - `<ts-sticky-action-bar>`: Docked bottom CTA bar with virtual keyboard evasion (`hideOnKeyboard`), `>= 44x44px` touch targets, safe-area padding.
    - `<ts-adaptive-dropdown>`: Floating popover on desktop/tablet-landscape; auto-switches to `<ts-bottom-sheet>` on phone.
    - `DrawerGestureService`: Edge swipe-right in `16px–48px` zone (reserves `0–15px` for iOS Safari back-swipe), swipe-left dismiss excluding inputs/sliders (`isTargetExcludedForDismiss`).
    - `TsLongPressDirective` (`500ms`, `12px` drift cancel), `TsDoubleTapDirective` (`300ms`, `20px` radius), and `HapticService` (`navigator.vibrate` patterns).
  - **Reference Adoption:** [[02-features/qr-generator/README]] implements `phoneState` (`input` -> `result` -> `design`) synced with `window.history.pushState` / `popstate`.
- **Interfaces, APIs & Data Model:**
  - Client-only signals and CSS media rules; zero backend state.
- **Dependencies & Licensing:**
  - Angular Signals, Angular CDK, `ResponsiveService` unit tests (`responsive.service.spec.ts`, `drawer-gesture.service.spec.ts`, `haptic.service.spec.ts`).
- **Design System, Accessibility & Responsive Constraints:**
  - Enforces `font-size: 16px !important` on inputs/selects/textareas at `<= 1023px` to prevent iOS Safari auto-zoom.
  - Ghost-click guard on `.ts-sheet-close-btn` (`stopPropagation` + `preventDefault` on `click`/`pointerdown`/`touchstart`).
  - Opaque card surfaces (`var(--bg-card)`) with WCAG AA contrast (`>= 4.5:1` text, `>= 3:1` icons) over moderate scrim (`rgba(0, 0, 0, 0.45)`).
- **Security, Privacy & Performance:**
  - Uses `responsive.shouldReduceEffects()` to disable heavy backdrop blurs and throttle input debounces on mobile (`350ms` touch vs `200ms` desktop).

## 3. Goals
- Ensure every Acklet tool passes Phone (`390px`), Phone Landscape (`844x390`), Tablet (`768px`), and Desktop (`1440px`) checks without horizontal overflow or clipped CTAs.
- Eliminate iOS Safari input auto-zoom, back-swipe conflicts, and virtual-keyboard CTA occlusion.

## 4. What We Have Done
- `2026-10-27` — Built `ResponsiveService`, `DrawerGestureService`, `HapticService`, `<ts-bottom-sheet>`, `<ts-sticky-action-bar>`, and `<ts-adaptive-dropdown>` in `@acklet/tool-shell`.
- `2026-10-27` — Verified reference rollout on `tool-qr-generator` and added mobile touch/keyboard unit specs.
- `2026-12-09` — Migrated to Master Template; replaced stale `standalone-tool-architecture.md` reference with [[03-modules/subdomain-routing]].

## 5. What Remains
- Complete responsive rollout verification across all 17 `tool-*` apps (especially dense workbench tools like `tool-datalens` and `tool-audio-trimmer`).

## 6. What We Need To Do
- Run the 6-point verification checklist (`390px`, `844x390`, `768px`, `1440px`, keyboard evasion, touch/haptics) for remaining tools during feature audits.

## 7. What Can We Enhance
- Add automated Playwright viewport-overflow assertions into `tests/run_e2e.py` for key breakpoints.

## 8. Future Plans
- Support foldable/dual-screen CSS viewport segments once browser support stabilizes.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-09 | Migrated to Master Template; replaced `standalone-tool-architecture.md` link with `subdomain-routing` | Phase 2 vault migration | `docs/03-modules/responsive-design-system.md` | Restore from `git checkout HEAD -- docs/` |
