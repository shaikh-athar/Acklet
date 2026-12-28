---
title: "File Converter — Reference & FAQs"
type: feature
status: done
created: 2026-10-01
last_updated: 2026-12-09
owner: "tools-engineering"
related:
  - "[[00-index/features-moc]]"
  - "[[02-features/file-converter/README]]"
  - "[[02-features/file-converter/3-Reference/links]]"
  - "[[02-features/file-converter/0-Requirements/format-matrix]]"
  - "[[07-operations/google-workspace-integration]]"
depends_on:
  - "[[02-features/file-converter/README]]"
tags:
  - feature
  - file-converter
  - faq
---

# File Converter — Reference & FAQs

Part of [[00-index/features-moc]] · Hub: [[02-features/file-converter/README]] · Dependencies: [[02-features/file-converter/README]] · Design standard: [[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]] · Architecture: [[03-modules/design-system]]

## Frequently Asked Questions

### 1. Where are files processed, and how long are converted files kept?
Simple image/text transformations (`PNG`, `JPG`, `WebP`, `SVG`, `AVIF`, `SRT ↔ VTT`, `VCF ↔ CSV`) run locally in your browser. Complex document, PDF, spreadsheet, presentation, and subtitle-from-text conversions run on Acklet's temporary conversion queue and are automatically deleted after **1 hour** (`jobTtlMinutes=60`).

### 2. Why is `.doc` only accepted as an input format and not an output format?
Binary `.doc` is a legacy Word 97–2003 format that drops modern styling and embedded images inconsistently. File Converter reads `.doc` files accurately via `BinaryDocReader` and outputs `.docx` (plus `PDF`, `ODT`, `RTF`, `HTML`, `MD`, `TXT`) to preserve layout, tables, charts, and embedded images.

### 3. Can I convert a plain `.txt` file into `.srt` or `.vtt` subtitles without manual timestamps?
Yes. If your `.txt` file already includes timecodes (`00:00:01,000 --> 00:00:04,000` or `[00:00:01] text`), `TxtConversionAdapter` preserves them cleanly; otherwise it automatically segments plain prose lines/sentences into sequential timed cues for both `.srt` and `.vtt`. Only empty files are rejected.

### 4. Does renaming a file in the card or Preview modal update downloaded files?
Yes. Renaming in either the file card header or the Preview modal header updates your display name via `PATCH /rename` and passes the latest filename to single downloads, batch ZIP exports, and Google Drive / Google Workspace uploads.

### 5. How does `Open in Google Docs / Sheets / Slides` work?
With your explicit consent (cached for 7 days via `ACKLET_FC_SESSION`), compatible converted files upload directly into an `Acklet` folder in your Google Drive and open in Docs/Sheets/Slides. Markdown (`MD`) files already render natively in Acklet's Preview modal without sending users to external platforms. When only one platform applies, the Preview header renders a single direct button instead of a dropdown menu.

### 6. Why do PDF conversions sometimes display a layout notice?
Converting fixed-page PDF documents into flow-based formats (`DOCX`, `XLSX`, `ODT`, `RTF`) may cause multi-column text or complex vector shapes to reflow. File Converter keeps the workspace clean by showing a subtle inline `?` help guide explaining what may differ.

---

## Related Documents
- [[02-features/file-converter/README]] — Tool Overview
- [links.md](links.md) — Reference links
- [../0-Requirements/format-matrix.md](../0-Requirements/format-matrix.md) — Format capabilities
