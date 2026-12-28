---
title: Resume Builder — External ATS Cross-Check (Phase 3c)
status: active
owner: audit-asia
last_updated: 2026-12-26
related_files:
  - client/apps/tool-resume-builder/src/utils/ats-analyzer.util.ts
  - client/apps/tool-resume-builder/src/utils/pdf-exporter.util.ts
  - client/apps/tool-resume-builder/src/utils/resume-layout.util.ts
  - client/apps/tool-resume-builder/src/config/templates.config.ts
  - docs/resume-builder/ats-rubric.md
---

# Resume Builder — External ATS Cross-Check (Phase 3c)

Cross-check of **5 anonymized reference resumes** (2 derived from `tool-resume-builder` presets + 3 across Backend/Cloud, Finance, and Healthcare Operations) generated as real PDFs via `generateResumePdf` (`client/apps/tool-resume-builder/src/utils/pdf-exporter.util.ts`), scored deterministically with our `analyzeResumeAts` (`client/apps/tool-resume-builder/src/utils/ats-analyzer.util.ts`), and tested without bypassing any login, paywall, or CAPTCHA against **3 accessible external ATS checkers/parsers**:

1. **Checker 1 — ApplyMate Free ATS Resume & CV Checker** (`https://apply-mate.com/ats-resume-checker`) — no signup/CAPTCHA; PDF upload returning a 0–100 score across 8 categories (without JD upload field).
2. **Checker 2 — ResumeSquad AI Free ATS Checker** (`https://www.resumesquadai.com/free-ats-checker`) — no signup/CAPTCHA; PDF upload + Target Job Description input returning a 0–100 score across 4 pillars.
3. **Parser Check — OpenResume Resume Parser** (`https://www.open-resume.com/resume-parser`) — no signup/CAPTCHA; `pdf.js` field parser verifying clean PDF text-layer extraction into Contact, Summary, Education, Experience, Projects, and Skills.

> [!NOTE]
> Major commercial checkers **Jobscan** (`HTTP 403` Cloudflare anti-bot + login), **Enhancv** (CAPTCHA + login gate), and **Resume Worded** (CAPTCHA + login/paywall) were excluded without attempting any bypass.

---

## 1. Cross-Check Results Table

| Resume ID | Preset / Field (Country / Stage / Template) | Our ATS Score (Run 1 = Run 2) | Checker 1: ApplyMate (`0–100`, no JD) | Checker 2: ResumeSquad AI (`0–100`, with JD) | OpenResume PDF Parser | Delta (`>5 pts` vs Our Score) | Explanation (Root Cause of Delta & Rubric Accuracy Assessment) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Ref 1** | **Preset #1:** Classic US Senior Frontend Engineer (`US` / `experienced` / `classic` / `letter`) | **97 / 100** (`Strong`, deterministic; KW match `82%` `14/17`) | **86 / 100** *(Machine 15/15, KW 15/20, Quant 13/15, Sections 12/12, Format 9/12, Titles/Dates 9/10, Contact 7/8, Length 6/8)* | **88 / 100** *(Contact 100, Format 80, Content 100, KW 80 — `80%` JD match)* | **Clean** (Name, Email, US Phone, Location, Summary, Education, 2 Jobs, Project, Skills extracted) | **-11 pts** (ApplyMate) / **-9 pts** (ResumeSquad) | 1. **ApplyMate (-11):** Deducted `-3` in *Layout & formatting* (`9/12`) for **pipe `\|` separators** in contact/cert lines, `-5` in *Keyword coverage* (`15/20`, no JD provided — inferred generic React tools like Jest/Docker/AWS), `-2` in *Length* (`6/8`), `-2` in *Quantified* (`13/15`), `-1` in *Contact* (`7/8`, short `LinkedIn` label instead of raw URL), `-1` in *Titles/Dates*.<br>2. **ResumeSquad (-9):** Deducted `-20` in *Formatting* (`80/100`) reporting **`"No bullet markers detected"`** because `pdf-lib` positions `•` as a separate `drawText` element with a `10pt` horizontal gap before text (`resume-layout.util.ts` / `pdf-exporter.util.ts`), which its parser failed to associate with the line. On JD keywords, our `82%` vs its `80%` closely agree (both flagged missing `Docker`, `Kubernetes`, `SQL`). |
| **Ref 2** | **Preset #2:** Fresher India Software Engineer (`IN` / `fresher` / `fresher` / `a4`) | **100 / 100** (`Strong`, deterministic; KW match `100%` `12/12`) | **82 / 100** *(Machine 15/15, KW 15/20, Quant 12/15, Sections 11/12, Format 9/12, Titles/Dates 7/10, Contact 7/8, Length 6/8)* | **79 / 100** *(Contact 100, Format 80, Content 66, KW 94 — `94%` JD match)* | **Partial** (`Name`, `Email`, `Summary`, `Education`, `Experience`, `Project` extracted; `+91` phone & `8.6/10` GPA missed by US-centric regexes; `Location` missed `IN` format) | **-18 pts** (ApplyMate) / **-21 pts** (ResumeSquad) | 1. **ApplyMate (-18):** Penalized `-5` KW (expected Docker/CI/CD/Express without seeing JD), `-3` Titles/Dates (`7/10`, flagged project entry lacking role subtitle), `-3` Format (`9/12`, pipe separator), `-3` Quantified, `-2` Length, `-1` Contact, `-1` Sections.<br>2. **ResumeSquad (-21):** Penalized *Formatting* (`80/100`, `"No bullet markers detected"` — detached `•` draw call) and *Content Quality* (`66/100`, miscounted total bullets as `"All 1 of your bullets"` when 4 bullets existed across Experience + Project). Note also `ResumeSquad` extracted a spurious JD word `"hiring"` as a missing keyword (`"Hiring an entry-level..."`), whereas our `STOP_WORDS` filtered `"hiring"` accurately. |
| **Ref 3** | **Industry #1:** Mid-Career Backend & Cloud (`GB` / `experienced` / `tech` / `a4`) | **99 / 100** (`Strong`, deterministic; KW match `100%` `10/10`, `-1` no projects) | **90 / 100** *(Machine 15/15, KW 17/20, Quant 14/15, Sections 11/12, Format 9/12, Titles/Dates 10/10, Contact 8/8, Length 6/8)* | **87 / 100** *(Contact 100, Format 80, Content 77, KW 100 — `100%` JD match)* | **Partial** (`Name`, `Email`, `Location`, `Education`, `2 Jobs`, `Skills` extracted; `+44 7700 900123` UK phone leaked into `Summary` due to OpenResume US phone regex) | **-9 pts** (ApplyMate) / **-12 pts** (ResumeSquad) | 1. **ApplyMate (-9):** Penalized `-3` Format (`9/12`, pipe separators & `Page 1 of 1` footer text on a 1-page resume), `-3` KW (without JD, suggested Helm/Prometheus/Kafka/SQL), `-2` Length, `-1` Sections, `-1` Quantified.<br>2. **ResumeSquad (-12):** Same detached-bullet parser artifact (`Format 80/100`, `"No bullet markers detected"`) and miscounted `"1 of your 1 bullet"` (`Content 77/100`), while JD keyword coverage matched our `100%` (`100` KW).<br>*Our rubric accuracy note:* Our `extractJobKeywords` missed `"Go"` (2 chars, `< 3` filter without `+#`) and `"distributed"`/`"systems"` (in `STOP_WORDS`), though `10/10` other keywords matched. |
| **Ref 4** | **Industry #2:** Financial Analyst (`US` / `experienced` / `classic` / `letter`) | **98 / 100** (`Strong`, deterministic; KW match `100%` `4/4`, `-1` no projects, `-1` no portfolio) | **87 / 100** *(Machine 15/15, KW 15/20, Quant 13/15, Sections 11/12, Format 11/12, Titles/Dates 9/10, Contact 7/8, Length 6/8)* | **80 / 100** *(Contact 100, Format 80, Content 76, KW 85 — `85%` JD match)* | **Clean** (`Name`, `Email`, US Phone, `Location`, `Summary`, `Education`, `GPA 3.7`, `2 Jobs` extracted; `CFA` cert omitted by parser schema) | **-11 pts** (ApplyMate) / **-18 pts** (ResumeSquad) | 1. **ApplyMate (-11):** `Format 11/12` (fewer pipes without portfolio/project links), `-5` KW (suggested Power BI/Anaplan/GAAP without seeing JD), `-2` Quantified, `-2` Length, `-1` Titles/Dates, `-1` Contact, `-1` Sections.<br>2. **ResumeSquad (-18):** `Format 80/100` (`"No bullet markers detected"`), `Content 76/100`, and `KW 85/100` (extracted domain phrases `financial modeling`, `forecasting`, `budgeting`, `accounting`, `compliance`, `stakeholder management` from single mentions).<br>*Genuine gap in our rubric:* Our `extractJobKeywords` only extracted **4 keywords** (`SQL`, `Tableau`, `Excel`, `financial`) because non-tech domain terms appearing once (`forecasting`, `budgeting`, `accounting`, `sap`, `compliance`, `modeling`) are dropped by `count >= 2` unless in `SYNONYM_GROUPS`. |
| **Ref 5** | **Industry #3:** Healthcare Ops Coordinator (`US` / `10-plus` / `modern` / `letter`) | **98 / 100** (`Strong`, deterministic; KW match `100%` `3/3`, `-1` no projects, `-1` no portfolio) | **86 / 100** *(Machine 15/15, KW 12/20, Quant 13/15, Sections 12/12, Format 11/12, Titles/Dates 9/10, Contact 8/8, Length 6/8)* | **93 / 100** *(Contact 100, Format 80, Content 94, KW 100 — `100%` JD match)* | **Clean** (`Name`, `Email`, US Phone, `Location`, `Summary`, `Education`, `2 Jobs`, `Skills` extracted; `Lean Six Sigma` cert text extracted) | **-12 pts** (ApplyMate) / **-5 pts** (ResumeSquad) | 1. **ApplyMate (-12):** Without seeing the Healthcare Ops JD, penalized `-8` in *Keyword coverage* (`12/20`) expecting EHR tools (`Epic`, `Cerner`, `ICD-10`, `CPT`), plus `-2` Quantified, `-2` Length, `-1` Format, `-1` Titles/Dates.<br>2. **ResumeSquad (-5):** Closest external match (`93` vs `98`; `100%` JD match on `HIPAA`, `patient scheduling`, `auditing`, `budgeting`, `compliance`, `stakeholder management`). Only delta was `-20` on `Format` (`"No bullet markers detected"`).<br>*Genuine gap in our rubric:* Same as Ref 4 — our `extractJobKeywords` extracted only **3 keywords** (`Excel`, `management`, `operations`) from the Healthcare JD, missing `HIPAA`, `compliance`, `auditing`, `budgeting`, and `scheduling` because single-mention non-tech terms are excluded by `count >= 2` and absent from `SYNONYM_GROUPS`. |

---

## 2. Key Findings & Genuine Differences (Do Not Tune Blindly)

1. **Zero Machine-Readability Failures (15/15 on ApplyMate across all 5 PDFs; Clean OpenResume PDF extraction):**
   - `generateResumePdf` produces clean selectable text layers with accurate reading order across `US`, `IN`, and `GB` profiles and `classic`, `modern`, `tech`, and `fresher` templates.
   - OpenResume's US-focused heuristics only missed non-US formats (`+91` Indian phone, `+44` UK phone, `8.6/10` GPA scale, `City, UK` / `IN` location), which reflects OpenResume's US regexes rather than PDF corruption.
2. **Real PDF Export Structural Findings Discovered via External Parsers:**
   - **Detached Bullet Glyph (`•`) in `pdf-exporter.util.ts` / `resume-layout.util.ts`:** Both `ResumeSquad AI` (all 5 PDFs: `"No bullet markers detected"`) and `OpenResume`'s raw token table (`•  |  Managed annual...` split into separate X-coordinates `bulletXPt` vs `textXPt`) saw the `•` glyph detached from the bullet text line. Prefixing `• ` cleanly or keeping consistent spacing in text extraction is worth evaluating, though `pdfjs` / `ApplyMate` still parsed bullets fine.
   - **Pipe Separators (`|`) & Short Link Labels (`LinkedIn` / `Portfolio`):** ApplyMate flagged pipe separators in contact/certification lines on Ref 1–3 and `Page 1 of 1` footers on 1-page resumes (Ref 3), and OpenResume leaves `Profile.Link` blank when the visible anchor text is `"LinkedIn"` instead of a URL string (`showFullUrls: false`).
3. **Where Our Rubric Is More Accurate:**
   - Our `100`-point rubric requires a **real pasted JD** for keyword matching (`10` pts, or `6/10` baseline when absent? — note: currently `8/10` when no JD is supplied), whereas ApplyMate guesses generic industry keywords without a JD (penalizing Ref 5 `-8` for lacking `Epic`/`Cerner` even though the JD did not ask for them).
   - Our `STOP_WORDS` filtered out JD prompt boilerplate (`"hiring"`), whereas ResumeSquad flagged `"hiring"` as a missing keyword on Ref 2.
4. **Where Our Rubric Initially Had a Genuine Gap (Resolved in `#27`):**
   - Initially, `extractJobKeywords` (`client/apps/tool-resume-builder/src/utils/ats-analyzer.util.ts`) dropped single-mention non-tech domain skills (`HIPAA`, `compliance`, `auditing`, `budgeting`, `forecasting`, `accounting`, `SAP`, `Go`) when `count < 2` and absent from `SYNONYM_GROUPS`, leaving Ref 4 (`4` keywords) and Ref 5 (`3` keywords) artificially narrow. This was fixed in `#27` (verified below).

## 3. Post-#27 Verification Run (Re-Scored & Bullet Fix Confirmed)

Following the fixes in `#27` (`client/apps/tool-resume-builder/src/utils/ats-analyzer.util.ts`, `utils/validation.util.ts`, and `utils/pdf-exporter.util.ts`), all 5 reference resumes were re-scored deterministically and regenerated as PDFs:

### 3.1 Post-Fix Internal Scores (`analyzeResumeAts`, Run 1 = Run 2)

| Resume ID | Initial Score & KW Match | Post-#27 Score & KW Match | Newly Extracted Domain Keywords / Changes |
| :--- | :--- | :--- | :--- |
| **Ref 1** *(Classic US Senior)* | `97 / 100` (`14/17`, `82%`) | **98 / 100** (`14/18`, `78%`) | `+1` Contact (`(415) 555-0142` phone regex fixed: `14/15 -> 15/15`); `communication` also extracted from JD. |
| **Ref 2** *(Fresher India)* | `100 / 100` (`12/12`, `100%`) | **100 / 100** (`13/13`, `100%`) | Deterministic (`100/100`). |
| **Ref 3** *(Backend & Cloud GB)* | `99 / 100` (`10/10`, `100%`) | **99 / 100** (`12/12`, `100%`) | **`Go`** (`Go` / `golang`) now extracted and matched alongside `rest`. |
| **Ref 4** *(Financial Analyst US)* | `98 / 100` (`4/4`, `100%`) | **99 / 100** (`10/10`, `100%`) | `+1` Contact (`(212) 555-0188` fixed: `14/15 -> 15/15`); domain keywords jumped from `4` to `10` (`SAP`, `Forecasting`, `Budgeting`, `Accounting`, `Compliance`, `Financial Modeling` all extracted & matched). |
| **Ref 5** *(Healthcare Ops US)* | `98 / 100` (`3/3`, `100%`) | **99 / 100** (`7/7`, `100%`) | `+1` Contact (`(312) 555-0167` fixed: `14/15 -> 15/15`); domain keywords jumped from `3` to `7` (`HIPAA`, `Auditing`, `Budgeting`, `Compliance` all extracted & matched). |

### 3.2 Inline Bullet Fix Verification (`pdf-exporter.util.ts`)
- **`pdfjs-dist` extraction check (Ref 1 regenerated PDF):** All **9** bullet lines (`6` Experience + `2` Project + `1` Certification) now extract cleanly with leading `"• "` inside the same PDF text item (e.g., `"• Led migration of 14 legacy dashboards..."`).
- **ResumeSquad AI re-check (Ref 1 regenerated PDF):**
  - `FORMATTING`: **`80/100` (`1 ERR: No bullet markers detected`) -> `100/100` (`PROTOCOL VALIDATION: OK`)**
  - `Line-by-line` bullet detection: **`0` bullets detected -> all `8` experience/project bullets detected cleanly** (even flagging `"Responsible for optimizing..."` line-by-line).
- **Overall ResumeSquad AI score on Ref 1:** `88 -> 89` (`Contact 100`, `Formatting 100`, `Content Quality 100`, `Keywords 68`).

## 4. Resume ATS Checker vs Resume Builder Parity Cross-Check (5 Reference Resumes)

Following extraction of `@acklet/shared/resume` (`client/packages/shared/src/resume/`), all 5 reference resumes were generated as real PDFs via `generateResumePdf`, uploaded through `parseUploadedResumeWithDiagnostics`, and scored by `evaluateUploadedResumeAts` (`apps/tool-resume-checker/src/utils/resume-checker.spec.ts`):

| Resume ID | Resume Builder Score | Resume ATS Checker Score | ApplyMate (no JD) | ResumeSquad AI (with JD) | Checker vs Builder Delta | Explanation (>5 pts vs Public Checkers) |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **Ref 1** *(Classic US Senior Frontend)* | **98** | **97** | **86** | **89** | **-1 pt** | Checker (`97`) vs ApplyMate (`86`, `-11`): ApplyMate deducts `-5` for unprovided JD keywords, `-3` for pipe separators, `-2` for length, `-1` for short link labels. Checker (`97`) vs ResumeSquad (`89`, `-8`): ResumeSquad scores `Keywords 68%` vs our `78%` (`14/18`) synonym-group match. |
| **Ref 2** *(Fresher India SWE)* | **100** | **100** | **82** | **79** | **0 pt** | Exact `100 = 100` match. ApplyMate (`82`, `-18`) guesses unrequested JD tools (`-5`) and penalizes pipe separators (`-3`); ResumeSquad (`79`, `-21`) miscounts PDF bullets (`66` Content) and flags JD boilerplate `"hiring"`. |
| **Ref 3** *(Mid-Career Backend & Cloud GB)* | **99** | **98** | **90** | **87** | **-1 pt** | Checker (`98`) vs ApplyMate (`90`, `-8`): ApplyMate penalizes unrequested tools (`-3`) and pipe/footer text (`-3`). Checker (`98`) vs ResumeSquad (`87`, `-11`): ResumeSquad flags detached-bullet / miscounted bullets (`77` Content). |
| **Ref 4** *(Financial Analyst US)* | **99** | **99** | **87** | **80** | **0 pt** | Exact `99 = 99` match. ApplyMate (`87`, `-12`) penalizes unrequested tools without JD (`-5`); ResumeSquad (`80`, `-19`) penalizes Formatting/Content bullet count heuristics. |
| **Ref 5** *(Healthcare Ops US)* | **99** | **98** | **86** | **93** | **-1 pt** | Checker (`98`) vs ApplyMate (`86`, `-12`): ApplyMate expects `Epic`/`Cerner` (`-8`) without seeing the JD. Checker (`98`) vs ResumeSquad (`93`, `-5`): within 5 points. |


