---
title: "Acklet Motion & Interaction System"
type: module
status: done
created: 2026-10-01
last_updated: 2026-12-09
owner: "Acklet Frontend Team"
related:
  - "[[00-index/modules-moc]]"
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[03-modules/responsive-design-system]]"
  - "[[01-overview/architecture-overview]]"
depends_on:
  - "[[03-modules/design-system]]"
tags: [module, motion, animations, intersection-observer, accessibility, reduced-motion]
---

# Acklet Motion & Interaction System

## 1. Basic Information
- **Summary:** Functional motion tokens, easing curves, overlay enter/exit physics, `IntersectionObserver` viewport lifecycle directives, and reduced-motion safeguards across Acklet UI.
- **Purpose:** Ensures every transition communicates spatial relationships or action feedback at 60 FPS without decorative clutter or layout thrashing.
- **Scope:** Covers motion CSS tokens (`--duration-*`, `--ease-*`), interactive element lifecycle CSS, route/overlay/toast physics, portal `appViewport` / GSAP controllers, and `prefers-reduced-motion` enforcement.
- **Entry Point / URL:** Shared styles in `client/packages/tool-shell/src/styles/motion.css`, `shared/design/motion.scss`, and portal viewport services in `client/src/app/shared/viewport/`; indexed via [[00-index/modules-moc]].

## 2. Advanced Information
- **Code Roots & Surface:**
  - `slug:` `motion-system`
  - `surface:` `shared`
  - `execution_mode:` `browser`
  - `code_roots:` `client/packages/tool-shell/src/styles/`, `client/packages/tool-shell/src/directives/`, `client/src/app/shared/viewport/`, `shared/design/motion.scss`
- **Architecture & Component Map:**
  - **Motion Tokens (built on [[03-modules/design-system]]):**
    - Durations: `--duration-instant: 100ms`, `--duration-fast: 200ms`, `--duration-smooth: 350ms`, `--duration-intent: 500ms`, `--duration-slow: 750ms`.
    - Easings: `--ease-out-quad`, `--ease-out-cubic`, `--ease-out-expo: cubic-bezier(0.16, 1, 0.3, 1)`, `--ease-in-out-sine`, `--ease-spring: cubic-bezier(0.34, 1.56, 0.64, 1)`.
  - **Portal Viewport & Kinetic Services (`client/src/app/shared/viewport/`):**
    - [viewport.directive.ts](../../client/src/app/shared/viewport/viewport.directive.ts) (`[appViewport]`): `IntersectionObserver`-driven visibility lifecycle (`sleeping` 0%, `preparing` >= 15%, `entering` >= 30%, `active` >= 60%, `leaving` <= 30%, `paused` <= 15%) with GPU layer promotion (`transform-style: preserve-3d`, `backface-visibility: hidden`).
    - `ViewportService` & `ViewportRegistryService`: Shared observer thresholds `[0.15, 0.30, 0.60]` and global node tracking.
    - [animation-controller.service.ts](../../client/src/app/shared/viewport/animation-controller.service.ts): Controls GSAP timelines and `requestAnimationFrame` loops; snaps timelines to progress `1` immediately when `prefers-reduced-motion` is enabled.
    - [motion-controller.service.ts](../../client/src/app/shared/viewport/motion-controller.service.ts): Attaches `{ passive: true }` listeners for portal magnetic pull (`appMagnetic`) and spotlight effects (`appSpotlight`).
  - **Tool Shell Motion Notes:**
    - Tool Shell pointer-glow/spotlight directives (`TsPointerGlowDirective`, `TsSpotlightDirective`) are retired no-op stubs (see [[03-modules/design-system]]).
    - Overlay physics: Modals scale `0.92 -> 1.0` (`350ms` `--ease-spring`); Drawers slide from edge (`350ms` `--ease-out-expo`); Toasts slide up from bottom-right (`translateY(100%)`).
- **Interfaces, APIs & Data Model:**
  - Angular triggers: `routeAnimations`, `popAnimation`, and `[tsReveal]` / `[appViewport]` directives.
  - Accessibility toggle: Settings modal `Reduce motion` preference in `ToolSettingsService` syncs with OS `prefers-reduced-motion: reduce`.
- **Dependencies & Licensing:**
  - Angular Animations / CSS transitions, `gsap` (`^3.15.0` for portal animations), native `IntersectionObserver`.
- **Design System, Accessibility & Responsive Constraints:**
  - Focus rings use Acklet Blue (`var(--tool-accent)` / `var(--accent)`) with 2px outline and offset.
  - Touch devices suppress hover-only micro-lifts (`@media (hover: none)`).
  - Under `prefers-reduced-motion: reduce` or `ResponsiveService.shouldReduceEffects()`, animations snap to completion in `0.01ms` / instant state.
- **Security, Privacy & Performance:**
  - Zero continuous scroll event listeners; all viewport triggers use passive `IntersectionObserver` callbacks outside heavy Angular change detection cycles where possible.

## 3. Goals
- Keep all UI transitions responsive (`<= 350ms` for interactive controls) and locked to 60 FPS GPU-composited properties (`transform`, `opacity`).
- Respect OS `prefers-reduced-motion` and in-app `Reduce motion` accessibility settings everywhere.

## 4. What We Have Done
- `2026-10-01` — Defined core motion tokens, overlay transition specs, and `IntersectionObserver`-based `appViewport` / `AnimationControllerService`.
- `2026-11-13` — Removed cursor-following spotlight/glow RAF loops from `tool-shell` in favor of lightweight CSS transitions.
- `2026-12-09` — Migrated to Master Template, absorbed kinetic lifecycle/shimmer specs from archived `Product-Experience-System.md`, and replaced `file://` links with relative paths.

## 5. What Remains
- Align legacy cyan (`rgba(6, 182, 212, ...)`) examples in `shared/design/motion.scss` and portal motion classes with semantic accent tokens where shared.

## 6. What We Need To Do
- Audit `client/packages/tool-shell/src/styles/motion.css` vs `shared/design/motion.scss` to ensure a single canonical token source for tool apps.

## 7. What Can We Enhance
- Migrate remaining Angular `@angular/animations` triggers (`routeAnimations`, `popAnimation`) to native CSS `@starting-style` / keyframe transitions to reduce bundle size.

## 8. Future Plans
- Standardize view-transition API (`document.startViewTransition`) opt-ins for same-origin Audio Suite navigation.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-09 | Migrated to Master Template; absorbed `Product-Experience-System.md` lifecycle specs; replaced `file://` links and cyan notes | Phase 2 vault consolidation | `docs/03-modules/motion-system.md` | Restore from `git checkout HEAD -- docs/` |
