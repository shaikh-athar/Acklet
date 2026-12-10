---
title: "Acklet Design System & Component Foundation"
type: module
status: done
created: 2026-10-20
last_updated: 2026-12-09
owner: "Acklet Design Systems Team"
related:
  - "[[00-index/modules-moc]]"
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[03-modules/responsive-design-system]]"
  - "[[03-modules/motion-system]]"
  - "[[07-operations/performance-optimization]]"
  - "[[07-operations/build-configuration]]"
depends_on:
  - "[[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]]"
tags: [module, design-system, tokens, spartan-ui, tailwind, dual-theme, acklet-blue]
---

# Acklet Design System & Component Foundation

## 1. Basic Information
- **Summary:** Canonical dual-theme visual token system, Tailwind CSS v4 `@theme` bridge, Spartan UI Helm primitives, Acklet Blue brand accent standardization, and portal/tool CSS isolation rules.
- **Purpose:** Guarantees WCAG AA contrast (`>= 4.5:1`), consistent Light/Dark surfaces, accessible interactive primitives, and a cohesive Acklet identity across all tools while keeping the main portal untouched.
- **Scope:** Covers `client/packages/tool-shell/src/styles/{tokens.css,base.css}`, `shared/design/tool-tokens.scss`, Spartan Helm primitives (`HlmButton`, `HlmBadge`, `HlmInput`, `HlmCard`), Hub card favorite/hover states, and shared empty drop states.
- **Entry Point / URL:** Defined in [tokens.css](../../client/packages/tool-shell/src/styles/tokens.css) and [base.css](../../client/packages/tool-shell/src/styles/base.css); indexed via [[00-index/modules-moc]].

## 2. Advanced Information
- **Code Roots & Surface:**
  - `slug:` `design-system`
  - `surface:` `shared`
  - `execution_mode:` `browser`
  - `code_roots:` `client/packages/tool-shell/src/styles/`, `client/packages/tool-shell/src/helm/`, `shared/design/`
- **Architecture & Component Map:**
  - **Semantic Token Layers ([tokens.css](../../client/packages/tool-shell/src/styles/tokens.css)):**
    - **Surfaces & Neutral Graphite Dark Theme:** Page `#111318`, secondary `#181B22`, card `#1C2029`, elevated `#242936`, input `#202530`, borders `#303744`; Light mode `#FFFFFF` / neutral slate surfaces.
    - **Typography:** Tools and Tools Hub use `'Scoutie Sans', sans-serif` (`--tool-font-family`) and `'Geist Mono Variable', 'JetBrains Mono', monospace` (`--tool-font-mono`), scoped to `.ts-root`, `.hub-page-root`, and `[data-tool]`. The main Acklet portal (`client/src/styles.css`) retains `'Instrument Sans'`, `'Philosopher'`, `'Sorts Mill Goudy'`, and `'Aboreto'`.
    - **Unified Acklet Blue Accent ([[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]]):**
      - Light: `--tool-accent: #2563EB`, hover `#1D4ED8`, soft `rgba(37, 99, 235, 0.08)`, border `rgba(37, 99, 235, 0.20)`, glow `rgba(37, 99, 235, 0.15)`, ink `#FFFFFF`.
      - Dark: `--tool-accent: #3B82F6`, hover `#60A5FA`, soft `rgba(59, 130, 246, 0.12)`, border `rgba(59, 130, 246, 0.25)`, glow `rgba(59, 130, 246, 0.20)`, ink `#FFFFFF`.
      - All per-tool legacy colors (teal, violet, emerald, amber) and user accent pickers are retired.
    - **Calm Status Palette:** Success (`#065F46`/`#ECFDF5` light, `#6EE7B7` dark), Warning (`#92400E`/`#FFFBEB` light, `#FCD34D` dark), Danger (`#B45353`/`#FEF2F2`/`#FECACA` light, `#FCA5A5` dark).
  - **Tailwind v4 Bridge & Spartan Helm Primitives:**
    - `@theme` maps `--color-background`, `--color-foreground`, `--color-card`, `--color-border`, `--color-ring`, `--color-primary`, `--color-destructive` directly to semantic tokens.
    - Helm primitives (`HlmButton` `.spartan-btn`, `HlmBadge` `.spartan-badge`, `HlmInput` `.spartan-input`, `HlmCard` `.spartan-card`) in `client/packages/tool-shell/src/helm/`.
  - **Hub Card States (`hub-home.component.ts`):**
    - Resting 1px `--border`, hover 1px `--border-strong` + soft tint (`3.5%` light / `5%` dark), focus-visible 2px tool accent ring.
    - Favorited cards tint subtly (`color-mix(in srgb, var(--row-accent) 4.5%, var(--surface))`) with a transparent `.hub-star-btn` and inline SVG gradient star fill.
  - **Automated Layout-Driven Background Gradients & Hover Grid:**
    - Centered layouts hash deterministically into `ambient-orb`, `top-wash`, or `dual-spotlight`; `fullBleed` layouts hash into `soft-mesh` or `diagonal-stream`. Never exposed in Settings.
    - Hover-only `.ts-bg-grid` fades in at 5% opacity on pointer hover (`pointer-events: none`, hidden on `@media (hover: none)`). Cursor-following glow/spotlight layers (`TsPointerGlowDirective`, `TsSpotlightDirective`) are retired no-op stubs.
  - **Shared Empty Drop State & Drag Highlight (replaces deprecated full-screen `TsDropOverlayComponent`):**
    - `<shared-empty-drop-state>` ([empty-drop-state.component.ts](../../client/packages/tool-shell/src/components/ui/empty-drop-state/empty-drop-state.component.ts)) and `<shared-drop-highlight>` ([drop-highlight.component.ts](../../client/packages/tool-shell/src/components/ui/drop-highlight/drop-highlight.component.ts)) render centered `"Add anything"` / `"Drop files, folders or text to get started."` states when `itemCount === 0` and toggle a clean `1px solid var(--tool-accent)` + `--tool-accent-soft` highlight on drag enter without full-screen blur takeovers.
  - **Component Lifecycle State Matrix (from legacy `Product-Experience-System`):**
    - Every interactive control handles Default, Hover, Focus-Ring (`:focus-visible`), Pressed/Active (`scale(0.98)`), Disabled (`opacity: 0.4`, `not-allowed`), Loading, Success/Error, and Empty states.
- **Interfaces, APIs & Data Model:**
  - Settings dialog ([ts-settings-modal.component.ts](../../client/packages/tool-shell/src/components/settings/ts-settings-modal.component.ts)) exposes only Interface Theme (`Light`, `Dark`, `System`) and Display & Accessibility (`Reduce transparency`, `Reduce motion`).
  - Z-index hierarchy: `--ts-z-base: 0`, `--ts-z-chrome: 10`, `--ts-z-surface: 20`, `--ts-z-overlay: 1000`.
- **Dependencies & Licensing:**
  - `@spartan-ng/brain`, `@angular/cdk`, `@tailwindcss/vite` (Tailwind CSS v4), `@lucide/angular`, `class-variance-authority`, `tailwind-merge` (all MIT).
- **Design System, Accessibility & Responsive Constraints:**
  - Button/chip hover protection preserves `var(--tool-accent-ink, #FFFFFF)` on active pills and high-contrast ink (`#0F172A` light / `#FFFFFF` dark) on inactive buttons.
  - Secondary chrome scrollbars (`.ts-sidebar-scroll-body`, `.ts-settings-body`) are hidden while preserving keyboard/wheel/touch scroll.
  - Desktop `>= 1024px` locks to `100dvh` with 3-state collapsible sidebar (`HIDDEN`, `PEEK`, `PINNED` via `SidebarStateService`); `< 1024px` switches to auto-flowing flex layout.
- **Security, Privacy & Performance:**
  - Automated guards in [check-glass.mjs](../../scripts/check-glass.mjs), [check-shell-isolation.mjs](../../scripts/check-shell-isolation.mjs), and [check-surface-scope.mjs](../../scripts/check-surface-scope.mjs).
  - Verify via `npm run check:glass`, `npm run check:scope -- tools`, and `node scripts/verify.mjs -A`.

## 3. Goals
- Enforce a single, accessible Acklet Blue + neutral graphite/white token standard across all 17 `tool-*` apps.
- Maintain strict CSS/font isolation between Tools (`Scoutie Sans`) and the Acklet Portal (`Instrument Sans`).
- Eliminate visual regressions via automated glass, scope, and isolation guard scripts.

## 4. What We Have Done
- `2026-10-20` — Established semantic CSS tokens, Tailwind v4 `@theme` mapping, and Spartan Helm primitives in `@acklet/tool-shell`.
- `2026-11-13` — Standardized Acklet Blue (`#2563EB` / `#3B82F6`), neutral graphite dark mode, automated layout-driven background gradients, hover-only grid, and `<shared-empty-drop-state>` / `<shared-drop-highlight>`.
- `2026-12-09` — Consolidated `Design-System.md` §4 (Hub card favorite state) and `Product-Experience-System.md` state matrix into this canonical doc; fixed stale teal/multi-accent/drop-overlay references and linked [[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]].

## 5. What Remains
- Verify legacy tools (`tool-datalens` `--jl-*` tokens, `tool-temp-email`) have zero lingering non-Acklet-Blue overrides.
- Clean up unused `shared/design/tool-tokens.scss` if fully superseded by `client/packages/tool-shell/src/styles/tokens.css`.

## 6. What We Need To Do
- Audit `client/apps/tool-*/src/` for any remaining hardcoded hex colors bypassing `tokens.css` variables.
- Ensure every tool uses `<shared-empty-drop-state>` / `<shared-drop-highlight>` consistently where file/text drop applies.

## 7. What Can We Enhance
- Add automated WCAG contrast ratio checks to `scripts/check-glass.mjs` for both Light and Dark token sets.

## 8. Future Plans
- Publish a live interactive token & Helm component gallery route in dev builds for faster UI QA.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-09 | Migrated to Master Template; merged Hub favorite-star rules & component state matrix; corrected stale teal/multi-accent/drop-overlay notes and `file://` links | Phase 2 vault consolidation & ADR-008 alignment | `docs/03-modules/design-system.md` | Restore from `git checkout HEAD -- docs/` |
