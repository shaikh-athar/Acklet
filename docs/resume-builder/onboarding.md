---
title: Resume Builder — Guided Onboarding Sequence
type: feature
status: done
created: 2026-12-28
last_updated: 2026-12-28
owner: "Acklet Platform Team"
related:
  - "[[resume-builder/ats-rubric]]"
  - "[[resume-builder/country-standards]]"
  - "[[05-changelog/CHANGELOG]]"
tags: [feature, resume-builder, onboarding, templates]
---

# Resume Builder — Guided Onboarding Flow

## 1. Routes & Flow
Hosted inside `tool-resume-builder` under `ResumeOnboardingShellComponent` (`/resume-builder/start` or `/start` on subdomain), guarded so Steps 2–6 redirect to `/start` when no resume has been parsed yet:

| Step | Route | Screen | Primary Behaviour |
|---|---|---|---|
| 1 | `/start` | `OnboardingUploadComponent` | PDF/DOCX drop zone + country selector (default `India`). Swaps to pulsing skeleton (`opacity 0.4 -> 1`, `1.2s`) with real step labels (`Reading your resume` -> `Finding your sections` -> `Checking the format`) without fake timers. |
| 2 | `/start/score` | `OnboardingScoreComponent` | Verdict headline (`85+ Looks strong!`, `70–84 Pretty good! But there's still potential!`, `<70 Good start. Let's make it stronger.`), `1.2s ease-out` SVG ring + synchronized count-up, and 6 staggered (`120ms`) sub-score bars (`Structure`, `Content`, `Formatting`, `Keywords`, `Education`, `Skills`) using `transform: scaleX(...)` only. |
| 3 | `/start/position` | `OnboardingPositionComponent` | Selectable detected role card + skill chips (`2px` primary border + fading check icon), inline `+ New position` input, `Continue` disabled until selected. |
| 4 | `/start/template` | `OnboardingTemplateComponent` | Country-aware headline (`For [country], these templates get the most interviews!`), 3-card carousel (`scale(1)` center with Acklet Blue `--accent` border, `scale(0.85)` / `opacity 0.4` sides, `350ms ease-in-out`), arrow buttons, keyboard arrows, mobile swipe (`data-no-swipe`), and live `<ts-resume-sheet>` miniature thumbnails rendered with fixed placeholder sample data over decorative card SVG backdrops. |
| 5 | `/start/celebrate` | `OnboardingCelebrateComponent` | Top `<canvas>` confetti burst (~`2.5s`) with static check icon fallback under `prefers-reduced-motion`, auto-advancing after `2.5s` or on tap. |
| 6 | `/start/editor` | `OnboardingEditorComponent` | Live paginated `<app-resume-preview>` (`1 / N` counter + arrows), 5 dark ATS-safe colour swatches (`200ms` selection ring animation), `Continue to edit` -> `/input` pre-filled with parsed data, plus optional `Save your resume (optional)` (`Continue with Google` / `Continue with email`). |

## 2. Template Configurations (`client/packages/shared/src/resume/templates.config.ts`)
| Template ID | Display Name | Country Filter | ATS-safe Palette IDs | ATS Badge |
|---|---|---|---|---|
| `classic` | Classic | All | `charcoal, navy, slate, forest, burgundy` | `ATS-safe` |
| `modern` | Modern Minimal | All | `navy, charcoal, slate, forest, burgundy` | `ATS-safe` |
| `tech` | Tech & Engineering | All | `slate, navy, charcoal, forest, burgundy` | `ATS-safe` |
| `fresher` | Fresher & Graduate | All | `navy, charcoal, forest, slate, burgundy` | `ATS-safe` |
| `executive` | Executive | All | `charcoal, navy, burgundy, slate, forest` | `ATS-safe` |
| `academic` | Academic | All | `burgundy, charcoal, navy, slate, forest` | `Creative, may not parse well` |
| `rirekisho` | Japan Rirekisho | `JP` only | `charcoal, navy, slate, forest, burgundy` | `Formal form, not ATS-safe` |

## 3. Guided Input Workspace (`/input`), Initial Template Chooser (`/templates`) & Output Tailoring (`/output`)
- **Initial Template Chooser (`/templates`):** Clicking `"Start building"` or `"Start blank draft"` on Landing routes to `ResumeTemplateChooserComponent` (`/templates`) first so users select a template, country, and accent before editing; `"Change template"` in the `/input` Live Preview returns here while keeping draft data. Landing preset chips keep direct entry into `/input` with their preset template applied.
- **Collapsible Accordions, Fixed-Height Live Preview & Version Bar (`/input`):** All 8 `/input` sections (`Personal`, `Summary`, `Experience`, `Education`, `Skills`, `Projects`, `Certifications`, `Photo`) are collapsible `ResumeAccordionSectionComponent` panels without a bottom template gallery. The sticky Live Preview panel uses a fixed viewport height (`height: min(820px, calc(100dvh - 104px))` on desktop, `min(560px, 75dvh)` on mobile) with internal vertical scrolling and hidden scrollbars (`scrollbar-width: none`, `::-webkit-scrollbar { display: none }`). `wrapLayoutLines` and `pushBullet` collapse stray newlines and fold final orphan words across `prevWords.length >= 2` (eliminating stranded words like `"seconds."`).
- **Full-Size View-Only Preview Dialog & Customize Visual Gallery (`/output`):** On desktop `/output`, `.rb-preview-pane` and `.rb-score-col` share a matching viewport-constrained height (`min(820px, calc(100dvh - 150px))`) and scroll internally with hidden scrollbars. Opening `"Customize"` renders `<app-resume-template-gallery [compact]="true" [hideHeader]="true" />` (live `<ts-resume-sheet>` thumbnails with filters, Accent swatches, Page size, and `Show full URLs`). `ResumePreviewZoomDialogComponent` mounts on `document.body` (`z-index: 10050`, `max-height: calc(100dvh - 48px)`).
- **Local Photos (400×400 EXIF-Stripped) & Zero Draft Samples:** `"Load sample"` and all draft sample-loading helpers are removed (`"Start with your details, or import a PDF or DOCX."`), keeping the unified `Alex Sample` fixture strictly for template thumbnails (`showPhotoSlotPlaceholder` silhouette only). `photo-processor.util.ts` validates JPG/PNG/WebP (`<= 2 MB`), center-crops/resizes to `400×400 px` on canvas to strip EXIF/GPS metadata locally, preserves photos in `localStorage` across country switches (`US` hides without deleting + shows rule note), positions `Tech & Engineering` photos in-band left, and keeps extracted ATS parse views image-free.
- **Template Gallery & Truth-Locked Tailor:** `ResumeTemplateGalleryComponent` combines Layout, Columns, and Colour dot filters, renders `"ATS-safe"` before `"May not parse well"`, and keeps `"No templates match. Clear filters"` recovery; `/output` hosts `"Tailor for a job"` using `buildTruthLockedTailoring` with per-change `Accept`/`Reject`.

## 4. Change History
| YYYY-MM-DD | Change | Files |
|---|---|---|
| 2026-12-28 | Moved template selection upfront to `/templates` (`ResumeTemplateChooserComponent`), removed `#section-gallery` from `/input` bottom, embedded visual `<app-resume-template-gallery>` cards inside `/output` `Customize`, matched fixed viewport height + hidden scrollbars on `/input` & `/output` preview panes, and fixed `prevWords >= 2` orphan wrapping + internal bullet newline normalization | `client/apps/tool-resume-builder/src/{routes.ts,pages/resume-{template-chooser,landing,input,output}.component.ts,components/resume-template-gallery.component.ts,services/resume-state.service.ts}`, `client/packages/shared/src/resume/resume-layout.util.ts` |
| 2026-12-28 | Implemented collapsible 8-section accordions, Version bar redesign, portal full-size preview dialog with focus trap & zoom footer, removed `"Load sample"` completely, added client `400×400` EXIF-free photo processing & conditional notes, and fixed Classic bullet overlap, `"seconds."` orphan wrapping, repeated `Project:` link labels, Country dropdown trigger/sync, and unified `Alex Sample` fixtures | `client/apps/tool-resume-builder/src/{components/{resume-accordion-section,resume-preview-zoom-dialog,resume-template-gallery,resume-preview}.component.ts,pages/resume-{input,output,landing}.component.ts,services/resume-{state,onboarding}.service.ts,utils/{photo-processor,docx-exporter}.util.ts}`, `client/packages/tool-shell/src/components/ui/resume-sheet/resume-sheet.component.ts`, `client/packages/shared/src/resume/{resume-layout.util,templates.config,validation.util,resume.models}.ts` |
| 2026-12-28 | Consolidated onto unified template config + single shared `<ts-resume-sheet>` renderer (`ts-resume-sheet`) for thumbnails & preview, updated `rirekisho` badge to `Formal form, not ATS-safe`, used brighter `#10b981` gauge green, and compacted above-the-fold CTA spacing | `client/packages/tool-shell/src/components/ui/resume-sheet/**`, `client/apps/tool-resume-builder/src/components/{resume-preview,onboarding/**}.ts`, `client/packages/shared/src/resume/**` |
| 2026-12-28 | Built 6-step Resume Builder onboarding flow (`/start`..`/start/editor`), expanded `RESUME_TEMPLATES` to 7 templates with Japan-only `rirekisho` gating, added pastel SVG card art, and wired shared `@acklet/shared/resume` rubric & layout engine | `client/apps/tool-resume-builder/**`, `client/packages/shared/src/resume/{resume.models,templates.config}.ts`, `client/packages/shared/src/operations.config.ts`, `client/public/assets/resume-onboarding/*.svg` |
