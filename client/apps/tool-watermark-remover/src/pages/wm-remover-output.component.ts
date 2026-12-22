// apps/tool-watermark-remover/src/pages/wm-remover-output.component.ts
import { Component, ChangeDetectionStrategy, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import {
  CloudDropboxService,
  CloudGoogleDriveService,
  FeedbackContextService,
  HlmButton,
  TsDropboxButtonComponent,
  TsErrorBannerComponent,
  TsIconComponent,
} from '@acklet/tool-shell';
import { WmRemoverStateService } from '../services/wm-remover-state.service';

import { TranslocoPipe } from '@jsverse/transloco';
import { tKey } from '@acklet/shared';
@Component({
  selector: 'app-wm-remover-output',
  standalone: true,
  imports: [CommonModule, HlmButton, TsIconComponent, TsErrorBannerComponent, TsDropboxButtonComponent, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (state.localSession(); as sess) {
      <div class="wm-output-layout">
        <div class="wm-output-grid">
          <!-- Left: Comparison Stage -->
          <section class="wm-panel wm-compare-panel" [attr.aria-label]="'watermark-remover.wmRemoverOutput.beforeAndAfterInspectionAria' | transloco">
            <header class="wm-stage-header">
              <div class="wm-header-left">
                <button type="button" hlmBtn variant="outline" size="sm" class="wm-btn-ghost" (click)="adjustMask()">
                  <ts-icon name="arrow-left" [size]="15" />
                  <span>{{ 'watermark-remover.wmRemoverOutput.adjust' | transloco }}</span>
                </button>
                <div class="wm-title-col">
                  <h1 class="wm-title" tabindex="-1">
                    <span class="sr-only">{{ 'watermark-remover.wmRemoverOutput.watermarkRemoverOutput' | transloco }} </span>{{ 'watermark-remover.wmRemoverOutput.watermarkCleaned' | transloco }}
                  </h1>
                </div>
              </div>

              <div class="wm-header-actions">
                <button type="button" hlmBtn variant="outline" size="sm" class="wm-btn-ghost" (click)="startOver()">
                  <ts-icon name="rotate-ccw" [size]="14" />
                  <span>{{ 'watermark-remover.wmRemoverOutput.startOver' | transloco }}</span>
                </button>

                @if (selectedItem()?.resultUrl; as resUrl) {
                  <a
                    [href]="resUrl"
                    [download]="downloadFilename(selectedItem()!.originalFilename, selectedItem()!.outputFormat)"
                    class="wm-download-btn"
                    (click)="onDownloadClick()"
                  >
                    <ts-icon name="download" [size]="15" />
                    <span>{{ 'watermark-remover.output.downloadCount' | transloco : { count: (selectedItem()!.outputFormat | uppercase) } }}</span>
                  </a>
                }

                @if (sess.zipUrl) {
                  <a
                    [href]="sess.zipUrl"
                    download="watermark-removed-batch.zip"
                    class="wm-download-btn is-zip"
                    (click)="onDownloadClick()"
                  >
                    <ts-icon name="download" [size]="15" />
                    <span>{{ 'watermark-remover.wmRemoverOutput.allZip' | transloco }}</span>
                  </a>
                }

                @if (selectedItem()?.resultUrl && cloudGoogleDrive?.isPickerConfigured()) {
                  <ts-cloud-button
                    provider="google"
                    mode="export"
                    label="Drive"
                    (exportRequested)="saveToCloud('google')"
                  />
                }
                @if (selectedItem()?.resultUrl && cloudDropbox?.isConfigured()) {
                  <ts-dropbox-button
                    provider="dropbox"
                    mode="export"
                    label="Dropbox"
                    (exportRequested)="saveToCloud('dropbox')"
                  />
                }
              </div>
            </header>

            @if (selectedItem(); as item) {
              @if (item.status === 'COMPLETED' && item.resultUrl && item.originalUrl) {
                <div class="wm-compare-toolbar">
                  <div class="wm-view-tabs">
                    <button
                      type="button"
                      class="wm-pill"
                      [class.is-active]="viewMode() === 'slider'"
                      (click)="viewMode.set('slider')"
                    >
                      {{ 'watermark-remover.comparisonSlider.splitSlider' | transloco }}
                    </button>
                    <button
                      type="button"
                      class="wm-pill"
                      [class.is-active]="viewMode() === 'zoom'"
                      (click)="viewMode.set('zoom')"
                    >
                      {{ 'watermark-remover.wmRemoverOutput.zoomedSideBySide' | transloco }}
                    </button>
                  </div>

                  @if (viewMode() === 'zoom') {
                    <div class="wm-zoom-controls">
                      @for (z of zoomLevels; track z) {
                        <button
                          type="button"
                          class="wm-pill font-mono"
                          [class.is-active]="zoomFactor() === z"
                          (click)="zoomFactor.set(z)"
                        >
                          {{ z }}×
                        </button>
                      }
                    </div>
                  } @else {
                    <span class="wm-value-chip font-mono">{{ sliderPct() }}%</span>
                  }
                </div>

                @if (viewMode() === 'slider') {
                  <div class="wm-stage-well">
                    <div class="wm-stage-inner">
                      <div
                        class="wm-compare-frame"
                        (pointerdown)="onSliderPointerDown($event)"
                        (pointermove)="onSliderPointerMove($event)"
                        (pointerup)="onSliderPointerUp()"
                        (pointercancel)="onSliderPointerUp()"
                      >
                        <img
                          [src]="item.resultUrl"
                          [attr.alt]="'watermark-remover.wmRemoverOutput.cleanedOutputImage' | transloco"
                          class="wm-compare-img"
                          draggable="false"
                        />
                        <div class="wm-before-clip" [style.clip-path]="'inset(0 ' + (100 - sliderPct()) + '% 0 0)'">
                          <img
                            [src]="item.originalUrl"
                            [attr.alt]="'watermark-remover.wmRemoverOutput.originalWatermarkedImage' | transloco"
                            class="wm-compare-img"
                            draggable="false"
                          />
                        </div>
                        <div class="wm-slider-line" [style.left.%]="sliderPct()">
                          <div class="wm-slider-handle">
                            <ts-icon name="arrow-left-right" [size]="14" />
                          </div>
                        </div>
                        <span class="wm-corner-tag is-left">{{ 'common.formats.original' | transloco }}</span>
                        <span class="wm-corner-tag is-right">{{ 'watermark-remover.batchDashboard.cleaned' | transloco }}</span>
                      </div>
                    </div>
                  </div>
                } @else {
                  <div class="wm-side-by-side">
                    <div class="wm-zoom-pane">
                      <span class="wm-pane-label">{{ 'common.formats.original' | transloco }}</span>
                      <div
                        #leftScroll
                        class="wm-scroll-viewport"
                        (scroll)="syncScroll('left', leftScroll, rightScroll)"
                      >
                        <img
                          [src]="item.originalUrl"
                          [attr.alt]="'watermark-remover.wmRemoverOutput.originalWatermarkedImageZoomed' | transloco"
                          [style.width.px]="item.width * zoomFactor()"
                          [style.height.px]="item.height * zoomFactor()"
                          class="wm-pixel-img"
                        />
                      </div>
                    </div>
                    <div class="wm-zoom-pane">
                      <span class="wm-pane-label">{{ 'watermark-remover.batchDashboard.cleaned' | transloco }}</span>
                      <div
                        #rightScroll
                        class="wm-scroll-viewport"
                        (scroll)="syncScroll('right', leftScroll, rightScroll)"
                      >
                        <img
                          [src]="item.resultUrl"
                          [attr.alt]="'watermark-remover.wmRemoverOutput.cleanedImageZoomed' | transloco"
                          [style.width.px]="item.width * zoomFactor()"
                          [style.height.px]="item.height * zoomFactor()"
                          class="wm-pixel-img"
                        />
                      </div>
                    </div>
                  </div>
                }
              } @else {
                <div class="wm-failed-box">
                  <p>{{ item.error || 'Processing failed for this image.' }}</p>
                </div>
              }
            }

            @if (sess.items.length > 1) {
              <div class="wm-batch-strip" [attr.aria-label]="'watermark-remover.wmRemoverOutput.batchResultsAria' | transloco">
                @for (it of sess.items; track it.fileId; let i = $index) {
                  <button
                    type="button"
                    class="wm-batch-chip"
                    [class.is-active]="state.selectedResultIndex() === i"
                    (click)="state.selectedResultIndex.set(i)"
                  >
                    <span translate="no">{{ it.originalFilename }}</span>
                  </button>
                }
              </div>
            }
          </section>

          <!-- Right: Details & Export Panel (Exact equal fixed height) -->
          <aside class="wm-panel wm-details-panel" [attr.aria-label]="'watermark-remover.wmRemoverOutput.watermarkCleaningDetailsAria' | transloco">
            <div class="wm-details-body">
              <div>
                <h3 class="wm-panel-title">{{ 'watermark-remover.wmRemoverOutput.cleaningSummary' | transloco }}</h3>
                <p class="wm-subtitle">{{ 'watermark-remover.wmRemoverOutput.processedCleanlyAndSavedInYour' | transloco }}</p>
              </div>

              @if (selectedItem()?.warning; as warn) {
                <ts-error-banner
                  variant="warning"
                  [title]="'watermark-remover.wmRemoverOutput.inspectDetailTitle' | transloco"
                  [message]="warn"
                />
              }

              @if (selectedItem(); as item) {
                <div class="wm-info-list">
                  <div class="wm-info-row">
                    <span>{{ 'watermark-remover.wmRemoverOutput.file' | transloco }}</span>
                    <strong class="wm-ellipsis" translate="no" [title]="item.originalFilename">{{ item.originalFilename }}</strong>
                  </div>
                  <div class="wm-info-row">
                    <span>{{ 'watermark-remover.wmRemoverOutput.pipeline' | transloco }}</span>
                    <strong>{{ item.methodUsed || sess.mode }}</strong>
                  </div>
                  <div class="wm-info-row">
                    <span>{{ 'watermark-remover.exportModal.format' | transloco }}</span>
                    <strong class="font-mono uppercase">{{ item.outputFormat }}</strong>
                  </div>
                  <div class="wm-info-row">
                    <span>{{ 'watermark-remover.wmRemoverOutput.batchCount' | transloco }}</span>
                    <strong class="font-mono">{{ sess.completedFiles }} / {{ sess.totalFiles }}</strong>
                  </div>
                </div>

                @if (item.detectedRegions.length > 0) {
                  <div class="wm-sub-block">
                    <span class="wm-sub-label">{{ 'watermark-remover.wmRemoverOutput.maskedRegions' | transloco : { v0: (item.detectedRegions.length) } }}</span>
                    <div class="wm-regions-wrap">
                      @for (r of item.detectedRegions; track $index) {
                        <span class="wm-region-pill font-mono">{{ r.source | uppercase }}</span>
                      }
                    </div>
                  </div>
                }
              }

              <div class="wm-reedit-box">
                <span class="wm-sub-label">{{ 'watermark-remover.wmRemoverOutput.needAnotherPass' | transloco }}</span>
                <p class="wm-subtitle">{{ 'watermark-remover.wmRemoverOutput.adjustYourBrushOrRectangleMask' | transloco }}</p>
                <button
                  type="button"
                  hlmBtn variant="outline"
                  size="sm"
                  class="wm-btn-ghost"
                  (click)="adjustMask()"
                >
                  <ts-icon name="brush" [size]="14" />
                  <span>{{ 'watermark-remover.wmRemoverOutput.adjustMaskAmpReRun' | transloco }}</span>
                </button>
              </div>
            </div>

            @if (selectedItem()?.resultUrl; as resUrl) {
              <a
                [href]="resUrl"
                [download]="downloadFilename(selectedItem()!.originalFilename, selectedItem()!.outputFormat)"
                class="wm-primary-cta"
                (click)="onDownloadClick()"
              >
                <ts-icon name="download" [size]="16" />
                <span>{{ 'watermark-remover.output.downloadCount' | transloco : { count: (selectedItem()!.outputFormat | uppercase) } }}</span>
              </a>
            }
          </aside>
        </div>
      </div>
    }
  `,
  styles: [`
    :host {
      display: flex;
      flex-direction: column;
      width: 100%;
      height: 100%;
      min-height: 0;
      flex: 1 1 0%;
    }
    .wm-output-layout {
      width: 100%;
      max-width: 1240px;
      height: 100%;
      min-height: 0;
      flex: 1 1 0%;
      margin: 0 auto;
      display: flex;
      flex-direction: column;
      gap: 12px;
      overflow: hidden;
    }
    .wm-output-grid {
      flex: 1 1 0%;
      min-height: 0;
      display: grid;
      grid-template-columns: minmax(0, 1.55fr) 340px;
      grid-template-rows: minmax(0, 1fr);
      gap: 16px;
      align-items: stretch;
    }
    .wm-panel {
      height: 100%;
      min-height: 0;
      box-sizing: border-box;
      background: var(--ts-surface-raised, var(--bg-card));
      border: 1px solid var(--border);
      border-radius: 18px;
      padding: 16px;
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }
    .wm-compare-panel {
      gap: 10px;
      background: transparent;
      border-color: transparent;
      box-shadow: none;
      padding: 6px 4px;
    }
    .wm-stage-header {
      flex-shrink: 0;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
      padding-bottom: 10px;
      border-bottom: 1px solid color-mix(in srgb, var(--border) 65%, transparent);
    }
    .wm-header-left, .wm-header-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .wm-btn-ghost { border-radius: 10px !important; font-weight: 600 !important; }
    .wm-title {
      margin: 0;
      font-size: 15px;
      font-weight: 700;
      color: var(--text);
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      outline: none;
    }
    .sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      padding: 0;
      margin: -1px;
      overflow: hidden;
      clip: rect(0, 0, 0, 0);
      white-space: nowrap;
      border: 0;
    }
    .wm-meta-badge {
      font-size: 11.5px;
      padding: 2px 8px;
      border-radius: 999px;
      background: var(--ts-surface-inset, var(--bg));
      border: 1px solid var(--border);
      color: var(--text-2);
    }
    .wm-subtitle { margin: 3px 0 0; font-size: 12px; color: var(--text-2); line-height: 1.4; }
    .wm-download-btn,
    .wm-download-btn:visited {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      height: 34px;
      padding: 0 14px;
      border-radius: 10px;
      background: var(--accent);
      color: var(--accent-ink, #ffffff) !important;
      font-size: 13px;
      font-weight: 700;
      text-decoration: none;
      transition: background-color 140ms ease, transform 140ms ease;
    }
    .wm-download-btn:hover,
    .wm-download-btn:focus-visible {
      background: var(--accent-strong, #1d4ed8);
      color: var(--accent-ink, #ffffff) !important;
      transform: translateY(-1px);
    }
    .wm-download-btn.is-zip { background: var(--accent-strong, #1d4ed8); }
    .wm-download-btn.is-zip:hover { filter: brightness(0.92); color: var(--accent-ink, #ffffff) !important; }
    .wm-compare-toolbar {
      flex-shrink: 0;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }
    .wm-view-tabs, .wm-zoom-controls {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }
    .wm-pill {
      padding: 5px 11px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--bg));
      color: var(--text);
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }
    .wm-pill.is-active {
      background: var(--accent);
      border-color: var(--accent);
      color: var(--accent-ink);
    }
    .wm-value-chip {
      font-size: 12px;
      font-weight: 700;
      color: var(--accent-strong);
      background: var(--accent-soft);
      padding: 2px 8px;
      border-radius: 999px;
    }
    .wm-stage-well {
      flex: 1 1 0%;
      min-height: 0;
      width: 100%;
      box-sizing: border-box;
      padding: 14px;
      border-radius: 14px;
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--bg));
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
    }
    .wm-stage-inner {
      width: 100%;
      height: 100%;
      min-height: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      container-type: size;
    }
    .wm-compare-frame {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      max-width: 100%;
      max-height: 100%;
      border-radius: 10px;
      overflow: hidden;
      user-select: none;
      touch-action: none;
      cursor: ew-resize;
      box-shadow: 0 8px 26px rgba(0, 0, 0, 0.16);
      line-height: 0;
    }
    .wm-compare-img {
      display: block;
      max-width: 100cqw;
      max-height: 100cqh;
      width: auto;
      height: auto;
      object-fit: contain;
      pointer-events: none;
    }
    .wm-before-clip {
      position: absolute;
      inset: 0;
      pointer-events: none;
    }
    .wm-before-clip .wm-compare-img {
      width: 100%;
      height: 100%;
      max-height: none;
    }
    .wm-slider-line {
      position: absolute;
      top: 0;
      bottom: 0;
      width: 2px;
      background: var(--accent);
      transform: translateX(-50%);
      pointer-events: none;
    }
    .wm-slider-handle {
      position: absolute;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%);
      width: 32px;
      height: 32px;
      border-radius: 999px;
      background: var(--accent);
      color: var(--accent-ink);
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 2px 10px rgba(0, 0, 0, 0.35);
    }
    .wm-corner-tag {
      position: absolute;
      top: 10px;
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 700;
      line-height: 1.1;
      background: rgba(15, 23, 42, 0.72);
      color: #fff;
      pointer-events: none;
    }
    .wm-corner-tag.is-left { left: 10px; }
    .wm-corner-tag.is-right { right: 10px; }
    .wm-side-by-side {
      flex: 1 1 0%;
      min-height: 0;
      display: grid;
      grid-template-columns: 1fr 1fr;
      grid-template-rows: minmax(0, 1fr);
      gap: 12px;
    }
    .wm-zoom-pane {
      display: flex;
      flex-direction: column;
      gap: 6px;
      min-width: 0;
      min-height: 0;
      height: 100%;
    }
    .wm-pane-label { flex-shrink: 0; font-size: 12px; font-weight: 700; color: var(--text-2); }
    .wm-scroll-viewport {
      flex: 1 1 0%;
      min-height: 0;
      width: 100%;
      overflow: auto;
      border: 1px solid var(--border);
      border-radius: 10px;
      background: var(--ts-surface-inset, var(--bg));
    }
    .wm-pixel-img {
      display: block;
      max-width: none;
      image-rendering: pixelated;
    }
    .wm-batch-strip { flex-shrink: 0; display: flex; flex-wrap: wrap; gap: 6px; }
    .wm-batch-chip {
      padding: 6px 10px;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--bg));
      color: var(--text);
      font-size: 12px;
      cursor: pointer;
    }
    .wm-batch-chip.is-active {
      background: var(--accent-soft);
      border-color: var(--accent-border);
      color: var(--accent-strong);
      font-weight: 700;
    }
    .wm-details-panel { justify-content: space-between; gap: 14px; }
    .wm-details-body {
      flex: 1 1 0%;
      min-height: 0;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .wm-panel-title { margin: 0; font-size: 15px; font-weight: 700; color: var(--text); }
    .wm-info-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 12px;
      border-radius: 12px;
      background: var(--ts-surface-inset, var(--bg));
      border: 1px solid var(--border);
    }
    .wm-info-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      font-size: 12.5px;
      color: var(--text-2);
    }
    .wm-info-row strong { color: var(--text); font-weight: 600; }
    .wm-ellipsis {
      max-width: 170px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .wm-sub-block { display: flex; flex-direction: column; gap: 8px; }
    .wm-sub-label { font-size: 12.5px; font-weight: 700; color: var(--text); }
    .wm-regions-wrap { display: flex; flex-wrap: wrap; gap: 6px; }
    .wm-region-pill {
      font-size: 11px;
      padding: 3px 9px;
      border-radius: 999px;
      background: var(--accent-soft);
      border: 1px solid var(--accent-border);
      color: var(--accent-strong);
    }
    .wm-reedit-box {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 8px;
      padding: 12px;
      border-radius: 12px;
      background: var(--ts-surface-inset, var(--bg));
      border: 1px solid var(--border);
    }
    .wm-primary-cta,
    .wm-primary-cta:visited {
      flex-shrink: 0;
      width: 100%;
      height: 44px;
      background: var(--accent);
      color: var(--accent-ink, #ffffff) !important;
      font-weight: 700;
      font-size: 14px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      border-radius: 12px;
      text-decoration: none;
      transition: background-color 140ms ease, transform 140ms ease;
    }
    .wm-primary-cta:hover,
    .wm-primary-cta:focus-visible {
      background: var(--accent-strong, #1d4ed8);
      color: var(--accent-ink, #ffffff) !important;
      transform: translateY(-1px);
    }
    @media (max-width: 960px) {
      .wm-output-layout { height: auto; overflow: visible; }
      .wm-output-grid { grid-template-columns: 1fr; grid-template-rows: auto; height: auto; }
      .wm-panel { height: auto; overflow: visible; }
      .wm-stage-well { min-height: 280px; height: 360px; }
      .wm-side-by-side { grid-template-columns: 1fr; height: auto; }
      .wm-scroll-viewport { height: 280px; flex: none; }
      .wm-details-body { overflow: visible; }
    }
  `],
})
export class WmRemoverOutputComponent implements OnInit {
  private readonly router = inject(Router);
  private readonly feedbackCtx = inject(FeedbackContextService, { optional: true });
  readonly cloudGoogleDrive = inject(CloudGoogleDriveService, { optional: true });
  readonly cloudDropbox = inject(CloudDropboxService, { optional: true });
  readonly state = inject(WmRemoverStateService);
  readonly selectedItem = computed(() => this.state.selectedResultItem());

  readonly viewMode = signal<'slider' | 'zoom'>('slider');
  readonly sliderPct = signal<number>(50);
  readonly zoomFactor = signal<number>(2);
  readonly zoomLevels = [1, 2, 4, 6];

  private isDragging = false;
  private syncingScroll = false;

  async ngOnInit(): Promise<void> {
    if (!this.state.localSession()) {
      const restored = await this.state.restoreFromIndexedDbIfEmpty();
      if (!restored) {
        this.state.noticeMessage.set('No cleaned image yet. Upload an image and mark the watermark first.');
        void this.state.navigate(this.router, '');
      }
    }
  }

  downloadFilename(original: string, fmt: string): string {
    const base = original.replace(/\.[^.]+$/, '');
    return `${base}-cleaned.${fmt}`;
  }

  onDownloadClick(): void {
    this.feedbackCtx?.triggerSuccessEvent('watermark_download_success');
  }

  async saveToCloud(provider: 'google' | 'dropbox'): Promise<void> {
    const item = this.selectedItem();
    if (!item?.resultUrl) return;
    try {
      const resp = await fetch(item.resultUrl);
      if (!resp.ok) return;
      const blob = await resp.blob();
      const fileName = this.downloadFilename(item.originalFilename, item.outputFormat);
      if (provider === 'google' && this.cloudGoogleDrive) {
        await this.cloudGoogleDrive.openExportModal({ title: 'Save cleaned image to Google Drive', files: [{ blob, fileName }] });
      } else if (provider === 'dropbox' && this.cloudDropbox) {
        await this.cloudDropbox.openExportModal({ title: 'Save cleaned image to Dropbox', files: [{ blob, fileName }] });
      }
    } catch {
      this.state.errorMessage.set(tKey('watermark-remover.wmRemoverOutput.couldNotPrepareImageForCloud'));
    }
  }

  onSliderPointerDown(event: PointerEvent): void {
    this.isDragging = true;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    this.updateSlider(event);
  }

  onSliderPointerMove(event: PointerEvent): void {
    if (!this.isDragging) return;
    this.updateSlider(event);
  }

  onSliderPointerUp(): void {
    this.isDragging = false;
  }

  private updateSlider(event: PointerEvent): void {
    const el = event.currentTarget as HTMLElement;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = Math.max(0, Math.min(100, Math.round(((event.clientX - rect.left) / rect.width) * 100)));
    this.sliderPct.set(pct);
  }

  syncScroll(source: 'left' | 'right', left: HTMLElement, right: HTMLElement): void {
    if (this.syncingScroll) return;
    this.syncingScroll = true;
    const src = source === 'left' ? left : right;
    const dst = source === 'left' ? right : left;
    dst.scrollLeft = src.scrollLeft;
    dst.scrollTop = src.scrollTop;
    requestAnimationFrame(() => {
      this.syncingScroll = false;
    });
  }

  adjustMask(): void {
    if (this.state.hasFiles()) {
      void this.state.navigate(this.router, 'upload');
    } else {
      void this.state.navigate(this.router, '');
    }
  }

  startOver(): void {
    this.state.resetAll();
    void this.state.navigate(this.router, '');
  }
}
