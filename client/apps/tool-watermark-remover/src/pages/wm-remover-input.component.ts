// apps/tool-watermark-remover/src/pages/wm-remover-input.component.ts
import {
  Component,
  ChangeDetectionStrategy,
  ElementRef,
  HostListener,
  OnInit,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import {
  HlmButton,
  TsErrorBannerComponent,
  TsIconComponent,
  TsProgressBarComponent,
} from '@acklet/tool-shell';
import { formatBytes } from '@acklet/shared';
import {
  WM_REMOVER_LIMITS,
  WmDetectedRegion,
  WmMaskTool,
  WmOutputFormat,
  WmRemovalMode,
  WmSensitivity,
} from '../models/wm-remover.models';
import { WmRemoverStateService } from '../services/wm-remover-state.service';

import { TranslocoPipe } from '@jsverse/transloco';
@Component({
  selector: 'app-wm-remover-input',
  standalone: true,
  imports: [CommonModule, HlmButton, TsIconComponent, TsProgressBarComponent, TsErrorBannerComponent, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <input
      #addImagesInput
      type="file"
      multiple [accept]="limits.acceptedFormatsAttr"
      class="wm-hidden-input"
      (change)="onAddFiles($event)"
      aria-hidden="true"
      tabindex="-1"
    />

    @if (state.primaryFile(); as primary) {
      <div class="wm-input-layout" (dragover)="onDragOver($event)" (drop)="onDrop($event)">
        @if (state.errorMessage(); as err) {
          <ts-error-banner
            variant="error"
            [title]="'watermark-remover.wmRemoverInput.detectionProcessingErrorTitle' | transloco"
            [message]="err"
            (dismiss)="state.errorMessage.set(null)"
          />
        }

        <div class="wm-workspace-grid">
          <!-- Left Studio Canvas / Batch Queue (Exact equal height in 100vh) -->
          <section
            class="wm-panel wm-stage-panel"
            [class.is-batch]="state.isBatch() && stageTab() === 'queue'"
            [attr.aria-label]="'watermark-remover.wmRemoverInput.watermarkMaskEditorAria' | transloco"
          >
            <header class="wm-stage-header">
              <div class="wm-stage-header-left">
                <button
                  type="button"
                  hlmBtn variant="outline"
                  size="sm"
                  class="wm-btn-ghost"
                  [disabled]="state.isProcessing()"
                  (click)="goBack()"
                >
                  <ts-icon name="arrow-left" [size]="15" />
                  <span>{{ 'common.actions.back' | transloco }}</span>
                </button>
                <div class="wm-stage-title-wrap">
                  @if (state.isBatch()) {
                    <h1 class="wm-stage-title" tabindex="-1">
                      <span class="sr-only">{{ 'watermark-remover.wmRemoverInput.watermarkRemoverUpload' | transloco }} </span>{{ state.files().length }} {{ 'watermark-remover.input.imagesQueued' | transloco }}
                    </h1>
                    <span class="wm-stage-meta">{{ 'watermark-remover.wmRemoverInput.batchModeZipDownloadReadyAfter' | transloco }}</span>
                  } @else {
                    <h1 class="wm-stage-title" tabindex="-1" [title]="primary.file.name">
                      <span class="sr-only">{{ 'watermark-remover.wmRemoverInput.watermarkRemoverUpload' | transloco }} </span><span translate="no">{{ primary.file.name }}</span>
                    </h1>
                    <span class="wm-stage-meta font-mono">{{ formatSize(primary.sizeBytes) }}</span>
                  }
                </div>
              </div>

              <div class="wm-stage-header-actions">
                @if (state.isBatch()) {
                  <div class="wm-stage-mode-tabs" role="tablist">
                    <button
                      type="button"
                      class="wm-mini-tab"
                      [class.is-active]="stageTab() === 'queue'"
                      (click)="stageTab.set('queue')"
                    >
                      {{ 'watermark-remover.wmRemoverInput.queue' | transloco : { v0: (state.files().length) } }}
                    </button>
                    <button
                      type="button"
                      class="wm-mini-tab"
                      [class.is-active]="stageTab() === 'canvas'"
                      (click)="stageTab.set('canvas')"
                    >
                      {{ 'watermark-remover.wmRemoverInput.maskEditor' | transloco }}
                    </button>
                  </div>
                }

                <button
                  type="button"
                  hlmBtn variant="outline"
                  size="sm"
                  class="wm-btn-ghost"
                  [disabled]="state.isProcessing() || state.isDetecting()"
                  (click)="detectAndPaint()"
                >
                  <ts-icon name="wand-2" [size]="14" />
                  <span>{{ state.isDetecting() ? 'Detecting...' : 'Auto-Detect' }}</span>
                </button>
                <button
                  type="button"
                  hlmBtn variant="outline"
                  size="sm"
                  class="wm-btn-ghost"
                  [disabled]="state.isProcessing() || state.files().length >= limits.maxBatchFiles"
                  (click)="addImagesInput.click()"
                >
                  <ts-icon name="plus" [size]="14" />
                  <span>{{ 'watermark-remover.batchDashboard.addImages' | transloco }}</span>
                </button>
                <button
                  type="button"
                  hlmBtn variant="outline"
                  size="sm"
                  class="wm-btn-ghost"
                  [disabled]="state.isProcessing()"
                  (click)="startOver()"
                >
                  <ts-icon name="rotate-ccw" [size]="14" />
                  <span>{{ 'watermark-remover.comparisonSlider.reset' | transloco }}</span>
                </button>
              </div>
            </header>

            @if (state.isBatch() && stageTab() === 'queue') {
              <div class="wm-gallery-scroll">
                <div class="wm-gallery-grid">
                  @for (item of state.files(); track item.id) {
                    <article class="wm-thumb-card">
                      <div class="wm-thumb-media">
                        <img [src]="item.previewUrl" [alt]="item.file.name" class="wm-thumb-img" />
                        @if (!state.isProcessing()) {
                          <button
                            type="button"
                            class="wm-remove-btn"
                            (click)="removeFile(item.id)"
                            [attr.aria-label]="'Remove ' + item.file.name"
                            [attr.title]="'watermark-remover.batchDashboard.removeImageTitle' | transloco"
                          >
                            <ts-icon name="x" [size]="13" />
                          </button>
                        }
                      </div>
                      <div class="wm-thumb-meta">
                        <span class="wm-thumb-name" translate="no" [title]="item.file.name">{{ item.file.name }}</span>
                        <span class="wm-thumb-specs font-mono">{{ formatSize(item.sizeBytes) }}</span>
                      </div>
                    </article>
                  }
                </div>
              </div>
            } @else {
              <div class="wm-tool-bar">
                <div class="wm-tool-group">
                  <button
                    type="button"
                    class="wm-tool-btn"
                    [class.is-active]="activeTool() === 'brush'"
                    (click)="activeTool.set('brush')"
                  >
                    <ts-icon name="brush" [size]="14" />
                    <span>{{ 'watermark-remover.watermarkToolbar.brush' | transloco }}</span>
                  </button>
                  <button
                    type="button"
                    class="wm-tool-btn"
                    [class.is-active]="activeTool() === 'rect'"
                    (click)="activeTool.set('rect')"
                  >
                    <ts-icon name="square" [size]="14" />
                    <span>{{ 'watermark-remover.watermarkToolbar.rectangle' | transloco }}</span>
                  </button>
                  <button
                    type="button"
                    class="wm-tool-btn"
                    [class.is-active]="activeTool() === 'eraser'"
                    (click)="activeTool.set('eraser')"
                  >
                    <ts-icon name="eraser" [size]="14" />
                    <span>{{ 'watermark-remover.watermarkToolbar.eraser' | transloco }}</span>
                  </button>
                </div>

                @if (activeTool() !== 'rect') {
                  <label class="wm-brush-size">
                    <span>{{ 'watermark-remover.batchDashboard.size' | transloco }}</span>
                    <input
                      type="range"
                      min="8"
                      max="120"
                      [value]="brushSize()"
                      (input)="brushSize.set(+$any($event.target).value)"
                    />
                    <span class="font-mono">{{ brushSize() }}px</span>
                  </label>
                }

                <div class="wm-tool-group">
                  <button
                    type="button"
                    class="wm-tool-btn"
                    [disabled]="undoStack().length === 0"
                    (click)="undo()"
                  >
                    <ts-icon name="undo" [size]="14" />
                    <span>{{ 'watermark-remover.watermarkToolbar.undoAria' | transloco }}</span>
                  </button>
                  <button type="button" class="wm-tool-btn" (click)="clearMask()">
                    <ts-icon name="trash-2" [size]="14" />
                    <span>{{ 'common.actions.clear' | transloco }}</span>
                  </button>
                </div>
              </div>

              <div class="wm-canvas-stage">
                <div class="wm-stage-inner">
                  <div class="wm-canvas-frame">
                    <img
                      #sourceImg
                      [src]="primary.previewUrl"
                      [attr.alt]="'watermark-remover.wmRemoverInput.imageToClean' | transloco"
                      class="wm-source-img"
                      (load)="onImageReady()"
                    />
                    <canvas
                      #maskCanvas
                      class="wm-mask-canvas"
                      (pointerdown)="onPointerDown($event)"
                      (pointermove)="onPointerMove($event)"
                      (pointerup)="onPointerUp($event)"
                      (pointercancel)="onPointerUp($event)"
                    ></canvas>
                  </div>
                </div>
              </div>

              @if (state.detectedRegions().length > 0) {
                <div class="wm-regions-strip">
                  <span class="wm-regions-label">{{ 'watermark-remover.wmRemoverInput.detectedRegionS' | transloco : { v0: (state.detectedRegions().length) } }}</span>
                  @for (reg of state.detectedRegions(); track $index) {
                    <span class="wm-region-pill font-mono">{{ reg.source | uppercase }}</span>
                  }
                </div>
              }
            }
          </section>

          <!-- Right Controls Panel (Exact equal fixed height) -->
          <aside class="wm-panel wm-options-panel" [attr.aria-label]="'watermark-remover.wmRemoverInput.watermarkRemovalSettingsAria' | transloco">
            <div class="wm-options-body">
              <div class="wm-option-block">
                <span class="wm-section-label">{{ 'watermark-remover.wmRemoverInput.removalMode' | transloco }}</span>
                <div class="wm-segmented">
                  <button
                    type="button"
                    class="wm-seg-btn"
                    [class.is-active]="state.mode() === 'inpaint'"
                    [disabled]="state.isProcessing()"
                    (click)="setMode('inpaint')"
                  >
                    <strong>{{ 'watermark-remover.wmRemoverInput.cropInpaint' | transloco }}</strong>
                    <span>{{ 'watermark-remover.wmRemoverInput.lamaOnnxOnCropOnly' | transloco }}</span>
                  </button>
                  <button
                    type="button"
                    class="wm-seg-btn"
                    [class.is-active]="state.mode() === 'semi-transparent'"
                    [disabled]="state.isProcessing()"
                    (click)="setMode('semi-transparent')"
                  >
                    <strong>{{ 'watermark-remover.wmRemoverInput.semiTransparent' | transloco }}</strong>
                    <span>{{ 'watermark-remover.wmRemoverInput.invertSharedBatchMark' | transloco }}</span>
                  </button>
                </div>
              </div>

              <div class="wm-divider"></div>

              <div class="wm-option-block">
                <label class="wm-switch-row" [class.is-disabled]="state.isProcessing()">
                  <span class="wm-switch-text">
                    <strong>{{ 'watermark-remover.wmRemoverInput.ocrTextDetection' | transloco }}</strong>
                    <span>{{ 'watermark-remover.wmRemoverInput.autoLocateTextWatermarks' | transloco }}</span>
                  </span>
                  <input
                    type="checkbox"
                    class="wm-switch-input"
                    [checked]="state.useOcr()"
                    [disabled]="state.isProcessing()"
                    (change)="state.useOcr.set($any($event.target).checked)"
                  />
                  <span class="wm-switch-track" aria-hidden="true">
                    <span class="wm-switch-thumb"></span>
                  </span>
                </label>

                <span class="wm-section-label">{{ 'watermark-remover.wmRemoverInput.autoDetectSensitivity' | transloco }}</span>
                <div class="wm-pills">
                  @for (s of sensitivities; track s) {
                    <button
                      type="button"
                      class="wm-pill"
                      [class.is-active]="state.sensitivity() === s"
                      [disabled]="state.isProcessing()"
                      (click)="setSensitivity(s)"
                    >
                      {{ s | titlecase }}
                    </button>
                  }
                </div>
              </div>

              <div class="wm-divider"></div>

              <div class="wm-option-block">
                <span class="wm-section-label">{{ 'watermark-remover.wmRemoverInput.downloadFormat' | transloco }}</span>
                <div class="wm-format-pills">
                  @for (fmt of formatOptions; track fmt.id) {
                    <button
                      type="button"
                      class="wm-pill"
                      [class.is-active]="state.outputFormat() === fmt.id"
                      [disabled]="state.isProcessing()"
                      (click)="state.outputFormat.set(fmt.id)"
                    >
                      {{ fmt.label }}
                    </button>
                  }
                </div>
              </div>
            </div>

            <div class="wm-cta-wrap">
              @if (state.isProcessing()) {
                <ts-progress-bar
                  [value]="state.progress()"
                  label="Inpainting masked crops at full resolution..."
                  [ariaLabel]="'watermark-remover.wmRemoverInput.watermarkRemovalProgressAria' | transloco"
                />
              } @else {
                <button
                  type="button"
                  hlmBtn class="wm-primary-cta"
                  (click)="submit()"
                >
                  <ts-icon name="wand-2" [size]="16" />
                  <span>{{ state.isBatch() ? 'Clean Batch (' + state.files().length + ')' : 'Remove Watermark' }}</span>
                </button>
              }
            </div>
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
    .wm-hidden-input { display: none; }
    .wm-input-layout {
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
    .wm-workspace-grid {
      flex: 1 1 0%;
      min-height: 0;
      display: grid;
      grid-template-columns: minmax(0, 1.55fr) 360px;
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
    .wm-stage-panel { gap: 10px; }
    .wm-stage-panel.is-batch {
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
      border-bottom: 1px solid var(--border);
    }
    .wm-stage-panel.is-batch .wm-stage-header {
      border-bottom-color: color-mix(in srgb, var(--border) 65%, transparent);
    }
    .wm-stage-header-left,
    .wm-stage-header-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
      flex-wrap: wrap;
    }
    .wm-stage-title-wrap {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }
    .wm-stage-title {
      margin: 0;
      font-size: 14.5px;
      font-weight: 700;
      color: var(--text);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 280px;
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
    .wm-stage-meta {
      font-size: 12px;
      color: var(--text-2);
    }
    .wm-btn-ghost { border-radius: 10px !important; font-weight: 600 !important; }
    .wm-stage-mode-tabs {
      display: inline-flex;
      padding: 2px;
      border-radius: 10px;
      background: var(--ts-surface-inset, var(--bg));
      border: 1px solid var(--border);
      gap: 2px;
    }
    .wm-mini-tab {
      padding: 4px 10px;
      border: none;
      border-radius: 8px;
      background: transparent;
      color: var(--text-2);
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }
    .wm-mini-tab.is-active {
      background: var(--accent);
      color: var(--accent-ink);
    }
    .wm-tool-bar {
      flex-shrink: 0;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }
    .wm-tool-group { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
    .wm-tool-btn {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      height: 30px;
      padding: 0 10px;
      border-radius: 9px;
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--bg));
      color: var(--text);
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }
    .wm-tool-btn.is-active {
      background: var(--accent);
      border-color: var(--accent);
      color: var(--accent-ink);
    }
    .wm-tool-btn:disabled { opacity: 0.45; cursor: not-allowed; }
    .wm-brush-size {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      color: var(--text-2);
    }
    .wm-brush-size input { width: 88px; accent-color: var(--accent); }
    .wm-canvas-stage {
      flex: 1 1 0%;
      min-height: 0;
      width: 100%;
      box-sizing: border-box;
      display: flex;
      justify-content: center;
      align-items: center;
      padding: 10px;
      border-radius: 14px;
      background: var(--ts-surface-inset, var(--bg));
      border: 1px solid var(--border);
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
    .wm-canvas-frame {
      position: relative;
      display: inline-block;
      max-width: 100%;
      max-height: 100%;
      line-height: 0;
      border-radius: 10px;
      overflow: hidden;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.14);
    }
    .wm-source-img {
      display: block;
      max-width: 100cqw;
      max-height: 100cqh;
      width: auto;
      height: auto;
      user-select: none;
      pointer-events: none;
    }
    .wm-mask-canvas {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      cursor: crosshair;
      touch-action: none;
    }
    .wm-regions-strip {
      flex-shrink: 0;
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px;
    }
    .wm-regions-label { font-size: 11.5px; font-weight: 600; color: var(--text-2); }
    .wm-region-pill {
      font-size: 11px;
      padding: 2px 8px;
      border-radius: 999px;
      background: var(--accent-soft);
      border: 1px solid var(--accent-border);
      color: var(--accent-strong);
    }
    .wm-gallery-scroll {
      flex: 1 1 0%;
      min-height: 0;
      overflow-y: auto;
      padding-right: 4px;
    }
    .wm-gallery-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(176px, 1fr));
      gap: 12px;
      align-content: start;
    }
    .wm-thumb-card {
      border: 1px solid var(--border);
      border-radius: 14px;
      overflow: hidden;
      background: var(--ts-surface-raised, var(--bg-card));
      box-shadow: 0 2px 10px rgba(15, 23, 42, 0.04);
    }
    .wm-thumb-media {
      position: relative;
      height: 168px;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 10px;
      background: var(--ts-surface-inset, var(--bg));
      overflow: hidden;
    }
    .wm-thumb-img {
      max-width: 100%;
      max-height: 100%;
      border-radius: 8px;
      object-fit: contain;
    }
    .wm-remove-btn {
      position: absolute;
      top: 8px;
      right: 8px;
      width: 26px;
      height: 26px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: var(--ts-surface-raised);
      color: var(--text);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
    }
    .wm-thumb-meta {
      padding: 9px 11px;
      display: flex;
      flex-direction: column;
      gap: 2px;
      border-top: 1px solid var(--border);
    }
    .wm-thumb-name {
      font-size: 12.5px;
      font-weight: 600;
      color: var(--text);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .wm-thumb-specs { font-size: 11.5px; color: var(--text-2); }
    .wm-options-panel {
      justify-content: space-between;
      gap: 12px;
    }
    .wm-options-body {
      flex: 1 1 0%;
      min-height: 0;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 14px;
      padding-right: 2px;
    }
    .wm-divider { height: 1px; flex-shrink: 0; background: var(--border); }
    .wm-option-block { display: flex; flex-direction: column; gap: 8px; }
    .wm-section-label { font-size: 13px; font-weight: 700; color: var(--text); }
    .wm-segmented { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .wm-seg-btn {
      display: flex;
      flex-direction: column;
      gap: 3px;
      padding: 9px 11px;
      border-radius: 12px;
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--bg));
      color: var(--text);
      text-align: left;
      cursor: pointer;
    }
    .wm-seg-btn strong { font-size: 12.5px; }
    .wm-seg-btn span { font-size: 11px; color: var(--text-2); }
    .wm-seg-btn.is-active {
      background: var(--accent-soft);
      border-color: var(--accent-border);
      color: var(--accent-strong);
    }
    .wm-switch-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 9px 11px;
      border-radius: 12px;
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--bg));
      cursor: pointer;
      position: relative;
    }
    .wm-switch-text { display: flex; flex-direction: column; gap: 1px; }
    .wm-switch-text strong { font-size: 12.5px; color: var(--text); }
    .wm-switch-text span { font-size: 11px; color: var(--text-2); }
    .wm-switch-input { position: absolute; opacity: 0; pointer-events: none; }
    .wm-switch-track {
      width: 38px;
      height: 22px;
      border-radius: 999px;
      background: var(--border);
      padding: 2px;
      display: inline-flex;
      align-items: center;
      flex-shrink: 0;
      transition: background-color 150ms ease;
    }
    .wm-switch-thumb {
      width: 18px;
      height: 18px;
      border-radius: 999px;
      background: #fff;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.25);
      transition: transform 150ms ease;
    }
    .wm-switch-input:checked + .wm-switch-track { background: var(--accent); }
    .wm-switch-input:checked + .wm-switch-track .wm-switch-thumb { transform: translateX(16px); }
    .wm-pills { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
    .wm-format-pills { display: grid; grid-template-columns: repeat(2, 1fr); gap: 6px; }
    .wm-pill {
      padding: 7px 10px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--bg));
      color: var(--text);
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      text-align: center;
    }
    .wm-pill.is-active {
      background: var(--accent);
      border-color: var(--accent);
      color: var(--accent-ink);
    }
    .wm-cta-wrap { flex-shrink: 0; padding-top: 4px; }
    .wm-primary-cta {
      width: 100%;
      height: 44px;
      background: var(--accent) !important;
      color: var(--accent-ink) !important;
      font-weight: 700 !important;
      font-size: 14px !important;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      border-radius: 12px !important;
    }
    @media (max-width: 960px) {
      .wm-input-layout { height: auto; overflow: visible; }
      .wm-workspace-grid { grid-template-columns: 1fr; grid-template-rows: auto; height: auto; }
      .wm-panel { height: auto; overflow: visible; }
      .wm-canvas-stage { min-height: 280px; height: 360px; }
      .wm-options-body { overflow: visible; }
    }
  `],
})
export class WmRemoverInputComponent implements OnInit {
  private readonly router = inject(Router);
  readonly state = inject(WmRemoverStateService);
  readonly limits = WM_REMOVER_LIMITS;

  readonly maskCanvas = viewChild<ElementRef<HTMLCanvasElement>>('maskCanvas');
  readonly stageTab = signal<'canvas' | 'queue'>('canvas');
  readonly activeTool = signal<WmMaskTool>('brush');
  readonly brushSize = signal<number>(28);
  readonly undoStack = signal<ImageData[]>([]);
  readonly manualRegions = signal<WmDetectedRegion[]>([]);

  readonly sensitivities: WmSensitivity[] = ['low', 'medium', 'high'];
  readonly formatOptions: { id: WmOutputFormat; label: string }[] = [
    { id: 'original', label: 'Original' },
    { id: 'png', label: 'PNG' },
    { id: 'jpg', label: 'JPG' },
    { id: 'webp', label: 'WebP' },
  ];

  // Offscreen full-res binary mask (transparent background, white strokes)
  private fullMaskCanvas: HTMLCanvasElement | null = null;
  private isDrawing = false;
  private lastPt: { x: number; y: number } | null = null;
  private rectStart: { x: number; y: number } | null = null;
  private preRectSnapshot: ImageData | null = null;

  ngOnInit(): void {
    if (!this.state.hasFiles()) {
      this.state.noticeMessage.set('Please select one or more JPG, PNG, or WebP images first.');
      void this.state.navigate(this.router, '');
    } else if (this.state.isBatch()) {
      this.stageTab.set('queue');
    }
  }

  onImageReady(): void {
    const primary = this.state.primaryFile();
    const canvasEl = this.maskCanvas()?.nativeElement;
    if (!primary || !canvasEl) return;

    canvasEl.width = primary.width;
    canvasEl.height = primary.height;

    if (!this.fullMaskCanvas || this.fullMaskCanvas.width !== primary.width || this.fullMaskCanvas.height !== primary.height) {
      this.fullMaskCanvas = document.createElement('canvas');
      this.fullMaskCanvas.width = primary.width;
      this.fullMaskCanvas.height = primary.height;
      if (this.state.useOcr()) {
        void this.detectAndPaint();
      } else {
        this.redrawOverlay();
      }
    } else {
      this.redrawOverlay();
    }
  }

  async detectAndPaint(): Promise<void> {
    if (this.stageTab() === 'queue') {
      this.stageTab.set('canvas');
    }
    const regions = await this.state.runAutoDetect();
    if (!this.fullMaskCanvas) return;
    this.pushUndo();
    const ctx = this.fullMaskCanvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#FFFFFF';
    for (const r of regions) {
      ctx.fillRect(r.x, r.y, r.width, r.height);
    }
    this.redrawOverlay();
  }

  onPointerDown(event: PointerEvent): void {
    const canvasEl = this.maskCanvas()?.nativeElement;
    if (!canvasEl || !this.fullMaskCanvas) return;
    canvasEl.setPointerCapture(event.pointerId);
    const pt = this.toNaturalCoords(event, canvasEl);
    this.pushUndo();
    this.isDrawing = true;
    this.lastPt = pt;
    this.rectStart = pt;

    const fullCtx = this.fullMaskCanvas.getContext('2d');
    if (!fullCtx) return;

    if (this.activeTool() === 'rect') {
      this.preRectSnapshot = fullCtx.getImageData(0, 0, this.fullMaskCanvas.width, this.fullMaskCanvas.height);
    } else {
      this.paintStroke(fullCtx, pt, pt);
      this.redrawOverlay();
    }
  }

  onPointerMove(event: PointerEvent): void {
    if (!this.isDrawing || !this.fullMaskCanvas) return;
    const canvasEl = this.maskCanvas()?.nativeElement;
    if (!canvasEl) return;
    const pt = this.toNaturalCoords(event, canvasEl);
    const fullCtx = this.fullMaskCanvas.getContext('2d');
    if (!fullCtx) return;

    if (this.activeTool() === 'rect' && this.rectStart && this.preRectSnapshot) {
      fullCtx.putImageData(this.preRectSnapshot, 0, 0);
      const x = Math.min(this.rectStart.x, pt.x);
      const y = Math.min(this.rectStart.y, pt.y);
      const w = Math.abs(pt.x - this.rectStart.x);
      const h = Math.abs(pt.y - this.rectStart.y);
      fullCtx.fillStyle = '#FFFFFF';
      fullCtx.fillRect(x, y, w, h);
      this.redrawOverlay();
    } else if (this.lastPt) {
      this.paintStroke(fullCtx, this.lastPt, pt);
      this.lastPt = pt;
      this.redrawOverlay();
    }
  }

  onPointerUp(_event: PointerEvent): void {
    if (!this.isDrawing) return;
    this.isDrawing = false;
    this.lastPt = null;
    this.rectStart = null;
    this.preRectSnapshot = null;
  }

  private paintStroke(ctx: CanvasRenderingContext2D, from: { x: number; y: number }, to: { x: number; y: number }): void {
    const primary = this.state.primaryFile();
    const scale = primary ? Math.max(1, primary.width / 800) : 1;
    const radius = this.brushSize() * scale;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = radius;
    if (this.activeTool() === 'eraser') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = 'rgba(0,0,0,1)';
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = '#FFFFFF';
    }
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
    ctx.restore();
  }

  private redrawOverlay(): void {
    const display = this.maskCanvas()?.nativeElement;
    if (!display || !this.fullMaskCanvas) return;
    const ctx = display.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, display.width, display.height);
    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.drawImage(this.fullMaskCanvas, 0, 0);
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = '#EF4444';
    ctx.fillRect(0, 0, display.width, display.height);
    ctx.restore();
  }

  private pushUndo(): void {
    if (!this.fullMaskCanvas) return;
    const ctx = this.fullMaskCanvas.getContext('2d');
    if (!ctx) return;
    const snap = ctx.getImageData(0, 0, this.fullMaskCanvas.width, this.fullMaskCanvas.height);
    this.undoStack.update((st) => [...st.slice(-14), snap]);
  }

  undo(): void {
    const stack = this.undoStack();
    if (stack.length === 0 || !this.fullMaskCanvas) return;
    const prev = stack[stack.length - 1];
    this.undoStack.set(stack.slice(0, -1));
    this.fullMaskCanvas.getContext('2d')?.putImageData(prev, 0, 0);
    this.redrawOverlay();
  }

  clearMask(): void {
    if (!this.fullMaskCanvas) return;
    this.pushUndo();
    const ctx = this.fullMaskCanvas.getContext('2d');
    ctx?.clearRect(0, 0, this.fullMaskCanvas.width, this.fullMaskCanvas.height);
    this.state.detectedRegions.set([]);
    this.redrawOverlay();
  }

  private toNaturalCoords(event: PointerEvent, canvas: HTMLCanvasElement): { x: number; y: number } {
    const rect = canvas.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / Math.max(1, rect.width)) * canvas.width;
    const y = ((event.clientY - rect.top) / Math.max(1, rect.height)) * canvas.height;
    return { x, y };
  }

  setMode(mode: WmRemovalMode): void {
    this.state.mode.set(mode);
  }

  setSensitivity(s: WmSensitivity): void {
    this.state.sensitivity.set(s);
  }

  @HostListener('window:paste', ['$event'])
  onPaste(event: ClipboardEvent): void {
    if (this.state.isProcessing()) return;
    const target = event.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable)
    ) {
      return;
    }
    const items = event.clipboardData?.items;
    const files: File[] = [];
    if (items) {
      for (let i = 0; i < items.length; i++) {
        if (items[i].kind === 'file') {
          const f = items[i].getAsFile();
          if (f) files.push(f);
        }
      }
    } else if (event.clipboardData?.files?.length) {
      files.push(...Array.from(event.clipboardData.files));
    }
    if (files.length > 0) {
      event.preventDefault();
      void this.state.addFiles(files, false).then((ok) => {
        if (ok && this.state.isBatch()) {
          this.stageTab.set('queue');
        }
      });
    }
  }

  onAddFiles(event: Event): void {
    const input = event.target as HTMLInputElement;
    const files = input.files ? Array.from(input.files) : [];
    input.value = '';
    if (files.length > 0) {
      void this.state.addFiles(files, false).then((ok) => {
        if (ok && this.state.isBatch()) {
          this.stageTab.set('queue');
        }
      });
    }
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    const files = event.dataTransfer?.files ? Array.from(event.dataTransfer.files) : [];
    if (files.length > 0) {
      void this.state.addFiles(files, false).then((ok) => {
        if (ok && this.state.isBatch()) {
          this.stageTab.set('queue');
        }
      });
    }
  }

  removeFile(id: string): void {
    this.state.removeFile(id);
    if (!this.state.hasFiles()) {
      void this.state.navigate(this.router, '');
    } else if (!this.state.isBatch()) {
      this.stageTab.set('canvas');
    }
  }

  formatSize(bytes: number): string {
    return formatBytes(bytes);
  }

  goBack(): void {
    void this.state.navigate(this.router, '');
  }

  startOver(): void {
    this.state.resetAll();
    void this.state.navigate(this.router, '');
  }

  async submit(): Promise<void> {
    let maskBlob: Blob | null = null;
    if (this.fullMaskCanvas && this.hasPaintedPixels(this.fullMaskCanvas)) {
      maskBlob = await new Promise<Blob | null>((resolve) =>
        this.fullMaskCanvas!.toBlob((b) => resolve(b), 'image/png')
      );
    }
    await this.state.submitAndWait(this.router, maskBlob, this.manualRegions());
  }

  private hasPaintedPixels(canvas: HTMLCanvasElement): boolean {
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    for (let i = 3; i < data.length; i += 16) {
      if (data[i] > 10) return true;
    }
    return false;
  }
}
