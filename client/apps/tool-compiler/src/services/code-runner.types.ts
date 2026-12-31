// apps/tool-compiler/src/services/code-runner.types.ts
import { LanguageId } from '../models/compiler.models';

export type RunnerStatus =
  | 'ok'
  | 'error'
  | 'timeout'
  | 'output_limit'
  | 'unsupported';

export interface SqlResultTable {
  readonly columns: ReadonlyArray<string>;
  readonly rows: ReadonlyArray<ReadonlyArray<string>>;
}

export interface CodeRunFileEntry {
  readonly filename: string;
  readonly folder?: string;
  readonly code: string;
}

export interface CodeRunRequest {
  readonly language: LanguageId;
  readonly code: string;
  readonly stdin: string;
  readonly filename?: string;
  readonly files?: ReadonlyArray<CodeRunFileEntry>;
}

export interface CodeRunResult {
  readonly status: RunnerStatus;
  readonly stdout: string;
  readonly stderr: string;
  readonly exitCode: number;
  readonly runtimeMs: number;
  readonly memory: number | null;
  readonly errorLine: number | null;
  readonly errorFile?: string | null;
  readonly htmlPreview?: string;
  readonly previewSessionId?: string;
  readonly previewUrl?: string;
  readonly dbSessionId?: string;
  readonly sqlTables?: ReadonlyArray<SqlResultTable>;
}

export type RunnerProgressPhase =
  | 'idle'
  | 'loading_runtime'
  | 'compiling'
  | 'running';

export interface RunnerProgressState {
  readonly phase: RunnerProgressPhase;
  readonly message: string;
}
