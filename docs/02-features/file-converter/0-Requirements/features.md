---
title: "File Converter — Feature Inventory"
type: feature
status: done
created: 2026-10-01
last_updated: 2026-12-09
owner: "tools-engineering"
related:
  - "[[00-index/features-moc]]"
  - "[[02-features/file-converter/README]]"
  - "[[02-features/file-converter/0-Requirements/requirements]]"
  - "[[02-features/file-converter/0-Requirements/format-matrix]]"
  - "[[02-features/file-converter/2-Implementation/component-tree]]"
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]]"
depends_on:
  - "[[02-features/file-converter/README]]"
  - "[[03-modules/tool-shell-and-registry]]"
tags:
  - feature
  - file-converter
  - features
---

# File Converter — Feature Inventory

Part of [[00-index/features-moc]] · Hub: [[02-features/file-converter/README]] · Dependencies: [[02-features/file-converter/README]] · [[03-modules/tool-shell-and-registry]] · Design standard: [[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]] · Architecture: [[03-modules/design-system]]

## 1. Landing Hero & Intake
- **Rotating Value Headlines**: `RotatingHeadingComponent` cycles 5 concise conversion value headlines every `5000ms` with pause-on-hover/focus and `prefers-reduced-motion` support.
- **Combined Select Control**: Pill control (`.hero-select-control-group`) pairing `Select files` file picker with a vertical source dropdown (`This device`, plus disabled `Coming soon` cloud/clipboard previews).
- **Popular Conversions Stage**: 6-chip crossfade strip showing tested conversion pairs (`PDF → Word`, `Word → PDF`, `Excel → CSV`, `PowerPoint → PDF`, `PDF → JPG`, `Markdown → PDF`).
- **Global Drag & Drop**: Full-viewport wrapper accepts dropped files anywhere with automatic drag state cleanup on drop, leave, or `Escape`.

---

## 2. Workspace, File Cards & Customization
- **Dynamic Stage Header**: Sticky frosted header (`.stage-header-bar`) showing contextual collection headings (`Documents to Convert`, `Subtitles to Convert`, `Files to Convert`, etc.), `n / 20` slot counter, `Add Files` menu, and `Clear`.
- **4-Column File Cards (`app-file-card`)**:
  - Top header with format icon, inline rename triggered by clicking either the filename directly or the pencil button (`PATCH /rename`), and hover close/cancel (`X`) button.
  - Center format glyph (`[size]="50"`) + uppercase format label (including inline SVGs for `srt` and `vtt` using Acklet Blue accent `#2563EB`) or image preview thumbnail.
  - Status footer with `.custom-indicator-dot`, customize button (`sliders-horizontal`), and per-card `Convert` CTA.
- **Conversion Settings Sidebar**: Sticky `100dvh` panel offering `Apply to all` (when uniform type), per-file format dropdowns with `Recommended` tags, smart upward positioning (`.opens-upward`), and batch `Convert N files →` CTA.
- **Customize Modal (`CustomizeModalComponent`)**:
  - Clean single-line segmented controls, checkboxes, and range inputs scoped strictly to the selected `{Source} → {Target}` pair.
  - Empty-parameter pairs display `#empty-options-state` with a single `Close` button.
  - Changing target formats automatically strips stale incompatible options via `pruneApplicableCustomOptions`.

---

## 3. Subtitle (`SRT` / `VTT`) Features
- **Automatic Cue Synthesis (`TxtConversionAdapter`)**: Converting `TXT → SRT` or `TXT → VTT` parses explicit timestamps (`00:00:01,000 --> 00:00:04,000`, `[00:00:01] text`) when present and automatically segments plain prose lines/sentences into sequential timed cues when no timestamps are supplied.
- **Custom Inline SVG Iconography**: User-supplied [srt.svg](../../../../client/packages/tool-shell/src/components/icons/srt.svg) (`viewBox="0 0 512 512"`) and [vtt.svg](../../../../client/packages/tool-shell/src/components/icons/vtt.svg) (`viewBox="0 0 64 64"`) render via `TS_ICON_MAP` (`inlineSvg`) across tiles, Preview header & fallback card, Conversion Settings rows, and Customize modal header in unified Acklet Blue accent.

---

## 4. Output Screen, Preview & Platform Integrations
- **Result Cards**: Individual cards offer `Convert again`, icon-only `Save` (downloads latest renamed filename), and `Share` (native share or clipboard), plus single-action `Choose another format` on failures.
- **Batch Split Download**: `Download` / `Download all` pill with Save menu (`Download to device`, `Download all as ZIP`, `Download each file`, `Google Drive`, `Copy to clipboard`).
- **In-App Preview Modal**:
  - Header format icon + `.preview-format-tag`, inline rename triggered by clicking either the preview filename or `.preview-rename-btn`, PDF page count, direct single-platform `Open in` button (or dropdown for multi-option formats), split `Download` + Save menu, and close (`X`).
  - Inline viewers for PDF (`<iframe>`), Images (`Blob`), HTML (`sandbox=""` iframe via `sanitizeHtmlForPreview`, preserving `<style>` and embedded `data:image/*` assets), Markdown (with table/blockquote/heading/inline-image support rendered natively in Acklet), TXT (first 200 KB with truncation notice), and styled `.preview-doc-fallback` cards for DOCX/ODT/RTF/XLSX/PPTX/SRT/VTT/EPUB/ZIP.
- **Scoped Navbar `Open in`**: Shared `TsNavbarOpenInService` surfaces active preview/selected output actions in `ts-topbar.component.ts` exclusively when using File Converter.

---

## Related Documents
- [requirements.md](requirements.md) — Core specifications
- [format-matrix.md](format-matrix.md) — Format capabilities
- [../2-Implementation/component-tree.md](../2-Implementation/component-tree.md) — Component architecture
