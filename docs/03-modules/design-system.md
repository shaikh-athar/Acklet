---
title: "Acklet Design System & Component Foundation"
type: module
status: done
created: 2026-10-20
last_updated: 2026-12-14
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
- `2026-12-14` — **Solid Tool Icon Tiles Across Tools:** Replaced translucent `--accent-soft` / `--row-accent-soft` icon tile fills and neon hover glow shadows across `.ts-tile-box`, `.hub-row-icon-tile`, `.ts-header-icon-tile`, and `.drop-icon-tile` (`tool-icon-map.ts`, `ts-tool-tile.component.ts`, `ts-tool-header.component.ts`, `base.css`, `hub-home.component.ts`) with opaque solid category colors (`solidBg`, `solidHover`, `solidInk: #FFFFFF`, >= 4.7:1 WCAG AA contrast) and zero glow box-shadows.
- `2026-12-14` — **Non-Purple/Blue Solid Category & Domain Icon Tile Palettes:** Replaced purple/indigo/blue (`#4F46E5`, `#7C3AED`, `#2563EB`) icon tile fills in `CATEGORY_ACCENTS` (`Utilities` `#15803D`, `Developer` `#0F766E`, `Design` `#BE185D`, `Diagnostics` `#B45309`, `Security` `#DC2626`), added `DOMAIN_SOLID_PALETTES` (`documents` `#C2410C`, `audio` `#0E7490`, `images` `#047857`, `codes` `#334155`) for multi-domain variety within `Utilities`, and updated `TsToolTileComponent` fallback tiles (`#334155` / `#15803D`) while maintaining `>= 4.5:1` WCAG AA contrast with `#FFFFFF` ink.
- `2026-12-14` — **Rainbow Multi-Color Solid Tile Palettes (`@acklet/icons`):** Replaced muted category-grouped shades with a 15-color spectrum across `DOMAIN_SOLID_PALETTES` and `CATEGORY_ACCENTS` (yellow `#FACC15`, orange `#F97316`, amber `#F59E0B`, red/rose `#DC2626`/`#E11D48`, green `#22C55E`/`#15803D`, blue/sky `#2563EB`/`#38BDF8`, purple/violet `#7C3AED`/`#9333EA`, pink `#DB2777`, teal `#0F766E`, cyan `#22D3EE`, indigo `#4F46E5`), assigning adjacent hub cards distinct colors and adaptive `#FFFFFF` or dark (`#111827`/`#0F172A`/`#052E16`/`#083344`) `solidInk` (`>= 4.5:1` WCAG AA contrast).
- `2026-12-14` — **Distinct Per-Tool Colors for All Separated Studio Tools (`@acklet/icons`):** Assigned each of the 12 separated Color Studio and Device Studio tools its own semantic solid palette (`orange`, `sky`, `rose`, `indigo`, `pink`, `teal`, `red`, `amber`, `violet`, `cyan`, `blue`, `green`) across the `All`, `Design`, `Diagnostics`, and `Studios` hub views with zero neighboring grid collisions.
- `2026-12-14` — **Standard 6-Color White-Ink Palette & Calm Neutral Cards (`tools-hub` & `@acklet/icons`):** Consolidated tile colors to 6 cohesive brand tones (`blue` `#2563EB`, `violet` `#7C3AED`, `teal` `#0F766E`, `green` `#047857`, `amber` `#B45309`, `red` `#DC2626`), strictly enforcing pure `#FFFFFF` logo ink (`>= 4.5:1` WCAG AA contrast); removed colored `.is-favorite` card backgrounds/borders, restricted saved stars to Acklet Blue (`#2563EB`/`#3B82F6`), elevated `.ts-pill-active-indicator` to Acklet Blue `#2563EB` with `#FFFFFF` label, and added subtle tile popup hover lift (`translateY(-2px) scale(1.06)`).
- `2026-12-14` — **Component-Card Grid (`1/2/3`-col), White-Badge Active Chip & Balanced 8-Color White-Ink Tiles (`tools-hub` & `@acklet/icons`):** Updated `.hub-tool-row-link` to taller component cards (`min-height: 162px`, `20px` gap, `.hub-card-header-row` header + full-width title/2-line body) with whole-card hover lift (`translateY(-4px)`) and clean neutral hover/focus borders (no blue card border), changed `.ts-pill-active-indicator` to a clean white badge (`#FFFFFF`/`#1C2029`) with neutral border and Acklet Blue text only, and balanced `DOMAIN_SOLID_PALETTES` across 8 bright white-ink hues (`#D97706`, `#EA580C`, `#EF4444`, `#E11D48`, `#16A34A`, `#0D9488`, `#2563EB`, `#7C3AED`, all >= 3.0:1 non-text contrast).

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
| 2026-12-14 | Switched `.ts-tile-box`, `.ts-header-icon-tile`, `.drop-icon-tile`, and hub icon tiles from translucent soft/neon-glow backgrounds to opaque solid category colors (`#FFFFFF` icon ink, zero hover `box-shadow` glow) | User requested solid tool icon tile colors instead of neon/shadow-like backgrounds across all tools | `client/src/app/shared/icons/tool-icon-map.ts`, `client/packages/tool-shell/src/{components/{primitive/ts-tool-tile,header/ts-tool-header}.component.ts,styles/base.css,hub/hub-home.component.ts}`, `docs/` | Revert `solidBg`/`solidHover`/`solidInk` tile styles in `base.css`, `ts-tool-tile.component.ts`, `ts-tool-header.component.ts`, and `hub-home.component.ts` |
| 2026-12-14 | Replaced purple/indigo/blue tool tile colors (`#4F46E5`, `#7C3AED`, `#2563EB`) in `CATEGORY_ACCENTS` and `TsToolTileComponent` with non-purple/non-blue solid category & domain palettes (`#15803D`, `#0F766E`, `#BE185D`, `#B45309`, `#DC2626`, `#C2410C`, `#0E7490`, `#047857`, `#334155`) | User reported excessive purple/blue color repetition on hub tool tiles | `client/src/app/shared/icons/tool-icon-map{,.spec}.ts`, `client/packages/tool-shell/src/components/primitive/ts-tool-tile.component.ts`, `docs/` | Revert `CATEGORY_ACCENTS`, `DOMAIN_SOLID_PALETTES`, and `TsToolTileComponent` fallbacks |
| 2026-12-14 | Replaced muted category-grouped tile colors with a vibrant 15-color rainbow solid palette across yellow, red, green, blue, purple, orange, pink, teal, cyan, and indigo (`solidBg`/`solidHover`/`solidInk`, >= 4.5:1 WCAG AA contrast per tool) | User requested another solid color version combining multiple vivid colors (yellow, red, green, blue, purple, etc.) across tool logos | `client/src/app/shared/icons/tool-icon-map{,.spec}.ts`, `docs/` | Revert `DOMAIN_SOLID_PALETTES`, `entry.accentColor`, and `CATEGORY_ACCENTS` in `tool-icon-map.ts` |
| 2026-12-14 | Assigned unique, zero-collision solid tile colors to all 12 separated Color Studio and Device Studio sub-tools (`tool-icon-map.ts`) | Separated Color Studio & Device Studio tools into standalone hub cards requiring distinct solid colors per tool | `client/src/app/shared/icons/tool-icon-map{,.spec}.ts`, `docs/` | Restore single `pink`/`amber` accents on studio sub-tools in `tool-icon-map.ts` |
| 2026-12-14 | Standardized tile palette to 6 white-ink colors (`blue`, `violet`, `teal`, `green`, `amber`, `red`), cleared `.is-favorite` tinted card backgrounds, switched saved stars to Acklet Blue, boosted active filter chip (`#2563EB` + `#FFFFFF`), added tile hover popup lift, and clamped hub descriptions to 2 lines cleanly | User requested fewer cohesive palette colors with white-only logo icons, subtle tile hover lift, blue-only stars without card tints, clear active filter chip, and 1–2 line descriptions without cutoffs | `client/src/app/shared/icons/tool-icon-map{,.spec}.ts`, `client/packages/tool-shell/src/{components/primitive/ts-pill-tabs.component.ts,hub/{hub-home.component,hub-home-gradient-phase1.spec}.ts,styles/base.css}`, `docs/` | Revert `DOMAIN_SOLID_PALETTES`, `ts-pill-tabs.component.ts`, `hub-home.component.ts`, and `base.css` |
| 2026-12-14 | Switched hub cards to taller `min-height: 162px` component cards (`20px` gap, 3-col desktop grid, whole-card `translateY(-4px)` hover lift), white-badge blue active category pill, and 8 balanced white-ink solid tile colors (`#D97706`, `#EA580C`, `#EF4444`, `#E11D48`, `#16A34A`, `#0D9488`, `#2563EB`, `#7C3AED`) | User requested spacious component-card styling instead of flat list rows, whole-card hover popup, white-badge blue active pill, and warm gold/orange/red/rose balance | `client/packages/tool-shell/src/{hub/{hub-home.component,hub-home-gradient-phase1.spec}.ts,components/primitive/ts-pill-tabs.component.ts}`, `client/src/app/shared/icons/tool-icon-map{,.spec}.ts`, `docs/` | Revert component-card styles, pill tab badge CSS, and palette colors |
| 2026-12-14 | Removed blue borders/focus outlines from `TsPillTabsComponent` active chip and `HubHomeComponent` hovered/focused cards (`border-color: var(--border)` + clean popup shadow lift) | User requested removing blue borders from both the top active chip and card tiles so popup lift works cleanly | `client/packages/tool-shell/src/{components/primitive/ts-pill-tabs.component.ts,hub/{hub-home.component,hub-home-gradient-phase1.spec}.ts}`, `docs/` | Restore blue border rules on `ts-pill-tabs.component.ts` and `hub-home.component.ts` |
