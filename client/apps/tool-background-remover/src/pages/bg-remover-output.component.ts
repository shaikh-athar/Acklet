// apps/tool-background-remover/src/pages/bg-remover-output.component.ts
import { Component, ChangeDetectionStrategy, OnInit, computed, effect, inject, signal, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import {
  CloudDropboxService,
  CloudGoogleDriveService,
  FeedbackContextService,
  HlmButton,
  ToastService,
  ToolI18nService,
  TsDropboxButtonComponent,
  TsIconComponent,
} from '@acklet/tool-shell';
import {
  BG_REMOVER_LIMITS,
  BgType,
  GRADIENT_PRESETS,
  SOLID_COLOR_PRESETS,
} from '../models/bg-remover.models';
import { BgRemoverStateService } from '../services/bg-remover-state.service';

import { TranslocoPipe } from '@jsverse/transloco';
import { tKey } from '@acklet/shared';
@Component({
  selector: 'app-bg-remover-output',
  standalone: true,
  imports: [CommonModule, HlmButton, TsIconComponent, TsDropboxButtonComponent, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (state.localSession(); as sess) {
      <div class="bg-output-layout">
        <div class="bg-output-grid">
          <!-- Left: Comparison Stage -->
          <section class="bg-panel bg-compare-panel" [attr.aria-label]="'background-remover.bgRemoverOutput.beforeAndAfterComparisonAria' | transloco">
            <header class="bg-stage-header">
              <div class="bg-header-left">
                <button type="button" hlmBtn variant="outline" size="sm" class="bg-btn-ghost" (click)="backToInput()">
                  <ts-icon name="arrow-left" [size]="15" />
                  <span>{{ 'background-remover.bgRemoverOutput.adjust' | transloco }}</span>
                </button>
                <div class="bg-title-col">
                  <h1 class="bg-title" tabindex="-1">
                    <span class="sr-only">{{ 'background-remover.bgRemoverOutput.backgroundRemoverOutput' | transloco }} </span>{{ 'background-remover.bgRemoverOutput.cutoutReady' | transloco }}
                  </h1>
                </div>
              </div>

              <div class="bg-header-actions">
                <button type="button" hlmBtn variant="outline" size="sm" class="bg-btn-ghost" (click)="startOver()">
                  <ts-icon name="rotate-ccw" [size]="14" />
                  <span>{{ 'background-remover.bgRemoverOutput.startOver' | transloco }}</span>
                </button>

                @if (selectedItem()?.resultUrl; as resUrl) {
                  <a
                    [href]="resUrl"
                    [download]="downloadFilename(selectedItem()!.originalFilename)"
                    class="bg-download-btn"
                    (click)="onDownloadClick()"
                  >
                    <ts-icon name="download" [size]="15" />
                    <span>{{ 'background-remover.bgRemoverOutput.downloadPng' | transloco }}</span>
                  </a>
                }

                @if (sess.zipUrl) {
                  <a
                    [href]="sess.zipUrl"
                    download="background-removed-batch.zip"
                    class="bg-download-btn is-zip"
                    (click)="onDownloadClick()"
                  >
                    <ts-icon name="download" [size]="15" />
                    <span>{{ 'background-remover.bgRemoverOutput.allZip' | transloco }}</span>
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
                <div class="bg-compare-toolbar">
                  <span class="bg-compare-label">{{ 'background-remover.bgRemoverOutput.dragSliderToCompareOriginalVs' | transloco }}</span>
                  <span class="bg-value-chip font-mono">{{ sliderPct() }}%</span>
                </div>

                <div class="bg-stage-well">
                  <div class="bg-stage-inner">
                    <div
                      class="bg-compare-frame"
                      [class.is-checkerboard]="sess.bgType === 'transparent'"
                      (pointerdown)="onSliderPointerDown($event)"
                      (pointermove)="onSliderPointerMove($event)"
                      (pointerup)="onSliderPointerUp()"
                      (pointercancel)="onSliderPointerUp()"
                    >
                      <img
                        [src]="item.resultUrl"
                        [attr.alt]="'background-remover.bgRemoverOutput.backgroundRemovedOutput' | transloco"
                        class="bg-compare-img"
                        draggable="false"
                      />
                      <div class="bg-before-clip" [style.clip-path]="'inset(0 ' + (100 - sliderPct()) + '% 0 0)'">
                        <img
                          [src]="item.originalUrl"
                          [attr.alt]="'background-remover.bgRemoverOutput.originalInputImage' | transloco"
                          class="bg-compare-img"
                          draggable="false"
                        />
                      </div>
                      <div class="bg-slider-line" [style.left.%]="sliderPct()">
                        <div class="bg-slider-handle">
                          <ts-icon name="arrow-left-right" [size]="14" />
                        </div>
                      </div>
                      <span class="bg-corner-tag is-left">{{ 'common.formats.original' | transloco }}</span>
                      <span class="bg-corner-tag is-right">{{ 'background-remover.bgRemoverOutput.cutout' | transloco }}</span>
                    </div>
                  </div>
                </div>
              } @else {
                <div class="bg-failed-box">
                  <p>{{ item.error || 'This image failed to process.' }}</p>
                </div>
              }
            }

            @if (sess.items.length > 1) {
              <div class="bg-batch-strip" [attr.aria-label]="'background-remover.bgRemoverOutput.batchResultsAria' | transloco">
                @for (it of sess.items; track it.fileId; let i = $index) {
                  <button
                    type="button"
                    class="bg-batch-chip"
                    [class.is-active]="state.selectedResultIndex() === i"
                    (click)="state.selectedResultIndex.set(i)"
                  >
                    <span translate="no">{{ it.originalFilename }}</span>
                  </button>
                }
              </div>
            }
          </section>

          <!-- Right: Live Background Replacement Panel (Exact equal fixed height) -->
          <aside class="bg-panel bg-backdrop-panel" [attr.aria-label]="'background-remover.bgRemoverOutput.replaceBackgroundAria' | transloco">
            <div class="bg-backdrop-body">
              <div>
                <h3 class="bg-panel-title">{{ 'background-remover.bgRemoverOutput.replaceBackground' | transloco }}</h3>
              </div>

              <div class="bg-type-pills">
                <button
                  type="button"
                  class="bg-pill"
                  [class.is-active]="sess.bgType === 'transparent'"
                  [disabled]="state.isRecomposing()"
                  (click)="applyBg('transparent', '')"
                >
                  {{ 'background-remover.bgRemoverOutput.transparent' | transloco }}
                </button>
                <button
                  type="button"
                  class="bg-pill"
                  [class.is-active]="sess.bgType === 'color'"
                  [disabled]="state.isRecomposing()"
                  (click)="applyBg('color', state.bgValue().startsWith('#') ? state.bgValue() : '#FFFFFF')"
                >
                  {{ 'background-remover.bgRemoverOutput.solidColor' | transloco }}
                </button>
                <button
                  type="button"
                  class="bg-pill"
                  [class.is-active]="sess.bgType === 'gradient'"
                  [disabled]="state.isRecomposing()"
                  (click)="applyBg('gradient', gradientPresets[0].value)"
                >
                  {{ 'background-remover.bgRemoverOutput.gradient' | transloco }}
                </button>
                <button
                  type="button"
                  class="bg-pill"
                  [class.is-active]="sess.bgType === 'image'"
                  [disabled]="state.isRecomposing()"
                  (click)="bgFileInput.click()"
                >
                  {{ 'background-remover.bgRemoverOutput.customImage' | transloco }}
                </button>
              </div>

              <input
                #bgFileInput
                type="file"
                [accept]="limits.acceptedFormatsAttr"
                class="bg-hidden-input"
                (change)="onUploadCustomBg($event)"
              />

              <div class="bg-sub-block">
                <span class="bg-sub-label">{{ 'background-remover.bgRemoverOutput.solidColors' | transloco }}</span>
                <div class="bg-swatches">
                  @for (c of colorPresets; track c) {
                    <button
                      type="button"
                      class="bg-swatch"
                      [style.background]="c"
                      [class.is-active]="sess.bgType === 'color' && sess.bgValue === c"
                      [disabled]="state.isRecomposing()"
                      (click)="applyBg('color', c)"
                      [attr.aria-label]="'Solid color ' + c"
                    ></button>
                  }
                  <label class="bg-color-picker-btn" [attr.title]="'background-remover.bgRemoverInput.pickCustomSolidColorTitle' | transloco">
                    <span class="bg-color-wheel" aria-hidden="true"></span>
                    <ts-icon name="pipette" [size]="13" />
                    <span class="bg-color-picker-label font-mono">{{ activeColorHex(sess.bgValue) }}</span>
                    <input
                      type="color"
                      class="bg-color-picker-native"
                      [value]="activeColorHex(sess.bgValue)"
                      (input)="applyBg('color', $any($event.target).value.toUpperCase())"
                      [attr.aria-label]="'background-remover.bgRemoverInput.pickCustomSolidColorTitle' | transloco"
                    />
                  </label>
                </div>
              </div>

              <div class="bg-sub-block">
                <span class="bg-sub-label">{{ 'background-remover.bgRemoverOutput.studioGradients' | transloco }}</span>
                <div class="bg-swatches">
                  @for (g of gradientPresets; track g.id) {
                    <button
                      type="button"
                      class="bg-swatch"
                      [style.background]="toCssGradient(g.value)"
                      [class.is-active]="sess.bgType === 'gradient' && sess.bgValue === g.value"
                      [disabled]="state.isRecomposing()"
                      (click)="applyBg('gradient', g.value)"
                      [title]="g.label"
                    ></button>
                  }
                </div>
              </div>
            </div>

            @if (selectedItem()?.resultUrl; as resUrl) {
              <a
                [href]="resUrl"
                [download]="downloadFilename(selectedItem()!.originalFilename)"
                class="bg-primary-cta"
                (click)="onDownloadClick()"
              >
                <ts-icon name="download" [size]="16" />
                <span>{{ 'background-remover.bgRemoverOutput.downloadPng' | transloco }}</span>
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
    .bg-hidden-input { display: none; }
    .bg-output-layout {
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
    .bg-output-grid {
      flex: 1 1 0%;
      min-height: 0;
      display: grid;
      grid-template-columns: minmax(0, 1.55fr) 340px;
      grid-template-rows: minmax(0, 1fr);
      gap: 16px;
      align-items: stretch;
    }
    .bg-panel {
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
    .bg-compare-panel {
      gap: 10px;
      background: transparent;
      border-color: transparent;
      box-shadow: none;
      padding: 6px 4px;
    }
    .bg-stage-header {
      flex-shrink: 0;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
      padding-bottom: 12px;
      border-bottom: 1px solid color-mix(in srgb, var(--border) 65%, transparent);
    }
    .bg-header-left, .bg-header-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .bg-btn-ghost { border-radius: 10px !important; font-weight: 600 !important; }
    .bg-title {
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
    .bg-meta-badge {
      font-size: 11.5px;
      padding: 2px 8px;
      border-radius: 999px;
      background: var(--ts-surface-inset, var(--bg));
      border: 1px solid var(--border);
      color: var(--text-2);
    }
    .bg-subtitle { margin: 3px 0 0; font-size: 12px; color: var(--text-2); }
    .bg-download-btn,
    .bg-download-btn:visited {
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
    .bg-download-btn:hover,
    .bg-download-btn:focus-visible {
      background: var(--accent-strong, #1d4ed8);
      color: var(--accent-ink, #ffffff) !important;
      transform: translateY(-1px);
    }
    .bg-download-btn.is-zip { background: var(--accent-strong, #1d4ed8); }
    .bg-download-btn.is-zip:hover { filter: brightness(0.92); color: var(--accent-ink, #ffffff) !important; }
    .bg-compare-toolbar {
      flex-shrink: 0;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .bg-compare-label { font-size: 12px; font-weight: 600; color: var(--text-2); }
    .bg-value-chip {
      font-size: 12px;
      font-weight: 700;
      color: var(--accent-strong);
      background: var(--accent-soft);
      padding: 2px 8px;
      border-radius: 999px;
    }
    .bg-stage-well {
      flex: 1 1 0%;
      min-height: 0;
      width: 100%;
      box-sizing: border-box;
      padding: 6px 0;
      border-radius: 14px;
      border: none;
      background: transparent;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
    }
    .bg-stage-inner {
      width: 100%;
      height: 100%;
      min-height: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      container-type: size;
    }
    .bg-compare-frame {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      max-width: 100%;
      max-height: 100%;
      border-radius: 12px;
      border: 1px solid var(--border);
      overflow: hidden;
      user-select: none;
      touch-action: none;
      cursor: ew-resize;
      background: var(--ts-surface-raised, var(--bg-card));
      box-shadow: 0 10px 30px rgba(0, 0, 0, 0.14);
      line-height: 0;
    }
    .bg-compare-frame.is-checkerboard {
      background-color: var(--ts-surface-inset, #f8fafc);
      background-image:
        linear-gradient(45deg, rgba(128, 128, 128, 0.16) 25%, transparent 25%),
        linear-gradient(-45deg, rgba(128, 128, 128, 0.16) 25%, transparent 25%),
        linear-gradient(45deg, transparent 75%, rgba(128, 128, 128, 0.16) 75%),
        linear-gradient(-45deg, transparent 75%, rgba(128, 128, 128, 0.16) 75%);
      background-size: 20px 20px;
      background-position: 0 0, 0 10px, 10px -10px, -10px 0;
    }
    .bg-compare-img {
      display: block;
      max-width: 100cqw;
      max-height: 100cqh;
      width: auto;
      height: auto;
      object-fit: contain;
      pointer-events: none;
    }
    .bg-before-clip {
      position: absolute;
      inset: 0;
      pointer-events: none;
    }
    .bg-before-clip .bg-compare-img {
      width: 100%;
      height: 100%;
      max-height: none;
    }
    .bg-slider-line {
      position: absolute;
      top: 0;
      bottom: 0;
      width: 2px;
      background: var(--accent);
      transform: translateX(-50%);
      pointer-events: none;
    }
    .bg-slider-handle {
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
    .bg-corner-tag {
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
    .bg-corner-tag.is-left { left: 10px; }
    .bg-corner-tag.is-right { right: 10px; }
    .bg-batch-strip { flex-shrink: 0; display: flex; flex-wrap: wrap; gap: 6px; }
    .bg-batch-chip {
      padding: 6px 10px;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--bg));
      color: var(--text);
      font-size: 12px;
      cursor: pointer;
    }
    .bg-batch-chip.is-active {
      background: var(--accent-soft);
      border-color: var(--accent-border);
      color: var(--accent-strong);
      font-weight: 700;
    }
    .bg-backdrop-panel { justify-content: space-between; gap: 14px; }
    .bg-backdrop-body {
      flex: 1 1 0%;
      min-height: 0;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .bg-panel-title { margin: 0; font-size: 15px; font-weight: 700; color: var(--text); }
    .bg-sub-block { display: flex; flex-direction: column; gap: 8px; }
    .bg-sub-label { font-size: 12.5px; font-weight: 700; color: var(--text); }
    .bg-type-pills { display: grid; grid-template-columns: repeat(2, 1fr); gap: 6px; }
    .bg-pill {
      padding: 7px 10px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--bg));
      color: var(--text);
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
      text-align: center;
    }
    .bg-pill.is-active {
      background: var(--accent);
      border-color: var(--accent);
      color: var(--accent-ink);
    }
    .bg-swatches { display: flex; align-items: center; flex-wrap: wrap; gap: 7px; }
    .bg-swatch {
      width: 28px;
      height: 28px;
      border-radius: 8px;
      border: 1.5px solid color-mix(in srgb, var(--text) 18%, transparent);
      cursor: pointer;
      transition: transform 120ms ease, border-color 120ms ease;
    }
    .bg-swatch:hover { transform: translateY(-1px); border-color: var(--accent); }
    .bg-swatch.is-active {
      border-color: var(--accent);
      box-shadow: 0 0 0 2px var(--accent-soft);
    }
    .bg-color-picker-btn {
      position: relative;
      height: 28px;
      padding: 0 10px 0 6px;
      border-radius: 8px;
      border: 1.5px solid var(--border);
      background: var(--ts-surface-inset, var(--bg));
      color: var(--text);
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 11.5px;
      font-weight: 600;
      cursor: pointer;
      overflow: hidden;
      transition: border-color 140ms ease, background-color 140ms ease;
    }
    .bg-color-picker-btn:hover {
      border-color: var(--accent);
      background: var(--accent-soft);
    }
    .bg-color-wheel {
      width: 16px;
      height: 16px;
      border-radius: 999px;
      flex-shrink: 0;
      background: conic-gradient(#EF4444, #F59E0B, #10B981, #06B6D4, #3B82F6, #8B5CF6, #EC4899, #EF4444);
      border: 1px solid rgba(0, 0, 0, 0.14);
    }
    .bg-color-picker-label {
      color: var(--text);
      letter-spacing: 0.01em;
    }
    .bg-color-picker-native {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      opacity: 0;
      cursor: pointer;
    }
    .bg-primary-cta,
    .bg-primary-cta:visited {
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
    .bg-primary-cta:hover,
    .bg-primary-cta:focus-visible {
      background: var(--accent-strong, #1d4ed8);
      color: var(--accent-ink, #ffffff) !important;
      transform: translateY(-1px);
    }
    @media (max-width: 960px) {
      .bg-output-layout { height: auto; overflow: visible; }
      .bg-output-grid { grid-template-columns: 1fr; grid-template-rows: auto; height: auto; }
      .bg-panel { height: auto; overflow: visible; }
      .bg-stage-well { min-height: 280px; height: 360px; }
      .bg-backdrop-body { overflow: visible; }
    }
  `],
})
export class BgRemoverOutputComponent implements OnInit {
  private readonly router = inject(Router);
  private readonly feedbackCtx = inject(FeedbackContextService, { optional: true });
  private readonly toast = inject(ToastService, { optional: true });
  private readonly i18n = inject(ToolI18nService, { optional: true });
  readonly cloudGoogleDrive = inject(CloudGoogleDriveService, { optional: true });
  readonly cloudDropbox = inject(CloudDropboxService, { optional: true });
  readonly state = inject(BgRemoverStateService);
  readonly limits = BG_REMOVER_LIMITS;
  readonly colorPresets = SOLID_COLOR_PRESETS;
  readonly gradientPresets = GRADIENT_PRESETS;
  readonly selectedItem = computed(() => this.state.selectedResultItem());

  readonly sliderPct = signal<number>(50);
  private isDraggingSlider = false;

  constructor() {
    effect(() => {
      const err = this.state.errorMessage();
      if (err) {
        untracked(() => {
          const title = this.i18n?.t('background-remover.bgRemoverOutput.couldNotUpdateBackdropTitle') || 'Could not update backdrop';
          this.toast?.error(err, title);
          this.state.errorMessage.set(null);
        });
      }
    });
  }

  async ngOnInit(): Promise<void> {
    if (!this.state.localSession()) {
      const restored = await this.state.restoreFromIndexedDbIfEmpty();
      if (!restored) {
        this.state.noticeMessage.set('No processed cutout yet. Upload an image to remove its background.');
        void this.state.navigate(this.router, '');
      }
    }
  }

  downloadFilename(original: string): string {
    const base = original.replace(/\.[^.]+$/, '');
    return `${base}-no-bg.png`;
  }

  onDownloadClick(): void {
    this.feedbackCtx?.triggerSuccessEvent('background_download_success');
  }

  async saveToCloud(provider: 'google' | 'dropbox'): Promise<void> {
    const item = this.selectedItem();
    if (!item?.resultUrl) return;
    try {
      const resp = await fetch(item.resultUrl);
      if (!resp.ok) return;
      const blob = await resp.blob();
      const fileName = this.downloadFilename(item.originalFilename);
      if (provider === 'google' && this.cloudGoogleDrive) {
        await this.cloudGoogleDrive.openExportModal({ title: 'Save cutout to Google Drive', files: [{ blob, fileName }] });
      } else if (provider === 'dropbox' && this.cloudDropbox) {
        await this.cloudDropbox.openExportModal({ title: 'Save cutout to Dropbox', files: [{ blob, fileName }] });
      }
    } catch {
      this.state.errorMessage.set(tKey('background-remover.bgRemoverOutput.couldNotPrepareImageForCloud'));
    }
  }

  activeColorHex(val: string): string {
    return val && val.startsWith('#') ? val.toUpperCase() : '#FFFFFF';
  }

  toCssGradient(val: string): string {
    const parts = val.split(',').map((p) => p.trim()).filter(Boolean);
    return parts.length >= 3
      ? `linear-gradient(${parts[0]}, ${parts.slice(1).join(', ')})`
      : 'linear-gradient(135deg, #F8FAFC, #E0ECFF, #F3EDE2)';
  }

  async applyBg(type: BgType, value: string): Promise<void> {
    await this.state.recompositeLocally(type, value);
  }

  async onUploadCustomBg(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    input.value = '';
    if (file) {
      await this.state.recompositeLocally('image', '', file);
    }
  }

  onSliderPointerDown(event: PointerEvent): void {
    this.isDraggingSlider = true;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    this.updateSliderFromEvent(event);
  }

  onSliderPointerMove(event: PointerEvent): void {
    if (!this.isDraggingSlider) return;
    this.updateSliderFromEvent(event);
  }

  onSliderPointerUp(): void {
    this.isDraggingSlider = false;
  }

  private updateSliderFromEvent(event: PointerEvent): void {
    const el = event.currentTarget as HTMLElement;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = Math.max(0, Math.min(100, Math.round(((event.clientX - rect.left) / rect.width) * 100)));
    this.sliderPct.set(pct);
  }

  backToInput(): void {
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
