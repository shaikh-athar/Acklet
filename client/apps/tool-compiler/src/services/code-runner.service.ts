// apps/tool-compiler/src/services/code-runner.service.ts
import { Injectable, inject, signal } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { DEFAULT_LANGUAGES, ExecutionTracePayload } from '../models/compiler.models';
import { BrowserRunnerFactory } from './browser-runner.factory';
import { ServerRunnerAdapter } from './server-runner.adapter';
import {
  CodeRunRequest,
  CodeRunResult,
  RunnerProgressState
} from './code-runner.types';

/**
 * Single execution entry point for the UI.
 * Routes transparently between isolated browser Web Workers / sandboxed iframe
 * and the local Docker code-runner service (port 5050).
 */
@Injectable({ providedIn: 'root' })
export class CodeRunnerService {
  private readonly browserRunner = inject(BrowserRunnerFactory);
  private readonly serverRunner = inject(ServerRunnerAdapter);

  private readonly statusSubject = new BehaviorSubject<RunnerProgressState>({
    phase: 'idle',
    message: ''
  });

  readonly status$ = this.statusSubject.asObservable();
  readonly status = signal<RunnerProgressState>({ phase: 'idle', message: '' });

  async run(request: CodeRunRequest): Promise<CodeRunResult> {
    const lang = DEFAULT_LANGUAGES.find((l) => l.id === request.language);
    if (!lang || lang.status !== 'active') {
      return {
        status: 'unsupported',
        stdout: '',
        stderr: `${lang?.name ?? request.language} is coming soon.`,
        exitCode: 1,
        runtimeMs: 0,
        memory: null,
        errorLine: null,
        errorFile: null
      };
    }

    const emit = (state: RunnerProgressState) => {
      this.statusSubject.next(state);
      this.status.set(state);
    };

    try {
      const result =
        lang.runner === 'browser'
          ? await this.browserRunner.run(request, lang, emit)
          : await this.serverRunner.run(request, lang, emit);
      return {
        ...result,
        errorLine: result.errorLine ?? null,
        errorFile: result.errorFile ?? null
      };
    } finally {
      emit({ phase: 'idle', message: '' });
    }
  }

  async trace(request: CodeRunRequest): Promise<ExecutionTracePayload> {
    if (request.language !== 'python') {
      return {
        language: request.language,
        steps: [],
        truncated: false,
        source: 'unsupported',
        note: 'Step-by-step debugging is currently available for Python. Run other languages in the Output tab.'
      };
    }

    const lang = DEFAULT_LANGUAGES.find((l) => l.id === 'python');
    const emit = (state: RunnerProgressState) => {
      this.statusSubject.next(state);
      this.status.set(state);
    };

    try {
      return await this.browserRunner.tracePython(request, lang?.timeoutMs ?? 15000, emit);
    } finally {
      emit({ phase: 'idle', message: '' });
    }
  }

  runPythonShell(
    code: string,
    stdinLines: ReadonlyArray<string>,
    onProgress?: (state: RunnerProgressState) => void
  ): Promise<{ needInput: boolean; prompt: string; stdout: string; stderr: string; exitCode: number }> {
    const lang = DEFAULT_LANGUAGES.find((l) => l.id === 'python');
    return this.browserRunner.runPythonShell(code, stdinLines, lang?.timeoutMs ?? 15000, onProgress);
  }

  cancelPythonShell(): void {
    this.browserRunner.cancelPythonShell();
  }

  stopPreview(sessionId?: string | null): Promise<void> {
    return this.serverRunner.stopPreview(sessionId);
  }

  resetDb(engine: string): Promise<string | null> {
    return this.serverRunner.resetDb(engine);
  }

  cancel(): void {
    this.browserRunner.cancel();
    this.serverRunner.cancel();
    const idle: RunnerProgressState = { phase: 'idle', message: '' };
    this.statusSubject.next(idle);
    this.status.set(idle);
  }
}
