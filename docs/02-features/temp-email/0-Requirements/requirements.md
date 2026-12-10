---
title: "Temporary Email — Requirements & API Specifications"
type: feature
status: done
created: 2026-11-04
last_updated: 2026-12-09
owner: "acklet-tools"
related:
  - "[[00-index/features-moc]]"
  - "[[02-features/temp-email/2-Implementation/service-design]]"
  - "[[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]]"
depends_on:
  - "[[02-features/temp-email/README]]"
tags:
  - acklet
  - feature
  - temp-email
  - requirements
---

# Temporary Email — Requirements & API Specifications

See [[02-features/temp-email/README]] (indexed in [[00-index/features-moc]]) for the feature hub and [[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]] for unified Acklet Blue shell styling.

## 1. Functional Scope
1. **Address Generation**:
   - Query Mail.tm `/domains?page=1` for active domains.
   - Generate cryptographically secure random alphanumeric credentials in client memory (`crypto.getRandomValues`).
   - Create account via `POST /accounts`.
   - Obtain JWT authentication token via `POST /token`.
2. **Inbox Monitoring**:
   - Periodic polling of `GET /messages?page=1` with Bearer token.
   - Page Visibility API awareness and `BroadcastChannel` leader election: throttle/pause polling when hidden or non-leader to adhere to Mail.tm rate limits (`30 req/min`).
3. **Email Retrieval**:
   - Detailed message loading via `GET /messages/{id}`.
   - Automatic status update via `PATCH /messages/{id}` with `{"seen": true}`.
   - Deletion of individual messages via `DELETE /messages/{id}`.
4. **OTP & Verification Link Extraction**:
   - Client-side heuristic parser identifying 4–8 digit numeric codes and uppercase alphanumeric tokens.
   - Exclusion of 4-digit years (1950–2040) and repeating sequences.
   - Extraction of account confirmation links, excluding social and unsubscribe links.
5. **Multi-Inbox Support**:
   - Maintain up to 5 concurrent accounts in browser `localStorage`.
   - 1-click active inbox switching.
6. **Privacy & Security**:
   - Sandboxed iframe HTML rendering in `EmailViewerComponent` using `sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"` (strictly omitting `allow-same-origin` and `allow-forms`). All sender `<script>` elements and `on*` event handlers are stripped during HTML sanitization; `allow-scripts` operates solely inside an opaque `null` origin for parent `postMessage` link-destination inspection without access to parent window state, cookies, or `localStorage`.
   - Neutralization of tracking pixels / 1×1 remote beacons by default.

---

## Related Documents
- [[02-features/temp-email/README]] — Tool Overview.
- [[02-features/temp-email/2-Implementation/service-design]] — Service architecture.
