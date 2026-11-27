# Complete Tool Documentation Test Script & Sample Dataset (`JSONLens`)

Use this end-to-end sample tool (**JSONLens — Offline JSON Formatter, Schema Validator & Tree Inspector**) to test **every single input field, optional field, toggle, Lucide icon, layout mode, and modular section** across:
1. **Story / Document Editor** (`docs.localhost:4200/write` or `/write/:docId` -> bottom `+` dock -> **Sections**)
2. **Modular Tool Documentation Builder** (`docs.localhost:4200/tools-admin/new` -> **Tool Information** -> **Documentation Builder** -> **Live Preview** -> **Public Tool View `/t/jsonlens`**)

> **Images & Videos Note:** All image and video fields below clearly show both the **Upload** option and **Manual URL / Optional Meta inputs** so you can upload your own local screenshots/clips manually while still testing alt text, captions, and poster frames.

---

## Flow Checkpoints Before Starting

- **Add Sections via `+` Dock (Document Editor)**: Click `+` -> click the last **Sections** button -> confirm smooth popup open animation, crisp rounded corners with slim 4px scrollbar (no arrow buttons), high-contrast **All Sections** active badge, category filter pills, and smooth close transition (`Esc`, `×`, backdrop click).
- **Tooltips & Hover Contrast**: Hover every Lucide icon button (Grip handle, Collapse chevron, Up/Down arrows, Duplicate, Delete, Feature icon picker `Sparkles / Zap / Shield / Code / Layers / Check`, `Feature Grid / Feature List`, Upload chips) and confirm custom pill tooltips appear with crisp contrast.
- **Scroll-to-Top Animation**: Scroll down > 160px in **Edit** mode and switch to **Preview** mode — verify the bottom dock displays the animated `arrow-up-from-dot` button and smoothly glides to the top when clicked.

---

## Part A: Tool Information (For `/tools-admin/new`)

| Field Label | Value to Enter | Notes / Optional? |
|---|---|---|
| **Tool Name \*** | `JSONLens` | Auto-generates slug |
| **Documentation URL Slug \*** | `jsonlens` | Verify green availability check |
| **Tagline** | `Inspect, validate, and format massive JSON payloads 100% locally in your browser.` | Concise 1-liner |
| **Short Description** | `JSONLens is a privacy-first JSON workbench for developers, QA engineers, and API teams. Pretty-print minified payloads, pinpoint exact syntax errors with line/column diagnostics, browse collapsible trees, and convert JSON to CSV or TypeScript types without sending data to a server.` | Appears in Hero + search |
| **Category** | Pick any active category (e.g. `Developer Tools` or `Utilities`) | Custom dropdown (no native select) |
| **Pricing Model** | `Freemium` (or switch to `Free` / `Open Source` to test) | Custom dropdown |
| **Open Source toggle** | Check / Uncheck (`checked` optional) | Optional checkbox |
| **Developer / Company** | `Acklet Studio` | Shown under title |
| **Official Website URL** | `https://acklet.com/tools/jsonlens` | Used by CTA quick-fill |
| **Launch URL** | `https://jsonlens.acklet.com` | Primary launch button |
| **Documentation URL** | `https://docs.acklet.com/jsonlens` | Optional |
| **GitHub URL** | `https://github.com/acklet/jsonlens` | Optional |
| **Supported Platforms** | Select: `Web`, `Windows`, `macOS`, `Linux`, `CLI` | Multi-select pills |
| **Logo Image (Optional)** | *(Add manually via **Upload Logo** or paste image URL)* | Tests Hero avatar |
| **Cover Image (Optional)** | *(Add manually via **Upload Cover** or paste wide banner URL)* | Tests Hero top banner |
| **SEO Title (Optional)** | `JSONLens — Local JSON Formatter, Validator & Tree Viewer` | Check char counter |
| **SEO Description (Optional)** | `Format, minify, validate, and inspect JSON payloads offline in your browser with syntax diagnostics, JSONPath queries, and zero server uploads.` | Check char counter |

---

## Part B: All 16 Modular Documentation Sections (Copy-Paste Data)

Add sections in this order so you test every template card and every optional input.

---

### 1. Product Overview (`overview`)

- **Section Heading**: `Overview`
- **Section intro (optional)**: `Built for engineers who work with complex API responses and config files every day.`
- **What does this tool do?**:
  ```text
  JSONLens parses, formats, validates, and visualizes structured JSON right inside your browser memory. Paste raw API responses, drop 25 MB log dumps, or load a remote URL to get an instant syntax-highlighted document alongside a searchable tree explorer.

  Unlike ad-heavy web formatters that log payloads to remote servers, JSONLens processes every byte offline using Web Workers so tokens, PII, and internal schemas stay strictly on your machine.
  ```
- **Target audience (optional)**: `Backend & frontend engineers, QA testers, API platform teams, and DevOps SREs`
- **Overview visual or clip (optional)**:
  - **Upload / URL**: *(Add image or short MP4 clip manually via **Upload Media**, or paste your own `https://...` URL)*
  - **Visual description (alt text)** *(optional input once URL is set)*: `JSONLens split-pane workspace showing formatted JSON on the left and collapsible tree explorer on the right`
  - **Optional visual caption** *(optional)*: `Split-screen formatted editor and live tree inspector running offline`

---

### 2. Key Features — Grid Layout (`features`)

- **Section Heading**: `Key Features` *(Notice header hides redundant badge when title equals type; try renaming to `Core Capabilities` to test the quiet right-hand tag!)*
- **Section intro (optional)**: `Designed for speed, readability, and zero-trust payload privacy.`
- **Layout Toggle**: Select **`Feature Grid`** (hover over active pill to verify readable dark-on-light/light-on-dark contrast!)

Add **6 features** covering all **6 Lucide icon buttons**:

1. **Feature 1** — Icon: **Zap (`Fast Performance`)**
   - **Feature title**: `Web Worker Instant Parsing`
   - **Description**: `Formats and tree-indexes multi-megabyte JSON files without freezing the browser UI thread.`
2. **Feature 2** — Icon: **Shield (`Security & Privacy`)**
   - **Feature title**: `100% Client-Side Privacy`
   - **Description**: `Zero backend uploads, zero telemetry on payload contents, and safe offline support once loaded.`
3. **Feature 3** — Icon: **Code (`Developer / Code`)**
   - **Feature title**: `Exact Syntax Diagnostics`
   - **Description**: `Pinpoints missing commas, trailing brackets, and invalid escapes with exact line/column highlights.`
4. **Feature 4** — Icon: **Layers (`Modular Workflow`)**
   - **Feature title**: `Interactive Tree & Path Copy`
   - **Description**: `Expand or collapse nested objects, filter keys live, and copy full JSONPath expressions in one click.`
5. **Feature 5** — Icon: **Sparkles (`Highlight / Smart`)**
   - **Feature title**: `Auto-Detect & Smart Repair`
   - **Description**: `Automatically distinguishes strict JSON, JSON5 comments, and newline-delimited NDJSON logs.`
6. **Feature 6** — Icon: **Check (`Verified Capability`)**
   - **Feature title**: `One-Click Format, Minify & Sort`
   - **Description**: `Switch indentation between 2 spaces, 4 spaces, or tabs, minify for production, or sort keys alphabetically.`

---

### 3. Feature List Variant (`features` — List Layout)

*(Optional second features block using the **`Feature List`** template card from the library, or test toggling the section above between `Feature Grid` <-> `Feature List`!)*

- **Section Heading**: `Developer Ergonomics`
- **Section intro (optional)**: `Keyboard-first shortcuts that keep your hands off the mouse.`
- **Layout Toggle**: **`Feature List`**
- **Item 1** — Icon: **Code**
  - **Feature title**: `Keyboard Command Palette (Ctrl+Shift+K)`
  - **Description**: `Run Format, Minify, Escape Strings, Unescape, or Export TypeScript Interfaces from anywhere in the editor.`
- **Item 2** — Icon: **Sparkles**
  - **Feature title**: `Dual-Theme Contrast Tokens`
  - **Description**: `Tuned WCAG AA syntax colors across both Light and Dark themes so long debugging sessions stay readable.`

---

### 4. Use Case Cards (`use_cases`)

- **Section Heading**: `Use Cases`
- **Section intro (optional)**: `Where teams rely on JSONLens during daily engineering work.`

1. **Use Case 1**
   - **Scenario title**: `Debugging Failing REST & Webhook Payloads`
   - **Team / role (optional)**: `Backend Engineers`
   - **Description**: `Paste compact 40 KB webhook logs from Stripe or GitHub to inspect nested metadata and trace mismatched types in seconds.`
   - **Optional visual URL / Attach Visual**: *(Manually upload screenshot or leave blank to verify optional omission)*
   - **Optional resource / example link**: `https://acklet.com/tools/jsonlens?example=webhook`

2. **Use Case 2**
   - **Scenario title**: `Inspecting Sensitive Auth Tokens & Configs`
   - **Team / role (optional)**: `Security & SRE`
   - **Description**: `Safely beautify IAM policies, Kubernetes manifests exported as JSON, and customer records without leaking secrets to public pastebins.`
   - **Optional visual URL**: *(Manual)*
   - **Optional resource / example link**: `https://acklet.com/docs/privacy-guarantee`

3. **Use Case 3**
   - **Scenario title**: `Validating App & API Seed Fixtures`
   - **Team / role (optional)**: `QA Analysts`
   - **Description**: `Catch trailing commas, unescaped newlines, or unexpected null fields before committing fixtures to CI repositories.`
   - **Optional visual URL**: *(Manual)*
   - **Optional resource / example link**: *(Leave blank to test clean omission)*

---

### 5. Screenshot Gallery (`screenshots`)

- **Section Heading**: `Screenshots & Gallery`
- **Section intro (optional)**: `Explore JSONLens in Light mode, Dark mode, and Tree Explorer view.`
- **Layout Toggle**: Test switching between **`Grid`**, **`Strip`**, and **`Stacked`**.

1. **Image 1**
   - **Image File / URL**: *(Upload manually via **Upload Images** or paste URL)*
   - **Accessible description (alt text) \***: `JSONLens formatted editor view in Light theme with syntax highlighting`
   - **Optional caption shown below screenshot**: `Clean split-editor formatting with line diagnostics`
2. **Image 2**
   - **Image File / URL**: *(Upload manually via **Replace** / **Upload Images**)*
   - **Accessible description (alt text) \***: `JSONLens Dark theme tree explorer showing nested array counts`
   - **Optional caption shown below screenshot**: `High-contrast Dark theme tree browser`
3. **Image 3** *(Test Quality Check Warning by leaving alt text blank temporarily, then fill it in!)*
   - **Image File / URL**: *(Upload manually)*
   - **Accessible description (alt text) \***: `JSONLens error banner highlighting an unclosed brace at line 14`
   - **Optional caption shown below screenshot**: `Inline error locator jumping straight to line 14`

---

### 6. Video Demo (`video_demo`)

- **Section Heading**: `Video Walkthrough`
- **Section intro (optional)**: `Watch a 90-second tour from raw payload paste to JSONPath filtering and TypeScript export.`
- **Video Source (YouTube, Vimeo, or MP4/WebM)**:
  - **Option A (Manual Upload)**: Click **`Upload Video`** chip and select a local `.mp4` or `.webm` screen recording + optionally click **`Poster Frame`** to attach a thumbnail image.
  - **Option B (URL Embed Test)**: `https://www.youtube.com/watch?v=dQw4w9WgXcQ` *(replace with your real demo URL when ready)*
- **Optional video title**: `How to Inspect 10 MB API Payloads in Seconds`
- **Optional walkthrough summary**: `Covers auto-detection, live syntax checking, tree search, and keyboard shortcuts.`
- **Optional poster thumbnail URL**: *(Leave blank or paste / upload thumbnail for MP4/WebM)*

---

### 7. Step-by-Step Guide (`getting_started`)

- **Section Heading**: `Getting Started`
- **Section intro (optional)**: `Go from minified JSON to validated schemas in under a minute.`

1. **Step 1**
   - **Action step title**: `Paste or Drop Your JSON File`
   - **Clear instructions**: `Open JSONLens in your browser and paste clipboard text directly into the left editor pane, or drag any .json / .ndjson file onto the canvas.`
   - **Snippet language**: `json`
   - **Optional command or code snippet**: `{"service":"acklet-api","version":2,"features":["offline","schema-check"]}`
   - **Optional Step Screenshot**: *(Click **`Add Screenshot`** to attach an image manually, plus enter Alt text e.g. `Paste area highlighted in editor`)*
2. **Step 2**
   - **Action step title**: `Format & Validate via CLI or Browser Shortcut`
   - **Clear instructions**: `Press Ctrl+Shift+F (Cmd+Shift+F on macOS) in the web workbench, or run the companion CLI check locally in CI pipelines.`
   - **Snippet language**: `bash`
   - **Optional command or code snippet**: `npx @acklet/jsonlens format ./payload.json --check --indent 2`
   - **Optional Step Screenshot**: *(Optional)*
3. **Step 3**
   - **Action step title**: `Export Clean Types for Your Codebase`
   - **Clear instructions**: `Open the Export menu to copy generated TypeScript interfaces or flattened CSV rows ready for spreadsheets.`
   - **Snippet language**: `typescript`
   - **Optional command or code snippet**: `export interface ApiConfig { service: string; version: number; features: string[]; }`
   - **Optional Step Screenshot**: *(Optional)*

---

### 8. Advantages (`advantages`)

- **Section Heading**: `Why Teams Choose JSONLens`
- **Section intro (optional)**: `Measured speed and strict privacy compared to ad-supported online formatters.`
- **Bullet 1**: `Processes payloads 100% locally in Web Workers with zero network requests after initial load.`
- **Bullet 2**: `No login wall, usage quota, or tracking cookies required to inspect production logs.`
- **Bullet 3**: `Actionable syntax diagnostics point to exact token positions instead of generic "Parse Error" alerts.`
- **Bullet 4**: `Full WCAG AA contrast across Light and Dark themes with zero eye-straining neon clutter.`

---

### 9. Limitations List (`limitations`)

- **Section Heading**: `Known Limitations`
- **Section intro (optional)**: `Transparent boundaries so you know when a desktop tool is a better fit.`

1. **Limitation 1**
   - **Limitation headline**: `Browser Tab Memory Ceiling (~150 MB)`
   - **Optional category**: `Performance`
   - **Explanation**: `Extremely large multi-gigabyte log archives should be streamed via jq or the JSONLens CLI rather than loaded into browser RAM.`
2. **Limitation 2**
   - **Limitation headline**: `Requires Modern Web Worker Support`
   - **Optional category**: `Compatibility`
   - **Explanation**: `Legacy embedded webviews with Web Workers disabled fall back to main-thread parsing, which limits responsiveness above 5 MB.`

---

### 10. Pricing Cards (`pricing`)

*(Tests ALL pricing modes + `Recommended` badge + multi-line feature checklist!)*

- **Section Heading**: `Pricing`
- **Section intro (optional)**: `Free forever for browser usage; optional team packs for CI validation and shared schemas.`

1. **Plan 1**
   - **Recommended checkbox**: Unchecked
   - **Plan name**: `Community Web`
   - **Mode Pill**: **`Free`**
   - **Short summary**: `Full offline formatter, validator, and tree inspector for individuals.`
   - **Included features (one per line)**:
     ```text
     Unlimited local formatting & minification
     Syntax diagnostics & tree explorer
     Light & Dark themes
     Zero account required
     ```
2. **Plan 2**
   - **Recommended checkbox**: **Checked (`Highlight as recommended plan`)**
   - **Plan name**: `Pro Workspace`
   - **Mode Pill**: **`Price`**
   - **Price**: `$12`
   - **Billing period**: `month`
   - **Short summary**: `For developers wanting saved schema presets, diffs, and CLI CI reports.`
   - **Included features (one per line)**:
     ```text
     Everything in Community Web
     JSON Schema Draft-2020 validation
     Side-by-side semantic JSON diffing
     CI CLI & team schema presets
     ```
3. **Plan 3**
   - **Recommended checkbox**: Unchecked
   - **Plan name**: `Enterprise Self-Hosted`
   - **Mode Pill**: **`Contact`**
   - **Short summary**: `Air-gapped intranet deployment, SSO, and custom security policies.`
   - **Included features (one per line)**:
     ```text
     Private VPC / Docker deployment
     SAML SSO & audit controls
     Dedicated SLA support
     ```

---

### 11. Pros & Cons (`pros_cons`)

- **Section Heading**: `Pros & Cons`
- **Section intro (optional)**: `An honest balance of strengths and trade-offs.`
- **Strengths (Pros)**:
  1. `Zero data ever leaves your browser memory`
  2. `Fast tree virtualization even on deeply nested arrays`
  3. `Clean syntax error recovery with exact line markers`
  4. `Keyboard-driven workflow without popups or ads`
- **Trade-offs (Cons)**:
  1. `Not built for multi-gigabyte streaming log files inside the web UI`
  2. `No real-time multi-user cursor collaboration yet`

---

### 12. Alternatives Grid (`alternatives`)

- **Section Heading**: `Alternatives & Related Tools`
- **Section intro (optional)**: `Other great options depending on whether you prefer CLI, desktop, or full API suites.`

1. **Alternative 1**
   - **Tool name**: `jq (CLI)`
   - **Optional pricing badge**: `Open Source`
   - **Optional URL**: `https://jqlang.github.io/jq/`
   - **How it compares**: `Unbeatable for shell piping and gigabyte-scale logs in terminals, though it lacks an interactive visual tree.`
2. **Alternative 2**
   - **Tool name**: `VS Code JSON Tools`
   - **Optional pricing badge**: `Free`
   - **Optional URL**: `https://code.visualstudio.com/`
   - **How it compares**: `Great inside an existing IDE project, while JSONLens opens instantly in any browser with zero workspace setup.`
3. **Alternative 3**
   - **Tool name**: `Insomnia`
   - **Optional pricing badge**: `Freemium`
   - **Optional URL**: `https://insomnia.rest/`
   - **How it compares**: `Ideal when you also need to fire HTTP/GraphQL requests; JSONLens stays lighter when you only need payload inspection.`

---

### 13. Comparison Table (`comparison_table`)

- **Section Heading**: `How JSONLens Compares`
- **Section intro (optional)**: `Side-by-side breakdown across privacy, speed, and developer workflow.`
- **Columns (Tools / Plans)**:
  - Column 1: `JSONLens`
  - Column 2: `Legacy Web Formatters`
  - Column 3: `Terminal CLI (jq)`
- **Rows**:
  1. **Attribute**: `Server Uploads Required`
     - `JSONLens`: `Never (100% Local)`
     - `Legacy Web Formatters`: `Often server-processed`
     - `Terminal CLI (jq)`: `Never (Local)`
  2. **Attribute**: `Visual Collapsible Tree`
     - `JSONLens`: `Yes (Virtualized)`
     - `Legacy Web Formatters`: `Basic / laggy on >1 MB`
     - `Terminal CLI (jq)`: `No (Text stream)`
  3. **Attribute**: `Syntax Error Line Locator`
     - `JSONLens`: `Exact token + fix hint`
     - `Legacy Web Formatters`: `Generic line number`
     - `Terminal CLI (jq)`: `Byte offset only`
  4. **Attribute**: `Enterprise SSO` *(Leave Column 2 blank to test `"Not specified"` fallback rendering!)*
     - `JSONLens`: `Enterprise plan`
     - `Legacy Web Formatters`: *(Leave empty -> renders italicized `Not specified`)*
     - `Terminal CLI (jq)`: `N/A`

---

### 14. FAQ Accordion (`faq`)

- **Section Heading**: `Frequently Asked Questions`
- **Section intro (optional)**: `Quick answers on privacy, file limits, and offline support.`

1. **Question 1** *(Default expanded first item in preview)*
   - **Question**: `Does JSONLens store or upload any JSON I paste?`
   - **Answer**: `No. All parsing, formatting, and validation happen strictly inside your browser using local JavaScript Web Workers. Open DevTools Network tab to verify zero payload requests are ever sent.`
2. **Question 2**
   - **Question**: `Can I use JSONLens offline without internet access?`
   - **Answer**: `Yes. Once loaded, core formatting, minification, syntax checks, and tree inspection work without an active internet connection.`
3. **Question 3**
   - **Question**: `What happens when JSON has invalid syntax like missing quotes or trailing commas?`
   - **Answer**: `JSONLens preserves your text, underlines the offending syntax region, and reports the exact line and column so you can fix it immediately.`
4. **Question 4**
   - **Question**: `Can I convert formatted JSON to TypeScript interfaces or CSV?`
   - **Answer**: `Yes, use the Export toolbar action or Command Palette to generate typed interfaces or flattened CSV tables cleanly.`

---

### 15. CTA Banner (`cta`)

- **Section Heading**: `Call to Action`
- **Section intro (optional)**: *(Leave blank to test clean subtitle omission!)*
- **Banner Headline**: `Ready to inspect your next API payload cleanly?`
- **Supporting Text**: `Launch JSONLens right in your browser — no signup, no ads, no server uploads.`
- **Primary Action Button**:
  - Click **`Use Launch URL`** quick-fill (or enter):
  - **Button label**: `Launch JSONLens`
  - **URL**: `https://jsonlens.acklet.com`
  - **Style Pill**: Test switching between **`Primary`**, **`Secondary`**, and **`Outline`**
- **Optional secondary button label**: `Read Privacy Architecture`
- **Optional secondary URL**: `https://acklet.com/tools/jsonlens`

---

### 16. Custom Rich Content (`custom`)

*(Use this section to test every single sub-block type inside `Custom Rich Content`!)*

- **Section Heading**: `Architecture & Technical Appendix`
- **Section intro (optional)**: `Supplemental diagrams, benchmarks, sample schemas, and release notes.`

Add these sub-blocks via the bottom chips (`+ Text`, `+ Subheading`, `+ Code`, `+ Image`, `+ Video`, `+ Callout`, `+ Table`, `+ Diagram`, `+ Link Card`, `+ Button`, `+ Slides Embed`):

1. **`heading2` (Subheading)**:
   - Text: `Worker Pipeline & Memory Budget`
2. **`paragraph` (Text)**:
   - Text: `Parsing runs on a dedicated Web Worker thread so large 10 MB+ JSON structures never block scrolling or typing in the main editor pane.`
3. **`callout` (Callout)**:
   - Text: `Pro Tip: Toggle Syntax Check in the code block header if you are drafting template snippets with placeholder tokens.`
4. **`code` (Code)**:
   - **Language**: `json`
   - **Code**:
     ```json
     {
       "tool": "jsonlens",
       "workerEnabled": true,
       "maxRecommendedFileMb": 50,
       "shortcuts": {
         "format": "Ctrl+Shift+F",
         "minify": "Ctrl+Shift+M"
       }
     }
     ```
5. **`table` (Table — pipe-delimited)**:
   ```text
   Payload Size | Parse Time | Tree Render Mode
   500 KB | < 12 ms | Full DOM
   5 MB | ~48 ms | Virtualized Window
   25 MB | ~210 ms | Virtualized + Lazy Branch
   ```
6. **`image` (Image)**:
   - **File / URL**: *(Upload manually or paste image URL)*
   - **Accessible alt text \***: `Screenshot of JSONLens benchmark chart`
   - **Caption (optional)**: `Benchmark timings measured on desktop Chromium`
7. **`diagram` (Diagram)**:
   - **File / URL**: *(Upload an architecture PNG/SVG manually or paste URL)*
   - **Accessible alt text \***: `Data flow diagram showing UI thread communicating with Web Worker parser`
   - **Caption (optional)**: `Main thread <-> Web Worker message flow`
8. **`video` (Video)**:
   - **Upload Video / URL**: *(Upload an MP4/WebM clip manually or paste `https://www.youtube.com/watch?v=dQw4w9WgXcQ`)*
   - **Caption (optional)**: `Short benchmark recording parsing a 15 MB trace file`
9. **`link_card` (Link Card)**:
   - **Link or button label**: `RFC 8259 JSON Specification`
   - **Destination URL**: `https://datatracker.ietf.org/doc/html/rfc8259`
10. **`button_cta` (Button)**:
    - **Link or button label**: `Download Sample 5 MB JSON Fixture`
    - **Destination URL**: `https://acklet.com/samples/users-5mb.json`
11. **`presentation` (Slides Embed)**:
    - **Presentation or embed URL**: `https://docs.google.com/presentation/d/e/example/embed` *(replace with any real embed URL if testing iframe)*
    - **Title or caption**: `Acklet Engineering Lightning Talk — Fast Client-Side Parsers`

---

## Final QA Verification Checklist

- [ ] **Edit vs Preview Match**: Click **Preview** in `/write/:docId` and test **Desktop**, **Tablet (768px)**, and **Mobile (390px)** frames — confirm all 16 sections render via `<app-tool-section-preview>` cleanly without horizontal overflow.
- [ ] **Theme Toggle (Light & Dark)**: Switch between Light and Dark themes in Acklet Portal Settings and verify every card, sub-card, input border, label, placeholder, active pill, tooltip, and custom scrollbar remains >= 4.5:1 legible.
- [ ] **Reorder, Collapse, Duplicate, Undo/Redo**: Move a feature up/down, collapse a section card, duplicate FAQ, click Trash, and verify `Ctrl+Z` / `Ctrl+Y` restores state cleanly.
- [ ] **Quality Check Modal (Tool Builder)**: Open **Quality Check** in `/tools-admin/:slug` — verify missing image alt text triggers a warning and invalid URLs trigger an error, while omitted optional sections never trigger errors.
