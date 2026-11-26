# File Converter — System Specification & Architecture

## Overview
- **Tool Slug**: `file-converter`
- **Name**: `File Converter`
- **Sidebar & Breadcrumb Label**: `File Converter`
- **Heading**: `File Converter`
- **Subdomain**: `file-converter.acklet.com` (locally: `file-converter.localhost:4200`)
- **Direct Route**: `/tools/file-converter`
- **Conversion-Specific Routes**: `/convert/:pair` (e.g., `/convert/png-to-webp`, `/convert/srt-to-vtt`, `/convert/vcf-to-csv`, etc.)
- **Status**: Production Live
- **Requires Backend**: `false` (100% Client-Side)
- **Accent Color**: `blue` (`#2563EB` light / `#3B82F6` dark, hue: 221)

## Conversion Engine Architecture & Reliability Tiers (Phases 0–9)

### 1. Engine Tiers & Registry Integration
- **Catalogue Audit**: All 222 conversion pairs categorized and synchronized between backend (`server/acklet/src/main/resources/conversions.json`, `backend/file-converter/registry/conversions.json`) and frontend capabilities API (`/api/file-converter/capabilities`):
  - **198 Stable Pairs**: Backed by verified engines (JODConverter, PDFBox, POI, Jackson, ImageIO, Batik, custom parser).
  - **14 Lossy / Layout-Reflow Pairs**: Backed by verified engines with layout differences (e.g., `PDF → DOCX`, `PDF → XLSX`, `PDF → ODT`, `PDF → RTF`, `scanned → OCR`). All visible BETA badges and "Beta:" text removed from UI. Lossy conversions surface an informative notice (`This format may not keep the exact layout.`) with an inline `?` help button that opens a structured inaccuracy guide dialog.
  - **10 Not Offered Pairs**: Blocked from dropdown targets. If dropped into workspace, card shows: `"We can't convert this format yet."` with a `Remove` button.
- **Conversion Options & Customization**:
  - Documents (DOCX, ODT, RTF): Layout fidelity (`editable`, `balanced`, `exact`), Keep embedded images, Page range.
  - PDF to Images: Resolution DPI (150, 200, 300), Page range.
  - Spreadsheets (XLSX, XLS, CSV): Page fit (`fit` = Fit all columns, `actual` = Actual size), Worksheet selection (`all`, `first`, `active`).
  - Data (JSON, YAML, XML to CSV): Data flattening (`flatten` = Nested fields become separate columns).
  - Audio/Video: Audio bitrate (128, 192, 320 kbps), Video resolution (720p, 1080p).
  - Delivery: Automatic ZIP delivery selection for >3 files or when converting PDF to raster images.

### 2. Error Experience & Security Standards
- **Zero Technical Leakage**: No internal library names (POI, JODConverter, PDFBox, Jackson, TwelveMonkeys, Batik, jsoup), daemon ports, or stack traces are ever exposed to the user in UI, API responses, or toast messages.
- **Card-Only Friendly Messages**:
  - Temporary Failure: `"We couldn't finish this file. Try again in a moment."` with single `Retry` button (2-second cool-down, disabled during retry). No error toasts.
  - Engine Unavailable: `"This conversion is not available right now. Choose another format."` with `Change format` button.
  - File Problem: `"This file is password protected."`, `"This file is corrupted or unreadable."`, or `"This file is empty."` with `Remove` button.
  - Not Offered: `"We can't convert this format yet."` with `Remove` button.
- **Card Text Wrap**: Card footer size text enforces `white-space: nowrap; flex-shrink: 0;` while error text uses `min-width: 0; overflow-wrap: break-word;` preventing layout breakage.

### 3. Automated Test Suite (Corpus Integration Tests)
- `CorpusConversionIntegrationTest.java`: 49 comprehensive integration tests verifying:
  - Phase 1 & 8: Error handling for corrupted PDF (`CORRUPTED_FILE`) and password-protected PDF (`PASSWORD_REQUIRED`).
  - Phases 2–5: Stable office documents, spreadsheets, data structures, vector images, subtitles, and contact cards.
  - Phase 6: Beta conversions verified for >= 85% text similarity and non-zero byte payloads.
  - Phase 8: Registry validation ensuring every tested pair has an engine declaring support and planned entries remain guarded.

## UI Alignment with Image Compressor & Image Converter Standard
The File Converter UI is fully unified with Acklet's studio standard (Image Compressor and Image Converter layout reference):
1. **Accent Rules**:
   - The File Converter accent is unified to Acklet Blue via `--tool-accent` (`#2563EB` in light mode, `#3B82F6` in dark mode, hue 221).
   - The accent is strictly restricted to: the primary CTA button (`Convert N Files →`), the selected option (radio card or segment), the progress bar, and focus rings (`:focus-visible`).
   - Secondary buttons (`Add Files`), dropdowns, badges, and header actions use neutral surface and border tokens with no accent fill.
   - Empty state uses a neutral card surface behind the dotted border; accent tint is applied only to the icon tile and the "Select Files" button (olive/green background tint completely removed).
   - Document-only data (such as structure lines and Review pills) is strictly suppressed when the file input is an image.
2. **Workspace Header (Harmonized with Image Compressor Standard)**:
   - Header contains `Acklet / File Converter` breadcrumb, Tool / About / How to use / FAQ / Related tabs, Share, Save, and theme toggle. Top navbar remains permanently visible and pinned during workspace scrolling.
   - Pinned Action Header (`.stage-header-bar`):
     - Remains sticky during gallery scrolling with a frosted glass blur backdrop (`backdrop-filter: blur(16px) saturate(160%)`), light (`rgba(255, 255, 255, 0.88)`) and dark (`rgba(24, 24, 27, 0.88)`), border, and soft shadow (`.stage-header-bar.is-scrolled`).
     - Dynamic list heading with `n / 20` stage count pill directly beside the heading:
       - 0 files: empty landing hero is shown.
       - Uniform type: plural action form (`PDFs to Convert`, `Documents to Convert`, `Spreadsheets to Convert`, `Presentations to Convert`, `Images to Convert`, `Subtitles to Convert`, `Contacts to Convert`). Never uses "Images" if files are not images.
       - Mixed types: `Files to Convert`.
       - Heading has unique accessible id `file-converter-stage-heading` with `aria-live="polite"`.
     - Right-aligned actions in strict order:
       - `Add Files` split button with chevron dropdown listing sources in order: `This device` (enabled, icon `monitor-smartphone`), `Google Drive`, `Dropbox`, `OneDrive`, and `Clipboard` (disabled with `Coming soon` badges).
       - `Clear` ghost button (neutral text and `trash-2` icon).
   - Removed the "More" dropdown and instruction line under the heading completely, matching Image Compressor.

3. **File Cards & Format Icon Typography (Lucide Primitives & Custom Format Assets)**:
   - Unified Card Surface:
     - Header row (`.card-top-header`), thumbnail frame (`.card-thumb-frame`), and card body (`.card-body`) share the exact same background color (`#FFFFFF` in light mode, `#18181B` in dark mode, or `transparent` inheriting directly from `.studio-image-card`), establishing a continuous, seamless, ChatGPT-inspired card surface without disjointed color splits or inner gray boxes.
     - Top-right close button ('X'): hidden by default (`opacity: 0; pointer-events: none;`) and smoothly revealed only on card hover (`opacity: 1; pointer-events: auto;`).
     - Single-line truncated filename with inline pencil edit button. In rename mode: inline input, check, and cancel buttons.
     - "Custom" badge pill (`.custom-pill`) appears when custom conversion options are set for this file.
   - Format Icon Resolution:
     - **Lucide format icons**:
       - `json` → `file-braces` (`LucideFileBraces`) with gold/amber accent (`#D97706`)
       - `html` → `code-xml` (`LucideCodeXml`) with orange accent (`#EA580C`)
       - `yaml`, `yml` → `file-sliders` (`LucideFileSliders`) with violet accent (`#7C3AED`)
       - `doc`, `docs`, `docx` → `file-text` (`LucideFileText`) with blue accent (`#2563EB`)
     - **Custom format assets** (integrated into `tool-shell/src/components/icons/` and `public/assets/icons/formats/`):
       - `excel` (`xlsx`, `xls`) → `excel.png` / `file-spreadsheet`
       - `csv` (`csv`, `tsv`) → `csv.png` / `file-spreadsheet`
       - `powerpoint` (`pptx`, `ppt`) → `powerpoint.png` / `presentation`
       - `markdown` (`md`, `markdown`) → `markdown.png`
       - Fallback document / PDF → `file-text` (`LucideFileText`)
       - Images → `image` (`LucideImage`)
       - Fallback generic format → `file` (`LucideFile`)
   - Thumbnail / Document Preview Frame (`.card-thumb-frame`):
     - Clean, solid background unified with card surface; transparency checkerboard is strictly reserved for image files with alpha transparency.
     - Center Document Icon: High-resolution format icon with bold format label underneath (e.g. bold "CSV", "XLSX", "PDF", "JSON", "YAML"), without circular gray badges.
     - Center preview badge overlay is completely removed; hovering the thumbnail frame subtly translates Y (`-2px`) with icon scaling (`1.08`).
     - Clicking the thumbnail on the output screen opens the in-app document preview modal with 500ms smooth transition.
   - Card Body / Action Area:
     - Workspace Screen (Pre-conversion):
       - Formatted file size on left, conversion trajectory `{Source} → {Target}` with accent color on right.
       - Action row:
         - `[Customize icon]` button (`sliders-horizontal`, 40x40px, visible on hover/focus, opens per-file Customize modal).
         - `[Convert]` button (primary button, 40px height, full remaining width).
     - Output Screen (Result Page):
       - Cluttered size/page metrics text line (`32 KB → 32.6 KB · 1 page`) is completely removed.
       - **Result Card Action Row (3 Buttons)**:
         - **Successful Conversions**:
           1. `[Convert again]` (`btn-secondary btn-convert-again`, icon `rotate-ccw` 14px, flexible remaining width; resets file to queued and navigates to workspace).
           2. `[Save]` (`card-btn-save`, primary blue square button 36x36px, icon `download` 16px only, without text label; downloads converted file).
           3. `[Share]` (`card-btn-share`, square outline button 36x36px, icon `share-2` 15px; native share or clipboard feedback).
         - **Failed Conversions**:
           - File name with format icon.
           - Specific 1-2 lines user message (e.g., `"We couldn't find a table in this file, so there is nothing to put in a spreadsheet."`, `"We couldn't read enough text from this file to convert it."`, `"This file is password protected."`).
           - Single action: `"Choose another format"` (`btn-change-format`, icon `refresh-cw`). Zero download or save buttons.
   - Gallery Grid & "Add More" Tile (4 in a row desktop, responsive):
     - Both workspace gallery grid and output gallery grid enforce a clean 4-column responsive layout (`repeat(4, minmax(0, 1fr))` on desktop >=1024px/1280px, 3 on tablet, 2 on landscape mobile, 1 on small mobile). When only 1 or 2 cards exist, they remain standard size (~240px wide) without stretching to giant widths.
     - "Add More" dashed card in grid displaying `(n slots available)` with 46px circle icon and matching 250px height.

4. **Output Screen (Result Page)**:
   - Header row:
     - Headline `<h2>Your files are converted.</h2>` matching typography `22px, font-weight: 700, letter-spacing: -0.02em`.
     - Privacy caption: `Files are deleted automatically after 1 hour.`
     - Combined `Download` primary control pill with chevron dropdown:
       - Left button: `Download` / `Download all` with download icon.
       - Right button: chevron trigger with thin divider border opening destination dropdown.
       - Custom Acklet dropdown panel (`.save-to-dropdown-panel`) listing destinations:
         1. `Download to device` (icon `monitor-smartphone`, downloads all files as ZIP or single file)
         2. `Download all as ZIP` (icon `archive`, visible when `completedFilesCount > 1`)
         3. `Download each file` (icon `download`, visible when `completedFilesCount > 1`)
         4. `Google Drive` (brand logo, "Not set up yet" tag, disabled)
         5. `Dropbox` (brand logo, "Not set up yet" tag, disabled)
         6. `OneDrive` (brand logo, "Not set up yet" tag, disabled)
         7. `Copy to clipboard` (copies converted asset/name, toggles checkmark icon for 2 seconds)
     - Navigation: `Back` text link with left arrow that redirects directly to the main landing screen (clearing session) rather than the customize workspace.
   - **In-App Document Preview Modal (Output Screen Only)**:
     - Preview is restricted to the output screen. Clicking any completed output tile (or pressing Enter / Space on the tile, which exposes `role="button"` and `tabindex="0"`) opens the preview modal within 0.5 seconds using the completed job's `outputFileId` (never the input file ID). Inner tile actions (Download, Share, Convert again, Rename, Remove) stop event propagation and never open the popup.
     - Uses shared modal motion tokens (`--ts-modal-dur`, 0.5s opacity and transform on open/close). Escape key, Close ('X') button, or outside backdrop click closes the modal; keyboard focus is trapped inside the dialog while open and returns to the originating tile upon close.
     - Header: format badge tag, clean output display name (no internal IDs), formatted size, actual PDF page count indicator (`1 page`, `N pages`) when output is PDF, Download button, and Close button.
     - Stage viewer support:
       - **Images** (`PNG`, `JPG`, `WebP`, `BMP`, `GIF`, `TIFF`, `ICO`, `SVG`, `AVIF`): Centered image fetched as a `Blob` from the job's output endpoint and scaled to fit within viewport.
       - **PDF**: Embedded viewer via same-origin blob/inline stream with actual page count indicator.
       - **HTML**: Sandboxed iframe (`sandbox=""` with no scripts, no forms, and no same-origin access).
       - **Markdown (MD)**: Rendered headings, ordered/unordered lists, fenced code blocks, inline formatting, and safe HTTP(S)/mailto links with all HTML tags escaped.
       - **TXT**: Monospace viewer showing up to the first 200 KB, displaying `"Showing the first part of the file."` when truncated.
       - **Other formats without compatible platforms**: Icon, display name, format, size, and `"This format opens only on your device. Use Download."`.
     - **Online Platform Footer Row (`Open in ...`, single Download button in header)**:
       - Single-source-of-truth registry (`config/platform-registry.config.ts`) maps compatible platforms:
         - Documents (`DOCX`, `DOC`, `ODT`, `RTF`): `Open in Google Docs`, `Open in Word Online`.
         - `PDF`: `Open in Google Docs` (alongside embedded PDF viewer).
         - Spreadsheets (`XLSX`, `XLS`, `ODS`, `CSV`, `TSV`): `Open in Google Sheets`, `Open in Excel Online`.
         - Presentations (`PPTX`, `PPT`, `ODP`): `Open in Google Slides`, `Open in PowerPoint Online`.
         - Images, `TXT`, `MD`, `HTML`, and data/subtitle/contact/geo/`EPUB` formats: No footer row (Download once in modal header).
       - Unconfigured platforms: Buttons stay visible, disabled, with a compact `"Setup needed"` badge beside the label (no `"Online opening isn't available yet"` footer text).
       - Configured platform flow (`/api/file-converter/platforms/*`): Prompts consent (`"This copy is stored in your Google or Microsoft account. Acklet deletes its own copy after 1 hour."`) before first upload, verifies output SHA-256 parity against the downloaded converted file, obtains scoped OAuth token (`drive.file` for Google Drive, `Files.ReadWrite` for OneDrive), stores session tokens encrypted via AES-GCM without logging, transitions button states (`Uploading` with thin progress bar → `Opening…` → `Opened` → `Idle`, or `Failed`), opens returned `webViewLink` / `webUrl` in a new tab, and purges Acklet copies after 1 hour (`jobTtlMinutes=60`).
   - Zero completion popups or toasts when conversion finishes.

5. **Output Content Validation (No Empty Output Files)**:
   - Every conversion validates real output content before marking a job as `DONE`:
     - **Spreadsheets** (`XLSX`, `CSV`, `ODS`): Requires at least one table with at least one data row (header + >= 1 data row). If no table exists, fails with `"We couldn't find a table in this file, so there is nothing to put in a spreadsheet."`.
     - **Documents** (`DOCX`, `DOC`, `ODT`, `RTF`, `HTML`, `MD`, `TXT`, `PDF`): Extracted text cannot be empty and must retain >= 80% of source words. If not, fails with `"We couldn't read enough text from this file to convert it."`.
     - **Presentations** (`PPTX`, `ODP`): Must contain at least one slide with text or an image.
     - **Images**: Decodes successfully and has non-zero width and height.
   - Zero-byte or header-only files are deleted immediately (`Files.deleteIfExists(outputPath)`); failed conversions never produce a downloadable file.

6. **Settings Panel & Per-File Customization**:
   - Title: "Conversion Settings". Subtitle: "Applies to all files".
   - Full-height sidebar container (`calc(100dvh - var(--header-height, 64px) - 2 * var(--shell-padding, 12px) - var(--shell-gap, 12px) - 36px)`, min-height 520px) matching the Image Compressor workspace layout. The inner card stretches to the bottom CTA and trust caption (`height: 100%`) without leaving awkward empty gaps.
   - Section "CONVERT EACH FILE":
     - Single "Apply to all ({TYPE})" custom Acklet dropdown above the list when all selected files share one type.
     - Unified smooth-scrolling body (`.sidebar-scrollable-body`) accommodating any number of files with smooth custom scrollbar.
     - Per-file target row:
       - Displays format icon before the file name.
       - File name and source format pill.
       - "Convert to" custom Acklet dropdown (not system `<select>`), showing tested target formats with a "Recommended" badge on the right side of the recommended target.
       - Smart upward opening (`.opens-upward`) for dropdowns positioned near the bottom of the viewport to prevent overflow clipping.
       - Duplicate controls (Layout Fidelity, Options, Page Range, Delivery, etc.) are removed from the sidebar to eliminate clutter since each file is customized via its own modal.
   - Primary CTA: full-width "Convert 1 file →" / "Convert N files →" with trust notice "Files are deleted automatically after 1 hour." (12px, muted).
   - **Per-File Customize Modal**:
     - Opened via the `sliders-horizontal` button on each card (always visible, 36x36px with 15px icon).
     - Header: Displays source format icon, "Customize {fileName}", and prominent highlighted trajectory pill (`PDF → DOCX`).
     - Body: Clean, compact single-line segmented controls without accordion or collapsible wrappers:
       - **Layout Fidelity**: 3-segment single row (`Editable text` | `Balanced` | `Exact layout`).
       - **Options**: Compact checkbox rows for "Keep embedded images" and "OCR for scanned pages".
       - **Page Range**: Clean single-line input field.
       - **Worksheets / Indentation / DPI / Quality / Resize**: Clean single-line segmented controls or sliders appearing only when applicable.
       - Body is fully scrollable (`max-height: calc(85vh - 130px); overflow-y: auto;`) with smooth custom scrollbar.
     - Footer: "Reset" (ghost) and "Done" (primary) buttons with 0.5s modal transition.
5. **Minimal Hero Dropzone & Rotating Headline (Harmonized with Image Compressor)**:
   - Seamless landing canvas floating against the ambient background matching Image Compressor's pixel geometry, spacing tokens, and typography:
     - **Rotating Headline**: Dynamically rotates conversational value statements using `RotatingHeadingComponent` on a 5000ms interval with a 700ms `cubic-bezier(0.2, 0.6, 0.2, 1)` slide and 6px blur transition (pauses on hover and keyboard focus, statically displays first line under `prefers-reduced-motion`):
       1. "Convert Word to PDF in one click."
       2. "Turn Excel sheets into CSV."
       3. "Make PDFs editable in Word."
       4. "Turn slides into PDF."
       5. "Convert images to PDF."
     - **Combined Select Files Button Pill & Source Dropdown**:
       - Continuous pill control (`.hero-select-control-group`) with height `48px`, border-radius `999px`, and unified hover/focus states.
       - Left trigger: `.hero-select-btn` (icon `plus`, label `Select files`, opens file picker with registry accept list).
       - Right trigger: `.hero-select-chevron-btn` (width `44px`, thin divider border, toggles vertical source menu).
       - Vertical source menu (`#file-source-vertical-menu`) listing 5 sources in exact order:
         1. `This device` (enabled, icon `monitor-smartphone`, launches file picker).
         2. `Google Drive` (disabled, "Coming soon", official brand logo).
         3. `Dropbox` (disabled, "Coming soon", official brand logo).
         4. `OneDrive` (disabled, "Coming soon", official brand logo).
         5. `Clipboard` (disabled, "Coming soon", icon `clipboard-paste`).
     - **Helper Subtitle Line**: Positioned 12px below the button pill with typography `13.5px`, color `#64748B` (dark `#94A3B8`): `"Works with PDF, Word, Excel, PowerPoint, Images, and other formats."`.
     - **Popular Conversions Stage**:
       - Section label `POPULAR CONVERSIONS` (12px, 600 weight, 0.06em tracking, uppercase) positioned 32px below the helper line.
       - 6-chip crossfade stage (`.popular-crossfade-stage`, 114px height desktop, 160px mobile) arranged in 2 rows of 3 on desktop (`repeat(3, 1fr)`, gap 12px) and 2 columns on mobile (`repeat(2, 1fr)`, gap 10px).
       - Chip format strictly `{Source} → {Target}` (e.g., `PDF → Word`, `Word → PDF`, `Excel → CSV`, `PowerPoint → PDF`, `PDF → JPG`, `Markdown → PDF`) using registry-backed tested pairs.
       - Synchronized 3000ms crossfade cycle with 1000ms soft fade, pausing on hover and focus.
   - **Page Drag-and-Drop**: The entire page wrapper (`.converter-page-wrapper`) acts as the drop target with subtle accent borders on dragover; zero dashed drop cards on the landing page.
   - **Capabilities Integration**: Queries `/api/file-converter/capabilities` to determine tested targets dynamically, filtering out `not_offered` formats and displaying beta warnings with limit text for beta pairs.
   - **Multi-file handling**: Validates each file against registry capabilities; unsupported files show card-level errors while valid files proceed.
   - **Folders**: Detected and flagged with card-level message: *"Folders are not supported yet. Add the files inside."*
6. **Related Documentation**:
   - [docs/image-converter.md](image-converter.md): Companion image conversion tool specification and architecture.
   - [docs/api/file-converter-api.md](api/file-converter-api.md): File Converter REST API and engine capabilities.
7. **Visual Consistency Artifacts**:
   - Full side-by-side screenshot comparisons are cataloged in `tests/visual/` across 1440px and 390px viewports in both light and dark themes.

## Tool Separation & Isolation
- **Independent Identity**: Completely separated from `Image Converter`.
- **Registry Manifests**:
  - `FILE_CONVERTER_MANIFEST` for File Converter (`file-converter`, `converter`).
  - `IMAGE_CONVERTER_MANIFEST` for Image Converter (`image-converter`, `img-converter`).
- **No Shared Overwrite**: Each tool maintains its own distinct routes, page headings, breadcrumbs, and metadata.

## Landing Page Redesign
Inspired by the clean simplicity and focused visual hierarchy of modern utilities (such as iLoveIMG/iLovePDF):
1. **Centered Minimal Hero**: Open, airy layout with generous whitespace and zero decorative clutter.
2. **Typography**: Clean `File Converter` heading and a natural description: `"Convert files between popular formats quickly and securely."`
3. **Primary Action**: Prominent `Select Files` button with explicit `#FFFFFF` text/icon contrast in default, hover, active, focus, and disabled states.
4. **Drag & Drop**: Small instruction `"or drop files here"`. Full-screen drop overlay activates only when files are actively dragged over the viewport.
5. **Subtle Supported Formats**: Compact row listing implemented categories: `Images (PNG, JPG, JPEG, WebP, AVIF, SVG, BMP, TIFF, TGA, ICO, PSD, Camera RAW, HDR, FITS) · Subtitles (SRT, VTT) · Contacts (VCF, CSV) · PDF Output`.
6. **Universal Image Engine**: For complete architecture, codec implementations, format matrix, and accuracy safeguards, see [Image Converter Documentation](image-converter.md).
7. **Contextual Validation**: No permanent upload limit chips. Files exceeding limits (e.g. 50 MB) trigger friendly contextual alert banners at upload time.
8. **Conversion Trade-off Warnings**: Contextual notices in the options sidebar explain feature changes (e.g., transparency loss on JPG, SDR tone mapping on HDR/FITS, Photoshop layer merging).

## Workspace State & Features
- **Left Stage**: Card grid showing file names, sizes, detected magic-byte formats, status, and removal triggers. Features smooth 0.5s entry and exit animations. Non-native browser formats (TGA, TIFF, PSD) utilize rendered raster preview URLs to ensure high-fidelity previews without broken icons, and PDF targets display a dedicated high-contrast document card view.
- **Multi-Frame Animated Conversion**: Genuine multi-frame encoding and decoding between GIF and WebP via `WebpCodec` and `GifCodec`, preserving frame delays, loop count, and disposal methods. Output animation formats display live animated previews and are validated through strict binary inspection.
- **Per-Card Inline File Renaming**: Dedicated pencil button on each card allowing inline renaming with the extension permanently locked and protected.
- **Preview Modal**: Full-screen dialog with zoom/pan, before/after compare slider, header inline rename button (locked extension), 500ms smooth pop-in and dismissal transitions, and a clean 3-column footer with centered converted dimensions (`width × height px`).
- **Centered Empty-State Layout**: Centered viewport layout (`min-height: calc(100vh - 80px)`) balancing headline with rotating word, action button, and popular conversion pills without top-heavy clutter.
- **Bottom-Center Toast Notifications**: Compact, high-contrast bottom-center toast notification system with deduplication, standard timings (2.5s success/info, 3s warning, 3.5s error), and smooth entrance and exit animations.
- **Right Sidebar**: Full-height desktop workspace sidebar (`calc(100vh - 100px)`) with independent card scrolling, pinned action buttons, context-sensitive settings (format selection, synchronized quality slider/presets for lossy formats, lossless format guard, image resize, and single-file output filename accordion).
- **Performance & Motion**: Hardware-accelerated GPU layer rendering (`transform: translateZ(0)`), zero-lag 60fps scrolling, and full `prefers-reduced-motion` compliance.

## Global Drag-and-Drop Overlay (Frosted Glass & Media Focus)
- **ChatGPT-Inspired Frosted Blur**: Replaced old dashed container modals and format chip clusters with a translucent, full-screen frosted glass backdrop (`backdrop-filter: blur(24px)`).
- **Media & Image Focused Visual Center**: Layered card stack in the center featuring an accent-tinted backdrop card and a front vibrant accent card with a crisp white media/photo frame SVG icon.
- **Clear Copy**: Heading `"Add images & media"` with subtitle `"Drop files here to convert instantly"`.
- **Zero-Stuck Lifecycle & Dismissal**:
  - Drops directly on the overlay or anywhere on the window automatically set `dragCounter = 0` and reset `isGlobalDragging` to `false`.
  - Escape key listener and overlay click listeners allow instantaneous dismissal.
  - Viewport boundary detection in `window:dragleave` automatically resets dragging when the cursor exits the window.
  - Dropzone event handlers in `DropzoneComponent` clear dragging and do not swallow drop events.

## Verification & Test Coverage
- **Unit Tests**: 141 tests passing across 9 test suites (`cd client && npx vitest run apps/tool-file-converter`).
- **Monorepo Runner**: `node scripts/verify.mjs -A` passing.
- **Production Build**: Clean compilation with `npm --prefix client run build -- tool-file-converter`.

## Related Documents
- [Image Converter Complete Specification & Architecture](image-converter.md)
- [Tool Readme](../client/apps/tool-file-converter/README.md)
- [Third Party Notices & Commercial Licensing Review](third-party-notices.md)
- [Java Image Processing Evaluation (Future Backend Reference)](java-conversion-evaluation.md)
- [Standalone Tool Architecture](standalone-tool-architecture.md)

---

# Multi-Format File Converter Architecture & Specification

The **File Converter** module provides high-fidelity, structure-aware document transformation across structured documents, spreadsheets, presentations, plain text, and visual outputs for the Acklet platform.

Related Documentation:
* [Standalone Tool Architecture](standalone-tool-architecture.md)
* [UI Design System](ui-design-system.md)
* [Verification Guide](verification-guide.md)
* [Third-Party Notices](../THIRD-PARTY-NOTICES.md)

---

## 1. System Architecture

```mermaid
flowchart TD
    Client["Client UI (tools/file-converter)"] -->|Capabilities & Jobs| Gateway["API Gateway / Controller"]
    
    subgraph BrowserRuntime ["Browser Runtime (Web Worker)"]
        Client -->|On-Device Target| WebWorker["Client Web Worker"]
        WebWorker -->|Local Blob + Shield Note| Client
    end

    subgraph ServerRuntime ["Server Runtime (Reliability Queue Pipeline)"]
        Gateway -->|Server Target| QueuePublisher["Message Producer"]
        QueuePublisher -->|Publish| ConvertExchange["Direct Exchange: fc.convert"]
        
        ConvertExchange -->|fc.convert.office| OfficeQueue["Office Queue (concurrency: 2)"]
        ConvertExchange -->|fc.convert.pdf| PdfQueue["PDF Queue (concurrency: 4)"]
        ConvertExchange -->|fc.convert.image| ImageQueue["Image Queue (concurrency: 8)"]
        ConvertExchange -->|fc.convert.text| TextQueue["Text Queue (concurrency: 8)"]
        
        OfficeQueue --> Worker["Conversion Worker"]
        PdfQueue --> Worker
        ImageQueue --> Worker
        TextQueue --> Worker
        
        Worker -->|Failure / Retryable| RetryExchange["fc.retry"]
        RetryExchange -->|Attempt 1| Retry5s["fc.retry.5s (TTL 5000ms)"]
        RetryExchange -->|Attempt 2| Retry30s["fc.retry.30s (TTL 30000ms)"]
        RetryExchange -->|Attempt 3| Retry120s["fc.retry.120s (TTL 120000ms)"]
        Retry5s -->|Dead-letter replay| ConvertExchange
        Retry30s -->|Dead-letter replay| ConvertExchange
        Retry120s -->|Dead-letter replay| ConvertExchange
        
        Worker -->|Permanent Error or Retries Exhausted| DLQ["Dead Letter Queue: fc.dlq"]
        Worker -->|SSE Updates| SseEmitter["Server-Sent Events /jobs/{id}/events"]
        SseEmitter --> Client
    end
```

### Architectural Principles
* **Two Runtimes, One Single Registry**: A centralized registry governs all capabilities. Conversions run either directly on-device in a background Web Worker (zero server uploads) or across resilient server queues with manual acknowledgments.
* **Corpus-Verified Testing Only**: A pair appears in the user interface **only** when marked `status: "tested"` backed by passing automated corpus or integration tests. Untested or planned pairs remain hidden.
* **Strict Abstraction**: No internal engine, proprietary tool, or third-party library names appear in user interfaces, client diagnostics, API error structures, or public documentation. All public licenses are cataloged in [`THIRD-PARTY-NOTICES.md`](../THIRD-PARTY-NOTICES.md).
* **Privacy by Design**: On-device conversions run entirely in the user's browser, displaying a verified "Processed on your device" note.

---

## 2. Format Support Matrix

### Stable Formats

| Input Format | Output Format | Runtime | Processing Engine | Max Size | Recommendation Score | Description |
|---|---|---|---|---|---|---|
| `DOCX` | `PDF` | Server | `office-to-pdf` | 50 MB | 99 (BEST) | High-fidelity vector PDF with font and margin preservation |
| `ODT` | `PDF` | Server | `office-to-pdf` | 50 MB | 95 | OpenDocument text to vector PDF |
| `RTF` | `PDF` | Server | `office-to-pdf` | 50 MB | 95 | Rich text document to vector PDF |
| `TXT` | `PDF` | Server | `office-to-pdf` | 50 MB | 90 | Plain text to styled document PDF |
| `HTML` | `PDF` | Server | `office-to-pdf` | 50 MB | 90 | Web markup to paginated vector PDF |
| `DOCX` | `DOC` | Server | `office-to-pdf` | 50 MB | 88 | Word document to legacy binary format |
| `DOCX` | `TXT` | Server / Browser | `office-data` | 50 MB | 86 | Clean paragraph extraction without styling |
| `DOCX` | `HTML` | Server / Browser | `office-data` | 50 MB | 89 | Semantic HTML with flowed CSS structure |
| `XLSX` | `PDF` | Server | `office-to-pdf` | 50 MB | 98 | Spreadsheet workbook to printable vector PDF |
| `ODS` | `PDF` | Server | `office-to-pdf` | 50 MB | 95 | OpenDocument spreadsheet to vector PDF |
| `CSV` | `PDF` | Server | `office-to-pdf` | 50 MB | 90 | Delimited tabular data to formatted grid PDF |
| `XLSX` | `CSV` | Server / Browser | `office-data` | 50 MB | 97 | Spreadsheet data export to comma-delimited text |
| `CSV` | `XLSX` | Server / Browser | `office-data` | 50 MB | 98 | Delimited data to structured spreadsheet workbook |
| `PPTX` | `PDF` | Server | `office-to-pdf` | 50 MB | 98 | Slide presentation deck to vector PDF |
| `ODP` | `PDF` | Server | `office-to-pdf` | 50 MB | 95 | OpenDocument presentation to vector PDF |
| `PPTX` | `PNG`, `JPG` | Server | `office-to-pdf` | 50 MB | 93 | High-resolution per-slide raster image exports |
| `PDF` | `PNG`, `JPG` | Server / Browser | `pdf-to-image` | 50 MB | 85 | High-resolution page rasterization (150/200/300 DPI) |
| `PDF` | `TXT` | Server / Browser | `pdf-to-text` | 50 MB | 80 | Clean text stream extraction from digital layers |
| `PNG`, `JPG`, `WEBP`, `BMP` | `PDF` | Server / Browser | `pdf-to-image` | 50 MB | 96 | Image files wrapped into standard page-sized PDF |
| `PNG`, `JPG`, `WEBP`, `BMP` | Inter-image | Server / Browser | `image` | 50 MB | 98 | Lossless or high-quality image format transformation |

---

### Beta Formats

Beta formats are experimental conversions with active automated corpus evaluations. In the user interface, each Beta format is badged with a dedicated **Beta** indicator featuring a tooltip explaining its scope:

| Input Format | Output Format | Runtime | Tier | Corpus Pass Rate | Tooltip / Known Limits |
|---|---|---|---|---|---|
| `DOCX` | `MD` | Browser | Beta | 100.0% | Headings, lists, bold, and tables; complex nested formatting converted to plain text. |
| `PPTX` | `TXT` | Server | Beta | 100.0% | Extracts slide titles, body bullets, and speaker notes in reading order. |
| `PDF` | `DOCX` | Browser | Beta | 100.0% | Text-focused layout; complex columns and shapes may reflow. |
| `PDF` | `XLSX` | Browser | Beta | 100.0% | Ruled or simple aligned tables only; unformatted text ignored. |

---

### What Is Not Offered (and Why)

| Requested Format Pair | Status | Reason for Omission |
|---|---|---|
| `PDF` → `PPTX` | Not offered | Presentation reconstruction requires generative layout synthesis and vector font rebuilding, which cannot currently guarantee high fidelity. |
| `IMAGE` (`PNG`/`JPG`) → `TXT` (OCR) | Planned | General unconstrained OCR without trained domain models currently yields high error rates on handwriting and low-contrast scans. Held until OCR validation reaches >= 95% corpus confidence. |
| `AUDIO` / `VIDEO` conversions | Not offered | Out of scope for document converter. Audio/video codecs require heavy transcoding pipelines handled by specialized media tooling. |
| Encrypted / Password-protected files | Rejected | Cryptographic security prohibits unauthorized conversion without user master key. System cleanly prompts user to remove password before re-upload. |
| Files exceeding 50 MB (Server) / 25 MB (Browser) | Rejected | Enforced hardware safety bounds prevent worker memory exhaustion and preserve responsiveness for concurrent platform users. |

---

## 3. Reliability & Queue Architecture

### Queue Specifications & Concurrency

1. **`fc.convert.office`**: Concurrency limit = 2. Dedicated to heavy office document rendering and layout evaluation.
2. **`fc.convert.pdf`**: Concurrency limit = 4. Dedicated to PDF rasterization and vector parsing.
3. **`fc.convert.image`**: Concurrency limit = 8. Dedicated to raster format transcoding and compression.
4. **`fc.convert.text`**: Concurrency limit = 8. Dedicated to lightweight tabular and text data transforms.

### Retry & Dead-Letter Pipeline

* **Manual Acknowledgments**: Workers invoke `basicAck` only when output storage is finalized.
* **Idempotency Guarantee**: If a worker receives a task for an item already in state `DONE` or `COMPLETED`, the task is immediately acknowledged with zero redundant execution.
* **Progressive Backoff**:
  * 1st failure (retryable) $\rightarrow$ published to `fc.retry.5s` (TTL: 5,000 ms), attempt set to 2.
  * 2nd failure $\rightarrow$ published to `fc.retry.30s` (TTL: 30,000 ms), attempt set to 3.
  * 3rd failure $\rightarrow$ published to `fc.retry.120s` (TTL: 120,000 ms), attempt set to 4.
  * 4th failure $\rightarrow$ published to `fc.dlq` (Dead Letter Queue) with status `FAILED`.
* **Backpressure Throttling**: When the office queue depth exceeds 20 pending items, new office conversion requests are throttled with HTTP 503 (`Retry-After: 30`, error code `QUEUE_UNAVAILABLE`).

---

## 4. Error Mapping & Client Recovery

Every internal error is translated to a clean, helpful message before reaching the client:

| Error Code | Error Category | User-Facing Message | UI Action |
|---|---|---|---|
| `UNSUPPORTED_PAIR` | Permanent | Conversion from this format to the chosen target is not supported. | **Change format** |
| `CORRUPTED_FILE` | Permanent | This file appears to be damaged or incomplete. Please check the file and try again. | Explain issue (no retry) |
| `ENCRYPTED` / `ENCRYPTED_FILE` | Permanent | This file is password-protected. Please remove the password and re-upload. | Explain issue (no retry) |
| `TOO_LARGE` | Permanent | This file exceeds the size limit for this format. | Explain issue (no retry) |
| `OCR_FAILED` | Permanent | Text could not be extracted from this scanned document. | Explain issue (no retry) |
| `TIMEOUT` | Retryable | Conversion took longer than the time limit. Retrying... | **Retry** |
| `ENGINE_BUSY` | Retryable | The converter is at capacity. Retrying in a few seconds... | **Retry** |
| `ENGINE_CRASHED` | Retryable | The converter encountered an unexpected issue and has restarted. Retrying... | **Retry** |
| `TEMP_IO` | Retryable | Storage write failed. Retrying... | **Retry** |
| `QUEUE_UNAVAILABLE` | Retryable | Conversion queue is temporarily unavailable. Please try again shortly. | **Retry** |
| `NO_TEXT_FOUND` / `NO_SELECTABLE_TEXT` | Permanent | No selectable text found. Scanned pages need OCR. | Explain issue (no retry) |
| `NO_TABLE_FOUND` | Permanent | We couldn't find a table in this file, so there is nothing to put in a spreadsheet. | **Choose another format** (no retry) |
| `INSUFFICIENT_CONTENT` | Permanent | We couldn't read enough content from this file to convert it. | **Choose another format** (no retry) |

---

## 5. UI/UX Specifications

* **Accent Presets**: Unified Acklet Blue (`#2563EB` light, `#3B82F6` dark) palette defined in [converter.config.ts](../client/apps/tool-file-converter/src/converter.config.ts).
* **Two-Panel Layout**: Left panel houses the file list and card states (Queued, Converting, Done, Failed); right panel houses conversion settings (`100dvh` bounded sidebar).
* **Preview Modal & Single-Source-of-Truth Platform Buttons**:
  * Clicking any output tile in [file-card.component.ts](../client/apps/tool-file-converter/src/components/document-converter/file-card.component.ts) opens the preview modal within 0.5s with an `Open in` dropdown and a split **Download** + Save dropdown (`#preview-download-save-menu`: Download to device, Google Drive, Dropbox, OneDrive, Copy to clipboard) matching the output screen header.
  * Google OAuth credentials (`GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` or `APP_CONVERTER_PLATFORMS_GOOGLE_*`) are resolved by [application.properties](../server/acklet/src/main/resources/application.properties) from environment variables or a gitignored `.env` file (`spring.config.import`), enabling both **Open in Google Docs / Sheets / Slides** and direct **Google Drive** saves (`app="gdrive"`, preserving filename extension and native MIME type via [PlatformOpenService.java](../server/acklet/src/main/java/com/code/acklet/converter/platform/PlatformOpenService.java)).
  * Unconfigured providers display a disabled button with a `"Setup needed"` pill; **PDF** (rendered inline via browser/PDF.js) and **images** show preview + Download/Save options without the `"Open in"` menu; archive formats (`.zip`, `.rar`, `.7z`, `.tar`, `.gz`) render the `file-archive` icon; data/subtitle/contact/geo/EPUB/archive formats display `"This format opens only on your device. Use Download."`.
  * Opening `.inapp-preview-dialog` focuses the close button cleanly and disables focus outlines on the dialog container (`outline: none !important`).
* **Conversion Failure Popup**:
  * When a single or batch conversion fails (`NO_TABLE_FOUND`, `NO_SELECTABLE_TEXT`, `INSUFFICIENT_CONTENT`, unsupported pairs, encrypted/corrupted files, or transient failures), [converter.component.html](../client/apps/tool-file-converter/src/converter.component.html) opens an accessible `alertdialog` modal (`.inapp-failure-dialog`) explaining the file name, conversion direction (`SOURCE → TARGET`), plain-English cause, and actionable tip (without exposing library names, status codes, internal IDs, or the word `"error"`).
  * Permanent rejections omit `Try again` and guide the user directly to **Choose another format**; retryable failures include both **Try again** and **Choose another format**.
* **Pure-Java DOCX / PPTX / CSV / ODT / RTF Engine Routing & Cancellation**:
  * [TextDocumentEngine.java](../server/acklet/src/main/java/com/code/acklet/converter/engine/TextDocumentEngine.java) preserves paragraphs, headings, bold/italic/underline runs, lists, tables, and embedded images across `DOCX`, `DOC` (OOXML, RTF, HTML, macOS `textutil`, and pure-Java OLE2 `POIFSFileSystem` fallback), `ODT`, `RTF`, `PDF`, `HTML`, `MD`, and `TXT`, renders `PPTX -> PDF / ODT / TXT` with crisp 2.5x rasterization, per-shape composite fallback (`XSLFGroupShape`, `XSLFPictureShape`, `XSLFTable`), and isolated searchable PDF text overlays (never discarding rendered slides on font encoding edge cases), and converts `CSV -> PDF` / `TSV -> PDF` tabular PDFs.
  * [ConverterValidator.java](../server/acklet/src/main/java/com/code/acklet/converter/ConverterValidator.java) validates visual PDF pages (XObjects/images/drawing streams) so image-only and graphic-rich presentation slides convert to PDF without false `"enough text"` failures.
  * [file-card.component.ts](../client/apps/tool-file-converter/src/components/document-converter/file-card.component.ts) and [converter.component.ts](../client/apps/tool-file-converter/src/converter.component.ts) smooth-step displayed conversion progress digit-by-digit (`tabular-nums`) and fast-forward through `100%` before switching to the output screen, while [converter.component.html](../client/apps/tool-file-converter/src/converter.component.html) displays multi-stage inline button loaders (`Getting ready…` → `Preparing…` → `Almost ready to launch…` → `Launched`) directly inside the **Open in** and **Download ▾ → Google Drive** trigger buttons.
  * [PdfBoxEngine.java](../server/acklet/src/main/java/com/code/acklet/converter/engine/PdfBoxEngine.java) supports pure-Java `PPTX -> PNG` and `PPTX -> JPG` rendering (ZIP-packaged for multi-slide decks) when LibreOffice is offline.
  * [EngineRegistry.java](../server/acklet/src/main/java/com/code/acklet/converter/engine/EngineRegistry.java) checks engine availability before routing (`JodConverterEngine` when LibreOffice is running; pure-Java engines when offline). `docx -> odt` and `docx -> rtf` plus `pptx -> pdf/png/jpg/txt/odt` and `csv -> pdf` are `tested` in [conversions.json](../server/acklet/src/main/resources/conversions.json), while `docx -> doc` is excluded from dropdown options and [ConversionFormat.java](../server/acklet/src/main/java/com/code/acklet/converter/ConversionFormat.java).
  * Hovering a converting tile keeps `.card-remove-btn` interactive in [file-card.component.ts](../client/apps/tool-file-converter/src/components/document-converter/file-card.component.ts); clicking it cancels client subscriptions/polling and invokes `POST /api/file-converter/jobs/{id}/files/{fileId}/cancel` (or `DELETE /api/file-converter/jobs/{id}` when stopping the last active item) so workers mark `CANCELLED` without retrying or surfacing a failure modal.
* **Scoped Navbar "Open in" Control**:
  * Provided via [TsNavbarOpenInService](../client/packages/tool-shell/src/services/navbar-open-in.service.ts) and rendered in [ts-topbar.component.ts](../client/packages/tool-shell/src/components/topbar/ts-topbar.component.ts) ONLY for File Converter (zero markup/layout impact on Image Converter, Image Compressor, or other tools).
  * Placed left of `Share` and `Save` in the desktop right zone (`>=900px`) without shifting Share, Save, or Theme Toggle; moves inside `.ts-nav-panel` under `<900px`.
  * Disabled with `"Select a file first"` when no modal is open and no output card is focused/clicked; clears on `Clear`, `Remove`, `Back`, or `Convert again`.
  * Reads stored output bytes, display name, and SHA-256 directly without re-converting or touching the original input file, guarded by once-per-session consent.
* **Unified Motion Token**:
  * Shared in [motion.css](../client/packages/tool-shell/src/styles/motion.css) and [tokens.css](../client/packages/tool-shell/src/styles/tokens.css) across every File Converter dropdown (`Add Files`, `Apply to all`, `Convert to`, `Download ▾`, navbar `Open in`), popover (`.ts-nav-panel`), modal (`Preview`, `Customize`, `Inaccuracy Help`), chevron (`240ms`, `rotate(180deg)`), and header tab switch (`320ms cubic-bezier(0.2, 0.8, 0.2, 1)`, `8px` horizontal slide + opacity).
  * Open: `320ms cubic-bezier(0.2, 0.8, 0.2, 1)` (`scale(0.96) translateY(6px) → scale(1) translateY(0)` for dropdowns/popovers; `translateY(16px) → 0` for modals).
  * Close: `240ms cubic-bezier(0.4, 0, 0.2, 1)` reverse, keeping element in the DOM until close completes (`240ms`).
  * List stagger: `20ms` per item, capped at first 8 items.
  * Reduced motion (`prefers-reduced-motion: reduce`): zero movement (`transform: none`), opacity transitions complete in `80ms` (`< 100ms`).
* **Related Implementation Files**:
  * [converter.component.ts](../client/apps/tool-file-converter/src/converter.component.ts), [converter.component.html](../client/apps/tool-file-converter/src/converter.component.html), [converter.component.css](../client/apps/tool-file-converter/src/converter.component.css)
  * [file-list.component.ts](../client/apps/tool-file-converter/src/components/document-converter/file-list.component.ts), [conversion-settings.component.ts](../client/apps/tool-file-converter/src/components/document-converter/conversion-settings.component.ts), [customize-modal.component.ts](../client/apps/tool-file-converter/src/components/document-converter/customize-modal.component.ts)
  * [motion-token-timing.spec.ts](../client/apps/tool-file-converter/src/motion-token-timing.spec.ts)
