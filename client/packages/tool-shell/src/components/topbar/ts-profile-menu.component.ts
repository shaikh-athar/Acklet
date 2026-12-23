// packages/tool-shell/src/components/topbar/ts-profile-menu.component.ts
import {
  AfterViewInit,
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  computed,
  effect,
  inject,
  signal,
  viewChild,
  viewChildren,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { TsIconComponent } from '../icon/ts-icon.component';
import { ToolI18nService } from '../../services/tool-i18n.service';
import {
  ToolAuthService,
  computeAvatarColor,
  computeAvatarInitials,
} from '../../services/tool-auth.service';

import { TranslocoPipe } from '@jsverse/transloco';
@Component({
  selector: 'ts-profile-menu',
  standalone: true,
  imports: [CommonModule, TsIconComponent, TranslocoPipe],
  template: `
    @if (auth.user(); as user) {
      <div class="ts-profile-anchor">
        <button
          #avatarBtn
          type="button"
          class="ts-avatar-btn"
          [attr.aria-label]="i18n.t('shell.profile.accountMenuAria', { name: displayLabel() })"
          [attr.aria-expanded]="menuOpen()"
          aria-haspopup="menu"
          (click)="toggleMenu()"
        >
          @if (user.avatarUrl && !avatarImgError()) {
            <img
              [src]="user.avatarUrl"
              alt=""
              class="ts-avatar-img"
              referrerpolicy="no-referrer"
              (error)="avatarImgError.set(true)"
            />
          } @else {
            <span
              class="ts-avatar-initials"
              [style.backgroundColor]="avatarBgColor()"
              aria-hidden="true"
            >
              {{ avatarInitials() }}
            </span>
          }
        </button>

        @if (menuOpen()) {
          <div
            class="ts-profile-popover"
            role="menu"
            [attr.aria-label]="i18n.t('shell.profile.accountMenuAria', { name: displayLabel() })"
            (keydown)="onMenuKeydown($event)"
          >
            <div class="ts-profile-identity">
              @if (user.avatarUrl && !avatarImgError()) {
                <img
                  [src]="user.avatarUrl"
                  alt=""
                  class="ts-identity-avatar"
                  referrerpolicy="no-referrer"
                />
              } @else {
                <span
                  class="ts-identity-initials"
                  [style.backgroundColor]="avatarBgColor()"
                  aria-hidden="true"
                >
                  {{ avatarInitials() }}
                </span>
              }
              <div class="ts-identity-text">
                <div class="ts-identity-name" [title]="displayLabel()">
                  {{ displayLabel() }}
                </div>
                <div class="ts-identity-email" [title]="user.email">
                  {{ user.email }}
                </div>
              </div>
            </div>

            <div class="ts-profile-divider" role="separator"></div>

            <!-- Menu items: avoid duplicating secondary drawer items except Saved tools, which opens the shared view -->
            <button
              #menuItem
              type="button"
              class="ts-profile-item"
              role="menuitem"
              (click)="onOpenProfileInfo()"
            >
              <ts-icon name="user" [size]="15" />
              <span>{{ i18n.t('shell.profile.profileInfo') }}</span>
            </button>

            <button
              #menuItem
              type="button"
              class="ts-profile-item"
              role="menuitem"
              (click)="onOpenSavedTools()"
            >
              <ts-icon name="bookmark" [size]="15" />
              <span>{{ i18n.t('shell.profile.savedTools') }}</span>
            </button>

            <div class="ts-profile-divider" role="separator"></div>

            <button
              #menuItem
              type="button"
              class="ts-profile-item ts-profile-item-danger"
              role="menuitem"
              [disabled]="auth.isSigningOut()"
              (click)="onSignOut()"
            >
              <ts-icon name="x" [size]="15" />
              <span>{{ auth.isSigningOut() ? i18n.t('shell.profile.signingOut') : i18n.t('shell.profile.signOut') }}</span>
            </button>
          </div>
        }
      </div>
    }
  `,
  styles: [`
    .ts-profile-anchor {
      position: relative;
      display: inline-flex;
      align-items: center;
      flex-shrink: 0;
    }

    .ts-avatar-btn {
      width: 34px;
      height: 34px;
      padding: 0;
      border-radius: 999px;
      border: none;
      background: transparent;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
      transition: transform 0.16s var(--ts-ease-out);
    }

    .ts-avatar-btn:hover {
      border: none;
      transform: scale(1.06);
    }

    .ts-avatar-btn:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 2px;
    }

    .ts-avatar-img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      border-radius: 999px;
      display: block;
    }

    .ts-avatar-initials {
      width: 100%;
      height: 100%;
      display: flex;
      align-items: center;
      justify-content: center;
      color: #ffffff;
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 0.02em;
    }

    .ts-profile-popover {
      position: absolute;
      top: calc(100% + 8px);
      right: 0;
      width: 268px;
      max-width: calc(100vw - 24px);
      padding: 6px;
      border-radius: 14px;
      background: var(--surface-2);
      border: 1px solid var(--border-strong);
      box-shadow: 0 16px 36px -8px rgba(0, 0, 0, 0.28);
      z-index: 120;
      animation: tsProfilePopIn 160ms var(--ts-ease-out);
    }

    :host-context([dir='rtl']) .ts-profile-popover {
      right: auto;
      left: 0;
    }

    @keyframes tsProfilePopIn {
      from {
        opacity: 0;
        transform: translateY(-4px) scale(0.98);
      }
      to {
        opacity: 1;
        transform: translateY(0) scale(1);
      }
    }

    .ts-profile-identity {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 8px 10px;
      min-width: 0;
    }

    .ts-identity-avatar,
    .ts-identity-initials {
      width: 34px;
      height: 34px;
      border-radius: 999px;
      flex-shrink: 0;
      object-fit: cover;
    }

    .ts-identity-initials {
      display: flex;
      align-items: center;
      justify-content: center;
      color: #ffffff;
      font-size: 12px;
      font-weight: 700;
    }

    .ts-identity-text {
      flex: 1;
      min-width: 0;
    }

    .ts-identity-name {
      font-size: 13px;
      font-weight: 600;
      color: var(--text);
      line-height: 1.3;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .ts-identity-email {
      font-size: 12px;
      color: var(--text-muted);
      line-height: 1.3;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .ts-profile-divider {
      height: 1px;
      background: var(--border-subtle);
      margin: 4px 6px;
    }

    .ts-profile-item {
      width: 100%;
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 8px 10px;
      border: none;
      border-radius: 9px;
      background: transparent;
      color: var(--text);
      font-family: inherit;
      font-size: 13px;
      font-weight: 500;
      text-align: start;
      cursor: pointer;
      transition: background 0.14s var(--ts-ease-out);
    }

    .ts-profile-item:hover:not(:disabled),
    .ts-profile-item:focus-visible:not(:disabled) {
      background: var(--surface-hover);
      outline: none;
    }

    .ts-profile-item:focus-visible {
      box-shadow: inset 0 0 0 2px var(--accent);
    }

    .ts-profile-item-danger {
      color: var(--danger);
    }

    .ts-profile-item-danger:hover:not(:disabled) {
      background: var(--danger-soft);
    }

    .ts-profile-item:disabled {
      opacity: 0.6;
      cursor: not-allowed;
    }

    @media (max-width: 480px) {
      .ts-avatar-btn {
        width: 32px;
        height: 32px;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .ts-avatar-btn,
      .ts-profile-item,
      .ts-profile-popover {
        animation: none;
        transition: none;
      }
    }
  `],
})
export class TsProfileMenuComponent implements AfterViewInit, OnDestroy {
  readonly auth = inject(ToolAuthService);
  readonly i18n = inject(ToolI18nService);
  private readonly hostEl = inject(ElementRef<HTMLElement>);

  readonly avatarBtn = viewChild<ElementRef<HTMLButtonElement>>('avatarBtn');
  readonly menuItems = viewChildren<ElementRef<HTMLButtonElement>>('menuItem');

  readonly menuOpen = signal(false);
  readonly avatarImgError = signal(false);

  readonly displayLabel = computed(() => {
    const u = this.auth.user();
    if (!u) return this.i18n.t('shell.profile.accountFallback');
    return (u.displayName || '').trim() || u.email || this.i18n.t('shell.profile.accountFallback');
  });

  readonly avatarInitials = computed(() => {
    const u = this.auth.user();
    return computeAvatarInitials(u?.displayName, u?.email);
  });

  readonly avatarBgColor = computed(() => {
    const u = this.auth.user();
    return computeAvatarColor(u?.email || u?.displayName || 'acklet');
  });

  constructor() {
    effect(() => {
      if (this.menuOpen()) {
        queueMicrotask(() => {
          this.menuItems()[0]?.nativeElement.focus();
        });
      }
    });

    effect(() => {
      const btn = this.avatarBtn()?.nativeElement ?? null;
      this.auth.registerAvatarTrigger(btn);
    });
  }

  ngAfterViewInit(): void {
    this.auth.registerAvatarTrigger(this.avatarBtn()?.nativeElement ?? null);
  }

  ngOnDestroy(): void {
    this.auth.registerAvatarTrigger(null);
  }

  toggleMenu(): void {
    const next = !this.menuOpen();
    this.menuOpen.set(next);
    if (next) {
      this.auth.closeDrawer();
    }
  }

  closeMenu(restoreFocus = false): void {
    if (!this.menuOpen()) return;
    this.menuOpen.set(false);
    if (restoreFocus) {
      queueMicrotask(() => this.avatarBtn()?.nativeElement.focus());
    }
  }

  onOpenProfileInfo(): void {
    this.closeMenu(false);
    this.auth.openProfileInfo();
  }

  onOpenSavedTools(): void {
    this.closeMenu(false);
    this.auth.openSavedTools();
  }

  async onSignOut(): Promise<void> {
    this.closeMenu(false);
    await this.auth.signOut();
  }

  onMenuKeydown(event: KeyboardEvent): void {
    const items = this.menuItems().map((ref) => ref.nativeElement);
    if (!items.length) return;
    const currentIdx = items.findIndex((el) => el === document.activeElement);

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      const next = (currentIdx + 1 + items.length) % items.length;
      items[next]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      const prev = (currentIdx - 1 + items.length) % items.length;
      items[prev]?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      items[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      items[items.length - 1]?.focus();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      this.closeMenu(true);
    } else if (event.key === 'Tab') {
      this.closeMenu(false);
    }
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.menuOpen()) return;
    const target = event.target as Node | null;
    if (target && !this.hostEl.nativeElement.contains(target)) {
      this.closeMenu(false);
    }
  }

  @HostListener('document:keydown.escape')
  onDocumentEscape(): void {
    if (this.menuOpen()) {
      this.closeMenu(true);
    }
  }
}
