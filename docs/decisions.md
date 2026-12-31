---
title: "Online Compiler — Architecture & Scope Decisions"
type: decision
status: active
created: 2026-12-31
last_updated: 2026-12-31
owner: "Acklet Platform Engineering"
related:
  - "[[02-features/online-compiler/README]]"
  - "[[05-changelog/CHANGELOG]]"
---

# Online Compiler — Architecture & Scope Decisions

Every decision made autonomously during the end-to-end Online Compiler implementation is recorded here with its rationale.

## D1. Single Source of Truth for Languages
- **Decision:** Keep all runnable languages in `client/apps/tool-compiler/src/config/language-registry.ts` (`LANGUAGE_REGISTRY`) and store additional reference/framework/database catalog items in `EXTRA_PICKER_ITEMS` inside the same file.
- **Reason:** Prevents duplicated lists across the sidebar, language picker, starter code, stdin detection, package manager mapping, and runner routing while preserving the clean invariant that every `status: 'active'` entry actually executes end-to-end.

## D2. Honest `coming_soon` Status for Uninstalled Runtimes & Preview/DB Containers
- **Decision:** Only mark a language `active` when a real verified runner executes it on this machine (`arm64`). Keep unpulled compilers (Swift, Haskell, Elixir, COBOL, C#, PHP, Ruby, etc.), full web-framework preview servers (Spring Boot, FastAPI, Django, Next.js, Rails, etc.), and ephemeral DB containers (MySQL, PostgreSQL, MongoDB, Redis, Cassandra, SQL Server, Oracle, Db2) visibly listed as `coming_soon` and disabled in the picker.
- **Reason:** Avoids pulling >20 GB of unrequested images, avoids claiming broken/fake runners as active, and keeps the sandbox security posture strict (`--network none`, `--read-only`, `--cap-drop ALL`, non-root).

## D3. Activating Bash/sh, AWK, and Node.js via Existing Local Docker Images
- **Decision:** Add `bash` (POSIX `sh`), `awk`, and `nodejs` (`node:20-alpine`) as real active server runners using the already-pulled `python:3.12-alpine` (`79.7MB`, arm64) and `node:20-alpine` (`194MB`, arm64) images.
- **Reason:** Zero additional Docker disk footprint, instant cold-start (<400ms), full container isolation, and verified arm64 compatibility.

## D4. Unified Runner Result Contract (`errorFile` + `errorLine`)
- **Decision:** Extend `CodeRunResult` and Docker runner JSON responses with `errorFile: string | null` alongside `errorLine: number | null` while keeping backward compatibility with all existing fields (`status`, `stdout`, `stderr`, `exitCode`, `runtimeMs`, `memory`).
- **Reason:** Enables multi-file projects to highlight and jump directly to the exact file and line that failed in Monaco and the **Problems** panel.

## D5. Dynamic JSON Package Manifests (Zero Arbitrary Installs)
- **Decision:** Store approved package catalogs per language under `client/public/assets/packages/<langId>.json` and load them via `CompilerPackageManifestService`. Persist enabled packages per project in `localStorage` (`acklet_compiler_packages_v1`). Disallow arbitrary `pip install` / `npm install` commands inside containers; unapproved package names show `"Not approved yet"` and offer a pre-filled request flow via Contact.
- **Reason:** Protects the `--network none` sandbox from untrusted supply-chain installs and lets maintainers approve packages simply by editing JSON manifests.

## D6. Multi-File Execution Strategy (Browser + Docker)
- **Decision:**
  - **HTML:** Inline linked `<link href="*.css">` and `<script src="*.js">` into the opaque sandboxed `<iframe sandbox="allow-scripts">`.
  - **JavaScript / TypeScript:** Pre-bundle relative ES imports (`import ... from './foo'`) in memory via `MultiFileResolverService` inside the isolated Web Worker, reporting missing files, missing exports, case mismatches, and circular imports.
  - **Python:** Mount all project `.py` files into Pyodide's virtual filesystem (`/workspace`) and add `/workspace` to `sys.path` before running the entry file.
  - **Server languages (Java, C, C++, Go, Kotlin, Rust):** Accept optional `files: [{ filename, folder?, code }]` in `code-runner` `POST /execute`, writing the full tree safely inside the ephemeral temp directory (`path.resolve` traversal guard) and compiling all matching files.
- **Reason:** Real multi-file execution across both browser and server runners with zero path-traversal risk and accurate `errorFile`/`errorLine` attribution.

## D7. Formatters Without Extra Host Binaries
- **Decision:** Use bundled `prettier/standalone` for JS/TS and deterministic built-in formatters for Python and brace languages (`indentSize` 2 or 4). Optional external CLIs (`black`, `clang-format`, `gofmt`, `rustfmt`, `php-cs-fixer`) are skipped on client side to avoid requiring local host binaries or network downloads.
- **Reason:** Keeps formatting instant, offline-capable, and consistent across macOS, Linux, and Windows.

## D8. Authentication & "My Snippets"
- **Decision:** Do not modify login/auth flows (explicit constraint). When unauthenticated (`401`/`403`/`500` on `/api/v1/compiler/my-snippets`), show a clean sign-in prompt instead of an empty or broken list.
- **Reason:** Respects hard constraint "Do NOT add AI features or login changes".

## D9. Live Python Debug Tab Retained
- **Decision:** Keep the existing live Python `sys.settrace` **Debug** tab enabled while keeping non-Python languages honestly marked as unsupported inside Debug.
- **Reason:** Preserves working functionality rather than regressing it.

## D10. Pruned KEEP List Only (2026-12-31)
- **Decision:** Strictly restrict the Online Compiler registry, sidebar, language picker, starter code, package manifests, server runner configs, and tests to the user's exact **KEEP** list:
  - **Programming Languages (15):** `python`, `javascript`, `java`, `c`, `cpp`, `typescript`, `go`, `rust`, `kotlin`, `csharp` (coming soon), `php` (coming soon), `ruby` (coming soon), `r`, `bash` (active), `sql` (SQLite, active).
  - **Web Languages (1):** `html`.
  - **Backend (7):** `nodejs` (active — already built & verified), `express` (coming soon), `flask` (coming soon), `fastapi` (coming soon), `springboot` (coming soon), `kotlin` (active, shared), `go` (active, shared).
  - **Databases (4):** `sql` (SQLite, active, shared), `postgresql` (coming soon), `mysql` (coming soon), `mongodb` (coming soon).
- **Explicit REMOVE list:** Scala, Groovy, NestJS, Cassandra, Db2, Oracle, SQL Server, Redis — plus AWK, Lua, Brainfuck, Perl, PowerShell, Swift, Dart, Haskell, Elixir, Erlang, Julia, Zig, Nim, D, Crystal, Clojure, Fortran, Pascal, Basic, Racket, OCaml, Octave, F#, Prolog, Tcl, Assembly (NASM), COBOL, Verilog, VHDL, Solidity, V, Raku, Odin, Scheme, Smalltalk, Forth, Icon, J, Text, React, Vue, Angular, Svelte, Next.js, Fastify, Koa, Hono, Deno, Bun, Django, Streamlit, Laravel, Symfony, Ruby on Rails, Gin, Echo, Fiber, Axum, MariaDB, Java Swing, JavaFX, Tkinter, Matplotlib, PyTorch, Pygame, Turtle, Seaborn, Gradio, Tornado, Bottle, Javalin.
- **Reason:** Keeps the product focused, removes unimplemented bloat, and guarantees every single visible tile maps intentionally to the agreed roadmap.

## D11. Active Status for Already-Working Bash & Node.js
- **Decision:** Keep both `bash` (`sh` via `python:3.12-alpine`) and `nodejs` (`node:20-alpine`) marked `active` since both already execute end-to-end and passed runner/security tests (`bash`: `1906ms`, `nodejs`: `1677ms`).
- **Reason:** Matches the prompt's rule `"Coming soon: everything else in KEEP that is not yet working"` without regressing working runners.

## D12. Docker Image Cleanup Safety
- **Decision:** Removed `golang:1.22-alpine` from `code-runner/scripts/pull-images.sh` (Go runs in `lang-kotlin-go:local`). Did **NOT** force-remove `redis:7-alpine`, `postgres:16-alpine`, `pgvector/pgvector:pg16`, or `rabbitmq:3.13-management-alpine` because they power the active Acklet backend services (`acklet-postgres`, `acklet-redis`, `acklet-rabbitmq`). Left running container `determined_dijkstra` (`golang:1.22-alpine`) untouched to avoid disrupting any unrelated local process (`0 MB` force-deleted).
- **Reason:** Safe, non-destructive cleanup protecting the shared Acklet infrastructure and all 6 active KEEP runner images (`python:3.12-alpine`, `node:20-alpine`, `eclipse-temurin:21-jdk`, `gcc:13`, `lang-kotlin-go:local`, `rust:1.79-slim`).

## D13. Ruby 3.3, PHP 8.3, and C# (.NET 8) Activation (2026-12-31)
- **Decision:** Activate `ruby`, `php`, and `csharp` as single-file Docker server runners in `code-runner` and `language-registry.ts`, bringing total active languages to **17** (`6` browser + `11` server). All other `coming_soon` items (`PostgreSQL`, `MySQL`, `MongoDB`, `Express`, `Flask`, `FastAPI`, `Spring Boot`) remain unchanged.
- **Images (`arm64`, Apple Silicon):**
  - `ruby:3.3-alpine` — `arm64`, `126MB` (`ruby 3.3.14`), `timeoutMs: 10000`, `memoryMb: 256`, `main.rb`.
  - `php:8.3-cli-alpine` — `arm64`, `138MB` (`PHP 8.3.38`), `timeoutMs: 10000`, `memoryMb: 256`, `main.php`, run with `-d display_errors=stderr -d error_reporting=E_ALL` so warnings/parse/fatal errors go to `stderr`.
  - `csharp-runner:local` (`code-runner/docker/csharp-runner/Dockerfile`, `FROM mcr.microsoft.com/dotnet/sdk:8.0`) — `arm64`, `1.29GB` (`dotnet 8.0.428`), `timeoutMs: 30000`, `memoryMb: 512`, `cpus: 1.5`, `main.cs`. Pre-restores and builds `/opt/template/App.csproj` at image build time (`NUGET_PACKAGES=/opt/nuget`).
- **Sandbox & Error Routing Fixes for C#:**
  - Under `--read-only --user 1000:1000 --cap-drop ALL --security-opt no-new-privileges`, `dotnet build` crashes on first-run `NuGet-Migrations` POSIX named mutex (`System.IO.IOException`). Creating the sentinel files inside `/tmp` (`DOTNET_CLI_HOME=/tmp/dotnet-home`, `XDG_DATA_HOME=/tmp/xdg`) eliminates the crash without weakening any sandbox flag.
  - `dotnet build` writes compile errors and build status banners to `stdout` instead of `stderr`. Redirecting build output (`>/tmp/build.log 2>&1 || { cat /tmp/build.log >&2; exit 1; }`) keeps `stdout` clean on success and routes compile errors cleanly to `stderr` on failure.
  - `runner.mjs` maps `Program.cs(line,col)` via `mapErrorFile: 'main.cs'` so `errorFile` is always `"main.cs"` (never `"Program.cs"`).
- **Formatting:**
  - Checked inside images: `rubocop` (`ruby:3.3-alpine`) is **absent**, `php-cs-fixer` (`php:8.3-cli-alpine`) is **absent**, `dotnet format` (`8.3.731007`) is present in `csharp-runner:local`.
  - Kept instant offline formatting in `CompilerFormatService` (added `ruby` to `formatPython` indent snapping alongside `php`/`csharp` via `formatBraceLanguage`) to avoid extra container round-trips or external binary requirements.
- **Package Manifests:** Added dynamic approved stdlib manifests at `client/public/assets/packages/{ruby,php,csharp}.json` (`bundler`, `composer`, `nuget`).

## D14. Full 17-Language QA & Bug-Fix Pass (2026-12-31)
- **Decision:** Standardized the single end-to-end test matrix at `tests/fixtures/language-matrix.json` (generated from `language-registry.ts` via `scripts/generate-language-matrix.mjs`), covering all **17 active** languages (`6` browser, `11` server) and listing all **7 `coming_soon`** entries as `SKIPPED` (`reason: "coming soon"`). Added npm scripts in `client/package.json`: `test:runner`, `test:e2e`, and `test:all`.
- **Root-Cause Fixes Applied:**
  1. **Shared contract completeness (`errorFile`):** Normalized `errorFile: result.errorFile ?? null` inside `CodeRunnerService.run()` and added `errorFile: null` on the HTML/error paths in `browser-runner.factory.ts` so every runner guarantees all 8 contract fields (`status`, `stdout`, `stderr`, `exitCode`, `runtimeMs`, `memory`, `errorLine`, `errorFile`).
  2. **Python `SyntaxError` line highlighting:** In Pyodide, `SyntaxError` occurs during `compile()` before a frame enters `traceback.extract_tb()`. Added an explicit `isinstance(_exc, SyntaxError)` branch reading `_exc.lineno` and `_exc.filename` so `SyntaxError` highlights the exact line in Monaco and populates `main.py` in the Problems panel.
  3. **Node.js `stdinPatterns` & `errorRegex`:** Added `/readFileSync\s*\(\s*0/` to `nodejs.stdinPatterns` and aligned `nodejs.errorRegex` from `/main\.js:(\d+)/i` to `/main\.mjs:(\d+)/i`.
  4. **Bash indentation formatter:** Added `formatBash()` in `CompilerFormatService` (`then`/`do`/`else`/`{` indent, `fi`/`done`/`esac`/`else`/`elif`/`}` dedent) so `Ctrl/Cmd+Shift+F` formats Bash scripts cleanly.
- **Test Harness Fixes:** Fixed EOF `compileErrorLine` expectations (`2` → `3`) for `bash` and `nodejs` in `scripts/generate-language-matrix.mjs`, tightened exact picker tile name matching and added clean per-language `localStorage` isolation in `client/apps/tool-compiler/tests/full-ui-e2e.mjs`, and switched JavaScript's UI `error_line` test to a runtime `ReferenceError` (since V8 `new Function()` omits line numbers on `SyntaxError: Unexpected end of input`).
- **Observed Gap for Manual Review:** The read-only Share page (`/c/:code`) shows `Copy link`, `Copy code`, and `Fork into editor`, without a standalone `Run` button directly on the read-only view. Users can fork into the editor and run immediately.

## D15. Live Preview (`--network none` + `docker exec` proxy) & Per-Session DBs (2026-12-31)
- **Decision:** Keep all 7 new targets (`express`, `flask`, `fastapi`, `springboot`, `postgresql`, `mysql`, `mongodb`) isolated in per-session sandboxed Docker containers (`--rm`, `--network none`, zero host ports exposed), managed by `code-runner/preview.mjs` and `code-runner/db-session.mjs`.
- **Why NOT one monolithic container:** The user's intro asked to clean up the separate Go container (`determined_dijkstra`), while Steps 2a–2d explicitly required per-session sandboxed preview containers and official `arm64` DB images (`postgres:16-alpine`, `mysql:8.0`, `mongo:7`). `determined_dijkstra` was inspected and confirmed to be an orphaned one-off Go benchmark container from `2026-12-30` — it was removed cleanly while Go continues running in the combined `lang-kotlin-go:local` image. Flask and FastAPI share one small `python-web-runner:local` (`121MB`) image.
- **Zero-Internet Preview Proxy:** Instead of mapping host ports on a bridge network, `/preview/<sessionId>/*` reverse-proxies HTTP into the `--network none` container's loopback via `docker exec` (`node`/`python3`/`wget`), injects `<base href="/preview/<sessionId>/">`, sets `Access-Control-Allow-Origin: *` for the opaque iframe (`sandbox="allow-scripts allow-forms"`, NO `allow-same-origin`), and strictly rejects `..` / invalid session prefixes with `403`.
- **Spring Boot 3.3.5 Offline Build:** Built `springboot-runner:local` (`757MB`, `arm64` — well under the `1.5 GB` cap) from `maven:3.9.9-eclipse-temurin-21-alpine` with all dependencies pre-cached at `/opt/m2/repository`. Runs offline (`mvn -o spring-boot:run`) in ~**4.6s**. Added `produces = "text/html;charset=UTF-8"` on `@GetMapping("/")` so the preview iframe renders HTML instead of `text/plain`.
- **DB Session Sandbox:** Official `postgres:16-alpine` (`426MB`), `mysql:8.0` (`1.09GB`), and `mongo:7` (`1.14GB`) images (all `arm64`) run with `--network none`, zero host ports, `--security-opt no-new-privileges`, memory/CPU/PID limits, 15-min TTL, and `docker exec` (`psql --csv`, `mysql --batch`, `mongosh --norc --eval`). Used `psql SELECT 1` for Postgres readiness (avoiding `pg_isready` initdb race).
- **Extension Precedence Fix:** Updated `REGISTRY_EXTENSION_MAP` to keep the first registered language per extension so `.py` → `python`, `.js` → `javascript`, `.java` → `java`, `.sql` → `sql` even with frameworks/DBs registered in the same file.
- **All 7 Promoted to `active`:** Express, Flask, FastAPI, Spring Boot, PostgreSQL, MySQL, and MongoDB all passed Step 3 API, error, security, TTL/reset, and Playwright UI E2E checks (`12/12` API + `7/7` UI E2E), so total active languages is now **24** (`6` browser, `11` server, `4` preview, `3` db) with **0** `coming_soon` items remaining.
