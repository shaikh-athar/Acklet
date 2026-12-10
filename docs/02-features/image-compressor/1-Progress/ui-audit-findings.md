---
title: "Image Compressor — UI & Content Audit Findings"
type: feature
status: done
created: 2026-10-15
last_updated: 2026-12-09
owner: "tools-engineering"
related:
  - "[[00-index/features-moc]]"
  - "[[02-features/image-compressor/README]]"
  - "[[02-features/image-compressor/responsive-ui]]"
  - "[[02-features/image-compressor/changelog]]"
  - "[[03-modules/design-system]]"
  - "[[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]]"
depends_on:
  - "[[02-features/image-compressor/README]]"
  - "[[03-modules/design-system]]"
  - "[[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]]"
tags:
  - feature
  - image-compressor
  - ui-audit
---

# Acklet Image Compressor — UI & Content Audit Findings & Resolution

Part of [[00-index/features-moc]] and [[02-features/image-compressor/README]]. Aligned with [[03-modules/design-system]] and [[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]].

This document tracks the UI & content simplification audit across all 7 application screen states (`Empty`, `Uploading`, `Analyzing`, `Ready`, `Compressing`, `Done`, `Error`) at both desktop (`1280×900`) and mobile (`375×812`) viewports.

> **Note**: Temporary visual verification `.png` screenshots captured during inspection were cleaned up from the repository (see [[02-features/image-compressor/changelog]]); this findings matrix retains the verified audit decisions and screen-state summary.

---

## 1. Audit Rules & Principles Applied

1. **Keep**: Only what the user must read or interact with to take the immediate next step (file name, size savings, actionable error recovery, primary action button).
2. **Shorten**: Replaced multi-sentence paragraphs and verbose labels with concise, plain sentences (under 12 words, sentence case).
3. **Progressive Disclosure**:
   - Only Format, Quality slider, and 3 Smart Presets visible initially in Settings.
   - Target file size, dimensions resizing, chroma subsampling, lossless WebP, responsive variants, and developer presets moved into an **"Advanced options"** accordion.
   - Secondary actions, session profiles, feedback, and audit reports moved into a compact **"More"** dropdown (later streamlined further in §34 of [[02-features/image-compressor/changelog]]).
   - Detailed image metrics (dimensions, quality score, format change, variants, metadata) moved into an expandable **"Details"** drawer on each card.
4. **Single Primary Action**: Exactly one filled primary button visible per screen state. All other actions rendered as outline, ghost, or secondary link buttons.
5. **No Technical Clutter / Jargon**: Removed or replaced technical jargon (SSIM, PSNR, chroma subsampling, bicubic, EXIF) in standard user flows.
6. **Mobile First**: Single column under 768px, sticky bottom sheet for the primary action button, zero horizontal scroll at 375px (see [[02-features/image-compressor/responsive-ui]]).

---

## 2. Complete Visible Controls & Content Audit Matrix

| Location | Original Content | Target User | Decision | Final Resolution & Implementation State |
|---|---|---|---|---|
| **Landing: Dropzone Title** | "Drop your images here, or browse" | User | Shorten | **Resolved**: Changed to `"Drop images here, or click to choose."` |
| **Landing: Dropzone Subtitle** | "Supports JPEG, PNG, WebP, AVIF, GIF, SVG, BMP, HEIC/HEIF • Up to 50 files • Max 50 MB per file" | User | Shorten | **Resolved**: Shortened to `"Up to 50 files, 50 MB each."` Format list moved to tooltip. |
| **Landing: Browse Button** | "Select Images from Device" | User | Shorten | **Resolved**: Renamed to `"Choose images"` (the only filled primary button on empty state). |
| **Landing: Privacy Note** | "100% Client-Side In-Browser Compression: Your images never leave your computer..." | User | Shorten | **Resolved**: Single reassuring helper line: `"Your images stay on your device."` |
| **Landing: Marketing Cards** | 4 multi-paragraph cards ("Smart Compression", "Batch Processing", "Zero Data Leaks", "Developer Presets") | Nobody (in-tool) | Remove | **Resolved**: Removed completely. Zero visual clutter before adding files. |
| **Flow Progress Indicator** | None (missing) | User | Add | **Resolved**: Added 3-step progress bar at top: `Add images` → `Choose settings` → `Download`. |
| **Header: Top Bar Title** | "Image Compressor" | User | Keep | **Resolved**: Clean header title with session counter pill. |
| **Header: Add Images Button** | "Add Images" | User | Keep (Secondary) | **Resolved**: Outline secondary button with `+` icon (`Choose more`). |
| **Header: Action Buttons** | "Profiles", "Feedback", "Report", "New Session" | Developer / Power User | Move to More | **Resolved**: Consolidated into compact `"More"` dropdown menu (and removed from Output header in §34). |
| **Header: Clear All Button** | "Remove All" | User | Keep (Secondary) | **Resolved**: Secondary ghost button; triggers plain confirmation modal: `"Remove X images? This can't be undone."` |
| **Toolbar: Bulk Actions** | "Compress Selected (X)", "Apply Global Settings", "Clear Completed", "Report" | Developer / User | Simplify | **Resolved**: Retained `"Compress selected"` and `"Remove selected"`. |
| **Filter Bar: Category Pills** | "All", "Photos", "Screenshots", "Graphics", "Logos", "Optimal" | Power User | Conditional | **Resolved**: Hidden for batches < 5 items; displayed as compact filter pills only when >= 5 items. |
| **Card: Primary Content** | Thumbnail, filename, 4 status badges, 5 action buttons | User | Simplify | **Resolved**: Card shows only: thumbnail, file name, original size → new size, savings %, and single primary action. |
| **Card: Dimensions & Format** | "1920 × 1080", "PNG → WebP", "Optimal" badge | User | Move to Details | **Resolved**: Moved inside collapsible `"Details"` drawer. |
| **Card: Quality Score (SSIM)** | "SSIM 0.985 (excellent)", "PSNR 42.1 dB" | Developer | Plain Language | **Resolved**: Replaced with intuitive `"Quality: 99/100"` score inside Details drawer with tooltip explanation. |
| **Card: Progress Indicator** | Multi-phase status text ("Decoding image stream...", "Applying Lanczos3 resize...", "Encoding WebP chunks...") | Developer | Shorten | **Resolved**: Single clean progress bar with exact percentage (`45%`); internal decode/resize/encode labels hidden from user view. |
| **Card: Error Feedback** | Raw exception strings (`FILE_SIZE_LIMIT_EXCEEDED: 54200000 > 52428800`) | User | Plain Language | **Resolved**: One clear sentence explaining the issue and one actionable recovery: `"This file is too large (max 50 MB). Try a smaller file."` |
| **Settings: Basic Controls** | 24 visible inputs, toggles, submenus, and selects | User | Progressive Disclosure | **Resolved**: Simplified to Format, Target/Quality controls, and Smart presets; advanced options collapsed. |
| **Settings: Target File Size** | "Target File Size Optimizer (KB / MB) with tolerance" | Power User | Move to Advanced / Unified Box | **Resolved**: Unified `.target-size-box` with real achievable candidates (`AchievableSizeDiscoveryService`). |
| **Settings: Resize Dimensions** | Width, height, aspect ratio lock, resize mode | Power User | Move to Advanced | **Resolved**: Moved to collapsed `"Advanced options"` accordion under `"Resize dimensions"`. |
| **Settings: Metadata Privacy** | "Metadata Privacy Policy: Remove / Strip GPS / Preserve" | User | Shorten | **Resolved**: Replaced with single plain switch under Advanced: `"Remove location info"` (on/off). |
| **Settings: Advanced Codecs** | Chroma subsampling, effort level, clean transparent pixels, lossless WebP | Developer | Move to Advanced | **Resolved**: Moved to collapsed `"Advanced options"` accordion with plain labels (`"Color detail: Sharp edges 4:4:4"`, `"Clean transparent pixels"`). |
| **Settings: Variants & Presets** | Multi-variant generators & developer preset cards | Developer | Move to Advanced | **Resolved**: Moved under `"Advanced options"` accordion. |
| **Summary Bar: Primary Action** | 4 primary-colored buttons fighting for attention | User | Single Action | **Resolved**: Exactly ONE primary filled button: `"Compress all"` (when ready) or `"Download"` / `"Download all"` pill (when done). |
| **Summary Bar: Technical Stats** | "Average SSIM 0.982 • PSNR 42 dB • Zero-PII Telemetry Active" | Developer | Remove / Tooltip | **Resolved**: Removed telemetry and raw math from main bar; moved comprehensive statistics into Audit Report modal. |
| **Mobile: Summary Bar** | Horizontal row overflowing viewport | Mobile User | Mobile First | **Resolved**: Rendered as a sticky bottom sheet with equal-width buttons and zero horizontal scrolling. |

---

## 3. Screen State Verification Summary

Verification checks were performed across both Desktop (`1280×900`) and Mobile (`375×812`) viewports:

| State | Primary Action on Screen | Jargon Present? | Status |
|---|---|---|---|
| **1. Empty** | `"Choose images"` | None | Verified |
| **2. Uploading** | Progress indicator | None | Verified |
| **3. Analyzing** | Progress indicator | None | Verified |
| **4. Ready** | `"Compress all"` | None | Verified |
| **5. Compressing** | Percentage progress bar | None | Verified |
| **6. Done** | `"Download"` / `"Download all"` | None | Verified |
| **7. Error** | `"Choose images"` / Recovery | None | Verified |

---

## 4. Key Improvements Summary

1. **Removed**:
   - 4 verbose marketing feature cards on empty landing page.
   - Developer telemetry badges and internal worker debug labels.
   - Internal pipeline stage names (`decoding`, `applying Lanczos3`, `encoding chunks`) on progress bars.
   - Decorative gradient borders, heavy shadows, and decorative rings.
2. **Moved to "Advanced options" (collapsed accordion)**:
   - Image resize controls (`Resize dimensions`).
   - Location info stripper (`Remove location info`).
   - Advanced codec options (`Color detail 4:4:4`, `Clean transparent pixels`, `Lossless WebP`).
   - Responsive variant generator (`320`, `640`, `1280`, `1920px`).
   - Developer optimization presets (`Website`, `Blog`, `E-commerce`, `Social`, `Thumbnail`, `Retina`).
3. **Updated Copy**:
   - `"Drop your images here, or browse"` → `"Drop images here, or click to choose."`
   - `"Select Images from Device"` → `"Choose images"`
   - `"100% Client-Side In-Browser Compression: Your images never leave your computer..."` → `"Your images stay on your device."`
   - `"Supports JPEG, PNG, WebP... Max 50 MB"` → `"Up to 50 files, 50 MB each."`
   - `"SSIM 0.985 (excellent)"` → `"Quality: 99/100"` (inside Details drawer)
   - Quality slider: `"Smaller file"` and `"Sharper image"`.
   - Completion banner: `"Done. Saved X images, Y% smaller."`
   - Confirmation modals: `"Remove X images? This can't be undone."`

---

## Related Documents
- [[02-features/image-compressor/README]] — Image Compressor hub
- [[02-features/image-compressor/architecture]] — Compression pipeline & `AchievableSizeDiscoveryService`
- [[02-features/image-compressor/responsive-ui]] — Multi-viewport layout rules
- [[02-features/image-compressor/changelog]] — Curated §24–34 history
- [[00-index/features-moc]] — Platform features catalog
