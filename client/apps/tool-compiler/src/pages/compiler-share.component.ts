// apps/tool-compiler/src/pages/compiler-share.component.ts
import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import {
  ToastService,
  ToolI18nService,
  ToolThemeService,
  TsIconComponent,
  TsTooltipDirective
} from '@acklet/tool-shell';
import { trCompiler } from '../config/compiler-i18n.util';
import { CompilerApiService, SnippetResponse } from '../services/compiler-api.service';
import { CompilerStateService } from '../services/compiler-state.service';
import { DEFAULT_LANGUAGES } from '../models/compiler.models';
import { MonacoEditorComponent } from '../components/monaco-editor/monaco-editor.component';
import { LangIconComponent } from '../components/lang-icon/lang-icon.component';

@Component({
  selector: 'tc-compiler-share',
  standalone: true,
  imports: [CommonModule, TsIconComponent, TsTooltipDirective, MonacoEditorComponent, LangIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="tc-share-page" aria-label="Shared code snippet">
      @if (loading()) {
        <div class="tc-share-center">
          <span class="tc-share-spinner" aria-hidden="true"></span>
          <p>{{ tr('shareLoading', 'Loading shared snippet…') }}</p>
        </div>
      } @else if (error(); as err) {
        <div class="tc-share-center">
          <ts-icon name="alert-circle" [size]="28" />
          <h1>{{ tr('shareUnavailable', 'Snippet unavailable') }}</h1>
          <p>{{ err }}</p>
          <button type="button" class="tc-sh-btn is-primary" (click)="openEditor()">
            <ts-icon name="code" [size]="15" />
            <span>{{ tr('openCompiler', 'Open Online Compiler') }}</span>
          </button>
        </div>
      } @else if (snippet(); as s) {
        <header class="tc-sh-header">
          <div class="tc-sh-title-group">
            <tc-lang-icon [lang]="s.languageId" [size]="22" />
            <div>
              <h1 class="tc-sh-title">{{ s.title }}</h1>
              <p class="tc-sh-meta">
                <span>{{ tr('readOnlySnapshot', 'Read-only snapshot') }}</span>
                <span>·</span>
                <span>{{ tr(s.files.length === 1 ? 'fileOne' : 'fileOther', s.files.length === 1 ? '{{count}} file' : '{{count}} files', { count: s.files.length }) }}</span>
                <span>·</span>
                <span>{{ tr('views', '{{count}} views', { count: s.viewCount }) }}</span>
              </p>
            </div>
          </div>
          <div class="tc-sh-actions">
            <button
              type="button"
              class="tc-sh-btn"
              [class.is-copied]="linkCopied()"
              (click)="copyLink()"
              [tsTooltip]="tr('copyLink', 'Copy link')"
              tooltipPosition="bottom"
            >
              <ts-icon [name]="linkCopied() ? 'check' : 'share-2'" [size]="14" />
              <span>{{ linkCopied() ? tr('copied', 'Copied!') : tr('copyLink', 'Copy link') }}</span>
            </button>
            <button
              type="button"
              class="tc-sh-btn"
              [class.is-copied]="codeCopied()"
              (click)="copyCode()"
              [tsTooltip]="tr('copyCode', 'Copy code')"
              tooltipPosition="bottom"
            >
              <ts-icon [name]="codeCopied() ? 'check' : 'copy'" [size]="14" />
              <span>{{ codeCopied() ? tr('copied', 'Copied!') : tr('copyCode', 'Copy code') }}</span>
            </button>
            <button
              type="button"
              class="tc-sh-btn is-primary"
              (click)="forkIntoEditor(s)"
              [tsTooltip]="tr('forkTooltip', 'Open an editable copy in the compiler')"
              tooltipPosition="bottom"
            >
              <ts-icon name="code" [size]="14" />
              <span>{{ tr('forkIntoEditor', 'Fork into editor') }}</span>
            </button>
          </div>
        </header>

        <div class="tc-sh-tabs" role="tablist" aria-label="Snippet files">
          @for (file of s.files; track file.filename; let idx = $index) {
            <button
              type="button"
              role="tab"
              class="tc-sh-tab"
              [class.is-active]="idx === activeIndex()"
              [attr.aria-selected]="idx === activeIndex()"
              (click)="activeIndex.set(idx)"
            >
              <tc-lang-icon [lang]="file.languageId" [size]="14" />
              <span>{{ file.filename }}</span>
            </button>
          }
        </div>

        <div class="tc-sh-editor">
          <tc-monaco-editor
            [value]="activeFileCode()"
            [language]="activeMonacoLang()"
            [theme]="themeService.effectiveTheme()"
            [readOnly]="true"
            [autocomplete]="false"
            [indentSize]="4"
            [wordWrap]="false"
            [fontSize]="14"
            ariaLabel="Read-only shared code snippet"
          />
        </div>
      }
    </section>
  `,
  styles: [`
    :host {
      --tc-bg-chrome: var(--bg-surface, #f8fafc);
      --tc-bg-panel: var(--bg-elevated, #ffffff);
      --tc-border: var(--border-subtle, #e2e8f0);
      --tc-border-strong: var(--border-default, #cbd5e1);
      --tc-text: var(--text-primary, #0f172a);
      --tc-text-muted: var(--text-secondary, #475569);
      --tc-accent: var(--accent-primary, #2563eb);
      --tc-mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      display: flex;
      flex-direction: column;
      flex: 1 1 0%;
      min-height: 0;
      height: 100%;
    }
    :host-context([data-theme="dark"]) {
      --tc-bg-chrome: #131b2b;
      --tc-bg-panel: #0d1320;
      --tc-border: rgba(148, 163, 184, 0.16);
      --tc-border-strong: rgba(148, 163, 184, 0.28);
      --tc-text: #f1f5f9;
      --tc-text-muted: #94a3b8;
      --tc-accent: #2563eb;
    }
    .tc-share-page {
      display: flex;
      flex-direction: column;
      flex: 1 1 0%;
      min-height: 0;
      background: var(--tc-bg-panel);
      color: var(--tc-text);
      font-family: var(--ts-font-sans);
    }
    .tc-share-center {
      margin: auto;
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: 10px;
      padding: 24px;
      color: var(--tc-text-muted);
    }
    .tc-share-center h1 { margin: 0; font-size: 18px; color: var(--tc-text); }
    .tc-share-center p { margin: 0; font-size: 13.5px; }
    .tc-share-spinner {
      width: 24px;
      height: 24px;
      border-radius: 50%;
      border: 2.5px solid var(--tc-border-strong);
      border-top-color: var(--tc-accent);
      animation: tcShareSpin 0.8s linear infinite;
    }
    @keyframes tcShareSpin { to { transform: rotate(360deg); } }
    .tc-sh-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 12px;
      padding: 12px 16px;
      background: var(--tc-bg-chrome);
      border-bottom: 1px solid var(--tc-border);
    }
    .tc-sh-title-group { display: flex; align-items: center; gap: 10px; }
    .tc-sh-title { margin: 0; font-size: 16px; font-weight: 700; color: var(--tc-text); }
    .tc-sh-meta {
      margin: 2px 0 0;
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      color: var(--tc-text-muted);
    }
    .tc-sh-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .tc-sh-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      height: 32px;
      padding: 0 12px;
      border-radius: 8px;
      border: 1px solid var(--tc-border-strong);
      background: var(--tc-bg-panel);
      color: var(--tc-text);
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
      transition: background 140ms ease, border-color 140ms ease, color 140ms ease;
    }
    .tc-sh-btn:hover {
      background: var(--tc-bg-chrome);
      border-color: var(--tc-accent);
    }
    .tc-sh-btn.is-copied {
      border-color: #16a34a;
      color: #15803d;
      background: rgba(22, 163, 74, 0.1);
    }
    :host-context([data-theme="dark"]) .tc-sh-btn.is-copied {
      color: #4ade80;
    }
    .tc-sh-btn.is-primary {
      background: #2563eb;
      border-color: #2563eb;
      color: #ffffff;
    }
    .tc-sh-btn.is-primary:hover {
      background: #1d4ed8;
      border-color: #1d4ed8;
    }
    .tc-sh-tabs {
      display: flex;
      align-items: center;
      gap: 4px;
      padding: 6px 12px;
      background: var(--tc-bg-chrome);
      border-bottom: 1px solid var(--tc-border);
      overflow-x: auto;
    }
    .tc-sh-tab {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      height: 28px;
      padding: 0 10px;
      border-radius: 6px;
      border: 1px solid transparent;
      background: transparent;
      color: var(--tc-text-muted);
      font-family: var(--tc-mono);
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }
    .tc-sh-tab.is-active {
      background: var(--tc-bg-panel);
      border-color: var(--tc-border-strong);
      color: var(--tc-text);
      box-shadow: inset 0 -2px 0 var(--tc-accent);
    }
    .tc-sh-editor {
      display: flex;
      flex: 1 1 0%;
      min-height: 0;
    }
  `]
})
export class CompilerShareComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly api = inject(CompilerApiService);
  private readonly state = inject(CompilerStateService);
  private readonly toast = inject(ToastService, { optional: true });
  private readonly i18n = inject(ToolI18nService, { optional: true });
  readonly themeService = inject(ToolThemeService);

  tr(key: string, fallback: string, params?: Record<string, string | number>): string {
    return trCompiler(this.i18n, key, fallback, params);
  }

  readonly loading = signal<boolean>(true);
  readonly error = signal<string | null>(null);
  readonly snippet = signal<SnippetResponse | null>(null);
  readonly activeIndex = signal<number>(0);
  readonly linkCopied = signal<boolean>(false);
  readonly codeCopied = signal<boolean>(false);

  readonly activeFile = computed(() => {
    const s = this.snippet();
    if (!s || s.files.length === 0) return null;
    return s.files[Math.min(this.activeIndex(), s.files.length - 1)];
  });

  readonly activeFileCode = computed(() => this.activeFile()?.code ?? '');
  readonly activeMonacoLang = computed(() => {
    const langId = this.activeFile()?.languageId ?? 'python';
    return DEFAULT_LANGUAGES.find((l) => l.id === langId)?.monacoId ?? 'plaintext';
  });

  async ngOnInit(): Promise<void> {
    const code = this.route.snapshot.paramMap.get('code') ?? '';
    if (!code) {
      this.error.set('Missing snippet link code.');
      this.loading.set(false);
      return;
    }
    const res = await this.api.getSnippet(code);
    if (!res.ok || !res.data) {
      this.error.set(res.error ?? 'Could not find this shared snippet.');
    } else {
      this.snippet.set(res.data);
    }
    this.loading.set(false);
  }

  async forkIntoEditor(s: SnippetResponse): Promise<void> {
    this.state.restoreFiles(
      s.files.map((f, i) => ({
        id: `fork-${Date.now()}-${i}`,
        filename: f.filename,
        languageId: f.languageId,
        code: f.code
      })),
      s.stdin ?? '',
      s.files[0]?.filename
    );
    void this.api.forkSnippet(s.shortCode);
    this.toast?.show('success', `Forked ${s.title} into editor.`, { durationMs: 3200 });
    await this.router.navigateByUrl('/compiler');
  }

  private copyTextWithFeedback(text: string, target: typeof this.linkCopied, toastMsg: string): void {
    const mark = () => {
      target.set(true);
      setTimeout(() => target.set(false), 2000);
      this.toast?.show('info', toastMsg, { durationMs: 2800 });
    };
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(mark, () => {
        this.fallbackCopy(text);
        mark();
      });
    } else {
      this.fallbackCopy(text);
      mark();
    }
  }

  private fallbackCopy(text: string): void {
    if (typeof document === 'undefined') return;
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch {}
    ta.remove();
  }

  copyLink(): void {
    if (typeof window === 'undefined') return;
    this.copyTextWithFeedback(window.location.href, this.linkCopied, 'Share link copied.');
  }

  copyCode(): void {
    this.copyTextWithFeedback(this.activeFileCode(), this.codeCopied, 'Code copied to clipboard.');
  }

  openEditor(): void {
    void this.router.navigateByUrl('/compiler');
  }
}
