---
title: "Spike Report: Browser-Side PDF Password Unlock & Protect (AES-256)"
type: operations
status: done
created: 2026-12-08
last_updated: 2026-12-09
owner: "Acklet PDF Tools"
related:
  - "[[00-index/operations-moc]]"
  - "[[02-features/pdf-tools/README]]"
  - "[[04-decisions/ADR-005-pdf-password-qpdf-wasm]]"
  - "[[07-operations/third-party-notices-and-licenses]]"
depends_on:
  - "[[01-overview/tech-stack]]"
tags:
  - acklet
  - operations
  - spike
  - pdf
  - wasm
---

# Spike Report: Browser-Side PDF Password Unlock & Protect (AES-256)

## 1. Basic Information
- **Summary:** Technical spike benchmarking WASM PDF encryption/decryption libraries for browser-side ISO 32000-2 AES-256 Unlock and Protect without uploading user files.
- **Purpose:** Evaluates license, bundle size, Web Worker ergonomics, and AES-256 accuracy before adding new dependencies to [[01-overview/tech-stack]] ([client/package.json](../../../client/package.json)).
- **Scope:** SPIKE ONLY — not yet wired into [[02-features/pdf-tools/README]] Angular UI. Summarized for architecture sign-off in [[04-decisions/ADR-005-pdf-password-qpdf-wasm]].
- **Entry Point / URL:** [[00-index/operations-moc]] and executable PoC [pdf-password-poc.mjs](./pdf-password-poc.mjs).

## 2. Advanced Information

### 2.1 Candidate WASM Libraries Comparison
Measured from npm registry tarballs (`v24.18.0` Node.js, `gzip -c`, Apple Silicon macOS):

| Candidate | Version | License | Raw WASM + JS | Gzip Transfer | Cold Init | Web Worker Support | AES-256 Encrypt + Decrypt |
|---|---|---|---|---|---|---|---|
| **`@mssio/qpdf-wasm`** | `1.1.0` | **Apache-2.0** | `2.23 MB` + `~25 KB` | **`710.9 KB` + `~25 KB` (`~736 KB`)** | `~4.5 ms` | **Built-in pool** (`createQpdf({ workers: 1 })`) | **Yes** (`/V 5 /R 6`, typed `QpdfError('INVALID_PASSWORD')`) |
| **`@neslinesli93/qpdf-wasm`** | `0.3.1` | **ISC** (QPDF Apache-2.0) | `1.33 MB` + `43.4 KB` | **`459.2 KB` total** | `~8.8 ms` | Manual (`_proc_exit` tears down per call) | **Yes** (`callMain`, exit code `2` + stderr string) |
| **`@thinkthinksyn/pdfcpu-wasm`** | `0.2.0` | **Apache-2.0** | `20.23 MB` + `17.0 KB` | **`4.86 MB`** | Slow (`5–10x`) | Manual Go worker | **Yes** (heavy Go runtime memory) |
| **`mupdf` (`mupdf-wasm`)** | `1.28.6` | **AGPL-3.0-or-later** | `10.42 MB` + `103 KB` | `~4 MB` | Slow | Manual | **Rejected** (AGPL-3.0 copyleft blocker) |

*(Pure-TS `pdf-lib` has no native encryption; `@cantoo/pdf-lib` only implements legacy RC4-40/128 on a 26.3 MB package.)*

### 2.2 Proof-of-Concept Verification Results ([pdf-password-poc.mjs](./pdf-password-poc.mjs))
Executed against a valid `480 B` single-page PDF in an isolated scratch directory (keeping `client/package.json` clean):
1. **Encrypt (AES-256):** `@mssio/qpdf-wasm` produced a `1,062 B` PDF verified containing `/V 5` and `/R 6` in `45.8 ms`.
2. **Decrypt (Correct Password):** Restored exact `480 B` unencrypted PDF (`encryptedAfterDecrypt: false`) in `19.5 ms`.
3. **Wrong Password:** Throws typed `QpdfError` (`code: 'INVALID_PASSWORD'`, no crash or corrupted bytes).
4. **Owner-Password-Only PDF:** `api.info(...)` reports `encrypted: true`, and `api.decrypt(bytes, { password: '' })` unlocks restrictions cleanly without prompting the user.

### 2.3 Required UI States & Zero-Network Guarantee
- **Five UI States:** (1) User-Locked password prompt, (2) Wrong Password inline error (`INVALID_PASSWORD`), (3) Already Unlocked notice (`encrypted === false`), (4) Owner-Only transparent unlock, (5) Unsupported Encryption (`FAILED` / `INVALID_PDF`) explanation.
- **Zero-Network Execution:** WASM executes strictly in Emscripten `MEMFS` inside the Web Worker. Serve `qpdf.wasm` and `worker.js` from Acklet's own origin (`wasmUrl`), never from public CDNs—yielding `0` outbound requests on encrypt/decrypt/unlock actions.

## 3. Goals
- Identify a commercially safe (Apache-2.0/MIT/ISC), Web Worker-native WASM engine for AES-256 PDF Unlock & Protect under 1 MB gzip.

## 4. What We Have Done
- `2026-12-08` — Benchmarked 4 WASM packages and verified encrypt/decrypt/error/owner-only flows with `pdf-password-poc.mjs`.
- `2026-12-09` — Applied Master Template frontmatter and Sections 1..9, linked [[00-index/operations-moc]] and [[04-decisions/ADR-005-pdf-password-qpdf-wasm]], and fixed relative links.

## 5. What Remains
- Implement `core/pdf-crypto.ts` and the 5 UI states inside `client/apps/tool-pdf/` (`~2–3` engineering days).

## 6. What We Need To Do
- Configure lazy local `qpdf.wasm` + `worker.js` asset hosting in `tool-pdf` and verify Chrome DevTools Network tab (`0` third-party/upload calls).

## 7. What Can We Enhance
- Wire QPDF `--progress` streaming into `<ts-progress-bar>` for large documents.

## 8. Future Plans
- Archive or move spike output notes once `ADR-005` moves from `Proposed` to `Accepted` in production.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-08 | Completed `qpdf-wasm` AES-256 spike & PoC script | Item 5 PDF password protection spike | `docs/07-operations/spikes/pdf-password-spike-report.md`, `docs/07-operations/spikes/pdf-password-poc.mjs` | Delete spike files |
| 2026-12-09 | Applied Master Template (9 keys + Sections 1..9), fixed relative links & wikilinks | Phase 2/3 docs vault restructuring | `docs/07-operations/spikes/pdf-password-spike-report.md` | Revert via git history |
