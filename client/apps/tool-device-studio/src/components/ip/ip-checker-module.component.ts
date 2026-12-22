// apps/tool-device-studio/src/components/ip/ip-checker-module.component.ts
import { Component, inject, OnInit, ChangeDetectionStrategy, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { ToolI18nService, TsIconComponent } from '@acklet/tool-shell';
import { IpCheckerService } from '../../services/ip-checker.service';
import { DeviceStudioStateService, resetDeviceStudioScroll } from '../../services/device-studio-state.service';
import { DeviceModuleHeaderComponent } from '../shared/module-header.component';
import { TechnicalDetailsComponent } from '../shared/technical-details.component';

import { TranslocoPipe } from '@jsverse/transloco';
import { tKey } from '@acklet/shared';
import { translateDeviceEnum } from '../../utils/device-i18n';
@Component({
  selector: 'app-ip-checker-module',
  standalone: true,
  imports: [CommonModule, TsIconComponent, DeviceModuleHeaderComponent, TechnicalDetailsComponent, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ip-module-root">
      
      <!-- Module Header -->
      <app-device-module-header
        [title]="'device-studio.ipCheckerModule.publicIpCheckerTitle' | transloco"
        icon="globe"
        [description]="'tools.device-studio/ip.shortDescription' | transloco"
        [badge]="headerBadgeText()"
        [badgeType]="metrics().ip ? 'active' : 'default'"
        (backClicked)="goBackToStudio()"
      >
        <button 
          type="button" 
          class="btn-refresh" 
          [disabled]="metrics().isLoading" 
          (click)="refreshIp()"
          [attr.aria-label]="'device-studio.ipCheckerModule.refreshPublicIpAddressAria' | transloco"
        >
          <ts-icon name="refresh-cw" [size]="14" [class.spin]="metrics().isLoading" />
          <span>{{ (metrics().isLoading ? 'device-studio.ipCheckerModule.detecting' : 'common.actions.refresh') | transloco }}</span>
        </button>
      </app-device-module-header>

      <!-- Main Layout Grid -->
      <div class="workspace-grid">
        
        <!-- Left / Primary Column -->
        <div class="main-column">
          
          <!-- Public IP Hero Card -->
          <div class="ip-hero-card">
            <div class="ip-hero-top">
              <div class="ip-hero-label-wrap">
                <span class="flag-icon">{{ metrics().flagEmoji || '🌐' }}</span>
                <span class="ip-hero-label">{{ 'device-studio.ipCheckerModule.yourPublicIpAddress' | transloco }}</span>
              </div>
              <div class="version-badges">
                <span class="version-tag" [class.ipv6]="metrics().version === 'IPv6'">
                  {{ translateDeviceEnum(metrics().version) }}
                </span>
                <span class="dual-stack-tag" [attr.data-status]="metrics().dualStackStatus">
                  {{ translateDeviceEnum(metrics().dualStackStatus) | uppercase }}
                </span>
              </div>
            </div>

            <div class="ip-address-display">
              <span class="ip-mono" [attr.translate]="metrics().ip ? 'no' : null">{{ metrics().ip || ((metrics().isLoading ? 'device-studio.ipCheckerModule.detectingNetworkAddress' : 'device-studio.ipCheckerModule.addressUnavailable') | transloco) }}</span>
              
              @if (metrics().ip) {
                <button type="button" class="btn-copy-ip" (click)="copyIp(metrics().ip)" [attr.aria-label]="'device-studio.ipCheckerModule.copyPublicIpToClipboardAria' | transloco">
                  <ts-icon name="copy" [size]="14" />
                  <span>{{ 'device-studio.ipCheckerModule.copyIp' | transloco }}</span>
                </button>
              }
            </div>

            <div class="ip-summary-row">
              <div class="summary-item">
                <span class="k">{{ 'device-studio.ipCheckerModule.isp' | transloco }}</span>
                <span class="v" [attr.translate]="metrics().isp ? 'no' : null">{{ metrics().isp || '--' }}</span>
              </div>
              <div class="summary-item">
                <span class="k">{{ 'device-studio.ipCheckerModule.location' | transloco }}</span>
                <span class="v" [attr.translate]="(metrics().city || metrics().country) ? 'no' : null">{{ metrics().city || '--' }}, {{ metrics().country || '--' }}</span>
              </div>
              <div class="summary-item">
                <span class="k">{{ 'device-studio.ipCheckerModule.autonomousSystem' | transloco }}</span>
                <span class="v" [attr.translate]="metrics().asn ? 'no' : null">{{ metrics().asn || '--' }}</span>
              </div>
              <div class="summary-item">
                <span class="k">{{ 'device-studio.ipCheckerModule.networkPrivacy' | transloco }}</span>
                <span class="v status-pill" [attr.data-rating]="metrics().privacyRating">
                  {{ translateDeviceEnum(metrics().privacyRating) | uppercase }} ({{ metrics().privacyScore }}/100)
                </span>
              </div>
            </div>
          </div>

          <!-- Dual-Stack Protocol Reachability (IPv4 & IPv6 Cards) -->
          <div class="dual-stack-grid">
            
            <!-- IPv4 Card -->
            <div class="protocol-card" [class.active]="metrics().ipv4 !== null">
              <div class="protocol-header">
                <div class="protocol-title-wrap">
                  <ts-icon name="globe" [size]="16" />
                  <span class="protocol-title">{{ 'device-studio.ipCheckerModule.ipv4Address' | transloco }}</span>
                </div>
                <span class="protocol-badge" [class.online]="metrics().ipv4 !== null">
                  {{ (metrics().ipv4 !== null ? 'device-studio.ipCheckerModule.reachable' : 'device-studio.ipCheckerModule.notDetected') | transloco }}
                </span>
              </div>

              <div class="protocol-body">
                <span class="protocol-ip-mono" [attr.translate]="metrics().ipv4 ? 'no' : null">{{ metrics().ipv4 || ('device-studio.ipCheckerModule.noIpv4Detected' | transloco) }}</span>
                @if (metrics().ipv4) {
                  <button type="button" class="btn-protocol-copy" (click)="copyIp(metrics().ipv4!)" [attr.title]="'device-studio.ipCheckerModule.copyIpv4Title' | transloco">
                    <ts-icon name="copy" [size]="13" />
                    <span class="copy-text">{{ 'device-studio.ipCheckerModule.copyIpv4Title' | transloco }}</span>
                  </button>
                }
              </div>
            </div>

            <!-- IPv6 Card -->
            <div class="protocol-card" [class.active]="metrics().ipv6 !== null">
              <div class="protocol-header">
                <div class="protocol-title-wrap">
                  <ts-icon name="globe" [size]="16" />
                  <span class="protocol-title">{{ 'device-studio.ipCheckerModule.ipv6Address' | transloco }}</span>
                </div>
                <span class="protocol-badge" [class.online]="metrics().ipv6 !== null">
                  {{ (metrics().ipv6 !== null ? 'device-studio.ipCheckerModule.reachable' : 'device-studio.ipCheckerModule.notConfigured') | transloco }}
                </span>
              </div>

              <div class="protocol-body">
                <span class="protocol-ip-mono" [class.long]="Boolean(metrics().ipv6)" [attr.translate]="metrics().ipv6 ? 'no' : null">
                  {{ metrics().ipv6 || ('device-studio.ipCheckerModule.notAssignedNetwork' | transloco) }}
                </span>
                @if (metrics().ipv6) {
                  <button type="button" class="btn-protocol-copy" (click)="copyIp(metrics().ipv6!)" [attr.title]="'device-studio.ipCheckerModule.copyIpv6Title' | transloco">
                    <ts-icon name="copy" [size]="13" />
                    <span class="copy-text">{{ 'device-studio.ipCheckerModule.copyIpv6Title' | transloco }}</span>
                  </button>
                }
              </div>
            </div>

          </div>

          <!-- Progressive Disclosure: Technical Details & Audit -->
          <app-technical-details [title]="'device-studio.ipCheckerModule.technicalDetailsWebrtcAuditTitle' | transloco" icon="sliders">
              <!-- Geolocation Info -->
              <span class="cap-title">{{ 'device-studio.ipCheckerModule.networkRoutingLocation' | transloco }}</span>
              <div class="geo-grid" style="margin-top: 8px;">
                <div class="geo-item">
                  <span class="geo-k">{{ 'device-studio.ipCheckerModule.country' | transloco }}</span>
                  <span class="geo-v" [attr.translate]="metrics().country ? 'no' : null">
                    {{ metrics().country }}
                    @if (metrics().countryCode) {
                      <span class="country-pill">{{ metrics().countryCode }}</span>
                    }
                  </span>
                </div>
                <div class="geo-item">
                  <span class="geo-k">{{ 'device-studio.ipCheckerModule.region' | transloco }}</span>
                  <span class="geo-v" [attr.translate]="metrics().region ? 'no' : null">{{ metrics().region || '--' }}</span>
                </div>
                <div class="geo-item">
                  <span class="geo-k">{{ 'device-studio.ipCheckerModule.city' | transloco }}</span>
                  <span class="geo-v" [attr.translate]="metrics().city ? 'no' : null">{{ metrics().city || '--' }}</span>
                </div>
                <div class="geo-item">
                  <span class="geo-k">{{ 'device-studio.ipCheckerModule.postalCode' | transloco }}</span>
                  <span class="geo-v" [attr.translate]="metrics().postal && metrics().postal !== '--' ? 'no' : null">{{ metrics().postal || '--' }}</span>
                </div>
                <div class="geo-item">
                  <span class="geo-k">{{ 'device-studio.ipCheckerModule.coordinates' | transloco }}</span>
                  <span class="geo-v">
                    @if (metrics().latitude !== null && metrics().longitude !== null) {
                      {{ metrics().latitude }}, {{ metrics().longitude }}
                      <a 
                        [href]="'https://www.google.com/maps/search/?api=1&query=' + metrics().latitude + ',' + metrics().longitude" 
                        target="_blank" 
                        rel="noopener noreferrer"
                        class="map-link"
                        [attr.title]="'device-studio.ipCheckerModule.viewOnGoogleMapsTitle' | transloco"
                      >
                        <ts-icon name="external-link" [size]="12" />
                      </a>
                    } @else {
                      --
                    }
                  </span>
                </div>
                <div class="geo-item">
                  <span class="geo-k">{{ 'device-studio.ipCheckerModule.timezone' | transloco }}</span>
                  <span class="geo-v" [attr.translate]="metrics().timezone ? 'no' : null">{{ metrics().timezone }} ({{ metrics().localTime }})</span>
                </div>
              </div>

              <!-- WebRTC Local IP Leak Audit -->
              <div class="leak-audit-section" style="margin-top: 18px;">
                <span class="cap-title">{{ 'device-studio.ipCheckerModule.webrtcLeakAudit' | transloco }}</span>
                <div class="leak-status-row" [class.secure]="metrics().isWebRtcLeakProtected" style="margin-top: 8px;">
                  <ts-icon [name]="metrics().isWebRtcLeakProtected ? 'shield-check' : 'circle-alert'" [size]="18" />
                  <div>
                    <span class="status-head">
                      {{ (metrics().isWebRtcLeakProtected ? 'device-studio.ipCheckerModule.leakProtectedTitle' : 'device-studio.ipCheckerModule.leakExposedTitle') | transloco }}
                    </span>
                    <p class="status-desc" style="font-size: 11.5px; margin: 2px 0 0;">
                      {{ (metrics().isWebRtcLeakProtected
                        ? 'device-studio.ipCheckerModule.leakProtectedDesc'
                        : 'device-studio.ipCheckerModule.leakExposedDesc') | transloco }}
                    </p>
                  </div>
                </div>

                @if (metrics().localIps.length > 0) {
                  <div class="local-ips-wrap" style="margin-top: 8px;">
                    <span class="local-ips-label">{{ 'device-studio.ipCheckerModule.detectedCandidates' | transloco }}</span>
                    <div class="ips-tags">
                      @for (lip of metrics().localIps; track lip) {
                        <span class="ip-chip" translate="no">{{ lip }}</span>
                      }
                    </div>
                  </div>
                }
              </div>

              <!-- Export Diagnostic Reports -->
              <div class="export-section" style="margin-top: 18px; padding-top: 14px; border-top: 1px solid var(--border, rgba(255, 255, 255, 0.08));">
                <span class="cap-title">{{ 'device-studio.ipCheckerModule.exportDiagnostics' | transloco }}</span>
                <div class="report-actions-grid" style="margin-top: 8px;">
                  <button type="button" class="btn-report-action" (click)="copyAllDetails()">
                    <ts-icon name="copy" [size]="13" />
                    <span>{{ 'device-studio.ipCheckerModule.copySummary' | transloco }}</span>
                  </button>
                  <button type="button" class="btn-report-action" (click)="copyJsonDetails()">
                    <ts-icon name="file-code" [size]="13" />
                    <span>{{ 'device-studio.ipCheckerModule.copyJson' | transloco }}</span>
                  </button>
                  <button type="button" class="btn-report-action" (click)="downloadReport('txt')">
                    <ts-icon name="download" [size]="13" />
                    <span>{{ 'device-studio.ipCheckerModule.downloadTxt' | transloco }}</span>
                  </button>
                  <button type="button" class="btn-report-action" (click)="downloadReport('json')">
                    <ts-icon name="download" [size]="13" />
                    <span>{{ 'device-studio.ipCheckerModule.downloadJson' | transloco }}</span>
                  </button>
                </div>
              </div>
          </app-technical-details>

        </div>

        <!-- Right / Secondary Column -->
        <div class="side-column">
          
          <!-- IP Privacy Score & Exposure Analysis -->
          <div class="side-card">
            <div class="card-header-row">
              <h3 class="card-heading">{{ 'device-studio.ipCheckerModule.privacyScore' | transloco }}</h3>
              <span class="score-badge" [attr.data-rating]="metrics().privacyRating">
                {{ metrics().privacyScore }}/100
              </span>
            </div>

            <div class="privacy-hero">
              <span class="privacy-pill" [attr.data-rating]="metrics().privacyRating">
                {{ 'device-studio.ipCheckerModule.privacyBadge' | transloco : { v0: (translateDeviceEnum(metrics().privacyRating) | uppercase) } }}
              </span>
            </div>

            <!-- Explainable Privacy Score Factors -->
            <div class="factors-list">
              @for (factor of metrics().privacyFactors; track factor.label) {
                <div class="factor-item">
                  <div class="factor-title-row">
                    <span class="factor-name">{{ factor.label }}</span>
                    <span class="factor-pts">{{ 'device-studio.ipCheckerModule.pts' | transloco : { v0: (factor.score) } }}</span>
                  </div>
                </div>
              }
            </div>
          </div>

          <!-- ISP & Routing Organization Card -->
          <div class="side-card">
            <h3 class="card-heading">{{ 'device-studio.ipCheckerModule.providerNetwork' | transloco }}</h3>
            
            <div class="specs-list">
              <div class="spec-row">
                <span class="spec-k">{{ 'device-studio.ipCheckerModule.ispName' | transloco }}</span>
                <span class="spec-v" [attr.translate]="metrics().isp ? 'no' : null">{{ metrics().isp || '--' }}</span>
              </div>
              <div class="spec-row">
                <span class="spec-k">{{ 'device-studio.ipCheckerModule.organization' | transloco }}</span>
                <span class="spec-v" [attr.translate]="metrics().org ? 'no' : null">{{ metrics().org || '--' }}</span>
              </div>
              <div class="spec-row">
                <span class="spec-k">{{ 'device-studio.ipCheckerModule.asn' | transloco }}</span>
                <span class="spec-v" [attr.translate]="metrics().asn ? 'no' : null">{{ metrics().asn || '--' }}</span>
              </div>
              <div class="spec-row">
                <span class="spec-k">{{ 'device-studio.ipCheckerModule.networkType' | transloco }}</span>
                <span class="spec-v">{{ translateDeviceEnum(metrics().proxyDetection.type) }}</span>
              </div>
              <div class="spec-row">
                <span class="spec-k">{{ 'device-studio.ipCheckerModule.vpnProxy' | transloco }}</span>
                <span class="spec-v" [class.detected]="metrics().isProxyOrVpn">
                  {{ (metrics().isProxyOrVpn ? 'device-studio.ipCheckerModule.detected' : 'device-studio.ipCheckerModule.notDetected') | transloco }}
                </span>
              </div>
            </div>
          </div>

        </div>

      </div>

    </div>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }

    .ip-module-root {
      width: 100%;
    }

    .btn-refresh {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 8px 14px;
      border-radius: 8px;
      background: var(--surface-secondary, var(--bg-2, #27272A));
      border: 1px solid var(--border, rgba(255, 255, 255, 0.12));
      color: var(--text, #F4F4F5);
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      transition: background 0.15s ease, border-color 0.15s ease;
    }

    .btn-refresh:hover:not(:disabled) {
      background: rgba(255, 255, 255, 0.08);
      border-color: var(--border-hover, rgba(255, 255, 255, 0.2));
    }

    :host-context([data-theme="light"]) .btn-refresh {
      background: #F1F5F9;
      border-color: #E2E8F0;
      color: #0F172A;
    }

    :host-context([data-theme="light"]) .btn-refresh:hover:not(:disabled) {
      background: #E2E8F0;
    }

    .spin {
      animation: spin 1s linear infinite;
    }

    @keyframes spin {
      from { transform: rotate(0deg); }
      to { transform: rotate(360deg); }
    }

    .workspace-grid {
      display: grid;
      grid-template-columns: minmax(0, 1.8fr) minmax(320px, 1fr);
      gap: 24px;
    }

    @media (max-width: 960px) {
      .workspace-grid {
        grid-template-columns: 1fr;
      }
    }

    .main-column {
      display: flex;
      flex-direction: column;
      gap: 24px;
    }

    /* IP Hero Card */
    .ip-hero-card {
      background: var(--surface, var(--bg-1, #18181B));
      border: 1px solid var(--border, rgba(255, 255, 255, 0.12));
      border-radius: 16px;
      padding: 28px;
      box-shadow: 0 4px 20px rgba(0, 0, 0, 0.15);
    }

    :host-context([data-theme="light"]) .ip-hero-card {
      background: #FFFFFF;
      border-color: #E2E8F0;
      box-shadow: 0 4px 20px rgba(0, 0, 0, 0.04);
    }

    .ip-hero-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 12px;
      flex-wrap: wrap;
      gap: 8px;
    }

    .ip-hero-label-wrap {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .flag-icon {
      font-size: 18px;
      line-height: 1;
    }

    .ip-hero-label {
      font-size: 11.5px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: var(--text-muted, #71717A);
    }

    :host-context([data-theme="light"]) .ip-hero-label {
      color: #64748B;
    }

    .version-badges {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }

    .version-tag {
      font-size: 11px;
      font-weight: 700;
      padding: 3px 8px;
      border-radius: 6px;
      background: var(--ds-accent-soft, rgba(59, 130, 246, 0.15));
      color: var(--tool-accent, #3B82F6);
      border: 1px solid var(--ds-accent-border, rgba(59, 130, 246, 0.3));
    }

    :host-context([data-theme="light"]) .version-tag {
      background: #EFF6FF;
      border-color: #BFDBFE;
      color: #2563EB;
    }

    .version-tag.ipv6 {
      background: rgba(168, 85, 247, 0.15);
      color: #C084FC;
      border-color: rgba(168, 85, 247, 0.3);
    }

    .dual-stack-tag {
      font-size: 10px;
      font-weight: 700;
      padding: 3px 7px;
      border-radius: 6px;
      background: var(--surface-secondary, #27272A);
      color: var(--text-muted, #71717A);
    }

    .dual-stack-tag[data-status="dual-stack"] {
      background: rgba(52, 211, 153, 0.15);
      color: #34D399;
      border: 1px solid rgba(52, 211, 153, 0.3);
    }

    .ip-address-display {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      margin-bottom: 24px;
      padding-bottom: 20px;
      border-bottom: 1px solid var(--border, rgba(255, 255, 255, 0.08));
    }

    :host-context([data-theme="light"]) .ip-address-display {
      border-bottom-color: #F1F5F9;
    }

    @media (max-width: 639px) {
      .ip-address-display {
        flex-direction: column;
        align-items: stretch;
        gap: 14px;
      }

      .btn-copy-ip {
        width: 100%;
        justify-content: center;
        padding: 10px 16px;
      }
    }

    .ip-mono {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 36px;
      font-weight: 800;
      color: var(--text, #F4F4F5);
      letter-spacing: -0.02em;
      overflow-wrap: anywhere;
      word-break: break-all;
    }

    @media (max-width: 600px) {
      .ip-mono {
        font-size: 24px;
      }
    }

    :host-context([data-theme="light"]) .ip-mono {
      color: #0F172A;
    }

    .btn-copy-ip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 8px 14px;
      border-radius: 8px;
      background: var(--tool-accent, #3B82F6);
      color: #FFFFFF;
      font-size: 12.5px;
      font-weight: 700;
      border: none;
      cursor: pointer;
      flex-shrink: 0;
      box-shadow: 0 4px 14px var(--ds-accent-glow, rgba(59, 130, 246, 0.25));
      transition: opacity 0.15s ease, transform 0.15s ease;
    }

    .btn-copy-ip:hover {
      opacity: 0.92;
      transform: translateY(-1px);
    }

    :host-context([data-theme="light"]) .btn-copy-ip {
      background: #2563EB;
      color: #FFFFFF;
      box-shadow: 0 4px 14px rgba(37, 99, 235, 0.25);
    }

    .ip-summary-row {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 16px;
    }

    @media (max-width: 640px) {
      .ip-summary-row {
        grid-template-columns: minmax(0, 1fr);
        gap: 14px;
      }

      .summary-item .v {
        white-space: normal;
        word-break: break-word;
      }
    }

    .summary-item {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .summary-item .k {
      font-size: 11px;
      font-weight: 600;
      color: var(--text-muted, #71717A);
    }

    :host-context([data-theme="light"]) .summary-item .k {
      color: #64748B;
    }

    .summary-item .v {
      font-size: 13px;
      font-weight: 600;
      color: var(--text, #F4F4F5);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    :host-context([data-theme="light"]) .summary-item .v {
      color: #0F172A;
    }

    .status-pill {
      font-size: 11px;
      font-weight: 700;
      color: var(--tool-accent, #3B82F6) !important;
      white-space: nowrap !important;
      flex-shrink: 0 !important;
    }

    :host-context([data-theme="light"]) .status-pill {
      color: #2563EB !important;
    }

    /* Dual-Stack Grid */
    .dual-stack-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 16px;
    }

    @media (max-width: 640px) {
      .dual-stack-grid {
        grid-template-columns: 1fr;
      }
    }

    .protocol-card {
      background: var(--surface, var(--bg-1, #18181B));
      border: 1px solid var(--border, rgba(255, 255, 255, 0.1));
      border-radius: 14px;
      padding: 18px 20px;
      display: flex;
      flex-direction: column;
      gap: 8px;
      transition: border-color 0.2s ease;
    }

    :host-context([data-theme="light"]) .protocol-card {
      background: #FFFFFF;
      border-color: #E2E8F0;
    }

    .protocol-card.active {
      border-color: rgba(45, 212, 191, 0.3);
    }

    .protocol-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
    }

    .protocol-title-wrap {
      display: flex;
      align-items: center;
      gap: 6px;
      color: var(--text, #F4F4F5);
    }

    :host-context([data-theme="light"]) .protocol-title-wrap {
      color: #0F172A;
    }

    .protocol-title {
      font-size: 13px;
      font-weight: 700;
    }

    .protocol-badge {
      font-size: 10px;
      font-weight: 700;
      padding: 2px 7px;
      border-radius: 4px;
      background: var(--surface-secondary, #27272A);
      color: var(--text-muted, #71717A);
    }

    .protocol-badge.online {
      background: rgba(52, 211, 153, 0.15);
      color: #34D399;
      border: 1px solid rgba(52, 211, 153, 0.3);
    }

    .protocol-body {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-top: 4px;
    }

    .protocol-ip-mono {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 15px;
      font-weight: 700;
      color: var(--text, #F4F4F5);
      word-break: break-all;
    }

    .protocol-ip-mono.long {
      font-size: 12.5px;
    }

    :host-context([data-theme="light"]) .protocol-ip-mono {
      color: #0F172A;
    }

    .btn-protocol-copy {
      padding: 5px;
      border-radius: 6px;
      background: var(--surface-secondary, #27272A);
      border: 1px solid var(--border, rgba(255, 255, 255, 0.1));
      color: var(--text-muted, #71717A);
      cursor: pointer;
      flex-shrink: 0;
      transition: color 0.15s, border-color 0.15s;
    }

    .btn-protocol-copy .copy-text {
      display: none;
    }

    @media (max-width: 640px) {
      .ip-hero-card {
        padding: 18px 16px;
      }

      .protocol-card {
        padding: 16px 14px;
      }

      .protocol-header {
        flex-direction: column;
        align-items: flex-start;
        gap: 6px;
      }

      .protocol-badge {
        align-self: flex-start;
      }

      .protocol-body {
        flex-direction: column;
        align-items: stretch;
        gap: 10px;
        margin-top: 8px;
      }

      .protocol-ip-mono {
        overflow-wrap: anywhere;
        word-break: break-all;
      }

      .btn-protocol-copy {
        width: 100%;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        padding: 8px 12px;
      }

      .btn-protocol-copy .copy-text {
        display: inline;
        font-size: 12px;
        font-weight: 600;
      }

      .side-card {
        padding: 16px 14px;
      }
    }

    .btn-protocol-copy:hover {
      color: var(--tool-accent, #3B82F6);
      border-color: var(--tool-accent, #3B82F6);
    }

    :host-context([data-theme="light"]) .btn-protocol-copy:hover {
      color: #2563EB;
      border-color: #2563EB;
    }

    .protocol-note {
      font-size: 11px;
      color: var(--text-muted, #71717A);
      margin: 0;
      line-height: 1.4;
    }

    /* Info Cards (Geo & WebRTC) */
    .info-card {
      background: var(--surface, var(--bg-1, #18181B));
      border: 1px solid var(--border, rgba(255, 255, 255, 0.1));
      border-radius: 16px;
      padding: 24px;
    }

    :host-context([data-theme="light"]) .info-card {
      background: #FFFFFF;
      border-color: #E2E8F0;
    }

    .card-title-row {
      display: flex;
      align-items: flex-start;
      gap: 12px;
      margin-bottom: 20px;
    }

    .icon-chip {
      width: 36px;
      height: 36px;
      border-radius: 10px;
      background: var(--surface-secondary, #27272A);
      color: var(--tool-accent, #3B82F6);
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    :host-context([data-theme="light"]) .icon-chip {
      background: #EFF6FF;
      color: #2563EB;
    }

    .icon-chip.secure {
      color: #34D399;
      background: rgba(52, 211, 153, 0.15);
    }

    .card-title {
      font-size: 15px;
      font-weight: 700;
      color: var(--text, #F4F4F5);
      margin: 0 0 4px;
    }

    :host-context([data-theme="light"]) .card-title {
      color: #0F172A;
    }

    .card-subtitle {
      font-size: 12px;
      color: var(--text-2, #A1A1AA);
      margin: 0;
      line-height: 1.4;
    }

    :host-context([data-theme="light"]) .card-subtitle {
      color: #64748B;
    }

    /* Geo Grid */
    .geo-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 16px;
    }

    @media (max-width: 640px) {
      .geo-grid {
        grid-template-columns: 1fr;
      }
    }

    .geo-item {
      display: flex;
      flex-direction: column;
      gap: 4px;
      padding: 12px 14px;
      border-radius: 10px;
      background: var(--surface-secondary, #27272A);
      border: 1px solid var(--border, rgba(255, 255, 255, 0.06));
    }

    :host-context([data-theme="light"]) .geo-item {
      background: #F8FAFC;
      border-color: #E2E8F0;
    }

    .geo-k {
      font-size: 11px;
      font-weight: 600;
      color: var(--text-muted, #71717A);
    }

    :host-context([data-theme="light"]) .geo-k {
      color: #64748B;
    }

    .geo-v {
      font-size: 13px;
      font-weight: 600;
      color: var(--text, #F4F4F5);
      display: flex;
      align-items: center;
      gap: 6px;
    }

    :host-context([data-theme="light"]) .geo-v {
      color: #0F172A;
    }

    .country-pill {
      font-size: 10px;
      padding: 1px 5px;
      border-radius: 4px;
      background: rgba(255, 255, 255, 0.1);
      color: var(--text-2, #A1A1AA);
    }

    .map-link {
      display: inline-flex;
      align-items: center;
      color: var(--tool-accent, #3B82F6);
      text-decoration: none;
      margin-left: 4px;
    }

    :host-context([data-theme="light"]) .map-link {
      color: #2563EB;
    }

    /* WebRTC Leak Body */
    .leak-audit-body {
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .leak-status-row {
      display: flex;
      align-items: flex-start;
      gap: 12px;
      padding: 14px 16px;
      border-radius: 12px;
      background: rgba(248, 113, 113, 0.12);
      border: 1px solid rgba(248, 113, 113, 0.3);
      color: #F87171;
    }

    .leak-status-row.secure {
      background: rgba(52, 211, 153, 0.12);
      border-color: rgba(52, 211, 153, 0.3);
      color: #34D399;
    }

    .status-head {
      font-size: 13px;
      font-weight: 700;
      display: block;
      margin-bottom: 2px;
    }

    .status-desc {
      font-size: 11.5px;
      margin: 0;
      line-height: 1.45;
      color: var(--text-2, #A1A1AA);
    }

    :host-context([data-theme="light"]) .status-desc {
      color: #475569;
    }

    .local-ips-wrap {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .local-ips-label {
      font-size: 11px;
      font-weight: 600;
      color: var(--text-muted, #71717A);
    }

    .ips-tags {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }

    .ip-chip {
      font-family: ui-monospace, SFMono-Regular, monospace;
      font-size: 11px;
      padding: 3px 8px;
      border-radius: 6px;
      background: var(--surface-secondary, #27272A);
      border: 1px solid var(--border, rgba(255, 255, 255, 0.1));
      color: var(--text, #F4F4F5);
    }

    :host-context([data-theme="light"]) .ip-chip {
      background: #F1F5F9;
      border-color: #E2E8F0;
      color: #1E293B;
    }

    /* Side Cards */
    .side-column {
      display: flex;
      flex-direction: column;
      gap: 20px;
    }

    .side-card {
      background: var(--surface, var(--bg-1, #18181B));
      border: 1px solid var(--border, rgba(255, 255, 255, 0.1));
      border-radius: 16px;
      padding: 20px;
    }

    :host-context([data-theme="light"]) .side-card {
      background: #FFFFFF;
      border-color: #E2E8F0;
    }

    .card-header-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 12px;
    }

    .card-heading {
      font-size: 15px;
      font-weight: 700;
      color: var(--text, #F4F4F5);
      margin: 0;
    }

    :host-context([data-theme="light"]) .card-heading {
      color: #0F172A;
    }

    .score-badge {
      font-size: 12px;
      font-weight: 700;
      padding: 2px 8px;
      border-radius: 6px;
      background: var(--tool-accent, #3B82F6);
      color: #FFFFFF;
    }

    :host-context([data-theme="light"]) .score-badge {
      background: #2563EB;
      color: #FFFFFF;
    }

    .privacy-hero {
      display: flex;
      align-items: center;
      margin-bottom: 14px;
      padding-bottom: 12px;
      border-bottom: 1px solid var(--border, rgba(255, 255, 255, 0.08));
    }

    :host-context([data-theme="light"]) .privacy-hero {
      border-bottom-color: #F1F5F9;
    }

    .privacy-pill {
      font-size: 11px;
      font-weight: 700;
      padding: 3px 8px;
      border-radius: 6px;
      background: var(--ds-accent-soft, rgba(59, 130, 246, 0.15));
      color: var(--tool-accent, #3B82F6);
      align-self: flex-start;
    }

    .factors-list {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .factor-item {
      display: flex;
      align-items: center;
      padding: 4px 0;
    }

    .factor-title-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      width: 100%;
    }

    .factor-name {
      font-size: 12.5px;
      font-weight: 600;
      color: var(--text, #F4F4F5);
    }

    :host-context([data-theme="light"]) .factor-name {
      color: #0F172A;
    }

    .factor-pts {
      font-size: 11px;
      font-weight: 700;
      color: #34D399;
    }

    .factor-desc {
      font-size: 11px;
      color: var(--text-muted, #71717A);
      margin: 0;
      line-height: 1.4;
    }

    /* Specs List */
    .specs-list {
      display: flex;
      flex-direction: column;
      gap: 10px;
      margin-top: 14px;
      margin-bottom: 12px;
    }

    .spec-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 12px;
    }

    .spec-k {
      color: var(--text-muted, #71717A);
    }

    :host-context([data-theme="light"]) .spec-k {
      color: #64748B;
    }

    .spec-v {
      font-weight: 600;
      color: var(--text, #F4F4F5);
      text-align: right;
      max-width: 180px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    :host-context([data-theme="light"]) .spec-v {
      color: #0F172A;
    }

    .spec-v.detected {
      color: #FBBF24;
    }

    .disclaimer-note {
      font-size: 10.5px;
      color: var(--text-muted, #71717A);
      line-height: 1.4;
      margin: 8px 0 0;
      font-style: italic;
    }

    /* Diagnostic Reports Actions */
    .export-intro {
      font-size: 12px;
      color: var(--text-2, #A1A1AA);
      line-height: 1.45;
      margin: 10px 0 16px;
    }

    :host-context([data-theme="light"]) .export-intro {
      color: #64748B;
    }

    .report-actions-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
      margin-bottom: 16px;
    }

    .btn-report-action {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      padding: 8px 10px;
      border-radius: 8px;
      background: var(--surface-secondary, #27272A);
      border: 1px solid var(--border, rgba(255, 255, 255, 0.1));
      color: var(--text, #F4F4F5);
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
      transition: background 0.15s, border-color 0.15s;
    }

    .btn-report-action:hover {
      background: rgba(255, 255, 255, 0.08);
      border-color: var(--tool-accent, #3B82F6);
    }

    .btn-report-action.primary {
      background: var(--ds-accent-soft, rgba(59, 130, 246, 0.15));
      border-color: var(--ds-accent-border, rgba(59, 130, 246, 0.3));
      color: var(--tool-accent, #3B82F6);
    }

    :host-context([data-theme="light"]) .btn-report-action {
      background: #F8FAFC;
      border-color: #E2E8F0;
      color: #0F172A;
    }

    :host-context([data-theme="light"]) .btn-report-action.primary {
      background: rgba(37, 99, 235, 0.1);
      border-color: rgba(37, 99, 235, 0.3);
      color: #2563EB;
    }

    .privacy-guarantee {
      display: flex;
      align-items: flex-start;
      gap: 7px;
      padding: 10px 12px;
      border-radius: 8px;
      background: var(--surface-secondary, rgba(255, 255, 255, 0.03));
      border: 1px solid var(--border, rgba(255, 255, 255, 0.06));
      color: var(--text-muted, #71717A);
      font-size: 10.5px;
      line-height: 1.4;
    }

    :host-context([data-theme="light"]) .privacy-guarantee {
      background: #F8FAFC;
      border-color: #E2E8F0;
      color: #64748B;
    }

    /* Technical Details Expandable */
    .technical-details {
      margin-top: 16px;
      background: var(--ds-card-bg, #18181B);
      border: 1px solid var(--ds-card-border, rgba(255, 255, 255, 0.1));
      border-radius: 12px;
      overflow: hidden;
      transition: border-color 0.16s ease;
    }

    :host-context([data-theme="light"]) .technical-details {
      background: #FFFFFF;
      border-color: #E2E8F0;
    }

    .technical-details[open] {
      border-color: var(--tool-accent, #3B82F6);
    }

    .details-summary {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 14px 18px;
      cursor: pointer;
      user-select: none;
      font-size: 13.5px;
      font-weight: 600;
      color: var(--text, #F4F4F5);
      background: transparent;
      list-style: none;
    }

    :host-context([data-theme="light"]) .details-summary {
      color: #0F172A;
    }

    .details-summary::-webkit-details-marker {
      display: none;
    }

    .details-summary:hover {
      background: var(--surface-secondary, rgba(255, 255, 255, 0.03));
    }

    :host-context([data-theme="light"]) .details-summary:hover {
      background: #F8FAFC;
    }

    .summary-left {
      display: flex;
      align-items: center;
      gap: 8px;
      color: var(--tool-accent, #3B82F6);
    }

    .summary-left span {
      color: var(--text, #F4F4F5);
    }

    :host-context([data-theme="light"]) .summary-left span {
      color: #0F172A;
    }

    .summary-chevron {
      transition: transform 0.2s ease;
      color: var(--text-2, #A1A1AA);
    }

    .technical-details[open] .summary-chevron {
      transform: rotate(180deg);
    }

    .details-content {
      padding: 16px 18px 20px;
      border-top: 1px solid var(--ds-card-border, rgba(255, 255, 255, 0.08));
    }

    :host-context([data-theme="light"]) .details-content {
      border-top-color: #F1F5F9;
    }
  `]
})
export class IpCheckerModuleComponent implements OnInit {
  private router = inject(Router);
  public ipChecker = inject(IpCheckerService);
  private state = inject(DeviceStudioStateService);
  private readonly i18n = inject(ToolI18nService);

  public readonly metrics = this.ipChecker.metrics;

  public readonly headerBadgeText = computed(() => {
    this.i18n.locale();
    const m = this.metrics();
    if (m.isLoading) return this.i18n.t('device-studio.ipCheckerModule.checking');
    if (m.dualStackStatus === 'dual-stack') return this.i18n.t('device-studio.ipCheckerModule.dualStackActive');
    if (m.ip) return this.i18n.t('device-studio.ipCheckerModule.versionIdentified', { v0: m.version });
    return this.i18n.t('device-studio.common.ready');
  });

  public readonly privacySummaryText = computed(() => {
    const m = this.metrics();
    if (m.privacyScore >= 80) {
      return 'Excellent privacy posture. Strong WebRTC masking and protected regional geolocation.';
    }
    if (m.privacyScore >= 65) {
      return 'Good standard privacy. Standard broadband IP exposed with active WebRTC LAN masking.';
    }
    if (m.privacyScore >= 45) {
      return 'Moderate exposure. Direct residential ISP address visible to web servers.';
    }
    return 'Noticeable exposure. WebRTC or protocol leakage detected on this connection.';
  });

  public ngOnInit(): void {
    resetDeviceStudioScroll();
    this.state.setActiveTab('ip');
    if (!this.metrics().ip) {
      this.refreshIp();
    }
    resetDeviceStudioScroll();
  }

  public readonly translateDeviceEnum = translateDeviceEnum;

  public async refreshIp(): Promise<void> {
    try {
      await this.ipChecker.fetchIpDetails();
      this.state.markModuleTested('ip');
      this.state.showToast(tKey('device-studio.ipCheckerModule.publicIpNetworkDetailsRefreshed'));
    } catch {}
  }

  public copyIp(ip: string): void {
    if (ip && typeof navigator !== 'undefined') {
      navigator.clipboard.writeText(ip);
      this.state.showToast(`Copied ${ip} to clipboard!`);
    }
  }

  public copyAllDetails(): void {
    const text = this.ipChecker.generateReportText();
    if (typeof navigator !== 'undefined') {
      navigator.clipboard.writeText(text);
      this.state.showToast(tKey('device-studio.ipCheckerModule.fullNetworkIntelligenceSummaryCopied'));
    }
  }

  public copyJsonDetails(): void {
    const json = JSON.stringify(this.ipChecker.generateReportJson(), null, 2);
    if (typeof navigator !== 'undefined') {
      navigator.clipboard.writeText(json);
      this.state.showToast(tKey('device-studio.ipCheckerModule.networkJsonPayloadCopiedToClipboard'));
    }
  }

  public downloadReport(format: 'txt' | 'json'): void {
    this.ipChecker.downloadReport(format);
    this.state.showToast(`Downloading IP report (${format.toUpperCase()})...`);
  }

  public goBackToStudio(): void {
    this.state.setActiveTab('landing');
    this.router.navigate(['/device-studio']);
  }

  public Boolean(val: unknown): boolean {
    return Boolean(val);
  }
}
