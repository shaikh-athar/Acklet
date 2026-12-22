// packages/tool-shell/src/components/topbar/ts-header-utility-bar.component.ts
import {
  AfterViewInit,
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { TsThemeToggleComponent } from '../theme/ts-theme-toggle.component';
import { TsAnimatedIconComponent } from '../icon/ts-animated-icon.component';
import { ToolAuthService } from '../../services/tool-auth.service';
import { ToolI18nService } from '../../services/tool-i18n.service';
import { TsProfileMenuComponent } from './ts-profile-menu.component';

import { TranslocoPipe } from '@jsverse/transloco';
@Component({
  selector: 'ts-header-utility-bar',
  standalone: true,
  imports: [
    CommonModule,
    TsThemeToggleComponent,
    TsAnimatedIconComponent,
    TsProfileMenuComponent, TranslocoPipe,
  ],
  template: `
    <div class="ts-utility-bar">
      <!-- Navbar holds Theme toggle, Sign in / Profile, and More (Language lives inside More). -->
      <ts-theme-toggle />

      @if (auth.isAuthenticated()) {
        <ts-profile-menu />
      } @else {
        <button
          type="button"
          class="ts-signin-btn"
          [attr.aria-label]="i18n.t('shell.nav.signIn')"
          (click)="auth.signIn('google')"
        >
          <span>{{ i18n.t('shell.nav.signIn') }}</span>
        </button>
      }

      <button
        #menuBtn
        type="button"
        class="ts-menu-btn"
        [class.is-active]="auth.drawerOpen()"
        [attr.aria-label]="i18n.t('shell.nav.menu')"
        aria-haspopup="dialog"
        [attr.aria-expanded]="auth.drawerOpen()"
        (pointerenter)="menuHovered.set(true)"
        (pointerleave)="menuHovered.set(false)"
        (focus)="menuHovered.set(true)"
        (blur)="menuHovered.set(false)"
        (click)="toggleMenu()"
      >
        <ts-animated-icon
          name="layout-grid"
          [size]="19"
          [active]="menuHovered() || auth.drawerOpen()"
        />
      </button>
    </div>
  `,
  styles: [`
    :host {
      display: inline-flex;
      align-items: center;
      flex-shrink: 0;
    }

    .ts-utility-bar {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
    }

    .ts-signin-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      height: 34px;
      padding: 0 14px;
      border-radius: 10px;
      border: none;
      background: #2563EB;
      color: #ffffff;
      font-family: inherit;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
      flex-shrink: 0;
      transition: background-color 160ms var(--ts-ease-out), transform 160ms var(--ts-ease-out);
    }

    .ts-signin-btn:hover {
      background: #1D4ED8;
    }

    .ts-signin-btn:active {
      transform: scale(0.98);
    }

    .ts-signin-btn:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 2px;
    }

    .ts-menu-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 36px;
      height: 36px;
      padding: 0;
      border-radius: 10px;
      border: none !important;
      background: transparent !important;
      color: var(--text-muted);
      cursor: pointer;
      flex-shrink: 0;
      outline: none;
      transition: color 180ms var(--ts-ease-out),
                  filter 200ms var(--ts-ease-out),
                  transform 180ms var(--ts-ease-out);
    }

    .ts-menu-btn:hover,
    .ts-menu-btn.is-active {
      background: transparent !important;
      border: none !important;
      color: var(--accent, #2563EB);
      filter: drop-shadow(0 0 8px rgba(37, 99, 235, 0.45));
      transform: scale(1.06);
    }

    .ts-menu-btn:focus-visible {
      background: transparent !important;
      border: none !important;
      color: var(--accent, #2563EB);
      outline: 2px solid var(--accent, #2563EB);
      outline-offset: 2px;
    }

    @media (max-width: 480px) {
      .ts-utility-bar {
        gap: 6px;
      }

      .ts-signin-btn {
        height: 32px;
        padding: 0 11px;
        font-size: 12.5px;
      }

      .ts-menu-btn {
        width: 32px;
        height: 32px;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .ts-signin-btn,
      .ts-menu-btn {
        transition: color 140ms ease;
        transform: none;
      }
    }
  `],
})
export class TsHeaderUtilityBarComponent implements OnInit, AfterViewInit, OnDestroy {
  readonly auth = inject(ToolAuthService);
  readonly i18n = inject(ToolI18nService);
  readonly menuBtn = viewChild<ElementRef<HTMLButtonElement>>('menuBtn');
  readonly menuHovered = signal(false);

  ngOnInit(): void {
    this.auth.init();
  }

  ngAfterViewInit(): void {
    this.auth.registerMenuTrigger(this.menuBtn()?.nativeElement ?? null);
  }

  ngOnDestroy(): void {
    this.auth.registerMenuTrigger(null);
  }

  toggleMenu(): void {
    this.auth.registerMenuTrigger(this.menuBtn()?.nativeElement ?? null);
    if (this.auth.drawerOpen()) {
      this.auth.closeDrawer();
    } else {
      this.auth.openDrawer(null);
    }
  }
}
