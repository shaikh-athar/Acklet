# Item 5 Spike Report — Browser-Side PDF Password Unlock & Protect (AES-256)

**Status:** SPIKE ONLY — not wired into Angular UI, no new dependencies added to [client/package.json](../../client/package.json).  
**Proof-of-Concept Script:** [pdf-password-poc.mjs](./pdf-password-poc.mjs)  
**Related Tool Documentation:** [pdf-tools.md](../pdf-tools.md)

---

## 1. Candidate WASM Libraries Comparison

All measurements below were collected from npm registry tarballs (`v24.18.0` Node.js, gzip level default `gzip -c`, Apple Silicon macOS laptop).

| Candidate | Version | License | WASM + JS Size (Raw) | Size (Gzip Transfer) | Cold Load / Init Time | Web Worker Support | AES-256 Encrypt + Decrypt (User Password) |
|---|---|---|---|---|---|---|---|
| **`@mssio/qpdf-wasm`** | `1.1.0` | **Apache-2.0** | `qpdf.wasm` `2.23 MB` (`2,226,004 B`) + JS/worker wrapper `~25 KB` | `qpdf.wasm` **`710.9 KB` (`694 KiB`)** + JS `~25 KB` (`~736 KB` total) | `~4.5 ms` local compile (benchmarked) | **Built-in Web Worker pool** (`createQpdf({ workers: 1 })` auto-spawns `new Worker('./worker.js')` in browsers) | **Yes** — full ISO 32000-2 AES-256 (`/V 5 /R 6`), separate user & owner passwords, permission flags, typed `QpdfError('INVALID_PASSWORD')` |
| **`@neslinesli93/qpdf-wasm`** | `0.3.1` | **ISC** (QPDF Apache-2.0) | `qpdf.wasm` `1.33 MB` (`1,334,286 B`) + `qpdf.js` `43.4 KB` | `qpdf.wasm` **`442.6 KB` (`432 KiB`)** + `qpdf.js` `16.6 KB` (`459.2 KB` total) | `~8.8 ms` cold / `~23.9 ms` encrypt+reload | Supported, but manual (`worker.js` + fresh module instance per `callMain()` because `_proc_exit` tears down runtime) | **Yes** — CLI `callMain(['--encrypt', user, owner, '256', ...])` & `--decrypt`; errors returned as numeric exit code `2` + stderr string |
| **`@thinkthinksyn/pdfcpu-wasm`** | `0.2.0` | **Apache-2.0** | `pdfcpu.wasm` `20.23 MB` (`20,229,764 B`) + `wasm_exec.js` `17.0 KB` | `pdfcpu.wasm` **`4.86 MB`** | Noticeably slower (`~5–10x` larger WASM parse) | Manual Go Web Worker wrapper required | **Yes** — `encryptKeyLength: 256` supported, Go runtime memory overhead |
| **`mupdf` (`mupdf-wasm`)** | `1.28.6` | **AGPL-3.0-or-later** | `mupdf-wasm.wasm` `10.42 MB` (`10,416,688 B`) + `mupdf.js` `103 KB` | `~4 MB` gzip (`3.61 MB` Brotli) | Slow (`10.4 MB` binary download/compile) | Manual Web Worker setup | Partial / awkward for lossless structural re-encryption + **AGPL-3.0 copyleft incompatible** without commercial license |

*(Pure TypeScript libraries such as `pdf-lib` do not support PDF encryption natively; `@cantoo/pdf-lib` only implements legacy RC4-40/RC4-128 JS encryption on `26.3 MB` unpacked package, not AES-256.)*

---

## 2. Proof-of-Concept Verification Results

Executed against a valid single-page PDF (`sample.pdf`, `480 B`) using [pdf-password-poc.mjs](./pdf-password-poc.mjs) in an isolated scratch directory (`/Users/ayaz/.gemini/antigravity/brain/2a951101-71d0-49ff-a59b-6f5b079bc95c/scratch/qpdf-spike`) so `client/package.json` remains untouched:

1. **(a) Encrypt with user password (AES-256):**
   - `@mssio/qpdf-wasm`: Produced `1,062 B` PDF verified containing `/V 5` and `/R 6` (AES-256) in `45.8 ms`.
   - `@neslinesli93/qpdf-wasm`: Produced `1,062 B` PDF with `/V 5 /R 6` (`exitCode: 0`).
2. **(b) Decrypt with correct password:**
   - `@mssio/qpdf-wasm`: Decrypted cleanly back to `480 B` unencrypted PDF (`encryptedAfterDecrypt: false`) in `19.5 ms`.
3. **(c) Fail cleanly with wrong password:**
   - `@mssio/qpdf-wasm`: Throws `QpdfError` with `{ name: 'QpdfError', code: 'INVALID_PASSWORD', message: 'in.pdf: invalid password' }` — no crash, no corrupted output bytes.
   - `@neslinesli93/qpdf-wasm`: Exits with `exitCode: 2` and stderr `/enc.pdf: invalid password`.
4. **(d) Owner-password-only PDFs opening without a password:**
   - Encrypted with `userPassword: ''` and `ownerPassword: 'owner-only'`, `api.info(...)` reports `encrypted: true`, while `api.decrypt(bytes, { password: '' })` unlocks restrictions cleanly to a `480 B` unencrypted PDF (`encrypted: false`) **without prompting the user**.

---

## 3. User-Facing States to Design Next

Before wiring into **PDF Merge**, **PDF Split**, and dedicated **Unlock / Protect** workflows:

1. **Password Prompt (User-Locked PDF):**
   - Shown inline when uploading/opening a PDF that fails open-without-password check (`PasswordRequired` / `INVALID_PASSWORD` with empty password).
   - Includes password input (with visibility toggle), `"Unlock PDF"` action, and file name/size context.
2. **Wrong Password:**
   - Triggered when `QpdfError.code === 'INVALID_PASSWORD'` on submitted password.
   - Inline accessible error (`"Incorrect password. Try again."`) directly under input; keep input focused and preserve uploaded file bytes in memory.
3. **PDF Is Not Encrypted:**
   - Detected via `api.info(bytes)` (`encrypted === false`).
   - In Unlock workflow: inform user (`"This PDF is already unlocked — no password protection detected."`) with direct download / handoff to Merge, Split, or Compress.
   - In Merge/Split workspace: skip prompt immediately and proceed.
4. **PDF Needs an Owner Password Only (Permissions-Locked, No Open Password):**
   - Detected by trying `decrypt(bytes, { password: '' })` after `info().encrypted === true`.
   - Opens and processes transparently without interrupting the user with a password prompt. Show optional subtle info chip if permission restrictions were present (e.g. printing/copying restricted).
5. **Unsupported Encryption Type:**
   - E.g. public-key CMS certificate security, custom security handlers (`/V > 5` / non-Standard `/Filter`), or corrupted `/Encrypt` dictionaries where QPDF throws `FAILED` (non-`INVALID_PASSWORD`) or `INVALID_PDF`.
   - Display clear non-blocking explanation: `"This PDF uses an encryption method that isn't supported in the browser (for example certificate or proprietary DRM)."` with option to remove the file cleanly.

---

## 4. Recommendation & Estimated Effort

- **Recommended Library:** **`@mssio/qpdf-wasm` (`v1.1.0`, Apache-2.0)**
- **Why `@mssio/qpdf-wasm` over `@neslinesli93/qpdf-wasm`:**
  1. **Zero manual worker plumbing:** Built-in Web Worker pool keeps the Angular main thread responsive during large PDF AES-256 operations (`workers: 1`), whereas `@neslinesli93/qpdf-wasm` requires writing and maintaining a custom Emscripten worker bridge plus fresh WASM re-instantiation per CLI call.
  2. **Typed error classification out of the box:** `QpdfError.code === 'INVALID_PASSWORD' | 'INVALID_PDF' | 'FAILED' | 'TERMINATED'` maps cleanly to the 5 UI states above without brittle app-side stderr regexes.
  3. **Permissive license + acceptable lazy transfer size:** Apache-2.0 license fits Acklet cleanly, and `~736 KB` gzip is fetched **on-demand only** when a user invokes Protect/Unlock or uploads an encrypted PDF (zero impact on initial `tool-pdf` bundle size).
  4. **Up-to-date QPDF core + native `.encrypt()` / `.decrypt()` / `.info()` APIs + `--progress` streaming** compatible with Acklet's `<ts-progress-bar>`.
- **Estimated Implementation Effort:** **2–3 engineering days** total:
  - `0.5 day`: Bundle `qpdf.wasm` + `worker.js` as lazy local Angular assets in `tool-pdf/project.json`, wrap singleton lazy worker client + cleanup in `core/pdf-crypto.ts`.
  - `1 day`: Wire encrypted-PDF detection & Password Prompt / Owner-only unlock into existing upload validation + Merge/Split/Compress pipelines (replacing legacy RC4-128 fallback with AES-256).
  - `0.5–1 day`: Dedicated UI states (Protect toggle / Unlock prompt, wrong password recovery, unsupported encryption banner, CSP/offline Network verification) + automated Vitest & headless browser verification.

---

## 5. Browser Zero-Network Execution Confirmation

- **PDF bytes & passwords never leave the browser:** `@mssio/qpdf-wasm` writes input buffers strictly into Emscripten's in-memory virtual filesystem (`MEMFS`) inside the Web Worker thread; zero `fetch` / `XHR` / `WebSocket` calls are issued during `info()`, `encrypt()`, or `decrypt()`.
- **Asset hosting requirement for Network tab verification:** Configure Angular's build `assets` so `qpdf.wasm` (`2.23 MB` raw) and `worker.js` are served **from Acklet's own origin** (never from `unpkg`/`jsdelivr` CDN) and pass local same-origin `wasmUrl` to `createQpdf({ wasmUrl })`.
- **Expected DevTools Network Tab Result (once integrated):** Only the initial same-origin lazy asset fetch of `qpdf.wasm` (cached afterward / `200 from disk/memory cache`, offline-ready via Service Worker if enabled) — **0 third-party requests and 0 outbound requests on encrypt/decrypt/unlock actions.** *(Note: Since no encryption UI was built in this spike step per instructions, full Chrome DevTools Network tab capture will be executed during implementation upon approval.)*
