---
title: Resume ATS Checker — Feature Overview & Architecture
type: feature
status: done
created: 2026-12-26
last_updated: 2026-12-26
owner: "Acklet Platform Team"
related:
  - "[[00-index/features-moc]]"
  - "[[02-features/resume-checker/rubric]]"
  - "[[resume-builder/ats-rubric]]"
  - "[[resume-builder/ats-crosscheck]]"
  - "[[resume-builder/country-standards]]"
  - "[[03-modules/tool-shell-and-registry]]"
depends_on:
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[03-modules/design-system]]"
tags: [feature, resume-checker, ats, pdf, docx, browser-only]
---

# Resume ATS Checker

## 1. Basic Information
- **Summary:** Browser-only ATS resume analyzer (`tool-resume-checker`) that parses uploaded PDF or DOCX resumes (max 5 MB), runs deterministic checks using the exact same shared parser, 100-point rubric, stop-list, and synonym groups as Resume Builder (`@acklet/shared/resume`), and produces a free full report across three in-app routes (`/`, `/analyze`, `/report`).
- **Entry Point / URL:** `http://tools.localhost:4200/resume-checker` (legacy subdomain `http://resume-checker.localhost:4200` / `http://resume-checker.localhost:3000` redirects to `/resume-checker`).
- **Execution Mode:** `browser` — zero files stored on Acklet servers.

## 2. Advanced Information
- **Shared Core (`client/packages/shared/src/resume/`):**
  - `resume-parser.util.ts` — validates file type/size (`<= 5 MB`), magic bytes, password-protected PDFs/DOCX, scanned PDFs (no text layer), multi-column PDF/DOCX detection, tables/text boxes (`w:tbl`, `w:txbxContent`), link annotations/rels, date format consistency, pronouns, placeholders, and line-level coordinates.
  - `ats-analyzer.util.ts` — canonical `ATS_RUBRIC`, `STOP_WORDS`, `SYNONYM_GROUPS`, `extractJobKeywords`, `computeKeywordMatch`, and `analyzeResumeAts`.
  - `ats-checker.util.ts` — `CHECKER_RUBRIC` (`Content 45%`, `ATS Essentials 30%`, `Structure 15%`, `Job match 10%`), `evaluateUploadedResumeAts`, `missingItems`, `topImprovements` (top 5 by impact), and preview line links.
  - `country-rules.config.ts` — `COUNTRY_RULES` and `getCountryCheckerNotes` (US, UK, India, Germany, Japan) with primary source links.
- **App (`client/apps/tool-resume-checker/`):**
  - `src/app/app.component.ts` — wires `<ts-shell (filesDropped)="onShellFilesDropped($event)">` and `FileTransferService.consumePendingFiles()` so dragging a PDF or DOCX anywhere onto the window activates the universal Acklet drop screen (`.ts-universal-drag-overlay`) and stages the resume for review.
  - `src/pages/checker-input.component.ts` (`/`) — two-stage Input flow: Hero Landing (`<ts-tool-hero>` with editable `landing-config.json` rotating headlines & preset chips and `[showDropOverlay]="false"` to defer to `<ts-shell>`'s universal drop screen) transitioning after upload to progressive disclosure for Target Country & optional Job Description (`<ts-adaptive-dropdown>`, `<ts-error-banner>`, `tsDropZone`, `hlmBtn`).
  - `src/pages/checker-analyze.component.ts` (`/analyze`) — real sequential steps (`Reading your resume`, `Checking structure`, `Checking ATS essentials`, `Checking content`, conditional `Matching the job description`, `Preparing your report`) using `<ts-progress-bar>` with no fake delays and step-level retry.
  - `src/pages/checker-report.component.ts` (`/report`) — sticky left score gauge + 4 sub-score bars with weights, Top 5 Improvements, Missing section, Detailed Results with preview line jump links, Parsed Text / Original Preview toggle, Country Notes with source links, inline JD update, PDF report download, and copy summary.
  - `src/utils/checker-report-export.util.ts` — client-side `pdf-lib` report export and plain-text summary formatter.

## 3. Goals
- Keep ATS scoring deterministic, transparent, free (zero paywalls), and consistent with `tool-resume-builder`.

## 4. What We Have Done
- `2026-12-26` — Extracted shared resume parser, rubric, stop-list, synonyms, and country rules into `client/packages/shared/src/resume/` (`@acklet/shared/resume`) and re-exported cleanly from `tool-resume-builder`.
- `2026-12-26` — Built `tool-resume-checker` with all 3 screens (`/`, `/analyze`, `/report`), PDF/DOCX parsing, scanned/password error states, PDF report download, copy summary, and full i18n key parity across 26 locales.
- `2026-12-26` — Added `<ts-tool-hero>` landing with progressive Country/JD disclosure after file upload and wired universal `<ts-shell (filesDropped)>` drop-screen support across both `tool-resume-checker` and `tool-resume-builder` (with `<ts-file-dropzone>` auto-parsing in Resume Builder).
- `2026-12-26` — Verified deterministic score parity on 5 reference resumes against Resume Builder (`0–1` pt delta) and published [[02-features/resume-checker/rubric]].

## 5. What Remains
- Optional: add client-side Tesseract OCR opt-in for scanned PDFs in a future enhancement if requested.

## 6. What We Need To Do
- Keep `CHECKER_RUBRIC` and `ATS_RUBRIC` synchronized whenever new country rules or checks are added.

## 7. What Can We Enhance
- Add side-by-side comparison mode between two uploaded resume versions.

## 8. Future Plans
- Deep-link "Fix in Resume Builder" pre-loading `extractedData` directly into `tool-resume-builder` via `FileTransferService`.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-26 | Created `tool-resume-checker`, extracted `@acklet/shared/resume`, registered tool in registry/icons/routing/Caddyfile, and published rubric & feature docs | New Resume ATS Checker tool | `client/packages/shared/src/resume/**`, `client/apps/tool-resume-checker/**`, `client/apps/tool-resume-builder/src/**` (barrel re-exports), `client/packages/tool-registry/**`, `client/packages/shared/src/{tools.config,operations.config}.ts`, `client/src/**`, `client/public/assets/i18n/*.json`, `Caddyfile`, `docs/**` | Delete `client/apps/tool-resume-checker/`, restore `tool-resume-builder` files from `@acklet/shared/resume`, remove `resume-checker` registrations and docs |
