// apps/tool-compiler/src/services/monaco-loader.service.ts
import { Injectable } from '@angular/core';
import type * as Monaco from 'monaco-editor';

export type MonacoNamespace = typeof Monaco;

const MONACO_BASE_PATH = '/assets/monaco/vs';
const THEME_DARK = 'acklet-dark';
const THEME_LIGHT = 'acklet-light';

interface AmdWindow extends Window {
  require?: {
    (deps: string[], onLoad: () => void, onError?: (err: unknown) => void): void;
    config?: (cfg: { paths: Record<string, string> }) => void;
  };
  monaco?: MonacoNamespace;
  MonacoEnvironment?: {
    getWorkerUrl?: (workerId: string, label: string) => string;
  };
}

/**
 * Lazy-loads the self-hosted Monaco Editor AMD bundle from /assets/monaco/vs
 * so the initial application paint stays fast and CSP-compliant ('self').
 */
@Injectable({ providedIn: 'root' })
export class MonacoLoaderService {
  private loadPromise: Promise<MonacoNamespace> | null = null;
  private themesDefined = false;

  getThemeName(mode: 'light' | 'dark'): string {
    return mode === 'dark' ? THEME_DARK : THEME_LIGHT;
  }

  load(): Promise<MonacoNamespace> {
    if (typeof window === 'undefined') {
      return Promise.reject(new Error('Monaco Editor requires a browser environment.'));
    }

    const win = window as unknown as AmdWindow;
    if (win.monaco) {
      this.ensureThemes(win.monaco);
      return Promise.resolve(win.monaco);
    }

    if (this.loadPromise) {
      return this.loadPromise;
    }

    this.loadPromise = new Promise<MonacoNamespace>((resolve, reject) => {
      win.MonacoEnvironment = {
        getWorkerUrl: (_workerId: string, label: string) => {
          if (label === 'json') return `${MONACO_BASE_PATH}/language/json/json.worker.js`;
          if (label === 'css' || label === 'scss' || label === 'less') {
            return `${MONACO_BASE_PATH}/language/css/css.worker.js`;
          }
          if (label === 'html' || label === 'handlebars' || label === 'razor') {
            return `${MONACO_BASE_PATH}/language/html/html.worker.js`;
          }
          if (label === 'typescript' || label === 'javascript') {
            return `${MONACO_BASE_PATH}/language/typescript/ts.worker.js`;
          }
          return `${MONACO_BASE_PATH}/base/worker/workerMain.js`;
        }
      };

      const onLoaderReady = () => {
        if (!win.require || typeof win.require.config !== 'function') {
          this.loadPromise = null;
          reject(new Error('Monaco AMD loader did not expose require.config.'));
          return;
        }
        win.require.config({ paths: { vs: MONACO_BASE_PATH } });
        win.require(
          ['vs/editor/editor.main'],
          () => {
            if (!win.monaco) {
              this.loadPromise = null;
              reject(new Error('Monaco failed to register global namespace.'));
              return;
            }
            this.ensureThemes(win.monaco);
            resolve(win.monaco);
          },
          (err: unknown) => {
            this.loadPromise = null;
            reject(err);
          }
        );
      };

      if (win.require && typeof win.require.config === 'function') {
        onLoaderReady();
        return;
      }

      const script = document.createElement('script');
      script.src = `${MONACO_BASE_PATH}/loader.js`;
      script.async = true;
      script.dataset['ackletMonacoLoader'] = 'true';
      script.onload = onLoaderReady;
      script.onerror = () => {
        script.remove();
        this.loadPromise = null;
        reject(new Error(`Failed to load Monaco loader from ${MONACO_BASE_PATH}/loader.js`));
      };
      document.head.appendChild(script);
    });

    return this.loadPromise;
  }

  private ensureThemes(monaco: MonacoNamespace): void {
    if (this.themesDefined) return;
    this.themesDefined = true;

    monaco.editor.defineTheme(THEME_DARK, {
      base: 'vs-dark',
      inherit: true,
      rules: [
        { token: 'comment', foreground: '6B7280', fontStyle: 'italic' },
        { token: 'keyword', foreground: 'C084FC', fontStyle: 'bold' },
        { token: 'keyword.flow', foreground: 'F472B6' },
        { token: 'storage', foreground: 'C084FC' },
        { token: 'type', foreground: '22D3EE' },
        { token: 'type.identifier', foreground: '38BDF8' },
        { token: 'class', foreground: '38BDF8' },
        { token: 'function', foreground: '60A5FA' },
        { token: 'string', foreground: '4ADE80' },
        { token: 'string.escape', foreground: 'FBBF24' },
        { token: 'number', foreground: 'FB923C' },
        { token: 'constant', foreground: 'FBBF24' },
        { token: 'operator', foreground: '93C5FD' },
        { token: 'delimiter', foreground: '94A3B8' },
        { token: 'predefined', foreground: 'FCD34D' },
        { token: 'annotation', foreground: 'A78BFA' },
        { token: 'tag', foreground: 'F87171' },
        { token: 'attribute.name', foreground: 'FBBF24' },
        { token: 'attribute.value', foreground: '4ADE80' }
      ],
      colors: {
        'editor.background': '#0F1319',
        'editor.foreground': '#E5E7EB',
        'editorLineNumber.foreground': '#525965',
        'editorLineNumber.activeForeground': '#E5E7EB',
        'editor.lineHighlightBackground': '#1A202C',
        'editor.selectionBackground': '#2563EB55',
        'editorCursor.foreground': '#60A5FA',
        'editorIndentGuide.background1': '#222834',
        'editorIndentGuide.activeBackground1': '#3B4556'
      }
    });

    monaco.editor.defineTheme(THEME_LIGHT, {
      base: 'vs',
      inherit: true,
      rules: [
        { token: 'comment', foreground: '64748B', fontStyle: 'italic' },
        { token: 'keyword', foreground: '7C3AED', fontStyle: 'bold' },
        { token: 'keyword.flow', foreground: 'DB2777' },
        { token: 'storage', foreground: '7C3AED' },
        { token: 'type', foreground: '0284C7' },
        { token: 'type.identifier', foreground: '0369A1' },
        { token: 'class', foreground: '0369A1' },
        { token: 'function', foreground: '1D4ED8' },
        { token: 'string', foreground: '15803D' },
        { token: 'string.escape', foreground: 'B45309' },
        { token: 'number', foreground: 'C2410C' },
        { token: 'constant', foreground: 'B45309' },
        { token: 'operator', foreground: '2563EB' },
        { token: 'delimiter', foreground: '475569' },
        { token: 'predefined', foreground: 'B45309' },
        { token: 'annotation', foreground: '6D28D9' },
        { token: 'tag', foreground: 'DC2626' },
        { token: 'attribute.name', foreground: 'B45309' },
        { token: 'attribute.value', foreground: '15803D' }
      ],
      colors: {
        'editor.background': '#FFFFFF',
        'editor.foreground': '#0F172A',
        'editorLineNumber.foreground': '#94A3B8',
        'editorLineNumber.activeForeground': '#0F172A',
        'editor.lineHighlightBackground': '#F1F5F9',
        'editor.selectionBackground': '#2563EB2A',
        'editorCursor.foreground': '#1D4ED8',
        'editorIndentGuide.background1': '#E2E8F0',
        'editorIndentGuide.activeBackground1': '#CBD5E1'
      }
    });
  }
}
