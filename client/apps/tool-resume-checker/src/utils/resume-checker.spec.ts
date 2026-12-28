// apps/tool-resume-checker/src/utils/resume-checker.spec.ts
import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { PDFDocument } from 'pdf-lib';
import {
  CHECKER_RUBRIC,
  MAX_RESUME_FILE_BYTES,
  ResumeParseError,
  STOP_WORDS,
  SYNONYM_GROUPS,
  analyzeResumeAts,
  applyDeterministicAtsFixes,
  createEmptyResumeData,
  createSampleResumeData,
  evaluateUploadedResumeAts,
  getAccentSpec,
  getTemplateSpec,
  parseResumeTextToStructuredData,
  parseUploadedResumeWithDiagnostics,
  validateResumeFile,
  type ResumeData,
} from '@acklet/shared/resume';
import { generateResumeDocx } from '../../../tool-resume-builder/src/utils/docx-exporter.util';
import { generateResumePdf } from '../../../tool-resume-builder/src/utils/pdf-exporter.util';
import { SAMPLE_JOB_DESCRIPTION } from '../../../tool-resume-builder/src/config/templates.config';
import {
  CHECKER_LANDING_CONFIG,
  buildCheckerLandingChipGroups,
  getCheckerLandingHeadlines,
} from '../config/landing-config.util';
import {
  buildCheckerSummaryText,
  generateCheckerReportPdf,
} from './checker-report-export.util';

function makeFileFromBytes(bytes: Uint8Array, name: string, type: string): File {
  return new File([bytes as unknown as BlobPart], name, { type });
}

async function makeDocxFile(documentXml: string, relsXml = '', name = 'resume.docx'): Promise<File> {
  const zip = new JSZip();
  zip.file('[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"></Types>');
  zip.file('word/document.xml', documentXml);
  if (relsXml) {
    zip.file('word/_rels/document.xml.rels', relsXml);
  }
  const buf = await zip.generateAsync({ type: 'uint8array' });
  return makeFileFromBytes(
    buf,
    name,
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  );
}

describe('Resume ATS Checker — Validation, Parsing, Scoring & Cross-Check', () => {
  it('loads changeable headlines and popular check presets from landing-config.json', () => {
    const headlines = getCheckerLandingHeadlines();
    expect(headlines.length).toBeGreaterThanOrEqual(2);
    expect(CHECKER_LANDING_CONFIG.hero.primaryButtonLabel).toBe('Choose PDF or DOCX');
    const groups = buildCheckerLandingChipGroups();
    expect(groups.length).toBe(3);
    expect(groups[0].length).toBe(6);
    expect(groups[1].length).toBe(6);
    expect(groups[2].length).toBe(6);
    expect(groups[0].map((c) => c.presetValue)).toEqual(['US', 'GB', 'IN', 'DE', 'JP', 'US']);
  });

  it('validates file types, 5 MB limit, empty files, and encrypted DOCX headers', async () => {
    expect(validateResumeFile({ name: 'bad.txt', size: 100, type: 'text/plain' }).valid).toBe(false);
    expect(validateResumeFile({ name: 'old.doc', size: 100, type: 'application/msword' }).valid).toBe(false);
    expect(validateResumeFile({ name: 'empty.pdf', size: 0, type: 'application/pdf' }).valid).toBe(false);
    expect(
      validateResumeFile({
        name: 'big.pdf',
        size: MAX_RESUME_FILE_BYTES + 1,
        type: 'application/pdf',
      }).valid
    ).toBe(false);
    expect(validateResumeFile({ name: 'ok.pdf', size: 1024, type: 'application/pdf' }).valid).toBe(true);
    expect(
      validateResumeFile({
        name: 'ok.docx',
        size: 1024,
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      }).valid
    ).toBe(true);

    // Encrypted OLE DOCX header
    const oleBytes = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0x00, 0x00, 0x00, 0x00]);
    const encFile = makeFileFromBytes(
      oleBytes,
      'locked.docx',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    );
    await expect(parseUploadedResumeWithDiagnostics(encFile)).rejects.toMatchObject({
      code: 'PASSWORD_PROTECTED',
    });
  });

  it('detects scanned PDFs (no text layer) and blocks Structure/Content scoring on empty text', async () => {
    const doc = await PDFDocument.create();
    doc.addPage([612, 792]);
    const bytes = await doc.save();
    const scannedFile = makeFileFromBytes(bytes, 'scanned.pdf', 'application/pdf');

    const parsed = await parseUploadedResumeWithDiagnostics(scannedFile);
    expect(parsed.diagnostics?.isScannedPdf).toBe(true);

    const report = evaluateUploadedResumeAts(parsed, { country: 'US' });
    expect(report.isScannedBlocked).toBe(true);
    expect(report.overallScore).toBeNull();
    expect(report.label).toBe('OCR needed');
    expect(report.subScores.find((s) => s.id === 'content')?.unavailableReason).toContain('OCR needed');
    expect(report.subScores.find((s) => s.id === 'structure')?.unavailableReason).toContain('OCR needed');
  }, 15000);

  it('publishes CHECKER_RUBRIC summing to 100% and imports STOP_WORDS & SYNONYM_GROUPS from shared module', () => {
    const weightSum = CHECKER_RUBRIC.categories.reduce((sum, c) => sum + c.weightPercent, 0);
    expect(weightSum).toBe(100);
    expect(STOP_WORDS.has('hiring')).toBe(true);
    expect(SYNONYM_GROUPS.some((g) => g.label === 'TypeScript')).toBe(true);
  });

  it('flags layout tables, multi-column DOCX, mixed dates, pronouns, placeholders, and repeated weak openers', async () => {
    const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
      <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
        <w:body>
          <w:cols w:num="2"/>
          <w:p><w:r><w:t>Jordan Lee</w:t></w:r></w:p>
          <w:p><w:r><w:t>jordan@example.com | +1 415 555 0111</w:t></w:r></w:p>
          <w:tbl><w:tr><w:tc><w:p><w:r><w:t>Summary</w:t></w:r></w:p></w:tc></w:tr></w:tbl>
          <w:p><w:r><w:t>I built web apps and lorem ipsum [add metric].</w:t></w:r></w:p>
          <w:p><w:r><w:t>Experience</w:t></w:r></w:p>
          <w:p><w:r><w:t>Developer — Beta Corp | Jan 2022 – Dec 2023</w:t></w:r></w:p>
          <w:p><w:r><w:t>• Helped migrate frontend components</w:t></w:r></w:p>
          <w:p><w:r><w:t>Intern — Alpha Labs | 01/2021 – 12/2021</w:t></w:r></w:p>
          <w:p><w:r><w:t>• Helped maintain QA scripts</w:t></w:r></w:p>
          <w:p><w:r><w:t>Education</w:t></w:r></w:p>
          <w:p><w:r><w:t>B.S. Computer Science — State Univ | 2017 – 2021</w:t></w:r></w:p>
          <w:p><w:r><w:t>Skills</w:t></w:r></w:p>
          <w:p><w:r><w:t>TypeScript, Angular</w:t></w:r></w:p>
        </w:body>
      </w:document>`;

    const docxFile = await makeDocxFile(xml, '', 'layout-issues.docx');
    const parsed = await parseUploadedResumeWithDiagnostics(docxFile);
    expect(parsed.diagnostics?.hasTablesOrTextBoxes).toBe(true);
    expect(parsed.diagnostics?.isSingleColumn).toBe(false);
    expect(parsed.diagnostics?.datesConsistent).toBe(false);
    expect(parsed.diagnostics?.firstPersonPronouns.length).toBeGreaterThan(0);
    expect(parsed.diagnostics?.placeholderMatches.length).toBeGreaterThan(0);
    expect(parsed.diagnostics?.repeatedWeakOpeners.some((w) => w.verb === 'helped')).toBe(true);

    const report = evaluateUploadedResumeAts(parsed, { country: 'US' });
    expect(report.isScannedBlocked).toBe(false);
    expect(report.overallScore).not.toBeNull();
    expect(report.overallScore!).toBeLessThan(80);
    expect(report.topImprovements.length).toBe(5);
    // Ordered biggest score impact first
    for (let i = 1; i < report.topImprovements.length; i++) {
      expect(report.topImprovements[i - 1].potentialGain).toBeGreaterThanOrEqual(
        report.topImprovements[i].potentialGain
      );
    }
  });

  it('produces consistent scores with Resume Builder on exported sample PDF and generates PDF report & summary', async () => {
    const sample = createSampleResumeData();
    const tpl = getTemplateSpec('classic');
    const accent = getAccentSpec('charcoal');
    const builderScoreWithJd = analyzeResumeAts(sample, SAMPLE_JOB_DESCRIPTION, {
      country: 'US',
      templateId: 'classic',
      pageSize: 'letter',
    });
    const pdf = await generateResumePdf(sample, tpl, accent, 'letter', { country: 'US' });
    const file = makeFileFromBytes(pdf.bytes, 'maya-patel.pdf', 'application/pdf');

    const parsed = await parseUploadedResumeWithDiagnostics(file);
    const report1 = evaluateUploadedResumeAts(parsed, {
      country: 'US',
      jobDescription: SAMPLE_JOB_DESCRIPTION,
      fileSizeBytes: file.size,
    });
    const report2 = evaluateUploadedResumeAts(parsed, {
      country: 'US',
      jobDescription: SAMPLE_JOB_DESCRIPTION,
      fileSizeBytes: file.size,
    });

    // Deterministic
    expect(report1.overallScore).toBe(report2.overallScore);
    expect(report1.subScores.map((s) => s.earned)).toEqual(report2.subScores.map((s) => s.earned));
    // Consistent with Resume Builder
    expect(Math.abs((report1.overallScore ?? 0) - builderScoreWithJd.overallScore)).toBeLessThanOrEqual(2);

    // Job match missing prompt when no JD given
    const noJd = evaluateUploadedResumeAts(parsed, { country: 'US', jobDescription: '' });
    expect(noJd.subScores.find((s) => s.id === 'job-match')?.unavailableReason).toBe(
      'Add a job description to see this'
    );

    // Export PDF report & summary text
    const summary = buildCheckerSummaryText(report1);
    expect(summary).toContain('Overall Score:');
    expect(summary).toContain('Top Improvements');

    const reportPdfBytes = await generateCheckerReportPdf(report1);
    const loadedReport = await PDFDocument.load(reportPdfBytes);
    expect(loadedReport.getPageCount()).toBeGreaterThanOrEqual(1);
  });

  it('Phase 3 cross-check: evaluates all 5 reference resumes deterministically against Resume Builder', async () => {
    const refs: Array<{
      id: string;
      country: 'US' | 'IN' | 'GB';
      tpl: 'classic' | 'fresher' | 'tech' | 'modern';
      pageSize: 'letter' | 'a4';
      tenure: 'under-10' | '10-plus';
      stage: 'fresher' | 'experienced';
      data: ResumeData;
      jd: string;
    }> = [
      {
        id: 'Ref 1 (US Senior Frontend)',
        country: 'US',
        tpl: 'classic',
        pageSize: 'letter',
        tenure: 'under-10',
        stage: 'experienced',
        data: createSampleResumeData(),
        jd: SAMPLE_JOB_DESCRIPTION,
      },
      {
        id: 'Ref 2 (IN Fresher SWE)',
        country: 'IN',
        tpl: 'fresher',
        pageSize: 'a4',
        tenure: 'under-10',
        stage: 'fresher',
        data: {
          personal: {
            fullName: 'Aarav Sharma',
            targetRole: 'Junior Software Engineer',
            email: 'aarav.sharma@example.com',
            phone: '+91 98204 51738',
            city: 'Bengaluru, India',
            linkedin: 'https://linkedin.com/in/aarav-sharma-dev',
            portfolio: 'https://github.com/aaravsharma',
          },
          summary:
            'Computer Science graduate skilled in TypeScript, Angular, Node.js, and PostgreSQL. Built full-stack web apps with automated testing and REST APIs.',
          experience: [
            {
              id: 'exp-1',
              role: 'Software Engineer Intern',
              company: 'FinStack India',
              location: 'Bengaluru',
              startDate: '2024-01',
              endDate: '2024-06',
              isCurrent: false,
              bullets: [
                'Built 6 TypeScript and Angular dashboard views serving 4,500 daily active users.',
                'Reduced Node.js REST API response time by 28% using PostgreSQL query indexing.',
              ],
            },
          ],
          education: [
            {
              id: 'edu-1',
              degree: 'B.Tech in Computer Science',
              school: 'NIT Surathkal',
              location: 'Surathkal',
              startDate: '2020-08',
              endDate: '2024-05',
              isCurrent: false,
              gpa: '8.6',
              gpaOutOf: '10',
              details: '',
            },
          ],
          skills: ['TypeScript', 'JavaScript', 'Angular', 'Node.js', 'PostgreSQL', 'REST APIs', 'Git', 'Docker'],
          projects: [
            {
              id: 'proj-1',
              name: 'TaskFlow Tracker',
              techStack: 'Angular, Node.js, PostgreSQL',
              link: 'https://github.com/aaravsharma/taskflow',
              startDate: '2023-09',
              endDate: '2023-12',
              isCurrent: false,
              bullets: ['Implemented role-based auth and task filtering with 94% unit test coverage.'],
            },
          ],
          certifications: [
            {
              id: 'cert-1',
              name: 'AWS Cloud Foundations',
              issuer: 'AWS Academy',
              issueDate: '2024-02',
              credentialId: 'AWS-101',
              credentialUrl: 'https://aws.amazon.com/training',
            },
          ],
        },
        jd: 'Hiring an entry-level Software Engineer with TypeScript, Angular, Node.js, PostgreSQL, REST APIs, Git, and Docker.',
      },
      {
        id: 'Ref 3 (GB Backend & Cloud)',
        country: 'GB',
        tpl: 'tech',
        pageSize: 'a4',
        tenure: 'under-10',
        stage: 'experienced',
        data: {
          personal: {
            fullName: 'Oliver Grant',
            targetRole: 'Backend & Cloud Engineer',
            email: 'oliver.grant@example.co.uk',
            phone: '+44 7700 900123',
            city: 'London, UK',
            linkedin: 'https://linkedin.com/in/oliver-grant-uk',
            portfolio: 'https://github.com/olivergrant',
          },
          summary:
            'Backend Engineer with 5 years designing distributed microservices in Go, Python, PostgreSQL, Docker, and Kubernetes on AWS.',
          experience: [
            {
              id: 'exp-1',
              role: 'Senior Backend Engineer',
              company: 'Thames Cloud Ltd',
              location: 'London',
              startDate: '2022-03',
              endDate: '',
              isCurrent: true,
              bullets: [
                'Architected Go microservices processing 12k requests/sec across Kubernetes clusters with 99.95% availability.',
                'Automated Terraform and GitHub Actions CI/CD pipelines, cutting deployment time by 54%.',
              ],
            },
            {
              id: 'exp-2',
              role: 'Software Engineer',
              company: 'Camden Fintech',
              location: 'London',
              startDate: '2019-09',
              endDate: '2022-02',
              isCurrent: false,
              bullets: [
                'Built Python REST APIs and Redis caching layers, reducing database CPU load by 41%.',
                'Maintained PostgreSQL schemas and integration tests across 8 payment services.',
              ],
            },
          ],
          education: [
            {
              id: 'edu-1',
              degree: 'BSc Computer Science',
              school: 'University of Manchester',
              location: 'Manchester',
              startDate: '2016-09',
              endDate: '2019-06',
              isCurrent: false,
              details: '',
            },
          ],
          skills: ['Go', 'Python', 'PostgreSQL', 'Redis', 'Docker', 'Kubernetes', 'AWS', 'Terraform', 'CI/CD', 'REST APIs'],
          projects: [],
          certifications: [
            {
              id: 'cert-1',
              name: 'Certified Kubernetes Administrator',
              issuer: 'CNCF',
              issueDate: '2023-05',
              credentialId: 'CKA-4412',
              credentialUrl: 'https://training.linuxfoundation.org/certification/verify',
            },
          ],
        },
        jd: 'Backend Engineer needed with Go, Python, AWS, Docker, Kubernetes, Terraform, PostgreSQL, Redis, and CI/CD.',
      },
      {
        id: 'Ref 4 (US Financial Analyst)',
        country: 'US',
        tpl: 'classic',
        pageSize: 'letter',
        tenure: 'under-10',
        stage: 'experienced',
        data: {
          personal: {
            fullName: 'Rachel Kim',
            targetRole: 'Senior Financial Analyst',
            email: 'rachel.kim@example.com',
            phone: '(212) 555-0188',
            city: 'New York, NY',
            linkedin: 'https://linkedin.com/in/rachel-kim-cfa',
            portfolio: '',
          },
          summary:
            'Financial Analyst with 6 years in SaaS FP&A, financial modeling, budgeting, forecasting, GAAP accounting, and SQL/Tableau reporting.',
          experience: [
            {
              id: 'exp-1',
              role: 'Senior Financial Analyst',
              company: 'Hudson SaaS Group',
              location: 'New York, NY',
              startDate: '2022-04',
              endDate: '',
              isCurrent: true,
              bullets: [
                'Owned $120M annual budgeting and quarterly forecasting cycle, improving variance accuracy within 1.8%.',
                'Built automated SQL and Tableau revenue dashboards used by 14 executive stakeholders.',
              ],
            },
            {
              id: 'exp-2',
              role: 'Financial Analyst',
              company: 'Metro Capital',
              location: 'New York, NY',
              startDate: '2019-06',
              endDate: '2022-03',
              isCurrent: false,
              bullets: [
                'Developed DCF financial modeling workbooks in Excel and SAP for 9 acquisition evaluations.',
                'Supported SOX compliance and monthly accounting close across 4 business units.',
              ],
            },
          ],
          education: [
            {
              id: 'edu-1',
              degree: 'B.S. in Finance',
              school: 'New York University',
              location: 'New York, NY',
              startDate: '2015-09',
              endDate: '2019-05',
              isCurrent: false,
              gpa: '3.7',
              gpaOutOf: '4.0',
              details: '',
            },
          ],
          skills: ['Financial Modeling', 'Forecasting', 'Budgeting', 'Accounting', 'Compliance', 'Excel', 'SQL', 'Tableau', 'SAP'],
          projects: [],
          certifications: [
            {
              id: 'cert-1',
              name: 'CFA Level II Candidate',
              issuer: 'CFA Institute',
              issueDate: '2024-01',
              credentialId: 'CFA-2024',
            },
          ],
        },
        jd: 'Seeking Financial Analyst skilled in financial modeling, forecasting, budgeting, accounting, SAP, compliance, SQL, Tableau, and Excel.',
      },
      {
        id: 'Ref 5 (US Healthcare Ops)',
        country: 'US',
        tpl: 'modern',
        pageSize: 'letter',
        tenure: '10-plus',
        stage: 'experienced',
        data: {
          personal: {
            fullName: 'Daniel Brooks',
            targetRole: 'Healthcare Operations Manager',
            email: 'daniel.brooks@example.com',
            phone: '(312) 555-0167',
            city: 'Chicago, IL',
            linkedin: 'https://linkedin.com/in/daniel-brooks-ops',
            portfolio: '',
          },
          summary:
            'Healthcare Operations leader with 11+ years driving HIPAA compliance, clinical scheduling, EHR workflows, budgeting, and internal auditing.',
          experience: [
            {
              id: 'exp-1',
              role: 'Operations Manager',
              company: 'Midwest Care Network',
              location: 'Chicago, IL',
              startDate: '2018-02',
              endDate: '',
              isCurrent: true,
              bullets: [
                'Led clinic operations across 12 outpatient sites serving 85,000 annual patients with 98% HIPAA compliance audit scores.',
                'Managed $14M operating budgeting and Epic EHR scheduling optimization, cutting patient wait time by 22%.',
              ],
            },
            {
              id: 'exp-2',
              role: 'Clinical Operations Coordinator',
              company: 'Lakefront Health',
              location: 'Chicago, IL',
              startDate: '2014-05',
              endDate: '2018-01',
              isCurrent: false,
              bullets: [
                'Conducted quarterly compliance auditing and Excel staffing models for 45 clinical staff.',
                'Standardized intake protocols across 3 departments, reducing billing errors by 31%.',
              ],
            },
          ],
          education: [
            {
              id: 'edu-1',
              degree: 'M.H.A. Health Administration',
              school: 'University of Illinois Chicago',
              location: 'Chicago, IL',
              startDate: '2012-08',
              endDate: '2014-05',
              isCurrent: false,
              details: '',
            },
          ],
          skills: ['Operations Management', 'HIPAA', 'Compliance', 'Auditing', 'Budgeting', 'EHR', 'Excel', 'Stakeholder Management'],
          projects: [],
          certifications: [
            {
              id: 'cert-1',
              name: 'Lean Six Sigma Green Belt',
              issuer: 'ASQ',
              issueDate: '2021-06',
              credentialId: 'LSS-902',
            },
          ],
        },
        jd: 'Hiring Healthcare Operations Manager with HIPAA compliance, auditing, budgeting, operations management, EHR, and Excel experience.',
      },
    ];

    const results: Array<{ id: string; builder: number; checker: number | null }> = [];
    for (const r of refs) {
      const builderReport = analyzeResumeAts(r.data, r.jd, {
        country: r.country,
        templateId: r.tpl,
        pageSize: r.pageSize,
        experienceTenure: r.tenure,
        careerStage: r.stage,
      });
      const pdf = await generateResumePdf(
        r.data,
        getTemplateSpec(r.tpl),
        getAccentSpec('charcoal'),
        r.pageSize,
        { country: r.country }
      );
      const file = makeFileFromBytes(pdf.bytes, `${r.id}.pdf`, 'application/pdf');
      const parsed = await parseUploadedResumeWithDiagnostics(file);
      const checkerReport = evaluateUploadedResumeAts(parsed, {
        country: r.country,
        jobDescription: r.jd,
        fileSizeBytes: file.size,
      });

      results.push({
        id: r.id,
        builder: builderReport.overallScore,
        checker: checkerReport.overallScore,
      });
      expect(checkerReport.overallScore).not.toBeNull();
      expect(Math.abs((checkerReport.overallScore ?? 0) - builderReport.overallScore)).toBeLessThanOrEqual(3);
    }
    console.log('[Phase 3 Checker vs Builder]', JSON.stringify(results));
  });

  it('applies deterministic ATS fixes cleanly for bullets, placeholders, targetRole, and skills without inventing facts', () => {
    const dirty = createEmptyResumeData();
    dirty.personal.fullName = 'Riya Verma';
    dirty.summary = 'Frontend developer lorem ipsum with React experience [add metric].';
    dirty.experience = [
      {
        id: 'e1',
        role: '',
        company: 'PixelWorks',
        location: 'Bengaluru',
        startDate: '2022-01',
        endDate: '',
        isCurrent: true,
        bullets: [
          '• Responsible for building reusable UI tables',
          'I built accessible form controls [insert number]',
          'Worked on dashboard performance optimization',
        ],
      },
    ];
    dirty.skills = ['TypeScript', 'typescript', 'Angular', ''];

    const fixed = applyDeterministicAtsFixes(dirty, { targetRole: 'Senior Frontend Engineer' });
    expect(fixed.personal.targetRole).toBe('Senior Frontend Engineer');
    expect(fixed.summary).not.toMatch(/lorem ipsum|\[add metric\]/i);
    expect(fixed.experience[0].role).toBe('Senior Frontend Engineer');
    expect(fixed.experience[0].bullets[0]).toBe('Building reusable UI tables');
    expect(fixed.experience[0].bullets[1]).toBe('Built accessible form controls');
    expect(fixed.experience[0].bullets[2]).toBe('Delivered dashboard performance optimization');
    expect(fixed.skills).toEqual(['TypeScript', 'Angular']);
  });
});
