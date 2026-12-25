// packages/shared/src/resume/country-rules.config.ts
// Single source of truth for country-specific resume conventions, field rules,
// photo guidance, page-length guidance, section labels, and checker notes with source links.

import type {
  CareerStage,
  CountryCheckerNotes,
  CountryCode,
  CountryRuleConfig,
  ExperienceTenure,
  ResumeData,
  ResumeSectionKey,
} from './resume.models';

function buildPersonalFieldRules(overrides?: {
  phoneVisibility?: 'required' | 'optional';
  cityVisibility?: 'required' | 'optional';
  cityLabel?: string;
  cityHint?: string;
}) {
  return {
    fullName: {
      visibility: 'required' as const,
      label: 'Full name',
      placeholder: 'Enter your full name',
    },
    email: {
      visibility: 'required' as const,
      label: 'Email',
      placeholder: 'Enter your email address',
    },
    phone: {
      visibility: overrides?.phoneVisibility ?? ('optional' as const),
      label: 'Phone',
      placeholder: 'Enter your phone number',
      hint: 'Digits only with optional + country code (7–15 digits).',
    },
    city: {
      visibility: overrides?.cityVisibility ?? ('optional' as const),
      label: overrides?.cityLabel ?? 'City',
      placeholder: 'Enter your city',
      hint: overrides?.cityHint,
    },
    linkedin: {
      visibility: 'optional' as const,
      label: 'LinkedIn URL',
      placeholder: 'Enter your LinkedIn profile URL',
    },
    portfolio: {
      visibility: 'optional' as const,
      label: 'Portfolio / GitHub URL',
      placeholder: 'Enter your portfolio or GitHub URL',
    },
    dateOfBirth: { visibility: 'hidden' as const, label: 'Date of birth', placeholder: '' },
    maritalStatus: { visibility: 'hidden' as const, label: 'Marital status', placeholder: '' },
  };
}

const STANDARD_LENGTH = {
  studentFresherMaxPages: 1 as const,
  standardMaxPages: 1 as const,
  seniorMaxPages: 2 as const,
  noteStudentFresher: 'Target 1 page for students and freshers.',
  noteUnder10Years: 'Target 1 page for students, freshers, and under 10 years of experience.',
  note10PlusYears: 'Up to 2 pages is standard with 10+ years of experience.',
};

export const COUNTRY_RULES: Record<CountryCode, CountryRuleConfig> = {
  IN: {
    code: 'IN',
    name: 'India',
    isGenericFallback: false,
    defaultPageSize: 'a4',
    dateFormatStyle: 'month-year',
    datePresentLabel: 'Present',
    summaryHeadingLabel: 'Summary',
    experienceHeadingLabel: 'Experience',
    educationHeadingLabel: 'Education',
    skillsHeadingLabel: 'Skills',
    projectsHeadingLabel: 'Projects',
    certificationsHeadingLabel: 'Certifications',
    photo: {
      visibility: 'optional',
      note: 'Optional in India. Skip if applying to multinational tech or ATS-strict portals.',
    },
    lengthGuidance: {
      studentFresherMaxPages: 1,
      standardMaxPages: 1,
      seniorMaxPages: 2,
      noteStudentFresher: '1 page for freshers and early career (<10 years).',
      noteUnder10Years: '1 page for freshers and early career (<10 years).',
      note10PlusYears: 'Up to 2 A4 pages for senior / 10+ years of experience.',
    },
    personalFields: buildPersonalFieldRules({
      phoneVisibility: 'required',
      cityVisibility: 'required',
      cityLabel: 'City',
    }),
    conventionNote: 'A4 format · 1 page freshers/early, 2 pages senior/10+ · Phone & city required · Photo optional.',
  },

  US: {
    code: 'US',
    name: 'United States',
    isGenericFallback: false,
    defaultPageSize: 'letter',
    dateFormatStyle: 'month-year',
    datePresentLabel: 'Present',
    summaryHeadingLabel: 'Summary',
    experienceHeadingLabel: 'Experience',
    educationHeadingLabel: 'Education',
    skillsHeadingLabel: 'Skills',
    projectsHeadingLabel: 'Projects',
    certificationsHeadingLabel: 'Certifications',
    photo: {
      visibility: 'hidden',
      note: 'Skipped for United States: US resumes omit photos to support fair hiring and clean ATS parsing.',
    },
    lengthGuidance: STANDARD_LENGTH,
    personalFields: buildPersonalFieldRules({
      phoneVisibility: 'optional',
      cityVisibility: 'optional',
      cityLabel: 'City & State',
      cityHint: 'City and state only — street address is not needed.',
    }),
    conventionNote: 'US Letter format · Photo hidden · City/state only · DOB/marital status hidden.',
  },

  GB: {
    code: 'GB',
    name: 'United Kingdom',
    isGenericFallback: false,
    defaultPageSize: 'a4',
    dateFormatStyle: 'month-year',
    datePresentLabel: 'Present',
    summaryHeadingLabel: 'Profile',
    experienceHeadingLabel: 'Employment History',
    educationHeadingLabel: 'Education',
    skillsHeadingLabel: 'Skills',
    projectsHeadingLabel: 'Projects',
    certificationsHeadingLabel: 'Certifications',
    photo: {
      visibility: 'hidden',
      note: 'Skipped for United Kingdom: UK CVs omit photos, date of birth, and marital status.',
    },
    lengthGuidance: {
      studentFresherMaxPages: 2,
      standardMaxPages: 2,
      seniorMaxPages: 2,
      noteStudentFresher: 'Up to 2 A4 pages; 1 page acceptable for graduates.',
      noteUnder10Years: 'Up to 2 A4 pages; 1 page acceptable for graduates.',
      note10PlusYears: 'Up to 2 A4 pages; 1 page acceptable for graduates.',
    },
    personalFields: buildPersonalFieldRules({
      phoneVisibility: 'required',
      cityVisibility: 'optional',
      cityLabel: 'Town / City',
    }),
    conventionNote: 'A4 format · Up to 2 A4 pages (1 page acceptable for graduates) · Profile & Employment History headings.',
  },

  CA: {
    code: 'CA',
    name: 'Canada',
    isGenericFallback: false,
    defaultPageSize: 'letter',
    dateFormatStyle: 'month-year',
    datePresentLabel: 'Present',
    summaryHeadingLabel: 'Summary',
    experienceHeadingLabel: 'Experience',
    educationHeadingLabel: 'Education',
    skillsHeadingLabel: 'Skills',
    projectsHeadingLabel: 'Projects',
    certificationsHeadingLabel: 'Certifications',
    photo: {
      visibility: 'hidden',
      note: 'Skipped for Canada: Canadian resumes omit photos, age, and marital status.',
    },
    lengthGuidance: STANDARD_LENGTH,
    personalFields: buildPersonalFieldRules({
      phoneVisibility: 'optional',
      cityVisibility: 'optional',
      cityLabel: 'City & Province',
    }),
    conventionNote: 'Letter format · Photo hidden · City & province only.',
  },

  AU: {
    code: 'AU',
    name: 'Australia',
    isGenericFallback: false,
    defaultPageSize: 'a4',
    dateFormatStyle: 'month-year',
    datePresentLabel: 'Present',
    summaryHeadingLabel: 'Profile',
    experienceHeadingLabel: 'Experience',
    educationHeadingLabel: 'Education',
    skillsHeadingLabel: 'Skills',
    projectsHeadingLabel: 'Projects',
    certificationsHeadingLabel: 'Certifications',
    photo: {
      visibility: 'hidden',
      note: 'Skipped for Australia: Australian resumes omit photos and personal status details.',
    },
    lengthGuidance: STANDARD_LENGTH,
    personalFields: buildPersonalFieldRules({
      phoneVisibility: 'required',
      cityVisibility: 'optional',
      cityLabel: 'City & State',
    }),
    conventionNote: 'A4 format · Profile heading · Phone required · Photo hidden.',
  },

  DE: {
    code: 'DE',
    name: 'Germany',
    isGenericFallback: false,
    defaultPageSize: 'a4',
    dateFormatStyle: 'mm-yyyy',
    datePresentLabel: 'Present',
    summaryHeadingLabel: 'Profile',
    experienceHeadingLabel: 'Work Experience',
    educationHeadingLabel: 'Education',
    skillsHeadingLabel: 'Skills',
    projectsHeadingLabel: 'Projects',
    certificationsHeadingLabel: 'Certifications',
    photo: {
      visibility: 'optional',
      note: 'Optional in Germany: traditional CVs allow a headshot, while tech roles accept photo-free resumes.',
    },
    lengthGuidance: {
      studentFresherMaxPages: 1,
      standardMaxPages: 2,
      seniorMaxPages: 2,
      noteStudentFresher: 'Target 1 A4 page for students and freshers.',
      noteUnder10Years: 'Up to 2 A4 pages is standard for experienced professionals in Germany.',
      note10PlusYears: 'Up to 2 A4 pages is standard for experienced professionals in Germany.',
    },
    personalFields: buildPersonalFieldRules({
      phoneVisibility: 'required',
      cityVisibility: 'required',
      cityLabel: 'City',
    }),
    conventionNote: 'A4 format · MM/YYYY dates · 1 page student/fresher, 2 pages experienced · Photo optional.',
  },

  SG: {
    code: 'SG',
    name: 'Singapore',
    isGenericFallback: false,
    defaultPageSize: 'a4',
    dateFormatStyle: 'month-year',
    datePresentLabel: 'Present',
    summaryHeadingLabel: 'Summary',
    experienceHeadingLabel: 'Experience',
    educationHeadingLabel: 'Education',
    skillsHeadingLabel: 'Skills',
    projectsHeadingLabel: 'Projects',
    certificationsHeadingLabel: 'Certifications',
    photo: {
      visibility: 'optional',
      note: 'Optional in Singapore: skip for multinational or ATS-filtered applications.',
    },
    lengthGuidance: STANDARD_LENGTH,
    personalFields: buildPersonalFieldRules({
      phoneVisibility: 'required',
      cityVisibility: 'optional',
      cityLabel: 'City',
    }),
    conventionNote: 'A4 format · Phone required · Photo optional.',
  },

  AE: {
    code: 'AE',
    name: 'United Arab Emirates',
    isGenericFallback: false,
    defaultPageSize: 'a4',
    dateFormatStyle: 'month-year',
    datePresentLabel: 'Present',
    summaryHeadingLabel: 'Summary',
    experienceHeadingLabel: 'Experience',
    educationHeadingLabel: 'Education',
    skillsHeadingLabel: 'Skills',
    projectsHeadingLabel: 'Projects',
    certificationsHeadingLabel: 'Certifications',
    photo: {
      visibility: 'optional',
      note: 'Optional in UAE: many corporate roles still welcome a professional headshot.',
    },
    lengthGuidance: STANDARD_LENGTH,
    personalFields: buildPersonalFieldRules({
      phoneVisibility: 'required',
      cityVisibility: 'required',
      cityLabel: 'City',
    }),
    conventionNote: 'A4 format · Phone & city required · Photo optional.',
  },

  NL: {
    code: 'NL',
    name: 'Netherlands',
    isGenericFallback: false,
    defaultPageSize: 'a4',
    dateFormatStyle: 'mm-yyyy',
    datePresentLabel: 'Present',
    summaryHeadingLabel: 'Profile',
    experienceHeadingLabel: 'Work Experience',
    educationHeadingLabel: 'Education',
    skillsHeadingLabel: 'Skills',
    projectsHeadingLabel: 'Projects',
    certificationsHeadingLabel: 'Certifications',
    photo: {
      visibility: 'optional',
      note: 'Optional in the Netherlands: photo is acceptable but not required for ATS.',
    },
    lengthGuidance: STANDARD_LENGTH,
    personalFields: buildPersonalFieldRules({
      phoneVisibility: 'required',
      cityVisibility: 'optional',
      cityLabel: 'City',
    }),
    conventionNote: 'A4 format · MM/YYYY dates · Profile & Work Experience headings · Photo optional.',
  },

  FR: {
    code: 'FR',
    name: 'France',
    isGenericFallback: false,
    defaultPageSize: 'a4',
    dateFormatStyle: 'mm-yyyy',
    datePresentLabel: 'Present',
    summaryHeadingLabel: 'Profile',
    experienceHeadingLabel: 'Experience',
    educationHeadingLabel: 'Education',
    skillsHeadingLabel: 'Skills',
    projectsHeadingLabel: 'Projects',
    certificationsHeadingLabel: 'Certifications',
    photo: {
      visibility: 'optional',
      note: 'Optional in France: common in French CVs, optional for international roles.',
    },
    lengthGuidance: STANDARD_LENGTH,
    personalFields: buildPersonalFieldRules({
      phoneVisibility: 'required',
      cityVisibility: 'optional',
      cityLabel: 'City',
    }),
    conventionNote: 'A4 format · MM/YYYY dates · Profile heading · Phone required · Photo optional.',
  },

  JP: {
    code: 'JP',
    name: 'Japan',
    isGenericFallback: false,
    defaultPageSize: 'a4',
    dateFormatStyle: 'yyyy-mm',
    datePresentLabel: 'Present',
    rirekishoEnabled: true,
    summaryHeadingLabel: 'Summary',
    experienceHeadingLabel: 'Experience',
    educationHeadingLabel: 'Education',
    skillsHeadingLabel: 'Skills',
    projectsHeadingLabel: 'Projects',
    certificationsHeadingLabel: 'Certifications',
    photo: {
      visibility: 'optional',
      note: 'Japan Rirekisho uses a 3:4 headshot (optional for English tech CVs). MHLW 2021 removed commute time (legacy JIS only, kept optional).',
    },
    lengthGuidance: {
      studentFresherMaxPages: 2,
      standardMaxPages: 2,
      seniorMaxPages: 2,
      noteStudentFresher: 'Rirekisho is a 2-page A4 form; English tech CVs in Japan are 1–2 A4 pages.',
      noteUnder10Years: 'Rirekisho is a 2-page A4 form; English tech CVs in Japan are 1–2 A4 pages.',
      note10PlusYears: 'Rirekisho is a 2-page A4 form; English tech CVs in Japan are 1–2 A4 pages.',
    },
    personalFields: buildPersonalFieldRules({
      phoneVisibility: 'required',
      cityVisibility: 'required',
      cityLabel: 'City / Prefecture',
    }),
    conventionNote: 'A4 format · YYYY/MM dates · Rirekisho is a 2-page form (English tech CV 1–2 A4 pages) · MHLW 2021 removed commute time (legacy JIS only, kept optional).',
  },

  OTHER: {
    code: 'OTHER',
    name: 'Other',
    isGenericFallback: true,
    defaultPageSize: 'a4',
    dateFormatStyle: 'month-year',
    datePresentLabel: 'Present',
    summaryHeadingLabel: 'Summary',
    experienceHeadingLabel: 'Experience',
    educationHeadingLabel: 'Education',
    skillsHeadingLabel: 'Skills',
    projectsHeadingLabel: 'Projects',
    certificationsHeadingLabel: 'Certifications',
    photo: {
      visibility: 'optional',
      note: 'Optional: include a headshot only if customary in your target country.',
    },
    lengthGuidance: STANDARD_LENGTH,
    personalFields: buildPersonalFieldRules({
      cityLabel: 'City / Country',
    }),
    conventionNote: 'Using generic international defaults (A4 paper, optional photo, DOB & marital status hidden).',
  },
};

export const COUNTRY_OPTIONS: readonly CountryRuleConfig[] = [
  COUNTRY_RULES.IN,
  COUNTRY_RULES.US,
  COUNTRY_RULES.GB,
  COUNTRY_RULES.CA,
  COUNTRY_RULES.AU,
  COUNTRY_RULES.DE,
  COUNTRY_RULES.SG,
  COUNTRY_RULES.AE,
  COUNTRY_RULES.NL,
  COUNTRY_RULES.FR,
  COUNTRY_RULES.JP,
  COUNTRY_RULES.OTHER,
];

export const CHECKER_COUNTRY_OPTIONS: ReadonlyArray<{ code: CountryCode; label: string }> = [
  { code: 'US', label: 'United States (US)' },
  { code: 'GB', label: 'United Kingdom (UK)' },
  { code: 'IN', label: 'India' },
  { code: 'DE', label: 'Germany' },
  { code: 'JP', label: 'Japan' },
];

const COUNTRY_NOTES_MAP: Partial<Record<CountryCode, CountryCheckerNotes>> = {
  US: {
    country: 'US',
    countryName: 'United States',
    items: [
      {
        label: 'Page size',
        value: 'US Letter (8.5 × 11 in); 1 page early-career, up to 2 pages senior.',
        sourceLabel: 'Harvard FAS MCS',
        sourceUrl: 'https://careerservices.fas.harvard.edu/channels/create-a-resume-cv-or-cover-letter/',
      },
      {
        label: 'Photo rule',
        value: 'Do not include a photo (omitted for fair hiring and clean ATS parsing).',
        sourceLabel: 'U.S. EEOC',
        sourceUrl: 'https://www.eeoc.gov/prohibited-employment-policiespractices',
      },
      {
        label: 'Date format',
        value: 'Consistent Month Year – Month Year (e.g., Sep 2024 – May 2025).',
        sourceLabel: 'Purdue OWL',
        sourceUrl: 'https://owl.purdue.edu/owl/job_search_writing/resumes_and_vitas/resume_design.html',
      },
    ],
  },
  GB: {
    country: 'GB',
    countryName: 'United Kingdom',
    items: [
      {
        label: 'Page size',
        value: 'A4 (210 × 297 mm); maximum 2 A4 pages standard (1 page fine for grads).',
        sourceLabel: 'National Careers Service (GOV.UK)',
        sourceUrl: 'https://nationalcareers.service.gov.uk/careers-advice/cv-sections',
      },
      {
        label: 'Photo rule',
        value: 'Do not include a photo, date of birth, or marital status.',
        sourceLabel: 'Prospects UK',
        sourceUrl: 'https://www.prospects.ac.uk/careers-advice/cvs-and-cover-letters/how-to-write-a-cv/',
      },
      {
        label: 'Date format',
        value: 'Consistent Month & Year (e.g., Sep 2022 – Jun 2025 or 09/2022 – 06/2025).',
        sourceLabel: 'Oxford Careers Service',
        sourceUrl: 'https://www.ox.ac.uk/careers/careers-guidance/job-search-and-applications/writing-applications/cvs',
      },
    ],
  },
  IN: {
    country: 'IN',
    countryName: 'India',
    items: [
      {
        label: 'Page size',
        value: 'A4 (210 × 297 mm); 1 page for freshers, 1–2 pages for experienced roles.',
        sourceLabel: 'Indeed India',
        sourceUrl: 'https://in.indeed.com/career-advice/resumes-cover-letters/resume-format-guide-with-examples',
      },
      {
        label: 'Photo rule',
        value: 'Optional or discouraged for corporate, IT, MNCs, and ATS portals.',
        sourceLabel: 'Naukri Photo Policy',
        sourceUrl: 'https://www.naukri.com/naukri360/resume-templates/photo',
      },
      {
        label: 'Date format',
        value: 'Consistent Month Year (e.g., Jun 2023 – Present) or MM/YYYY.',
        sourceLabel: 'Naukri Templates & ATS',
        sourceUrl: 'https://www.naukri.com/career-advice/best-resume-templates-for-indian-jobseekers',
      },
    ],
  },
  DE: {
    country: 'DE',
    countryName: 'Germany',
    items: [
      {
        label: 'Page size',
        value: 'A4 (210 × 297 mm); 1 page entry-level, up to 2 pages experienced.',
        sourceLabel: 'Make it in Germany',
        sourceUrl: 'https://www.make-it-in-germany.com/en/working-in-germany/job-search-application/application',
      },
      {
        label: 'Photo rule',
        value: 'Optional under AGG; still customary in traditional German CVs, omitted in anonymous/tech.',
        sourceLabel: 'Bundesagentur für Arbeit',
        sourceUrl: 'https://www.arbeitsagentur.de/bildung/bewerbung/lebenslauf',
      },
      {
        label: 'Date format',
        value: 'MM/YYYY or MM.YYYY for role ranges (e.g., 09/2021 – 06/2024).',
        sourceLabel: 'Arbeitsagentur Lebenslauf PDF',
        sourceUrl: 'https://www.arbeitsagentur.de/bildung/datei/arbeitsblatt-so-sollte-lebenslauf-aussehen_ba022063.pdf',
      },
    ],
  },
  JP: {
    country: 'JP',
    countryName: 'Japan',
    items: [
      {
        label: 'Page size',
        value: 'A4 (2-page MHLW Rirekisho form, or 1–2 pages for English Tech CV / Shokumu-keirekisho).',
        sourceLabel: 'MHLW Official Rirekisho',
        sourceUrl: 'https://www.hellowork.mhlw.go.jp/doc/kouroushourirekisho.pdf',
      },
      {
        label: 'Photo rule',
        value: '30 × 40 mm headshot required on Rirekisho; omitted on English tech CVs.',
        sourceLabel: 'TokyoDev Japanese Resumes',
        sourceUrl: 'https://www.tokyodev.com/articles/japanese-resumes',
      },
      {
        label: 'Date format',
        value: 'Consistent YYYY/MM (or Western/Era consistently; never mix systems).',
        sourceLabel: 'Robert Walters Japan',
        sourceUrl: 'https://www.robertwalters.co.jp/en/candidates/make-my-cv.html',
      },
    ],
  },
};

export function getCountryCheckerNotes(country: CountryCode): CountryCheckerNotes {
  if (COUNTRY_NOTES_MAP[country]) {
    return COUNTRY_NOTES_MAP[country]!;
  }
  const rule = getCountryRule(country);
  return {
    country,
    countryName: rule.name,
    items: [
      {
        label: 'Page size',
        value: `${rule.defaultPageSize.toUpperCase()} (${rule.lengthGuidance.noteUnder10Years})`,
        sourceLabel: 'Acklet Country Standards',
        sourceUrl: 'https://careerservices.fas.harvard.edu/channels/create-a-resume-cv-or-cover-letter/',
      },
      {
        label: 'Photo rule',
        value: rule.photo.note,
        sourceLabel: 'Acklet Country Standards',
        sourceUrl: 'https://www.eeoc.gov/prohibited-employment-policiespractices',
      },
      {
        label: 'Date format',
        value:
          rule.dateFormatStyle === 'mm-yyyy'
            ? 'Consistent MM/YYYY'
            : rule.dateFormatStyle === 'yyyy-mm'
              ? 'Consistent YYYY/MM'
              : 'Consistent Month Year (MMM YYYY)',
        sourceLabel: 'Purdue OWL',
        sourceUrl: 'https://owl.purdue.edu/owl/job_search_writing/resumes_and_vitas/resume_design.html',
      },
    ],
  };
}

export function getCountryRule(code: CountryCode | undefined | null): CountryRuleConfig {
  return (code && COUNTRY_RULES[code]) || COUNTRY_RULES.US;
}

export function shouldRenderPhoto(
  rule: Pick<CountryRuleConfig, 'photo'>,
  photoDataUrl: string | undefined | null
): boolean {
  return rule.photo.visibility !== 'hidden' && Boolean(photoDataUrl && photoDataUrl.trim());
}

export function getRirekishoNoteLines(
  rule: Pick<CountryRuleConfig, 'rirekishoEnabled'>,
  data: Pick<ResumeData, 'rirekisho'>
): string[] {
  if (!rule.rirekishoEnabled || !data.rirekisho) return [];
  const r = data.rirekisho;
  return [
    r.furiganaName.trim() ? `Furigana: ${r.furiganaName.trim()}` : '',
    r.nearestStation.trim() ? `Nearest station: ${r.nearestStation.trim()}` : '',
    r.commuteTime.trim() ? `Commute (legacy JIS): ${r.commuteTime.trim()}` : '',
    r.motivation.trim() ? `Motivation: ${r.motivation.trim()}` : '',
  ].filter(Boolean);
}

export function getRecommendedMaxPages(
  country: CountryCode,
  careerStage: CareerStage,
  tenure: ExperienceTenure
): number {
  const rule = getCountryRule(country);
  if (
    (careerStage === 'student' || careerStage === 'fresher') &&
    rule.lengthGuidance.studentFresherMaxPages !== undefined
  ) {
    return rule.lengthGuidance.studentFresherMaxPages;
  }
  if (careerStage === 'experienced' && tenure === '10-plus') {
    return rule.lengthGuidance.seniorMaxPages;
  }
  return rule.lengthGuidance.standardMaxPages;
}

export function getLengthGuidanceMessage(
  country: CountryCode,
  careerStage: CareerStage,
  tenure: ExperienceTenure
): string {
  const rule = getCountryRule(country);
  if (
    (careerStage === 'student' || careerStage === 'fresher') &&
    rule.lengthGuidance.noteStudentFresher
  ) {
    return rule.lengthGuidance.noteStudentFresher;
  }
  if (careerStage === 'experienced' && tenure === '10-plus') {
    return rule.lengthGuidance.note10PlusYears;
  }
  return rule.lengthGuidance.noteUnder10Years;
}

export function getCountrySectionHeading(
  country: CountryCode,
  section: ResumeSectionKey
): string {
  const rule = getCountryRule(country);
  switch (section) {
    case 'summary':
      return rule.summaryHeadingLabel;
    case 'experience':
      return rule.experienceHeadingLabel;
    case 'education':
      return rule.educationHeadingLabel;
    case 'skills':
      return rule.skillsHeadingLabel;
    case 'projects':
      return rule.projectsHeadingLabel;
    case 'certifications':
      return rule.certificationsHeadingLabel;
  }
}
