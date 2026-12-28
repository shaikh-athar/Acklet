---
title: "Features Map of Content (MOC)"
type: overview # feature | module | decision | overview | operations | changelog
status: done # planned | in-progress | done | deprecated
created: 2026-12-09
last_updated: 2026-12-23
owner: "vault-architect"
related:
  - "[[00-index/README]]"
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[03-modules/subdomain-routing]]"
  - "[[06-templates/tool-structure-guide]]"
depends_on:
  - "[[00-index/README]]"
tags:
  - acklet
  - moc
  - features
  - tools
---

# Features Map of Content (MOC)

## 1. Basic Information
- **Summary:** Authoritative index of all **19 feature documentation folders** under `02-features/`, covering all **24 live `TOOL_REGISTRY` / `TOOLS_CONFIG` entries** in Acklet.
- **Purpose:** Replace the outdated `Acklet Vault/Acklet/Tools/README.md` index (which listed only 9 tools including retired AirVault) with a complete map grounded in the live codebase.
- **Scope:** Every active tool in `client/apps/tool-*` and `client/packages/tool-registry/`. Returned to [[00-index/README]] for platform navigation.

## 2. Advanced Information
### 2.1 Live Tool Catalog (17 Feature Folders / 23 Live Tools)

| Tool / Suite | Registry `id` (`aliases`) | Subdomain / Origin | Angular App | Execution Mode | Primary Doc & Key Specs |
|---|---|---|---|---|---|
| **Audio Tools** | `audio-converter`, `audio-trimmer` (`trim-audio`) | Same-origin portal (`/<slug>`) | `tool-audio-converter`, `tool-audio-trimmer` | `browser` | [[02-features/audio-tools/README]] |
| **Background Remover** | `background-remover` (`remove-bg`) | `tools.acklet.com/background-remover` | `tool-background-remover` | `cloud` | [[02-features/background-remover/README]] |
| **Barcode Generator** | `barcode` (`barcode-generator`) | `barcode.acklet.com` | `tool-barcode-generator` | `hybrid` | [[02-features/barcode-generator/README]], [[02-features/barcode-generator/spec]], [[02-features/barcode-generator/bulk-spec]], [[02-features/barcode-generator/temporary-codes]], [[02-features/barcode-generator/responsive-architecture]], [[02-features/barcode-generator/changelog]] |
| **Color Studio** | `colorstudio` (`color-studio`) | `colorstudio.acklet.com` | `tool-color-studio` | `browser` | [[02-features/color-studio/README]] |
| **DataLens** | `datalens` (`json-formatter`, `data-lens`) | `datalens.acklet.com` | `tool-datalens` | `browser` | [[02-features/data-lens/README]], [[02-features/data-lens/feature]], [[02-features/data-lens/multi-format]], [[02-features/data-lens/UI_REFERENCE]], [[02-features/data-lens/LEGEND]] |
| **Device Studio** | `devicestudio` (`device-studio`) | `devicestudio.acklet.com` | `tool-device-studio` | `browser` | [[02-features/device-studio/README]] |
| **File Converter** | `file-converter` (`converter`, `document-converter`) | `file-converter.acklet.com` | `tool-file-converter` | `cloud` / `hybrid` | [[02-features/file-converter/README]], [[02-features/file-converter/0-Requirements/format-matrix]], [[02-features/file-converter/2-Implementation/service-design]] |
| **GIF Maker** | `gif-maker` (`video-to-gif`, `mp4-to-gif`) | `tools.acklet.com/gif-maker` | `tool-video-trimmer` | `browser` | [[02-features/gif-maker/README]] |
| **Image Compressor** | `image-compressor` (`imagecompressor`, `img-compressor`) | `imagecompressor.acklet.com` | `tool-image-compressor` | `browser` | [[02-features/image-compressor/README]], [[02-features/image-compressor/architecture]], [[02-features/image-compressor/responsive-ui]], [[02-features/image-compressor/changelog]], [[02-features/image-compressor/1-Progress/ui-audit-findings]], [[02-features/image-compressor/3-Reference/benchmarks]] |
| **Image Converter** | `image-converter` (`img-converter`) | `image-converter.acklet.com` | `tool-file-converter` | `hybrid` | [[02-features/image-converter/README]] |
| **Online Clipboard** | `clipboard` | `clipboard.acklet.com` | `tool-online-clipboard` | `hybrid` | [[02-features/online-clipboard/README]], [[02-features/online-clipboard/0-Requirements/api-contract]], [[02-features/online-clipboard/2-Implementation/service-design]] |
| **Passport Photo Resizer** | `passport-photo` (`passport`, `passport-resizer`) | `passport-photo.acklet.com` | `tool-passport-photo` | `browser` | [[02-features/passport-photo/README]] |
| **PDF Tools** | `pdf-merge`, `pdf-split`, `pdf-compress`, `pdf-organize`, `pdf-crop` | `<slug>.acklet.com` | `tool-pdf` | `browser` | [[02-features/pdf-tools/README]] |
| **Photo Metadata** | `photo-metadata` (`photo-metadata-viewer`, `metadata-remover`, `exif-remover`) | `photo-metadata.acklet.com` | `tool-photo-metadata` | `browser` | [[02-features/photo-metadata/README]] |
| **QR Generator** | `qr` (`qr-generator`) | `qr.acklet.com` | `tool-qr-generator` | `hybrid` | [[02-features/qr-generator/README]], [[02-features/qr-generator/description]], [[02-features/qr-generator/feature]], [[02-features/qr-generator/UI_REFERENCE]], [[02-features/qr-generator/LEGEND]], [[02-features/qr-generator/temporary-qr-codes]] |
| **Temp Email** | `temp-email` (`temp-mail`, `mail`, `tempmail`) | `temp-email.acklet.com` | `tool-temp-email` | `browser` | [[02-features/temp-email/README]], [[02-features/temp-email/2-Implementation/service-design]] |
| **Time Zone Converter** | `timezone-converter` (`timezone`, `tz`) | `timezone-converter.acklet.com` | `tool-timezone-converter` | `browser` | [[02-features/timezone-converter/README]] |
| **Translate Files** | `translate-files` (`file-translator`) | `tools.acklet.com/translate-files` (`translate-files.*` -> 301) | `tool-translate-files` | `cloud` | [[02-features/translate-files/README]], [[02-features/translate-files/merge-report]] |
| **URL Shortener** | `urlshortener` (`short`) | `urlshortener.acklet.com` | `tool-urlshortener` | `hybrid` | [[02-features/url-shortener/README]], [[02-features/url-shortener/dev-notes]], [[02-features/url-shortener/2-Implementation/service-design]] |
| **Video Editor** | `video-trimmer` (`trim-video`, `video-editor`) | `tools.acklet.com/video-trimmer` | `tool-video-trimmer` | `browser` | [[02-features/video-trimmer/README]] |
| **Watermark Remover** | `watermark-remover` (`watermark`) | `tools.acklet.com/watermark-remover` | `tool-watermark-remover` | `cloud` | [[02-features/watermark-remover/README]] |

### 2.2 Retired Tool Note
- **AirVault** (`/airvault`, `/tools/app/airvault`) was removed from code, routes, navigation, and configuration (superseded by [[02-features/online-clipboard/README]]; historical Flyway migrations `V31`–`V50` remain dormant on disk for database history preservation per [[04-decisions/ADR-002-retire-airvault-to-online-clipboard]] and [[08-archive/README]]).

## 3. Goals
- Ensure every active tool in `TOOL_REGISTRY` has an up-to-date Master Template `README.md` hub reachable in one click from this MOC.

## 4. What We Have Done
- `2026-12-09` — Indexed all 17 active feature folders (including previously unvaulted root tools and newly added `timezone-converter`).
- `2026-12-17` — Added `translate-files` (`tool-translate-files`, `[[02-features/translate-files/README]]`) to the live tool catalog.
- `2026-12-20` — Merged `origin/develop` into `tools/Watermark&BGRemover`: standardized `tools.acklet.com/<slug>` URLs, added `background-remover` + `watermark-remover`, and removed AirVault runtime code/config/tests while preserving Flyway history `V31`–`V50`.
- `2026-12-24` — Separated **Video Editor** (`video-trimmer`) and **GIF Maker** (`gif-maker`, `[[02-features/gif-maker/README]]`) into two Tools Hub entries.
- `2026-12-23` — Added `video-trimmer` (`tool-video-trimmer`, `[[02-features/video-trimmer/README]]`) to the live tool catalog.

## 5. What Remains
- Keep sub-file links and registry aliases aligned as new tools or sub-features ship.

## 6. What We Need To Do
- Audit new `client/apps/tool-*` additions against this MOC and [[06-templates/tool-structure-guide]].

## 7. What Can We Enhance
- Auto-generate or lint this table against `client/packages/tool-registry/src/tools.manifest.ts`.

## 8. Future Plans
- Add Phase 2/3 status indicators per tool once multi-phase roadmaps resume.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-24 | Split Video Editor (`video-trimmer`) and GIF Maker (`gif-maker`) in catalog | Separate tools & landing pages | `docs/00-index/features-moc.md` | Merge rows back into `video-trimmer` |
| 2026-12-23 | Added Video Trimmer & GIF Maker (`video-trimmer`) entry | New `tool-video-trimmer` feature | `docs/00-index/features-moc.md` | Remove `video-trimmer` row from table |
| 2026-12-20 | Updated Translate Files entry to `tools.acklet.com/translate-files` and linked merge report after `origin/develop` merge + AirVault code removal | Post-merge platform alignment | `00-index/features-moc.md` | Restore `translate-files.acklet.com` row |
| 2026-12-17 | Added Translate Files to Features MOC | New `tool-translate-files` feature | `00-index/features-moc.md` | Remove `translate-files` row from table |
| 2026-12-09 | Created unified Features MOC covering all 20 live tools | Phase 2 vault restructuring | `00-index/features-moc.md` | Restore `08-archive/platform/legacy-tools-readme.md` |
| 2026-12-20 | Updated catalog count (`23` live tools), `tools.acklet.com` origins for Background/Watermark Remover, and full AirVault code removal note | Post-merge platform synchronization | `docs/00-index/features-moc.md` | Revert `features-moc.md` row and counts |
