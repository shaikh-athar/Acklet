---
title: "Online Clipboard — External Links & Reference Documentation"
type: feature
status: done
created: 2026-10-20
last_updated: 2026-12-09
owner: "acklet-tools"
related:
  - "[[00-index/features-moc]]"
  - "[[06-templates/tool-structure-guide]]"
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[03-modules/design-system]]"
  - "[[03-modules/subdomain-routing]]"
  - "[[04-decisions/ADR-001-subdomain-routing-and-same-origin-audio]]"
depends_on:
  - "[[02-features/online-clipboard/README]]"
tags:
  - acklet
  - feature
  - online-clipboard
  - reference
---

# Online Clipboard — External Links & Reference Documentation

Hub: [[02-features/online-clipboard/README]] · Catalog: [[00-index/features-moc]].

## 1. Web Standards & Specifications

- **W3C Web Cryptography API**: [https://www.w3.org/TR/WebCryptoAPI/](https://www.w3.org/TR/WebCryptoAPI/) — Hardware-accelerated `AES-GCM` and `PBKDF2` primitives.
- **WHATWG Compression Streams Specification**: [https://compression.spec.whatwg.org/](https://compression.spec.whatwg.org/) — Native browser `CompressionStream('deflate-raw')` utilized by `ZipBuilder`.
- **RFC 6761 (Special-Use Domain Names)**: [https://datatracker.ietf.org/doc/html/rfc6761#section-6.3](https://datatracker.ietf.org/doc/html/rfc6761#section-6.3) — Localhost loopback resolution for `*.localhost` subdomains.
- **WHATWG Server-Sent Events (SSE)**: [https://html.spec.whatwg.org/multipage/server-sent-events.html](https://html.spec.whatwg.org/multipage/server-sent-events.html) — EventSource push protocol.
- **BroadcastChannel API**: [https://developer.mozilla.org/en-US/docs/Web/API/BroadcastChannel](https://developer.mozilla.org/en-US/docs/Web/API/BroadcastChannel) — Same-origin cross-tab communication.

---

## 2. Component Libraries & Design Foundation

- **Spartan UI**: [https://spartan.ng/](https://spartan.ng/) — Accessible headless primitives for Angular (HlmButton, HlmBadge, HlmInput).
- **Lucide Icons**: [https://lucide.dev/](https://lucide.dev/) — Consistent geometric icon suite.
- **qrcode.js**: [https://github.com/soldair/node-qrcode](https://github.com/soldair/node-qrcode) — Canvas/SVG QR generation engine.

---

## 3. Related Acklet Workspace Documentation

- [[00-index/features-moc]] — Central Features MOC indexing all Acklet tools.
- [[06-templates/tool-structure-guide]] — Documentation standards and folder structure for all tools.
- [[03-modules/tool-shell-and-registry]] & [[03-modules/design-system]] — Core shell isolation, architectural principles, and dual-theme rules.
- [Canonical Design Tokens (tokens.css)](../../../../client/packages/tool-shell/src/styles/tokens.css) — Source of truth for surface colors, typography, and spacing tokens.
- [[03-modules/subdomain-routing]] & [[04-decisions/ADR-001-subdomain-routing-and-same-origin-audio]] — Wildcard DNS, reverse-proxy setup, and subdomain routing architecture.
