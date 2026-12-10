---
title: "QR Generator — REST API Reference"
type: feature
status: done
created: 2026-10-21
last_updated: 2026-12-09
owner: "acklet-tools"
related:
  - "[[00-index/features-moc]]"
  - "[[02-features/qr-generator/temporary-qr-codes]]"
  - "[[02-features/qr-generator/3-Reference/data-model]]"
depends_on:
  - "[[02-features/qr-generator/README]]"
  - "[[03-modules/backend-core]]"
tags:
  - acklet
  - feature
  - qr-generator
  - api
---

# QR Generator — REST API Reference

Hub: [[02-features/qr-generator/README]] · Catalog: [[00-index/features-moc]] · Backend: [[03-modules/backend-core]].

The Acklet QR Generator backend (`com.code.acklet.tool.tools.qr`) provides public shortlink resolution (`QrRedirectController`), dynamic QR code management (`QrManagementController` under `/api/v1/qr/**`), and hosted/temporary QR link endpoints (`QrLinkController` under `/api/v1/qr-links/**`).

---

## 1. Public Redirection & Resolution (`QrRedirectController`)

### `GET /q/{code}`
Resolves a shortlink slug (`QrLinkEntity` or `QrCodeEntity`) and redirects or serves the hosted viewer.

- **URL Parameters**:
  - `code` (string, required): 6-character Base62 slug or custom alphanumeric vanity slug.
- **Headers Evaluated**:
  - `User-Agent`: Parsed for device type, OS, and browser analytics (`UserAgentParser`).
  - `CF-IPCountry`: Cloudflare country code lookup.
  - `DNT` (`1`) / `Sec-GPC` (`1`): Honored to disable visitor fingerprinting.
- **Responses**:
  - **`URL` / `DYNAMIC_URL` Type**: `302 Found` with `Location: <target>` header.
  - **`TEXT` Type (Hosted Notes)**: `200 OK` serving mobile-first escaped HTML text viewer with Copy, Share/Save to Notes, and Download `.txt` actions.
  - **Hosted Dynamic Content (`DYNAMIC_PDF`, `DYNAMIC_MENU`, `DYNAMIC_COUPON`, `DYNAMIC_VCARD`, `DYNAMIC_MULTI_URL`)**: `307 Temporary Redirect` to `/tools/qr-generator/view/:code` (or `?auth=required` / `?paused=true` / `?expired=true`).
  - **Expired / Deleted**: `410 Gone` HTML page.
  - **Unknown Code**: `404 Not Found` friendly HTML page.
- **Security Headers**:
  - `X-Robots-Tag: noindex, nofollow`
  - `Referrer-Policy: no-referrer`
  - `Cache-Control: no-cache, no-store, max-age=0, must-revalidate`
  - `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:;`

### `GET /qr` and `GET /qr/**`
Serves/routes verification and QR-link SPA entry points handled by `QrRedirectController` and `QrVerificationPageComponent`.

---

## 2. Hosted & Temporary QR Links API (`/api/v1/qr-links`, `QrLinkController`)

*(Consolidated from `08-archive/tools/qr-generator/0-Requirements-api-contract.md` and `QrLinkController.java`.)*

Supports long URL / long text hosted shortlinks (`payloadType: URL | TEXT`) and **Temporary (Expiring) QR Codes** (see [[02-features/qr-generator/temporary-qr-codes]]) authenticated via `X-Owner-Token`.

### `POST /api/v1/qr-links`
Creates a hosted or temporary expiring QR shortlink.

- **Request Body (`CreateQrLinkRequest`)**:
```json
{
  "payloadType": "URL",
  "target": "https://example.com/very/long/url...",
  "textContent": "Long text content...",
  "title": "Optional Title",
  "expiresInSeconds": 3600
}
```
- **Constraints**:
  - `payloadType`: `URL` or `TEXT` (required)
  - `target`: max 4,000 characters; must use `http` or `https` protocol (rejects `javascript:`, `data:`, `file:`)
  - `textContent`: max 20,000 characters (UTF-8 NFC normalized)
  - Rate Limit: 60 creates/minute per IP (`app.qr.link.create-rate-limit-per-minute`)
- **Response (`201 Created`, `QrLinkResponse`)**:
```json
{
  "code": "8kX2aZ",
  "shortUrl": "https://qr.acklet.com/q/8kX2aZ",
  "payloadType": "URL",
  "expiresAt": "2027-10-25T13:45:00Z"
}
```

### `PUT /api/v1/qr-links/{code}` & `PATCH /api/v1/qr-links/{code}`
Updates mutable metadata (e.g., title/name or target settings) for an owner-authenticated QR link (`UpdateQrLinkRequest`).

### `GET /api/v1/qr-links/{code}/stats`
Returns status, expiry countdown, and scan statistics (`QrLinkStatsDto`) for `code`.

### `POST /api/v1/qr-links/{code}/disable` & `POST /api/v1/qr-links/{code}/enable`
Immediately expires/disables or re-enables a temporary/hosted QR link for the verified owner (`X-Owner-Token`).

### `POST /api/v1/qr-links/{code}/extend`
Extends the expiration TTL (`+1h`, `+6h`, `+24h`, `+7d`, `+30d`, up to 365 days) for an existing temporary QR link.

### `POST /api/v1/qr-links/{code}/mark-downloaded`
Records initial export/download confirmation for dashboard lifecycle tracking.

### `DELETE /api/v1/qr-links/{code}`
Deletes a temporary/hosted QR link for the verified owner (`X-Owner-Token`).

### `POST /api/v1/qr-links/lookup`
Batch-resolves dashboard metadata and live statuses (`QrLinkLookupRequest` -> `QrLinkSummaryDto[]`) for codes persisted on the user's device.

---

## 3. Dynamic QR Management API (`/api/v1/qr`, `QrManagementController`)

### `POST /api/v1/qr/create`
Creates a new hosted dynamic QR code anonymously without an account.

- **Request Body**:
```json
{
  "type": "DYNAMIC_URL | DYNAMIC_PDF | DYNAMIC_MENU | DYNAMIC_COUPON | DYNAMIC_VCARD | DYNAMIC_MULTI_URL",
  "title": "Summer Campaign 2026",
  "targetUrl": "https://acklet.com/promo",
  "contentJson": "{\"headline\":\"Special Offer\"}",
  "customSlug": "summer-26",
  "password": "optional-pin-or-password",
  "expiresAt": "2026-12-31T23:59:59Z"
}
```
- **Response (`200 OK`)**:
```json
{
  "success": true,
  "data": {
    "code": "summer-26",
    "manageKey": "a9f8e7d6c5b4...",
    "shortUrl": "https://acklet.com/q/summer-26",
    "type": "DYNAMIC_URL",
    "title": "Summer Campaign 2026",
    "targetUrl": "https://acklet.com/promo",
    "hasPassword": true,
    "status": "ACTIVE",
    "scanCount": 0,
    "uniqueScanCount": 0,
    "createdAt": "2026-10-21T00:00:00Z"
  },
  "message": "Dynamic QR code created successfully"
}
```

> [!IMPORTANT]
> The `manageKey` is returned **only once** upon initial creation. The client persists this key in `localStorage` to authorize future updates.

### `GET /api/v1/qr/manage/{manageKey}`
Retrieves configuration and scan metrics for a managed QR code (`DynamicQrResponse`).

### `PUT /api/v1/qr/manage/{manageKey}`
Updates destination URL, title, hosted JSON payload, or passcode settings.

### `POST /api/v1/qr/manage/{manageKey}/pause` & `resume`
Pauses or resumes a dynamic shortlink (`ACTIVE` / `PAUSED`).

### `GET /api/v1/qr/manage/{manageKey}/analytics`
Returns aggregate privacy-first scan metrics (`totalScans`, `uniqueVisitors`, `dailyScans`, `countries`, `devices`, `operatingSystems`, `browsers`).

### `POST /api/v1/qr/manage/{manageKey}/upload-asset`
Uploads an associated binary asset (PDF or menu graphic, max 20 MB) via `multipart/form-data`.

---

## 4. Public Landing Page & Asset Endpoints

- **`GET /api/v1/qr/public/{code}`**: Returns public metadata and content for the landing viewer; omits `targetUrl` and `contentJson` when `hasPassword: true`.
- **`POST /api/v1/qr/public/{code}/verify-password`**: Verifies PIN/password (`{ "password": "..." }`) against BCrypt hash and returns unmasked `QrPublicInfoDto`.
- **`GET /api/v1/qr/public/{code}/assets/{assetId}`**: Streams an asset resource with `Content-Disposition: inline` and verified code ownership.
