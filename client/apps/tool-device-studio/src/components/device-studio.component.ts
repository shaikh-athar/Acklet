// apps/tool-device-studio/src/components/device-studio.component.ts
import { Component, inject, input, output, effect, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterOutlet } from '@angular/router';
import { OperationConfig, applyOperationSeoTags, resolveActiveOperationFromLocation } from '@acklet/shared';
import { DeviceStudioStateService, resetDeviceStudioScroll } from '../services/device-studio-state.service';
import { DeviceStudioTab } from '../models/device.models';
import { DeviceStudioLandingComponent } from './landing/device-studio-landing.component';
import { DeviceTopBannerAdComponent, DeviceBottomBannerAdComponent, AdConfigService } from './ads';
import { WebcamModuleComponent } from './webcam/webcam-module.component';
import { MicrophoneModuleComponent } from './microphone/microphone-module.component';
import { SpeakerModuleComponent } from './speaker/speaker-module.component';
import { SpeedTestModuleComponent } from './speed/speed-test-module.component';
import { IpCheckerModuleComponent } from './ip/ip-checker-module.component';
import { ScreenShareModuleComponent } from './screen/screen-share-module.component';
import { TsIconComponent } from '@acklet/tool-shell';

import { TranslocoPipe } from '@jsverse/transloco';
@Component({
  selector: 'app-device-studio',
  standalone: true,
  imports: [
    CommonModule,
    RouterOutlet,
    DeviceStudioLandingComponent,
    DeviceTopBannerAdComponent,
    DeviceBottomBannerAdComponent,
    WebcamModuleComponent,
    MicrophoneModuleComponent,
    SpeakerModuleComponent,
    SpeedTestModuleComponent,
    IpCheckerModuleComponent,
    ScreenShareModuleComponent,
    TsIconComponent, TranslocoPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="device-studio-root">
      
      <!-- Top Horizontal Banner Ad (reserved placement) -->
      @if (adConfig.enableAds()) {
        <app-device-top-banner-ad />
      }

      <!-- Main Workspace Container -->
      <main class="centralized-workspace-container" role="main">
        @if (activeOperation) {
          <h1 class="sr-only">{{ activeOperation.h1 | transloco }}</h1>
        }
        <router-outlet #outlet="outlet" (activate)="onRouteActivate()" />

        <!-- Non-routed fallback for unit tests and direct embeds -->
        @if (!outlet.isActivated) {
          @switch (state.activeTab()) {
            @case ('landing') {
              <app-device-studio-landing />
            }
            @case ('webcam') {
              <app-webcam-module />
            }
            @case ('microphone') {
              <app-microphone-module />
            }
            @case ('speaker') {
              <app-speaker-module />
            }
            @case ('speed') {
              <app-speed-test-module />
            }
            @case ('ip') {
              <app-ip-checker-module />
            }
            @case ('screen') {
              <app-screen-share-module />
            }
            @default {
              <app-device-studio-landing />
            }
          }
        }
      </main>

      <!-- Bottom Horizontal Banner Ad (reserved placement) -->
      @if (adConfig.enableAds()) {
        <app-device-bottom-banner-ad />
      }

    </div>
  `,
  styleUrls: ['../styles/device-studio-tokens.css'],
  styles: [`
    :host {
      display: block;
      width: 100%;
      min-height: 100%;
      color: var(--text, #F4F4F5);
    }

    :host-context([data-theme="light"]) {
      color: #0F172A;
    }

    .device-studio-root {
      display: flex;
      flex-direction: column;
      min-height: 100%;
      width: 100%;
    }

    /* Centralized Standard Workspace Container */
    .centralized-workspace-container {
      width: min(100% - 48px, 1280px);
      margin-inline: auto;
      padding: 24px 0 48px;
      box-sizing: border-box;
      flex: 1;
      display: flex;
      flex-direction: column;
    }

    @media (max-width: 640px) {
      .centralized-workspace-container {
        width: min(100% - 24px, 1280px);
        padding: 16px 0 32px;
      }
    }

    @keyframes slideUp {
      from {
        opacity: 0;
        transform: translateY(12px);
      }
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }
  `]
})
export class DeviceStudioComponent implements OnInit {
  public readonly state = inject(DeviceStudioStateService);
  public readonly adConfig = inject(AdConfigService);
  public readonly activeOperation: OperationConfig | null = (() => {
    const op = resolveActiveOperationFromLocation();
    return op?.toolSlug === 'device-studio' ? op : null;
  })();

  public readonly externalActiveTab = input<string>();
  public readonly activeTabChange = output<string>();

  ngOnInit(): void {
    if (this.activeOperation?.toolSlug === 'device-studio') {
      applyOperationSeoTags(this.activeOperation);
      this.applyOperationPrefill(this.activeOperation.prefill);
    }
  }

  public applyOperationPrefill(prefill: Record<string, unknown>): void {
    if (!prefill) return;
    const mod = prefill['module'];
    if (
      mod === 'webcam' ||
      mod === 'microphone' ||
      mod === 'speaker' ||
      mod === 'speed' ||
      mod === 'ip' ||
      mod === 'screen' ||
      mod === 'history' ||
      mod === 'landing'
    ) {
      this.state.setActiveTab(mod);
    }
  }

  public onRouteActivate(): void {
    resetDeviceStudioScroll();
  }

  constructor() {
    effect(() => {
      const ext = this.externalActiveTab();
      if (ext && ext !== this.state.activeTab()) {
        this.state.setActiveTab(ext as DeviceStudioTab);
      }
    });

    effect(() => {
      const current = this.state.activeTab();
      this.activeTabChange.emit(current);
      resetDeviceStudioScroll();
    });
  }
}

