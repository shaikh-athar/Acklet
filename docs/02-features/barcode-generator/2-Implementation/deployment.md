---
title: "Barcode Generator — Deployment & Routing Guide"
type: feature
status: done
created: 2026-10-15
last_updated: 2026-12-09
owner: "tools-engineering"
related:
  - "[[00-index/features-moc]]"
  - "[[02-features/barcode-generator/README]]"
  - "[[03-modules/subdomain-routing]]"
  - "[[04-decisions/ADR-001-subdomain-routing-and-same-origin-audio]]"
  - "[[07-operations/build-configuration]]"
depends_on:
  - "[[02-features/barcode-generator/README]]"
  - "[[03-modules/subdomain-routing]]"
tags:
  - feature
  - barcode-generator
  - deployment
---

# Barcode Generator — Deployment & Routing Guide

Part of [[00-index/features-moc]] · Hub: [[02-features/barcode-generator/README]] · Dependencies: [[02-features/barcode-generator/README]] · [[03-modules/subdomain-routing]] · Design & Routing: [[03-modules/design-system]], [[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]]

This document describes the hosting architecture, subdomain routing, and build configuration for the Barcode Generator.

---

## 1. Hosting Architecture & Subdomains

The Barcode Generator runs as a standalone tool application within the Acklet monorepo architecture:

- **Local Subdomain**: `http://barcode.localhost:4200`
- **Local Fallback Paths**: `http://localhost:4200/barcode` or `http://localhost:4200/tools/barcode`
- **Production Subdomain**: `https://barcode.acklet.com`
- **Production Fallback Paths**: `https://acklet.com/barcode` or `https://acklet.com/tools/barcode`

---

## 2. Bootstrapping Strategy (`client/src/main.ts`)

When a user visits `barcode.localhost:4200` or `/barcode`, `client/src/main.ts` extracts the tool slug and dynamically imports the standalone application:

```typescript
const isBarcodePath = pathname === '/barcode' || pathname === '/barcode-generator';
const toolSlug = extractToolSlugFromHostname(hostname) || (queryTool && ['barcode', 'barcode-generator'].includes(queryTool) ? queryTool : null);

if (toolSlug === 'barcode' || toolSlug === 'barcode-generator' || isBarcodePath) {
  // Bootstrap Barcode Generator standalone tool (apps/tool-barcode-generator)
  Promise.all([
    import('../apps/tool-barcode-generator/src/app/app.component'),
    import('@angular/common/http')
  ])
    .then(([{ AppComponent }, { provideHttpClient, withFetch }]) => {
      return bootstrapApplication(AppComponent, {
        providers: [provideHttpClient(withFetch())]
      });
    })
    .catch((err) => console.error('[Tool Barcode Generator Bootstrap Error]', err));
}
```

---

## 3. Angular Build Configuration (`client/angular.json`)

The project is declared as a separate application project:

```json
"tool-barcode-generator": {
  "projectType": "application",
  "root": "apps/tool-barcode-generator",
  "sourceRoot": "apps/tool-barcode-generator/src",
  "prefix": "app",
  "architect": {
    "build": {
      "builder": "@angular/build:application",
      "options": {
        "browser": "apps/tool-barcode-generator/src/main.ts",
        "tsConfig": "tsconfig.app.json",
        "assets": [{ "glob": "**/*", "input": "public" }],
        "styles": ["apps/tool-barcode-generator/src/styles.css"],
        "allowedCommonJsDependencies": ["lottie-web"]
      }
    }
  }
}
```

---

## 4. Reverse Proxy & Caddy Configuration

In production, reverse proxy routing routes requests matching the `barcode` subdomain to the client application:

```caddy
barcode.acklet.com {
    reverse_proxy localhost:4200 {
        header_up Host {host}
        header_up X-Real-IP {remote_host}
    }
}
```
