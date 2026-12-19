---
title: "Tool Shell, Tool Registry & Tools Hub"
type: module
status: done
created: 2026-12-09
last_updated: 2026-12-17
owner: "Acklet Platform Team"
related:
  - "[[00-index/modules-moc]]"
  - "[[00-index/features-moc]]"
  - "[[01-overview/architecture-overview]]"
  - "[[03-modules/motion-system]]"
  - "[[03-modules/audio-shared-lib]]"
  - "[[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]]"
  - "[[07-operations/verification-guide]]"
depends_on:
  - "[[03-modules/design-system]]"
  - "[[03-modules/responsive-design-system]]"
  - "[[03-modules/subdomain-routing]]"
tags: [module, tool-shell, tool-registry, tools-hub, surface-isolation, spartan-ui]
---

# Tool Shell, Tool Registry & Tools Hub

## 1. Basic Information
- **Summary:** Shared standalone tool chrome (`@acklet/tool-shell`), canonical tool catalog (`@acklet/tool-registry`), Tools Hub micro-app (`client/apps/tools-hub/`), and surface-isolation architecture separating platform chrome from tool-owned experiences.
- **Purpose:** Gives every standalone tool consistent navigation, command palette (`Cmd/Ctrl+K`), theme/settings controls, and catalog discovery without forcing every tool into one rigid UI template.
- **Scope:** Covers `client/packages/tool-shell/`, `client/packages/tool-registry/`, `client/apps/tools-hub/`, and the surface-isolation principles inherited from `UI-FOUNDATION.md`.
- **Entry Point / URL:** Tools Hub at `https://tools.acklet.com` (`http://tools.localhost:4200`); package entry points [tool-shell/index.ts](../../client/packages/tool-shell/src/index.ts) and [tools.manifest.ts](../../client/packages/tool-registry/src/tools.manifest.ts); indexed via [[00-index/modules-moc]].

## 2. Advanced Information
- **Code Roots & Surface:**
  - `slug:` `tool-shell-and-registry`
  - `surface:` `tools` / `shared`
  - `execution_mode:` `browser`
  - `code_roots:` `client/packages/tool-shell/`, `client/packages/tool-registry/`, [tools-hub](../../client/apps/tools-hub/src/app/app.component.ts)
- **Architecture & Component Map:**
  - **Surface Isolation Principle ("Platform UI is shared. Tool experience is owned locally."):**
    - **Platform UI (`@acklet/tool-shell`):** Provides `<ts-shell>` ([ts-shell.component.ts](../../client/packages/tool-shell/src/components/shell/ts-shell.component.ts)), topbar, 3-state collapsible sidebar (`HIDDEN`, `PEEK`, `PINNED`), command palette, about panel, settings modal, theme service, shared drop primitives (`<shared-empty-drop-state>`, `<shared-drop-highlight>`), and Helm controls.
    - **Tool UI (`client/apps/tool-*/`):** Each tool owns its internal layout, editors, workflows, and scoped styles. Share primitives, never entire tool experiences (`GlobalToolEditor`/`GlobalToolResult` anti-patterns are prohibited).
    - **Component Selection Hierarchy:** Existing Tool Component -> Acklet Shared Primitive (`@acklet/tool-shell`) -> Spartan UI (`@spartan-ng/brain`) -> Angular CDK -> Tailwind CSS v4 -> Lucide Icons.
  - **Tools Hub (`client/apps/tools-hub/`):**
    - Renders `<ts-shell [config]="{ showTopbar: false, showSidebar: false, layout: 'fullBleed' }"><hub-home /></ts-shell>` powered by [hub-home.component.ts](../../client/packages/tool-shell/src/hub/hub-home.component.ts) and `HubToolCardComponent`.
  - **Tool Registry (`@acklet/tool-registry`):**
    - [models.ts](../../client/packages/tool-registry/src/models.ts) defines `ToolRegistryItem` (`id`, `slug`, `subdomain`, `status`, `executionMode`, `layout`, `tabs`, `subItems`, `facts`, `highlights`, `faqs`, `seo`, `theme`).
    - [tools.manifest.ts](../../client/packages/tool-registry/src/tools.manifest.ts) registers **21 live tools** across 18 `client/apps/tool-*` apps (all `status: 'live'`, `layout: 'fullBleed'`), importing 18 manifest files (`audio-converter`, `audio-trimmer`, `barcode`, `clipboard`, `color-studio`, `converter`, `datalens`, `device-studio`, `file-converter`, `image-compressor`, `passport-photo`, `pdf`, `photo-metadata`, `qr`, `temp-email`, `timezone-converter`, `translate-files`, `watermark-remover`) plus inline `urlshortener`. Exports `getAllTools()`, `getToolsByCategory()`, `getToolBySlug()`.
  - Built on [[03-modules/design-system]], [[03-modules/responsive-design-system]], and [[03-modules/subdomain-routing]].
- **Interfaces, APIs & Data Model:**
  - `<ts-shell [tool]="manifest" [config]="shellConfig">` projects tool content and optional below-the-fold `ts-tool-content` documentation (`About`, `How to use`, `FAQ`, `Related`).
  - `FileTransferService` & `ToolCapsuleService` coordinate cross-pane or same-origin tool transfers.
  - Note: Legacy empty `client/src/app/core/tool-registry/index.ts` still exists for old portal sandbox references and is distinct from `@acklet/tool-registry`.
- **Dependencies & Licensing:**
  - Angular `^22.0.0`, `@angular/cdk ^22.1.2`, `@spartan-ng/brain ^1.3.1`, `@lucide/angular ^1.61.0`, Tailwind CSS v4 (`@tailwindcss/vite ^4.3.2`). All dependencies live in `client/package.json`.
- **Design System, Accessibility & Responsive Constraints:**
  - Enforces Acklet Blue (`#2563EB` / `#3B82F6`), `Scoutie Sans` typography, `OnPush` change detection, keyboard `Cmd/Ctrl+B` sidebar toggle, `Cmd/Ctrl+K` command palette, and ARIA landmarks.
- **Security, Privacy & Performance:**
  - [check-shell-isolation.mjs](../../scripts/check-shell-isolation.mjs) prevents imports from portal `client/src/` inside `tool-shell` or `client/apps/tool-*` (verified by `tool-isolation.spec.ts`).
  - [check-surface-scope.mjs](../../scripts/check-surface-scope.mjs) enforces surface edit boundaries (`tools | acklet | shared | meta`).

## 3. Goals
- Keep `@acklet/tool-shell` lightweight, zero-coupled from `acklet-portal`, and consistent across all 20 registered tools.
- Preserve local tool UX autonomy while centralizing catalog metadata in `@acklet/tool-registry`.

## 4. What We Have Done
- `2026-10-24` — Extracted standalone `tool-shell`, `tool-registry`, and `tools-hub` workspace packages/apps and enforced isolation via `check-shell-isolation.mjs`.
- `2026-11-13` — Expanded `TOOL_REGISTRY` to 20 live tools across 17 `tool-*` apps with Acklet Blue presets.
- `2026-12-17` — Registered `translate-files` (`TRANSLATE_FILES_MANIFEST`, `client/apps/tool-translate-files/`), bringing the catalog to 21 live tools across 18 apps.

## 5. What Remains
- Remove or deprecate legacy `client/src/app/core/tool-registry/index.ts` and `client/src/app/layout/tool-shell/` once no portal routes reference them.
- Extract `urlshortener` inline manifest in `tools.manifest.ts` into `manifests/urlshortener.manifest.ts` for file-structure uniformity.

## 6. What We Need To Do
- Ensure `tool-color-studio` and `tool-device-studio` are either registered as explicit build targets in `client/angular.json` or explicitly documented as portal-bundled lazy apps.
- Audit `TOOL_REGISTRY` entries where `executionMode` is omitted (`barcode`, `image-converter`, `image-compressor`, `qr`, `temp-email`) and populate explicit values.

## 7. What Can We Enhance
- Add automated schema validation tests verifying every `TOOL_REGISTRY` item has a matching `client/apps/tool-*` target, route in `main.ts`, and `docs/02-features/<slug>/README.md`.

## 8. Future Plans
- Sync `@acklet/tool-registry` build-time JSON snapshot with backend `V51` tool catalog discovery endpoints.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-17 | Added `translate-files` (`tool-translate-files`) to registry & module counts | New Translate Files feature | `docs/03-modules/tool-shell-and-registry.md` | Revert `translate-files` count/list updates |
| 2026-12-09 | Created module doc for `@acklet/tool-shell`, `@acklet/tool-registry`, `tools-hub`, and `UI-FOUNDATION.md` surface isolation | Phase 2 vault creation & codebase mapping | `docs/03-modules/tool-shell-and-registry.md` | Delete `docs/03-modules/tool-shell-and-registry.md` |
