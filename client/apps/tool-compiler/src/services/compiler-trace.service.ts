// apps/tool-compiler/src/services/compiler-trace.service.ts
import { Injectable } from '@angular/core';
import {
  ExecutionTracePayload,
  ExecutionTraceStep,
  LanguageId
} from '../models/compiler.models';

/**
 * Trace helper utilities (zero eval / new Function on the app origin).
 * Real Python step-by-step tracing runs inside the isolated Pyodide Web Worker via sys.settrace.
 * Languages without real runtime tracing wired yet receive an honest unsupported notice.
 */
@Injectable({ providedIn: 'root' })
export class CompilerTraceService {
  buildUnsupportedTrace(languageId: LanguageId, customNote?: string): ExecutionTracePayload {
    return {
      language: languageId,
      steps: [],
      truncated: false,
      source: 'unsupported',
      note:
        customNote ??
        'Step-by-step debugging is currently available for Python. Run other languages in the Output tab.'
    };
  }

  /**
   * Finds the next step index after `currentIndex` whose line matches an active breakpoint.
   * Returns -1 if no matching step exists ahead.
   */
  findNextBreakpointStep(
    steps: ReadonlyArray<ExecutionTraceStep>,
    currentIndex: number,
    breakpoints: ReadonlyArray<number>
  ): number {
    if (breakpoints.length === 0 || steps.length === 0) return -1;
    const bpSet = new Set(breakpoints);
    for (let i = Math.max(0, currentIndex + 1); i < steps.length; i += 1) {
      if (bpSet.has(steps[i].line)) {
        return i;
      }
    }
    return -1;
  }
}
