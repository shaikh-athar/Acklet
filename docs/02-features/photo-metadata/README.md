---
title: "Photo Metadata Viewer & Remover"
type: feature
status: done
created: 2026-11-22
last_updated: 2026-12-09
owner: "acklet-tools"
related:
  - "[[00-index/features-moc]]"
  - "[[03-modules/responsive-design-system]]"
  - "[[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]]"
depends_on:
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[03-modules/design-system]]"
  - "[[03-modules/subdomain-routing]]"
  - "[[04-decisions/ADR-001-subdomain-routing-and-same-origin-audio]]"
tags:
  - acklet
  - feature
  - tool
  - photo-metadata
  - exif
  - privacy
---

# Photo Metadata Viewer & Remover

## 1. Basic Information
- **Summary:** 100% browser-based EXIF, XMP, IPTC, GPS, and comment metadata inspector and lossless metadata remover across 13+ raster/vector/RAW formats.
- **Purpose:** Helps users inspect hidden location/camera/software tags inside photos and strip them losslessly before sharing online without uploading images to any server.
- **Scope:**
  - **In scope (Phase 1):** Three-screen workflow (`Landing` → `Input / Review` → `Output`), upload validation up to 100 MB per file across JPEG, PNG, APNG, WebP, GIF, BMP, SVG, TIFF, AVIF, HEIC/HEIF, JXL, ICO/CUR, and Camera RAW (`DNG`, `CR2`, `CR3`, `NEF`, `ARW`, `RAF`, `ORF`, `RW2`, `PEF`, `SRW`), plain-language Overview + searchable All Tags (Raw) table, `Remove all metadata` vs `Remove location only`, `Keep color profile and orientation` toggle, independent second-reader verification (`metadata-verifier.ts`), and single/ZIP downloads.
  - **Out of scope:** Server-side RAW demosaicing or destructive pixel re-encoding for non-RAW containers.
- **Entry Point / URL:** Indexed in [[00-index/features-moc]]. Canonical `TOOL_REGISTRY` slug `photo-metadata` (aliases `photo-metadata-viewer`, `metadata-remover`, `exif-remover`), subdomain `https://photo-metadata.acklet.com` (`http://photo-metadata.localhost:4200`), manifest in [photo-metadata.manifest.ts](../../../client/packages/tool-registry/src/manifests/photo-metadata.manifest.ts).

## 2. Advanced Information
- **Code Roots & Surface:**
  - `slug:` `photo-metadata`
  - `surface:` `tools`
  - `execution_mode:` `browser`
  - `code_roots:` [client/apps/tool-photo-metadata/README.md](../../../client/apps/tool-photo-metadata/README.md), [photo-metadata.manifest.ts](../../../client/packages/tool-registry/src/manifests/photo-metadata.manifest.ts)
- **Architecture & Component Map:**
  - Hosted inside `<ts-shell>` from [[03-modules/tool-shell-and-registry]] and routed via [[03-modules/subdomain-routing]] per [[04-decisions/ADR-001-subdomain-routing-and-same-origin-audio]].
  - **Three-Screen Flow:**
    1. **Landing Screen:** `MetadataRotatingHeadingComponent`, split `+ Select files | ▾` CTA (`This device`, `Google Drive`, `Dropbox`, `Clipboard`), full-page drop overlay, and crossfading **Popular Tasks** chips (`hero-lines.config.ts`).
    2. **Input / Review Screen:** Multi-photo selector strip, 7-group plain-language **Overview** (`Location` with OpenStreetMap link, `Camera & Device`, `Date & Time`, `Exposure`, `Image Info`, `Software`, `Other`), `"No hidden data found"` empty state, searchable **All Tags (Raw)** table, and removal toggles.
    3. **Output Screen (`MetadataOutputComponent`):** Second-reader verification status, per-file chips (`EXIF`, `XMP`, `IPTC`, `GPS`), single (`[name]_clean.[ext]`) or ZIP (`acklet-clean-photos.zip`) download, `"Back to Review"`, and `"Start Over"`.
- **Interfaces, APIs & Data Model:**
  - Zero server endpoints; container-aware binary parsers/strippers handle JPEG (`APP1`/`APP13`/`COM`/`APPn`), PNG/APNG (`eXIf`/`tEXt`/`zTXt`/`iTXt`/`tIME` + CRC rebuild), WebP (`EXIF`/`XMP `), GIF (Comment/XMP), SVG (`<metadata>`/`<?xpacket?>`/editor attrs), TIFF IFDs, ISOBMFF (`Exif`/`XMP` in AVIF/HEIC/JXL without shifting `iloc`/`mdat`), and Camera RAW in-place wiping.
  - Preserves embedded ICC (`APP2 ICC_PROFILE`, PNG `iCCP`/`sRGB`/`gAMA`/`cHRM`, WebP `ICCP`) and minimal `Orientation` (`0x0112`) IFD0 when `Keep color profile and orientation` is enabled.
- **Dependencies & Licensing:** Pure TypeScript binary parsers/writers plus `jszip` (MIT/GPLv3 dual) for batch export; unit/pixel-parity tests use `@jsquash/jpeg`, `pngjs`, and `@jsquash/webp`.
- **Design System, Accessibility & Responsive Constraints:**
  - Implements [[03-modules/design-system]] and [[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]] dual-theme tokens and [[03-modules/responsive-design-system]] responsive layouts.
- **Security, Privacy & Performance:**
  - Magic-byte container verification before parsing; [metadata-verifier.ts](../../../client/apps/tool-photo-metadata/src/engine/metadata-verifier.ts) independently re-parses cleaned outputs and blocks download if any requested metadata family remains or container CRCs fail.
  - Verify locally:
    - `cd client && npm start`
    - `cd client && npx ng build tool-photo-metadata`
    - `npm --prefix client/apps/tool-photo-metadata test`

## 3. Goals
- Provide lossless, bit-verified metadata inspection and stripping across modern, legacy, and Camera RAW image formats entirely in browser memory.
- Surface hidden GPS coordinates clearly with actionable OpenStreetMap verification and one-click location-only or full-metadata removal.

## 4. What We Have Done
- `2026-11-22` — Shipped Phase 1 3-screen metadata viewer/remover supporting 13+ image/RAW containers, surgical GPS-only stripping, second-reader verification, and Vitest pixel-parity tests.
- `2026-12-09` — Migrated documentation to `02-features/photo-metadata/README.md` using the Master Template, Obsidian wikilinks, and fixed `../../../client/` paths.

## 5. What Remains
- Add dedicated Playwright E2E regression tests covering Camera RAW batch ZIP export and mobile review strip scrolling.

## 6. What We Need To Do
- Track new ISOBMFF/JXL container variants from smartphone cameras in `metadata-verifier.ts` unit fixtures.

## 7. What Can We Enhance
- Add side-by-side raw hex/tag diff inspection on the Output screen for advanced forensic users.

## 8. Future Plans
- Optional batch metadata preset templates (e.g., `"Keep copyright/author only"`).

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-09 | Migrated to Master Template, replaced legacy standalone architecture ref with [[03-modules/subdomain-routing]], fixed `../../../client/` links | Phase 2/3 vault migration & link hygiene | `docs/02-features/photo-metadata/README.md` | `git checkout -- docs/02-features/photo-metadata/README.md` |
