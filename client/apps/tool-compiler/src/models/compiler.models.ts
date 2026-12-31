// apps/tool-compiler/src/models/compiler.models.ts
export {
  LANGUAGE_REGISTRY as DEFAULT_LANGUAGES,
  REGISTRY_EXTENSION_MAP as EXTENSION_TO_LANGUAGE,
  detectStdinRequired,
  getLanguageById,
  type LanguageId,
  type LanguageRegistryEntry as CompilerLanguage,
  type LanguageStatus,
  type RunnerType
} from '../config/language-registry';

export type IndentSize = 2 | 4;
export type OutputTab = 'output' | 'shell' | 'debug';
export type MobilePane = 'editor' | 'output';

export interface CompilerSettings {
  readonly autocomplete: boolean;
  readonly indentSize: IndentSize;
  readonly splitRatio: number; // Percentage width for editor pane (25..75)
  readonly wordWrap: boolean;
  readonly fontSize: number;
  readonly explorerOpen: boolean;
  readonly explorerWidth: number; // px (160..420)
  readonly outputOpen: boolean;
}

export const COMPILER_LIMITS = {
  maxCodeBytes: 512 * 1024, // 512 KB per file (~15,000+ normal lines)
  maxTotalProjectBytes: 2 * 1024 * 1024, // 2 MB total multi-file execution payload
  maxStdinBytes: 16 * 1024,
  maxOutputBytes: 64 * 1024,
  maxDraftStorageBytes: Math.round(1.5 * 1024 * 1024), // 1.5 MB persisted draft history budget
  projectSaveDebounceMs: 600,
  stdinCheckDebounceMs: 280,
  timeoutSeconds: 10,
  memoryLimitMb: 256,
  minSplitRatio: 25,
  maxSplitRatio: 75,
  defaultSplitRatio: 56,
  minExplorerWidth: 160,
  maxExplorerWidth: 420,
  defaultExplorerWidth: 220
} as const;

export function formatByteLimit(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    const mb = bytes / (1024 * 1024);
    return Number.isInteger(mb) ? `${mb} MB` : `${mb.toFixed(1)} MB`;
  }
  return `${Math.round(bytes / 1024)} KB`;
}

/**
 * Allocation-free UTF-8 byte length calculation (safe & fast on large strings).
 */
export function utf8ByteLength(str: string): number {
  let bytes = 0;
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i);
    if (code < 0x80) {
      bytes += 1;
    } else if (code < 0x800) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < str.length ? str.charCodeAt(i + 1) : 0;
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4;
        i += 1;
      } else {
        bytes += 3;
      }
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

/**
 * Fast 32-bit FNV-1a hash + length fingerprint for O(n) allocation-free change detection.
 */
export function fastStringFingerprint(str: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${str.length}:${(hash >>> 0).toString(36)}`;
}

export const DEFAULT_COMPILER_SETTINGS: CompilerSettings = {
  autocomplete: true,
  indentSize: 4,
  splitRatio: COMPILER_LIMITS.defaultSplitRatio,
  wordWrap: false,
  fontSize: 14,
  explorerOpen: true,
  explorerWidth: COMPILER_LIMITS.defaultExplorerWidth,
  outputOpen: true
};

/**
 * Extensible Phase 6 trace contract (matches backend result schema).
 */
export interface ExecutionTraceStep {
  readonly line: number;
  readonly event: 'step' | 'call' | 'return' | 'exception';
  readonly funcName: string;
  readonly locals: Record<string, string>;
  readonly stdoutDelta?: string;
  readonly stack?: ReadonlyArray<string>;
}

export interface ExecutionTracePayload {
  readonly language: import('../config/language-registry').LanguageId;
  readonly steps: ReadonlyArray<ExecutionTraceStep>;
  readonly truncated: boolean;
  readonly source?: 'python-trace' | 'backend' | 'unsupported';
  readonly note?: string;
  readonly error?: string;
}
