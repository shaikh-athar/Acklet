---
title: "File Converter — Testing & Verification Strategy"
type: feature
status: done
created: 2026-10-01
last_updated: 2026-12-09
owner: "tools-engineering"
related:
  - "[[00-index/features-moc]]"
  - "[[02-features/file-converter/README]]"
  - "[[02-features/file-converter/0-Requirements/format-matrix]]"
  - "[[02-features/file-converter/1-Progress/issues-and-fixes]]"
  - "[[07-operations/verification-guide]]"
depends_on:
  - "[[02-features/file-converter/README]]"
  - "[[07-operations/verification-guide]]"
tags:
  - feature
  - file-converter
  - testing-strategy
---

# File Converter — Testing & Verification Strategy

Part of [[00-index/features-moc]] · Hub: [[02-features/file-converter/README]] · Dependencies: [[02-features/file-converter/README]] · [[07-operations/verification-guide]] · Design standard: [[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]] · Architecture: [[03-modules/design-system]]

## 1. Frontend Tests (Vitest)

Run targeted File Converter suites inside `client/`:

```bash
cd client
npx vitest run \
  apps/tool-file-converter/src/converter.component.spec.ts \
  apps/tool-file-converter/src/converter.service.spec.ts \
  apps/tool-file-converter/src/components/document-converter/file-card.component.spec.ts
```

- **[converter.component.spec.ts](../../../../client/apps/tool-file-converter/src/converter.component.spec.ts)**: Tests registry/manifest identity, rename sync, `pruneApplicableCustomOptions`, Preview modal focus/keyboard/Markdown sanitization, direct single-platform `Open in Google Docs` (with Markdown returning `[]`), failure popup behavior, and `srt`/`vtt` `TS_ICON_MAP.svgPaths` + preview/settings/modal bindings.
- **[file-card.component.spec.ts](../../../../client/apps/tool-file-converter/src/components/document-converter/file-card.component.spec.ts)**: Tests icon resolution (`json`, `html`, `yaml`, `docx`, `srt`, `vtt`), accent classes, tile click vs inner action stopPropagation, and keyboard accessibility.
- **[converter.service.spec.ts](../../../../client/apps/tool-file-converter/src/converter.service.spec.ts)**: Tests capability fetching, target metadata mapping, and API service contracts.
- **[motion-token-timing.spec.ts](../../../../client/apps/tool-file-converter/src/motion-token-timing.spec.ts)**: Verifies `--ts-motion-*` open/close durations, reduced motion, and dropdown/modal keyframes.

---

## 2. Backend Tests (Spring Boot / JUnit)

Run inside `server/acklet/`:

```bash
export JAVA_HOME=/Users/ayaz/Library/Java/JavaVirtualMachines/corretto-21.0.12.1/Contents/Home
./mvnw test -Dtest=DocumentMatrixConversionIntegrationTest,CorpusConversionIntegrationTest,PlatformOpenIntegrationTest,BaseConversionWorkerTest
```

- **[DocumentMatrixConversionIntegrationTest.java](../../../../server/acklet/src/test/java/com/code/acklet/converter/DocumentMatrixConversionIntegrationTest.java)**: Validates all 39+ pure-Java document conversion pairs (`DOCX`/`ODT`/`RTF`/`TXT`/`MD`/`HTML`/`EPUB`, chart/image retention, `TXT -> SRT/VTT` timestamp & prose cue modes, `.doc` output rejection).
- **[CorpusConversionIntegrationTest.java](../../../../server/acklet/src/test/java/com/code/acklet/converter/CorpusConversionIntegrationTest.java)**: Validates error classification (`CORRUPTED_FILE`, `ENCRYPTED_FILE`, `NO_TABLE_FOUND`), ZIP bomb protection, and registry sync across all 222 pairs.
- **[PlatformOpenIntegrationTest.java](../../../../server/acklet/src/test/java/com/code/acklet/converter/platform/PlatformOpenIntegrationTest.java)**: Validates Google OAuth callbacks, AES-256-GCM Redis token storage, 7-day `ACKLET_FC_SESSION` refresh flow, and SHA-256 upload parity.
- **[BaseConversionWorkerTest.java](../../../../server/acklet/src/test/java/com/code/acklet/converter/queue/BaseConversionWorkerTest.java)**: Verifies `JobNotFoundException` & cancelled task ack handling without requeue loops.

---

## 3. Monorepo Verification Runner

- Production bundle build: `cd client && npx ng build tool-file-converter`
- Level B integrated verification: `node scripts/verify.mjs -B`

---

## Related Documents
- [../0-Requirements/format-matrix.md](../0-Requirements/format-matrix.md) — Verified pair matrix
- [../1-Progress/issues-and-fixes.md](../1-Progress/issues-and-fixes.md) — Regression fixes
