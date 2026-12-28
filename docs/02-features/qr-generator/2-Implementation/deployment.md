---
title: "QR Generator — Deployment, Hosting & Environment Configuration"
type: feature
status: done
created: 2026-10-20
last_updated: 2026-12-09
owner: "acklet-tools"
related:
  - "[[00-index/features-moc]]"
  - "[[02-features/qr-generator/temporary-qr-codes]]"
  - "[[02-features/qr-generator/3-Reference/api-reference]]"
depends_on:
  - "[[02-features/qr-generator/README]]"
  - "[[03-modules/subdomain-routing]]"
  - "[[03-modules/backend-core]]"
  - "[[04-decisions/ADR-001-subdomain-routing-and-same-origin-audio]]"
tags:
  - acklet
  - feature
  - qr-generator
  - deployment
---

# QR Generator — Deployment, Hosting & Environment Configuration

Hub: [[02-features/qr-generator/README]] · Catalog: [[00-index/features-moc]] · Subdomain routing: [[03-modules/subdomain-routing]] / [[04-decisions/ADR-001-subdomain-routing-and-same-origin-audio]] · Backend: [[03-modules/backend-core]].

## 1. Hybrid Hosting Architecture & Subdomain Routing

Static QR generation executes 100% in the browser, while **Phase 3 Dynamic QRs, Hosted Notes/Shortlinks, and Temporary (Expiring) QR Codes** (`temporary-panel/` + `verification-page/`) connect to the Spring Boot backend (`server/acklet`) and PostgreSQL (`V54__dynamic_qr_codes.sql`, `qr_links`, `qr_codes`, `qr_assets`, `qr_scans`).

- **Local Development**: `http://qr.localhost:4200` (proxied `/api` and `/q` to `http://localhost:8080`)
- **Production Edge**: `https://qr.acklet.com`

### 1.1 Hostname & Route Dispatch
Modern browsers resolve `*.localhost` to `127.0.0.1` automatically (RFC 6761). `client/src/main.ts` extracts the subdomain slug; when `toolSlug === 'qr'`, the runtime bootstraps `tool-qr-generator`. Dedicated routes handle:
- `/q/{code}` — Spring Boot `QrRedirectController` shortlink resolution (`302` / `307` / hosted HTML viewer).
- `/qr/{code}` — `QrVerificationPageComponent` (`components/verification-page/`) for temporary QR code verification & live countdown.
- `/tools/qr-generator/view/:code` & `/tools/qr-generator/notes/:code` — Hosted dynamic landing and Notes viewers.

---

## 2. Build Process

```bash
# Frontend standalone tool build
cd client
npx ng build tool-qr-generator --configuration production

# Backend Spring Boot server
cd server/acklet
./mvnw spring-boot:run
```

---

## 3. Environment Configuration

### 3.1 Frontend Defaults (`client/apps/tool-qr-generator/`)
```typescript
export const QR_CONFIG = {
  defaultSize: 300,
  minSize: 100,
  maxSize: 2000,
  stepSize: 50,
  defaultEC: 'M',
  defaultFgColor: '#000000',
  defaultBgColor: '#FFFFFF',
  contrastWarningThreshold: 2.5,
  maxContentLength: 2953,
  debounceMs: 150
} as const;
```
Temporary QR configuration (`temp-qr.config.ts`) and dashboard state (`acklet_qr_owner_token`) back `QrTemporaryPanelComponent` (`components/temporary-panel/`) and `QrVerificationPageComponent` (`components/verification-page/`).

---

## 4. Reverse Proxy Integration (`Caddyfile` & `proxy.conf.json`)

```caddyfile
# QR Tool local routing
qr.localhost:3000 {
    handle {
        reverse_proxy localhost:4200
    }
}
```

In Angular dev mode, `client/proxy.conf.json` maps backend endpoints directly to Spring Boot:
```json
{
  "/api": {
    "target": "http://localhost:8080",
    "secure": false
  },
  "/q": {
    "target": "http://localhost:8080",
    "secure": false
  }
}
```

---

## 5. Hosted Shortlink Public Base URL Configuration

Shortlinks generated for long URLs, long text, temporary QRs, and dynamic QRs encode a public URL into the QR code matrix. By default, local environments default to `http://localhost:8080/q/{code}`, which is unreachable by external physical smartphones.

### 5.1 Configuration Precedence
1. **Spring Boot Environment Variable**:
   ```bash
   export QR_PUBLIC_BASE_URL="https://your-subdomain.ngrok-free.dev"
   ```
2. **Spring Boot `application.properties` (`QrLinkProperties` / `QrProperties`)**:
   ```properties
   app.qr.link.public-base-url=http://localhost:8080
   app.qr.link.max-text-chars=20000
   app.qr.link.max-url-chars=4000
   app.qr.link.default-ttl-months=12
   app.qr.link.create-rate-limit-per-minute=60
   ```
3. **Frontend Runtime Config (`window.__ACKLET_CONFIG__`)**:
   ```javascript
   window.__ACKLET_CONFIG__ = {
     qrPublicBaseUrl: "https://my-tunnel.ngrok-free.dev"
   };
   ```
4. **Frontend Automatic Tunnel / Origin Inference**:
   If the user loads the QR generator through an HTTPS tunnel, `SmartLinkService.computeEffectiveShortUrl` automatically adjusts the short URL host to match the active origin.

---

## 6. Real Phone Physical Scanning Setup

To scan generated QR codes using a physical smartphone camera during development:

### Option A: Public HTTPS Tunnel (Recommended)
1. Start an HTTPS tunnel pointing to your frontend or reverse proxy (`ngrok http 4200`).
2. Set `export QR_PUBLIC_BASE_URL="https://your-subdomain.ngrok-free.dev"`.
3. Load the QR generator through the tunnel or localhost; generated hosted shortlinks resolve cleanly on iOS and Android cameras.

### Option B: Local Area Network (LAN IP)
1. Find your machine's LAN IP (`ipconfig getifaddr en0`).
2. Serve Angular bound to `0.0.0.0` (`npx ng serve --host 0.0.0.0 --port 4200`) and set `QR_PUBLIC_BASE_URL="http://<lan-ip>:4200"`.

> [!NOTE]
> If the QR code encodes `localhost` or a private IP (`127.0.0.1`, `192.168.*`, `10.*`), a subtle dev notice banner appears beneath the QR preview warning that the QR is only scannable on the local machine/network.

---

## 7. Automated Smoke Testing (`scripts/smoke-test-qr-flow.sh`)

Acklet includes a zero-dependency Bash smoke test script verifying the hosted shortlink lifecycle:
```bash
./scripts/smoke-test-qr-flow.sh http://localhost:8080
# Or through the Angular dev proxy:
./scripts/smoke-test-qr-flow.sh http://localhost:4200
```

The script executes 19 assertions covering `POST /api/v1/qr-links`, HTTP 302 redirects with `no-cache`/`no-referrer`/`noindex`, UTF-8 Hindi & emoji text viewers, XSS escaping, CSP headers, 410 Gone, 404 Not Found, and 400 scheme rejection (`javascript:`).
