---
title: "ADR-005: Browser-Side PDF Password Unlock & AES-256 Protect via @mssio/qpdf-wasm"
type: decision
status: planned
created: 2026-12-08
last_updated: 2026-12-09
owner: "Acklet PDF Tools"
related:
  - "[[00-index/decisions-moc]]"
  - "[[04-decisions/README]]"
  - "[[02-features/pdf-tools/README]]"
  - "[[07-operations/spikes/pdf-password-spike-report]]"
depends_on:
  - "[[04-decisions/README]]"
  - "[[07-operations/spikes/pdf-password-spike-report]]"
tags:
  - acklet
  - decision
  - adr
  - pdf
  - wasm
---

# ADR-005: Browser-Side PDF Password Unlock & AES-256 Protect via @mssio/qpdf-wasm

## 1. Basic Information
- **Decision Status:** Proposed (spike verified in [[07-operations/spikes/pdf-password-spike-report]]; pending UI wiring; indexed in [[04-decisions/README]] and [[00-index/decisions-moc]]).
- **Context & Summary:** `pdf-lib` does not support native PDF encryption/decryption, and `@cantoo/pdf-lib` only provides legacy RC4-40/128 (not ISO 32000-2 AES-256). To support zero-network, browser-side PDF Unlock and Protect inside [[02-features/pdf-tools/README]], we benchmarked four WASM candidates (`@mssio/qpdf-wasm`, `@neslinesli93/qpdf-wasm`, `@thinkthinksyn/pdfcpu-wasm`, `mupdf`) and selected `@mssio/qpdf-wasm` (`v1.1.0`, Apache-2.0) for lazy Web Worker execution.
- **Scope:** `tools` (`client/apps/tool-pdf/` for `pdf-merge`, `pdf-split`, `pdf-compress`, plus future Protect/Unlock).

## 2. Advanced Information
- **Options Considered:**
  1. *Option A (Chosen — `@mssio/qpdf-wasm` `1.1.0`, Apache-2.0):* Built-in Web Worker pool (`createQpdf({ workers: 1 })`), full ISO 32000-2 AES-256 (`/V 5 /R 6`), typed `QpdfError('INVALID_PASSWORD')`, `~736 KB` gzip total (`qpdf.wasm` `710.9 KB` + JS `~25 KB`), and `~4.5 ms` local init. Loaded lazily on demand and hosted from Acklet's own origin (`wasmUrl`).
  2. *Option B (Rejected — `@neslinesli93/qpdf-wasm` `0.3.1`, ISC):* Smaller gzip (`459.2 KB`), but requires custom Emscripten worker plumbing and fresh runtime re-instantiation per CLI `callMain()` plus stderr string parsing for wrong passwords.
  3. *Option C (Rejected — `@thinkthinksyn/pdfcpu-wasm` `0.2.0` / `mupdf` `1.28.6`):* `pdfcpu-wasm` is `4.86 MB` gzip (`20.23 MB` raw) with slow Go WASM startup; `mupdf` is `AGPL-3.0-or-later` (incompatible copyleft license) and `~4 MB` gzip.
- **Consequences & Trade-offs:**
  - Zero PDF bytes or passwords leave the browser (WASM `MEMFS` inside Web Worker, zero CDN calls).
  - Initial `tool-pdf` bundle size stays unaffected because `qpdf.wasm` + `worker.js` are served as lazy same-origin assets only when an encrypted PDF or Protect/Unlock action is triggered.
  - Requires designing 5 explicit UI states (User-Locked prompt, Wrong Password error, Not Encrypted notice, Owner-Password-Only transparent unlock, Unsupported Encryption banner).
- **Code & Config Affected:**
  - [docs/07-operations/spikes/pdf-password-poc.mjs](../07-operations/spikes/pdf-password-poc.mjs)
  - Future wiring in [client/apps/tool-pdf/](../../client/apps/tool-pdf/) and [client/package.json](../../client/package.json) (untouched during spike).

## 3. Goals
- Enable ISO 32000-2 AES-256 PDF encryption/decryption 100% client-side with zero network transmission and Apache-2.0 licensing compliance.

## 4. What We Have Done
- `2026-12-08` — Executed isolated PoC (`pdf-password-poc.mjs`) verifying AES-256 encrypt (`/V 5 /R 6`), decrypt, `INVALID_PASSWORD` error handling, and owner-only password transparent unlock ([[07-operations/spikes/pdf-password-spike-report]]).
- `2026-12-09` — Formalized spike recommendation as `ADR-005`.

## 5. What Remains
- Wire `@mssio/qpdf-wasm` into `client/package.json` and `tool-pdf` Angular assets, implement `core/pdf-crypto.ts`, and build the 5 UI states.

## 6. What We Need To Do
- Schedule implementation (~2–3 engineering days) and verify `0` external network requests in Chrome DevTools during encrypt/decrypt flows.

## 7. What Can We Enhance
- Stream `--progress` events from `qpdf-wasm` into `<ts-progress-bar>` for large multi-hundred-page PDFs.

## 8. Future Plans
- Promote `ADR-005` status to `Accepted` / `done` once `tool-pdf` integration and Vitest/E2E verification merge.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-09 | Created `ADR-005` summarizing `qpdf-wasm` spike decision | Phase 2/3 architecture decision log | `docs/04-decisions/ADR-005-pdf-password-qpdf-wasm.md` | Keep spike report only without adding `@mssio/qpdf-wasm` |
