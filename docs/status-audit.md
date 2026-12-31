---
title: "Online Compiler — 7-Target Status Audit (Before Implementation)"
type: audit
status: complete
created: 2026-12-31
last_updated: 2026-12-31
owner: "Acklet Platform Engineering"
related:
  - "[[decisions]]"
  - "[[02-features/online-compiler/README]]"
---

# 7-Target Status Audit (Step 1 — Before Implementation)

Audited at `2026-12-31` against `client/apps/tool-compiler/src/config/language-registry.ts`, `code-runner/languages.mjs`, `code-runner/server.mjs`, live Docker Engine (`arm64`), and HTTP ports (`4202`, `5050`, `8082`).

## Environment Findings Before Changes
- `http://tools.localhost:4202/compiler`: **UP (200)**
- `http://127.0.0.1:5050` (`code-runner`): **DOWN (connection refused)** — previous daemon (`task-7594`) had stopped; PHP/Ruby/C# are already `active` in `language-registry.ts` under **Programming Languages**, while the 7 targets below are `coming_soon`.
- `http://127.0.0.1:8082/api/v1/compiler/health`: **UP (200)**
- Orphaned container **`determined_dijkstra`** (`golang:1.22-alpine`, created `2026-12-30T07:39:57Z`): leftover one-off Go cache timing command (`GOCACHE=/tmp/gc go build ...`), NOT an active service. Real Go runs inside `lang-kotlin-go:local` (combined with Kotlin + JDK 21).

## Target-by-Target Audit (Before)

| Target | Registry entry & status | Runner / handler code | Docker image present (`arm64` / size) | API hello works | Picker tile matches |
|---|---|---|---|---|---|
| **Express (Node.js)** | `EXTRA_PICKER_ITEMS` only (`coming_soon`) | NO (`languages.mjs` has no `express`, no `/preview` handler) | NO (base `node:20-alpine` is `arm64`, `194MB`) | NO | YES (`Coming soon`) |
| **Flask (Python)** | `EXTRA_PICKER_ITEMS` only (`coming_soon`) | NO (no `flask`, no `/preview` handler) | NO (base `python:3.12-alpine` is `arm64`, `79.7MB`) | NO | YES (`Coming soon`) |
| **FastAPI (Python)** | `EXTRA_PICKER_ITEMS` only (`coming_soon`) | NO (no `fastapi`, no `/preview` handler) | NO (base `python:3.12-alpine` is `arm64`, `79.7MB`) | NO | YES (`Coming soon`) |
| **Spring Boot (Java)** | `EXTRA_PICKER_ITEMS` only (`coming_soon`) | NO (no `springboot`, no `/preview` handler) | NO (base `eclipse-temurin:21-jdk` is `arm64`, `752MB`) | NO | YES (`Coming soon`) |
| **PostgreSQL** | `EXTRA_PICKER_ITEMS` only (`coming_soon`) | NO (no DB session handler / `docker exec psql`) | **YES** (`postgres:16-alpine`, `arm64`, `426MB`) | NO | YES (`Coming soon`) |
| **MySQL** | `EXTRA_PICKER_ITEMS` only (`coming_soon`) | NO (no DB session handler / `docker exec mysql`) | NO locally (remote manifest supports `arm64`) | NO | YES (`Coming soon`) |
| **MongoDB** | `EXTRA_PICKER_ITEMS` only (`coming_soon`) | NO (no DB session handler / `docker exec mongosh`) | NO locally (remote manifest supports `arm64`) | NO | YES (`Coming soon`) |

## Final Status Table (After)

| target | implemented before | active now | image | image size | arm64 | test result |
|---|---|---|---|---:|---|---|
| **Express (Node.js)** | NO | **YES (`active`)** | `express-runner:local` | `209MB` | `arm64` | **PASS** (API `933ms` + TTL + syntax error + UI E2E `14.4s`) |
| **Flask (Python)** | NO | **YES (`active`)** | `python-web-runner:local` | `121MB` | `arm64` | **PASS** (API `867ms` + syntax error + UI E2E `11.3s`) |
| **FastAPI (Python)** | NO | **YES (`active`)** | `python-web-runner:local` | `121MB` | `arm64` | **PASS** (API `862ms` + syntax error + UI E2E `9.7s`) |
| **Spring Boot (Java)** | NO | **YES (`active`)** | `springboot-runner:local` | `757MB` | `arm64` | **PASS** (API `4.6s` + syntax error + UI E2E `12.4s`) |
| **PostgreSQL** | NO | **YES (`active`)** | `postgres:16-alpine` | `426MB` | `arm64` | **PASS** (API `4.7s` seed/err/reset + UI E2E `9.3s`) |
| **MySQL** | NO | **YES (`active`)** | `mysql:8.0` | `1.09GB` | `arm64` | **PASS** (API `18.7s` seed/err/reset + UI E2E `24.0s`) |
| **MongoDB** | NO | **YES (`active`)** | `mongo:7` | `1.14GB` | `arm64` | **PASS** (API `8.1s` seed/err/reset + UI E2E `15.4s`) |

**Docker UI note:** Removed orphaned `determined_dijkstra` (`golang:1.22-alpine` leftover benchmark container). Go runs inside `lang-kotlin-go:local` (combined with Kotlin + JDK 21). Compiler/preview/DB containers are intentionally ephemeral `--rm` sandbox sessions (so they don't sit running permanently in Docker Desktop when idle).
