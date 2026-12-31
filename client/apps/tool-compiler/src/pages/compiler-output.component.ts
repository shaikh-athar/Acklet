// apps/tool-compiler/src/pages/compiler-output.component.ts
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { ToastService, ToolI18nService, TsIconComponent, TsTooltipDirective } from '@acklet/tool-shell';
import { CompilerStateService } from '../services/compiler-state.service';

@Component({
  selector: 'tc-compiler-output',
  standalone: true,
  imports: [CommonModule, TsIconComponent, TsTooltipDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="tc-out-page" aria-label="Compiler execution output">
      @if (run(); as r) {
        <div class="tc-out-card">
          <header class="tc-out-header">
            <div class="tc-out-title-group">
              <button
                type="button"
                class="tc-out-back-btn"
                (click)="editAgain()"
                aria-label="Back to editor"
                tsTooltip="Back to editor"
                tooltipPosition="bottom"
              >
                <ts-icon name="arrow-left" [size]="16" />
              </button>
              <div class="tc-out-heading-stack">
                <h1 class="tc-out-title">{{ r.filename }}</h1>
                <p class="tc-out-meta">
                  <span class="tc-out-lang-badge">{{ r.language.name }} {{ r.language.version }}</span>
                  <span>{{ r.lineCount }} lines</span>
                  <span>·</span>
                  <span>{{ formatBytes(r.byteSize) }}</span>
                </p>
              </div>
            </div>

            <div class="tc-out-status-pill">
              <ts-icon name="info" [size]="14" />
              <span>{{ i18n.t('compiler.output.statusReady') }}</span>
            </div>
          </header>

          <div class="tc-out-banner" role="status">
            <ts-icon name="terminal" [size]="18" />
            <p>{{ r.message }}</p>
          </div>

          <div class="tc-out-grid">
            <div class="tc-out-panel">
              <div class="tc-out-panel-head">
                <span class="tc-out-panel-label">
                  <ts-icon name="file-code" [size]="14" />
                  <span>{{ i18n.t('compiler.output.codeSnapshot') }}</span>
                </span>
                <button
                  type="button"
                  class="tc-out-inline-btn"
                  (click)="copyText(r.codeSnapshot, 'code')"
                >
                  <ts-icon [name]="copiedKey() === 'code' ? 'check' : 'copy'" [size]="13" />
                  <span>{{ copiedKey() === 'code' ? i18n.t('compiler.output.copied') : i18n.t('compiler.output.copyCode') }}</span>
                </button>
              </div>
              <pre class="tc-out-pre"><code>{{ r.codeSnapshot || '// Empty file' }}</code></pre>
            </div>

            <div class="tc-out-panel">
              <div class="tc-out-panel-head">
                <span class="tc-out-panel-label">
                  <ts-icon name="terminal" [size]="14" />
                  <span>{{ i18n.t('compiler.output.consoleOutput') }}</span>
                </span>
              </div>
              <div class="tc-out-console">
                @if (r.stdinSnapshot.trim()) {
                  <div class="tc-out-stdin-block">
                    <span class="tc-out-stdin-label">STDIN</span>
                    <pre class="tc-out-pre is-compact">{{ r.stdinSnapshot }}</pre>
                  </div>
                }
                <div class="tc-out-placeholder">
                  <ts-icon name="play" [size]="20" />
                  <p>{{ i18n.t('compiler.output.awaitingSandbox') }}</p>
                </div>
              </div>
            </div>
          </div>

          <footer class="tc-out-actions">
            <button type="button" class="tc-act-btn is-primary" (click)="downloadCode(r.filename, r.codeSnapshot)">
              <ts-icon name="download" [size]="15" />
              <span>{{ i18n.t('compiler.output.downloadFile') }}</span>
            </button>
            <button type="button" class="tc-act-btn" (click)="copyText(r.codeSnapshot, 'code')">
              <ts-icon [name]="copiedKey() === 'code' ? 'check' : 'copy'" [size]="15" />
              <span>{{ i18n.t('compiler.output.copyCode') }}</span>
            </button>
            <button type="button" class="tc-act-btn" (click)="editAgain()">
              <ts-icon name="pencil" [size]="15" />
              <span>{{ i18n.t('compiler.output.editAgain') }}</span>
            </button>
            <button type="button" class="tc-act-btn" (click)="startOver()">
              <ts-icon name="rotate-ccw" [size]="15" />
              <span>{{ i18n.t('compiler.output.startOver') }}</span>
            </button>
          </footer>
        </div>
      } @else {
        <div class="tc-out-empty">
          <ts-icon name="terminal" [size]="28" />
          <h1>{{ i18n.t('compiler.output.emptyTitle') }}</h1>
          <p>{{ i18n.t('compiler.output.emptyDesc') }}</p>
          <div class="tc-out-actions">
            <button type="button" class="tc-act-btn is-primary" (click)="editAgain()">
              <ts-icon name="code" [size]="15" />
              <span>{{ i18n.t('compiler.landing.openEditor') }}</span>
            </button>
            <button type="button" class="tc-act-btn" (click)="startOver()">
              <ts-icon name="rotate-ccw" [size]="15" />
              <span>{{ i18n.t('compiler.output.startOver') }}</span>
            </button>
          </div>
        </div>
      }
    </section>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }

    .tc-out-page {
      width: 100%;
      max-width: 1120px;
      margin: 0 auto;
      padding: 20px 16px 36px;
      box-sizing: border-box;
    }

    .tc-out-card,
    .tc-out-empty {
      display: flex;
      flex-direction: column;
      gap: 16px;
      padding: 22px;
      border-radius: 16px;
      border: 1px solid var(--border);
      background: var(--surface, var(--surface-card));
      color: var(--text);
    }

    .tc-out-empty {
      align-items: center;
      text-align: center;
      padding: 48px 24px;
      margin-top: 24px;
    }

    .tc-out-empty h1 {
      margin: 0;
      font-size: 20px;
      font-weight: 700;
    }

    .tc-out-empty p {
      margin: 0;
      font-size: 14px;
      color: var(--text-2, var(--text-3));
      max-width: 460px;
    }

    .tc-out-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 12px;
    }

    .tc-out-title-group {
      display: flex;
      align-items: center;
      gap: 12px;
      min-width: 0;
    }

    .tc-out-back-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 34px;
      height: 34px;
      border-radius: 9px;
      border: 1px solid var(--border);
      background: var(--surface-2, var(--bg));
      color: var(--text);
      cursor: pointer;
    }

    .tc-out-back-btn:hover {
      border-color: var(--border-strong, var(--accent));
    }

    .tc-out-heading-stack {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }

    .tc-out-title {
      margin: 0;
      font-size: 18px;
      font-weight: 700;
      color: var(--text);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .tc-out-meta {
      margin: 0;
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px;
      font-size: 12.5px;
      color: var(--text-2, var(--text-3));
    }

    .tc-out-lang-badge {
      padding: 1px 8px;
      border-radius: 999px;
      font-weight: 600;
      background: color-mix(in srgb, var(--accent, #2563eb) 14%, transparent);
      color: var(--accent, #2563eb);
    }

    .tc-out-status-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 12px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 600;
      border: 1px solid var(--border);
      background: var(--surface-2, var(--bg));
      color: var(--text-2, var(--text-3));
    }

    .tc-out-banner {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      padding: 12px 14px;
      border-radius: 10px;
      border: 1px solid color-mix(in srgb, var(--accent, #2563eb) 32%, var(--border));
      background: color-mix(in srgb, var(--accent, #2563eb) 8%, var(--surface));
      color: var(--text);
      font-size: 13px;
      line-height: 1.45;
    }

    .tc-out-banner p {
      margin: 0;
    }

    .tc-out-grid {
      display: grid;
      grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
      gap: 14px;
    }

    .tc-out-panel {
      display: flex;
      flex-direction: column;
      min-width: 0;
      border-radius: 12px;
      border: 1px solid var(--border);
      background: var(--surface-2, var(--bg));
      overflow: hidden;
    }

    .tc-out-panel-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 10px 12px;
      border-bottom: 1px solid var(--border);
    }

    .tc-out-panel-label {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--text-2, var(--text-3));
    }

    .tc-out-inline-btn {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 4px 10px;
      border-radius: 7px;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--text);
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }

    .tc-out-pre {
      margin: 0;
      padding: 14px;
      max-height: 360px;
      overflow: auto;
      font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 12.5px;
      line-height: 1.55;
      color: var(--text);
      white-space: pre;
    }

    .tc-out-pre.is-compact {
      max-height: 100px;
      padding: 8px 10px;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: var(--surface);
    }

    .tc-out-console {
      display: flex;
      flex-direction: column;
      gap: 12px;
      padding: 14px;
      flex: 1 1 auto;
    }

    .tc-out-stdin-block {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .tc-out-stdin-label {
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.05em;
      color: var(--text-2, var(--text-3));
    }

    .tc-out-placeholder {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
      gap: 8px;
      padding: 28px 16px;
      border-radius: 10px;
      border: 1px dashed var(--border-strong, var(--border));
      color: var(--text-2, var(--text-3));
      font-size: 13px;
    }

    .tc-out-placeholder p {
      margin: 0;
    }

    .tc-out-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      padding-top: 4px;
    }

    .tc-act-btn {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      height: 36px;
      padding: 0 14px;
      border-radius: 9px;
      border: 1px solid var(--border-strong, var(--border));
      background: var(--surface-2, var(--bg));
      color: var(--text);
      font-family: inherit;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }

    .tc-act-btn:hover {
      border-color: var(--accent, #2563eb);
    }

    .tc-act-btn.is-primary {
      background: var(--accent, #2563eb);
      border-color: var(--accent, #2563eb);
      color: #ffffff;
    }

    .tc-act-btn.is-primary:hover {
      filter: brightness(1.06);
    }

    @media (max-width: 820px) {
      .tc-out-grid {
        grid-template-columns: 1fr;
      }
    }
  `],
})
export class CompilerOutputComponent {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly toast = inject(ToastService, { optional: true });

  readonly state = inject(CompilerStateService);
  readonly i18n = inject(ToolI18nService);
  readonly run = computed(() => this.state.lastRun());
  readonly copiedKey = signal<'code' | null>(null);

  formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    return `${(bytes / 1024).toFixed(1)} KB`;
  }

  async copyText(text: string, key: 'code'): Promise<void> {
    if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
      this.toast?.info('Clipboard API unavailable in this browser.', 'Copy');
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      this.copiedKey.set(key);
      this.toast?.success('Code copied to clipboard.', 'Copied');
      setTimeout(() => {
        if (this.copiedKey() === key) this.copiedKey.set(null);
      }, 1800);
    } catch {
      this.toast?.error('Could not copy to clipboard.', 'Copy failed');
    }
  }

  downloadCode(filename: string, code: string): void {
    if (typeof document === 'undefined') return;
    const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
    this.toast?.success(`Downloaded ${filename}.`, 'Downloaded');
  }

  editAgain(): void {
    void this.router.navigate(['../input'], { relativeTo: this.route });
  }

  startOver(): void {
    this.state.startOver();
    void this.router.navigate(['../'], { relativeTo: this.route });
  }
}
