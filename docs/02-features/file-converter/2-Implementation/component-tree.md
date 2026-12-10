---
title: "File Converter — Component Tree & State Flow"
type: feature
status: done
created: 2026-10-01
last_updated: 2026-12-09
owner: "tools-engineering"
related:
  - "[[00-index/features-moc]]"
  - "[[02-features/file-converter/README]]"
  - "[[02-features/file-converter/2-Implementation/service-design]]"
  - "[[02-features/file-converter/2-Implementation/styling-guide]]"
  - "[[03-modules/tool-shell-and-registry]]"
depends_on:
  - "[[02-features/file-converter/README]]"
  - "[[03-modules/tool-shell-and-registry]]"
tags:
  - feature
  - file-converter
  - component-tree
---

# File Converter — Component Tree & State Flow

Part of [[00-index/features-moc]] · Hub: [[02-features/file-converter/README]] · Dependencies: [[02-features/file-converter/README]] · [[03-modules/tool-shell-and-registry]] · Design standard: [[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]] · Architecture: [[03-modules/design-system]]

## Frontend Component Hierarchy

```text
TsShellComponent (@acklet/tool-shell)
├── TsTopbarComponent
│   ├── Breadcrumb: Acklet / File Converter
│   ├── Tabs: Tool | About | How to use | FAQ | Related
│   ├── Scoped Navbar "Open in" (via TsNavbarOpenInService)
│   └── Share | Save | Theme Toggle
│
└── ConverterComponent (client/apps/tool-file-converter/src/converter.component.ts)
    ├── Toast Stack & Full-Viewport Drag Overlay
    │
    ├── [State: Empty] Landing Hero
    │   ├── RotatingHeadingComponent (5s crossfade headlines)
    │   ├── .hero-select-control-group (Select files pill + #file-source-vertical-menu)
    │   └── Popular Conversions Crossfade Stage (6 tested chips)
    │
    ├── [State: Workspace & Output] Two-Panel Studio
    │   ├── .stage-header-bar (Sticky frosted bar: heading + n/20 pill + Add Files + Clear / Output Download & Back)
    │   ├── FileListComponent (4-column responsive card grid)
    │   │   ├── FileCardComponent (app-file-card × N)
    │   │   │   ├── Header: <ts-icon [size]="14" /> + inline rename + hover/cancel remove
    │   │   │   ├── Thumb Frame: <ts-icon [size]="50" /> + format label (or image preview)
    │   │   │   └── Body: size, target, .custom-indicator-dot, Customize / Convert or Convert again / Save / Share
    │   │   └── "+ Add More" slot card
    │   │
    │   └── ConversionSettingsComponent (100dvh sticky right sidebar)
    │       ├── "Apply to all" custom Acklet dropdown (single source type)
    │       ├── Scrollable per-file rows (<ts-icon />, target dropdown + Recommended badge, smart upward open)
    │       └── Primary CTA ("Convert N files →") + 1-hour privacy notice
    │
    ├── CustomizeModalComponent (per-file target options, #empty-options-state when none apply)
    ├── In-App Preview Dialog (.inapp-preview-dialog)
    │   ├── Header: .preview-header-icon + .preview-format-tag + inline rename (.preview-rename-btn) + direct/dropdown Open in + Download split + Close
    │   └── Stage: PDF iframe | Image Blob | Sandboxed HTML | Markdown renderer | TXT viewer | .preview-doc-fallback
    └── Failure Popup Dialog (.inapp-failure-dialog, role="alertdialog")
```

---

## Key Signal & Service Coordination

- `files`: Angular signal tracking uploaded `FileJobItem` states (`queued`, `converting`, `ready`, `failed`, `cancelled`), `customOptions`, `sanitizedFileName`, `outputFileId`, and `outputSha256`.
- `previewingFile` / `selectedOutputFileId`: Drive modal state and sync active output file with `TsNavbarOpenInService` inside the topbar.
- `pruneApplicableCustomOptions`: Filters card `customOptions` whenever a target format changes so only applicable options stay active.

---

## Related Documents
- [service-design.md](service-design.md) — Frontend & backend services
- [styling-guide.md](styling-guide.md) — Theme, icon & layout styling
