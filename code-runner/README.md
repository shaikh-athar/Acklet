# Acklet Local Docker Code Runner (Port 5050)

Executes **Java, C, C++, Go, Kotlin, Rust, Bash/sh, Node.js, Ruby, PHP, and C#** inside ephemeral, locked-down Docker containers (`--network none`, `--read-only`, `--cap-drop ALL`, `--user 1000:1000`, CPU/memory/PID limits, 64 KB output cap, killed on timeout). Never logs user code.

## Start
```bash
cd code-runner
npm run pull-images   # once (pulls multi-arch arm64/amd64 images & builds local images)
npm start             # listens on http://127.0.0.1:5050
```

## Endpoints
- `GET /health`
- `GET /languages`
- `GET /sessions`
- `POST /execute` — `{ "language": "java" | "c" | "cpp" | "go" | "kotlin" | "rust" | "bash" | "nodejs" | "ruby" | "php" | "csharp", "code": "...", "stdin": "" }`
- `POST /preview/start` | `POST /preview/stop` | `GET|POST /preview/<sessionId>/*` — Express, Flask, FastAPI, Spring Boot live `--network none` previews (15 min TTL, reverse-proxied via `docker exec`)
- `POST /db/start` | `POST /db/query` | `POST /db/reset` | `POST /db/stop` — PostgreSQL, MySQL, MongoDB per-session `--network none` containers queried via `docker exec` (zero host ports, 15 min TTL)

## Images & Local-Only Builds (`linux/arm64`)
- **`express-runner:local`** (`code-runner/docker/express-runner/Dockerfile`) — Node `20` + `express@4.21.2` (`209MB`, `arm64`).
- **`python-web-runner:local`** (`code-runner/docker/python-web-runner/Dockerfile`) — Python `3.12` + `flask`, `fastapi`, `uvicorn` (`121MB`, `arm64`).
- **`springboot-runner:local`** (`code-runner/docker/springboot-runner/Dockerfile`) — Maven `3.9.9` + JDK `21` + pre-resolved Spring Boot `3.3.5` offline repo (`757MB`, `arm64`).
- **`postgres:16-alpine`** (`426MB`, `arm64`), **`mysql:8.0`** (`1.09GB`, `arm64`), **`mongo:7`** (`1.14GB`, `arm64`).
- **`ruby:3.3-alpine`** — Ruby `3.3.14` (`126MB`, `arm64`).
- **`php:8.3-cli-alpine`** — PHP `8.3.38` CLI (`138MB`, `arm64`, runs with `-d display_errors=stderr`).
- **`csharp-runner:local`** (`code-runner/docker/csharp-runner/Dockerfile`) — **local-only image** based on `mcr.microsoft.com/dotnet/sdk:8.0` (`1.29GB`, `arm64`). Pre-restores and builds a console project template at `/opt/template` (`NUGET_PACKAGES=/opt/nuget`) so runs stay offline inside `--network none` and `--read-only` with `/tmp` tmpfs.
  - Build: `docker build -t csharp-runner:local code-runner/docker/csharp-runner`
- **`lang-kotlin-go:local`** (`code-runner/docker/lang-kotlin-go/Dockerfile`) — **local-only image** (not pushed to a registry). Combines Go `1.22.12` (from `golang:1.22-bookworm`) + Kotlin `2.5.0` (`kotlinc-jvm`) + Eclipse Temurin JDK `21` on `linux/arm64`.
  - Image size: **`1.27GB`**
  - Build: `docker build -t lang-kotlin-go:local code-runner/docker/lang-kotlin-go`

## macOS Apple Silicon Notes
- Temp directories created under `$TMPDIR` (`/var/folders/...`) are mounted read-only (`-v <tmpdir>:/code:ro`) with mode `0755`/`0644`, and compilers copy/output into `--tmpfs /tmp:rw,exec,size=128m` so non-root uid `1000:1000` never hits permission errors.
- All configured images (`eclipse-temurin:21-jdk`, `gcc:13`, `python:3.12-alpine`, `node:20-alpine`, `ruby:3.3-alpine`, `php:8.3-cli-alpine`, `rust:1.79-slim`, `lang-kotlin-go:local`, and `csharp-runner:local`) use native `linux/arm64` binaries.
- For C#, `DOTNET_CLI_HOME=/tmp/dotnet-home` and pre-created sentinel files inside `/tmp` prevent .NET's first-run `NuGet-Migrations` POSIX mutex crash under `--read-only`, and build output is redirected to `stderr` only on failure so `stdout` stays clean and `Program.cs(line,col)` maps to `errorFile: "main.cs"`.
