// packages/shared/src/resume/resume.models.ts

export type ResumeTemplateId =
  | 'classic'
  | 'modern'
  | 'tech'
  | 'fresher'
  | 'executive'
  | 'academic'
  | 'rirekisho';

export type ResumeAccentId = 'charcoal' | 'navy' | 'slate' | 'forest' | 'burgundy';

export type ResumePageSize = 'letter' | 'a4';

export type CareerStage = 'student' | 'fresher' | 'experienced' | 'career-switcher';

export type CountryCode =
  | 'IN'
  | 'US'
  | 'GB'
  | 'CA'
  | 'AU'
  | 'DE'
  | 'SG'
  | 'AE'
  | 'NL'
  | 'FR'
  | 'JP'
  | 'OTHER';

export type ExperienceTenure = 'under-10' | '10-plus';

export type VersionStatus = 'Draft' | 'Applied' | 'Interview' | 'Rejected' | 'Offer';

export interface RirekishoFields {
  furiganaName: string;
  nearestStation: string;
  commuteTime: string;
  motivation: string;
}

export type FieldVisibility = 'required' | 'optional' | 'hidden';

export type WizardStepId =
  | 'about'
  | 'personal'
  | 'photo'
  | 'summary'
  | 'experience'
  | 'education'
  | 'skills'
  | 'projects'
  | 'certifications'
  | 'review'
  | 'preview';

export type ResumeSectionKey =
  | 'summary'
  | 'experience'
  | 'education'
  | 'skills'
  | 'projects'
  | 'certifications';

export interface CountryPersonalFieldRule {
  visibility: FieldVisibility;
  label: string;
  placeholder: string;
  hint?: string;
}

export type DateFormatStyle = 'month-year' | 'mm-yyyy' | 'yyyy-mm';

export interface CountryRuleConfig {
  code: CountryCode;
  name: string;
  isGenericFallback: boolean;
  defaultPageSize: ResumePageSize;
  dateFormatStyle: DateFormatStyle;
  datePresentLabel: string;
  rirekishoEnabled?: boolean;
  summaryHeadingLabel: string;
  experienceHeadingLabel: string;
  educationHeadingLabel: string;
  skillsHeadingLabel: string;
  projectsHeadingLabel: string;
  certificationsHeadingLabel: string;
  photo: {
    visibility: 'optional' | 'hidden';
    note: string;
  };
  lengthGuidance: {
    studentFresherMaxPages?: 1 | 2;
    standardMaxPages: 1 | 2;
    seniorMaxPages: 1 | 2;
    noteStudentFresher?: string;
    noteUnder10Years: string;
    note10PlusYears: string;
  };
  personalFields: {
    fullName: CountryPersonalFieldRule;
    email: CountryPersonalFieldRule;
    phone: CountryPersonalFieldRule;
    city: CountryPersonalFieldRule;
    linkedin: CountryPersonalFieldRule;
    portfolio: CountryPersonalFieldRule;
    dateOfBirth: CountryPersonalFieldRule;
    maritalStatus: CountryPersonalFieldRule;
  };
  conventionNote: string;
}

export interface CountryCheckerNoteItem {
  label: string;
  value: string;
  sourceLabel: string;
  sourceUrl: string;
}

export interface CountryCheckerNotes {
  country: CountryCode;
  countryName: string;
  items: CountryCheckerNoteItem[];
}

export interface PersonalInfo {
  fullName: string;
  targetRole: string;
  email: string;
  phone: string;
  city: string;
  linkedin: string;
  portfolio: string;
}

export interface ExperienceEntry {
  id: string;
  role: string;
  company: string;
  location: string;
  startDate: string; // YYYY-MM
  endDate: string;   // YYYY-MM (ignored when isCurrent is true)
  isCurrent: boolean;
  bullets: string[];
}

export interface EducationEntry {
  id: string;
  degree: string;
  school: string;
  location: string;
  startDate: string; // YYYY-MM
  endDate: string;   // YYYY-MM
  isCurrent: boolean;
  gpa?: string;
  gpaOutOf?: string;
  details: string;
}

export interface ProjectEntry {
  id: string;
  name: string;
  techStack: string;
  link: string;
  startDate: string; // YYYY-MM
  endDate: string;   // YYYY-MM
  isCurrent: boolean;
  bullets: string[];
}

export interface CertificationEntry {
  id: string;
  name: string;
  issuer: string;
  issueDate: string; // YYYY-MM
  credentialId: string;
  credentialUrl?: string;
}

export interface ResumeData {
  personal: PersonalInfo;
  summary: string;
  experience: ExperienceEntry[];
  education: EducationEntry[];
  skills: string[];
  projects: ProjectEntry[];
  publications?: ProjectEntry[];
  certifications: CertificationEntry[];
  rirekisho?: RirekishoFields;
}

export interface TailoringChangeItem {
  id: string;
  section: 'Experience' | 'Skills';
  entryTitle: string;
  reason: string;
  beforeText: string;
  afterText: string;
}

export interface TailoringGapReport {
  haveIt: Array<{ requirement: string; evidence: string }>;
  partlyHaveIt: Array<{ requirement: string; note: string }>;
  missing: Array<{ requirement: string }>;
}

export interface TailoringResult {
  generatedAt: string;
  sourceJobDescription: string;
  tailoredData: ResumeData;
  changeLog: TailoringChangeItem[];
  gapReport: TailoringGapReport;
  validation: {
    valid: boolean;
    offendingItems: string[];
  };
}

export interface ParsedSectionConfidence {
  section: string;
  confidence: 'high' | 'medium' | 'low';
  note: string;
  itemCount: number;
}

export interface ParsedLineRecord {
  lineNumber: number;
  page: number;
  text: string;
  section: string;
}

export interface ParsedLinkRecord {
  text: string;
  href: string;
  isReadableText: boolean;
  lineNumber?: number;
}

export interface UploadedFileDiagnostics {
  fileName: string;
  fileType: 'pdf' | 'docx';
  fileSizeBytes: number;
  pageCount: number;
  wordCount: number;
  isScannedPdf: boolean;
  rawExtractedText: string;
  pageTexts: string[];
  lines: ParsedLineRecord[];
  detectedHeadings: string[];
  headingsInLogicalOrder: boolean;
  hasTablesOrTextBoxes: boolean;
  tableOrTextBoxReason: string;
  isSingleColumn: boolean;
  columnLayoutNote: string;
  hasImagesOrIconsWithText: boolean;
  imageOrIconReason: string;
  dateFormatsFound: Array<{ format: string; sample: string; lineNumber: number }>;
  datesConsistent: boolean;
  readableLinks: ParsedLinkRecord[];
  garbledTokens: string[];
  rolesWithoutBullets: Array<{ title: string; lineNumber?: number }>;
  overThreeLineBullets: Array<{ text: string; estimatedLines: number; lineNumber?: number }>;
  repeatedWeakOpeners: Array<{ verb: string; count: number; lineNumbers: number[] }>;
  firstPersonPronouns: Array<{ word: string; lineNumber: number; text: string }>;
  placeholderMatches: Array<{ token: string; lineNumber: number; text: string }>;
}

export interface ParsedUploadResult {
  fileName: string;
  fileType: 'pdf' | 'docx';
  extractedData: ResumeData;
  confidences: ParsedSectionConfidence[];
  unreadableItems: Array<{ rawText: string; reason: string }>;
  diagnostics?: UploadedFileDiagnostics;
}

export type ResumeParseErrorCode =
  | 'INVALID_TYPE'
  | 'FILE_TOO_LARGE'
  | 'EMPTY_FILE'
  | 'PASSWORD_PROTECTED'
  | 'SCANNED_PDF'
  | 'UNREADABLE_FILE';

export class ResumeParseError extends Error {
  constructor(
    public readonly code: ResumeParseErrorCode,
    message: string
  ) {
    super(message);
    this.name = 'ResumeParseError';
  }
}

export interface AtsParseWarning {
  severity: AtsSeverity;
  code: string;
  message: string;
}

export interface AtsPdfVerificationDetails {
  source: 'pdf-layer' | 'layout-fallback';
  detectedHeadings: string[];
  contactDetected: {
    email: boolean;
    phone: boolean;
    links: boolean;
  };
  parsedDatesCount: number;
  readingOrderOk: boolean;
  droppedOrGarbledTokens: string[];
}

export interface AtsParseViewReport {
  extractedText: string;
  pageTexts: string[];
  warnings: AtsParseWarning[];
  verification?: AtsPdfVerificationDetails;
}

export interface TopicChecklistItem {
  concept: string;
  whyItMatters: string;
  status: 'Your resume shows this' | 'Partly' | 'Not in your resume';
  evidenceBullet?: string;
}

export interface CoverLetterAnswers {
  companyName: string;
  roleTitle: string;
  whyCompany: string;
  companyFact: string;
  hiringManager: string;
  tone: 'formal' | 'warm';
}

export interface CoverLetterDraft {
  id: string;
  label?: string;
  createdAt: string;
  sourceVersionId?: string;
  sourceVersionName?: string;
  sourceMode?: 'jd-based' | 'info-based';
  sourceJobTitleOrSnippet?: string;
  resumeNameLabel?: string;
  answers: CoverLetterAnswers;
  paragraphs: string[];
  placeholdersUsed: string[];
  paragraphDecisions?: Record<number, boolean | null>;
  accepted: boolean | null;
}

export interface ResumeVersion {
  id: string;
  name: string;
  status: VersionStatus;
  updatedAt: string; // ISO timestamp
  careerStage: CareerStage;
  country: CountryCode;
  experienceTenure: ExperienceTenure;
  photoDataUrl: string;
  includeProjects: boolean;
  showFullUrls?: boolean;
  skippedSteps: WizardStepId[];
  currentStepId: WizardStepId;
  templateId: ResumeTemplateId;
  accentId: ResumeAccentId;
  pageSize: ResumePageSize;
  jobDescription: string;
  tailoring?: TailoringResult | null;
  coverLetter?: CoverLetterDraft | null;
  coverLetters?: CoverLetterDraft[];
  data: ResumeData;
}

export type TemplatePhotoSlot = 'none' | 'top-right-circle' | 'in-band';
export type TemplateHeaderStyle = 'plain' | 'name-rule' | 'dark-band' | 'boxed-grid';
export type TemplateHeadingStyle =
  | 'rule-below'
  | 'accent-left'
  | 'uppercase-bar'
  | 'subtle-caps'
  | 'boxed-header';

export interface ResumeTemplateSpec {
  id: ResumeTemplateId;
  name: string;
  tagline: string;
  countries: 'ALL' | readonly CountryCode[];
  countryOnly?: CountryCode;
  atsSafe: boolean;
  atsBadge: 'ATS-safe' | 'Creative, may not parse well' | 'Formal form, not ATS-safe';
  layoutKind?: 'single-column' | 'two-column';
  columns?: 1 | 2;
  page: {
    marginXPt: number;
    marginTopPt: number;
    marginBottomPt: number;
  };
  header: {
    alignment: 'center' | 'left';
    style: TemplateHeaderStyle;
    photoSlot: TemplatePhotoSlot;
    photoShape: 'circle' | 'rect';
    photoDefaultEnabled: boolean;
    nameSizePt: number;
    nameRuleOnly?: boolean;
    fixedRuleHex?: string;
    titleStyle: 'regular' | 'muted' | 'uppercase-subtle';
    dividerStyle: 'thin' | 'accent' | 'none';
    bandBgHex?: string;
    bandTextHex?: string;
    bandMutedHex?: string;
  };
  sections: {
    headingStyle: TemplateHeadingStyle;
    order: ResumeSectionKey[];
    skillsStyle: 'plain-comma';
    gapPt: number;
    publicationsAfterEducation?: boolean;
  };
  entries: {
    roleTitleWeight: 'bold' | 'semibold';
    dateAlignment: 'right';
    companyLineStyle: 'italic-muted' | 'regular-muted';
  };
  bullets: {
    alignment: 'left';
    indentPt: number;
    hangingIndentPt: number;
    marker: string;
  };
  typography: {
    fontFamilyCss: string;
    fontFamilyLabel: string;
    pdfFontStyle: 'serif' | 'sans';
    bodySizePt: number;
    lineHeightMultiplier: number;
    maxRecommendedPages: number;
  };
  // Flat convenience aliases preserved for existing exporters/specs
  fontFamilyCss: string;
  fontFamilyLabel: string;
  pdfFontStyle: 'serif' | 'sans';
  bodySizePt: number;
  maxRecommendedPages: number;
  headerAlign: 'center' | 'left';
  sectionOrder: ResumeSectionKey[];
  headingStyle: TemplateHeadingStyle;
  paletteIds: readonly ResumeAccentId[];
  cardArtUrl: string;
}

export interface ResumeAccentSpec {
  id: ResumeAccentId;
  label: string;
  hex: string; // Guaranteed dark, ATS-safe, high contrast on #FFFFFF
  textHex: string;
  mutedHex: string;
  ruleHex: string;
}

export type AtsSeverity = 'pass' | 'warn' | 'fail';

export interface AtsCheckItem {
  id: string;
  section:
    | 'Contact'
    | 'Summary'
    | 'Experience'
    | 'Education'
    | 'Skills'
    | 'Projects'
    | 'Certifications'
    | 'Formatting'
    | 'Keywords';
  severity: AtsSeverity;
  severityGroup?: 'Must fix' | 'Should fix' | 'Nice to have';
  title: string;
  tip: string;
  whatFound?: string;
  whyItHurts?: string;
  exactFix?: string;
  jumpStep?: WizardStepId;
  jumpLabel?: string;
  pointsEarned: number;
  pointsMax: number;
}

export interface AtsSectionScore {
  section: AtsCheckItem['section'];
  earned: number;
  max: number;
  percent: number;
  status: AtsSeverity;
  checks: AtsCheckItem[];
}

export interface KeywordMatchResult {
  totalKeywords: number;
  matched: string[];
  missing: string[];
  matchPercent: number;
}

export interface BulletSuggestion {
  id: string;
  entryType: 'experience' | 'project';
  entryId: string;
  entryTitle: string;
  bulletIndex: number;
  original: string;
  issues: string[];
  suggested: string;
}

export interface AtsReport {
  overallScore: number; // 0–100
  label: 'Strong' | 'Good' | 'Needs work';
  estimatedPages: number;
  recommendedMaxPages: number;
  wordCount: number;
  checks: AtsCheckItem[];
  sectionScores: AtsSectionScore[];
  keywordMatch: KeywordMatchResult | null;
  unusualCharacters: string[];
  unknownSkills: string[];
  mismatchedLinks: string[];
  longBulletCount: number;
  bulletSuggestions: BulletSuggestion[];
}

export type CheckerSubScoreId = 'content' | 'structure' | 'ats-essentials' | 'job-match';

export interface CheckerPreviewRef {
  lineNumber?: number;
  sectionHeading?: string;
  snippet?: string;
}

export interface CheckerCheckItem {
  id: string;
  subScoreId: CheckerSubScoreId;
  title: string;
  severity: AtsSeverity;
  pointsEarned: number;
  pointsMax: number;
  pointsLost: number;
  whatWeFound: string;
  whyItMatters: string;
  exactFix: string;
  previewRef?: CheckerPreviewRef;
}

export interface CheckerSubScore {
  id: CheckerSubScoreId;
  label: string;
  weightPercent: number;
  earned: number;
  max: number;
  percent: number;
  status: AtsSeverity;
  unavailableReason?: string;
  checks: CheckerCheckItem[];
}

export interface CheckerMissingItem {
  id: string;
  item: string;
  source: 'Country standard' | 'Job description' | 'ATS baseline';
  whyExpected: string;
  previewRef?: CheckerPreviewRef;
}

export interface CheckerImproveItem {
  id: string;
  rank: number;
  subScoreId: CheckerSubScoreId;
  subScoreLabel: string;
  title: string;
  potentialGain: number;
  exactFix: string;
  whyItMatters: string;
  previewRef?: CheckerPreviewRef;
}

export interface CheckerRubricCheckSpec {
  id: string;
  title: string;
  maxPoints: number;
  passCondition: string;
  failCondition: string;
}

export interface CheckerRubricCategorySpec {
  id: CheckerSubScoreId;
  label: string;
  weightPercent: number;
  description: string;
  checks: readonly CheckerRubricCheckSpec[];
}

export interface CheckerRubricSpec {
  totalMaxPoints: number;
  categories: readonly CheckerRubricCategorySpec[];
}

export interface ResumeCheckerReport {
  fileName: string;
  fileType: 'pdf' | 'docx';
  country: CountryCode;
  hasJobDescription: boolean;
  isScannedBlocked: boolean;
  scannedReason?: string;
  overallScore: number | null;
  label: 'Strong' | 'Good' | 'Needs work' | 'OCR needed';
  subScores: CheckerSubScore[];
  missingItems: CheckerMissingItem[];
  topImprovements: CheckerImproveItem[];
  keywordMatch: KeywordMatchResult | null;
  countryNotes: CountryCheckerNotes;
  diagnostics: UploadedFileDiagnostics;
  extractedData: ResumeData;
  sharedBuilderReport: AtsReport | null;
  pageCount: number;
  recommendedMaxPages: number;
  wordCount: number;
}

export interface LandingHeadlineConfig {
  text: string;
  highlight?: string;
}

export interface LandingOptionConfig {
  id: string;
  templateId: ResumeTemplateId;
  accentId?: ResumeAccentId;
  suggestedRole?: string;
  name: string;
  description: string;
  visible: boolean;
  order: number;
}

export interface LandingConfig {
  hero: {
    headlines: LandingHeadlineConfig[];
    headlineIntervalMs?: number;
    subtext: string;
    privacyNote?: string;
    primaryButtonLabel: string;
    blankOptionLabel: string;
    previewOptionLabel: string;
  };
  popularSection: {
    visible: boolean;
    heading: string;
    ariaLabel?: string;
    cycleIntervalMs?: number;
    options: LandingOptionConfig[];
  };
}

export interface ValidationIssue {
  field: string;
  message: string;
}
