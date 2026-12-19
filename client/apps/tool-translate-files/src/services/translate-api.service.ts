import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import {
  ApiResponseEnvelope,
  CapabilitiesInfo,
  DetectResult,
  TranslateOptionsPayload,
  TranslationJob,
} from '../models/translate.models';

@Injectable({ providedIn: 'root' })
export class TranslateApiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = '/api/v1/translate';

  getCapabilities(): Observable<CapabilitiesInfo> {
    return this.http
      .get<ApiResponseEnvelope<CapabilitiesInfo>>(`${this.baseUrl}/capabilities`)
      .pipe(map((res) => res.data));
  }

  detectFile(file: File): Observable<DetectResult> {
    const form = new FormData();
    form.append('file', file, file.name);
    return this.http
      .post<ApiResponseEnvelope<DetectResult>>(`${this.baseUrl}/detect`, form)
      .pipe(map((res) => res.data));
  }

  createJob(files: File[], options: TranslateOptionsPayload): Observable<TranslationJob> {
    const form = new FormData();
    for (const f of files) {
      form.append('files', f, f.name);
    }
    form.append('options', JSON.stringify(options));
    return this.http
      .post<ApiResponseEnvelope<TranslationJob>>(`${this.baseUrl}/jobs`, form)
      .pipe(map((res) => res.data));
  }

  getJob(jobId: string): Observable<TranslationJob> {
    return this.http
      .get<ApiResponseEnvelope<TranslationJob>>(`${this.baseUrl}/jobs/${encodeURIComponent(jobId)}`)
      .pipe(map((res) => res.data));
  }

  retryFailed(jobId: string, taskId?: string): Observable<TranslationJob> {
    let params = new HttpParams();
    if (taskId) {
      params = params.set('taskId', taskId);
    }
    return this.http
      .post<ApiResponseEnvelope<TranslationJob>>(
        `${this.baseUrl}/jobs/${encodeURIComponent(jobId)}/retry`,
        null,
        { params }
      )
      .pipe(map((res) => res.data));
  }

  deleteJob(jobId: string): Observable<void> {
    return this.http
      .delete<ApiResponseEnvelope<void>>(`${this.baseUrl}/jobs/${encodeURIComponent(jobId)}`)
      .pipe(map(() => void 0));
  }

  streamJobEvents(jobId: string, getLastEventId?: () => string | null): Observable<TranslationJob> {
    return new Observable<TranslationJob>((subscriber) => {
      if (typeof EventSource === 'undefined') {
        subscriber.error(new Error('EventSource unavailable'));
        return;
      }

      let es: EventSource | null = null;
      let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
      let closed = false;
      let reconnectAttempts = 0;
      let lastId = getLastEventId?.() || null;

      const connect = () => {
        if (closed) return;
        const base = `${this.baseUrl}/jobs/${encodeURIComponent(jobId)}/events`;
        const url = lastId ? `${base}?lastEventId=${encodeURIComponent(lastId)}` : base;
        es = new EventSource(url);
        es.addEventListener('job', (event: MessageEvent) => {
          reconnectAttempts = 0;
          if (event.lastEventId) {
            lastId = event.lastEventId;
          }
          try {
            const parsed = JSON.parse(event.data) as TranslationJob;
            if (!event.lastEventId && parsed.version != null) {
              lastId = String(parsed.version);
            }
            subscriber.next(parsed);
            const allSettled = parsed.files.every((f) =>
              f.targets.every((t) => t.status === 'DONE' || t.status === 'FAILED')
            );
            if (allSettled) {
              closed = true;
              es?.close();
              subscriber.complete();
            }
          } catch (err) {
            closed = true;
            es?.close();
            subscriber.error(err);
          }
        });
        es.onerror = () => {
          es?.close();
          es = null;
          if (closed) return;
          if (reconnectAttempts < 2) {
            reconnectAttempts++;
            reconnectTimer = setTimeout(connect, 750 * reconnectAttempts);
            return;
          }
          closed = true;
          subscriber.error(new Error('SSE connection interrupted'));
        };
      };

      connect();

      return () => {
        closed = true;
        if (reconnectTimer) {
          clearTimeout(reconnectTimer);
          reconnectTimer = null;
        }
        es?.close();
        es = null;
      };
    });
  }
}
