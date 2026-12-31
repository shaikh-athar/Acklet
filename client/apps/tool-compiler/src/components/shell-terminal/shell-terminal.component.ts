// apps/tool-compiler/src/components/shell-terminal/shell-terminal.component.ts
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  effect,
  input,
  output,
  viewChild
} from '@angular/core';
import { CommonModule } from '@angular/common';
import type { Terminal } from '@xterm/xterm';
import type { FitAddon } from '@xterm/addon-fit';

@Component({
  selector: 'tc-shell-terminal',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div #termHost class="tc-xterm-host" aria-label="Interactive terminal"></div>`,
  styles: [`
    :host {
      display: flex;
      flex: 1 1 0%;
      min-height: 0;
      min-width: 0;
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: var(--tc-bg-panel);
    }

    .tc-xterm-host {
      flex: 1 1 0%;
      min-height: 0;
      min-width: 0;
      width: 100%;
      height: 100%;
      padding: 8px 10px;
      box-sizing: border-box;
      overflow: hidden;
    }

    :host ::ng-deep .xterm {
      height: 100%;
      width: 100%;
    }

    :host ::ng-deep .xterm-viewport {
      overflow-y: auto !important;
      scrollbar-width: none !important;
      -ms-overflow-style: none !important;
    }

    :host ::ng-deep .xterm-viewport::-webkit-scrollbar {
      display: none !important;
      width: 0 !important;
      height: 0 !important;
    }
  `]
})
export class ShellTerminalComponent implements AfterViewInit, OnDestroy {
  private readonly hostRef = viewChild.required<ElementRef<HTMLDivElement>>('termHost');

  readonly theme = input<'light' | 'dark'>('dark');
  readonly lineSubmit = output<string>();
  readonly interrupt = output<void>();
  readonly ready = output<void>();

  private term: Terminal | null = null;
  private fitAddon: FitAddon | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private destroyed = false;

  private lineBuffer = '';
  private cursorIndex = 0;
  private history: string[] = [];
  private historyIndex = 0;

  constructor() {
    effect(() => {
      const mode = this.theme();
      if (this.term) {
        this.term.options.theme = this.buildTheme(mode);
      }
    });
  }

  async ngAfterViewInit(): Promise<void> {
    if (typeof window === 'undefined') return;
    try {
      const [{ Terminal: XTerm }, { FitAddon: XFit }] = await Promise.all([
        import('@xterm/xterm'),
        import('@xterm/addon-fit')
      ]);
      if (this.destroyed) return;

      const term = new XTerm({
        cursorBlink: true,
        cursorStyle: 'bar',
        fontFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
        fontSize: 13,
        lineHeight: 1.45,
        scrollback: 2000,
        convertEol: true,
        theme: this.buildTheme(this.theme())
      });
      const fitAddon = new XFit();
      term.loadAddon(fitAddon);
      term.open(this.hostRef().nativeElement);

      this.term = term;
      this.fitAddon = fitAddon;

      term.onData((data) => this.handleInputData(data));

      this.resizeObserver = new ResizeObserver(() => {
        this.fit();
      });
      this.resizeObserver.observe(this.hostRef().nativeElement);

      this.fit();
      this.ready.emit();
    } catch {
      // Headless / test environment fallback without canvas
    }
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.term?.dispose();
    this.term = null;
    this.fitAddon = null;
  }

  fit(): void {
    if (!this.fitAddon || !this.term) return;
    const host = this.hostRef().nativeElement;
    if (host.clientWidth < 10 || host.clientHeight < 10) return;
    try {
      this.fitAddon.fit();
    } catch {
      // Safe no-op if hidden mid-transition
    }
  }

  focus(): void {
    this.term?.focus();
  }

  clear(): void {
    this.term?.clear();
    this.lineBuffer = '';
    this.cursorIndex = 0;
  }

  write(text: string): void {
    if (!this.term || !text) return;
    this.term.write(text);
  }

  writeln(text = ''): void {
    if (!this.term) return;
    this.term.writeln(text);
  }

  resetInputLine(): void {
    this.lineBuffer = '';
    this.cursorIndex = 0;
    this.historyIndex = this.history.length;
  }

  getMountedState(): boolean {
    return this.term !== null;
  }

  private handleInputData(data: string): void {
    if (!this.term) return;
    // Handle escape sequences (arrows, Home, End, Delete)
    if (data === '\x1b[D') {
      if (this.cursorIndex > 0) {
        this.cursorIndex -= 1;
        this.term.write('\x1b[D');
      }
      return;
    }
    if (data === '\x1b[C') {
      if (this.cursorIndex < this.lineBuffer.length) {
        this.cursorIndex += 1;
        this.term.write('\x1b[C');
      }
      return;
    }
    if (data === '\x1b[A') {
      if (this.history.length > 0 && this.historyIndex > 0) {
        this.historyIndex -= 1;
        this.replaceLine(this.history[this.historyIndex] ?? '');
      }
      return;
    }
    if (data === '\x1b[B') {
      if (this.historyIndex < this.history.length) {
        this.historyIndex += 1;
        this.replaceLine(
          this.historyIndex === this.history.length ? '' : (this.history[this.historyIndex] ?? '')
        );
      }
      return;
    }
    if (data === '\x1b[H' || data === '\x01') {
      if (this.cursorIndex > 0) {
        this.term.write(`\x1b[${this.cursorIndex}D`);
        this.cursorIndex = 0;
      }
      return;
    }
    if (data === '\x1b[F' || data === '\x05') {
      const rem = this.lineBuffer.length - this.cursorIndex;
      if (rem > 0) {
        this.term.write(`\x1b[${rem}C`);
        this.cursorIndex = this.lineBuffer.length;
      }
      return;
    }
    if (data === '\x1b[3~') {
      if (this.cursorIndex < this.lineBuffer.length) {
        const before = this.lineBuffer.slice(0, this.cursorIndex);
        const after = this.lineBuffer.slice(this.cursorIndex + 1);
        this.lineBuffer = before + after;
        this.term.write(after + ' ');
        this.term.write(`\x1b[${after.length + 1}D`);
      }
      return;
    }

    // Iterate over normal chars & pasted strings
    for (let i = 0; i < data.length; i += 1) {
      const ch = data[i];
      if (ch === '\x03') {
        // Ctrl+C -> interrupt active execution
        this.lineBuffer = '';
        this.cursorIndex = 0;
        this.term.write('^C\r\n');
        this.interrupt.emit();
        return;
      }
      if (ch === '\x0c') {
        // Ctrl+L -> clear screen
        this.term.clear();
        continue;
      }
      if (ch === '\r' || ch === '\n') {
        // Handle \r\n as single enter
        if (ch === '\r' && data[i + 1] === '\n') {
          i += 1;
        }
        const submitted = this.lineBuffer;
        this.term.write('\r\n');
        if (submitted.length > 0) {
          this.history.push(submitted);
          if (this.history.length > 50) this.history.shift();
        }
        this.historyIndex = this.history.length;
        this.lineBuffer = '';
        this.cursorIndex = 0;
        this.lineSubmit.emit(submitted);
        continue;
      }
      if (ch === '\x7f' || ch === '\b') {
        if (this.cursorIndex > 0) {
          const before = this.lineBuffer.slice(0, this.cursorIndex - 1);
          const after = this.lineBuffer.slice(this.cursorIndex);
          this.lineBuffer = before + after;
          this.cursorIndex -= 1;
          this.term.write('\b' + after + ' ');
          this.term.write(`\x1b[${after.length + 1}D`);
        }
        continue;
      }
      if (ch >= ' ') {
        const before = this.lineBuffer.slice(0, this.cursorIndex);
        const after = this.lineBuffer.slice(this.cursorIndex);
        this.lineBuffer = before + ch + after;
        this.cursorIndex += 1;
        this.term.write(ch + after);
        if (after.length > 0) {
          this.term.write(`\x1b[${after.length}D`);
        }
      }
    }
  }

  private replaceLine(next: string): void {
    if (!this.term) return;
    if (this.cursorIndex > 0) {
      this.term.write(`\x1b[${this.cursorIndex}D`);
    }
    if (this.lineBuffer.length > 0) {
      this.term.write(' '.repeat(this.lineBuffer.length));
      this.term.write(`\x1b[${this.lineBuffer.length}D`);
    }
    this.lineBuffer = next;
    this.cursorIndex = next.length;
    if (next.length > 0) {
      this.term.write(next);
    }
  }

  private buildTheme(mode: 'light' | 'dark') {
    if (mode === 'light') {
      return {
        background: '#ffffff',
        foreground: '#0f172a',
        cursor: '#1d4ed8',
        cursorAccent: '#ffffff',
        selectionBackground: 'rgba(29, 78, 216, 0.2)',
        black: '#0f172a',
        red: '#dc2626',
        green: '#15803d',
        yellow: '#a16207',
        blue: '#1d4ed8',
        magenta: '#7e22ce',
        cyan: '#0e7490',
        white: '#f1f5f9',
        brightBlack: '#475569'
      };
    }
    return {
      background: '#0f141e',
      foreground: '#e2e8f0',
      cursor: '#60a5fa',
      cursorAccent: '#0f141e',
      selectionBackground: 'rgba(59, 130, 246, 0.3)',
      black: '#0f172a',
      red: '#f87171',
      green: '#4ade80',
      yellow: '#facc15',
      blue: '#60a5fa',
      magenta: '#c084fc',
      cyan: '#22d3ee',
      white: '#f8fafc',
      brightBlack: '#64748b'
    };
  }
}
