# Acklet — Tool Documentation Editor & Live Preview Architecture

Central technical reference for the modular Tool Documentation Builder, shared public/preview renderer, backend APIs, and Flyway schema.

---

## 1. Architecture Overview

The Tool Documentation Builder lives inside `client/apps/tool-docs` (the Acklet Docs workspace & public documentation host) and persists structured metadata and documentation sections on the `tools` entity in PostgreSQL (`server/acklet`).

The editor is organized into three clear areas:

1. **Tool Information (`activeArea === 'info'`)**: Product identity, category, developer/company, tagline, short description, pricing model, open-source flag, supported platforms, logo/cover image upload or URL, distinct Launch URL vs. Official Website URL, external reference docs, GitHub URL, and SEO title/meta description.
2. **Documentation Builder (`activeArea === 'builder'`)**: Modular section workspace with categorized section templates, inline editing, drag-and-drop and keyboard reordering, duplicate/delete, expand/collapse, undo/redo history, debounced autosave with optimistic concurrency (`docVersion`), and an optional split-screen Live Preview pane.
3. **Live Preview (`activeArea === 'preview'`) & Public Route (`/t/:slug`)**: Dedicated responsive preview stage (Desktop, Tablet `768px`, Mobile `390px`, Full-page, and separate-tab preview `/t/:slug/preview`) powered by the exact same `<app-tool-doc-renderer>` component used on the public Tool Documentation page.

---

## 2. Supported Sections and Block Types

All sections are defined in [tool-doc.model.ts](file:///a:/Acklet/client/apps/tool-docs/src/app/models/tool-doc.model.ts) and [tool-doc-templates.util.ts](file:///a:/Acklet/client/apps/tool-docs/src/app/utils/tool-doc-templates.util.ts):

### Essential Sections (14 types)
1. `overview` — Summary prose and "Best suited for" audience callout.
2. `features` — Key Features with icon selection (`sparkles`, `zap`, `shield`, `code`, `layers`, `check`) and toggleable `grid` or `list` layout.
3. `use_cases` — Practical use case cards with optional role/team label.
4. `screenshots` — Multi-image upload/URL gallery (`grid`, `strip`, or `stack`) with accessible `alt` text, optional captions, and click-to-zoom lightbox.
5. `video_demo` — YouTube (`youtube-nocookie.com`), Vimeo (`player.vimeo.com`), or uploaded MP4/WebM demo player with optional title and description.
6. `getting_started` — Numbered step-by-step guide with optional highlighted command/code snippet and one-click copy.
7. `advantages` — Checkmark list of product advantages.
8. `limitations` — Known restrictions with optional category tag (`Performance`, `Auth`, etc.) and clear explanation.
9. `pricing` — Pricing plan cards supporting Free, fixed price + billing period, `Contact for pricing`, `Not specified`, feature bullet list, and recommended highlight.
10. `pros_cons` — Two-column comparison of Strengths (`pros`) and Trade-offs (`cons`).
11. `alternatives` — Cards linking to comparable software tools with optional pricing labels and comparison notes.
12. `comparison_table` — Dynamic columns and attribute rows; blank cells automatically render `Not specified` rather than invented claims.
13. `faq` — Interactive collapsible Q&A accordion (`aria-expanded`, per-question state).
14. `cta` — Conversion banner with headline, supporting copy, primary/secondary buttons, style choice (`primary`, `secondary`, `outline`), and 1-click quick-fill from Launch URL or Official Website URL.

### Custom & Rich Content Blocks (`custom` section + `DocBlockRendererComponent`)
- `paragraph`, `heading1`, `heading2`, `heading3`, `quote`, `callout`
- `bullet_list`, `numbered_list`, `checklist`, `toggle`, `divider`
- `code` (syntax highlighted via `syntax-highlight.util.ts`)
- `table` (pipe-delimited editor grid)
- `image`, `diagram` (workflow/architecture diagram image), `video`, `file`
- `link_card` (external link preview card), `button_cta` (styled action button), `presentation` / `embed` (sanitized HTTPS iframe embed)

---

## 3. Section Data Schemas & Templates

- Section arrays are stored in `tools.doc_sections` (`JSONB`) and serialized as an ordered JSON array of `ToolDocSection` objects (`{ id, type, title, subtitle?, collapsed?, ...typeFields }`).
- **Placeholder Isolation**: `TOOL_SECTION_TEMPLATES` (`16` templates across `7` categories) initialize empty values (`''`, `[]`), while instructional guidance renders only in the editor (`tdb-guidance` and input placeholders). Both the backend snapshot builder and `isSectionEmpty()` omit unfilled placeholder-only sections so placeholder prompts are never published.

---

## 4. Editor Interactions, Autosave & Concurrency

- **Drag-and-Drop + Keyboard Reordering**: Section containers support HTML5 drag-and-drop (`draggable="true"`, dropzone highlight) as well as accessible `Move up` / `Move down` buttons.
- **Undo / Redo**: Captures up to `50` full workspace snapshots (`BuilderSnapshot`) across metadata and modular sections (`Ctrl+Z` / `Ctrl+Y` / `Ctrl+Shift+Z` outside text inputs, plus top bar undo/redo buttons).
- **Autosave & Unsaved Guard**:
  - Edits mark `saveState` `'dirty'` and schedule a `1200ms` debounced `PUT /api/v1/publisher/tools/{slug}/documentation` request for existing tools (manual `Save Draft` / `Ctrl+S` available anytime).
  - Optimistic concurrency checks `docVersion`; stale writes return `409 CONFLICT`, prompting a reload of the server version.
  - `pendingChangesGuard` (`canDeactivate`) and `window:beforeunload` protect against accidental navigation with unsaved edits.

---

## 5. Shared Public & Live Preview Renderer & Draft Isolation

- `<app-tool-doc-renderer>` ([tool-doc-renderer.component.ts](file:///a:/Acklet/client/apps/tool-docs/src/app/components/tool-doc-renderer/tool-doc-renderer.component.ts)) is the single component used by:
  1. Split-screen Live Preview inside `DocsToolEditorComponent`
  2. Responsive Preview Tab (`Desktop`, `Tablet 768px`, `Mobile 390px`, `Full-page`)
  3. Separate-tab Draft Preview (`/t/:slug/preview`, guarded by `docsAuthGuard`, `noindex,nofollow`)
  4. Public Tool Documentation Page (`/t/:slug` and `/docs/t/:slug`)
- **Published Snapshot Isolation**:
  - Publishing freezes all tool metadata and `docSections` into `tools.published_doc_snapshot` (`JSONB`) and sets `status = ACTIVE`.
  - Subsequent draft saves update `tools.doc_sections` and draft metadata columns without modifying `published_doc_snapshot`.
  - Public `GET /api/v1/tools/{slug}` rejects any tool where `status != ACTIVE` or `deletedAt != null` with `404 ResourceNotFoundException`, and reads `published_doc_snapshot` when present.
  - Publisher edits/publishes/unpublishes/deletes and admin moderation actions evict `@CacheEvict("tools_detail")`.

---

## 6. Media Upload & Security Validation

- Uploads go through `POST /api/v1/publisher/tools/{slug}/media?type=IMAGE|VIDEO`.
- Server checks ownership, file size limits (`10 MB` images, max `40`; `100 MB` videos, max `5`), and raw file magic bytes (`JPEG`, `PNG`, `GIF`, `WebP`, `MP4`, `WebM`) before saving under `uploads/tools/{toolId}/{filename}`.
- Public media retrieval (`GET /api/v1/tools/media/{filename}`) serves immutable cache headers plus strict `Content-Security-Policy: default-src 'none'; media-src 'self'; img-src 'self'`.
- `ToolDocumentationSupport` validates all embedded URLs and blocks non-`http(s)` URL schemes (such as `javascript:`) on save; `ToolDocRendererComponent` and `DocBlockRendererComponent` also reject non-HTTP(S) links client-side before rendering.
- `ToolKnowledgeService` returns an empty neutral DTO instead of fabricated claims when no `tool_knowledge` record exists.

---

## 7. Backend API Endpoints & Migration Summary

### Database Migration (`V67__tool_documentation_builder.sql`)
- Adds to `tools`: `launch_url`, `developer`, `seo_title`, `seo_description`, `doc_sections JSONB`, `published_doc_snapshot JSONB`, `doc_version BIGINT`, `published_at TIMESTAMPTZ`.
- Adds table `tool_doc_media` with foreign key to `tools(id)` and indexes on `tool_id` and `filename`.

### Key API Endpoints
| Method & Path | Access | Purpose |
|---|---|---|
| `GET /api/v1/publisher/tools/check-slug?slug=...` | `PUBLISHER`, `ADMIN` | Live slug availability check |
| `GET /api/v1/publisher/tools/{slug}` | Owner (`PUBLISHER`, `ADMIN`) | Load draft tool info, `docSections`, `docVersion`, `hasUnpublishedChanges` |
| `PUT /api/v1/publisher/tools/{slug}/documentation` | Owner (`PUBLISHER`, `ADMIN`) | Save draft metadata & sections with optimistic `docVersion` lock |
| `POST /api/v1/publisher/tools/{slug}/publish` | Owner (`PUBLISHER`, `ADMIN`) | Freeze `published_doc_snapshot` and transition to `ACTIVE` |
| `POST /api/v1/publisher/tools/{slug}/unpublish` | Owner (`PUBLISHER`, `ADMIN`) | Revert `status` to `DRAFT` and evict public cache |
| `POST /api/v1/publisher/tools/{slug}/media` | Owner (`PUBLISHER`, `ADMIN`) | Upload validated image or demo video asset |
| `GET /api/v1/tools/{slug}` | Public | Return `ACTIVE` published tool snapshot (404 for drafts/archived) |
| `GET /api/v1/tools/media/{filename}` | Public | Serve uploaded tool media with CSP sandbox headers |

#### Example Save Documentation Request (`PUT /api/v1/publisher/tools/datalens/documentation`)
```json
{
  "name": "DataLens",
  "tagline": "Fast offline JSON formatter and tree inspector",
  "categorySlug": "developer-tools",
  "pricingType": "FREE",
  "isOpenSource": true,
  "platforms": ["Web", "CLI"],
  "launchUrl": "https://acklet.com/datalens",
  "websiteUrl": "https://acklet.com",
  "docVersion": 1,
  "docSections": [
    {
      "id": "sec-1",
      "type": "overview",
      "title": "Overview",
      "body": "Inspects and validates large JSON payloads directly in the browser.",
      "audience": "Frontend and API engineers"
    }
  ]
}
```

---

## 8. Responsive & Accessibility Behavior

- Responsive grid breakpoints across `720px` (form columns), `1120px` (split builder/preview workspace), plus explicit `Desktop`, `Tablet (768px)`, `Mobile (390px)`, and `Full-page` preview frames.
- Custom dropdowns (`tdb-dropdown`), segmented tabs (`role="tablist"` / `aria-selected`), accordion `aria-expanded` triggers, `<docs-tooltip>` hover/focus labels, screenshot alt-text checklist warnings, and `@media (prefers-reduced-motion: reduce)` support.

---

## 9. Testing Instructions

```powershell
# Frontend unit & workflow tests (tool-docs)
npx vitest run client/apps/tool-docs

# Level A workspace verification (glass constraints, surface scope/isolation, tsc, shared tests)
node scripts/verify.mjs -A

# Production bundle verification
npm --prefix client run build -- acklet-portal

# Backend tool publishing, draft isolation, and controller tests
cd server/acklet
.\mvnw.cmd test "-Dtest=ToolPublishingServiceTest,ToolServiceTest,PublisherControllerTest"
```

---

## 10. Known Limitations & Future Improvements

- Image/video uploads (`uploadToolMedia`) require an existing saved tool draft (`isExisting() === true`), so new unsaved drafts prompt or auto-create a draft on first Save before file upload controls appear.
- Legacy portal pages (`client/src/app/pages/tool-detail/tool-detail.ts` and `workspace/tools/tool-manage/tool-manage.ts`) live in the frozen `acklet-portal` surface and were left untouched per surface-isolation rules; unifying them onto `/t/:slug` is a future cross-surface cleanup.
- Tool entity currently uses optimistic `docVersion` concurrency without a separate multi-version rollback table for `docSections` revision history (only draft vs. frozen `published_doc_snapshot` is stored).

---

## 11. UX Audit & Refinement Summary

A full UI/UX audit and staged polish pass was completed across the Modular Tool Documentation Builder (`docs-tool-editor.component.ts`, `tool-section-editor.component.ts`, `tool-template-library.component.ts`), the Stories Editor (`docs-editor.component.ts`), and the Story Publish Workbench (`docs-publish.component.ts`):

### Key Audit Findings & Fixes
1. **Initial Loading Skeletons & Inline Error Recovery**
   - Added shared `.docs-load-error` and `.docs-skeleton__line--title` styles (`styles/components/skeleton.css`) alongside `isInitialLoading` / `loadError` signals in `DocsToolEditorComponent`, `DocsEditorComponent`, and `DocsPublishPageComponent`.
   - Opening `/tools-admin/:slug`, `/write/:docId`, or `/write/:docId/publish` renders structured layout skeletons while fetching instead of flashing empty-state CTAs or blank fields, and exposes inline **Retry** + navigation escape buttons on fetch failure instead of silent failures or abrupt redirects.
2. **Safe Story Publish Transition & Draft Replay Fix**
   - Updated `DocsEditorComponent.goToPublish()` to create a draft when `!docId()`, flush unsaved/errored block changes (`saveBlocks`) prior to route transition, and disable duplicate clicks via `isPreparingPublish()`.
   - Switched `DocsEditorComponent.ensureDraftCreated()` to `ReplaySubject<string>(1)` so callers subscribing when `createDocument` resolves synchronously receive the created `docId` reliably.
3. **Publish Workbench Visual & Metadata Accuracy**
   - Fixed `DocsPublishPageComponent` status badge class binding (`docs-badge--published` vs. `docs-badge--draft`) and replaced hardcoded `'1 min read'` with a live `estimatedReadTime` computation across title, blocks, and legacy sections.
4. **Content Simplification & Contextual Guidance**
   - Simplified verbose panel descriptions, redundant `(Optional)` labels (preserving `*` on required fields), repetitive feed/SEO explanations, and essay-length placeholders across Tool Info, Story Publish settings, Embed/Alt/Poster modals, and Template Library.
   - Topbar navigation tabs in `DocsToolEditorComponent` shortened to `Tool Info`, `Builder (n)`, and `Preview` with horizontal overflow scrolling (`tool-builder.css`) so tabs stay single-line on narrower viewports.
   - Scoped `ToolSectionEditorComponent.guidance()` to syntax/behavior-specific section types (`requirements`, `shortcuts`, `troubleshooting`, `pricing`, `comparison_table`) so prose/list cards remain clutter-free.
   - Removed deprecated Slash Commands (`/`) and Emoji Picker (`:`) entries from `DocsEditorComponent.shortcutGroups` and replaced them with active shortcuts (`Ctrl+Alt+3`, `Ctrl+Alt+I`, `Ctrl+Alt+V`, `Alt+↑ / ↓`, `Ctrl+Shift+D`, `Ctrl+F`).
5. **Asset Feedback & Undo Recovery**
   - Added `uploadingAsset` (`'logo' | 'cover' | null`) busy state, unsaved-draft upload hint, thumbnail previews (`.tdb-brand-preview`), and undoable `clearBrandAsset()` controls in Tool Information.
   - Wired `removeSection()` in `DocsToolEditorComponent` to surface a guarded 5-second **Undo** toast (`showWithAction`) alongside toolbar/keyboard undo (`Ctrl+Z`).
