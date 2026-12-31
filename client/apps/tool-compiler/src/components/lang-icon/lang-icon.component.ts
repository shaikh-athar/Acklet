// apps/tool-compiler/src/components/lang-icon/lang-icon.component.ts
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { LanguageId } from '../../models/compiler.models';

const LANGUAGE_PNG_ASSETS: Partial<Record<LanguageId, string>> = {
  python: '/assets/icons/languages/python.png',
  java: '/assets/icons/languages/java.png',
  c: '/assets/icons/languages/c.png',
  cpp: '/assets/icons/languages/cpp.png',
  typescript: '/assets/icons/languages/typescript.png',
  go: '/assets/icons/languages/go.png',
  r: '/assets/icons/languages/r.png',
  kotlin: '/assets/icons/languages/kotlin.png',
  rust: '/assets/icons/languages/rust.png',
  sql: '/assets/icons/languages/sql.png',
  html: '/assets/icons/languages/html.png',
  nodejs: '/assets/icons/languages/nodejs.png',
  express: '/assets/icons/languages/express.png',
  springboot: '/assets/icons/languages/springboot.png',
  flask: '/assets/icons/languages/flask.png',
  fastapi: '/assets/icons/languages/fastapi.png',
  csharp: '/assets/icons/languages/csharp.png',
  php: '/assets/icons/languages/php.png',
  ruby: '/assets/icons/languages/ruby.png',
  postgresql: '/assets/icons/languages/postgresql.png',
  mongodb: '/assets/icons/languages/mongodb.png',
  mysql: '/assets/icons/languages/mysql.png',
};

const MONOCHROME_DARK_INVERT = new Set<LanguageId>(['go', 'r', 'rust', 'express', 'flask']);

/**
 * Offline language logo icons backed by local PNG assets under `/assets/icons/languages/`
 * with dark-mode inversion for monochrome black marks and inline SVG fallback for JavaScript.
 */
@Component({
  selector: 'tc-lang-icon',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (assetSrc(); as src) {
      <img
        class="tc-lang-img"
        [class.is-mono-dark-invert]="invertInDark()"
        [src]="src"
        [attr.width]="size()"
        [attr.height]="size()"
        alt=""
        aria-hidden="true"
        draggable="false"
      />
    } @else {
      <svg
        class="tc-lang-svg"
        [attr.width]="size()"
        [attr.height]="size()"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
      >
        @if (lang() === 'javascript') {
          <rect x="2" y="2" width="20" height="20" rx="3.5" fill="#F7DF1E"/>
          <path d="M13.5 16.7c.35.58.8 1.01 1.6 1.01.67 0 1.1-.33 1.1-.8 0-.55-.44-.75-1.18-1.08l-.4-.17c-1.17-.5-1.94-1.12-1.94-2.44 0-1.22.93-2.14 2.38-2.14 1.03 0 1.77.36 2.3 1.3l-1.26.8c-.28-.5-.58-.7-1.04-.7-.48 0-.78.3-.78.7 0 .49.3.69 1 .99l.4.17c1.37.59 2.15 1.19 2.15 2.54 0 1.46-1.15 2.26-2.69 2.26-1.5 0-2.48-.72-2.95-1.66l1.31-.78zm-5.4.13c.25.44.48.82 1.02.82.52 0 .85-.2.85-1V11.2h1.59v5.48c0 1.66-.97 2.42-2.39 2.42-1.28 0-2.02-.66-2.4-1.46l1.33-.81z" fill="#18181B"/>
        } @else if (lang() === 'nodejs') {
          <rect x="2" y="2" width="20" height="20" rx="4" fill="#16A34A"/>
          <path d="M12 6.5l4.8 2.8v5.4L12 17.5l-4.8-2.8V9.3L12 6.5z" stroke="#FFFFFF" stroke-width="1.8" stroke-linejoin="round"/>
        } @else if (lang() === 'bash') {
          <rect x="2" y="2" width="20" height="20" rx="4" fill="#334155"/>
          <path d="M7.5 8.5L11 12l-3.5 3.5M12.5 15.5h4" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
        } @else if (lang() === 'ruby') {
          <rect x="2" y="2" width="20" height="20" rx="4" fill="#CC342D"/>
          <path d="M7.8 8.2h8.4l2.3 3.3L12 17.8 5.5 11.5l2.3-3.3z" fill="#FFFFFF" fill-opacity="0.92"/>
          <path d="M7.8 8.2L10 11.5h4l2.2-3.3M5.5 11.5h13M10 11.5L12 17.8l2-6.3" stroke="#CC342D" stroke-width="1" stroke-linejoin="round" fill="none"/>
        } @else if (lang() === 'php') {
          <rect x="2" y="2" width="20" height="20" rx="4" fill="#777BB4"/>
          <text x="12" y="15" text-anchor="middle" fill="#FFFFFF" font-family="system-ui, sans-serif" font-size="7.8" font-weight="800" letter-spacing="-0.2">PHP</text>
        } @else if (lang() === 'csharp') {
          <rect x="2" y="2" width="20" height="20" rx="4" fill="#68217A"/>
          <text x="12" y="15.3" text-anchor="middle" fill="#FFFFFF" font-family="system-ui, sans-serif" font-size="9.5" font-weight="800">C#</text>
        } @else if (lang() === 'express') {
          <rect x="2" y="2" width="20" height="20" rx="4" fill="#18181B"/>
          <text x="12" y="15.2" text-anchor="middle" fill="#FFFFFF" font-family="system-ui, sans-serif" font-size="9.5" font-weight="700">ex</text>
        } @else if (lang() === 'flask') {
          <rect x="2" y="2" width="20" height="20" rx="4" fill="#0F172A"/>
          <path d="M9.5 6.5h5M10.5 6.5v3.5l-3.3 5.7c-.4.7.1 1.6.9 1.6h7.8c.8 0 1.3-.9.9-1.6L13.5 10V6.5" stroke="#FFFFFF" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
        } @else if (lang() === 'fastapi') {
          <rect x="2" y="2" width="20" height="20" rx="4" fill="#009688"/>
          <path d="M13 5.8L7.8 13h3.6L11 18.2 16.2 11h-3.6L13 5.8z" fill="#FFFFFF"/>
        } @else if (lang() === 'springboot') {
          <rect x="2" y="2" width="20" height="20" rx="4" fill="#6DB33F"/>
          <path d="M12 6.2c3.2 0 5.8 2.6 5.8 5.8S15.2 17.8 12 17.8 6.2 15.2 6.2 12c0-2.1 1.1-3.9 2.8-5" stroke="#FFFFFF" stroke-width="1.8" stroke-linecap="round" fill="none"/>
          <circle cx="12" cy="12" r="1.4" fill="#FFFFFF"/>
        } @else if (lang() === 'postgresql') {
          <rect x="2" y="2" width="20" height="20" rx="4" fill="#336791"/>
          <text x="12" y="15.1" text-anchor="middle" fill="#FFFFFF" font-family="system-ui, sans-serif" font-size="8.4" font-weight="800">PG</text>
        } @else if (lang() === 'mysql') {
          <rect x="2" y="2" width="20" height="20" rx="4" fill="#00758F"/>
          <text x="12" y="15" text-anchor="middle" fill="#FFFFFF" font-family="system-ui, sans-serif" font-size="7.2" font-weight="800">SQL</text>
        } @else if (lang() === 'mongodb') {
          <rect x="2" y="2" width="20" height="20" rx="4" fill="#13AA52"/>
          <path d="M12 5.6c1.9 2.6 3.5 5 3.5 7.4 0 2.5-1.5 4.4-3.5 5.4-2-1-3.5-2.9-3.5-5.4 0-2.4 1.6-4.8 3.5-7.4z" fill="#FFFFFF"/>
          <path d="M12 11v7.4" stroke="#13AA52" stroke-width="1.2"/>
        } @else {
          <rect x="3" y="3" width="18" height="18" rx="4" fill="#64748B"/>
          <path d="M9 9l-3 3 3 3M15 9l3 3-3 3" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
        }
      </svg>
    }
  `,
  styles: [`
    :host {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .tc-lang-img,
    .tc-lang-svg {
      display: block;
      object-fit: contain;
    }

    :host-context([data-theme="dark"]) .tc-lang-img.is-mono-dark-invert {
      filter: brightness(0) invert(1);
    }
  `],
})
export class LangIconComponent {
  readonly lang = input.required<LanguageId>();
  readonly size = input<number>(18);

  readonly assetSrc = computed<string | null>(() => LANGUAGE_PNG_ASSETS[this.lang()] ?? null);
  readonly invertInDark = computed<boolean>(() => MONOCHROME_DARK_INVERT.has(this.lang()));
}
