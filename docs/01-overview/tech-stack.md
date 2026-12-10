---
title: "Acklet Technology Stack"
type: overview
status: done
created: 2026-12-09
last_updated: 2026-12-09
owner: "Acklet Platform Engineering"
related:
  - "[[00-index/README]]"
  - "[[01-overview/architecture-overview]]"
  - "[[07-operations/build-configuration]]"
  - "[[07-operations/third-party-notices-and-licenses]]"
depends_on:
  - "[[01-overview/engineering-principles]]"
tags:
  - acklet
  - overview
  - tech-stack
  - angular
  - spring-boot
---

# Acklet Technology Stack

## 1. Basic Information
- **Summary:** Authoritative inventory of verified frontend, backend, media/document codec, AI, and infrastructure versions powering the Acklet monorepo.
- **Purpose:** Provides engineers and AI agents a single verified reference for runtime versions and approved dependencies, governed by [[01-overview/engineering-principles]].
- **Scope:** Verified versions read directly from [client/package.json](../../client/package.json), [server/acklet/pom.xml](../../server/acklet/pom.xml), [server/acklet/docker-compose.yml](../../server/acklet/docker-compose.yml), and `backend/file-converter/`.
- **Entry Point / URL:** Root vault [[00-index/README]] and operations build reference [[07-operations/build-configuration]].

## 2. Advanced Information
- **Frontend Stack (`client/package.json`):**
  - **Runtime & Package Manager:** Node.js `24.x`, npm `11.16.0`
  - **Framework & Language:** Angular `^22.0.0` (`@angular/core`, `common`, `compiler`, `forms`, `platform-browser`, `router`), `@angular/cli` & `@angular/build` `^22.0.5`, TypeScript `~6.0.2`, RxJS `~7.8.0`
  - **UI & Styling:** `@angular/cdk` `^22.1.2`, `@spartan-ng/brain` `^1.3.1`, Tailwind CSS `^4.3.2` (`@tailwindcss/vite`), `class-variance-authority` `^0.7.1`, `tailwind-merge` `^3.7.0`
  - **Icons & Motion:** `@lucide/angular` `^1.61.0`, `@lordicon/element` `^3.0.2`, `gsap` `^3.15.0`, `lottie-web` `^5.13.0`, `ng-animated-icons` `^22.0.0`
  - **Rich Text & Data:** `@tiptap/core` / `starter-kit` / extensions `^3.31.3`, `tiptap-markdown` `^0.9.0`, `lowlight` `^3.3.0`, `yaml` `^2.9.0`
  - **Tool-Specific Client Codecs & Engines (MIT/Apache-2.0/ISC/BSD):**
    - Audio: `@ffmpeg/ffmpeg` `^0.12.15`, `@ffmpeg/core` `^0.12.10`, `@ffmpeg/util` `^0.12.2`, `wavesurfer.js` `^8.1.1`
    - Images: `@jsquash/jpeg` `^1.6.0`, `@jsquash/oxipng` `^2.3.0`, `@jsquash/webp` `^1.5.0`, plus cleanroom pure-TS codecs ([[07-operations/third-party-notices-and-licenses]])
    - PDF: `pdf-lib` `^1.17.1`, `pdfjs-dist` `^6.5.438`
    - Barcodes & QR: `bwip-js` `^4.11.4`, `@zxing/library` `^0.23.0`, `qr-code-styling` `^1.9.2`, `qrcode` `^1.5.4`, `jsqr` `^1.4.0`, `jszip` `^3.10.1`, `libphonenumber-js` `^1.13.12`
  - **Testing & Formatting:** `vitest` `^4.0.8`, `jsdom` `^28.0.0`, `prettier` `^3.8.1`
- **Backend Stack (`server/acklet/pom.xml` & `backend/file-converter/`):**
  - **Language & Framework:** Java `21`, Spring Boot `3.4.1` (Web, Data JPA, Security, Validation, Cache, Data Redis, AMQP, Mail, WebSocket, AOP, Actuator)
  - **Database & Migrations:** PostgreSQL 16 with `pgvector` (`pgvector/pgvector:pg16`), Flyway (`flyway-core`, `flyway-database-postgresql`, 52 migrations `V1`–`V59`)
  - **Caching & Messaging:** Redis `7-alpine`, RabbitMQ `3.13-management-alpine` (with `backend/file-converter/queue/` conversion workers & `generators/`)
  - **Object Storage & Cloud:** AWS SDK S3 `2.25.35` (Cloudflare R2 compatible)
  - **AI Layer:** LangChain4j `0.36.2` (`langchain4j`, `langchain4j-mistral-ai`, optional `langchain4j-google-ai-gemini`)
  - **Server Document & Image Conversion:** JODConverter `4.4.9` (`jodconverter-local`), Apache PDFBox `3.0.3`, Apache POI `5.3.0` (`poi`, `poi-ooxml`), Jackson Dataformats (`2.18.2` YAML/XML/CSV), TwelveMonkeys ImageIO `3.11.0` (`tiff`, `bmp`, `webp`), Apache Batik `1.17` (`batik-transcoder`, `batik-codec`)
  - **Auth, Mapping, Docs & Testing:** `jjwt` `0.12.6`, `mapstruct` `1.6.3`, `lombok` `1.18.36`, `springdoc-openapi-starter-webmvc-ui` `2.8.1`, `testcontainers` `1.20.4`
- **Local Edge & Tooling:**
  - Caddy reverse proxy (`Caddyfile` on `:3000`), Angular Dev Proxy (`client/proxy.conf.json`), Python 3 (`tests/run_e2e.py`), Node.js verification scripts (`scripts/verify.mjs`).

## 3. Goals
- Keep every dependency commercially permissible (MIT, Apache-2.0, BSD, ISC) with zero viral GPL/AGPL blockers ([[04-decisions/ADR-003-encoder-licensing-and-pure-ts-codecs]]).
- Maintain a single verified source of truth for runtime and library versions.

## 4. What We Have Done
- `2026-12-09` — Audited `client/package.json`, `server/acklet/pom.xml`, `server/acklet/docker-compose.yml`, and `backend/file-converter/` to create this canonical stack reference.

## 5. What Remains
- Keep version numbers synchronized whenever Angular, Spring Boot, or codec packages are upgraded.

## 6. What We Need To Do
- Periodically review `backend/file-converter/` dependencies if the conversion workers are extracted into a dedicated Spring Boot service.

## 7. What Can We Enhance
- Add automated version extraction checks into verification reporting so stack docs never drift from `package.json` or `pom.xml`.

## 8. Future Plans
- Evaluate `@mssio/qpdf-wasm` (`1.1.0`, Apache-2.0) lazy Web Worker integration for AES-256 PDF Protect/Unlock ([[04-decisions/ADR-005-pdf-password-qpdf-wasm]]).

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-09 | Initial verified Tech Stack doc created | Phase 2/3 docs vault creation | `docs/01-overview/tech-stack.md` | Archive doc to `08-archive/` |
