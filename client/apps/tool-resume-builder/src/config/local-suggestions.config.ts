// apps/tool-resume-builder/src/config/local-suggestions.config.ts
// Strictly local-only datasets and truth-locked guidance config.
// Never sends user input to any external network endpoint or suggests invented numbers/skills.

import type { CountryCode } from '../models/resume.models';

export type GuidedSectionId =
  | 'personal'
  | 'summary'
  | 'experience'
  | 'education'
  | 'skills'
  | 'projects'
  | 'certifications'
  | 'photo';

export interface GuidedSectionMeta {
  id: GuidedSectionId;
  label: string;
  encouragement: string;
  tipTitle: string;
  tipBody: string;
  tipBullets: readonly string[];
}

export const GUIDED_SECTIONS: readonly GuidedSectionMeta[] = [
  {
    id: 'personal',
    label: 'Personal',
    encouragement: 'Great progress! Personal details look complete.',
    tipTitle: 'Set up clean contact details',
    tipBody:
      'Recruiters and ATS parsers look for reachable contact details formatted to your target country standard.',
    tipBullets: [
      'Use an active email address and a clear city/region.',
      'Paste real LinkedIn or portfolio links without shortening them manually.',
      'Only add a headshot in countries where it is expected (automatically handled by your country preset).',
    ],
  },
  {
    id: 'summary',
    label: 'Summary',
    encouragement: 'Solid start! Your summary frames your target role.',
    tipTitle: 'Write a clear 2–3 line summary',
    tipBody:
      'Keep your summary brief and grounded in experience you genuinely have.',
    tipBullets: [
      'Name your role focus and genuine years or domain background.',
      'Mention core tools or responsibilities you actually delivered.',
      'Avoid vague buzzwords or unverified claims.',
    ],
  },
  {
    id: 'experience',
    label: 'Experience',
    encouragement: 'Nice work! Experience entry is in good shape.',
    tipTitle: 'Make your experience stand out',
    tipBody:
      'Strong bullets start with a clear action verb and highlight measurable outcomes when you have them.',
    tipBullets: [
      'Open each bullet with a specific verb (Built, Led, Reduced, Automated).',
      'Include real metrics, scope, or before/after results only if you know them.',
      'Keep bullets to 1–3 concise lines for quick scanning.',
    ],
  },
  {
    id: 'education',
    label: 'Education',
    encouragement: 'Good progress! Education details look clear.',
    tipTitle: 'List education cleanly',
    tipBody:
      'Standard degree names, institutions, and date ranges help ATS match eligibility requirements.',
    tipBullets: [
      'Use the full degree name and institution without informal abbreviations.',
      'Only include GPA if it helps your candidacy, and always include the scale (e.g. 3.8 / 4.0).',
    ],
  },
  {
    id: 'skills',
    label: 'Skills',
    encouragement: 'Looking sharp! Your skills list is organized.',
    tipTitle: 'Group real tools and skills accurately',
    tipBody:
      'ATS systems match exact tool names from your honest hands-on background.',
    tipBullets: [
      'List only technologies, methods, or domain skills you can explain in an interview.',
      'Prefer standard spellings (e.g. TypeScript, PostgreSQL, Financial Modeling).',
    ],
  },
  {
    id: 'projects',
    label: 'Projects',
    encouragement: 'Nice addition! Project proof strengthens your resume.',
    tipTitle: 'Highlight hands-on projects clearly',
    tipBody:
      'Projects demonstrate initiative and real technical ownership—especially helpful early in a career.',
    tipBullets: [
      'State what you built, what tools you used, and why it mattered.',
      'Link to a real repository or live demo only if it works publicly.',
    ],
  },
  {
    id: 'certifications',
    label: 'Certifications',
    encouragement: 'Good addition! Credentials help validate your expertise.',
    tipTitle: 'Record active certifications accurately',
    tipBody:
      'Formal credentials are easiest for recruiters to verify when issuer and year are listed cleanly.',
    tipBullets: [
      'Include official credential name, issuing body, and completion year.',
      'Add an official credential URL only if publicly verifiable.',
    ],
  },
  {
    id: 'photo',
    label: 'Photo',
    encouragement: 'Photo saved locally.',
    tipTitle: 'Know when to include a headshot',
    tipBody:
      'Photo norms depend on your target country and template layout.',
    tipBullets: [
      'US, UK, Canada, and Australia omit resume photos for fair hiring.',
      'Upload JPG, PNG, or WebP up to 2 MB; photos are resized locally and stripped of EXIF/GPS data.',
    ],
  },
];

export const GUIDED_SECTION_MAP: Record<GuidedSectionId, GuidedSectionMeta> = GUIDED_SECTIONS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<GuidedSectionId, GuidedSectionMeta>
);

export const LOCAL_CITIES_BY_COUNTRY: Record<CountryCode, readonly string[]> = {
  US: [
    'San Francisco, CA',
    'New York, NY',
    'Seattle, WA',
    'Austin, TX',
    'Boston, MA',
    'Chicago, IL',
    'Los Angeles, CA',
    'Denver, CO',
    'Atlanta, GA',
    'San Diego, CA',
    'San Jose, CA',
    'Raleigh, NC',
    'Washington, DC',
    'Miami, FL',
    'Portland, OR',
  ],
  GB: [
    'London, UK',
    'Manchester, UK',
    'Edinburgh, UK',
    'Bristol, UK',
    'Birmingham, UK',
    'Leeds, UK',
    'Cambridge, UK',
    'Oxford, UK',
    'Glasgow, UK',
    'Belfast, UK',
    'Cardiff, UK',
    'Reading, UK',
  ],
  IN: [
    'Bengaluru, Karnataka',
    'Mumbai, Maharashtra',
    'Hyderabad, Telangana',
    'Pune, Maharashtra',
    'Chennai, Tamil Nadu',
    'Gurugram, Haryana',
    'Noida, Uttar Pradesh',
    'New Delhi, Delhi',
    'Ahmedabad, Gujarat',
    'Kolkata, West Bengal',
    'Kochi, Kerala',
    'Jaipur, Rajasthan',
  ],
  DE: [
    'Berlin, Germany',
    'Munich, Germany',
    'Hamburg, Germany',
    'Frankfurt am Main, Germany',
    'Cologne, Germany',
    'Stuttgart, Germany',
    'Dusseldorf, Germany',
    'Leipzig, Germany',
    'Dresden, Germany',
    'Karlsruhe, Germany',
  ],
  JP: [
    'Tokyo, Japan',
    'Osaka, Japan',
    'Yokohama, Japan',
    'Kyoto, Japan',
    'Nagoya, Japan',
    'Fukuoka, Japan',
    'Sapporo, Japan',
    'Kobe, Japan',
    'Sendai, Japan',
  ],
  CA: [
    'Toronto, ON',
    'Vancouver, BC',
    'Montreal, QC',
    'Ottawa, ON',
    'Calgary, AB',
    'Waterloo, ON',
    'Edmonton, AB',
    'Halifax, NS',
  ],
  AU: [
    'Sydney, NSW',
    'Melbourne, VIC',
    'Brisbane, QLD',
    'Perth, WA',
    'Adelaide, SA',
    'Canberra, ACT',
  ],
  SG: ['Singapore'],
  AE: [
    'Dubai, UAE',
    'Abu Dhabi, UAE',
    'Sharjah, UAE',
    'Ajman, UAE',
    'Ras Al Khaimah, UAE',
  ],
  NL: [
    'Amsterdam, Netherlands',
    'Rotterdam, Netherlands',
    'Utrecht, Netherlands',
    'Eindhoven, Netherlands',
    'The Hague, Netherlands',
  ],
  FR: [
    'Paris, France',
    'Lyon, France',
    'Marseille, France',
    'Toulouse, France',
    'Nice, France',
    'Nantes, France',
  ],
  OTHER: [
    'London, UK',
    'New York, NY',
    'Bengaluru, India',
    'Berlin, Germany',
    'Toronto, Canada',
    'Singapore',
    'Dublin, Ireland',
    'Amsterdam, Netherlands',
    'Zurich, Switzerland',
    'Remote',
  ],
};

export const LOCAL_ROLE_SUGGESTIONS: readonly string[] = [
  'Software Engineer',
  'Senior Software Engineer',
  'Frontend Engineer',
  'Backend Engineer',
  'Full-Stack Engineer',
  'Staff Software Engineer',
  'DevOps Engineer',
  'Site Reliability Engineer',
  'Data Engineer',
  'Data Analyst',
  'Data Scientist',
  'Machine Learning Engineer',
  'Product Manager',
  'Technical Product Manager',
  'Product Designer',
  'UX Designer',
  'QA Automation Engineer',
  'Mobile Engineer',
  'Cloud Architect',
  'Engineering Manager',
  'Business Analyst',
  'Financial Analyst',
  'Project Manager',
  'Operations Manager',
];

export const LOCAL_DEGREE_SUGGESTIONS: readonly string[] = [
  'B.S. in Computer Science',
  'B.Tech in Computer Science and Engineering',
  'B.E. in Information Technology',
  'M.S. in Computer Science',
  'Master of Business Administration (MBA)',
  'B.A. in Economics',
  'B.S. in Data Science',
  'M.S. in Data Science',
  'B.S. in Electrical Engineering',
  'B.Des in Interaction Design',
];

export function filterLocalSuggestions(
  query: string,
  candidates: readonly string[],
  limit = 6
): string[] {
  const q = query.trim().toLowerCase();
  if (!q) return candidates.slice(0, limit);
  const startsWithMatches: string[] = [];
  const includesMatches: string[] = [];
  for (const item of candidates) {
    const lower = item.toLowerCase();
    if (lower === q) continue;
    if (lower.startsWith(q)) {
      startsWithMatches.push(item);
    } else if (lower.includes(q)) {
      includesMatches.push(item);
    }
  }
  return [...startsWithMatches, ...includesMatches].slice(0, limit);
}
