---
title: "ADR-008: Unified Acklet Blue Accent and Spartan UI Helm Shell Standard"
type: decision
status: done
created: 2026-11-18
last_updated: 2026-12-09
owner: "Acklet Design & Frontend"
related:
  - "[[00-index/decisions-moc]]"
  - "[[04-decisions/README]]"
  - "[[03-modules/design-system]]"
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[01-overview/ux-and-brand]]"
depends_on:
  - "[[04-decisions/README]]"
tags:
  - acklet
  - decision
  - adr
  - design-system
  - spartan-ui
---

# ADR-008: Unified Acklet Blue Accent and Spartan UI Helm Shell Standard

## 1. Basic Information
- **Decision Status:** Accepted (recorded in [[04-decisions/README]] and indexed under [[00-index/decisions-moc]]).
- **Context & Summary:** Earlier Acklet docs and tools experimented with fragmented accent colors—legacy Cyan (`#06b6d4` in `Design-System.md`), Teal (`#0F766E` / `#2DD4BF` in DataLens/UI docs), Violet, and user-selectable accent themes in Settings. That fragmentation created contrast bugs and inconsistent brand recognition. Acklet standardized on a **single unified Acklet Blue accent** (`#3B82F6` dark / `#2563EB` light via `BLUE_ACCENT = DEFAULT_TOOL_ACCENT`) and **Spartan UI Helm (`@spartan-ng/brain` + `@spartan-ng/helm`) primitives** inside `<ts-shell>` across all tools.
- **Scope:** `tools` and `shared` (`client/packages/tool-shell/`, `client/packages/tool-registry/`, `client/apps/tool-*`), codified in [[03-modules/design-system]] and [[03-modules/tool-shell-and-registry]].

## 2. Advanced Information
- **Options Considered:**
  1. *Option A (Chosen — Single Unified Acklet Blue + Spartan UI Helm + System-Managed Gradients):*
     - Set `DEFAULT_TOOL_ACCENT = BLUE_ACCENT` (`#3B82F6` dark, `#2563EB` light) in `accent-presets.ts` and semantic CSS variables (`--accent`, `--accent-ink`, `--bg-*`, `--text-*`, `--border-*`) in `tokens.css` enforcing WCAG AA (`>= 4.5:1`) in both Light and Dark modes.
     - Use Spartan UI Helm (`HlmButton`, `HlmBadge`, `HlmInput`, etc.) from `tool-shell` instead of hand-rolled button/input CSS.
     - Remove multi-accent pickers and background gradient selectors from user Settings (background gradients are deterministic per tool layout: centered tools use `Ambient Orb` / `Top Wash` / `Dual Spotlight`; wide workbenches use `Soft Mesh` / `Diagonal Stream`).
  2. *Option B (Rejected — Per-Tool Cyan/Teal/Violet Accents + User Accent Picker):* Rejected because per-tool colors broke brand cohesion, caused invisible button text (`--accent` on mismatched backgrounds), and forced duplicated CSS overrides across 17 tool apps.
- **Consequences & Trade-offs:**
  - Instant visual cohesion across all 20 tools ([[01-overview/ux-and-brand]]).
  - Legacy references to Cyan (`#06b6d4`), Teal (`#0D9488`), `--jl-*`, or multi-accent pickers in older docs/styles are deprecated and overridden by `tokens.css`.
  - Guarded automatically by `scripts/check-glass.mjs` (`npm run check:glass`) and `scripts/check-shell-isolation.mjs`.
- **Code & Config Affected:**
  - [client/packages/tool-shell/src/styles/tokens.css](../../client/packages/tool-shell/src/styles/tokens.css)
  - [client/packages/tool-registry/src/accent-presets.ts](../../client/packages/tool-registry/src/accent-presets.ts)
  - [client/packages/tool-shell/src/helm/](../../client/packages/tool-shell/src/helm/)
  - [.agents/AGENTS.md](../../.agents/AGENTS.md) & [.agents/rules/uireference.md](../../.agents/rules/uireference.md)

## 3. Goals
- Guarantee WCAG AA (`>= 4.5:1`) legibility in both Light and Dark themes with a single recognizable Acklet Blue identity.
- Eliminate bespoke button/input/toast CSS duplication across the 17 standalone tool apps.

## 4. What We Have Done
- `2026-11-18` — Unified `DEFAULT_TOOL_ACCENT` (`BLUE_ACCENT`), retired user accent/gradient pickers from Settings, and archived conflicting `Design-System.md` / `UI-FOUNDATION.md`.
- `2026-12-09` — Formalized decision as `ADR-008` and aligned [[03-modules/design-system]].

## 5. What Remains
- Finish migrating residual hardcoded hex colors (`--jl-*` / legacy Teal) in older tool CSS files (`tool-datalens`, `tool-online-clipboard` docs) to semantic tokens.

## 6. What We Need To Do
- Verify Light and Dark theme contrast in localhost browser on every UI PR touching `tool-shell` or `tool-*` templates.

## 7. What Can We Enhance
- Add an automated stylelint/regex check flagging raw hex literals inside `client/apps/tool-*/src/**/*.css`.

## 8. Future Plans
- Keep `accent-presets.ts` backward-compatible only as a fallback while enforcing `BLUE_ACCENT` for all first-party Acklet tools.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-09 | Created `ADR-008` codifying unified Acklet Blue & Spartan UI Helm standard | Phase 2/3 architecture decision log | `docs/04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell.md` | Re-enable per-tool accent presets in `accent-presets.ts` |
