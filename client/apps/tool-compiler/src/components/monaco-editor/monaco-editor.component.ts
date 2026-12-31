// apps/tool-compiler/src/components/monaco-editor/monaco-editor.component.ts
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild
} from '@angular/core';
import { CommonModule } from '@angular/common';
import type * as Monaco from 'monaco-editor';
import { ToolI18nService } from '@acklet/tool-shell';
import { MonacoLoaderService, MonacoNamespace } from '../../services/monaco-loader.service';
import { IndentSize } from '../../models/compiler.models';
import { trCompiler } from '../../config/compiler-i18n.util';

@Component({
  selector: 'tc-monaco-editor',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="tc-monaco-wrap">
      @if (loading()) {
        <div class="tc-monaco-status" role="status" aria-live="polite">
          <span class="tc-spinner" aria-hidden="true"></span>
          <span>{{ tr('editorLoading', 'Loading editor…') }}</span>
        </div>
      }
      @if (loadError(); as err) {
        <div class="tc-monaco-error" role="alert">
          <p class="tc-monaco-error-title">{{ tr('editorFailed', 'Editor failed to load') }}</p>
          <p class="tc-monaco-error-msg">{{ err }}</p>
          <textarea
            class="tc-monaco-fallback notranslate"
            translate="no"
            dir="ltr"
            [value]="value()"
            [readOnly]="readOnly()"
            (input)="onFallbackInput($event)"
            aria-label="Fallback code editor"
            spellcheck="false"
          ></textarea>
        </div>
      }
      <div #host class="tc-monaco-host notranslate" translate="no" dir="ltr" [class.is-hidden]="!!loadError()"></div>
    </div>
  `,
  styles: [`
    :host {
      display: flex;
      flex: 1 1 0%;
      min-height: 0;
      min-width: 0;
      width: 100%;
    }

    .tc-monaco-wrap {
      position: relative;
      display: flex;
      flex: 1 1 0%;
      min-height: 0;
      min-width: 0;
      width: 100%;
      background: var(--tc-bg-panel);
    }

    .tc-monaco-host {
      flex: 1 1 0%;
      min-height: 0;
      min-width: 0;
      width: 100%;
      direction: ltr;
      text-align: left;
    }

    .tc-monaco-host.is-hidden {
      display: none;
    }

    :host ::ng-deep .monaco-editor .scrollbar,
    :host ::ng-deep .monaco-editor .decorationsOverviewRuler {
      display: none !important;
      opacity: 0 !important;
      pointer-events: none !important;
    }

    :host ::ng-deep .monaco-editor .glyph-margin,
    :host ::ng-deep .monaco-editor .line-numbers {
      cursor: pointer;
    }

    /* Active Debug executing line (works in both standalone and tools-hub host) */
    :host ::ng-deep .monaco-editor .view-overlays .tc-trace-line {
      background: rgba(59, 130, 246, 0.22) !important;
      box-shadow: inset 3px 0 0 #3b82f6 !important;
    }

    :host ::ng-deep .monaco-editor.vs .view-overlays .tc-trace-line {
      background: rgba(29, 78, 216, 0.14) !important;
      box-shadow: inset 3px 0 0 #1d4ed8 !important;
    }

    :host ::ng-deep .monaco-editor .glyph-margin-widgets .tc-trace-line-glyph,
    :host ::ng-deep .monaco-editor .tc-trace-line-glyph {
      position: relative;
      display: flex !important;
      align-items: center;
      justify-content: center;
    }

    :host ::ng-deep .monaco-editor .tc-trace-line-glyph::after {
      content: '';
      position: absolute;
      left: 50%;
      top: 50%;
      transform: translate(-42%, -50%);
      width: 0;
      height: 0;
      border-top: 5px solid transparent;
      border-bottom: 5px solid transparent;
      border-left: 8px solid #3b82f6;
      filter: drop-shadow(0 0 2px rgba(59, 130, 246, 0.45));
    }

    :host ::ng-deep .monaco-editor.vs .tc-trace-line-glyph::after {
      border-left-color: #1d4ed8;
    }

    /* Breakpoint dot in gutter */
    :host ::ng-deep .monaco-editor .tc-bp-glyph {
      position: relative;
    }

    :host ::ng-deep .monaco-editor .tc-bp-glyph::before {
      content: '';
      position: absolute;
      left: 50%;
      top: 50%;
      transform: translate(-50%, -50%);
      width: 10px;
      height: 10px;
      border-radius: 50%;
      background: #ef4444;
      box-shadow: 0 0 0 2px rgba(239, 68, 68, 0.25);
    }

    :host ::ng-deep .monaco-editor.vs .tc-bp-glyph::before {
      background: #dc2626;
      box-shadow: 0 0 0 2px rgba(220, 38, 38, 0.2);
    }

    /* Combined breakpoint + active executing arrow */
    :host ::ng-deep .monaco-editor .tc-trace-bp-glyph {
      position: relative;
    }

    :host ::ng-deep .monaco-editor .tc-trace-bp-glyph::before {
      content: '';
      position: absolute;
      left: 50%;
      top: 50%;
      transform: translate(-50%, -50%);
      width: 12px;
      height: 12px;
      border-radius: 50%;
      background: #ef4444;
      box-shadow: 0 0 0 2px #3b82f6;
    }

    :host ::ng-deep .monaco-editor .tc-trace-bp-glyph::after {
      content: '';
      position: absolute;
      left: 50%;
      top: 50%;
      transform: translate(-36%, -50%);
      width: 0;
      height: 0;
      border-top: 3px solid transparent;
      border-bottom: 3px solid transparent;
      border-left: 5px solid #ffffff;
    }

    /* Runtime/compile error line decoration */
    :host ::ng-deep .monaco-editor .view-overlays .tc-error-line {
      background: var(--tc-error-line-bg, rgba(239, 68, 68, 0.18)) !important;
    }

    :host ::ng-deep .monaco-editor .tc-error-line-glyph {
      background: var(--tc-error-glyph, #ef4444);
      border-radius: 50%;
      width: 8px !important;
      height: 8px !important;
      margin-left: 5px;
      margin-top: 6px;
    }

    .tc-monaco-status {
      position: absolute;
      inset: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 10px;
      font-size: 13px;
      color: var(--tc-text-muted);
      background: var(--tc-bg-panel);
      z-index: 2;
      pointer-events: none;
    }

    .tc-spinner {
      width: 16px;
      height: 16px;
      border-radius: 50%;
      border: 2px solid var(--tc-border-strong);
      border-top-color: var(--tc-accent);
      animation: tcSpin 0.8s linear infinite;
    }

    .tc-monaco-error {
      display: flex;
      flex-direction: column;
      flex: 1 1 0%;
      min-height: 0;
      padding: 12px;
      gap: 8px;
    }

    .tc-monaco-error-title {
      margin: 0;
      font-size: 13px;
      font-weight: 600;
      color: var(--tc-error-glyph);
    }

    .tc-monaco-error-msg {
      margin: 0;
      font-size: 12px;
      color: var(--tc-text-muted);
    }

    .tc-monaco-fallback {
      flex: 1 1 0%;
      width: 100%;
      min-height: 0;
      resize: none;
      border: 1px solid var(--tc-border);
      border-radius: 8px;
      padding: 12px;
      background: var(--tc-bg-panel);
      color: var(--tc-text);
      font-family: var(--tc-mono);
      font-size: 14px;
      line-height: 1.5;
    }

    @keyframes tcSpin {
      to { transform: rotate(360deg); }
    }
  `]
})
export class MonacoEditorComponent implements AfterViewInit, OnDestroy {
  private readonly monacoLoader = inject(MonacoLoaderService);
  private readonly i18n = inject(ToolI18nService, { optional: true });
  private readonly hostRef = viewChild.required<ElementRef<HTMLDivElement>>('host');

  tr(key: string, fallback: string): string {
    return trCompiler(this.i18n, key, fallback);
  }

  readonly value = input<string>('');
  readonly language = input<string>('python');
  readonly theme = input<'light' | 'dark'>('dark');
  readonly autocomplete = input<boolean>(true);
  readonly indentSize = input<IndentSize>(4);
  readonly wordWrap = input<boolean>(false);
  readonly fontSize = input<number>(14);
  readonly readOnly = input<boolean>(false);
  readonly errorLine = input<number | null>(null);
  readonly highlightLine = input<number | null>(null);
  readonly breakpoints = input<ReadonlyArray<number>>([]);
  readonly ariaLabel = input<string>('Code editor');

  readonly valueChange = output<string>();
  readonly runShortcut = output<void>();
  readonly formatShortcut = output<void>();
  readonly cursorChange = output<{ line: number; column: number }>();
  readonly breakpointToggle = output<number>();

  readonly loading = signal<boolean>(true);
  readonly loadError = signal<string | null>(null);

  private monaco: MonacoNamespace | null = null;
  private editor: Monaco.editor.IStandaloneCodeEditor | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private decorationsCollection: Monaco.editor.IEditorDecorationsCollection | null = null;
  private suppressEmit = false;
  private lastEmittedValue: string | null = null;
  private destroyed = false;

  constructor() {
    effect(() => {
      const nextValue = this.value();
      if (!this.editor) return;
      if (nextValue === this.lastEmittedValue) return;
      this.lastEmittedValue = nextValue;
      if (this.editor.getValue() !== nextValue) {
        this.suppressEmit = true;
        this.editor.setValue(nextValue);
        this.suppressEmit = false;
      }
    });

    effect(() => {
      const lang = this.language();
      const model = this.editor?.getModel();
      if (this.monaco && model) {
        this.monaco.editor.setModelLanguage(model, lang);
      }
    });

    effect(() => {
      const mode = this.theme();
      if (this.monaco) {
        this.monaco.editor.setTheme(this.monacoLoader.getThemeName(mode));
      }
    });

    effect(() => {
      const enabled = this.autocomplete();
      const tabSize = this.indentSize();
      const wrap = this.wordWrap();
      const size = this.fontSize();
      const ro = this.readOnly();
      if (!this.editor) return;
      this.editor.updateOptions({
        readOnly: ro,
        fontSize: size,
        tabSize,
        insertSpaces: true,
        wordWrap: wrap ? 'on' : 'off',
        quickSuggestions: enabled
          ? { other: true, comments: false, strings: false }
          : false,
        suggestOnTriggerCharacters: enabled,
        acceptSuggestionOnEnter: enabled ? 'on' : 'off',
        parameterHints: { enabled },
        wordBasedSuggestions: enabled ? 'currentDocument' : 'off'
      });
      this.editor.getModel()?.updateOptions({ tabSize, insertSpaces: true });
    });

    effect(() => {
      const errLine = this.errorLine();
      const stepLine = this.highlightLine();
      const bps = this.breakpoints();
      this.applyLineDecorations(errLine, stepLine, bps);
    });
  }

  async ngAfterViewInit(): Promise<void> {
    try {
      const monaco = await this.monacoLoader.load();
      if (this.destroyed) return;
      this.monaco = monaco;

      const hostEl = this.hostRef().nativeElement;
      const editor = monaco.editor.create(hostEl, {
        value: this.value(),
        language: this.language(),
        theme: this.monacoLoader.getThemeName(this.theme()),
        automaticLayout: false,
        largeFileOptimizations: true,
        ariaLabel: this.ariaLabel(),
        fontFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
        fontSize: this.fontSize(),
        fontLigatures: true,
        lineNumbers: 'on',
        minimap: { enabled: false },
        scrollBeyondLastLine: false,
        folding: true,
        matchBrackets: 'always',
        bracketPairColorization: { enabled: true },
        multiCursorModifier: 'alt',
        find: { addExtraSpaceOnTop: false, seedSearchStringFromSelection: 'selection' },
        tabSize: this.indentSize(),
        insertSpaces: true,
        wordWrap: this.wordWrap() ? 'on' : 'off',
        readOnly: this.readOnly(),
        glyphMargin: true,
        padding: { top: 12, bottom: 12 },
        quickSuggestions: this.autocomplete()
          ? { other: true, comments: false, strings: false }
          : false,
        suggestOnTriggerCharacters: this.autocomplete(),
        parameterHints: { enabled: this.autocomplete() },
        wordBasedSuggestions: this.autocomplete() ? 'currentDocument' : 'off',
        smoothScrolling: true,
        renderLineHighlight: 'line',
        overviewRulerLanes: 0,
        overviewRulerBorder: false,
        hideCursorInOverviewRuler: true,
        scrollbar: {
          vertical: 'hidden',
          horizontal: 'hidden',
          verticalScrollbarSize: 0,
          horizontalScrollbarSize: 0,
          useShadows: false,
          alwaysConsumeMouseWheel: false
        }
      });

      this.editor = editor;
      this.lastEmittedValue = this.value();
      this.decorationsCollection = editor.createDecorationsCollection([]);

      editor.onDidChangeModelContent(() => {
        if (this.suppressEmit) return;
        const nextVal = editor.getValue();
        this.lastEmittedValue = nextVal;
        this.valueChange.emit(nextVal);
      });

      editor.onDidChangeCursorPosition((e) => {
        this.cursorChange.emit({
          line: e.position.lineNumber,
          column: e.position.column
        });
      });

      editor.onMouseDown((e) => {
        const type = e.target.type;
        if (
          (type === monaco.editor.MouseTargetType.GUTTER_GLYPH_MARGIN ||
            type === monaco.editor.MouseTargetType.GUTTER_LINE_NUMBERS) &&
          e.target.position?.lineNumber
        ) {
          this.breakpointToggle.emit(e.target.position.lineNumber);
        }
      });

      // Ctrl/Cmd + Enter => Run
      editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
        this.runShortcut.emit();
      });

      // Ctrl/Cmd + Shift + F => Format code
      editor.addCommand(
        monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.KeyF,
        () => {
          this.formatShortcut.emit();
        }
      );

      this.resizeObserver = new ResizeObserver(() => {
        this.editor?.layout();
      });
      this.resizeObserver.observe(hostEl);

      if (this.errorLine() || this.highlightLine() || this.breakpoints().length > 0) {
        this.applyLineDecorations(this.errorLine(), this.highlightLine(), this.breakpoints());
      }

      this.loading.set(false);
    } catch (err) {
      if (this.destroyed) return;
      this.loading.set(false);
      this.loadError.set(
        err instanceof Error ? err.message : 'Unable to initialize Monaco Editor assets.'
      );
    }
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.decorationsCollection?.clear();
    this.decorationsCollection = null;
    this.editor?.dispose();
    this.editor = null;
  }

  focus(): void {
    this.editor?.focus();
  }

  layout(): void {
    this.editor?.layout();
  }

  onFallbackInput(event: Event): void {
    const target = event.target as HTMLTextAreaElement;
    this.valueChange.emit(target.value);
  }

  private applyLineDecorations(
    errorLine: number | null,
    highlightLine: number | null,
    breakpoints: ReadonlyArray<number> = []
  ): void {
    if (!this.monaco || !this.editor || !this.decorationsCollection) return;
    const model = this.editor.getModel();
    const maxLines = model ? model.getLineCount() : Number.MAX_SAFE_INTEGER;
    const decorations: Monaco.editor.IModelDeltaDecoration[] = [];

    const validBps = new Set(
      breakpoints.filter((ln) => Number.isInteger(ln) && ln >= 1 && ln <= maxLines)
    );
    const clampedStep =
      highlightLine && highlightLine >= 1 ? Math.min(highlightLine, maxLines) : null;

    if (clampedStep !== null) {
      const hasBp = validBps.has(clampedStep);
      decorations.push({
        range: new this.monaco.Range(clampedStep, 1, clampedStep, 1),
        options: {
          isWholeLine: true,
          className: 'tc-trace-line',
          glyphMarginClassName: hasBp ? 'tc-trace-bp-glyph' : 'tc-trace-line-glyph',
          glyphMarginHoverMessage: hasBp
            ? { value: `Breakpoint · Executing line ${clampedStep}` }
            : { value: `Executing line ${clampedStep}` }
        }
      });
      this.editor.revealLineInCenterIfOutsideViewport(clampedStep);
    }

    for (const bpLine of validBps) {
      if (bpLine === clampedStep) continue;
      decorations.push({
        range: new this.monaco.Range(bpLine, 1, bpLine, 1),
        options: {
          isWholeLine: false,
          glyphMarginClassName: 'tc-bp-glyph',
          glyphMarginHoverMessage: { value: `Breakpoint on line ${bpLine} (click to remove)` }
        }
      });
    }

    if (errorLine && errorLine >= 1) {
      const clampedErr = Math.min(errorLine, maxLines);
      decorations.push({
        range: new this.monaco.Range(clampedErr, 1, clampedErr, 1),
        options: {
          isWholeLine: true,
          className: 'tc-error-line',
          glyphMarginClassName: validBps.has(clampedErr)
            ? 'tc-bp-glyph'
            : 'tc-error-line-glyph'
        }
      });
      if (clampedStep === null) {
        this.editor.revealLineInCenterIfOutsideViewport(clampedErr);
      }
    }

    this.decorationsCollection.set(decorations);
  }
}
