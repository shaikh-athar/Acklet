// packages/tool-shell/src/components/topbar/ts-secondary-drawer.component.ts
import {
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { getPortalUrl, getToolUrl, getToolsHubUrl } from '@acklet/shared';
import { getAllTools, getToolBySlug } from '@acklet/tool-registry';
import { TsIconComponent } from '../icon/ts-icon.component';
import { TsAnimatedIconComponent } from '../icon/ts-animated-icon.component';
import { TsToolTileComponent } from '../primitive/ts-tool-tile.component';
import {
  SecondaryDrawerPanel,
  ToolAuthService,
  computeAvatarColor,
  computeAvatarInitials,
} from '../../services/tool-auth.service';
import { FeedbackContextService } from '../../services/feedback-context.service';
import { ToolI18nService } from '../../services/tool-i18n.service';
import { SupportedLocale } from '../../i18n/languages.config';
import {
  SECONDARY_DRAWER_ITEMS,
  SecondaryDrawerItemConfig,
} from './ts-secondary-drawer.config';

import { TranslocoPipe } from '@jsverse/transloco';
@Component({
  selector: 'ts-secondary-drawer',
  standalone: true,
  imports: [CommonModule, TsIconComponent, TsAnimatedIconComponent, TsToolTileComponent, TranslocoPipe],
  template: `
    @if (auth.authNotice(); as notice) {
      <div
        class="ts-auth-notice"
        [class.ts-auth-notice-warning]="notice.variant === 'warning'"
        role="status"
        aria-live="polite"
      >
        <span>{{ notice.message }}</span>
        <button
          type="button"
          class="ts-auth-notice-close"
          [attr.aria-label]="i18n.t('shell.profile.dismissNoticeAria')"
          (click)="auth.dismissAuthNotice()"
        >
          <ts-icon name="x" [size]="14" />
        </button>
      </div>
    }

    @if (shouldRenderPopover()) {
      <!-- Mobile-only backdrop scrim; desktop allows direct interaction with left sidebar without click interception -->
      <div
        class="ts-mobile-only-scrim"
        [class.is-closing]="isClosing()"
        role="presentation"
        (click)="closeDrawer()"
      ></div>

      <section
        #drawerPanel
        class="ts-bento-popover"
        [class.is-closing]="isClosing()"
        [class.is-languages-panel]="effectivePanel() === 'languages'"
        role="dialog"
        aria-modal="true"
        [attr.aria-label]="panelTitle()"
        tabindex="-1"
        (click)="$event.stopPropagation()"
        (keydown)="onDrawerKeydown($event)"
      >
        <div class="ts-bento-header">
          <div class="ts-bento-header-left">
            @if (effectivePanel() !== null) {
              <button
                type="button"
                class="ts-icon-ghost-btn"
                [attr.aria-label]="i18n.t('shell.drawer.back')"
                (click)="backToRoot()"
              >
                <ts-icon name="chevron-left" [size]="16" />
              </button>
              <h2 class="ts-bento-title">{{ panelTitle() }}</h2>
            } @else {
              <span class="ts-bento-kicker">
                {{ currentToolDisplayName() }}
              </span>
            }
          </div>

          <div class="ts-bento-header-actions">
            @if (effectivePanel() === null && currentToolSlug()) {
              <button
                type="button"
                class="ts-quick-pin-btn"
                [class.is-saved]="isCurrentToolSaved()"
                (pointerenter)="hoveredId.set('save-tool')"
                (pointerleave)="clearHover('save-tool')"
                (focus)="hoveredId.set('save-tool')"
                (blur)="clearHover('save-tool')"
                (click)="toggleCurrentSaved()"
              >
                <ts-animated-icon
                  name="star"
                  [size]="14"
                  [active]="hoveredId() === 'save-tool'"
                  [pulseKey]="savePulse()"
                />
                <span>{{ isCurrentToolSaved() ? i18n.t('shell.drawer.saved') : i18n.t('shell.drawer.saveTool') }}</span>
              </button>
            }
            <button
              type="button"
              class="ts-icon-ghost-btn"
              [attr.aria-label]="i18n.t('shell.drawer.shortcutClose')"
              (click)="closeDrawer()"
            >
              <ts-icon name="x" [size]="16" />
            </button>
          </div>
        </div>

        @if (effectivePanel() === null) {
          <div class="ts-bento-content ts-panel-stage">
            @if (savedTools().length > 0) {
              <div class="ts-saved-strip">
                <div class="ts-strip-top">
                  <span class="ts-strip-label">{{ i18n.t('shell.drawer.savedOnDevice') }}</span>
                  <button
                    type="button"
                    class="ts-strip-all-btn"
                    (pointerenter)="hoveredId.set('manage-saved')"
                    (pointerleave)="clearHover('manage-saved')"
                    (click)="openSubPanel('saved')"
                  >
                    <span>{{ i18n.t('shell.drawer.manage', { count: savedCount() }) }}</span>
                    <ts-animated-icon
                      name="arrow-right"
                      [size]="12"
                      [active]="hoveredId() === 'manage-saved'"
                    />
                  </button>
                </div>
                <div class="ts-saved-pills">
                  @for (tool of savedTools().slice(0, 3); track tool.slug) {
                    <a
                      [href]="toolUrl(tool.slug)"
                      class="ts-saved-pill"
                      (click)="closeDrawerImmediate()"
                    >
                      <ts-tool-tile
                        [toolId]="tool.slug"
                        [icon]="tool.icon"
                        [category]="tool.category"
                        [size]="20"
                        variant="solid"
                      />
                      <span>{{ i18n.resolveToolName(tool) }}</span>
                    </a>
                  }
                </div>
              </div>
            }

            <!-- Data-driven Acklet Bento Action Grid (SECONDARY_DRAWER_ITEMS) -->
            <nav class="ts-bento-grid" [attr.aria-label]="i18n.t('shell.nav.menu')">
              @for (item of drawerItems; track item.id) {
                @if (item.actionType === 'link') {
                  <a
                    [href]="item.useToolsHomeHref ? toolsHomeUrl : portalHomeUrl"
                    class="ts-bento-tile ts-bento-tile-link"
                    (pointerenter)="hoveredId.set(item.id)"
                    (pointerleave)="clearHover(item.id)"
                    (focus)="hoveredId.set(item.id)"
                    (blur)="clearHover(item.id)"
                    (click)="closeDrawerImmediate()"
                  >
                    <div class="ts-bento-tile-top">
                      <span class="ts-bento-tile-icon" aria-hidden="true">
                        <ts-animated-icon
                          [name]="item.icon"
                          [size]="17"
                          [active]="hoveredId() === item.id"
                        />
                      </span>
                      <span class="ts-bento-open-cue" aria-hidden="true">
                        <ts-icon name="arrow-up-right" [size]="12" />
                      </span>
                    </div>
                    <div class="ts-bento-tile-label">{{ i18n.t(item.labelKey) }}</div>
                    <div class="ts-bento-tile-desc">{{ i18n.t(item.descriptionKey) }}</div>
                  </a>
                } @else {
                  <button
                    type="button"
                    class="ts-bento-tile"
                    (pointerenter)="hoveredId.set(item.id)"
                    (pointerleave)="clearHover(item.id)"
                    (focus)="hoveredId.set(item.id)"
                    (blur)="clearHover(item.id)"
                    (click)="onItemClick(item)"
                  >
                    <div class="ts-bento-tile-top">
                      <span class="ts-bento-tile-icon" aria-hidden="true">
                        <ts-animated-icon
                          [name]="item.icon"
                          [size]="17"
                          [active]="hoveredId() === item.id"
                        />
                      </span>
                      @if (item.id === 'saved-tools' && savedCount() > 0) {
                        <span class="ts-bento-pill">{{ savedCount() }}</span>
                      } @else if (item.id === 'languages') {
                        <span class="ts-bento-pill">{{ i18n.activeLanguage().code.toUpperCase() }}</span>
                      } @else if (item.id === 'share' || item.actionType === 'panel' || item.actionType === 'feedback') {
                        <span class="ts-bento-open-cue" aria-hidden="true">
                          <ts-icon name="arrow-right" [size]="12" />
                        </span>
                      }
                    </div>
                    <div class="ts-bento-tile-label">
                      {{ i18n.t(item.labelKey) }}
                    </div>
                    <div class="ts-bento-tile-desc">
                      @if (item.actionType === 'feedback') {
                        {{ feedbackCtx.isToolPage() ? i18n.t(item.descriptionKey) : i18n.t(item.altDescriptionKey || item.descriptionKey) }}
                      } @else {
                        {{ i18n.t(item.descriptionKey) }}
                      }
                    </div>
                  </button>
                }
              }
            </nav>

            <!-- Quick jump + animated More tools link -->
            <div class="ts-bento-quick-tools">
              <div class="ts-strip-top">
                <span class="ts-strip-label">{{ i18n.t('shell.drawer.quickJump') }}</span>
                <a
                  [href]="toolsHomeUrl"
                  class="ts-more-tools-btn"
                  (pointerenter)="hoveredId.set('more-tools')"
                  (pointerleave)="clearHover('more-tools')"
                  (focus)="hoveredId.set('more-tools')"
                  (blur)="clearHover('more-tools')"
                  (click)="closeDrawerImmediate()"
                >
                  <span>{{ i18n.t('shell.drawer.moreTools') }}</span>
                  <ts-animated-icon
                    name="arrow-right"
                    [size]="13"
                    [active]="hoveredId() === 'more-tools'"
                  />
                </a>
              </div>
              <div class="ts-quick-chip-row">
                @for (tool of featuredTools(); track tool.slug) {
                  <a
                    [href]="toolUrl(tool.slug)"
                    class="ts-quick-tool-chip"
                    (click)="closeDrawerImmediate()"
                  >
                    <ts-tool-tile
                      [toolId]="tool.slug"
                      [icon]="tool.icon"
                      [category]="tool.category"
                      [size]="22"
                      variant="solid"
                    />
                    <span>{{ i18n.resolveToolName(tool) }}</span>
                  </a>
                }
              </div>
            </div>
          </div>
        } @else {
          <div class="ts-subpanel-body ts-panel-stage">
            @if (effectivePanel() === 'share') {
              <div class="ts-drawer-subpanel ts-share-subpanel">
                <p class="ts-share-subtitle">{{ i18n.t('shell.share.subtitle') }}</p>

                <div class="ts-share-card">
                  <span class="ts-share-field-label">{{ i18n.t('shell.share.currentLinkLabel') }}</span>
                  <div class="ts-share-url-pill" dir="ltr" [title]="currentUrl()">
                    {{ currentUrl() }}
                  </div>
                  <div class="ts-share-actions">
                    <button
                      type="button"
                      class="ts-share-btn-primary"
                      [class.is-done]="shareCopied()"
                      (click)="copyShareUrl()"
                    >
                      <ts-icon [name]="shareCopied() ? 'check' : 'copy'" [size]="15" />
                      <span>
                        {{ shareCopied() ? i18n.t('shell.share.copiedConfirm') : i18n.t('shell.share.copyLink') }}
                      </span>
                    </button>

                    @if (canNativeShare()) {
                      <button
                        type="button"
                        class="ts-share-btn-secondary"
                        (click)="triggerNativeShare()"
                      >
                        <ts-icon name="share-2" [size]="15" />
                        <span>{{ i18n.t('shell.share.nativeShare') }}</span>
                      </button>
                    }
                  </div>
                </div>

                <div class="ts-share-qr-card">
                  <div class="ts-share-qr-meta">
                    <span class="ts-share-qr-title">{{ i18n.t('shell.share.qrTitle') }}</span>
                    <span class="ts-share-qr-desc">{{ i18n.t('shell.share.qrSubtitle') }}</span>
                  </div>
                  <div class="ts-share-qr-box">
                    @if (shareQrLoading()) {
                      <span class="ts-share-qr-loading">{{ i18n.t('shell.share.qrGenerating') }}</span>
                    } @else if (shareQrDataUrl(); as qrSrc) {
                      <img
                        [src]="qrSrc"
                        [alt]="i18n.t('shell.share.qrTitle')"
                        width="116"
                        height="116"
                        class="ts-share-qr-img"
                      />
                    }
                  </div>
                </div>
              </div>
            }

            @if (effectivePanel() === 'saved') {
              <div class="ts-drawer-subpanel">
                @if (currentToolSlug()) {
                  <button
                    type="button"
                    class="ts-drawer-toggle-fav"
                    [class.is-saved]="isCurrentToolSaved()"
                    (pointerenter)="hoveredId.set('sub-save')"
                    (pointerleave)="clearHover('sub-save')"
                    (click)="toggleCurrentSaved()"
                  >
                    <ts-animated-icon
                      name="star"
                      [size]="15"
                      [active]="hoveredId() === 'sub-save'"
                      [pulseKey]="savePulse()"
                    />
                    <span>
                      {{ isCurrentToolSaved() ? i18n.t('shell.drawer.savedToggleRemove') : i18n.t('shell.drawer.savedToggleAdd') }}
                    </span>
                  </button>
                }

                @if (savedTools().length > 0) {
                  <ul class="ts-drawer-tool-list" [attr.aria-label]="i18n.t('shell.drawer.savedToolsTitle')">
                    @for (tool of savedTools(); track tool.slug) {
                      <li class="ts-drawer-tool-row">
                        <a
                          [href]="toolUrl(tool.slug)"
                          class="ts-drawer-tool-link"
                          (click)="closeDrawerImmediate()"
                        >
                          <ts-tool-tile
                            [toolId]="tool.slug"
                            [icon]="tool.icon"
                            [category]="tool.category"
                            [size]="30"
                            variant="solid"
                          />
                          <span class="ts-drawer-tool-meta">
                            <span class="ts-drawer-tool-name">{{ i18n.resolveToolName(tool) }}</span>
                            <span class="ts-drawer-tool-desc">{{ i18n.resolveToolText(tool.slug, 'shortDescription', tool.shortDescription) }}</span>
                          </span>
                        </a>
                        <button
                          type="button"
                          class="ts-icon-ghost-btn ts-remove-fav-btn"
                          [attr.aria-label]="i18n.t('shell.drawer.savedToggleRemove') + ': ' + i18n.resolveToolName(tool)"
                          (click)="removeSavedTool(tool.slug)"
                        >
                          <ts-icon name="x" [size]="14" />
                        </button>
                      </li>
                    }
                  </ul>
                } @else {
                  <div class="ts-drawer-empty">
                    <ts-animated-icon name="bookmark" [size]="20" />
                    <p class="ts-drawer-empty-title">{{ i18n.t('shell.drawer.savedEmptyTitle') }}</p>
                    <p class="ts-drawer-empty-copy">
                      {{ i18n.t('shell.drawer.savedEmptyCopy') }}
                    </p>
                  </div>
                }
              </div>
            }

            @if (effectivePanel() === 'languages') {
              <div class="ts-drawer-subpanel">
                <div class="ts-drawer-lang-list" role="radiogroup" [attr.aria-label]="i18n.t('shell.drawer.languagesTitle')">
                  @for (lang of i18n.visibleLanguages(); track lang.code) {
                    <button
                      type="button"
                      role="radio"
                      class="ts-drawer-lang-btn"
                      [class.is-active]="i18n.locale() === lang.code"
                      [attr.aria-checked]="i18n.locale() === lang.code"
                      (click)="selectLocale(lang.code)"
                    >
                      <span class="ts-drawer-lang-left">
                        <span class="ts-drawer-lang-names">
                          <span class="ts-drawer-lang-native">{{ lang.nativeName }}</span>
                          <span class="ts-drawer-lang-sub">{{ lang.name }}</span>
                        </span>
                      </span>
                      @if (i18n.locale() === lang.code) {
                        <span class="ts-lang-active-check" [attr.aria-label]="i18n.t('shell.drawer.active')">
                          <ts-icon name="check" [size]="15" />
                        </span>
                      }
                    </button>
                  }
                </div>
              </div>
            }

            @if (effectivePanel() === 'help') {
              <div class="ts-drawer-subpanel">
                <nav class="ts-drawer-help-list" [attr.aria-label]="i18n.t('shell.drawer.getHelpTitle')">
                  @for (helpLink of helpLinks; track helpLink.id) {
                    <a
                      [href]="portalHomeUrl + helpLink.path"
                      class="ts-drawer-help-item"
                      (pointerenter)="hoveredId.set('help-' + helpLink.id)"
                      (pointerleave)="clearHover('help-' + helpLink.id)"
                      (focus)="hoveredId.set('help-' + helpLink.id)"
                      (blur)="clearHover('help-' + helpLink.id)"
                      (click)="closeDrawerImmediate()"
                    >
                      <span class="ts-drawer-help-item-left">
                        <span class="ts-bento-tile-icon ts-help-item-icon" aria-hidden="true">
                          <ts-animated-icon
                            [name]="helpLink.icon"
                            [size]="16"
                            [active]="hoveredId() === 'help-' + helpLink.id"
                          />
                        </span>
                        <span class="ts-drawer-help-item-label">{{ i18n.t(helpLink.labelKey) }}</span>
                      </span>
                      <ts-icon name="arrow-up-right" [size]="14" class="ts-drawer-help-arrow" />
                    </a>
                  }
                </nav>
                <a
                  [href]="portalHomeUrl"
                  class="ts-drawer-all-link"
                  (pointerenter)="hoveredId.set('sub-portal')"
                  (pointerleave)="clearHover('sub-portal')"
                  (click)="closeDrawerImmediate()"
                >
                  <span>{{ i18n.t('shell.drawer.openPortal') }}</span>
                  <ts-animated-icon
                    name="arrow-up-right"
                    [size]="14"
                    [active]="hoveredId() === 'sub-portal'"
                  />
                </a>
              </div>
            }
          </div>
        }
      </section>
    }

    @if (auth.profileModalOpen() && auth.user(); as user) {
      <div
        class="ts-profile-modal-backdrop"
        role="presentation"
        (click)="closeProfileModal()"
      >
        <div
          #profileDialog
          class="ts-profile-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ts-profile-modal-title"
          tabindex="-1"
          (click)="$event.stopPropagation()"
          (keydown)="onModalKeydown($event)"
        >
          <div class="ts-profile-modal-header">
            <h2 id="ts-profile-modal-title" class="ts-profile-modal-title">{{ i18n.t('shell.profile.profileInfo') }}</h2>
            <button
              type="button"
              class="ts-icon-ghost-btn"
              [attr.aria-label]="i18n.t('shell.profile.closeProfileAria')"
              (click)="closeProfileModal()"
            >
              <ts-icon name="x" [size]="16" />
            </button>
          </div>

          <div class="ts-profile-modal-hero">
            @if (user.avatarUrl) {
              <img
                [src]="user.avatarUrl"
                alt=""
                class="ts-modal-avatar-lg"
                referrerpolicy="no-referrer"
              />
            } @else {
              <span
                class="ts-modal-initials-lg"
                [style.backgroundColor]="avatarBgColor()"
                aria-hidden="true"
              >
                {{ avatarInitials() }}
              </span>
            }
            <div class="ts-modal-hero-meta">
              <div class="ts-modal-hero-name" [title]="displayLabel()">{{ displayLabel() }}</div>
              <div class="ts-modal-hero-email" [title]="user.email">{{ user.email }}</div>
            </div>
          </div>

          <dl class="ts-profile-details-grid">
            <div class="ts-profile-detail-row">
              <dt>{{ i18n.t('shell.profile.nameLabel') }}</dt>
              <dd [title]="displayLabel()">{{ displayLabel() }}</dd>
            </div>
            <div class="ts-profile-detail-row">
              <dt>{{ i18n.t('shell.profile.emailLabel') }}</dt>
              <dd [title]="user.email">{{ user.email }}</dd>
            </div>
            <div class="ts-profile-detail-row">
              <dt>{{ i18n.t('shell.profile.providerLabel') }}</dt>
              <dd>{{ providerLabel() }}</dd>
            </div>
            @if (formattedCreatedDate(); as createdDate) {
              <div class="ts-profile-detail-row">
                <dt>{{ i18n.t('shell.profile.createdLabel') }}</dt>
                <dd>{{ createdDate }}</dd>
              </div>
            }
          </dl>

          <div class="ts-profile-modal-footer">
            <button type="button" class="ts-profile-modal-done" (click)="closeProfileModal()">
              {{ i18n.t('shell.profile.closeBtn') }}
            </button>
          </div>
        </div>
      </div>
    }
  `,
  styles: [`
    .ts-auth-notice {
      position: fixed;
      top: 76px;
      right: 18px;
      inset-inline-end: 18px;
      z-index: 190;
      max-width: min(380px, calc(100vw - 32px));
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 10px 14px;
      border-radius: 12px;
      background: var(--surface-2);
      border: 1px solid var(--border-subtle);
      box-shadow: 0 12px 28px rgba(0, 0, 0, 0.18);
      color: var(--text);
      font-size: 13px;
      font-weight: 500;
    }

    .ts-auth-notice-warning {
      border-color: var(--warning-border);
    }

    .ts-auth-notice-close,
    .ts-icon-ghost-btn {
      width: 30px;
      height: 30px;
      padding: 0;
      border-radius: 8px;
      border: none !important;
      background: transparent !important;
      color: var(--text-muted);
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      outline: none;
      transition: color 160ms var(--ts-ease-out), transform 160ms var(--ts-ease-out);
    }

    .ts-auth-notice-close:hover,
    .ts-icon-ghost-btn:hover {
      background: transparent !important;
      border: none !important;
      color: var(--accent, #2563EB);
      transform: scale(1.06);
    }

    .ts-auth-notice-close:focus-visible,
    .ts-icon-ghost-btn:focus-visible {
      outline: none;
      color: var(--accent, #2563EB);
    }

    /* Non-blocking desktop layout so left sidebar stays clickable while popover is open */
    .ts-mobile-only-scrim {
      display: none;
    }

    .ts-bento-popover {
      position: fixed;
      top: 74px;
      right: 20px;
      z-index: 180;
      width: min(416px, calc(100vw - 24px));
      max-height: calc(100dvh - 94px);
      overflow-y: auto;
      overflow-x: hidden;
      border-radius: 18px;
      background: var(--surface-2);
      border: 1px solid var(--border-subtle);
      box-shadow: 0 24px 56px -14px rgba(15, 23, 42, 0.24), 0 4px 14px rgba(15, 23, 42, 0.08);
      color: var(--text);
      outline: none;
      transform-origin: top right;
      animation: tsPopoverIn 220ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
    }

    :host-context([dir='rtl']) .ts-bento-popover {
      right: auto;
      left: 20px;
      transform-origin: top left;
    }

    :host-context([dir='rtl']) .ts-auth-notice {
      right: auto;
      left: 18px;
    }

    :host-context([dir='rtl']) .ts-bento-header-left ts-icon,
    :host-context([dir='rtl']) .ts-strip-all-btn ts-animated-icon,
    :host-context([dir='rtl']) .ts-drawer-back-btn ts-icon,
    :host-context([dir='rtl']) .ts-more-tools-btn ts-animated-icon {
      transform: scaleX(-1);
    }

    .ts-bento-popover.is-closing {
      pointer-events: none;
      animation: tsPopoverOut 170ms cubic-bezier(0.4, 0, 1, 1) forwards;
    }

    .ts-bento-popover.is-closing .ts-panel-stage {
      animation: none;
    }

    @keyframes tsPopoverIn {
      from {
        opacity: 0;
        transform: translateY(-8px) scale(0.96);
      }
      to {
        opacity: 1;
        transform: translateY(0) scale(1);
      }
    }

    @keyframes tsPopoverOut {
      from {
        opacity: 1;
        transform: translateY(0) scale(1);
      }
      to {
        opacity: 0;
        transform: translateY(-6px) scale(0.96);
      }
    }

    .ts-panel-stage {
      animation: tsStageFadeIn 190ms cubic-bezier(0.22, 1, 0.36, 1) both;
    }

    @keyframes tsStageFadeIn {
      from {
        opacity: 0;
        transform: translateY(4px);
      }
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }

    .ts-bento-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 13px 16px 10px;
    }

    .ts-bento-header-left {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
    }

    .ts-bento-kicker {
      font-size: 11.5px;
      font-weight: 700;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--text-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .ts-bento-title {
      margin: 0;
      font-size: 15px;
      font-weight: 600;
      color: var(--text);
    }

    .ts-bento-header-actions {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }

    .ts-quick-pin-btn {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      height: 28px;
      padding: 0 10px;
      border-radius: 999px;
      border: none;
      background: var(--surface-1);
      color: var(--text-muted);
      font-family: inherit;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      transition: color 160ms var(--ts-ease-out),
                  background-color 160ms var(--ts-ease-out),
                  transform 160ms var(--ts-ease-out);
    }

    .ts-quick-pin-btn:hover,
    .ts-quick-pin-btn.is-saved {
      color: var(--accent, #2563EB);
      background: var(--accent-soft);
      transform: translateY(-1px);
    }

    .ts-quick-pin-btn.is-saved ts-animated-icon ::ng-deep svg,
    .ts-quick-pin-btn.is-saved ts-animated-icon ::ng-deep path,
    .ts-quick-pin-btn.is-saved ts-animated-icon ::ng-deep polygon,
    .ts-drawer-toggle-fav.is-saved ts-animated-icon ::ng-deep svg,
    .ts-drawer-toggle-fav.is-saved ts-animated-icon ::ng-deep path,
    .ts-drawer-toggle-fav.is-saved ts-animated-icon ::ng-deep polygon {
      fill: var(--accent, #2563EB);
      stroke: var(--accent, #2563EB);
    }

    .ts-bento-content {
      padding: 4px 16px 16px;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .ts-saved-strip,
    .ts-bento-quick-tools {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .ts-strip-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    .ts-strip-label {
      font-size: 11.5px;
      font-weight: 600;
      color: var(--text-muted);
    }

    .ts-strip-all-btn,
    .ts-more-tools-btn {
      position: relative;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 4px;
      border: none;
      border-radius: 6px;
      background: transparent !important;
      color: var(--accent, #2563EB);
      font-family: inherit;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      transition: color 160ms var(--ts-ease-out),
                  filter 180ms var(--ts-ease-out),
                  transform 180ms var(--ts-ease-out);
    }

    .ts-strip-all-btn::after,
    .ts-more-tools-btn::after {
      content: '';
      position: absolute;
      left: 4px;
      right: 4px;
      bottom: 0;
      height: 1.5px;
      border-radius: 999px;
      background: currentColor;
      transform: scaleX(0);
      transform-origin: left center;
      transition: transform 220ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    .ts-strip-all-btn:hover,
    .ts-more-tools-btn:hover,
    .ts-strip-all-btn:focus-visible,
    .ts-more-tools-btn:focus-visible {
      background: transparent !important;
      filter: drop-shadow(0 0 6px rgba(37, 99, 235, 0.35));
      transform: translateX(1px);
      outline: none;
    }

    .ts-strip-all-btn:hover::after,
    .ts-more-tools-btn:hover::after,
    .ts-strip-all-btn:focus-visible::after,
    .ts-more-tools-btn:focus-visible::after {
      transform: scaleX(1);
    }

    .ts-saved-pills,
    .ts-quick-chip-row {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }

    .ts-saved-pill,
    .ts-quick-tool-chip {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      padding: 5px 10px 5px 6px;
      border-radius: 10px;
      background: var(--surface-1);
      color: var(--text);
      text-decoration: none;
      font-size: 12.5px;
      font-weight: 500;
      border: none;
      transition: background-color 150ms var(--ts-ease-out),
                  color 150ms var(--ts-ease-out),
                  transform 150ms var(--ts-ease-out);
    }

    .ts-saved-pill:hover,
    .ts-quick-tool-chip:hover {
      background: var(--surface-hover);
      color: var(--accent, #2563EB);
      transform: translateY(-1px);
    }

    .ts-bento-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      grid-auto-rows: minmax(114px, 1fr);
      gap: 8px;
    }

    .ts-bento-tile {
      height: 100%;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 4px;
      padding: 12px 13px;
      border-radius: 13px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-1);
      color: var(--text);
      font-family: inherit;
      text-align: start;
      text-decoration: none;
      cursor: pointer;
      transition: background-color 160ms var(--ts-ease-out),
                  border-color 160ms var(--ts-ease-out),
                  transform 170ms var(--ts-ease-out),
                  box-shadow 170ms var(--ts-ease-out);
    }

    .ts-bento-tile:hover {
      background: var(--surface-hover);
      border-color: var(--border-strong);
      transform: translateY(-2px);
      box-shadow: 0 8px 20px -10px rgba(37, 99, 235, 0.22);
    }

    .ts-bento-tile:active {
      transform: translateY(0) scale(0.985);
    }

    .ts-bento-tile:focus-visible {
      outline: 2px solid var(--accent, #2563EB);
      outline-offset: -2px;
      border-color: transparent;
    }

    .ts-bento-tile-top {
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      margin-bottom: 3px;
    }

    .ts-bento-tile-icon {
      width: 32px;
      height: 32px;
      border-radius: 9px;
      background: var(--surface-2);
      color: var(--text);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      transition: color 170ms var(--ts-ease-out),
                  background-color 170ms var(--ts-ease-out),
                  transform 170ms var(--ts-ease-out);
    }

    .ts-bento-open-cue {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      font-size: 11px;
      font-weight: 600;
      color: var(--text-muted);
      transition: color 160ms var(--ts-ease-out), transform 160ms var(--ts-ease-out);
    }

    .ts-bento-tile:hover .ts-bento-open-cue,
    .ts-bento-tile:focus-visible .ts-bento-open-cue {
      color: var(--accent, #2563EB);
      transform: translateX(2px);
    }

    :host-context([dir='rtl']) .ts-bento-tile:hover .ts-bento-open-cue,
    :host-context([dir='rtl']) .ts-bento-tile:focus-visible .ts-bento-open-cue {
      transform: translateX(-2px);
    }

    .ts-bento-tile:hover .ts-bento-tile-icon,
    .ts-bento-tile:focus-visible .ts-bento-tile-icon {
      color: var(--accent, #2563EB);
      background: var(--accent-soft);
      transform: scale(1.06);
    }

    .ts-bento-pill {
      padding: 2px 7px;
      border-radius: 999px;
      background: var(--accent-soft);
      color: var(--accent);
      font-size: 11px;
      font-weight: 600;
    }

    .ts-bento-tile-label {
      font-size: 13px;
      font-weight: 600;
      color: var(--text);
      line-height: 1.25;
      transition: color 150ms var(--ts-ease-out);
    }

    .ts-bento-tile:hover .ts-bento-tile-label {
      color: var(--accent, #2563EB);
    }

    .ts-bento-tile-desc {
      font-size: 11.5px;
      color: var(--text-muted);
      line-height: 1.3;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }

    .ts-subpanel-body {
      padding: 4px 16px 16px;
    }

    .ts-drawer-subpanel {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .ts-drawer-toggle-fav {
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      padding: 10px 12px;
      border-radius: 10px;
      border: none;
      background: var(--accent-soft);
      color: var(--accent);
      font-family: inherit;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }

    .ts-drawer-toggle-fav:hover {
      filter: brightness(0.97);
    }

    .ts-drawer-tool-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .ts-drawer-tool-row {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 6px 8px;
      border-radius: 10px;
      background: transparent;
      transition: background-color 140ms var(--ts-ease-out);
    }

    .ts-drawer-tool-row:hover {
      background: var(--surface-hover);
    }

    .ts-drawer-tool-link {
      flex: 1;
      min-width: 0;
      display: flex;
      align-items: center;
      gap: 10px;
      text-decoration: none;
      color: var(--text);
    }

    .ts-drawer-tool-meta {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
    }

    .ts-drawer-tool-name {
      font-size: 13px;
      font-weight: 600;
      color: var(--text);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .ts-drawer-tool-desc {
      font-size: 11.5px;
      color: var(--text-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .ts-remove-fav-btn:hover {
      color: var(--danger) !important;
    }

    .ts-drawer-empty {
      padding: 22px 16px;
      border-radius: 12px;
      background: var(--surface-1);
      text-align: center;
      color: var(--text-muted);
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
    }

    .ts-drawer-empty-title {
      margin: 4px 0 0;
      font-size: 13.5px;
      font-weight: 600;
      color: var(--text);
    }

    .ts-drawer-empty-copy {
      margin: 0;
      font-size: 12px;
      color: var(--text-muted);
    }

    .ts-bento-popover.is-languages-panel {
      width: min(468px, calc(100vw - 24px));
    }

    .ts-drawer-lang-list {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 6px;
      max-height: min(360px, 50dvh);
      overflow-y: auto;
      padding-inline-end: 2px;
    }

    .ts-drawer-lang-btn {
      width: 100%;
      min-height: 46px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 8px 11px;
      border-radius: 11px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-1);
      color: var(--text);
      font-family: inherit;
      text-align: start;
      cursor: pointer;
      transition: background-color 140ms var(--ts-ease-out),
                  border-color 140ms var(--ts-ease-out);
    }

    .ts-drawer-lang-btn:hover {
      background: var(--surface-hover);
      border-color: var(--border-strong);
    }

    .ts-drawer-lang-btn.is-active {
      background: var(--accent-soft);
      border-color: color-mix(in srgb, var(--accent, #2563EB) 35%, transparent);
    }

    .ts-drawer-lang-btn:focus-visible {
      outline: 2px solid var(--accent, #2563EB);
      outline-offset: -2px;
    }

    .ts-drawer-lang-left {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
    }

    .ts-drawer-lang-names {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }

    .ts-drawer-lang-native {
      font-size: 13px;
      font-weight: 600;
      color: var(--text);
      line-height: 1.25;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .ts-drawer-lang-sub {
      font-size: 11px;
      color: var(--text-muted);
      line-height: 1.2;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .ts-lang-active-check {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      color: var(--accent, #2563EB);
      flex-shrink: 0;
    }

    .ts-share-subtitle {
      margin: 0;
      font-size: 12.5px;
      line-height: 1.45;
      color: var(--text-muted);
    }

    .ts-share-card {
      padding: 12px;
      border-radius: 12px;
      background: var(--surface-1);
      border: 1px solid var(--border-subtle);
      display: flex;
      flex-direction: column;
      gap: 9px;
    }

    .ts-share-field-label {
      font-size: 11.5px;
      font-weight: 600;
      color: var(--text-muted);
    }

    .ts-share-url-pill {
      padding: 8px 10px;
      border-radius: 8px;
      background: var(--surface-2);
      border: 1px solid var(--border-subtle);
      color: var(--text);
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 11.5px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .ts-share-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }

    .ts-share-btn-primary,
    .ts-share-btn-secondary {
      flex: 1 1 130px;
      min-height: 40px;
      padding: 0 12px;
      border-radius: 9px;
      font-family: inherit;
      font-size: 13px;
      font-weight: 600;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      cursor: pointer;
      transition: background-color 150ms var(--ts-ease-out),
                  color 150ms var(--ts-ease-out),
                  transform 150ms var(--ts-ease-out);
    }

    .ts-share-btn-primary {
      border: none;
      background: var(--accent, #2563EB);
      color: var(--text-inverse, #FFFFFF);
    }

    .ts-share-btn-primary:hover {
      filter: brightness(0.95);
    }

    .ts-share-btn-primary.is-done {
      background: #059669;
      color: #FFFFFF;
    }

    .ts-share-btn-secondary {
      border: 1px solid var(--border-subtle);
      background: var(--surface-2);
      color: var(--text);
    }

    .ts-share-btn-secondary:hover {
      background: var(--surface-hover);
      color: var(--accent, #2563EB);
    }

    .ts-share-qr-card {
      padding: 12px;
      border-radius: 12px;
      background: var(--surface-1);
      border: 1px solid var(--border-subtle);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }

    .ts-share-qr-meta {
      display: flex;
      flex-direction: column;
      gap: 3px;
      min-width: 0;
    }

    .ts-share-qr-title {
      font-size: 13px;
      font-weight: 600;
      color: var(--text);
    }

    .ts-share-qr-desc {
      font-size: 11.5px;
      line-height: 1.4;
      color: var(--text-muted);
    }

    .ts-share-qr-box {
      width: 116px;
      height: 116px;
      border-radius: 10px;
      background: #FFFFFF;
      border: 1px solid var(--border-subtle);
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      padding: 6px;
      box-sizing: border-box;
    }

    .ts-share-qr-img {
      width: 100%;
      height: 100%;
      display: block;
      object-fit: contain;
    }

    .ts-share-qr-loading {
      font-size: 11px;
      color: #475569;
      text-align: center;
    }

    .ts-share-btn-primary:focus-visible,
    .ts-share-btn-secondary:focus-visible,
    .ts-drawer-help-item:focus-visible {
      outline: 2px solid var(--accent, #2563EB);
      outline-offset: 2px;
    }

    .ts-drawer-help-list {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .ts-drawer-help-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 9px 12px;
      border-radius: 12px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-1);
      color: var(--text);
      text-decoration: none;
      transition: background-color 150ms var(--ts-ease-out),
                  border-color 150ms var(--ts-ease-out),
                  color 150ms var(--ts-ease-out),
                  transform 150ms var(--ts-ease-out);
    }

    .ts-drawer-help-item:hover {
      background: var(--surface-hover);
      border-color: var(--border-strong);
      color: var(--accent, #2563EB);
      transform: translateY(-1px);
    }

    .ts-drawer-help-item-left {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }

    .ts-help-item-icon {
      width: 28px;
      height: 28px;
      border-radius: 8px;
      flex-shrink: 0;
    }

    .ts-drawer-help-item:hover .ts-help-item-icon,
    .ts-drawer-help-item:focus-visible .ts-help-item-icon {
      color: var(--accent, #2563EB);
      background: var(--accent-soft);
    }

    .ts-drawer-help-item-label {
      font-size: 13px;
      font-weight: 600;
      line-height: 1.3;
    }

    .ts-drawer-help-arrow {
      color: var(--text-muted);
      flex-shrink: 0;
      transition: color 150ms var(--ts-ease-out), transform 150ms var(--ts-ease-out);
    }

    .ts-drawer-help-item:hover .ts-drawer-help-arrow {
      color: var(--accent, #2563EB);
      transform: translate(1px, -1px);
    }

    .ts-drawer-all-link {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      padding: 9px 12px;
      border-radius: 10px;
      background: var(--surface-1);
      color: var(--text);
      font-size: 13px;
      font-weight: 600;
      text-decoration: none;
    }

    .ts-drawer-all-link:hover {
      color: var(--accent);
    }

    .ts-profile-modal-backdrop {
      position: fixed;
      inset: 0;
      z-index: 200;
      background: rgba(9, 11, 16, 0.45);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 16px;
    }

    .ts-profile-modal {
      width: 100%;
      max-width: 420px;
      border-radius: 18px;
      background: var(--surface-2);
      border: 1px solid var(--border-subtle);
      box-shadow: 0 24px 48px -12px rgba(0, 0, 0, 0.28);
      padding: 20px;
      color: var(--text);
      outline: none;
    }

    .ts-profile-modal-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 16px;
    }

    .ts-profile-modal-title {
      margin: 0;
      font-size: 17px;
      font-weight: 600;
      color: var(--text);
    }

    .ts-profile-modal-hero {
      display: flex;
      align-items: center;
      gap: 14px;
      padding: 14px;
      border-radius: 12px;
      background: var(--surface-1);
      margin-bottom: 16px;
      min-width: 0;
    }

    .ts-modal-avatar-lg,
    .ts-modal-initials-lg {
      width: 48px;
      height: 48px;
      border-radius: 999px;
      flex-shrink: 0;
      object-fit: cover;
    }

    .ts-modal-initials-lg {
      display: flex;
      align-items: center;
      justify-content: center;
      color: #ffffff;
      font-size: 16px;
      font-weight: 700;
    }

    .ts-modal-hero-meta {
      flex: 1;
      min-width: 0;
    }

    .ts-modal-hero-name {
      font-size: 15px;
      font-weight: 600;
      color: var(--text);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .ts-modal-hero-email {
      font-size: 13px;
      color: var(--text-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .ts-profile-details-grid {
      margin: 0;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .ts-profile-detail-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 8px 0;
      border-bottom: 1px solid var(--border-subtle);
      font-size: 13px;
    }

    .ts-profile-detail-row:last-child {
      border-bottom: none;
    }

    .ts-profile-detail-row dt {
      color: var(--text-muted);
      font-weight: 500;
      flex-shrink: 0;
    }

    .ts-profile-detail-row dd {
      margin: 0;
      color: var(--text);
      font-weight: 600;
      text-align: end;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .ts-profile-modal-footer {
      margin-top: 16px;
      display: flex;
      justify-content: flex-end;
    }

    .ts-profile-modal-done {
      height: 36px;
      padding: 0 16px;
      border-radius: 10px;
      border: none;
      background: var(--surface-1);
      color: var(--text);
      font-family: inherit;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }

    .ts-profile-modal-done:hover {
      background: var(--surface-hover);
    }

    @media (max-width: 767px) {
      .ts-mobile-only-scrim {
        display: block;
        position: fixed;
        inset: 0;
        z-index: 179;
        background: rgba(9, 11, 16, 0.24);
        animation: tsScrimFade 150ms var(--ts-ease-out);
      }

      .ts-mobile-only-scrim.is-closing {
        animation: tsPopoverOut 170ms ease forwards;
      }

      .ts-bento-popover {
        top: auto;
        bottom: 12px;
        left: 12px;
        right: 12px;
        width: auto;
        max-height: 82dvh;
        border-radius: 18px;
        transform-origin: bottom center;
      }

      :host-context([dir='rtl']) .ts-bento-popover {
        left: 12px;
        right: 12px;
        transform-origin: bottom center;
      }

      .ts-icon-ghost-btn,
      .ts-quick-pin-btn,
      .ts-share-btn-primary,
      .ts-share-btn-secondary,
      .ts-drawer-help-item,
      .ts-drawer-lang-btn,
      .ts-drawer-toggle-fav,
      .ts-drawer-all-link,
      .ts-quick-tool-chip {
        min-height: 44px;
      }

      .ts-icon-ghost-btn {
        min-width: 44px;
      }

      .ts-bento-tile {
        min-height: 116px;
      }

      .ts-bento-popover.is-closing {
        animation: tsPopoverOutMobile 170ms cubic-bezier(0.4, 0, 1, 1) forwards;
      }
    }

    @keyframes tsPopoverOutMobile {
      from {
        opacity: 1;
        transform: translateY(0) scale(1);
      }
      to {
        opacity: 0;
        transform: translateY(10px) scale(0.97);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .ts-mobile-only-scrim,
      .ts-bento-popover,
      .ts-panel-stage,
      .ts-bento-tile,
      .ts-saved-pill,
      .ts-quick-tool-chip,
      .ts-more-tools-btn,
      .ts-more-tools-btn::after {
        animation: none !important;
        transition: none !important;
      }
    }
  `],
})
export class TsSecondaryDrawerComponent implements OnDestroy {
  readonly auth = inject(ToolAuthService);
  readonly feedbackCtx = inject(FeedbackContextService);
  readonly i18n = inject(ToolI18nService);

  readonly currentToolSlug = input<string | undefined>(undefined);

  readonly drawerPanel = viewChild<ElementRef<HTMLElement>>('drawerPanel');
  readonly profileDialog = viewChild<ElementRef<HTMLElement>>('profileDialog');

  readonly drawerItems = SECONDARY_DRAWER_ITEMS;
  readonly helpLinks: ReadonlyArray<{ id: string; labelKey: string; path: string; icon: string }> = [
    { id: 'support', labelKey: 'shell.sidebar.helpTooltip', path: '/community/help', icon: 'circle-question-mark' },
    { id: 'privacy', labelKey: 'shell.footer.privacy', path: '/privacy', icon: 'shield-check' },
    { id: 'terms', labelKey: 'shell.footer.terms', path: '/terms', icon: 'file-text' },
    { id: 'contact', labelKey: 'shell.footer.contact', path: '/contact', icon: 'message-square' },
  ];
  readonly shareCopied = signal(false);
  readonly shareQrDataUrl = signal<string | null>(null);
  readonly shareQrLoading = signal(false);
  readonly currentUrl = signal(
    typeof window !== 'undefined' ? window.location.href : 'https://tools.acklet.com'
  );
  readonly hoveredId = signal<string | null>(null);
  readonly savePulse = signal(0);
  readonly isClosing = signal(false);
  readonly closingPanel = signal<SecondaryDrawerPanel>(null);

  readonly effectivePanel = computed<SecondaryDrawerPanel>(() =>
    this.isClosing() ? this.closingPanel() : this.auth.activeDrawerPanel()
  );

  readonly canNativeShare = computed(
    () => typeof navigator !== 'undefined' && typeof navigator.share === 'function'
  );

  readonly toolsHomeUrl = getToolsHubUrl();
  readonly portalHomeUrl = getPortalUrl();

  private closeTimer: ReturnType<typeof setTimeout> | null = null;
  private wasDrawerOpen = false;
  private lastOpenPanel: SecondaryDrawerPanel = null;
  private skipNextCloseAnimation = false;

  readonly shouldRenderPopover = computed(() => this.auth.drawerOpen() || this.isClosing());

  readonly currentToolItem = computed(() => {
    const slug = this.currentToolSlug();
    return slug ? getToolBySlug(slug) : undefined;
  });

  readonly savedCount = computed(() => this.auth.favoriteSlugs().length);

  readonly isCurrentToolSaved = computed(() => {
    const slug = this.currentToolSlug();
    if (!slug) return false;
    return this.auth.favoriteSlugs().includes(slug);
  });

  readonly savedTools = computed(() =>
    this.auth
      .favoriteSlugs()
      .map((slug) => getToolBySlug(slug))
      .filter((t): t is NonNullable<typeof t> => t !== undefined && (t.status === 'live' || t.status === 'beta'))
  );

  readonly featuredTools = computed(() => {
    const current = this.currentToolSlug();
    return getAllTools()
      .filter((t) => (t.status === 'live' || t.status === 'beta') && t.slug !== current)
      .slice(0, 3);
  });

  readonly suggestedTools = computed(() => {
    const current = this.currentToolSlug();
    return getAllTools()
      .filter((t) => (t.status === 'live' || t.status === 'beta') && t.slug !== current)
      .slice(0, 6);
  });

  readonly currentToolDisplayName = computed(() => {
    this.i18n.locale();
    const item = this.currentToolItem();
    if (item) {
      return this.i18n.resolveToolName(item);
    }
    const slug = this.currentToolSlug();
    if (slug === 'temp-email') {
      return this.i18n.t('tempEmail.manifest.name');
    }
    return this.i18n.t('shell.drawer.ackletToolsFallback');
  });

  readonly panelTitle = computed(() => {
    switch (this.effectivePanel()) {
      case 'saved':
        return this.i18n.t('shell.drawer.savedToolsTitle');
      case 'share':
        return this.i18n.t('shell.share.title');
      case 'languages':
        return this.i18n.t('shell.drawer.languagesTitle');
      case 'help':
        return this.i18n.t('shell.drawer.getHelpTitle');
      default:
        return this.i18n.t('shell.nav.menu');
    }
  });

  readonly displayLabel = computed(() => {
    const u = this.auth.user();
    if (!u) return 'Account';
    return (u.displayName || '').trim() || u.email || 'Account';
  });

  readonly avatarInitials = computed(() => {
    const u = this.auth.user();
    return computeAvatarInitials(u?.displayName, u?.email);
  });

  readonly avatarBgColor = computed(() => {
    const u = this.auth.user();
    return computeAvatarColor(u?.email || u?.displayName || 'acklet');
  });

  readonly providerLabel = computed(() => {
    const p = (this.auth.user()?.provider || 'google').toLowerCase();
    return p === 'google' ? 'Google' : p.charAt(0).toUpperCase() + p.slice(1);
  });

  readonly formattedCreatedDate = computed(() => {
    const raw = this.auth.user()?.createdAt;
    if (!raw) return null;
    const date = new Date(raw);
    if (Number.isNaN(date.getTime())) return null;
    return date.toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  });

  constructor() {
    effect(() => {
      const open = this.auth.drawerOpen();
      const panel = this.auth.activeDrawerPanel();
      if (open) {
        this.lastOpenPanel = panel;
        if (!this.wasDrawerOpen) {
          this.wasDrawerOpen = true;
          this.skipNextCloseAnimation = false;
          if (this.closeTimer) {
            clearTimeout(this.closeTimer);
            this.closeTimer = null;
          }
          this.isClosing.set(false);
          this.closingPanel.set(null);
          this.auth.syncFavoritesFromStorage();
          // Focus the popover container rather than the close button to avoid an unprompted focus border on open
          queueMicrotask(() => {
            this.drawerPanel()?.nativeElement.focus({ preventScroll: true });
          });
        }
      } else if (this.wasDrawerOpen) {
        this.wasDrawerOpen = false;
        const panelToFreeze = this.lastOpenPanel;
        this.lastOpenPanel = null;
        if (this.skipNextCloseAnimation || this.auth.profileModalOpen()) {
          this.skipNextCloseAnimation = false;
          this.closingPanel.set(null);
          this.isClosing.set(false);
        } else if (!this.isClosing()) {
          this.beginCloseAnimation(panelToFreeze);
        }
      }
    });

    effect(() => {
      if (this.auth.profileModalOpen()) {
        queueMicrotask(() => {
          this.profileDialog()?.nativeElement.focus({ preventScroll: true });
        });
      }
    });
  }

  ngOnDestroy(): void {
    if (this.closeTimer) {
      clearTimeout(this.closeTimer);
      this.closeTimer = null;
    }
  }

  clearHover(id: string): void {
    if (this.hoveredId() === id) {
      this.hoveredId.set(null);
    }
  }

  toolUrl(slug: string): string {
    return getToolUrl(slug);
  }

  openSubPanel(panel: 'saved' | 'share' | 'languages' | 'help'): void {
    this.auth.activeDrawerPanel.set(panel);
    if (panel === 'share') {
      void this.prepareSharePanel();
    }
  }

  onItemClick(item: SecondaryDrawerItemConfig): void {
    if (item.actionType === 'panel' && item.panel) {
      this.openSubPanel(item.panel);
      return;
    }
    if (item.actionType === 'share') {
      this.openSubPanel('share');
      return;
    }
    if (item.actionType === 'feedback') {
      const menuTrigger =
        typeof document !== 'undefined' ? (document.querySelector('.ts-menu-btn') as HTMLElement | null) : null;
      this.closeDrawerImmediate();
      if (this.feedbackCtx.isToolPage()) {
        this.feedbackCtx.openToolFeedback({ triggerEl: menuTrigger });
      } else {
        this.feedbackCtx.openAppFeedback(menuTrigger);
      }
    }
  }

  selectLocale(code: SupportedLocale): void {
    this.i18n.setLocale(code);
  }

  backToRoot(): void {
    this.auth.activeDrawerPanel.set(null);
  }

  closeDrawer(): void {
    if (!this.auth.drawerOpen() || this.isClosing()) return;
    const panelToFreeze = this.auth.activeDrawerPanel();
    this.wasDrawerOpen = false;
    this.lastOpenPanel = null;
    this.beginCloseAnimation(panelToFreeze);
    this.auth.closeDrawer();
    this.auth.focusMenuTrigger();
  }

  closeDrawerImmediate(): void {
    if (this.closeTimer) {
      clearTimeout(this.closeTimer);
      this.closeTimer = null;
    }
    this.skipNextCloseAnimation = true;
    this.wasDrawerOpen = false;
    this.lastOpenPanel = null;
    this.hoveredId.set(null);
    this.closingPanel.set(null);
    this.isClosing.set(false);
    this.auth.closeDrawer();
  }

  private beginCloseAnimation(panelToFreeze: SecondaryDrawerPanel): void {
    this.hoveredId.set(null);
    this.closingPanel.set(panelToFreeze);
    this.isClosing.set(true);

    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const finishDelay = prefersReduced ? 0 : 170;
    if (this.closeTimer) clearTimeout(this.closeTimer);
    this.closeTimer = setTimeout(() => {
      this.isClosing.set(false);
      this.closingPanel.set(null);
      this.closeTimer = null;
    }, finishDelay);
  }

  closeProfileModal(): void {
    this.auth.closeProfileInfo();
    this.auth.focusAvatarTrigger();
  }

  toggleCurrentSaved(): void {
    const slug = this.currentToolSlug();
    if (!slug) return;
    this.savePulse.update((n) => n + 1);
    this.auth.toggleFavoriteTool(slug);
  }

  removeSavedTool(slug: string): void {
    this.auth.toggleFavoriteTool(slug);
  }

  private async prepareSharePanel(): Promise<void> {
    if (typeof window === 'undefined') return;
    const shareUrl = window.location.href;
    this.currentUrl.set(shareUrl);
    this.shareQrLoading.set(true);
    try {
      const qrcode = await import('qrcode');
      const dataUrl = await qrcode.toDataURL(shareUrl, {
        width: 200,
        margin: 1,
        errorCorrectionLevel: 'M',
        color: {
          dark: '#0f172a',
          light: '#ffffff',
        },
      });
      this.shareQrDataUrl.set(dataUrl);
    } catch {
      this.shareQrDataUrl.set(null);
    } finally {
      this.shareQrLoading.set(false);
    }
  }

  async copyShareUrl(): Promise<void> {
    if (typeof window === 'undefined') return;
    const shareUrl = window.location.href;
    this.currentUrl.set(shareUrl);
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
        this.shareCopied.set(true);
        setTimeout(() => this.shareCopied.set(false), 1800);
      }
    } catch {
      // Ignore clipboard permission errors
    }
  }

  async triggerNativeShare(): Promise<void> {
    if (typeof window === 'undefined') return;
    const shareUrl = window.location.href;
    const title = typeof document !== 'undefined' ? document.title : 'Acklet Tool';
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({ title, url: shareUrl });
      }
    } catch {
      // Ignore share cancellation
    }
  }

  onDrawerKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.closeDrawer();
      return;
    }
    if (event.key === 'Tab') {
      this.trapTabInside(event, this.drawerPanel()?.nativeElement ?? null);
    }
  }

  onModalKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.closeProfileModal();
      return;
    }
    if (event.key === 'Tab') {
      this.trapTabInside(event, this.profileDialog()?.nativeElement ?? null);
    }
  }

  private trapTabInside(event: KeyboardEvent, container: HTMLElement | null): void {
    if (!container) return;
    const focusables = Array.from(
      container.querySelectorAll<HTMLElement>(
        'button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
      )
    );
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  // Non-blocking outside-click listener so clicking left sidebar items works immediately without interception
  @HostListener('document:pointerdown', ['$event'])
  onDocumentPointerDown(event: PointerEvent): void {
    if (!this.auth.drawerOpen()) return;
    const target = event.target as HTMLElement | null;
    if (!target) return;
    const panelEl = this.drawerPanel()?.nativeElement;
    if (panelEl && panelEl.contains(target)) return;
    if (target.closest('.ts-menu-btn')) return;
    this.closeDrawer();
  }

  @HostListener('document:keydown.escape')
  onGlobalEscape(): void {
    if (this.auth.profileModalOpen()) {
      this.closeProfileModal();
      return;
    }
    if (this.auth.drawerOpen()) {
      this.closeDrawer();
    }
  }
}
