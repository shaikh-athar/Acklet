import fs from 'node:fs';
import path from 'node:path';
import type {
  FullConfig,
  FullResult,
  Reporter,
  Suite,
  TestCase,
  TestResult
} from '@playwright/test/reporter';

interface RecordedTest {
  title: string;
  project: string;
  status: string;
  durationMs: number;
  error: string | null;
  consoleErrors: Array<{ type: string; text: string; location?: string }>;
  pageErrors: string[];
  screenshots: string[];
  metrics: Record<string, unknown> | null;
}

class E2EResultsReporter implements Reporter {
  private resultsDir = path.resolve(__dirname, '.results');
  private tests: RecordedTest[] = [];
  private startedAt = '';

  onBegin(_config: FullConfig, _suite: Suite): void {
    this.startedAt = new Date().toISOString();
    fs.mkdirSync(this.resultsDir, { recursive: true });
  }

  onTestEnd(test: TestCase, result: TestResult): void {
    const project = test.parent?.project()?.name || 'unknown';
    let metrics: Record<string, unknown> | null = null;
    let consoleErrors: Array<{ type: string; text: string; location?: string }> = [];
    let pageErrors: string[] = [];
    const screenshots: string[] = [];

    for (const att of result.attachments) {
      if (att.name === 'e2e-metrics' && att.body) {
        try {
          metrics = JSON.parse(att.body.toString('utf8'));
        } catch {
          // ignore malformed JSON
        }
      } else if (att.name === 'console-errors' && att.body) {
        try {
          const parsed = JSON.parse(att.body.toString('utf8'));
          consoleErrors = parsed.consoleErrors || [];
          pageErrors = parsed.pageErrors || [];
        } catch {
          // ignore
        }
      } else if (att.contentType?.startsWith('image/') && att.path) {
        screenshots.push(att.path);
      }
    }

    this.tests.push({
      title: test.title,
      project,
      status: result.status,
      durationMs: result.duration,
      error: result.error ? result.error.message || String(result.error) : null,
      consoleErrors,
      pageErrors,
      screenshots,
      metrics
    });
  }

  onEnd(result: FullResult): void {
    const matrixPath = path.join(this.resultsDir, 'browser-matrix.json');
    let browserMatrix: Record<string, unknown> = {};
    if (fs.existsSync(matrixPath)) {
      try {
        browserMatrix = JSON.parse(fs.readFileSync(matrixPath, 'utf8'));
      } catch {
        browserMatrix = {};
      }
    }

    const counts = {
      total: this.tests.length,
      passed: this.tests.filter(t => t.status === 'passed').length,
      failed: this.tests.filter(t => t.status === 'failed' || t.status === 'timedOut').length,
      skipped: this.tests.filter(t => t.status === 'skipped').length
    };

    const byProject: Record<string, { total: number; passed: number; failed: number; skipped: number }> = {};
    for (const t of this.tests) {
      if (!byProject[t.project]) {
        byProject[t.project] = { total: 0, passed: 0, failed: 0, skipped: 0 };
      }
      byProject[t.project].total++;
      if (t.status === 'passed') byProject[t.project].passed++;
      else if (t.status === 'skipped') byProject[t.project].skipped++;
      else byProject[t.project].failed++;
    }

    const summary = {
      startedAt: this.startedAt,
      finishedAt: new Date().toISOString(),
      overallStatus: result.status,
      durationMs: result.duration,
      counts,
      byProject,
      browserMatrix,
      findings: {
        a11y: this.tests.filter(t => t.metrics && 'a11y' in t.metrics).map(t => ({ project: t.project, ...t.metrics!['a11y'] as object })),
        mobileLayout: this.tests.filter(t => t.metrics && 'mobileLayout' in t.metrics).map(t => ({ project: t.project, ...t.metrics!['mobileLayout'] as object })),
        performance: this.tests.filter(t => t.metrics && 'performance' in t.metrics).map(t => ({ project: t.project, ...t.metrics!['performance'] as object })),
        oracleVerification: this.tests.filter(t => t.metrics && 'oracleVerification' in t.metrics).map(t => ({ project: t.project, ...t.metrics!['oracleVerification'] as object })),
        consoleOrPageErrors: this.tests
          .filter(t => t.consoleErrors.length > 0 || t.pageErrors.length > 0)
          .map(t => ({ project: t.project, title: t.title, consoleErrors: t.consoleErrors, pageErrors: t.pageErrors }))
      },
      tests: this.tests
    };

    const outFile = path.join(this.resultsDir, 'e2e-results.json');
    fs.writeFileSync(outFile, JSON.stringify(summary, null, 2));
  }
}

export default E2EResultsReporter;
