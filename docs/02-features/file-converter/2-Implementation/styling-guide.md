---
title: "File Converter — Styling & Motion Guide"
type: feature
status: done
created: 2026-10-01
last_updated: 2026-12-09
owner: "tools-engineering"
related:
  - "[[00-index/features-moc]]"
  - "[[02-features/file-converter/README]]"
  - "[[02-features/file-converter/2-Implementation/component-tree]]"
  - "[[03-modules/design-system]]"
  - "[[03-modules/motion-system]]"
  - "[[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]]"
depends_on:
  - "[[02-features/file-converter/README]]"
  - "[[03-modules/design-system]]"
  - "[[03-modules/motion-system]]"
  - "[[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]]"
tags:
  - feature
  - file-converter
  - styling-guide
---

# File Converter — Styling & Motion Guide

Part of [[00-index/features-moc]] · Hub: [[02-features/file-converter/README]] · Dependencies: [[02-features/file-converter/README]] · [[03-modules/design-system]] · [[03-modules/motion-system]] · [[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]] · Design standard: [[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]] · Architecture: [[03-modules/design-system]]

## 1. Unified Accent & Dual-Theme Tokens

- **Canonical Accent**: Acklet Blue (`--tool-accent`: `#2563EB` light / `#3B82F6` dark, hue `221`) defined in [converter.config.ts](../../../../client/apps/tool-file-converter/src/converter.config.ts) and [tokens.css](../../../../client/packages/tool-shell/src/styles/tokens.css).
- **Surface Integrity**: Cards (`.studio-image-card`), headers (`.card-top-header`), thumbnail frames (`.card-thumb-frame`), and bodies (`.card-body`) share unified light (`#FFFFFF`) / dark (`#18181B`) surface backgrounds.
- **High-Contrast Dark & Light Rules**: Avoid static low-contrast colors; semantic CSS variables (`--bg-*`, `--text-*`, `--border-*`) and `:host-context([data-theme="dark"])` overrides maintain WCAG AA (`>= 4.5:1`) contrast across controls, pills, modals, and toasts.

---

## 2. Format Icon Palette & Inline SVG Rules

- **Lucide Icons**: `json` (`file-braces`, `#D97706`), `html` (`code-xml`, `#EA580C`), `yaml` (`file-sliders`, `#7C3AED`), `xlsx/csv/ods` (`file-spreadsheet`, `#10B981`), `odp` (`presentation`, `#F97316`), images (`image`, `#8B5CF6`).
- **Custom Inline Document, Presentation & Subtitle SVGs (`word`/`doc`/`docs`/`docx`, `pdf`, `txt`, `md`/`markdown`, `ppt`/`pptx`, `odt`, `rtf`, `epub`, `srt`, `vtt`)**:
  - Rendered via `activeMode() === 'inlineSvg'` (`fill="currentColor"`) inside [ts-icon.component.ts](../../../../client/packages/tool-shell/src/components/icon/ts-icon.component.ts) from [word.svg](../../../../client/packages/tool-shell/src/components/icons/word.svg), [pdf.svg](../../../../client/packages/tool-shell/src/components/icons/pdf.svg), [txt.svg](../../../../client/packages/tool-shell/src/components/icons/txt.svg), [markdown.svg](../../../../client/packages/tool-shell/src/components/icons/markdown.svg), [ppt.svg](../../../../client/packages/tool-shell/src/components/icons/ppt.svg), [odt.svg](../../../../client/packages/tool-shell/src/components/icons/odt.svg), [rtf.svg](../../../../client/packages/tool-shell/src/components/icons/rtf.svg), [epub.svg](../../../../client/packages/tool-shell/src/components/icons/epub.svg), [srt.svg](../../../../client/packages/tool-shell/src/components/icons/srt.svg), and [vtt.svg](../../../../client/packages/tool-shell/src/components/icons/vtt.svg).
  - Styled with semantic WCAG AA format colors and the unified Acklet Blue accent (`var(--tool-accent, #2563EB)`, `#93C5FD` on dark tint containers) across `.header-format-icon`, `.doc-icon-wrap`, `.file-icon-box`, `.modal-format-icon`, `.preview-header-icon`, and `.fallback-icon-wrap`.

---

## 3. Layout & Motion Choreography

- **Responsive Workspace Grid**: `repeat(4, minmax(0, 1fr))` on desktop, stepping cleanly to 3, 2, and 1 column across tablet/mobile breakpoints without card stretching.
- **Sticky Sidebar**: `100dvh`-bounded right panel matching Image Compressor workspace proportions, with `.opens-upward` smart positioning on lower target dropdowns.
- **Unified Motion Tokens** ([motion.css](../../../../client/packages/tool-shell/src/styles/motion.css)):
  - **Open**: `320ms cubic-bezier(0.2, 0.8, 0.2, 1)` across dropdowns, popovers, header tab switching, Customize modal, and Preview modal.
  - **Close**: `240ms cubic-bezier(0.4, 0, 0.2, 1)` reverse transition keeping DOM mounted until transition ends.
  - **Stagger**: `20ms` per item capped at 8 items.
  - **Reduced Motion**: `@media (prefers-reduced-motion: reduce)` sets `transform: none` and `80ms` opacity fade.

---

## 4. Editor-Style Preview Modal (Syntax Highlighting & Indentation)
- Implemented via [code-syntax-highlighter.ts](../../../../client/apps/tool-file-converter/src/utils/code-syntax-highlighter.ts) and `.preview-code-editor` in [converter.component.css](../../../../client/apps/tool-file-converter/src/converter.component.css).
- Renders syntax-highlighted rows without line numbers, preserved whitespace (`white-space: pre` by default, optional `Wrap` toggle, `Copy` button), and Light+ / Dark+ VS Code high-contrast token variables (`--ed-key`, `--ed-string`, `--ed-number`, `--ed-boolean`, `--ed-null`, `--ed-attr`, `--ed-keyword`, `--ed-type`, `--ed-comment`, `--ed-bracket-1..3`) for `yaml`/`yml`, `xml`, `json`, `geojson`, `csv`, `tsv`, `ics`, `vcf`, `srt`, `vtt`, and `txt`. Binary containers (`xlsx`, `ods`, `docx`, `odt`, `rtf`, `pptx`, `odp`, `epub`) use the download / Google Workspace fallback stage.

## 5. Post-Conversion Interactive Views & Action Strips (`ICS`, `VCF`, `GeoJSON`)
- Output card validation pill and contextual CTA (`.post-action-strip`, `.post-validation-pill`, `.card-post-action-btn` in [file-card.component.ts](../../../../client/apps/tool-file-converter/src/components/document-converter/file-card.component.ts)) and preview studio actions/layouts (`.preview-openin-direct`, `.post-stage-topbar`, `.post-feedback-banner`, `.post-record-card`, `.geojson-code-locations-shell`, `.geojson-inspector-panel` in [converter.component.css](../../../../client/apps/tool-file-converter/src/converter.component.css)) use Acklet Blue (`--tool-accent`) and dual-theme emerald/amber/red semantic tokens (`--bg-*`, Light `#FFFFFF`/`#F8FAFC`, Dark `#18181B`/`#27272A`).
- Branded Google actions use full-color custom icons ([google-calendar.svg](../../../../client/packages/tool-shell/src/components/icons/google-calendar.svg), [google-contacts.svg](../../../../client/packages/tool-shell/src/components/icons/google-contacts.svg), [google-maps.svg](../../../../client/packages/tool-shell/src/components/icons/google-maps.svg)) un-inverted in dark mode; GeoJSON preview displays syntax-highlighted Code alongside the Locations inspector (with dynamic `Open <Location> in Google Maps` and `Open in geojson.io` buttons) rather than map tiles.

---

## Related Documents
- [component-tree.md](component-tree.md) — UI structure
- [[03-modules/design-system]] — Platform design tokens
- [[03-modules/motion-system]] — Motion specification
