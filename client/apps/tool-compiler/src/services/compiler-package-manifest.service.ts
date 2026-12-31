// apps/tool-compiler/src/services/compiler-package-manifest.service.ts
import { Injectable, signal } from '@angular/core';
import { LanguageId } from '../models/compiler.models';

export const COMPILER_PACKAGES_STORAGE_KEY = 'acklet_compiler_packages_v1';

export interface ApprovedPackageItem {
  readonly name: string;
  readonly version: string;
  readonly description: string;
}

export interface LanguagePackageManifest {
  readonly languageId: LanguageId;
  readonly packageManager: string | null;
  readonly packages: ReadonlyArray<ApprovedPackageItem>;
}

@Injectable({ providedIn: 'root' })
export class CompilerPackageManifestService {
  private readonly cache = new Map<string, LanguagePackageManifest>();
  readonly enabledByLanguage = signal<Record<string, ReadonlyArray<string>>>(this.loadEnabled());

  async loadManifest(languageId: LanguageId): Promise<LanguagePackageManifest> {
    const cached = this.cache.get(languageId);
    if (cached) return cached;

    try {
      const res = await fetch(`/assets/packages/${encodeURIComponent(languageId)}.json`);
      if (!res.ok) {
        return { languageId, packageManager: null, packages: [] };
      }
      const data = (await res.json()) as LanguagePackageManifest;
      this.cache.set(languageId, data);
      return data;
    } catch {
      return { languageId, packageManager: null, packages: [] };
    }
  }

  isEnabled(languageId: LanguageId, pkgName: string): boolean {
    const list = this.enabledByLanguage()[languageId] ?? [];
    return list.includes(pkgName.toLowerCase());
  }

  setEnabled(languageId: LanguageId, pkgName: string, enabled: boolean): void {
    const key = pkgName.toLowerCase();
    this.enabledByLanguage.update((prev) => {
      const cur = new Set(prev[languageId] ?? []);
      if (enabled) cur.add(key);
      else cur.delete(key);
      const next = { ...prev, [languageId]: [...cur] };
      this.persistEnabled(next);
      return next;
    });
  }

  toggleEnabled(languageId: LanguageId, pkgName: string): boolean {
    const next = !this.isEnabled(languageId, pkgName);
    this.setEnabled(languageId, pkgName, next);
    return next;
  }

  /**
   * Checks a user-entered package name (or uploaded requirements list) against the approved manifest.
   * Never executes arbitrary install commands inside the sandbox.
   */
  checkPackageApproval(
    manifest: LanguagePackageManifest,
    rawName: string
  ): { approved: boolean; pkg?: ApprovedPackageItem; normalized: string } {
    const normalized = rawName.trim().split(/[=<>~^!]/)[0].trim();
    const found = manifest.packages.find(
      (p) => p.name.toLowerCase() === normalized.toLowerCase()
    );
    return found ? { approved: true, pkg: found, normalized } : { approved: false, normalized };
  }

  parseManifestUpload(text: string, filename: string): string[] {
    if (filename.toLowerCase().endsWith('.json')) {
      try {
        const parsed = JSON.parse(text) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
        return [
          ...Object.keys(parsed.dependencies ?? {}),
          ...Object.keys(parsed.devDependencies ?? {})
        ];
      } catch {
        return [];
      }
    }
    // requirements.txt / Gemfile / plain newline list
    return text
      .split(/\r?\n/)
      .map((l) => l.replace(/#.*$/, '').trim())
      .filter(Boolean)
      .map((l) => l.split(/[=<>~^!;\s]/)[0].trim())
      .filter(Boolean);
  }

  private loadEnabled(): Record<string, ReadonlyArray<string>> {
    if (typeof window === 'undefined' || !window.localStorage) return {};
    try {
      const raw = window.localStorage.getItem(COMPILER_PACKAGES_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as Record<string, ReadonlyArray<string>>) : {};
    } catch {
      return {};
    }
  }

  private persistEnabled(data: Record<string, ReadonlyArray<string>>): void {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
      window.localStorage.setItem(COMPILER_PACKAGES_STORAGE_KEY, JSON.stringify(data));
    } catch {}
  }
}
