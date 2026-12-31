// apps/tool-compiler/src/components/compiler-menu/compiler-menu.component.ts
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  inject,
  input,
  output,
  viewChild
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { ToolI18nService, TsIconComponent, TsTooltipDirective, createAnimatedDisclosure } from '@acklet/tool-shell';
import { IndentSize } from '../../models/compiler.models';
import { trCompiler } from '../../config/compiler-i18n.util';

@Component({
  selector: 'tc-compiler-menu',
  standalone: true,
  imports: [CommonModule, TsIconComponent, TsTooltipDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="tc-menu-anchor">
      <button
        #triggerBtn
        type="button"
        class="tc-icon-btn"
        (click)="toggle()"
        [attr.aria-expanded]="disclosure.open()"
        aria-haspopup="menu"
        [attr.aria-label]="tr('settingsMore', 'Settings & more')"
        [tsTooltip]="tr('settingsMore', 'Settings & more')"
        tooltipPosition="bottom"
      >
        <ts-icon name="ellipsis-vertical" [size]="17" />
      </button>

      @if (disclosure.rendered()) {
        <div
          class="tc-menu-panel"
          [class.is-closing]="disclosure.closing()"
          role="menu"
          [attr.aria-label]="tr('settingsMore', 'Settings & more')"
          (click)="$event.stopPropagation()"
        >
          <div class="tc-menu-section-label">{{ tr('menuEditor', 'Editor') }}</div>

          <button
            type="button"
            class="tc-menu-item"
            role="menuitemcheckbox"
            [attr.aria-checked]="autocomplete()"
            (click)="autocompleteToggle.emit()"
          >
            <span class="tc-menu-item-left">
              <ts-icon name="sparkles" [size]="15" />
              <span>{{ tr('autocomplete', 'Autocomplete') }}</span>
            </span>
            <span class="tc-switch" [class.is-on]="autocomplete()" aria-hidden="true">
              <span class="tc-switch-thumb"></span>
            </span>
          </button>

          <div class="tc-menu-item tc-menu-item-static" role="none">
            <span class="tc-menu-item-left">
              <ts-icon name="code" [size]="15" />
              <span>{{ tr('indent', 'Indent') }}</span>
            </span>
            <div class="tc-indent-seg" role="group" [attr.aria-label]="tr('indent', 'Indent')">
              <button
                type="button"
                class="tc-seg-btn"
                [class.is-active]="indentSize() === 2"
                [attr.aria-pressed]="indentSize() === 2"
                aria-label="Indent 2 spaces"
                (click)="indentChange.emit(2)"
              >2</button>
              <button
                type="button"
                class="tc-seg-btn"
                [class.is-active]="indentSize() === 4"
                [attr.aria-pressed]="indentSize() === 4"
                aria-label="Indent 4 spaces"
                (click)="indentChange.emit(4)"
              >4</button>
            </div>
          </div>

          <button type="button" class="tc-menu-item" role="menuitem" (click)="trigger(formatClick)">
            <span class="tc-menu-item-left">
              <ts-icon name="file-code" [size]="15" />
              <span>{{ tr('formatCode', 'Format code') }}</span>
            </span>
            <kbd class="tc-kbd">{{ formatShortcutLabel }}</kbd>
          </button>

          <button type="button" class="tc-menu-item" role="menuitem" (click)="trigger(restoreClick)">
            <span class="tc-menu-item-left">
              <ts-icon name="rotate-ccw" [size]="15" />
              <span>{{ tr('restoreCode', 'Restore code') }}</span>
            </span>
            @if (versionCount() > 0) {
              <span class="tc-menu-hint">{{ versionCount() }}</span>
            }
          </button>

          <button type="button" class="tc-menu-item" role="menuitem" (click)="trigger(fullscreenToggle)">
            <span class="tc-menu-item-left">
              <ts-icon [name]="fullscreen() ? 'minimize-2' : 'maximize-2'" [size]="15" />
              <span>{{ fullscreen() ? tr('exitFullscreen', 'Exit full screen') : tr('fullscreen', 'Full screen') }}</span>
            </span>
            <kbd class="tc-kbd">F11</kbd>
          </button>

          <div class="tc-menu-sep" role="separator"></div>
          <div class="tc-menu-section-label">{{ tr('menuProject', 'Project') }}</div>

          <button type="button" class="tc-menu-item" role="menuitem" (click)="trigger(mySnippetsClick)">
            <span class="tc-menu-item-left">
              <ts-icon name="code" [size]="15" />
              <span>{{ tr('mySnippets', 'My snippets') }}</span>
            </span>
          </button>

          <button type="button" class="tc-menu-item" role="menuitem" (click)="trigger(packagesClick)">
            <span class="tc-menu-item-left">
              <ts-icon name="boxes" [size]="15" />
              <span>{{ tr('packages', 'Packages') }}</span>
            </span>
          </button>

          <button type="button" class="tc-menu-item" role="menuitem" (click)="trigger(downloadFileClick)">
            <span class="tc-menu-item-left">
              <ts-icon name="download" [size]="15" />
              <span>{{ tr('downloadCurrentFile', 'Download current file') }}</span>
            </span>
          </button>

          <button type="button" class="tc-menu-item" role="menuitem" (click)="trigger(downloadZipClick)">
            <span class="tc-menu-item-left">
              <ts-icon name="folder-archive" [size]="15" />
              <span>{{ tr('downloadZip', 'Download project (.zip)') }}</span>
            </span>
          </button>
        </div>
      }
    </div>
  `,
  styles: [`
    .tc-menu-anchor {
      position: relative;
      display: inline-flex;
      align-items: center;
    }

    .tc-icon-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 32px;
      height: 32px;
      border-radius: 7px;
      border: 1px solid transparent;
      background: transparent;
      color: var(--tc-text-muted);
      cursor: pointer;
      transition: background 120ms ease, color 120ms ease, border-color 120ms ease;
    }

    .tc-icon-btn:hover {
      background: var(--tc-bg-hover);
      color: var(--tc-text);
    }

    .tc-menu-panel {
      position: absolute;
      top: calc(100% + 6px);
      inset-inline-end: 0;
      z-index: 60;
      width: 248px;
      padding: 6px;
      border-radius: 12px;
      background: var(--tc-bg-chrome);
      border: 1px solid var(--tc-border-strong);
      box-shadow: 0 14px 36px rgba(0, 0, 0, 0.28);
      display: flex;
      flex-direction: column;
      gap: 2px;
      transform-origin: top right;
      animation: tcMenuIn 160ms cubic-bezier(0.2, 0.8, 0.2, 1) forwards;
    }

    .tc-menu-panel.is-closing {
      pointer-events: none;
      animation: tcMenuOut 140ms cubic-bezier(0.4, 0, 1, 1) forwards;
    }

    @keyframes tcMenuIn {
      from {
        opacity: 0;
        transform: translateY(-6px) scale(0.96);
      }
      to {
        opacity: 1;
        transform: translateY(0) scale(1);
      }
    }

    @keyframes tcMenuOut {
      from {
        opacity: 1;
        transform: translateY(0) scale(1);
      }
      to {
        opacity: 0;
        transform: translateY(-5px) scale(0.96);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .tc-menu-panel,
      .tc-menu-panel.is-closing {
        animation-duration: 70ms;
      }
    }

    .tc-menu-section-label {
      padding: 6px 10px 4px;
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      color: var(--tc-text-muted);
    }

    .tc-menu-sep {
      height: 1px;
      margin: 4px 6px;
      background: var(--tc-border);
    }

    .tc-menu-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      width: 100%;
      padding: 7px 10px;
      border: none;
      border-radius: 7px;
      background: transparent;
      color: var(--tc-text);
      font-family: inherit;
      font-size: 13px;
      font-weight: 500;
      text-align: left;
      cursor: pointer;
      transition: background 100ms ease;
    }

    .tc-menu-item:not(.tc-menu-item-static):hover {
      background: var(--tc-bg-hover);
    }

    .tc-icon-btn:focus-visible,
    .tc-menu-item:focus-visible,
    .tc-seg-btn:focus-visible {
      outline: 2px solid var(--tc-accent);
      outline-offset: -1px;
    }

    .tc-menu-item-static {
      cursor: default;
    }

    .tc-menu-item-left {
      display: inline-flex;
      align-items: center;
      gap: 9px;
      min-width: 0;
    }

    .tc-menu-hint {
      font-size: 10.5px;
      font-weight: 600;
      padding: 1px 6px;
      border-radius: 999px;
      background: var(--tc-bg-subtle);
      color: var(--tc-text-muted);
    }

    .tc-kbd {
      font-family: var(--tc-mono);
      font-size: 10.5px;
      padding: 1px 5px;
      border-radius: 4px;
      border: 1px solid var(--tc-border);
      color: var(--tc-text-muted);
      background: var(--tc-bg-panel);
    }

    .tc-switch {
      position: relative;
      width: 30px;
      height: 17px;
      border-radius: 999px;
      background: var(--tc-border-strong);
      padding: 2px;
      flex-shrink: 0;
      transition: background 140ms ease;
    }

    .tc-switch.is-on {
      background: var(--tc-accent);
    }

    .tc-switch-thumb {
      display: block;
      width: 13px;
      height: 13px;
      border-radius: 50%;
      background: #ffffff;
      transition: transform 140ms ease;
    }

    .tc-switch.is-on .tc-switch-thumb {
      transform: translateX(13px);
    }

    .tc-indent-seg {
      display: inline-flex;
      padding: 2px;
      border-radius: 6px;
      background: var(--tc-bg-panel);
      border: 1px solid var(--tc-border);
      gap: 2px;
    }

    .tc-seg-btn {
      min-width: 24px;
      height: 20px;
      border: none;
      border-radius: 4px;
      background: transparent;
      color: var(--tc-text-muted);
      font-family: var(--tc-mono);
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
    }

    .tc-seg-btn.is-active {
      background: var(--tc-accent);
      color: #ffffff;
    }
  `]
})
export class CompilerMenuComponent implements OnDestroy {
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly i18n = inject(ToolI18nService, { optional: true });
  private readonly triggerBtnRef = viewChild<ElementRef<HTMLButtonElement>>('triggerBtn');

  tr(key: string, fallback: string): string {
    return trCompiler(this.i18n, key, fallback);
  }

  readonly autocomplete = input<boolean>(true);
  readonly indentSize = input<IndentSize>(4);
  readonly fullscreen = input<boolean>(false);
  readonly versionCount = input<number>(0);

  readonly isMac =
    typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent || '');
  readonly formatShortcutLabel = this.isMac ? '⇧⌘F' : 'Ctrl+Shift+F';

  readonly autocompleteToggle = output<void>();
  readonly indentChange = output<IndentSize>();
  readonly formatClick = output<void>();
  readonly restoreClick = output<void>();
  readonly fullscreenToggle = output<void>();
  readonly mySnippetsClick = output<void>();
  readonly packagesClick = output<void>();
  readonly downloadFileClick = output<void>();
  readonly downloadZipClick = output<void>();
  readonly contactClick = output<void>();

  readonly disclosure = createAnimatedDisclosure(150);

  ngOnDestroy(): void {
    this.disclosure.destroy();
  }

  toggle(): void {
    this.disclosure.toggle();
  }

  close(): void {
    this.disclosure.close();
  }

  trigger(emitter: { emit: () => void }): void {
    this.disclosure.close();
    emitter.emit();
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.disclosure.open()) return;
    if (!this.host.nativeElement.contains(event.target as Node)) {
      this.disclosure.close();
    }
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.disclosure.open()) {
      this.disclosure.close();
      this.triggerBtnRef()?.nativeElement.focus();
    }
  }
}
