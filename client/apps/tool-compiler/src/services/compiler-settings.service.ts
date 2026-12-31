// apps/tool-compiler/src/services/compiler-settings.service.ts
import { Injectable, signal } from '@angular/core';
import {
  COMPILER_LIMITS,
  CompilerSettings,
  DEFAULT_COMPILER_SETTINGS,
  IndentSize
} from '../models/compiler.models';

export const COMPILER_SETTINGS_STORAGE_KEY = 'acklet_compiler_settings_v1';

export function clampSplitRatio(value: number): number {
  if (!Number.isFinite(value)) return COMPILER_LIMITS.defaultSplitRatio;
  return Math.min(
    COMPILER_LIMITS.maxSplitRatio,
    Math.max(COMPILER_LIMITS.minSplitRatio, Math.round(value * 10) / 10)
  );
}

export function clampExplorerWidth(value: number): number {
  if (!Number.isFinite(value)) return COMPILER_LIMITS.defaultExplorerWidth;
  return Math.min(
    COMPILER_LIMITS.maxExplorerWidth,
    Math.max(COMPILER_LIMITS.minExplorerWidth, Math.round(value))
  );
}

@Injectable({ providedIn: 'root' })
export class CompilerSettingsService {
  readonly settings = signal<CompilerSettings>(this.loadSettings());

  setAutocomplete(enabled: boolean): void {
    this.update({ autocomplete: enabled });
  }

  toggleAutocomplete(): void {
    this.update({ autocomplete: !this.settings().autocomplete });
  }

  setIndentSize(indentSize: IndentSize): void {
    this.update({ indentSize });
  }

  setSplitRatio(ratio: number): void {
    this.update({ splitRatio: clampSplitRatio(ratio) });
  }

  toggleWordWrap(): void {
    this.update({ wordWrap: !this.settings().wordWrap });
  }

  setFontSize(size: number): void {
    const clamped = Math.min(24, Math.max(11, Math.round(size)));
    this.update({ fontSize: clamped });
  }

  setExplorerOpen(open: boolean): void {
    this.update({ explorerOpen: open });
  }

  toggleExplorer(): void {
    this.update({ explorerOpen: !this.settings().explorerOpen });
  }

  setExplorerWidth(width: number): void {
    this.update({ explorerWidth: clampExplorerWidth(width) });
  }

  setOutputOpen(open: boolean): void {
    this.update({ outputOpen: open });
  }

  toggleOutput(): void {
    this.update({ outputOpen: !this.settings().outputOpen });
  }

  reset(): void {
    this.settings.set({ ...DEFAULT_COMPILER_SETTINGS });
    this.persist(this.settings());
  }

  private update(patch: Partial<CompilerSettings>): void {
    const next: CompilerSettings = { ...this.settings(), ...patch };
    this.settings.set(next);
    this.persist(next);
  }

  private loadSettings(): CompilerSettings {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { ...DEFAULT_COMPILER_SETTINGS };
    }
    try {
      const raw = window.localStorage.getItem(COMPILER_SETTINGS_STORAGE_KEY);
      if (!raw) return { ...DEFAULT_COMPILER_SETTINGS };
      const parsed = JSON.parse(raw) as Partial<CompilerSettings>;
      const indentSize: IndentSize = parsed.indentSize === 2 ? 2 : 4;
      const fontSize =
        typeof parsed.fontSize === 'number' && Number.isFinite(parsed.fontSize)
          ? Math.min(24, Math.max(11, Math.round(parsed.fontSize)))
          : DEFAULT_COMPILER_SETTINGS.fontSize;
      return {
        autocomplete:
          typeof parsed.autocomplete === 'boolean'
            ? parsed.autocomplete
            : DEFAULT_COMPILER_SETTINGS.autocomplete,
        indentSize,
        splitRatio: clampSplitRatio(parsed.splitRatio ?? DEFAULT_COMPILER_SETTINGS.splitRatio),
        wordWrap:
          typeof parsed.wordWrap === 'boolean'
            ? parsed.wordWrap
            : DEFAULT_COMPILER_SETTINGS.wordWrap,
        fontSize,
        explorerOpen:
          typeof parsed.explorerOpen === 'boolean'
            ? parsed.explorerOpen
            : DEFAULT_COMPILER_SETTINGS.explorerOpen,
        explorerWidth: clampExplorerWidth(
          parsed.explorerWidth ?? DEFAULT_COMPILER_SETTINGS.explorerWidth
        ),
        outputOpen:
          typeof parsed.outputOpen === 'boolean'
            ? parsed.outputOpen
            : DEFAULT_COMPILER_SETTINGS.outputOpen
      };
    } catch {
      return { ...DEFAULT_COMPILER_SETTINGS };
    }
  }

  private persist(settings: CompilerSettings): void {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
      window.localStorage.setItem(COMPILER_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Ignore quota / private-mode storage errors
    }
  }
}
