import {
  ChangeDetectionStrategy,
  Component,
  Input,
  computed,
  inject,
  output,
  signal
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { CLOUD_BRAND_ICONS } from '../icon/cloud-brand-icons';
import { CloudGoogleDriveService } from '../../services/cloud-google-drive.service';
import { CloudDropboxService } from '../../services/cloud-dropbox.service';
import { CloudOneDriveService } from '../../services/cloud-onedrive.service';
import { CloudProviderId, UnifiedCloudAccount } from '../../services/cloud-accept-filter';
import { ToolI18nService } from '../../services/tool-i18n.service';

import { TranslocoPipe } from '@jsverse/transloco';
/**
 * Simple single-row dropdown item for cloud storage providers (`Google Drive`, `Dropbox`, `Microsoft OneDrive`).
 * Displays only the provider brand logo and name cleanly inside source dropdowns and opens the provider popup on click.
 */
@Component({
  selector: 'ts-cloud-source-item',
  standalone: true,
  imports: [CommonModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'csi-host',
    '[style.--item-index]': 'itemIndex()'
  },
  template: `
    <button
      type="button"
      role="menuitem"
      class="menu-item-btn csi-main-btn"
      [class.is-unconfigured]="!isConfigured() || disabled()"
      [disabled]="!isConfigured() || disabled()"
      [attr.aria-disabled]="!isConfigured() || disabled()"
      [title]="resolvedTooltip()"
      (click)="onPrimaryClick($event)"
    >
      <span class="csi-icon-circle" aria-hidden="true">
        <img [src]="resolvedLogo()" alt="" class="csi-brand-logo" />
      </span>

      <span class="csi-label">{{ label() }}</span>

      @if (!isConfigured()) {
        <span class="csi-badge-unconfigured">{{ resolvedUnconfiguredBadge() }}</span>
      }
    </button>
  `,
  styles: [`
    :host.csi-host {
      display: block;
      width: 100%;
    }

    .csi-main-btn {
      width: 100%;
      min-height: 40px;
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 6px 10px;
      border: none;
      border-radius: 8px;
      background: transparent;
      color: var(--text, #0F172A);
      cursor: pointer;
      text-align: left;
      font-size: 13.5px;
      font-weight: 500;
      outline: none;
      transition: background 140ms ease, transform 120ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    .csi-main-btn:hover:not(:disabled) {
      background: var(--bg-2, #F1F5F9);
    }

    .csi-main-btn:active:not(:disabled) {
      transform: scale(0.985);
    }

    .csi-main-btn.is-unconfigured,
    .csi-main-btn:disabled {
      opacity: 0.55;
      cursor: not-allowed;
    }

    .csi-main-btn:focus-visible {
      outline: 2px solid var(--tool-accent, var(--accent, #2563EB));
      outline-offset: -2px;
    }

    :host-context([data-theme="dark"]) .csi-main-btn,
    [data-theme="dark"] .csi-main-btn {
      color: #F4F4F5;
    }

    :host-context([data-theme="dark"]) .csi-main-btn:hover:not(:disabled),
    [data-theme="dark"] .csi-main-btn:hover:not(:disabled) {
      background: #27272A;
    }

    .csi-icon-circle {
      width: 24px;
      height: 24px;
      border-radius: 6px;
      background: #ffffff;
      border: 1px solid rgba(15, 23, 42, 0.08);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      box-shadow: 0 1px 2px rgba(15, 23, 42, 0.05);
    }

    .csi-brand-logo {
      width: 16px;
      height: 16px;
      object-fit: contain;
      display: block;
    }

    .csi-label {
      flex: 1;
      min-width: 0;
      font-size: 13.5px;
      font-weight: 500;
      line-height: 1.25;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .csi-badge-unconfigured {
      margin-left: auto;
      font-size: 10px;
      font-weight: 600;
      padding: 2px 6px;
      border-radius: 999px;
      background: var(--bg-2, #E2E8F0);
      color: var(--text-2, #475569);
      white-space: nowrap;
    }
  `]
})
export class TsCloudSourceItemComponent {
  private readonly i18n = inject(ToolI18nService);
  private readonly cloudGoogleDrive = inject(CloudGoogleDriveService, { optional: true });
  private readonly cloudDropbox = inject(CloudDropboxService, { optional: true });
  private readonly cloudOneDrive = inject(CloudOneDriveService, { optional: true });

  private readonly _provider = signal<CloudProviderId>('google');
  private readonly _label = signal<string>('Google Drive');
  private readonly _logo = signal<string>('');
  private readonly _isConfigured = signal<boolean>(false);
  private readonly _disabled = signal<boolean>(false);
  private readonly _tooltip = signal<string>('');
  private readonly _unconfiguredBadge = signal<string>('Coming soon');
  private readonly _itemIndex = signal<number>(0);

  readonly provider = this._provider.asReadonly();
  readonly label = this._label.asReadonly();
  readonly logo = this._logo.asReadonly();
  readonly isConfigured = this._isConfigured.asReadonly();
  readonly disabled = this._disabled.asReadonly();
  readonly tooltip = this._tooltip.asReadonly();
  readonly unconfiguredBadge = this._unconfiguredBadge.asReadonly();
  readonly itemIndex = this._itemIndex.asReadonly();

  @Input('provider') set providerInput(value: CloudProviderId) {
    this._provider.set(value || 'google');
  }

  @Input('label') set labelInput(value: string) {
    this._label.set(value || '');
  }

  @Input('logo') set logoInput(value: string) {
    this._logo.set(value || '');
  }

  @Input('isConfigured') set isConfiguredInput(value: boolean) {
    this._isConfigured.set(Boolean(value));
  }

  @Input('disabled') set disabledInput(value: boolean) {
    this._disabled.set(Boolean(value));
  }

  @Input('tooltip') set tooltipInput(value: string) {
    this._tooltip.set(value || '');
  }

  @Input('unconfiguredBadge') set unconfiguredBadgeInput(value: string) {
    this._unconfiguredBadge.set(value || '');
  }

  resolvedUnconfiguredBadge(): string {
    const raw = this._unconfiguredBadge();
    if (!raw || raw === 'Coming soon') return this.i18n.t('shell.dropzone.comingSoon');
    if (raw === 'Setup needed') return this.i18n.t('common.status.setupNeeded');
    return raw;
  }

  @Input('itemIndex') set itemIndexInput(value: number) {
    this._itemIndex.set(Number.isFinite(value) ? value : 0);
  }

  readonly pickDefault = output<void>();
  // Kept optional for host bindings; primary popup handles account choice cleanly
  readonly pickAccount = output<UnifiedCloudAccount>();
  readonly accountAdded = output<UnifiedCloudAccount | null>();

  readonly resolvedLogo = computed<string>(() => {
    if (this.logo()) return this.logo();
    switch (this.provider()) {
      case 'google':
        return CLOUD_BRAND_ICONS.googleDrive;
      case 'dropbox':
        return CLOUD_BRAND_ICONS.dropbox;
      case 'onedrive':
        return CLOUD_BRAND_ICONS.oneDrive;
    }
  });

  readonly resolvedTooltip = computed<string>(() => {
    if (!this.isConfigured()) {
      return this.resolvedUnconfiguredBadge();
    }
    return this.tooltip() || this.i18n.t('shell.cloud.importFromProvider', { provider: this.label() });
  });

  onPrimaryClick(event: Event): void {
    event.stopPropagation();
    if (!this.isConfigured() || this.disabled()) return;
    if (this.provider() === 'google') {
      this.cloudGoogleDrive?.selectedAccountId.set(null);
    } else if (this.provider() === 'dropbox') {
      this.cloudDropbox?.selectedAccountId.set(null);
    } else if (this.provider() === 'onedrive') {
      this.cloudOneDrive?.selectedAccountId.set(null);
    }
    this.pickDefault.emit();
  }
}
