---
title: "Acklet Platform Glossary"
type: overview
status: done
created: 2026-12-09
last_updated: 2026-12-09
owner: "Acklet Platform Team"
related:
  - "[[00-index/README]]"
  - "[[01-overview/product-constitution]]"
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[03-modules/subdomain-routing]]"
depends_on:
  - "[[01-overview/architecture-overview]]"
tags:
  - acklet
  - overview
  - glossary
  - terminology
---

# Acklet Platform Glossary

## 1. Basic Information
- **Summary:** Canonical platform-wide glossary defining Acklet's product, architectural, routing, UI, and engineering terms.
- **Purpose:** Resolves terminology drift across legacy docs (including the retired `defination.md` file) and grounds all teams in shared definitions aligned with [[01-overview/architecture-overview]].
- **Scope:** Platform nouns, surface names, routing concepts, UI primitives, and verification terms. Tool-specific terminology (e.g., QR error correction levels or barcode symbologies) lives in each tool's `LEGEND.md` or `README.md`.
- **Entry Point / URL:** Root vault [[00-index/README]].

## 2. Advanced Information
- **Platform & Product Terms:**
  - **Acklet:** Digital solution platform uniting browser-first utilities, cloud converters, and developer workspace workflows under one calm interface ([[01-overview/product-constitution]]).
  - **Acklet Portal (`acklet-portal`):** Main application hosted at `acklet.com` (`client/src/`) providing discovery, search, auth, blog, community, and authenticated `/workspace`.
  - **Tools Hub (`tools-hub`):** Dedicated tool directory launcher hosted at `tools.acklet.com` (`client/apps/tools-hub/`).
  - **Leverage Tool:** A focused utility that solves an everyday high-frequency problem faster and cleaner than multi-site alternatives.
- **Surfaces & Isolation:**
  - **Surface (`tools | acklet | shared | meta`):** Strict code ownership boundary enforced by `scripts/check-surface-scope.mjs` ([[01-overview/engineering-principles]]).
  - **Shell Isolation:** Rule prohibiting standalone `client/apps/tool-*` apps and `client/packages/tool-shell/` from importing portal code under `client/src/` (`scripts/check-shell-isolation.mjs`).
- **Routing & Execution Modes:**
  - **`TOOL_REGISTRY`:** Canonical TypeScript manifest registry (`client/packages/tool-registry/`) defining all 20 live tool slugs, aliases, categories, and execution modes ([[03-modules/tool-shell-and-registry]]).
  - **Subdomain Routing:** Production URL pattern `https://<slug>.acklet.com` (local `http://<slug>.localhost:4200`) resolved via `extractToolSlugFromHostname()` ([[03-modules/subdomain-routing]]).
  - **Same-Origin Audio Exception:** Intentional routing of `audio-trimmer` and `audio-converter` on the portal origin (`https://acklet.com/audio-*`) to preserve in-memory `AudioFileStoreService` handoffs ([[04-decisions/ADR-001-subdomain-routing-and-same-origin-audio]]).
  - **`executionMode` (`browser` vs. `cloud`):** Indicates whether a tool executes 100% locally in browser memory/Web Workers/WASM (`browser`) or submits jobs to Spring Boot / RabbitMQ / R2 (`cloud`).
- **UI & Design System Terms:**
  - **`<ts-shell>`:** Shared standalone tool shell component (`@acklet/tool-shell`) providing topbar, sidebar, settings/theme modal, and responsive framing.
  - **Acklet Blue:** Unified platform accent (`#3B82F6` dark / `#2563EB` light) standardized across all tools ([[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]]).
  - **Spartan UI Helm (`Hlm*`):** Accessible Angular component primitives styled with Acklet semantic tokens (`tokens.css`) and Tailwind CSS v4 (`@theme`).
  - **Perf Flags (`?perf=`):** Runtime debug query flags (`noblur`, `nobg`, `noshadow`, `noanim`, `noicons`) handled by `PerfFlagsService`.
- **Legacy & Operations Terms:**
  - **AirVault:** Retired cross-device clipboard/file-sync prototype superseded by Online Clipboard (`clipboard`); `/tools/app/airvault` redirects to `/tools/clipboard` ([[04-decisions/ADR-002-retire-airvault-to-online-clipboard]]).
  - **Verification Levels (`-A`, `-B`, `-C`):** Tiered automated check pipeline in `scripts/verify.mjs` ([[07-operations/verification-guide]]).

## 3. Goals
- Eliminate ambiguous naming across codebase, PRs, and Obsidian vault docs.
- Keep one canonical definition per concept, linked from [[00-index/README]].

## 4. What We Have Done
- `2026-12-09` — Created canonical `glossary.md` replacing mislabeled `defination.md` (archived in `docs/08-archive/platform/defination.md`) and aligned terms to the 20-tool monorepo.

## 5. What Remains
- Add links from tool `README.md` files where platform-level terms (e.g., Shell Isolation, Same-Origin Audio) are referenced.

## 6. What We Need To Do
- Review new `TOOL_REGISTRY` additions during PRs to keep glossary entries current.

## 7. What Can We Enhance
- Auto-extract `TOOL_REGISTRY` slugs and aliases into an appendix table if tool count grows past 30.

## 8. Future Plans
- Expand glossary with AI Workspace and Publisher Marketplace terminology as Phase 3/4 features ship.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-09 | Created canonical `glossary.md` resolving `defination.md` mislabeling | Phase 2/3 docs vault creation | `docs/01-overview/glossary.md` | Archive doc to `08-archive/` |
