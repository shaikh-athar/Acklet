// packages/shared/src/resume/resume-parser.util.ts
// Browser-first PDF & DOCX resume parser that populates structured ResumeData,
// detects scanned PDFs, password-protected files, multi-column layouts, tables/text boxes,
// images/icons, date format consistency, readable links, and line-level content issues.

import JSZip from 'jszip';
import {
  ResumeParseError,
  type ParsedLineRecord,
  type ParsedLinkRecord,
  type ParsedSectionConfidence,
  type ParsedUploadResult,
  type ResumeData,
  type UploadedFileDiagnostics,
} from './resume.models';
import { createEmptyResumeData } from './templates.config';
import { findUnusualCharacters, stripLeadingBullet } from './text-sanitize.util';
import { isValidEmail, sanitizeSkillsList } from './validation.util';

export const MAX_RESUME_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

const EMAIL_FIND_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/;
const PHONE_FIND_RE = /(?:\+?\d[\d\s().-]{6,18}\d)/;
const LINKEDIN_FIND_RE = /(?:https?:\/\/)?(?:www\.)?linkedin\.com\/(?:in|pub)\/[A-Za-z0-9_.-]+/i;
const GITHUB_OR_URL_RE =
  /(?:https?:\/\/)?(?:github\.com\/[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)?|[a-z0-9.-]+\.(?:dev|io|com|org|net|app)(?:\/[^\s|,]*)?)/i;

const FOOTER_PAGE_RE = /^(?:page\s+\d+\s+of\s+\d+|---\s*page\s+\d+\s+of\s+\d+.*---)$/i;

const STANDARD_SECTION_ORDER = [
  'summary',
  'experience',
  'education',
  'skills',
  'projects',
  'certifications',
] as const;

const SECTION_HEADING_MAP: Record<
  string,
  keyof Pick<ResumeData, 'summary' | 'experience' | 'education' | 'skills' | 'projects' | 'certifications'>
> = {
  summary: 'summary',
  profile: 'summary',
  'professional summary': 'summary',
  'personal statement': 'summary',
  'career objective': 'summary',
  objective: 'summary',
  about: 'summary',
  experience: 'experience',
  'work experience': 'experience',
  'professional experience': 'experience',
  'employment history': 'experience',
  'work history': 'experience',
  education: 'education',
  'education and qualifications': 'education',
  academics: 'education',
  skills: 'skills',
  'technical skills': 'skills',
  'core skills': 'skills',
  'core competencies': 'skills',
  'skills & tools': 'skills',
  projects: 'projects',
  'selected projects': 'projects',
  'key projects': 'projects',
  certifications: 'certifications',
  'licenses & certifications': 'certifications',
  'licenses and certifications': 'certifications',
  licenses: 'certifications',
};

const DATE_MONTH_YEAR_RE =
  /\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s+\d{4}\b/gi;
const DATE_MM_YYYY_RE = /\b(?:0?[1-9]|1[0-2])\/\d{4}\b/g;
const DATE_MM_DOT_YYYY_RE = /\b(?:0?[1-9]|1[0-2])\.\d{4}\b/g;
const DATE_YYYY_MM_RE = /\b(?:19|20)\d{2}[/-](?:0[1-9]|1[0-2])\b/g;

const FIRST_PERSON_RE = /\b(I|me|my|mine|myself|we|us|our|ours)\b/g;
const PLACEHOLDER_RE =
  /(\[add\s+[^\]]+\]|\[insert\s+[^\]]+\]|\[your\s+[^\]]+\]|\blorem\s+ipsum\b|\blorem\b|\bplaceholder\b|\bTBD\b|\bcompany\s+name\b|\bjob\s+title\b)/gi;

const WEAK_OPENER_VERBS = [
  'was responsible for',
  'responsible for',
  'helped',
  'assisted',
  'worked on',
  'tasked with',
  'handled',
  'did',
  'made',
  'involved in',
  'participated in',
];

function makeParsedId(prefix: string, idx: number): string {
  return `${prefix}-imp-${idx}-${Date.now().toString(36)}`;
}

function normalizeHeadingLine(line: string): string {
  return line
    .trim()
    .toLowerCase()
    .replace(/[:\-–—|_]+$/g, '')
    .trim();
}

function parseMonthToken(raw: string): string {
  const trimmed = raw.trim();
  const ymDash = /^(\d{4})[-/](0[1-9]|1[0-2])$/.exec(trimmed);
  if (ymDash) return `${ymDash[1]}-${ymDash[2]}`;

  const mmYyyy = /^(0?[1-9]|1[0-2])[/.](\d{4})$/.exec(trimmed);
  if (mmYyyy) return `${mmYyyy[2]}-${mmYyyy[1].padStart(2, '0')}`;

  const m = /^([a-z]{3,9})\s+(\d{4})$/i.exec(trimmed);
  if (!m) return '';
  const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const idx = months.indexOf(m[1].slice(0, 3).toLowerCase());
  if (idx === -1) return '';
  return `${m[2]}-${String(idx + 1).padStart(2, '0')}`;
}

function extractDatePair(line: string): { startDate: string; endDate: string; isCurrent: boolean } {
  const dateAtom =
    '(?:(?:[a-z]{3,9}\\s+\\d{4})|(?:\\d{4}[-/]\\d{2})|(?:(?:0?[1-9]|1[0-2])[/.]\\d{4}))';
  const rangeRe = new RegExp(
    `(${dateAtom})\\s*[-–—to]+\\s*(${dateAtom}|present|current)`,
    'i'
  );
  const rangeMatch = rangeRe.exec(line);
  if (!rangeMatch) return { startDate: '', endDate: '', isCurrent: false };
  const startDate = parseMonthToken(rangeMatch[1]);
  const isCurrent = /present|current/i.test(rangeMatch[2]);
  const endDate = isCurrent ? '' : parseMonthToken(rangeMatch[2]);
  return { startDate, endDate, isCurrent };
}

function stripDatePairFromHeader(line: string): string {
  const dateAtom =
    '(?:(?:[a-z]{3,9}\\s+\\d{4})|(?:\\d{4}[-/]\\d{2})|(?:(?:0?[1-9]|1[0-2])[/.]\\d{4}))';
  const rangeRe = new RegExp(
    `(${dateAtom})\\s*[-–—to]+\\s*(${dateAtom}|present|current)`,
    'ig'
  );
  return line.replace(rangeRe, '').replace(/[\[\]|]+$/g, '').trim();
}

export function validateResumeFile(
  file: Pick<File, 'name' | 'size' | 'type'>,
  maxBytes = MAX_RESUME_FILE_BYTES
): { valid: true; fileType: 'pdf' | 'docx' } | { valid: false; code: ResumeParseError['code']; message: string } {
  const nameLower = (file.name || '').toLowerCase();
  const typeLower = (file.type || '').toLowerCase();

  const isPdf = nameLower.endsWith('.pdf') || typeLower === 'application/pdf';
  const isDocx =
    nameLower.endsWith('.docx') ||
    typeLower === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

  if (!isPdf && !isDocx) {
    return {
      valid: false,
      code: 'INVALID_TYPE',
      message: 'Unsupported file type. Please upload a PDF or DOCX resume (not .doc, image, or text).',
    };
  }

  if (file.size === 0) {
    return {
      valid: false,
      code: 'EMPTY_FILE',
      message: 'This file is empty (0 bytes). Please choose a valid PDF or DOCX resume.',
    };
  }

  if (file.size > maxBytes) {
    const mb = (file.size / (1024 * 1024)).toFixed(1);
    const limitMb = Math.round(maxBytes / (1024 * 1024));
    return {
      valid: false,
      code: 'FILE_TOO_LARGE',
      message: `File is ${mb} MB, which exceeds the ${limitMb} MB limit. Compress or export a smaller PDF/DOCX.`,
    };
  }

  return { valid: true, fileType: isPdf ? 'pdf' : 'docx' };
}

function validateFileMagicBytes(bytes: Uint8Array, fileType: 'pdf' | 'docx'): void {
  if (bytes.length < 4) {
    throw new ResumeParseError('EMPTY_FILE', 'This file is empty or truncated.');
  }
  if (fileType === 'pdf') {
    const head = new TextDecoder('ascii', { fatal: false }).decode(bytes.subarray(0, Math.min(1024, bytes.length)));
    if (!head.includes('%PDF-')) {
      throw new ResumeParseError(
        'UNREADABLE_FILE',
        'Could not read this PDF. The file header is invalid or corrupted.'
      );
    }
    return;
  }

  // DOCX can be a PK ZIP (0x50 0x4B) or an encrypted OLE Compound File (0xD0 0xCF 0x11 0xE0)
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0) {
    throw new ResumeParseError(
      'PASSWORD_PROTECTED',
      'This DOCX file appears to be password-protected or encrypted. Please upload an unprotected copy.'
    );
  }
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
    throw new ResumeParseError(
      'UNREADABLE_FILE',
      'Could not read this DOCX file. Make sure it is a valid Word (.docx) document.'
    );
  }
}

function looksLikeCitySegment(seg: string): boolean {
  const s = seg.trim();
  if (!s || s.length < 2 || s.length > 48) return false;
  if (EMAIL_FIND_RE.test(s) || PHONE_FIND_RE.test(s)) return false;
  if (/^(?:https?:\/\/|www\.|linkedin|github|portfolio|link\b)/i.test(s)) return false;
  return /[\p{L}]{2,}/u.test(s);
}

/**
 * Parses plain extracted resume text into structured ResumeData + confidence notes + unreadable list.
 */
export function parseResumeTextToStructuredData(
  rawText: string,
  fileName: string,
  fileType: 'pdf' | 'docx',
  externalLinks: ParsedLinkRecord[] = []
): ParsedUploadResult {
  const data = createEmptyResumeData();
  const unreadableItems: Array<{ rawText: string; reason: string }> = [];

  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter((l) => Boolean(l) && !FOOTER_PAGE_RE.test(l));

  if (lines.length === 0) {
    unreadableItems.push({
      rawText: fileName,
      reason: 'No selectable text could be read from this file (it may be a scanned image).',
    });
  }

  const headerLines = lines.slice(0, 8);
  let currentSection:
    | 'header'
    | keyof Pick<ResumeData, 'summary' | 'experience' | 'education' | 'skills' | 'projects' | 'certifications'> =
    'header';
  const buckets: Record<string, string[]> = {
    header: [],
    summary: [],
    experience: [],
    education: [],
    skills: [],
    projects: [],
    certifications: [],
  };

  for (const line of lines) {
    if (line.includes('\uFFFD')) {
      unreadableItems.push({ rawText: line, reason: 'Garbled encoding character (\uFFFD).' });
      continue;
    }
    const normalized = normalizeHeadingLine(line);
    if (normalized in SECTION_HEADING_MAP && line.length <= 45) {
      currentSection = SECTION_HEADING_MAP[normalized];
      continue;
    }
    buckets[currentSection].push(line);
  }

  // Enrich links from embedded PDF annotations / DOCX rels first
  for (const link of externalLinks) {
    const href = link.href.trim();
    if (!href) continue;
    if (!data.personal.linkedin && LINKEDIN_FIND_RE.test(href)) {
      data.personal.linkedin = href;
    } else if (
      !data.personal.portfolio &&
      !href.startsWith('mailto:') &&
      !href.startsWith('tel:') &&
      !LINKEDIN_FIND_RE.test(href) &&
      (link.text.toLowerCase().includes('github') ||
        link.text.toLowerCase().includes('portfolio') ||
        href.toLowerCase().includes('github.com'))
    ) {
      data.personal.portfolio = href;
    }
  }

  // Parse header & contact fields
  for (const hLine of [...buckets['header'], ...headerLines]) {
    if (!data.personal.email) {
      const em = EMAIL_FIND_RE.exec(hLine);
      if (em && isValidEmail(em[0])) data.personal.email = em[0];
    }
    if (!data.personal.phone) {
      const ph = PHONE_FIND_RE.exec(hLine);
      if (ph) data.personal.phone = ph[0].trim();
    }
    if (!data.personal.linkedin) {
      const li = LINKEDIN_FIND_RE.exec(hLine);
      if (li) data.personal.linkedin = li[0];
    }
    if (!data.personal.portfolio) {
      const cleanedNoEmail = hLine.replace(EMAIL_FIND_RE, '').replace(LINKEDIN_FIND_RE, '');
      const gh = GITHUB_OR_URL_RE.exec(cleanedNoEmail);
      if (gh) data.personal.portfolio = gh[0];
    }
    if (!data.personal.city && (hLine.includes('|') || hLine.includes('\u00B7'))) {
      const segs = hLine.split(/[|\u00B7]/).map((s) => s.trim());
      const cityCandidate = segs.find((s) => looksLikeCitySegment(s));
      if (cityCandidate) data.personal.city = cityCandidate;
    }
  }

  const firstHeaderCandidate = buckets['header'].find(
    (l) => !EMAIL_FIND_RE.test(l) && !PHONE_FIND_RE.test(l) && !l.includes('|') && !l.includes('\u00B7') && l.length <= 60
  );
  if (firstHeaderCandidate) {
    data.personal.fullName = firstHeaderCandidate;
  }

  const roleCandidate = buckets['header'].find(
    (l) =>
      l !== data.personal.fullName &&
      !EMAIL_FIND_RE.test(l) &&
      !PHONE_FIND_RE.test(l) &&
      !l.includes('|') &&
      !l.includes('\u00B7') &&
      !l.includes('http') &&
      l.length <= 70
  );
  if (roleCandidate) {
    data.personal.targetRole = roleCandidate;
  }

  if (!data.personal.city) {
    const standaloneCity = buckets['header'].find(
      (l) =>
        l !== data.personal.fullName &&
        l !== data.personal.targetRole &&
        !l.includes('|') &&
        looksLikeCitySegment(l) &&
        l.includes(',')
    );
    if (standaloneCity) data.personal.city = standaloneCity;
  }

  // Summary
  if (buckets['summary'].length > 0) {
    data.summary = buckets['summary'].join(' ').slice(0, 600);
  }

  // Skills
  if (buckets['skills'].length > 0) {
    const rawSkills = buckets['skills'].join(', ').split(/[,|;•]+/);
    data.skills = sanitizeSkillsList(rawSkills).cleaned;
  }

  // Experience entries
  let expIdx = 0;
  for (const line of buckets['experience']) {
    const isBullet = /^[•\-*]/.test(line);
    const dates = extractDatePair(line);
    const lastExp = data.experience[data.experience.length - 1];
    if (
      !isBullet &&
      !dates.startDate &&
      lastExp &&
      !lastExp.company &&
      lastExp.bullets.length === 0 &&
      line.length <= 90 &&
      !line.includes(' — ')
    ) {
      const subParts = line.split(/\s*[|\u00B7]\s*/).filter(Boolean);
      lastExp.company = subParts[0] || line;
      if (subParts[1]) lastExp.location = subParts[1];
      continue;
    }
    if (!isBullet && (dates.startDate || line.includes(' - ') || line.includes(' — ') || data.experience.length === 0)) {
      const cleanedHeader = stripDatePairFromHeader(line);
      const parts = cleanedHeader.split(/\s*[—–|-]\s*/).filter(Boolean);
      const role = parts[0] || cleanedHeader;
      const company = parts[1] || '';
      data.experience.push({
        id: makeParsedId('exp', ++expIdx),
        role,
        company,
        location: parts[2] || '',
        startDate: dates.startDate,
        endDate: dates.endDate,
        isCurrent: dates.isCurrent,
        bullets: [],
      });
      if (!company && role && !dates.startDate) {
        unreadableItems.push({
          rawText: line,
          reason: 'Could not cleanly separate role vs company name; please verify in Experience.',
        });
      }
    } else if (data.experience.length > 0) {
      data.experience[data.experience.length - 1].bullets.push(line.replace(/^[•\-*\s]+/, ''));
    } else {
      unreadableItems.push({ rawText: line, reason: 'Unclassified line in Experience section.' });
    }
  }

  // Education entries
  let eduIdx = 0;
  for (const line of buckets['education']) {
    const dates = extractDatePair(line);
    const lastEdu = data.education[data.education.length - 1];
    if (lastEdu && (/gpa|cgpa|coursework/i.test(line) || /^[•\-*]/.test(line))) {
      const gpaMatch = /(?:c?gpa)\s*[:\-]?\s*([0-9.]+)(?:\s*\/\s*([0-9.]+))?/i.exec(line);
      if (gpaMatch) {
        lastEdu.gpa = gpaMatch[1];
        if (gpaMatch[2]) lastEdu.gpaOutOf = gpaMatch[2];
      }
      const cleanedDetail = line
        .replace(/\b(?:c?gpa)\s*[:\-]?\s*[0-9.]+(?:\s*\/\s*[0-9.]+)?/gi, '')
        .replace(/^[·|,;\-\s•*]+|[·|,;\-\s]+$/g, '')
        .replace(/\s{2,}/g, ' ')
        .trim();
      if (cleanedDetail) {
        lastEdu.details = lastEdu.details ? `${lastEdu.details} · ${cleanedDetail}` : cleanedDetail;
      }
      continue;
    }
    if (
      lastEdu &&
      !lastEdu.school &&
      !dates.startDate &&
      line.length <= 95 &&
      !/\b(?:b\.?s\.?|b\.?a\.?|b\.?tech|m\.?s\.?|m\.?a\.?|m\.?h\.?a\.?|m\.?b\.?a\.?|ph\.?d|bsc|msc|bachelor|master)\b/i.test(
        line
      )
    ) {
      const subParts = line.split(/\s*[|\u00B7]\s*/).filter(Boolean);
      lastEdu.school = subParts[0] || line;
      if (subParts[1]) lastEdu.location = subParts[1];
      continue;
    }
    const cleaned = stripDatePairFromHeader(line);
    const parts = cleaned.split(/\s*[|—–-]\s*/).filter(Boolean);
    if (parts.length > 0) {
      data.education.push({
        id: makeParsedId('edu', ++eduIdx),
        degree: parts[0],
        school: parts[1] || '',
        location: parts[2] || '',
        startDate: dates.startDate,
        endDate: dates.endDate,
        isCurrent: dates.isCurrent,
        gpa: '',
        gpaOutOf: '',
        details: '',
      });
      if (!parts[1] && !dates.startDate) {
        unreadableItems.push({
          rawText: line,
          reason: 'School / university name could not be split automatically.',
        });
      }
    }
  }

  // Projects
  let projIdx = 0;
  for (const line of buckets['projects']) {
    const lastProj = data.projects[data.projects.length - 1];
    if (/^[•\-*]/.test(line) && lastProj) {
      lastProj.bullets.push(line.replace(/^[•\-*\s]+/, ''));
    } else if (
      lastProj &&
      !lastProj.techStack &&
      lastProj.bullets.length === 0 &&
      !extractDatePair(line).startDate &&
      (line.includes('\u00B7') || line.toLowerCase().includes('project:'))
    ) {
      const cleanedTech = line.replace(/\s*\u00B7?\s*project:.*$/i, '').trim();
      if (cleanedTech) lastProj.techStack = cleanedTech;
    } else {
      const dates = extractDatePair(line);
      const cleaned = stripDatePairFromHeader(line);
      const parts = cleaned.split(/\s*[|]\s*/).filter(Boolean);
      const name = parts[0] || cleaned;
      const matchingLink = externalLinks.find(
        (l) =>
          l.href &&
          !LINKEDIN_FIND_RE.test(l.href) &&
          (l.text.toLowerCase().includes(name.toLowerCase().slice(0, 12)) ||
            l.text.toLowerCase().startsWith('project:'))
      );
      data.projects.push({
        id: makeParsedId('proj', ++projIdx),
        name,
        techStack: parts[1] || '',
        link: matchingLink?.href ?? '',
        startDate: dates.startDate,
        endDate: dates.endDate,
        isCurrent: dates.isCurrent,
        bullets: [],
      });
    }
  }

  // Certifications
  let certIdx = 0;
  for (const line of buckets['certifications']) {
    const clean = line.replace(/^[•\-*\s]+/, '');
    if (!clean) continue;
    const parts = clean.split(/\s*[|]\s*/).filter(Boolean);
    const certName = parts[0] || clean;
    const matchingCertLink = externalLinks.find(
      (l) =>
        l.href &&
        !LINKEDIN_FIND_RE.test(l.href) &&
        (l.text.toLowerCase() === 'link' ||
          l.text.toLowerCase().includes(certName.toLowerCase().slice(0, 12)))
    );
    data.certifications.push({
      id: makeParsedId('cert', ++certIdx),
      name: certName,
      issuer: parts[1] || '',
      issueDate: parts[2] ? parseMonthToken(parts[2]) : '',
      credentialId: parts[3] || '',
      credentialUrl: matchingCertLink?.href ?? '',
    });
  }

  const confidences: ParsedSectionConfidence[] = [
    {
      section: 'Personal',
      confidence:
        data.personal.fullName && data.personal.email
          ? 'high'
          : data.personal.fullName || data.personal.email
            ? 'medium'
            : 'low',
      note:
        data.personal.fullName && data.personal.email
          ? 'Detected name and contact fields cleanly.'
          : 'Check full name, email, phone, and city.',
      itemCount: [data.personal.fullName, data.personal.email, data.personal.phone].filter(Boolean).length,
    },
    {
      section: 'Experience',
      confidence:
        data.experience.length > 0 && data.experience.every((e) => e.role && e.company)
          ? 'high'
          : data.experience.length > 0
            ? 'medium'
            : 'low',
      note:
        data.experience.length > 0
          ? `Parsed ${data.experience.length} role(s); verify dates and employer splits.`
          : 'No Experience heading detected.',
      itemCount: data.experience.length,
    },
    {
      section: 'Education',
      confidence:
        data.education.length > 0 && data.education.every((e) => e.degree && e.school)
          ? 'high'
          : data.education.length > 0
            ? 'medium'
            : 'low',
      note: data.education.length > 0 ? `Parsed ${data.education.length} entry(ies).` : 'No Education heading detected.',
      itemCount: data.education.length,
    },
    {
      section: 'Skills',
      confidence: data.skills.length >= 4 ? 'high' : data.skills.length > 0 ? 'medium' : 'low',
      note: data.skills.length > 0 ? `Extracted ${data.skills.length} skills.` : 'No Skills section found.',
      itemCount: data.skills.length,
    },
  ];

  return {
    fileName,
    fileType,
    extractedData: data,
    confidences,
    unreadableItems,
  };
}

let pdfjsWorkerConfigured = false;

async function loadPdfJs() {
  const isNode =
    typeof process !== 'undefined' &&
    Boolean((process as { versions?: { node?: string } }).versions?.node);
  const pdfjs =
    isNode || typeof window === 'undefined'
      ? ((await import('pdfjs-dist/legacy/build/pdf.mjs')) as unknown as typeof import('pdfjs-dist'))
      : await import('pdfjs-dist');
  if (
    !pdfjsWorkerConfigured &&
    !isNode &&
    typeof window !== 'undefined' &&
    pdfjs.GlobalWorkerOptions
  ) {
    pdfjsWorkerConfigured = true;
    pdfjs.GlobalWorkerOptions.workerSrc = '/assets/pdfjs/pdf.worker.min.mjs';
  }
  return { pdfjs, isNode };
}

/**
 * Extracts per-page text lines in visual top-to-bottom, left-to-right reading order
 * from real PDF bytes using pdfjs-dist.
 */
export async function extractPdfTextLayerPages(bytes: Uint8Array): Promise<string[]> {
  const { pages } = await extractPdfRawDetails(bytes);
  return pages;
}

interface PdfRawExtraction {
  pages: string[];
  links: ParsedLinkRecord[];
  multiColumnDetected: boolean;
  multiColumnReason: string;
  tableDetected: boolean;
  tableReason: string;
  imageCount: number;
  isScannedPdf: boolean;
}

async function extractPdfRawDetails(bytes: Uint8Array): Promise<PdfRawExtraction> {
  const { pdfjs, isNode } = await loadPdfJs();
  let doc: Awaited<ReturnType<typeof pdfjs.getDocument>['promise']>;
  try {
    doc = await pdfjs.getDocument({
      data: new Uint8Array(bytes),
      useSystemFonts: true,
      ...(isNode ? { useWorkerFetch: false } : {}),
    }).promise;
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err ?? '');
    const name = err && typeof err === 'object' && 'name' in err ? String((err as { name?: unknown }).name) : '';
    if (/password/i.test(msg) || /PasswordException/i.test(name)) {
      throw new ResumeParseError(
        'PASSWORD_PROTECTED',
        'This PDF is password-protected. Please upload an unprotected copy.'
      );
    }
    throw new ResumeParseError(
      'UNREADABLE_FILE',
      'Could not read this PDF. It may be corrupted or unsupported.'
    );
  }

  const pages: string[] = [];
  const links: ParsedLinkRecord[] = [];
  let totalAlphaNumChars = 0;
  let totalImages = 0;
  let multiColumnDetected = false;
  let multiColumnReason = '';
  let tableDetected = false;
  let tableReason = '';

  const ops = (pdfjs as unknown as { OPS?: Record<string, number> }).OPS ?? {};
  const imageOpCodes = new Set(
    [ops['paintImageXObject'], ops['paintInlineImageXObject'], ops['paintImageMaskXObject']].filter(
      (n): n is number => typeof n === 'number'
    )
  );

  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const viewport = page.getViewport({ scale: 1 });
    const pageWidth = viewport.width || 612;
    const pageHeight = viewport.height || 792;

    const content = await page.getTextContent();
    const positioned = content.items
      .filter(
        (item): item is typeof item & { str: string; transform: number[]; width?: number } =>
          'str' in item && typeof item.str === 'string' && Array.isArray(item.transform)
      )
      .map((item) => ({
        str: item.str,
        x: item.transform[4] ?? 0,
        y: item.transform[5] ?? 0,
        width: typeof item.width === 'number' ? item.width : 0,
      }));

    // Read link annotations
    try {
      const annots = await page.getAnnotations();
      for (const a of annots) {
        if (a && typeof a === 'object' && 'subtype' in a && a.subtype === 'Link' && 'url' in a && typeof a.url === 'string') {
          const rect = Array.isArray(a.rect) ? a.rect : null;
          let anchorText = '';
          if (rect && rect.length === 4) {
            const [rx1, ry1, rx2, ry2] = rect as number[];
            anchorText = positioned
              .filter(
                (item) =>
                  item.x >= rx1 - 6 &&
                  item.x <= rx2 + 6 &&
                  item.y >= ry1 - 6 &&
                  item.y <= ry2 + 6
              )
              .map((item) => item.str)
              .join(' ')
              .trim();
          }
          links.push({
            text: anchorText || a.url,
            href: a.url,
            isReadableText: Boolean(a.url) && !/^\s*$/.test(anchorText || a.url),
          });
        }
      }
    } catch {
      // Ignore annotation errors on unusual PDFs
    }

    // Detect embedded images via operator list
    try {
      const opList = await page.getOperatorList();
      if (opList && Array.isArray(opList.fnArray)) {
        for (const fn of opList.fnArray) {
          if (imageOpCodes.has(fn)) {
            totalImages++;
          }
        }
      }
    } catch {
      // Ignore operator list inspection failures
    }

    // Group items onto visual lines (within 3pt Y)
    positioned.sort((a, b) => b.y - a.y || a.x - b.x);
    const visualLines: Array<{ y: number; items: Array<{ x: number; str: string; width: number }> }> = [];
    for (const item of positioned) {
      if (!item.str) continue;
      const line = visualLines.find((l) => Math.abs(l.y - item.y) <= 3);
      if (line) {
        line.items.push({ x: item.x, str: item.str, width: item.width });
      } else {
        visualLines.push({ y: item.y, items: [{ x: item.x, str: item.str, width: item.width }] });
      }
    }

    // Check body lines for multi-column or table grids
    const leftStarts: number[] = [];
    const rightColLines: number[] = [];
    let tableRowCount = 0;

    for (const line of visualLines) {
      line.items.sort((a, b) => a.x - b.x);
      const fullLineText = line.items.map((i) => i.str).join(' ').trim();
      if (!fullLineText || FOOTER_PAGE_RE.test(fullLineText)) continue;

      // Check for 3+ horizontally separated cells on a single line (table indicator)
      const nonSpaceItems = line.items.filter((i) => i.str.trim().length > 0);
      if (nonSpaceItems.length >= 3) {
        let wideGaps = 0;
        for (let i = 1; i < nonSpaceItems.length; i++) {
          const prev = nonSpaceItems[i - 1];
          const gap = nonSpaceItems[i].x - (prev.x + prev.width);
          if (gap > 28) wideGaps++;
        }
        if (wideGaps >= 2 && !fullLineText.includes('|')) {
          tableRowCount++;
        }
      }

      // Multi-column split: check items starting past page midpoint on same Y with left items,
      // excluding short right-aligned dates/locations
      if (line.y < pageHeight * 0.86) {
        const leftPart = nonSpaceItems.filter((i) => i.x < pageWidth * 0.44);
        const rightPart = nonSpaceItems.filter((i) => i.x >= pageWidth * 0.48);
        if (leftPart.length > 0 && rightPart.length > 0) {
          const rightText = rightPart.map((i) => i.str).join(' ').trim();
          const leftText = leftPart.map((i) => i.str).join(' ').trim();
          const rightIsDateOnly =
            /^(?:(?:[a-z]{3,9}\s+\d{4})|\d{4}[-/]\d{2}|(?:0?[1-9]|1[0-2])[/.]\d{4}|present|current|\s|[-–—to])+$/i.test(
              rightText
            );
          const firstRight = rightPart[0];
          const lastLeft = leftPart[leftPart.length - 1];
          const colGap = firstRight.x - (lastLeft.x + lastLeft.width);
          if (!rightIsDateOnly && colGap > 24 && leftText.length >= 6 && rightText.length >= 12) {
            rightColLines.push(firstRight.x);
          }
        } else if (nonSpaceItems.length > 0) {
          leftStarts.push(nonSpaceItems[0].x);
        }
      }
    }

    if (rightColLines.length >= 4 && !multiColumnDetected) {
      multiColumnDetected = true;
      multiColumnReason = `Page ${p} has ${rightColLines.length} side-by-side body rows across two horizontal columns.`;
    }
    if (tableRowCount >= 3 && !tableDetected) {
      tableDetected = true;
      tableReason = `Page ${p} contains ${tableRowCount} multi-cell rows arranged like a layout table.`;
    }

    const pageLines = visualLines
      .map((line) => {
        line.items.sort((a, b) => a.x - b.x);
        let text = '';
        for (const part of line.items) {
          text += (text && !text.endsWith(' ') && !part.str.startsWith(' ') ? ' ' : '') + part.str;
        }
        return text.trim();
      })
      .filter(Boolean);

    const joined = pageLines.join('\n');
    totalAlphaNumChars += joined.replace(/[^a-zA-Z0-9\p{L}]/gu, '').length;
    pages.push(joined);
  }

  const isScannedPdf = doc.numPages > 0 && totalAlphaNumChars < 30;
  return {
    pages,
    links,
    multiColumnDetected,
    multiColumnReason,
    tableDetected,
    tableReason,
    imageCount: totalImages,
    isScannedPdf,
  };
}

function buildDiagnosticsFromText(
  fileName: string,
  fileType: 'pdf' | 'docx',
  fileSizeBytes: number,
  pageTexts: string[],
  parsedData: ResumeData,
  flags: {
    isScannedPdf: boolean;
    hasTablesOrTextBoxes: boolean;
    tableOrTextBoxReason: string;
    isSingleColumn: boolean;
    columnLayoutNote: string;
    hasImagesOrIconsWithText: boolean;
    imageOrIconReason: string;
    links: ParsedLinkRecord[];
  }
): UploadedFileDiagnostics {
  const lines: ParsedLineRecord[] = [];
  const detectedHeadings: string[] = [];
  let currentSection = 'Header';
  let lineCounter = 0;

  pageTexts.forEach((pageBody, pIdx) => {
    const pageNum = pIdx + 1;
    const rawLines = pageBody.split(/\r?\n/);
    for (const raw of rawLines) {
      const text = raw.replace(/\s+/g, ' ').trim();
      if (!text || FOOTER_PAGE_RE.test(text)) continue;
      lineCounter++;
      const normalized = normalizeHeadingLine(text);
      if (normalized in SECTION_HEADING_MAP && text.length <= 45) {
        const canonical = SECTION_HEADING_MAP[normalized];
        if (!detectedHeadings.includes(canonical)) {
          detectedHeadings.push(canonical);
        }
        currentSection = canonical.charAt(0).toUpperCase() + canonical.slice(1);
      }
      lines.push({
        lineNumber: lineCounter,
        page: pageNum,
        text,
        section: currentSection,
      });
    }
  });

  // Check logical heading order (Summary -> Experience -> Education -> Skills -> Projects -> Certifications,
  // or Education before Experience for students/freshers)
  let headingsInLogicalOrder = detectedHeadings.length >= 2;
  if (detectedHeadings.length >= 2) {
    const idxOf = (sec: string) => detectedHeadings.indexOf(sec);
    const sumIdx = idxOf('summary');
    const expIdx = idxOf('experience');
    const eduIdx = idxOf('education');
    const certIdx = idxOf('certifications');
    if (sumIdx > 1) headingsInLogicalOrder = false;
    if (certIdx !== -1 && expIdx !== -1 && certIdx < expIdx) headingsInLogicalOrder = false;
    if (certIdx !== -1 && eduIdx !== -1 && certIdx < eduIdx) headingsInLogicalOrder = false;
    // Check basic standard order violations beyond student Edu-first
    const nonEduOrder = detectedHeadings.filter((h) => h !== 'education');
    const expectedNonEdu = STANDARD_SECTION_ORDER.filter((h) => h !== 'education' && nonEduOrder.includes(h));
    if (nonEduOrder.join(',') !== expectedNonEdu.join(',') && !(idxOf('skills') !== -1 && idxOf('experience') !== -1)) {
      // Allow skills before experience (tech template)
      const allowedAlt = ['summary', 'skills', 'experience', 'projects', 'certifications'].filter((h) =>
        nonEduOrder.includes(h)
      );
      if (nonEduOrder.join(',') !== allowedAlt.join(',')) {
        headingsInLogicalOrder = false;
      }
    }
  }

  // Date format consistency across Experience & Education lines
  const dateFormatsFound: Array<{ format: string; sample: string; lineNumber: number }> = [];
  const distinctFormats = new Set<string>();
  for (const line of lines) {
    if (line.section !== 'Experience' && line.section !== 'Education' && line.section !== 'Projects') continue;
    for (const m of line.text.matchAll(DATE_MONTH_YEAR_RE)) {
      distinctFormats.add('Month Year (e.g. Jan 2023)');
      dateFormatsFound.push({ format: 'Month Year (e.g. Jan 2023)', sample: m[0], lineNumber: line.lineNumber });
    }
    for (const m of line.text.matchAll(DATE_MM_YYYY_RE)) {
      distinctFormats.add('MM/YYYY');
      dateFormatsFound.push({ format: 'MM/YYYY', sample: m[0], lineNumber: line.lineNumber });
    }
    for (const m of line.text.matchAll(DATE_MM_DOT_YYYY_RE)) {
      distinctFormats.add('MM.YYYY');
      dateFormatsFound.push({ format: 'MM.YYYY', sample: m[0], lineNumber: line.lineNumber });
    }
    for (const m of line.text.matchAll(DATE_YYYY_MM_RE)) {
      distinctFormats.add('YYYY/MM or YYYY-MM');
      dateFormatsFound.push({ format: 'YYYY/MM or YYYY-MM', sample: m[0], lineNumber: line.lineNumber });
    }
  }
  const datesConsistent = distinctFormats.size <= 1;

  // Garbled or PUA icon glyphs
  const rawExtractedText = lines.map((l) => l.text).join('\n');
  const garbledSet = new Set<string>(findUnusualCharacters(rawExtractedText));
  if (rawExtractedText.includes('\uFFFD')) garbledSet.add('\uFFFD');
  const puaMatches = rawExtractedText.match(/[\uE000-\uF8FF]/g);
  if (puaMatches) {
    for (const ch of puaMatches.slice(0, 6)) garbledSet.add(ch);
  }

  // Roles without bullets
  const rolesWithoutBullets: Array<{ title: string; lineNumber?: number }> = [];
  for (const exp of parsedData.experience) {
    if (exp.bullets.length === 0) {
      const matchLine = lines.find((l) => l.section === 'Experience' && exp.role && l.text.includes(exp.role));
      rolesWithoutBullets.push({
        title: exp.role || exp.company || 'Experience entry',
        lineNumber: matchLine?.lineNumber,
      });
    }
  }

  // Over-3-line bullets (~90 chars per PDF line -> > 270 chars)
  const overThreeLineBullets: Array<{ text: string; estimatedLines: number; lineNumber?: number }> = [];
  for (const exp of parsedData.experience) {
    for (const rawB of exp.bullets) {
      const b = stripLeadingBullet(rawB);
      const estLines = Math.ceil(b.length / 88);
      if (estLines > 3) {
        const matchLine = lines.find((l) => l.text.includes(b.slice(0, 32)));
        overThreeLineBullets.push({
          text: b,
          estimatedLines: estLines,
          lineNumber: matchLine?.lineNumber,
        });
      }
    }
  }

  // Weak opening verbs repeated across roles
  const openerRoleMap = new Map<string, Set<string>>();
  const openerLinesMap = new Map<string, number[]>();
  for (const exp of parsedData.experience) {
    const roleKey = exp.id;
    for (const rawB of exp.bullets) {
      const clean = stripLeadingBullet(rawB).toLowerCase();
      for (const verb of WEAK_OPENER_VERBS) {
        if (clean.startsWith(verb + ' ')) {
          if (!openerRoleMap.has(verb)) openerRoleMap.set(verb, new Set());
          openerRoleMap.get(verb)!.add(roleKey);
          const matchLine = lines.find((l) => l.text.toLowerCase().includes(clean.slice(0, 28)));
          if (!openerLinesMap.has(verb)) openerLinesMap.set(verb, []);
          if (matchLine) openerLinesMap.get(verb)!.push(matchLine.lineNumber);
          break;
        }
      }
    }
  }
  const repeatedWeakOpeners: Array<{ verb: string; count: number; lineNumbers: number[] }> = [];
  for (const [verb, roles] of openerRoleMap.entries()) {
    const lineNums = openerLinesMap.get(verb) ?? [];
    if (roles.size >= 2 || lineNums.length >= 2) {
      repeatedWeakOpeners.push({ verb, count: Math.max(roles.size, lineNums.length), lineNumbers: lineNums });
    }
  }

  // First-person pronouns (in Summary / Experience / Projects)
  const firstPersonPronouns: Array<{ word: string; lineNumber: number; text: string }> = [];
  for (const line of lines) {
    if (line.section === 'Header') continue;
    const match = FIRST_PERSON_RE.exec(line.text);
    FIRST_PERSON_RE.lastIndex = 0;
    if (match) {
      firstPersonPronouns.push({ word: match[1], lineNumber: line.lineNumber, text: line.text });
    }
  }

  // Placeholder text left in
  const placeholderMatches: Array<{ token: string; lineNumber: number; text: string }> = [];
  for (const line of lines) {
    const match = PLACEHOLDER_RE.exec(line.text);
    PLACEHOLDER_RE.lastIndex = 0;
    if (match) {
      placeholderMatches.push({ token: match[1], lineNumber: line.lineNumber, text: line.text });
    }
  }

  // Map readable links to lines
  const readableLinks = flags.links.map((lk) => {
    const matchLine = lines.find((l) => l.text.toLowerCase().includes(lk.text.toLowerCase().slice(0, 20)));
    return {
      ...lk,
      lineNumber: matchLine?.lineNumber,
    };
  });

  const wordCount = rawExtractedText.trim() ? rawExtractedText.trim().split(/\s+/).length : 0;

  return {
    fileName,
    fileType,
    fileSizeBytes,
    pageCount: Math.max(1, pageTexts.length),
    wordCount,
    isScannedPdf: flags.isScannedPdf,
    rawExtractedText,
    pageTexts,
    lines,
    detectedHeadings,
    headingsInLogicalOrder,
    hasTablesOrTextBoxes: flags.hasTablesOrTextBoxes,
    tableOrTextBoxReason: flags.tableOrTextBoxReason,
    isSingleColumn: flags.isSingleColumn,
    columnLayoutNote: flags.columnLayoutNote,
    hasImagesOrIconsWithText: flags.hasImagesOrIconsWithText,
    imageOrIconReason: flags.imageOrIconReason,
    dateFormatsFound,
    datesConsistent,
    readableLinks,
    garbledTokens: [...garbledSet].slice(0, 12),
    rolesWithoutBullets,
    overThreeLineBullets,
    repeatedWeakOpeners,
    firstPersonPronouns,
    placeholderMatches,
  };
}

/**
 * Parses an uploaded PDF or DOCX file in the browser, producing both ResumeData and rich
 * UploadedFileDiagnostics for the ATS Checker.
 */
export async function parseUploadedResumeWithDiagnostics(
  file: File,
  options?: { maxBytes?: number }
): Promise<ParsedUploadResult> {
  const maxBytes = options?.maxBytes ?? MAX_RESUME_FILE_BYTES;
  const check = validateResumeFile(file, maxBytes);
  if (!check.valid) {
    throw new ResumeParseError(check.code, check.message);
  }

  const buf = new Uint8Array(await file.arrayBuffer());
  validateFileMagicBytes(buf, check.fileType);

  if (check.fileType === 'docx') {
    let zip: JSZip;
    try {
      zip = await JSZip.loadAsync(buf);
    } catch {
      throw new ResumeParseError(
        'UNREADABLE_FILE',
        'Could not open this DOCX archive. It may be corrupted or password-protected.'
      );
    }

    if (zip.file('EncryptionInfo') || zip.file('EncryptedPackage')) {
      throw new ResumeParseError(
        'PASSWORD_PROTECTED',
        'This DOCX file is password-protected. Please upload an unprotected copy.'
      );
    }

    const docEntry = zip.file('word/document.xml');
    if (!docEntry) {
      throw new ResumeParseError('UNREADABLE_FILE', 'Invalid DOCX archive: missing word/document.xml.');
    }
    const xml = await docEntry.async('text');

    // Read hyperlinks from word/_rels/document.xml.rels
    const relTargets = new Map<string, string>();
    const relsEntry = zip.file('word/_rels/document.xml.rels');
    if (relsEntry) {
      const relsXml = await relsEntry.async('text');
      for (const m of relsXml.matchAll(/Id="(rId\d+)"[^>]*Target="([^"]+)"/g)) {
        relTargets.set(m[1], m[2]);
      }
    }

    const links: ParsedLinkRecord[] = [];
    for (const m of xml.matchAll(/<w:hyperlink\b[^>]*r:id="(rId\d+)"[^>]*>([\s\S]*?)<\/w:hyperlink>/g)) {
      const href = relTargets.get(m[1]) ?? '';
      const anchorText = m[2].replace(/<[^>]+>/g, '').trim();
      if (href) {
        links.push({
          text: anchorText || href,
          href,
          isReadableText: Boolean(anchorText),
        });
      }
    }

    const hasTables = /<w:tbl[\s>]/.test(xml);
    const hasTextBoxes = /<w:txbxContent[\s>]|<v:textbox[\s>]/.test(xml);
    const multiColsMatch = /<w:cols\b[^>]*w:num="(\d+)"/.exec(xml);
    const hasMultiCols = Boolean(multiColsMatch && Number(multiColsMatch[1]) > 1);
    const hasDrawings = /<w:drawing[\s>]|<w:pict[\s>]/.test(xml) || zip.file(/^word\/media\//).length > 0;

    // Extract paragraphs in reading order, preserving list bullet markers
    const paragraphs: string[] = [];
    for (const pMatch of xml.matchAll(/<w:p(?:\s[^>]*)?>([\s\S]*?)<\/w:p>/g)) {
      const pBody = pMatch[1];
      const isListItem = /<w:numPr[\s>]/.test(pBody);
      const rawText = pBody
        .replace(/<w:tab[^>]*\/>/g, ' | ')
        .replace(/<[^>]+>/g, '')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/\s+/g, ' ')
        .trim();
      if (!rawText) continue;
      paragraphs.push(isListItem && !/^[•\-*]/.test(rawText) ? `• ${rawText}` : rawText);
    }

    const decoded = paragraphs.join('\n');
    const parsed = parseResumeTextToStructuredData(decoded, file.name, 'docx', links);
    const diagnostics = buildDiagnosticsFromText(
      file.name,
      'docx',
      file.size,
      [decoded],
      parsed.extractedData,
      {
        isScannedPdf: false,
        hasTablesOrTextBoxes: hasTables || hasTextBoxes,
        tableOrTextBoxReason: hasTables
          ? 'DOCX contains <w:tbl> table cells, which older ATS parsers may read out of order.'
          : hasTextBoxes
            ? 'DOCX contains floating text boxes (<w:txbxContent>), which many ATS parsers skip.'
            : '',
        isSingleColumn: !hasMultiCols && !hasTables,
        columnLayoutNote: hasMultiCols
          ? `DOCX specifies ${multiColsMatch?.[1]}-column page layout.`
          : hasTables
            ? 'DOCX uses a table layout that behaves like multiple columns.'
            : 'Single-column reading order confirmed.',
        hasImagesOrIconsWithText: hasDrawings,
        imageOrIconReason: hasDrawings
          ? 'DOCX contains embedded images or shapes; ensure no contact info or text is trapped inside graphics.'
          : '',
        links,
      }
    );

    return { ...parsed, diagnostics };
  }

  // PDF extraction
  const pdfRaw = await extractPdfRawDetails(buf);
  const fullText = pdfRaw.pages.join('\n');
  const parsed = parseResumeTextToStructuredData(fullText, file.name, 'pdf', pdfRaw.links);
  const diagnostics = buildDiagnosticsFromText(
    file.name,
    'pdf',
    file.size,
    pdfRaw.pages,
    parsed.extractedData,
    {
      isScannedPdf: pdfRaw.isScannedPdf,
      hasTablesOrTextBoxes: pdfRaw.tableDetected,
      tableOrTextBoxReason: pdfRaw.tableReason,
      isSingleColumn: !pdfRaw.multiColumnDetected,
      columnLayoutNote: pdfRaw.multiColumnDetected
        ? pdfRaw.multiColumnReason
        : 'Single-column reading order confirmed.',
      hasImagesOrIconsWithText: pdfRaw.imageCount > 0 && pdfRaw.isScannedPdf
        ? true
        : pdfRaw.imageCount > 1, // 1 image can be a headshot; >1 indicates embedded icon/graphic assets
      imageOrIconReason:
        pdfRaw.imageCount > 1
          ? `Detected ${pdfRaw.imageCount} embedded images/graphics in the PDF; icons or graphics carrying text cannot be read by ATS.`
          : '',
      links: pdfRaw.links,
    }
  );

  return { ...parsed, diagnostics };
}

/**
 * Backward-compatible helper used by Resume Builder upload-import.
 */
export async function parseUploadedResumeFile(file: File): Promise<ParsedUploadResult> {
  return parseUploadedResumeWithDiagnostics(file, { maxBytes: 8 * 1024 * 1024 });
}

/**
 * Renders PDF pages in the browser as PNG data URLs for the Original Preview toggle.
 * Runs 100% locally in the browser using pdfjs-dist.
 */
export async function renderPdfPagePreviewDataUrls(
  bytes: Uint8Array,
  maxPages = 5
): Promise<string[]> {
  if (typeof document === 'undefined') return [];
  const { pdfjs } = await loadPdfJs();
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(bytes),
    useSystemFonts: true,
  }).promise;

  const limit = Math.min(doc.numPages, maxPages);
  const urls: string[] = [];
  for (let p = 1; p <= limit; p++) {
    const page = await doc.getPage(p);
    const viewport = page.getViewport({ scale: 1.35 });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;
    await page.render({ canvas, canvasContext: ctx, viewport }).promise;
    urls.push(canvas.toDataURL('image/png'));
  }
  return urls;
}
