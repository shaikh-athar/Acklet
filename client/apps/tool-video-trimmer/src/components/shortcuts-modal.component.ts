import { ChangeDetectionStrategy, Component, HostListener, input, output } from '@angular/core';
import { TsIconComponent } from '@acklet/tool-shell';
import { VIDEO_TRIMMER_CONTENT } from '../config/video-trimmer.content';

/**
 * Keyboard shortcuts help dialog reusing the shell backdrop & card overlay pattern.
 */
@Component({
  selector: 'app-vt-shortcuts-modal',
  standalone: true,
  imports: [TsIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (open()) {
      <div
        class="vt-modal-backdrop"
        role="dialog"
        aria-modal="true"
        aria-labelledby="vt-shortcuts-title"
        (click)="close.emit()"
      >
        <div class="vt-modal-card" (click)="$event.stopPropagation()">
          <div class="vt-modal-header">
            <h2 id="vt-shortcuts-title" class="vt-modal-title">{{ copy.title }}</h2>
            <button
              type="button"
              class="vt-modal-close"
              [attr.aria-label]="copy.closeAria"
              (click)="close.emit()"
            >
              <ts-icon name="x" [size]="16" />
            </button>
          </div>

          <div class="vt-modal-body">
            @for (item of copy.items; track item.keys) {
              <div class="vt-shortcut-row">
                <span class="vt-shortcut-desc">{{ item.desc }}</span>
                <kbd class="vt-shortcut-kbd">{{ item.keys }}</kbd>
              </div>
            }
          </div>
        </div>
      </div>
    }
  `,
  styles: [
    `
      .vt-modal-backdrop {
        position: fixed;
        inset: 0;
        z-index: 1200;
        display: grid;
        place-items: center;
        padding: 16px;
        background: rgba(15, 23, 42, 0.45);
        backdrop-filter: blur(4px);
      }

      .vt-modal-card {
        width: 100%;
        max-width: 440px;
        border-radius: 16px;
        border: 1px solid var(--border-subtle);
        background: var(--surface, #ffffff);
        color: var(--text, #0f172a);
        box-shadow: 0 20px 44px rgba(15, 23, 42, 0.24);
        overflow: hidden;
      }

      :host-context([data-theme='dark']) .vt-modal-card,
      [data-theme='dark'] .vt-modal-card {
        background: #18181b;
        color: #f8fafc;
        border-color: rgba(255, 255, 255, 0.12);
      }

      .vt-modal-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 14px 18px;
        border-bottom: 1px solid var(--border-subtle);
      }

      .vt-modal-title {
        margin: 0;
        font-size: 15px;
        font-weight: 700;
      }

      .vt-modal-close {
        display: grid;
        place-items: center;
        width: 32px;
        height: 32px;
        border-radius: 8px;
        border: 0;
        background: transparent;
        color: var(--text-2);
        cursor: pointer;
      }

      .vt-modal-close:hover {
        background: var(--bg-surface-subtle);
        color: var(--text);
      }

      .vt-modal-body {
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding: 14px 18px 18px;
      }

      .vt-shortcut-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 6px 0;
        font-size: 13px;
      }

      .vt-shortcut-desc {
        color: var(--text-2);
      }

      .vt-shortcut-kbd {
        padding: 3px 8px;
        border-radius: 6px;
        border: 1px solid var(--border-strong);
        background: var(--bg-surface-subtle);
        color: var(--text);
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
        font-size: 11.5px;
        font-weight: 600;
        white-space: nowrap;
      }
    `,
  ],
})
export class ShortcutsModalComponent {
  readonly open = input<boolean>(false);
  readonly close = output<void>();
  readonly copy = VIDEO_TRIMMER_CONTENT.shortcutsModal;

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.open()) {
      this.close.emit();
    }
  }
}
