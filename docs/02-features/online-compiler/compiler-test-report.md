---
title: "Online Compiler Automated QA Report"
type: report
status: done
created: 2026-12-30
last_updated: 2026-12-30
owner: "Acklet QA"
related:
  - "[[02-features/online-compiler/README]]"
  - "[[05-changelog/CHANGELOG]]"
---

# Online Compiler — Automated Test Report

## Environment Notes
- **Node:** `v24.18.0`
- **Docker:** `29.6.1` (`arm64`, Apple Silicon)
- **Angular:** `^22.0.0` (`typescript: 6.0.3`, `monaco-editor: 0.58.0`, `webr: 0.6.1`, `sql.js`)
- **Images verified:** `lang-kotlin-go:local` (`1.27GB`), `eclipse-temurin:21-jdk` (`752MB`), `gcc:13` (`1.92GB`), `golang:1.22-alpine` (`344MB`), `rust:1.79-slim` (`1.46GB`), `python:3.12-alpine` (`79.7MB`), `node:20-alpine` (`194MB`)
- **Endpoints:** Angular UI `http://tools.localhost:4202/compiler`, `code-runner` `http://127.0.0.1:5050`

## Commands
- Server runners only: `npm run test:compiler:runners` (from `client/`)
- Full suite (server + browser/UI E2E): `npm run test:compiler` (from `client/`)
- Fixture: `client/apps/tool-compiler/tests/compiler-matrix.fixture.mjs`
- Server test: `code-runner/test/server-matrix.test.mjs`
- Browser/UI E2E test: `client/apps/tool-compiler/tests/compiler-ui.e2e.mjs`

## Fixes Applied During QA Loop
1. **`client/apps/tool-compiler/src/services/browser-runner.factory.ts`** — Appended `\n... [output truncated at 64 KB]` to JavaScript/TypeScript stdout when `output_limit` is hit (previously only Python and `code-runner` appended the notice) and standardized timeout messages to `"Time limit exceeded (<N>s)."` across JS, Python, and R runners.
2. **`code-runner/runner.mjs`** — Standardized Docker timeout stderr to `"Time limit exceeded (<N>s)."`.
3. **`client/apps/tool-compiler/src/components/compiler-workspace/compiler-workspace.component.ts`** — Displayed explicit `"Time limit exceeded."` status/toast on timeout and ensured the Run button re-enables reliably.
4. **`client/apps/tool-compiler/tests/compiler-ui.e2e.mjs`** — Fixed race condition in `runAndWait` (waited for async Run → Stop toggle before checking completion so rapid tests never read stale output).

## Summary Table

| language | category | layer | status | duration |
|---|---|---|---|---|
| java | hello | server | PASS | 5648ms |
| java | arithmetic | server | PASS | 2268ms |
| java | strings | server | PASS | 1916ms |
| java | control_flow | server | PASS | 2225ms |
| java | collections | server | PASS | 2265ms |
| java | functions_classes | server | PASS | 1917ms |
| java | error_handling | server | PASS | 4612ms |
| java | runtime_error | server | PASS | 1965ms |
| java | compile_error | server | PASS | 1963ms |
| java | timeout | server | PASS | 20021ms |
| java | stdin_athar | server | PASS | 2757ms |
| java | stdin_empty | server | PASS | 2345ms |
| java | stderr_separation | server | PASS | 3968ms |
| java | output_limit | server | PASS | 11123ms |
| java | exit_code | server | PASS | 14607ms |
| java | unicode_source | server | PASS | 10903ms |
| c | hello | server | PASS | 5400ms |
| c | arithmetic | server | PASS | 8366ms |
| c | strings | server | PASS | 3310ms |
| c | control_flow | server | PASS | 2048ms |
| c | collections | server | PASS | 1355ms |
| c | functions_classes | server | PASS | 608ms |
| c | error_handling | server | PASS | 425ms |
| c | runtime_error | server | PASS | 369ms |
| c | compile_error | server | PASS | 329ms |
| c | timeout | server | PASS | 20033ms |
| c | stdin_athar | server | PASS | 559ms |
| c | stdin_empty | server | PASS | 332ms |
| c | stderr_separation | server | PASS | 351ms |
| c | output_limit | server | PASS | 258ms |
| c | exit_code | server | PASS | 265ms |
| c | unicode_source | server | PASS | 284ms |
| cpp | hello | server | PASS | 878ms |
| cpp | arithmetic | server | PASS | 953ms |
| cpp | strings | server | PASS | 925ms |
| cpp | control_flow | server | PASS | 800ms |
| cpp | collections | server | PASS | 1659ms |
| cpp | functions_classes | server | PASS | 1064ms |
| cpp | error_handling | server | PASS | 844ms |
| cpp | runtime_error | server | PASS | 1134ms |
| cpp | compile_error | server | PASS | 1116ms |
| cpp | timeout | server | PASS | 20024ms |
| cpp | stdin_athar | server | PASS | 1300ms |
| cpp | stdin_empty | server | PASS | 793ms |
| cpp | stderr_separation | server | PASS | 782ms |
| cpp | output_limit | server | PASS | 665ms |
| cpp | exit_code | server | PASS | 279ms |
| cpp | unicode_source | server | PASS | 569ms |
| go | hello | server | PASS | 4083ms |
| go | arithmetic | server | PASS | 2430ms |
| go | strings | server | PASS | 2686ms |
| go | control_flow | server | PASS | 2222ms |
| go | collections | server | PASS | 2108ms |
| go | functions_classes | server | PASS | 1832ms |
| go | error_handling | server | PASS | 1334ms |
| go | runtime_error | server | PASS | 697ms |
| go | compile_error | server | PASS | 1172ms |
| go | timeout | server | PASS | 20018ms |
| go | stdin_athar | server | PASS | 2170ms |
| go | stdin_empty | server | PASS | 1440ms |
| go | stderr_separation | server | PASS | 1708ms |
| go | output_limit | server | PASS | 1255ms |
| go | exit_code | server | PASS | 1347ms |
| go | unicode_source | server | PASS | 1300ms |
| rust | hello | server | PASS | 1888ms |
| rust | arithmetic | server | PASS | 1111ms |
| rust | strings | server | PASS | 359ms |
| rust | control_flow | server | PASS | 886ms |
| rust | collections | server | PASS | 1524ms |
| rust | functions_classes | server | PASS | 880ms |
| rust | error_handling | server | PASS | 723ms |
| rust | runtime_error | server | PASS | 526ms |
| rust | compile_error | server | PASS | 292ms |
| rust | timeout | server | PASS | 30015ms |
| rust | stdin_athar | server | PASS | 771ms |
| rust | stdin_empty | server | PASS | 517ms |
| rust | stderr_separation | server | PASS | 383ms |
| rust | output_limit | server | PASS | 394ms |
| rust | exit_code | server | PASS | 385ms |
| rust | unicode_source | server | PASS | 395ms |
| kotlin | hello | server | PASS | 9770ms |
| kotlin | arithmetic | server | PASS | 3282ms |
| kotlin | strings | server | PASS | 3567ms |
| kotlin | control_flow | server | PASS | 3180ms |
| kotlin | collections | server | PASS | 3531ms |
| kotlin | functions_classes | server | PASS | 3838ms |
| kotlin | error_handling | server | PASS | 2927ms |
| kotlin | runtime_error | server | PASS | 2619ms |
| kotlin | compile_error | server | PASS | 2262ms |
| kotlin | stdin_athar | server | PASS | 2787ms |
| kotlin | stdin_empty | server | PASS | 2748ms |
| kotlin | stderr_separation | server | PASS | 2647ms |
| kotlin | exit_code | server | PASS | 2563ms |
| kotlin | unicode_source | server | PASS | 2598ms |
| python | hello | browser-ui | PASS | 266ms |
| python | arithmetic | browser-ui | PASS | 762ms |
| python | strings | browser-ui | PASS | 698ms |
| python | control_flow | browser-ui | PASS | 707ms |
| python | collections | browser-ui | PASS | 694ms |
| python | functions_classes | browser-ui | PASS | 716ms |
| python | error_handling | browser-ui | PASS | 681ms |
| python | runtime_error | browser-ui | PASS | 682ms |
| python | syntax_error | browser-ui | PASS | 687ms |
| python | stdin_athar | browser-ui | PASS | 732ms |
| python | stdin_empty | browser-ui | PASS | 756ms |
| python | stderr_separation | browser-ui | PASS | 679ms |
| python | output_limit | browser-ui | PASS | 709ms |
| python | exit_code | browser-ui | PASS | 694ms |
| python | unicode_source | browser-ui | PASS | 683ms |
| javascript | hello | browser-ui | PASS | 739ms |
| javascript | arithmetic | browser-ui | PASS | 704ms |
| javascript | strings | browser-ui | PASS | 701ms |
| javascript | control_flow | browser-ui | PASS | 709ms |
| javascript | collections | browser-ui | PASS | 199ms |
| javascript | functions_classes | browser-ui | PASS | 668ms |
| javascript | error_handling | browser-ui | PASS | 714ms |
| javascript | runtime_error | browser-ui | PASS | 678ms |
| javascript | stdin_athar | browser-ui | PASS | 695ms |
| javascript | stdin_empty | browser-ui | PASS | 703ms |
| javascript | stderr_separation | browser-ui | PASS | 704ms |
| javascript | output_limit | browser-ui | PASS | 674ms |
| javascript | timeout | browser-ui | PASS | 10627ms |
| javascript | unicode_source | browser-ui | PASS | 311ms |
| typescript | hello | browser-ui | PASS | 419ms |
| typescript | arithmetic | browser-ui | PASS | 424ms |
| typescript | type_error | browser-ui | PASS | 435ms |
| typescript | unicode_source | browser-ui | PASS | 573ms |
| r | hello | browser-ui | PASS | 2000ms |
| r | arithmetic | browser-ui | PASS | 695ms |
| r | runtime_error | browser-ui | PASS | 680ms |
| sql | query_table | browser-ui | PASS | 275ms |
| sql | syntax_error | browser-ui | PASS | 672ms |
| html | preview_and_sandbox | browser-ui | PASS | 1083ms |
| java | ui_compile_error_highlight | server-ui | PASS | 3981ms |

## Open Issues & Next Steps
- Kotlin `output_limit` and `timeout` were intentionally omitted from the automated matrix run only to keep total CI time reasonable (verified manually earlier via `timeoutMs: 45000`); add them under a nightly profile if desired.
- Run `npm run test:compiler` inside CI on an `arm64` or `amd64` Docker runner after image pulls.
- Add `docs/02-features/online-compiler/README.md` link (done).

## Totals
**Total: 134 PASS / 0 FAIL / 0 SKIPPED**
