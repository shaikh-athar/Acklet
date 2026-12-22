---
title: "Platform Features Map (Feedback, Share, Login, Translate, Suggestions)"
type: overview
status: done
created: 2026-12-16
last_updated: 2026-12-16
owner: "Acklet Platform Team"
related:
  - "[[00-index/README]]"
  - "[[00-index/modules-moc]]"
  - "[[00-index/features-moc]]"
  - "[[03-modules/feedback-system]]"
  - "[[03-modules/share]]"
  - "[[03-modules/login]]"
  - "[[03-modules/i18n-system]]"
  - "[[03-modules/smart-next-step-suggestions]]"
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[05-changelog/CHANGELOG]]"
depends_on:
  - "[[00-index/README]]"
tags:
  - acklet
  - moc
  - features-map
  - architecture
---

# Platform Features Map (Feedback, Share, Login, Translate, Suggestions)

## 1. Overview
- **Purpose:** Central Obsidian Map of Content (MOC) connecting the five cross-cutting platform capabilities in `@acklet/tool-shell`, `@acklet/tool-registry`, Portal (`client/src/`), and Spring Boot (`server/acklet/`): **Feedback**, **Share**, **Login**, **Translate (i18n)**, and **Ecosystem Suggestions**.
- **Reachability:** Linked directly from [[00-index/README]] and [[00-index/modules-moc]].

## 2. Five-Feature Dependency Map

```mermaid
flowchart TD
  Map["Platform Features Map"] --> Feedback["Feedback System"]
  Map --> Share["Share & More Drawer"]
  Map --> Login["Login & Cookie Auth"]
  Map --> Translate["Translate (i18n)"]
  Map --> Suggest["Ecosystem Suggestions"]

  Feedback -->|"UI strings"| Translate
  Feedback -->|"Drawer tile entry"| Share
  Share -->|"UI strings"| Translate
  Share -->|"Drawer state"| Login
  Suggest -->|"UI & Intl"| Translate
  Suggest -->|"Result events"| Feedback
  Suggest -->|"Clipboard capability"| Share
  Login -->|"Shared shell"| Shell["Tool Shell & Registry"]
  Suggest -->|"Manifest capabilities"| Shell
```

## 3. Code & Documentation Audit Summary (2026-12-16)

| Feature | Primary Doc | Status | Key Code Locations | Notes Fixed in 2026-12-16 Audit |
|---|---|---|---|---|
| **Feedback** | [[03-modules/feedback-system]] | Done | `feedback.config.ts`, `feedback-context.service.ts`, `ts-feedback-dialog.component.ts`, `ts-helpful-rating-row.component.ts`, `ts-post-action-feedback-toast.component.ts`, `ts-error-report-link.component.ts`, `PublicFeedbackController.java`, `ToolFeedbackService.java`, `V45`/`V64`/`V65` | Added full Tools-Host 11-step adaptive journey, `stateDiagram-v2`, `/api/feedback` + `/api/feedback/evidence` contracts, and `V64`/`V65` schema; retired outdated Portal-only TODOs |
| **Share** | [[03-modules/share]] | Done | `ts-secondary-drawer.component.ts`, `ts-secondary-drawer.config.ts`, `ts-header-utility-bar.component.ts`, `tool-auth.service.ts` | Created dedicated doc + flowchart for More Bento grid -> Share sub-panel (Copy, Native Share, lazy `qrcode`, Back/Esc) |
| **Login** | [[03-modules/login]] | Done | `tool-auth.service.ts`, `auth-redirect.util.ts`, `ts-profile-menu.component.ts`, `client/src/app/pages/auth/{login,callback}`, `auth.service.ts`, `sync.service.ts`, `AuthController.java`, `AuthService.java`, `JwtTokenProvider.java` | Created dedicated doc + sequence diagram for Google PKCE redirect, HttpOnly cookies, and Tools-Host vs Portal sync boundary |
| **Translate (i18n)** | [[03-modules/i18n-system]] | Done | `tool-i18n.service.ts`, `languages.config.ts`, `i18n/en.ts`, `client/public/assets/i18n/*.json` (26 files), `scripts/check-i18n.mjs` | Fixed leaf key count (`1,988`), `localStorage` key (`acklet.tool.locale.v1`), `LanguageOption` fields, 26-locale status table, and Flowchart |
| **Ecosystem Suggestions** | [[03-modules/smart-next-step-suggestions]] | Done | `capability-graph.ts`, `models.ts`, `manifests/*.ts`, `suggestions.config.ts`, `suggestion-scoring.ts`, `tool-suggestions.service.ts`, `ts-next-step-suggestions.component.ts`, `ts-settings-modal.component.ts` | Updated status to `done`, added Capability Graph Mermaid diagram, and wired `[[03-modules/share]]` + `[[03-modules/feedback-system]]` dependencies |

## 4. Verification Summary (2026-12-16)
- **Docs created:** `3` (`docs/03-modules/share.md`, `docs/03-modules/login.md`, `docs/00-index/features-map.md`).
- **Docs updated:** `6` (`docs/03-modules/feedback-system.md`, `docs/03-modules/i18n-system.md`, `docs/03-modules/smart-next-step-suggestions.md`, `docs/00-index/README.md`, `docs/00-index/modules-moc.md`, `docs/05-changelog/CHANGELOG.md`).
- **Mermaid diagrams added/verified:** `6` (5 feature diagrams + 1 dependency map in this MOC, all `<= 12` nodes, 0 syntax/HTML errors).
- **Broken links fixed / remaining:** `0` broken wikilinks or relative paths remaining; fixed outdated references in `i18n-system.md` (`1,988` leaf keys, `acklet.tool.locale.v1`, `LanguageOption` fields), `feedback-system.md` (retired outdated Portal-only TODOs), `smart-next-step-suggestions.md` (`status: done`), `modules-moc.md` (15 module count), and `README.md` (`ADR-009`).

## 5. Change History

| date | change | reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-16 | Created `features-map.md` MOC linking Feedback, Share, Login, Translate, and Ecosystem Suggestions with Mermaid graph and audit table | Provide single Obsidian MOC for cross-cutting platform features with zero orphan docs | `docs/00-index/features-map.md`, `docs/00-index/README.md`, `docs/00-index/modules-moc.md` | Delete `docs/00-index/features-map.md` and revert links in `README.md` and `modules-moc.md` |

## Related
- [[00-index/README]]
- [[00-index/modules-moc]]
- [[00-index/features-moc]]
- [[03-modules/feedback-system]]
- [[03-modules/share]]
- [[03-modules/login]]
- [[03-modules/i18n-system]]
- [[03-modules/smart-next-step-suggestions]]
- [[03-modules/tool-shell-and-registry]]
- [[05-changelog/CHANGELOG]]
