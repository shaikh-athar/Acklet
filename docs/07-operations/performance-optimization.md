---
title: "Performance Optimization & Runtime Architecture"
type: operations
status: done
created: 2026-10-20
last_updated: 2026-12-09
owner: "Acklet Platform Engineering"
related:
  - "[[00-index/operations-moc]]"
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[03-modules/design-system]]"
  - "[[03-modules/motion-system]]"
  - "[[02-features/online-clipboard/README]]"
depends_on:
  - "[[01-overview/architecture-overview]]"
  - "[[07-operations/verification-guide]]"
tags:
  - acklet
  - operations
  - performance
  - angular
  - optimization
---

# Performance Optimization & Runtime Architecture

## 1. Basic Information
- **Summary:** Documents Acklet's runtime performance standards: `?perf=` triage flags, `OnPush` + outside-`NgZone` pointer/scroll handling, single-observer scroll reveal, package pruning, atomic backend updates, and smart verification skipping.
- **Purpose:** Keeps frame rates smooth at 60fps across mobile and desktop while preserving low backend latency ([[01-overview/architecture-overview]], [[07-operations/verification-guide]]).
- **Scope:** Tool-shell rendering ([[03-modules/tool-shell-and-registry]]), Online Clipboard three-zone scroll containment ([[02-features/online-clipboard/README]]), Angular build bailout elimination, and Spring Boot query/cache optimizations.
- **Entry Point / URL:** [[00-index/operations-moc]] and [perf-flags.service.ts](../../client/packages/tool-shell/src/services/perf-flags.service.ts).

## 2. Advanced Information
- **Developer Performance Triage Switches (`?perf=`):**
  - Handled by `PerfFlagsService` ([perf-flags.service.ts](../../client/packages/tool-shell/src/services/perf-flags.service.ts)) and global styles ([client/src/styles.css](../../client/src/styles.css)):
  - Example: `http://<tool>.localhost:4200/?perf=noblur,nobg,noshadow,noanim,noicons`
  - Flags: `noblur` (disables `backdrop-filter`), `nobg` (hides ambient glows/grid), `noshadow` (disables animated shadows/drop-shadows), `noanim` (disables CSS animations/transitions), `noicons` (hides Lordicon/Lottie players).
- **Frontend Rendering & Change Detection:**
  - **Scrolling Backdrop Filter Removal:** Removed `-webkit-backdrop-filter` from `.ts-main-card` scrollable viewport to prevent continuous GPU compositor blurs while keeping high-contrast tokens ([[03-modules/design-system]]).
  - **Outside-`NgZone` Event Listeners:** `TsSpotlightDirective`, `TsResizeHandleComponent`, and `TsPointerGlowDirective` attach passive listeners via `zone.runOutsideAngular` throttled with `requestAnimationFrame`.
  - **`ChangeDetectionStrategy.OnPush` & Pure Pipes:** Applied across `TsShellComponent`, `TsTopbarComponent`, `TsSidebarComponent`, `TsToolListComponent`, `TsToolContentComponent`, `TsFaqComponent`, `TsAboutCardComponent`, `TsResizeHandleComponent`, `TsIconComponent`, and `ClipboardComponent`, plus pure `FormatBytesPipe` ([format-bytes.pipe.ts](../../client/apps/tool-online-clipboard/src/pipes/format-bytes.pipe.ts)) and precomputed `railTools`.
  - **Scroll Reveal Engine (`TsRevealDirective`):** Single static `IntersectionObserver` (`threshold: 0.08`, `rootMargin: '0px 0px -4% 0px'`) running outside `NgZone`, one-shot unobserve, `translate3d` GPU transitions, `will-change: auto` release, and `prefers-reduced-motion: reduce` guard ([reveal.directive.ts](../../client/packages/tool-shell/src/directives/reveal.directive.ts), [base.css](../../client/packages/tool-shell/src/styles/base.css)).
  - **Shell Motion & FAQ Physics:** Synchronized 520ms sidebar grid transitions, 1100ms `startViewTransition` circular theme reveal ([[03-modules/motion-system]]), `0.6s` `grid-template-rows: 0fr -> 1fr` FAQ accordion (default `initialOpenIndex = null`), and non-rotating horizontal minus SVG lines.
- **Bundle & Dependency Hygiene:**
  - Pruned 34 unused packages (`lenis`, `@taiga-ui/*`, `@angular/animations`) and registered `qrcode`, `lottie-web`, and `dijkstrajs` under `allowedCommonJsDependencies` in [client/angular.json](../../client/angular.json) to eliminate optimization bailouts.
- **Online Clipboard Three-Zone Containment (`client/apps/tool-online-clipboard/`):**
  - Flex column (`height: 100%; overflow: hidden`) with fixed top mode switcher (Zone 1), single scrollable middle pane (`overflow-y: auto; scrollbar-gutter: stable; overscroll-behavior: contain`, Zone 2), and sticky bottom CTA with safe-area padding (Zone 3).
  - Centralized strings in [clipboard.copy.ts](../../client/apps/tool-online-clipboard/src/clipboard.copy.ts) and limits in [clipboard.config.ts](../../client/apps/tool-online-clipboard/src/clipboard.config.ts).
- **Backend & Verification Throughput:**
  - **Atomic Usage Increments:** `ToolRepository` executes direct `@Modifying @Query` SQL `UPDATE Tool t SET t.usageCount = t.usageCount + 1` without `@CacheEvict(allEntries = true)` thrashing.
  - **Bounded In-Memory Share Cleanup:** `ClipboardService.cleanupExpiredShares()` purges expired shares on lookup threshold (`size > 500`).
  - **Smart Scope Verification:** `scripts/verify.mjs` skips unchanged `client/` or `server/` layers (`~5s` frontend-only, `~2.8s` backend-only) and enforces targeted inspection rules in [AGENTS.md](../../.agents/AGENTS.md).

## 3. Goals
- Maintain zero layout shifts (CLS = 0) and 60fps scroll/resize interaction across all `<ts-shell>` tools.
- Keep CommonJS bailout warnings at zero during `ng build`.

## 4. What We Have Done
- `2026-10-20` — Implemented `PerfFlagsService`, `OnPush`, outside-`NgZone` directives, single `IntersectionObserver` reveal, package pruning, and atomic SQL increments.
- `2026-12-09` — Replaced broken `UI-FOUNDATION.md` and `file://` links with [[03-modules/tool-shell-and-registry]] and valid `../../client/...` links; fixed section numbering and applied Master Template.

## 5. What Remains
- Audit newly added standalone tools (`tool-device-studio`, `tool-pdf`, `tool-image-compressor`) for `OnPush` and Web Worker offloading parity.

## 6. What We Need To Do
- Run Lighthouse / Web Vitals profiling on production builds of top-traffic tools (`tool-file-converter`, `tool-qr-generator`, `tool-image-compressor`).

## 7. What Can We Enhance
- Automate bundle budget checks in `client/angular.json` across every `tool-*` project.

## 8. Future Plans
- Add optional Service Worker asset pre-caching for heavy lazy WASM codecs (`@ffmpeg/core`, `@mssio/qpdf-wasm`).

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-10-20 | Initial Performance Optimization doc created | Document runtime and build optimizations | `docs/07-operations/performance-optimization.md` | Restore Oct-20 version |
| 2026-12-09 | Fixed `UI-FOUNDATION.md` & `file://` links, applied Master Template | Phase 2/3 docs vault restructuring | `docs/07-operations/performance-optimization.md` | Revert via git history |
