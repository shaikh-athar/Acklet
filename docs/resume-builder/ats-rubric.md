---
title: Resume Builder — ATS Scoring Rubric & PDF Text-Layer Verification
last_updated: 2026-12-26
related_code:
  - client/apps/tool-resume-builder/src/utils/ats-analyzer.util.ts
  - client/apps/tool-resume-builder/src/utils/ats-parse-view.util.ts
  - client/apps/tool-resume-builder/src/pages/resume-output.component.ts
  - client/apps/tool-resume-builder/src/config/country-rules.config.ts
  - client/apps/tool-resume-builder/src/utils/resume-builder.spec.ts
---

# Resume Builder — ATS Scoring Rubric

This document specifies the exact 100-point ATS scoring rubric exported as `ATS_RUBRIC` in `client/apps/tool-resume-builder/src/utils/ats-analyzer.util.ts` and published in the UI inside `client/apps/tool-resume-builder/src/pages/resume-output.component.ts`.

## 1. Score Scale & Rating Bands

- **Total Maximum Score:** `100` points (`ATS_RUBRIC.totalMaxPoints === 100`)
- **Overall Labels (`ATS_RUBRIC.overallLabels`):**
  - **Strong:** `80–100`
  - **Good:** `60–79`
  - **Needs work:** `0–59`
- **Section Status Thresholds (`ATS_RUBRIC.sectionStatusThresholds`):**
  - **pass:** `earned / max >= 0.85`
  - **warn:** `0.50 <= earned / max < 0.85`
  - **fail:** `earned / max < 0.50`

## 2. Category Weights & Check Rules (`100` Points Total)

| Section | Max Pts | Check ID | Check Max | Scoring Rule |
| :--- | ---: | :--- | ---: | :--- |
| **Contact** | **15** | `contact-core` | 11 | Full name >= 2 chars (`4`) + valid email (`4`) + valid phone (`3`, or `2` when optional and omitted by country rule). |
| | | `contact-links` | 4 | `0` if LinkedIn/Portfolio domain warning exists; otherwise city (`2`) + valid LinkedIn or GitHub/Portfolio URL (`2`). |
| **Summary** | **10** | `summary-length` | 10 | `0` if empty or prompt/instruction text detected; `10` if `80–520` chars; `6` otherwise. |
| **Experience** | **25** | `exp-dates` | 10 | Proportional (`round((datedRoles / totalRoles) * 10)`) to roles with start date and end date or `isCurrent`. |
| | | `exp-impact` | 10 | `10` if `>= 45%` bullets have numeric metrics; `7` if `>= 20%`; `4` if `> 0` bullets; `0` if empty. |
| | | `exp-bullet-length` | 5 | `5` if all bullets wrap to `<= 2` layout lines and are `>= 35` chars; `4` if all `<= 2` lines; `1` if any bullet wraps to `3+` lines. |
| **Education** | **10** | `edu-check` | 10 | `0` if empty; `5` if GPA/CGPA is missing its `Out of` scale; `10` if all entries have dates; `7` if dates missing. |
| **Skills** | **10** | `skills-count` | 10 | Base `10` (`>= 8` skills), `7` (`>= 4`), `4` (`>= 1`), `0` (`0`), minus `2` pts per unrecognized/stray token (floored at `0`). |
| **Projects** | **3** | `projects-check` | 3 | `3` if valid projects present; `2` if none added; `1` if any project URL fails domain validation. |
| **Certifications** | **2** | `certifications-check` | 2 | `2` if valid certifications present; `1` if none added; `0` if any credential URL fails domain validation. |
| **Formatting** | **15** | `fmt-chars` | 5 | `0` if prompt text detected; otherwise `5 - unusualChars * 2 - (unknownSkills > 0 ? 3 : 0)` (floored at `0`). |
| | | `fmt-length` | 5 | `5` if `estimatedPages <= recommendedMaxPages`; `0` if exceeded (`recommendedMaxPages` comes from `getRecommendedMaxPages(country, careerStage, tenure)`). |
| | | `fmt-links` | 5 | `5` if zero URL domain warnings exist across Contact, Projects, and Certifications; `0` otherwise. |
| **Keywords** | **10** | `kw-jd-missing` / `kw-jd-match` | 10 | `5/10` neutral baseline when no JD is pasted; otherwise `round((matchPercent / 100) * 10)` (`>= 70%` pass, `45–69%` warn, `< 45%` fail). |
| **Total** | **100** | | **100** | Exact sum of all category and check caps. |

## 3. Keyword Extraction & Determinism

- `extractJobKeywords` in `client/apps/tool-resume-builder/src/utils/ats-analyzer.util.ts` extracts canonical synonym groups (including `C++`, `C#`, `.NET`, `Node.js`, `Go`, `TypeScript`, `CI/CD`, `WCAG / Accessibility`, `SAP`, `HIPAA`, `Auditing`, `Forecasting`, `Budgeting`, `Accounting`, `Compliance`, `Financial Modeling`, `Operations Management`, `EHR / EMR`) plus up to `18` total keywords.
- Extra JD terms are kept when `count >= 2`, the term suffix matches `/(?:js|api|sql|db|ops|ui|ux|ml|ai|cdk)$/i` (fixed from an earlier bug that tested `String(count)`), the term is in `KNOWN_SKILLS_SET`, or the JD contains an uppercase skill acronym (`2–6` chars, excluding non-skill abbreviations), sorted deterministically by descending frequency and alphabetical tie-break (`a[0].localeCompare(b[0])`).
- `termAppearsInText` uses boundary lookarounds (`(?<![a-z0-9+#.])` / `(?![a-z0-9+#])`) so `C++`, `C#`, `.NET`, and `Node.js` match accurately without false positives against standalone `C`.

## 4. Real PDF Text-Layer Parse View

- `extractAtsParseViewFromPdf` in `client/apps/tool-resume-builder/src/utils/ats-parse-view.util.ts` generates real PDF bytes via `generateResumePdf(...)` and extracts the text stream via `pdfjs-dist` (`page.getTextContent()` in visual top-to-bottom, left-to-right reading order).
- It verifies active section headings, top-to-bottom reading order, contact fields (`email`, `phone`, profile links), formatted country date tokens, and WinAnsi-stripped or garbled characters.
