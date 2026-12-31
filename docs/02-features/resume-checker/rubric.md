---
title: Resume ATS Checker — Published Scoring Rubric
type: feature
status: done
created: 2026-12-26
last_updated: 2026-12-26
related:
  - "[[02-features/resume-checker/README]]"
  - "[[resume-builder/ats-rubric]]"
  - "[[resume-builder/ats-crosscheck]]"
---

# Resume ATS Checker — Published Scoring Rubric

All scoring is **100% deterministic** (no randomness, no AI scoring) and runs in the browser using the shared `ATS_RUBRIC`, `STOP_WORDS`, `SYNONYM_GROUPS`, and `analyzeResumeAts` exported from `client/packages/shared/src/resume/`.

## Overall Score Formula

- **Total Maximum Score:** `100` points
- **Weighted Average of Four Sub-Scores:**
  - **Content:** `45%` (`45` points)
  - **ATS Essentials:** `30%` (`30` points)
  - **Structure:** `15%` (`15` points)
  - **Job match:** `10%` (`10` points; uses `5/10` neutral baseline when no JD is pasted, while UI displays `"Add a job description to see this"`)
- **Rating Bands:**
  - **Strong:** `80–100`
  - **Good:** `60–79`
  - **Needs work:** `0–59`
- **Scanned PDF Rule:** If a PDF has no selectable text layer (`< 30` alphanumeric characters across all pages), Structure and Content are **not** scored on empty text; the tool reports `OCR needed`.

---

## Sub-Score Checks, Weights & Pass/Fail Conditions

### 1. Content — `45%` Weight (`45` pts)

| Check ID | Check | Weight | Pass Condition | Fail / Deduction Condition |
| :--- | :--- | ---: | :--- | :--- |
| `summary-length` | Focused professional summary | **10 pts** | Summary is `80–520` characters with no prompt/instruction text (`10/10`). | Empty or prompt text detected (`0/10`); `< 80` or `> 520` chars (`6/10`). |
| `exp-impact` | Quantified impact in bullets | **10 pts** | `>= 45%` of experience bullets contain numbers or measurable results (`10/10`). | `20–44%` (`7/10`), `> 0` bullets without metrics (`4/10`, flagged softly), `0` bullets (`0/10`). |
| `exp-bullet-length` | Concise bullet length (`> 3` lines flagged) | **5 pts** | All bullets wrap `<= 2` lines and `>= 35` chars (`5/5`). | Short bullets `< 35` chars (`4/5`); any bullet wrapping `3+` lines (`1/5`; bullets `> 3` lines explicitly flagged with line number). |
| `edu-check` | Education & GPA scale | **10 pts** | Education entries include degree, school, dates, and scale (`/4.0` or `/10`) if GPA shown (`10/10`). | Missing dates (`7/10`); GPA missing scale (`5/10`); empty section (`0/10`). |
| `skills-count` | Recognized skills coverage | **10 pts** | `>= 8` recognized skills with `0` stray filler tokens (`10/10`). | `4–7` skills (`7/10`), `1–3` skills (`4/10`), `0` skills (`0/10`); `-2` pts per unrecognized/stray token. |
| `cnt-role-bullets` | Each role has bullets | Guard (`-3` penalty) | Every parsed experience role has `>= 1` bullet (`0` penalty). | Any experience role has `0` bullets (`-3` pts from Content). |
| `cnt-weak-openers` | No weak opening verbs repeated | Guard (`-2` penalty) | No weak opener (`responsible for`, `helped`, `worked on`, etc.) repeated across roles (`0` penalty). | Same weak opening verb repeated across `2+` bullets/roles (`-2` pts from Content). |
| `cnt-first-person` | No first-person pronouns | Guard (`-2` penalty) | Zero first-person pronouns (`I`, `me`, `my`, `we`, `our`) in resume body (`0` penalty). | One or more first-person pronouns found in resume body (`-2` pts from Content). |
| `cnt-placeholders` | No placeholder text left in | Guard (`-3` penalty) | Zero template placeholders (`lorem`, `[add metric]`, `TBD`, `[insert ...]`) (`0` penalty). | Placeholder text detected in extracted lines (`-3` pts from Content). |

### 2. ATS Essentials — `30%` Weight (`30` pts)

| Check ID | Check | Weight | Pass Condition | Fail / Deduction Condition |
| :--- | :--- | ---: | :--- | :--- |
| `contact-core` | Contact details found by parser | **11 pts** | Full name `>= 2` chars (`4`), valid email (`4`), valid phone (`3`, or `2` if optional & omitted by country rule). | Missing or invalid name, email, or country-required phone. |
| `contact-links` | Location & profile links | **4 pts** | City present (`2`) and valid LinkedIn/GitHub link (`2`) with zero domain warnings. | Domain warning on profile link (`0/4`), or missing city/profile link. |
| `fmt-links` | Links are readable text & valid | **5 pts** | All extracted external URLs have readable anchor/URL text and valid external domains (`5/5`). | Any broken, localhost, or domain-mismatched link (`0/5`). |
| `fmt-chars` | No garbled or unknown characters | **5 pts** | Zero `\uFFFD`, PUA icon-font glyphs, unusual Unicode symbols, or prompt text (`5/5`). | Prompt text (`0/5`), `-2` per unusual symbol, `-3` if unknown skill tokens exist. |
| `fmt-length` | Length within country target | **5 pts** | Uploaded page count `<=` country & career-stage limit (`1` or `2` pages) (`5/5`). | Exceeds country page target (`0/5`). |
| `ats-text-layer` | File is a text PDF (not scanned) | Gate | PDF text layer has `>= 30` alphanumeric chars (or valid DOCX XML). | Scanned PDF with empty text layer blocks Structure/Content scoring (`OCR needed`). |
| `ats-date-consistency` | Consistent date format | Guard (`-3` penalty) | All role/education dates use one consistent format (`MMM YYYY`, `MM/YYYY`, etc.). | Mixed date styles across roles (`-3` pts from ATS Essentials). |
| `ats-image-text` | No images or icons carrying text | Guard (`-3` penalty) | Zero multi-graphic/icon text containers detected. | Multiple embedded images/graphics or icon-only text risk (`-3` pts from ATS Essentials). |

### 3. Structure — `15%` Weight (`15` pts)

| Check ID | Check | Weight | Pass Condition | Fail / Deduction Condition |
| :--- | :--- | ---: | :--- | :--- |
| `exp-dates` | Role dates complete | **10 pts** | Proportional (`round((datedRoles / totalRoles) * 10)`) to roles with start and end/Present dates. | `0` roles (`0/10`) or roles missing start/end dates. |
| `projects-check` | Projects section | **3 pts** | Projects present with valid URLs (`3/3`); none added (`2/3`). | Invalid project URL (`1/3`). |
| `certifications-check` | Certifications section | **2 pts** | Certifications present with valid URLs (`2/2`); none added (`1/2`). | Invalid certification URL (`0/2`). |
| `str-headings` | Standard headings in logical order | Guard (`-3` penalty) | Standard headings (`Summary`, `Experience`, `Education`, `Skills`, etc.) present and ordered logically. | Missing core standard headings or out-of-order sections (`-3` pts from Structure). |
| `str-tables` | No tables or text boxes | Guard (`-5` penalty) | Sections stored in normal flow paragraphs (`0` `<w:tbl>`, `<w:txbxContent>`, or PDF grid tables). | Tables or text boxes detected (`-5` pts from Structure). |
| `str-single-column` | Single-column text layout | Guard (`-5` penalty) | Single-column reading order confirmed from text coordinates / XML columns. | Two or more side-by-side columns detected (`-5` pts from Structure). |

### 4. Job match — `10%` Weight (`10` pts)

| Check ID | Check | Weight | Pass Condition | Fail / Deduction Condition |
| :--- | :--- | ---: | :--- | :--- |
| `kw-jd-match` | JD keyword & synonym match | **10 pts** | `>= 70%` of extracted JD keywords/synonyms matched (`round((matchPercent / 100) * 10)`). | `45–69%` (`warn`), `< 45%` (`fail`). Without JD: `5/10` neutral baseline and UI shows `"Add a job description to see this"`. |
