// apps/tool-compiler/src/services/server-runner.adapter.ts
import { Injectable } from '@angular/core';
import { CompilerLanguage } from '../models/compiler.models';
import { CodeRunRequest, CodeRunResult, RunnerProgressState } from './code-runner.types';

const DEFAULT_RUNNER_URL = 'http://localhost:5050';

@Injectable({ providedIn: 'root' })
export class ServerRunnerAdapter {
  private abortController: AbortController | null = null;
  private baseUrl = DEFAULT_RUNNER_URL;
  private readonly dbSessions = new Map<string, string>();
  private activePreviewSessionId: string | null = null;

  cancel(): void {
    this.abortController?.abort();
    this.abortController = null;
  }

  async stopPreview(sessionId?: string | null): Promise<void> {
    const id = sessionId || this.activePreviewSessionId;
    if (!id) return;
    if (this.activePreviewSessionId === id) this.activePreviewSessionId = null;
    await fetch(`${this.baseUrl}/preview/stop`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: id })
    }).catch(() => {});
  }

  async resetDb(engine: string): Promise<string | null> {
    const oldId = this.dbSessions.get(engine) ?? null;
    const resp = await fetch(`${this.baseUrl}/db/reset`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ engine, sessionId: oldId })
    });
    if (!resp.ok) {
      const err = (await resp.json().catch(() => ({}))) as { error?: string };
      throw new Error(err.error || `Failed to reset ${engine} session`);
    }
    const data = (await resp.json()) as { sessionId: string };
    this.dbSessions.set(engine, data.sessionId);
    return data.sessionId;
  }

  async run(
    request: CodeRunRequest,
    lang: CompilerLanguage,
    onProgress?: (state: RunnerProgressState) => void
  ): Promise<CodeRunResult> {
    this.cancel();
    const controller = new AbortController();
    this.abortController = controller;
    onProgress?.({
      phase: lang.runner === 'preview' ? 'loading_runtime' : 'compiling',
      message: lang.id === 'springboot' ? 'Building Spring Boot app (first run is slow)…' : lang.runner === 'preview' ? 'Starting server…' : 'Compiling…'
    });

    const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
    try {
      let endpoint = `${this.baseUrl}/execute`;
      let payloadBody: Record<string, unknown> = {
        language: request.language,
        code: request.code,
        stdin: request.stdin,
        ...(request.files && request.files.length > 0 ? { files: request.files } : {})
      };

      if (lang.runner === 'preview') {
        if (this.activePreviewSessionId) {
          await this.stopPreview(this.activePreviewSessionId);
        }
        endpoint = `${this.baseUrl}/preview/start`;
        payloadBody = { language: request.language, code: request.code };
      } else if (lang.runner === 'db') {
        endpoint = `${this.baseUrl}/db/query`;
        payloadBody = {
          engine: request.language,
          sessionId: this.dbSessions.get(request.language) ?? null,
          query: request.code
        };
      }

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payloadBody),
        signal: controller.signal
      });

      const payload = (await response.json().catch(() => ({}))) as Partial<CodeRunResult> & { error?: string };

      if (!response.ok) {
        return {
          status: 'error',
          stdout: '',
          stderr: payload.error || payload.stderr || (response.status === 503
            ? 'Runner is busy right now. Please try again in a moment.'
            : `Execution failed (${response.status}).`),
          exitCode: 1,
          runtimeMs: Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - start),
          memory: null,
          errorLine: payload.errorLine ?? null,
          errorFile: payload.errorFile ?? null
        };
      }

      if (payload.previewSessionId) {
        this.activePreviewSessionId = payload.previewSessionId;
      }
      if (payload.dbSessionId && lang.runner === 'db') {
        this.dbSessions.set(request.language, payload.dbSessionId);
      }

      return {
        status: payload.status ?? 'ok',
        stdout: payload.stdout ?? '',
        stderr: payload.stderr ?? '',
        exitCode: payload.exitCode ?? 0,
        runtimeMs: payload.runtimeMs ?? Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - start),
        memory: payload.memory ?? null,
        errorLine: payload.errorLine ?? null,
        errorFile: payload.errorFile ?? null,
        previewSessionId: payload.previewSessionId,
        previewUrl: payload.previewUrl,
        dbSessionId: payload.dbSessionId,
        sqlTables: payload.sqlTables
      };
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return {
          status: 'error',
          stdout: '',
          stderr: 'Execution canceled by user.',
          exitCode: 130,
          runtimeMs: 0,
          memory: null,
          errorLine: null
        };
      }
      console.warn(`[CodeRunner] Server runner unreachable at ${this.baseUrl}. Start it with: cd code-runner && npm start`);
      return {
        status: 'error',
        stdout: '',
        stderr: `${lang.name} execution is temporarily unavailable right now. Please try again in a moment.`,
        exitCode: 1,
        runtimeMs: 0,
        memory: null,
        errorLine: null
      };
    } finally {
      if (this.abortController === controller) {
        this.abortController = null;
      }
    }
  }
}
