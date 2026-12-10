---
title: "Acklet Feature Documentation Structure Guide"
type: operations # feature | module | decision | overview | operations | changelog
status: done # planned | in-progress | done | deprecated
created: 2026-10-01
last_updated: 2026-12-09
owner: "vault-architect"
related:
  - "[[00-index/README]]"
  - "[[00-index/features-moc]]"
  - "[[06-templates/master-template]]"
depends_on:
  - "[[06-templates/master-template]]"
tags:
  - acklet
  - templates
  - structure
  - conventions
---

# Acklet Feature Documentation Structure Guide

## 1. Basic Information
- **Summary:** Defines folder layout, naming conventions, and frontmatter rules for tool documentation under `02-features/` in `/Users/ayaz/Acklet/docs/`.
- **Purpose:** Replace the legacy `Acklet Vault/Acklet/Tools/DOCUMENTATION_STRUCTURE.md` PascalCase convention with a unified lower-kebab-case structure aligned to `TOOL_REGISTRY` and [[06-templates/master-template]].
- **Scope:** All 17 feature folders in `02-features/` (linked via [[00-index/features-moc]] and [[00-index/README]]).

## 2. Advanced Information
### 2.1 Folder Conventions (`02-features/<slug>/`)
- **Folder Names:** Lower-kebab-case matching canonical `TOOL_REGISTRY` / `client/apps/tool-*` slugs (e.g., `online-clipboard`, `qr-generator`, `data-lens`, `image-compressor`, `timezone-converter`).
- **Two Valid Layouts (avoid empty boilerplate folders):**
  1. **Single-Spec Tools** (`audio-tools`, `color-studio`, `device-studio`, `image-converter`, `passport-photo`, `pdf-tools`, `photo-metadata`, `timezone-converter`, `watermark-remover`): Start with a single `README.md` following [[06-templates/master-template]] (plus topic files like `data-lens`'s `feature.md`/`multi-format.md` only when warranted).
  2. **Multi-File Tool Suites** (`barcode-generator`, `file-converter`, `image-compressor`, `online-clipboard`, `qr-generator`, `temp-email`, `url-shortener`): Anchor with a Master Template `README.md` hub linking into:
     - `0-Requirements/` — `features.md`, `requirements.md`, `library-selection.md`, `api-contract.md`, `phased-breakdown.md`
     - `1-Progress/` — active milestone trackers (`implementation-log.md`, `issues-and-fixes.md`, `phase-*-progress.md`); move completed/bloated historical logs to `08-archive/tools/<slug>/`
     - `2-Implementation/` — `component-tree.md`, `service-design.md`, `styling-guide.md`, `testing-strategy.md`, `deployment.md`
     - `3-Reference/` — `glossary.md`, `faq.md`, `links.md`, `learnings.md`, `benchmarks.md`

### 2.2 Frontmatter & Link Rules
- **Mandatory Frontmatter:** Every `.md` file MUST use the 9 keys from [[06-templates/master-template]] (`title`, `type`, `status`, `created`, `last_updated`, `owner`, `related`, `depends_on`, `tags`).
- **Tool `README.md` Hubs:** Must include Sections `## 1. Basic Information` through `## 9. Change History` and link to [[00-index/features-moc]], relevant `03-modules/*`, and relevant `04-decisions/*`.
- **Links:** Use Obsidian wikilinks for internal vault docs and repo-relative paths (`../../../client/...`, `../../../../client/...`) for code files — never `file:///Users/...` URLs.

## 3. Goals
- Keep every feature folder predictable, easy to navigate in Obsidian and Git, and free of empty placeholder directories.

## 4. What We Have Done
- `2026-12-09` — Updated structure guide from legacy `DOCUMENTATION_STRUCTURE.md` to lower-kebab `02-features/<slug>/` layout and Master Template frontmatter.

## 5. What Remains
- Ensure any newly created tool folders follow this guide and are added to [[00-index/features-moc]].

## 6. What We Need To Do
- Audit new sub-docs for the 9 required frontmatter keys and valid Obsidian wikilinks.

## 7. What Can We Enhance
- Add a pre-commit or `verify.mjs` doc lint check validating frontmatter and links.

## 8. Future Plans
- Graduate single-spec tools into `0-Requirements/`..`3-Reference/` subfolders only when complexity requires splitting.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-09 | Aligned tool structure guide to `02-features/<slug>/` and Master Template | Phase 2 vault restructuring | `06-templates/tool-structure-guide.md` | Restore `Acklet Vault/Acklet/Tools/DOCUMENTATION_STRUCTURE.md` from git history |
