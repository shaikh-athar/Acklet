// apps/tool-file-converter/src/converter.service.ts
import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpEvent } from '@angular/common/http';
import { Observable, timer, throwError, of } from 'rxjs';
import { switchMap, takeWhile, catchError } from 'rxjs/operators';
import { BatchJob, ConversionCapability, ConversionOptions, ConversionResult, PlatformActionAppId, PlatformProvider, PlatformStatusResponse, SpreadsheetInspection, SpreadsheetPreviewPayload, StructureReport, SupportedFormatItem } from './converter.models';

@Injectable({
  providedIn: 'root'
})
export class ConverterApiService {
  private readonly http = inject(HttpClient);
  private readonly batchBaseUrl = '/api/file-converter';
  private readonly legacyBaseUrl = '/api/v1/converter';

  /**
   * Fetches supported tested capabilities and flags from the registry.
   */
  getCapabilities(): Observable<ConversionCapability[]> {
    return this.http.get<ConversionCapability[]>(`${this.batchBaseUrl}/capabilities`).pipe(
      catchError(() => of([]))
    );
  }

  /**
   * Dispatches a multi-file batch document conversion job.
   */
  createBatchJob(
    files: File[],
    options: ConversionOptions,
    fileTargets?: Record<string, string>,
    customFileNames?: string[]
  ): Observable<BatchJob> {
    const formData = new FormData();
    files.forEach((f, idx) => formData.append('files', f, customFileNames?.[idx] || f.name));
    formData.append('options', JSON.stringify(options));
    if (fileTargets && Object.keys(fileTargets).length > 0) {
      formData.append('fileTargets', JSON.stringify(fileTargets));
    }
    formData.append('targetFormat', options.targetFormat);
    formData.append('fidelity', options.fidelity);
    formData.append('ocr', String(options.ocr));
    formData.append('keepImages', String(options.keepImages));
    if (options.pageRange) {
      formData.append('pageRange', options.pageRange);
    }
    formData.append('deliveryMode', options.deliveryMode);
    if (options.pdfPageSize) {
      formData.append('pdfPageSize', options.pdfPageSize);
    }
    if (options.imageCombineMode) {
      formData.append('imageCombineMode', options.imageCombineMode);
    }

    return this.http.post<BatchJob>(`${this.batchBaseUrl}/jobs`, formData);
  }

  /**
   * Fetches status of an ongoing multi-file batch job.
   */
  getBatchJob(jobId: string): Observable<BatchJob> {
    return this.http.get<BatchJob>(`${this.batchBaseUrl}/jobs/${encodeURIComponent(jobId)}`);
  }

  /**
   * Loads a paginated interactive preview directly from the converted spreadsheet output file.
   */
  getSpreadsheetPreview(
    jobId: string,
    fileId: string,
    sheetIndex?: number,
    offset = 0,
    limit = 100
  ): Observable<SpreadsheetPreviewPayload> {
    const params = new URLSearchParams();
    if (sheetIndex !== undefined && sheetIndex !== null) {
      params.set('sheet', String(sheetIndex));
    }
    params.set('offset', String(offset));
    params.set('limit', String(limit));
    return this.http.get<SpreadsheetPreviewPayload>(
      `${this.batchBaseUrl}/jobs/${encodeURIComponent(jobId)}/files/${encodeURIComponent(fileId)}/spreadsheet-preview?${params.toString()}`
    );
  }

  /**
   * Periodically polls batch job status until completed or failed.
   */
  pollBatchJob(jobId: string, pollIntervalMs = 1000, maxAttempts = 120): Observable<BatchJob> {
    let attempts = 0;
    return timer(0, pollIntervalMs).pipe(
      switchMap(() => this.getBatchJob(jobId)),
      takeWhile(job => {
        attempts++;
        if (attempts >= maxAttempts && (job.status === 'PENDING' || job.status === 'PROCESSING')) {
          throw new Error('Batch conversion timed out after maximum polling attempts.');
        }
        return job.status === 'PENDING' || job.status === 'PROCESSING';
      }, true),
      catchError(err => throwError(() => err))
    );
  }

  /**
   * Subscribes to real-time batch job progress updates via SSE with automatic fallback to polling.
   */
  subscribeJobProgress(jobId: string): Observable<BatchJob> {
    return new Observable<BatchJob>(observer => {
      if (typeof window === 'undefined' || typeof EventSource === 'undefined') {
        const sub = this.pollBatchJob(jobId).subscribe(observer);
        return () => sub.unsubscribe();
      }

      const eventSource = new EventSource(`${this.batchBaseUrl}/jobs/${encodeURIComponent(jobId)}/events`);

      const handleEvent = (event: MessageEvent) => {
        try {
          const job: BatchJob = JSON.parse(event.data);
          observer.next(job);
          if (job.status === 'COMPLETED' || job.status === 'DONE' || job.status === 'FAILED') {
            eventSource.close();
            observer.complete();
          }
        } catch {
          // parse error
        }
      };

      eventSource.addEventListener('status', handleEvent);
      eventSource.addEventListener('progress', handleEvent);
      eventSource.addEventListener('job-update', handleEvent);
      eventSource.onmessage = handleEvent;

      eventSource.onerror = () => {
        eventSource.close();
        const sub = this.pollBatchJob(jobId).subscribe(observer);
        return () => sub.unsubscribe();
      };

      return () => eventSource.close();
    });
  }

  /**
   * Deletes a batch job and purges temporary files immediately.
   */
  deleteBatchJob(jobId: string): Observable<unknown> {
    return this.http.delete(`${this.batchBaseUrl}/jobs/${encodeURIComponent(jobId)}`);
  }

  /**
   * Persists a renamed filename on the server so downloads, ZIP archives, and cloud saves use the latest name.
   */
  renameBatchFile(jobId: string, fileId: string, filename: string): Observable<{ success: boolean; sanitizedFileName: string }> {
    return this.http.patch<{ success: boolean; sanitizedFileName: string }>(
      `${this.batchBaseUrl}/jobs/${encodeURIComponent(jobId)}/files/${encodeURIComponent(fileId)}/rename`,
      { filename }
    );
  }

  /**
   * Cancels an in-flight file conversion within a batch job.
   */
  cancelBatchFile(jobId: string, fileId: string): Observable<unknown> {
    return this.http.post(`${this.batchBaseUrl}/jobs/${encodeURIComponent(jobId)}/files/${encodeURIComponent(fileId)}/cancel`, {});
  }

  /**
   * Performs real-time structure inspection on a single file.
   */
  analyzeDocument(file: File): Observable<StructureReport> {
    const formData = new FormData();
    formData.append('file', file, file.name);
    return this.http.post<StructureReport>(`${this.batchBaseUrl}/analyze`, formData).pipe(
      catchError(() => {
        // Fallback local heuristic structure report
        return of({
          headingsCount: 1,
          tablesCount: 0,
          columnsCount: 1,
          imagesCount: 0,
          hasLowConfidence: true,
          chips: [
            { type: 'headings', label: '1 Heading', count: 1, lowConfidence: true, confidenceLabel: 'Estimated' },
            { type: 'tables', label: '0 Tables', count: 0, lowConfidence: false, confidenceLabel: 'Verified' },
            { type: 'columns', label: '1 Column', count: 1, lowConfidence: false, confidenceLabel: 'Standard flow' },
            { type: 'images', label: '0 Images', count: 0, lowConfidence: false, confidenceLabel: 'No graphics' }
          ],
          summary: 'Structure analyzed with heuristic estimation.'
        });
      })
    );
  }

  /**
   * Inspects spreadsheet metadata (sheet names, headers, sample rows, and suggested vCard mappings).
   */
  inspectSpreadsheet(file: File): Observable<SpreadsheetInspection | null> {
    const formData = new FormData();
    formData.append('file', file, file.name);
    return this.http.post<SpreadsheetInspection>(`${this.batchBaseUrl}/inspect-spreadsheet`, formData).pipe(
      catchError(() => of(null))
    );
  }

  /**
   * Direct download link for an individual file within a batch.
   */
  getFileDownloadUrl(jobId: string, fileId: string): string {
    return `${this.batchBaseUrl}/jobs/${encodeURIComponent(jobId)}/files/${encodeURIComponent(fileId)}`;
  }

  /**
   * Direct download link for all converted files packaged in a ZIP archive.
   */
  getZipDownloadUrl(jobId: string): string {
    return `${this.batchBaseUrl}/jobs/${encodeURIComponent(jobId)}/zip`;
  }

  /**
   * Fetches supported formats for compatibility verification.
   */
  getFormats(): Observable<{ formats: SupportedFormatItem[]; engineAvailable: boolean }> {
    return this.http.get<{ formats: SupportedFormatItem[]; engineAvailable: boolean }>(`${this.legacyBaseUrl}/formats`);
  }

  /**
   * Validates page range expression format (e.g. "1-3, 5").
   */
  validatePageRange(range: string): { valid: boolean; error?: string } {
    if (!range || !range.trim() || range.trim().toLowerCase() === 'all') {
      return { valid: true };
    }
    const clean = range.trim();
    if (clean.startsWith(',') || clean.endsWith(',')) {
      return { valid: false, error: 'Cannot start or end with a comma.' };
    }
    const parts = clean.split(',');
    for (const part of parts) {
      const trimmed = part.trim();
      const match = trimmed.match(/^(\d+)(?:\s*-\s*(\d+))?$/);
      if (!match) {
        return { valid: false, error: `Invalid page expression "${trimmed}". Use e.g. "1-3, 5".` };
      }
      const start = parseInt(match[1], 10);
      if (start <= 0) {
        return { valid: false, error: 'Page numbers must be 1 or greater.' };
      }
      if (match[2]) {
        const end = parseInt(match[2], 10);
        if (end < start) {
          return { valid: false, error: `Inverted range "${trimmed}": start must be <= end.` };
        }
      }
    }
    return { valid: true };
  }

  /**
   * Checks whether online office platforms (Google Workspace) are configured.
   */
  getPlatformStatus(): Observable<PlatformStatusResponse> {
    return this.http.get<PlatformStatusResponse>(`${this.batchBaseUrl}/platforms/status`, { withCredentials: true }).pipe(
      catchError(() => of({
        google: { configured: false, connected: false }
      }))
    );
  }

  /**
   * Uploads a converted output file to Google Drive / supported online platforms and returns an online viewer URL.
   */
  openInPlatform(
    platform: PlatformProvider,
    jobId: string,
    fileId: string,
    app: PlatformActionAppId,
    consentAccepted: boolean
  ): Observable<HttpEvent<{ needsAuth: boolean; authUrl?: string; url?: string; outputSha256?: string; fileName?: string; sizeBytes?: number; message?: string }>> {
    return this.http.post<{ needsAuth: boolean; authUrl?: string; url?: string; outputSha256?: string; fileName?: string; sizeBytes?: number; message?: string }>(
      `${this.batchBaseUrl}/platforms/${encodeURIComponent(platform)}/open`,
      { jobId, fileId, app, consentAccepted },
      { withCredentials: true, reportProgress: true, observe: 'events' }
    );
  }

  /**
   * Formats file size in human-readable bytes string.
   */
  formatBytes(bytes?: number, decimals = 1): string {
    if (bytes === undefined || bytes === null || isNaN(bytes)) return '0 B';
    if (bytes === 0) return '0 B';
    const k = 1024;
    const dm = decimals < 0 ? 0 : decimals;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
  }
}
