---
title: "DataLens — Multi-Format Structured Data Workbench"
type: feature
status: done
created: 2026-10-01
last_updated: 2026-12-09
owner: "tools-engineering"
related:
  - "[[00-index/features-moc]]"
  - "[[02-features/data-lens/feature]]"
  - "[[02-features/data-lens/multi-format]]"
  - "[[02-features/data-lens/UI_REFERENCE]]"
  - "[[02-features/data-lens/LEGEND]]"
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[03-modules/design-system]]"
  - "[[03-modules/subdomain-routing]]"
  - "[[03-modules/backend-core]]"
  - "[[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]]"
  - "[[08-archive/tools/data-lens/description]]"
depends_on:
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[03-modules/design-system]]"
  - "[[03-modules/subdomain-routing]]"
  - "[[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]]"
tags:
  - feature
  - data-lens
  - json
  - browser-only
---

# DataLens — Multi-Format Structured Data Workbench

Part of [[00-index/features-moc]]. Runs inside [[03-modules/tool-shell-and-registry]] on [[03-modules/subdomain-routing]] and follows platform tokens from [[03-modules/design-system]] and [[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]]. (Note: legacy `--jl-*` / Teal tokens documented in [[02-features/data-lens/UI_REFERENCE]] and [[02-features/data-lens/LEGEND]] are superseded at the shell/platform level by Acklet Blue per [[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]].)

## 1. Basic Information
- **Summary:** Multi-format structured data workbench for inspecting, validating, auto-repairing, transforming, diffing, generating typed models from, and visualizing **JSON, YAML, XML, CSV, TOML, and cURL** payloads entirely in browser memory.
- **Purpose:** Replaces fragmented JSON formatters and diff tools for developers working with API responses, configuration files, logs, HAR archives, and deeply nested payloads — *Format. Validate. Inspect. Understand Structured Data.*
- **Scope:**
  - **In scope:** Multi-format ingestion (`JSON`, `YAML`, `XML`, `CSV`, `TOML`, `cURL`, HTTP transcripts, HAR, `fetch()`), 300ms debounced Web Worker AST validation, smart auto-repair, 6 inspector views (Formatted Code, AST Tree, Table, Node Graph, 12-Metric Stats, Multi-Language CodeGen), split/unified AST diffing, IndexedDB local history, and client-side hash-encoded share URLs.
  - **Out of scope:** Server-side payload persistence or remote transformation APIs (legacy `JsonLensController` in `server/acklet/` is documented in [[03-modules/backend-core]] but active DataLens executes 100% client-side).
- **Entry Point / URL:**
  - Canonical `TOOL_REGISTRY` slug: `datalens` (alias: `json-formatter`, route alias `data-lens`)
  - Subdomain: `https://datalens.acklet.com` (local: `datalens.localhost:4200`; portal routes `/datalens`, `/data-lens`, `/json-formatter`, `/tools/datalens`)

## 2. Advanced Information
- **Code Roots & Surface:**
  - `slug:` `datalens`
  - `surface:` `tools`
  - `execution_mode:` `browser`
  - `code_roots:` [`client/apps/tool-datalens/`](../../../client/apps/tool-datalens/src/main.ts), [`datalens.manifest.ts`](../../../client/packages/tool-registry/src/manifests/datalens.manifest.ts)
  - *Legacy note:* Older `client/src/tools/data-lens/` (`JsonLens*`) sources are superseded by the active standalone workspace app [`client/apps/tool-datalens/`](../../../client/apps/tool-datalens/src/data-lens.component.ts).

### Core Documentation Index
| Document | Description | Link |
| :--- | :--- | :--- |
| **Feature Audit Matrix** | Full verification audit across 52+ capabilities | [[02-features/data-lens/feature]] |
| **Multi-Format Workbench Guide** | YAML, XML, CSV, TOML, cURL, and bidirectional converters | [[02-features/data-lens/multi-format]] |
| **UI Reference & Design System** | Legacy `--jl-*` tokens vs Acklet Blue rules, typography, toolbars | [[02-features/data-lens/UI_REFERENCE]] |
| **Visual Semantics & Legend** | UI action hierarchy, status badges, and AST color mappings | [[02-features/data-lens/LEGEND]] |
| **Archived Description** | Original product spec merged into this document | [[08-archive/tools/data-lens/description]] |
| **Features Catalog** | Master catalog for all Acklet tools | [[00-index/features-moc]] |

### Architecture & Ingestion Pipeline
```text
+-----------------------------------+
|         Input Ingestion           |
|  Paste / Drop / Upload / Sample   |
+-----------------+-----------------+
                  |
                  v
+-----------------------------------+
|    Format Registry & Detection    |
|   JSON · YAML · XML · CSV · TOML  |
+-----------------+-----------------+
                  |
                  v
+-----------------------------------+
|     AST Parsing & Validation      |
|  (300ms Debounce / Web Workers)   |
+--------+-----------------+--------+
         |                 |
         v                 v
+-----------------------+  +-------------------------------+
|    Inspector Suite    |  |      Error Diagnostics        |
| • Code / Formatted    |  | • Line X · Column Y Pointer   |
| • Collapsible Tree    |  | • Code Context Snippet        |
| • Tabular Schema Grid |  | • 1-Click "Go to Error" Jump  |
| • Interactive Graph   |  | • Smart Auto-Repair Engine    |
| • 12-Metric Stats     |  +-------------------------------+
| • Multi-Lang CodeGen  |
| • Split/Unified Diff  |
+-----------------------+
```

### Detailed Component Breakdown
- **Document Editor (`DataLensEditorComponent`, formerly `JsonLensEditorComponent`):**
  - High-precision line number gutter synchronized with editor scroll, configurable word wrap, configurable font size (`11px`–`18px`), synchronized scroll toggle between input and formatted output, and 1-click **Go To Error** caret jump (`Line X · Column Y`).
  - Smart Repair non-destructively detects and fixes trailing commas, unquoted keys, and single-quoted strings with 1-click apply.
- **Inspector Suite (`DataLensInspectorComponent`, formerly `JsonLensInspectorComponent`):**
  - **Formatted View:** Syntax-highlighted output with live format switching (`JSON`, `Stringified JSON`, `YAML`, `XML`, `TOML`, `cURL`, `CSV`), word wrapping, and search highlights.
  - **Tree View:** Collapsible AST hierarchy with depth levels, property/array counters, recursive expand/collapse, live filtering, JSONPath querying (`$.users[*].name`), and right-click context menu (`Copy Value`, `Copy JSON`, `Copy JSONPath`, `Copy Key`).
  - **Table View:** Dynamic schema flattener converting object arrays into sortable, searchable columns with instant `CSV`, `HTML`, and `JSON` exports and lossy-conversion notices.
  - **Graph Visualizer:** Interactive hierarchical pan/zoom node canvas with recursive subtree expansion, row-level socket connections, JSONPath tracking, and `SVG`/`PNG` export.
  - **Stats Dashboard:** 12 metrics (Byte Size, Minified Size, Whitespace Overhead, Key Count, Array Count, Object Count, String/Number/Boolean/Null counts, Max Depth, Line Count) plus duplicate key detection.
  - **Code Generator:** Generates typed contracts for **TypeScript**, **Python** (TypedDict/Pydantic), **Go**, **Java**, **C#**, **Rust**, **Kotlin**, **Swift**, and **JSON Schema**.
- **Advanced Diffing Engine (`DataLensDiffComponent` & `DataLensDiffService`):**
  - Side-by-side split grid and unified inline diff with word-level character tokenization, structural AST diffing, and options (`Ignore Key Order`, `Ignore Array Order`, `Array Match Key`, `Case-Insensitive`, `Whitespace Tolerance`, `Numeric Tolerance`, `Mask Sensitive Data`).
- **Local History Drawer (`DataLensHistoryDrawerComponent` & `DataLensHistoryService`):**
  - IndexedDB snapshot persistence grouped chronologically (`Today`, `Yesterday`, `Older`) with auto-generated titles, byte sizes, format tags, real-time search, 1-click restore, and 1-click wipe.
- **Client-Side Share & Privacy:**
  - Zero server uploads; shared URLs encode compressed state in URL fragments with optional TTL metadata.

### Technical Stack & File Hierarchy
- **Application Root:** [`client/apps/tool-datalens/`](../../../client/apps/tool-datalens/src/main.ts)
- **Shared Layout & Registry:** [`@acklet/tool-shell`](../../../client/packages/tool-shell/src/index.ts) (`<ts-shell>`, `layout: 'fullBleed'`, Format/Compare center tabs in `ts-topbar`) and [`@acklet/tool-registry`](../../../client/packages/tool-registry/src/index.ts) (`DATALENS_MANIFEST`, `id: 'datalens'`)
- **Parsing Libraries:** `yaml` (v2), browser `DOMParser` (XML), custom CSV streaming parser, custom TOML tokenizer, off-thread `data-lens.worker.ts`.

```text
client/apps/tool-datalens/src/
├── main.ts                                      # Standalone bootstrap
├── styles.css                                   # Tailwind v4 & tool-shell tokens
├── app/
│   ├── app.component.ts                         # ts-shell root wrapper with tab sync
│   └── app.component.spec.ts
├── data-lens.component.{ts,html,css}            # Main workbench orchestrator & signals
├── components/
│   ├── icon.component.ts                        # ts-icon adapter
│   ├── data-lens-command-palette.component.ts   # Cmd/Ctrl+K command palette
│   ├── data-lens-diff.component.ts              # Split/unified diff visualizer
│   ├── data-lens-drag-overlay.component.ts      # Drop overlay
│   ├── data-lens-editor.component.ts            # Source editor with line gutter
│   ├── data-lens-error-panel.component.ts       # AST error & line-jump banner
│   ├── data-lens-feedback-modal.component.ts    # Feedback modal
│   ├── data-lens-history-drawer.component.ts    # IndexedDB history drawer
│   ├── data-lens-inspector.component.ts         # Code, Tree, Table, Graph, Stats, CodeGen
│   ├── data-lens-privacy-modal.component.ts     # Client-side privacy explainer
│   ├── data-lens-seo-footer.component.ts        # Technical guide footer
│   ├── data-lens-settings-drawer.component.ts   # Preferences drawer
│   ├── data-lens-share-modal.component.ts       # Client-side share modal
│   ├── data-lens-toast-container.component.ts   # Toast queue
│   ├── data-lens-toolbar.component.ts           # Level 2 format/transform bar
│   └── inspector-empty-state.component.ts       # Empty fallback states
└── services/
    ├── data-lens.service.ts                     # AST parser, formatters, stats, converters
    ├── data-lens.worker.ts                      # Off-thread Web Worker
    ├── data-lens-diff.service.ts                # Word/line/AST diff engine
    ├── data-lens-diff.service.spec.ts           # 29 unit tests
    ├── data-lens-history.service.ts             # IndexedDB snapshot manager
    ├── format-registry.service.ts               # Capability registry
    └── format-operations.service.ts             # Pipeline coordinator
```

### Keyboard Shortcuts
| Action | macOS | Windows / Linux |
| :--- | :--- | :--- |
| Format Payload | `Cmd + Enter` | `Ctrl + Enter` |
| Minify Payload | `Cmd + Shift + M` | `Ctrl + Shift + M` |
| Command Palette | `Cmd + K` | `Ctrl + K` |
| Search in Inspector | `Cmd + F` | `Ctrl + F` |
| Download Output | `Cmd + S` | `Ctrl + S` |
| Copy Output | `Cmd + Shift + C` | `Ctrl + Shift + C` |
| Toggle Fullscreen | `F11` / Custom | `F11` / Custom |
| Dismiss Modals & Drawers | `Esc` | `Esc` |

## 3. Goals
- Deliver zero-upload, sub-300ms AST parsing, inspection, diffing, and multi-format conversion in the browser.
- Support keyboard-first developer workflows (`Cmd/Ctrl+K`, `Cmd/Ctrl+Enter`, `Go to error`) with zero onboarding friction.
- Align visual styling cleanly with canonical Acklet Blue and Spartan UI shell tokens per [[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]].

## 4. What We Have Done
- `2026-10-12` — Migrated DataLens from legacy `client/src/tools/data-lens/` (`JsonLens*`) to standalone app `client/apps/tool-datalens/` integrated with `ts-shell` (`fullBleed`, topbar Format/Compare pill).
- `2026-10-20` — Shipped 6-format workbench (`JSON`, `YAML`, `XML`, `CSV`, `TOML`, `cURL`), 9-language CodeGen, Graph visualizer, AST diffing (`29` unit tests in `data-lens-diff.service.spec.ts`), and IndexedDB history.
- `2026-12-09` — Merged `08-archive/tools/data-lens/description.md` into `02-features/data-lens/README.md`, updated legacy `client/src/tools/data-lens/` links to `client/apps/tool-datalens/`, and aligned to Master Template.

## 5. What Remains
- Complete migration of any remaining `--jl-*` / `#2FA084` Teal accent CSS variables in `data-lens.component.css` to canonical `--ts-accent` / Acklet Blue (`#2563EB` / `#3B82F6`).
- Retire and remove dead `client/src/tools/data-lens/` directory once confirmed unused by legacy portal routes.

## 6. What We Need To Do
- Audit `data-lens.component.css` against [[03-modules/design-system]] and [[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]] to replace any leftover teal primary CTA styling.
- Add unit tests for `data-lens.worker.ts` and multi-format lossiness warnings (`JSON -> CSV`).

## 7. What Can We Enhance
- Add JSON Schema / TypeScript live validation diagnostics against user-supplied schemas.
- Add virtualized row rendering for 100k+ node AST trees and tables.

## 8. Future Plans
- Optional JQ / JMESPath expression evaluator in the Inspector query bar alongside JSONPath.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-09 | Merged `description.md` breakdown, fixed `client/` paths to `client/apps/tool-datalens/`, noted `--jl-*`/Teal vs `ADR-008`, applied Master Template | Docs vault restructuring (Stage B) | `docs/02-features/data-lens/*` | `git checkout -- docs/02-features/data-lens/` |
| 2026-10-12 | Extracted standalone `client/apps/tool-datalens/` with `ts-shell` integration | Subdomain isolation & shell alignment | `client/apps/tool-datalens/*` | Revert `tool-datalens` migration commits |
