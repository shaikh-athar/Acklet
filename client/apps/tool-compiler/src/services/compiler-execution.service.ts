// apps/tool-compiler/src/services/compiler-execution.service.ts
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ExecutionTracePayload, LanguageId } from '../models/compiler.models';

export type CompilerExecutionStatus =
  | 'QUEUED'
  | 'RUNNING'
  | 'COMPLETED'
  | 'COMPILE_ERROR'
  | 'RUNTIME_ERROR'
  | 'TIMEOUT'
  | 'CANCELED'
  | 'SANDBOX_UNAVAILABLE';

export interface CompilerLanguageApiDto {
  readonly id: LanguageId;
  readonly name: string;
  readonly judge0LanguageId: number | null;
  readonly version: string;
  readonly extension: string;
  readonly defaultFilename: string;
  readonly status: 'active' | 'coming_soon';
  readonly sortOrder: number;
}

export interface CreateExecutionPayload {
  readonly languageId: LanguageId;
  readonly filename: string;
  readonly code: string;
  readonly stdin: string;
}

export interface ExecutionApiResponse {
  readonly id: string;
  readonly languageId: LanguageId;
  readonly filename: string;
  readonly status: CompilerExecutionStatus;
  readonly stdout: string;
  readonly stderr: string;
  readonly compileOutput: string;
  readonly exitCode: number | null;
  readonly errorLine: number | null;
  readonly runtimeMs: number | null;
  readonly memoryKb: number | null;
  readonly message: string | null;
  readonly trace?: ExecutionTracePayload | null;
  readonly createdAt: string;
  readonly completedAt: string | null;
}

const POLL_INTERVAL_MS = 400;
const MAX_POLL_ATTEMPTS = 60; // ~24 seconds max client wait

const TERMINAL_STATUSES = new Set<CompilerExecutionStatus>([
  'COMPLETED',
  'COMPILE_ERROR',
  'RUNTIME_ERROR',
  'TIMEOUT',
  'CANCELED',
  'SANDBOX_UNAVAILABLE'
]);

export function isTerminalExecutionStatus(status: CompilerExecutionStatus): boolean {
  return TERMINAL_STATUSES.has(status);
}

@Injectable({ providedIn: 'root' })
export class CompilerExecutionService {
  private readonly http = inject(HttpClient, { optional: true });
  private readonly baseUrl = '/api/v1/compiler';

  async listLanguages(): Promise<CompilerLanguageApiDto[]> {
    if (!this.http) return [];
    try {
      return await firstValueFrom(
        this.http.get<CompilerLanguageApiDto[]>(`${this.baseUrl}/languages`)
      );
    } catch {
      return [];
    }
  }

  async execute(
    payload: CreateExecutionPayload,
    onUpdate?: (res: ExecutionApiResponse) => void,
    abortSignal?: AbortSignal
  ): Promise<ExecutionApiResponse> {
    if (!this.http) {
      return this.makeUnavailableResponse(
        payload,
        'Execution service is not connected right now. Your code snapshot is ready to download or copy.'
      );
    }

    let current: ExecutionApiResponse;
    try {
      current = await firstValueFrom(
        this.http.post<ExecutionApiResponse>(`${this.baseUrl}/executions`, payload)
      );
    } catch (err) {
      return this.handleHttpError(err, payload);
    }

    onUpdate?.(current);
    if (isTerminalExecutionStatus(current.status)) {
      return current;
    }

    for (let attempt = 0; attempt < MAX_POLL_ATTEMPTS; attempt += 1) {
      if (abortSignal?.aborted) {
        return this.cancel(current.id, current);
      }
      await this.delay(POLL_INTERVAL_MS, abortSignal);
      if (abortSignal?.aborted) {
        return this.cancel(current.id, current);
      }
      try {
        current = await firstValueFrom(
          this.http.get<ExecutionApiResponse>(`${this.baseUrl}/executions/${current.id}`)
        );
      } catch (err) {
        return this.handleHttpError(err, payload);
      }
      onUpdate?.(current);
      if (isTerminalExecutionStatus(current.status)) {
        return current;
      }
    }

    return {
      ...current,
      status: 'TIMEOUT',
      message: 'Execution took too long and timed out. Please try again with a smaller input.',
      completedAt: new Date().toISOString()
    };
  }

  async cancel(id: string, fallback?: ExecutionApiResponse): Promise<ExecutionApiResponse> {
    if (this.http && id && !id.startsWith('local-')) {
      try {
        return await firstValueFrom(
          this.http.post<ExecutionApiResponse>(`${this.baseUrl}/executions/${id}/cancel`, {})
        );
      } catch {
        // Fall through to local canceled snapshot
      }
    }
    return {
      id: id || `local-${Date.now()}`,
      languageId: fallback?.languageId ?? 'python',
      filename: fallback?.filename ?? 'main.py',
      status: 'CANCELED',
      stdout: fallback?.stdout ?? '',
      stderr: fallback?.stderr ?? '',
      compileOutput: fallback?.compileOutput ?? '',
      exitCode: null,
      errorLine: null,
      runtimeMs: null,
      memoryKb: null,
      message: 'Execution canceled.',
      createdAt: fallback?.createdAt ?? new Date().toISOString(),
      completedAt: new Date().toISOString()
    };
  }

  private handleHttpError(err: unknown, payload: CreateExecutionPayload): ExecutionApiResponse {
    if (err instanceof HttpErrorResponse) {
      if (err.status === 0 || err.status === 502 || err.status === 503 || err.status === 504) {
        return this.makeUnavailableResponse(
          payload,
          'The code execution service is currently offline. Start the local backend and sandbox worker to run code live.'
        );
      }
      const serverMsg =
        (typeof err.error === 'object' && err.error && 'message' in err.error
          ? String((err.error as { message?: unknown }).message ?? '')
          : '') ||
        (typeof err.error === 'string' && err.error.trim().length > 0 && err.error.length < 180
          ? err.error.trim()
          : '');
      return this.makeUnavailableResponse(
        payload,
        serverMsg || 'Could not start execution right now. Please try again.'
      );
    }

    return this.makeUnavailableResponse(
      payload,
      'Could not reach the execution service right now. Please try again.'
    );
  }

  private makeUnavailableResponse(
    payload: CreateExecutionPayload,
    message: string
  ): ExecutionApiResponse {
    const now = new Date().toISOString();
    return {
      id: `local-${Date.now()}`,
      languageId: payload.languageId,
      filename: payload.filename,
      status: 'SANDBOX_UNAVAILABLE',
      stdout: '',
      stderr: '',
      compileOutput: '',
      exitCode: null,
      errorLine: null,
      runtimeMs: null,
      memoryKb: null,
      message,
      createdAt: now,
      completedAt: now
    };
  }

  private delay(ms: number, signal?: AbortSignal): Promise<void> {
    return new Promise((resolve) => {
      if (signal?.aborted) {
        resolve();
        return;
      }
      const timer = setTimeout(() => {
        signal?.removeEventListener('abort', onAbort);
        resolve();
      }, ms);
      const onAbort = () => {
        clearTimeout(timer);
        resolve();
      };
      signal?.addEventListener('abort', onAbort, { once: true });
    });
  }
}
