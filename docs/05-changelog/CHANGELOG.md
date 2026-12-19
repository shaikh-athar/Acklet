---
title: "Acklet System & Vault Changelog"
type: changelog # feature | module | decision | overview | operations | changelog
status: in-progress # planned | in-progress | done | deprecated
created: 2026-12-09
last_updated: 2026-12-20
owner: "vault-architect"
related:
  - "[[00-index/README]]"
  - "[[05-changelog/README]]"
  - "[[08-archive/migration-log]]"
depends_on:
  - "[[05-changelog/README]]"
tags:
  - acklet
  - changelog
---

# Acklet System & Vault Changelog

## 1. Basic Information
- **Summary:** Chronological log of major platform, feature, module, and documentation vault changes across Acklet.
- **Purpose:** Give engineers a quick, reversible record of what changed, why, which docs were updated, and how to revert.
- **Scope:** Follows the 6-column standard defined in [[05-changelog/README]] and linked from [[00-index/README]].

## 2. Advanced Information
### System & Vault Change Log

| YYYY-MM-DD | Feature/Module | What changed | Why (requirement) | Docs updated | Revert steps |
|---|---|---|---|---|---|
| 2026-12-20 | `background-remover`, `watermark-remover` | Made result stage transparent with image-bounded checkerboard, fixed Download hover text contrast & slider icon, added smooth eased progress bar, recognizable rainbow/hex color picker, 10 calm multicolor profile gradients (Canvas 2D + Java `LinearGradientPaint`), and removed `ms` badge & backdrop subtitle | User visual polish & UX fixes | [[02-features/background-remover/README]], [[02-features/watermark-remover/README]], [[05-changelog/CHANGELOG]] | Revert `tool-background-remover`, `tool-watermark-remover`, and `BgRemoverPipeline.java` edits |
| 2026-12-18 | `background-remover`, `watermark-remover`, `vision` | Switched both AI image tools to immediate server purge after browser IndexedDB caching, added client-side canvas recompositing for Background Remover, added 6-per-group cycling presets, transparent batch queues, size-only labels, and locked Input/Output panels to equal fixed height within `100dvh`; reduced backend fallback `retention-minutes` to `5` | Zero server retention + clean 100dvh workspace UI & 403 root-cause remediation | [[02-features/background-remover/README]], [[02-features/watermark-remover/README]], [[05-changelog/CHANGELOG]] | Revert `client/apps/tool-background-remover/`, `client/apps/tool-watermark-remover/`, `VisionProperties.java`, `application.yaml`, and manifests |
| 2026-12-17 | `background-remover`, `watermark-remover`, `vision` | Added standalone Background Remover (`com.code.acklet.bgremover`, `tool-background-remover`) and upgraded Watermark Remover (`com.code.acklet.wmremover`, `tool-watermark-remover`) with Java ONNX Runtime (`birefnet-lite.onnx`, `u2netp.onnx`, `lama.onnx`, `ppocr-det.onnx`), OpenCV alpha matting/crop inpainting/batch blend inversion, 3-page routed Angular UIs, and `tests/vision-benchmark/` | Implement standalone Background Remover and Watermark Remover tools with ML inference and benchmark suite | [[02-features/background-remover/README]], [[02-features/watermark-remover/README]], [[00-index/features-moc]], [[07-operations/third-party-notices-and-licenses]], [[05-changelog/CHANGELOG]] | Revert `server/acklet/src/.../{vision,bgremover,wmremover}`, `client/apps/tool-background-remover`, `client/apps/tool-watermark-remover`, `tests/vision-benchmark`, and manifest/route edits |
| 2026-12-09 | `audio-tools` / `@acklet/audio` | Implemented prioritized QA fixes across Audio Trimmer, Audio Converter, `@acklet/audio`, and `@acklet/tool-registry` (`handleProgress` recursion fix, `loudnorm,aresample` clamp, WASM worker recycle & retry, Cancel button, `trimSilence` PCM guard & duration, zero-crossing edge snap, accurate size estimator + mono hints, `resetSessionSettings()`, same-lossy warning, batch reorder, deep-link notices, `.m4r` upload, AIFF ID3v2, filename dot trim, 44px mobile targets, manifests) | Resolve QA findings `BUG-001`..`BUG-027` | [[02-features/audio-tools/README]], [[03-modules/audio-shared-lib]], [[05-changelog/CHANGELOG]] | `git checkout -- client/packages/audio client/apps/tool-audio-trimmer client/apps/tool-audio-converter client/packages/tool-registry/src/manifests/audio-*.manifest.ts` |
| 2026-12-09 | `meta` / `docs-change-tracking` | Added `.agents/rules/docs-change-tracking.md` and cross-linked it in `.agents/AGENTS.md` (previously had no dedicated docs/changelog enforcement rule) | Enforce same-task vault updates, append-only history, and safe revert tracking | [[00-index/README]], [[05-changelog/README]], [[05-changelog/CHANGELOG]] | Delete `.agents/rules/docs-change-tracking.md` and revert `.agents/AGENTS.md`, `docs/00-index/README.md`, and `docs/05-changelog/README.md` |
| 2026-12-09 | Vault / Platform | Consolidated 250 legacy paths (`docs/*.md` + `Acklet Vault/`) into 9-folder Obsidian vault at `docs/`, promoted `docs/.obsidian/`, purged 13 OS/Obsidian runtime artifacts, archived retired `airvault/` and superseded docs in `08-archive/`, created 5 MOCs, 8 ADRs, Master Template (`06-templates/master-template.md`), and `timezone-converter` spec, and repaired broken/non-portable links | Phase 1–2 documentation audit & restructuring (eliminate dual-root split, orphans, and stale paths) | [[00-index/README]], [[00-index/features-moc]], [[00-index/modules-moc]], [[00-index/decisions-moc]], [[00-index/operations-moc]], `01-overview/*`, `02-features/*`, `03-modules/*`, `04-decisions/*`, `05-changelog/*`, `06-templates/*`, `07-operations/*`, [[08-archive/migration-log]] | `git checkout -- docs/` and restore pre-migration layout from [[08-archive/migration-log]] |
| 2026-12-04 | `file-converter` | Completed Phase 12 conversion reliability, structured document generators, and Google Workspace Drive handoff updates | Phase 12 milestone & backend RabbitMQ/pure-Java pipeline hardening | [[02-features/file-converter/1-Progress/implementation-log]], [[02-features/file-converter/README]], [[03-modules/backend-file-converter-workers]] | Revert Phase 12 commits in `client/apps/tool-file-converter/`, `server/acklet/.../converter/`, and `backend/file-converter/` |
| 2026-11-29 | `image-compressor` | Completed Phase 1–4 WASM codecs (MozJPEG, libwebp, Oxipng), 8-step optimization, `AchievableSizeDiscoveryService`, TIFF transforms, and responsive UI overhaul | Client-side compression quality/size intelligence & GPLv3 compliance ([[04-decisions/ADR-003-encoder-licensing-and-pure-ts-codecs]]) | [[02-features/image-compressor/README]], [[02-features/image-compressor/architecture]], [[02-features/image-compressor/responsive-ui]], [[02-features/image-compressor/changelog]] | Revert `client/apps/tool-image-compressor/` commits and restore prior worker/UI state |
| 2026-11-18 | `design-system` / `tool-shell` | Unified all tools onto Acklet Blue + Spartan UI Helm (`@acklet/tool-shell`), harmonized UI parity across Image/File tools, and retired per-tool Cyan/Teal/Violet accents | Platform design system consistency & WCAG AA dual-theme contrast ([[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]]) | [[03-modules/design-system]], [[03-modules/tool-shell-and-registry]], [[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]] | Restore prior CSS tokens in `client/packages/tool-shell/src/styles/tokens.css` |
| 2026-11-15 | `subdomain-routing` / `online-clipboard` | Replaced `/tools/app/:id` sandbox with `<slug>.acklet.com` subdomains (same-origin portal exception for audio tools); redirected `/tools/app/airvault` to `/tools/clipboard` | Standalone tool isolation & retirement of AirVault in favor of Online Clipboard ([[04-decisions/ADR-001-subdomain-routing-and-same-origin-audio]], [[04-decisions/ADR-002-retire-airvault-to-online-clipboard]]) | [[03-modules/subdomain-routing]], [[02-features/online-clipboard/README]], [[04-decisions/ADR-001-subdomain-routing-and-same-origin-audio]], [[04-decisions/ADR-002-retire-airvault-to-online-clipboard]] | Restore `StandaloneToolSandboxComponent` routes in `client/src/app/app.routes.ts` and re-register tool in `TOOL_REGISTRY` |
| 2026-11-05 | `qr-generator` / `barcode-generator` | Added Temporary/Expiring Codes (`V58`/`V59`, `/api/v1/temp-codes`, `temporary-panel/`); removed Batch QR, Brand Tab, and Gradients from QR Generator (Oct 24–25) | Ephemeral QR/barcode sharing & scope simplification ([[04-decisions/ADR-006-qr-generator-scope-removal]]) | [[02-features/qr-generator/temporary-qr-codes]], [[02-features/barcode-generator/temporary-codes]], [[04-decisions/ADR-006-qr-generator-scope-removal]] | Revert `V58`/`V59` migrations & restore removed QR components from git history |

## 3. Goals
- Keep an accurate, readable audit trail of every significant change across Acklet code and docs.

## 4. What We Have Done
- `2026-12-09` — Initialized `05-changelog/CHANGELOG.md` with the Phase 1–2 vault migration entry and backfilled major historical milestones.
- `2026-12-09` — Logged creation and cross-linking of `.agents/rules/docs-change-tracking.md`.

## 5. What Remains
- Append new rows as Phase 3 feature/module updates or future PRs land.

## 6. What We Need To Do
- Require a row here whenever an ADR, Flyway migration, new tool, or architectural change is merged.

## 7. What Can We Enhance
- Add links to git tags/releases once tagged releases are adopted.

## 8. Future Plans
- Automate changelog row generation from structured PR metadata.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-09 | Created `05-changelog/CHANGELOG.md` and populated baseline entries | Phase 2 vault restructuring | `05-changelog/CHANGELOG.md` | Remove file if reverting vault structure |
| 2026-12-09 | Appended `docs-change-tracking` rule entry | Document `.agents/rules/docs-change-tracking.md` addition per vault policy | `05-changelog/CHANGELOG.md`, `05-changelog/README.md`, `00-index/README.md`, `.agents/AGENTS.md`, `.agents/rules/docs-change-tracking.md` | Revert `05-changelog/CHANGELOG.md` edit alongside `.agents/rules/docs-change-tracking.md` |
| 2026-12-17 | Added `background-remover` and `watermark-remover` ONNX/OpenCV release entry | Document new standalone image AI tools and model licensing | `docs/05-changelog/CHANGELOG.md` | Revert row in `docs/05-changelog/CHANGELOG.md` |
| 2026-12-18 | Logged UI/privacy/100dvh refinements & immediate server purge for Background Remover and Watermark Remover | Document post-review UX & retention updates | `docs/05-changelog/CHANGELOG.md`, feature READMEs | Revert `2026-12-18` row in `docs/05-changelog/CHANGELOG.md` |
| 2026-12-20 | Logged transparent output tab, Download hover fix, smooth progress, color picker, and calm profile gradients | Document visual polish & multi-stop gradient update | `docs/05-changelog/CHANGELOG.md`, feature READMEs | Revert `2026-12-20` row in `docs/05-changelog/CHANGELOG.md` |
