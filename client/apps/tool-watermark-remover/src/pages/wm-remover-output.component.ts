// apps/tool-watermark-remover/src/pages/wm-remover-output.component.ts
import { Component, ChangeDetectionStrategy, ElementRef, OnDestroy, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import {
  CloudDropboxService,
  CloudGoogleDriveService,
  FeedbackContextService,
  HlmButton,
  TsDropboxButtonComponent,
  TsIconComponent,
  TsProgressBarComponent,
} from '@acklet/tool-shell';
import { WmRemoverStateService } from '../services/wm-remover-state.service';

import { TranslocoPipe } from '@jsverse/transloco';
import { tKey } from '@acklet/shared';

const CLEAN_AGAIN_TOOLTIP_MS = 10_000;

@Component({
  selector: 'app-wm-remover-output',
  standalone: true,
  imports: [CommonModule, HlmButton, TsIconComponent, TsDropboxButtonComponent, TsProgressBarComponent, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (state.localSession(); as sess) {
      <div class="wm-output-layout" [class.is-leaving-to-touchup]="isPreparingNextPass()">
        <div class="wm-output-grid">
          <section class="wm-panel wm-compare-panel" [attr.aria-label]="'watermark-remover.wmRemoverOutput.beforeAndAfterInspectionAria' | transloco">
            <header class="wm-stage-header">
              <div class="wm-header-left">
                <div class="wm-title-col">
                  @if (selectedItem(); as curTitleItem) {
                    @if (isRenamingTitle()) {
                      <div class="wm-rename-editor">
                        <input
                          #titleRenameInput
                          type="text"
                          class="wm-rename-input"
                          maxlength="80"
                          translate="no"
                          [value]="baseFilename(curTitleItem.originalFilename)"
                          [attr.aria-label]="'watermark-remover.wmRemoverOutput.renameFileAria' | transloco"
                          (keydown.enter)="$any($event.target).blur()"
                          (keydown.escape)="cancelRename($any($event.target), curTitleItem.originalFilename)"
                          (blur)="commitRename(curTitleItem.fileId, $any($event.target).value, curTitleItem.originalFilename)"
                        />
                        <span class="wm-rename-ext font-mono">.{{ curTitleItem.outputFormat || 'png' }}</span>
                      </div>
                    } @else {
                      <h1 class="wm-title" tabindex="-1">
                        <span class="sr-only">{{ 'watermark-remover.wmRemoverOutput.watermarkRemoverOutput' | transloco }} </span>
                        <button
                          type="button"
                          class="wm-rename-trigger"
                          [attr.title]="'common.actions.rename' | transloco"
                          [attr.aria-label]="'watermark-remover.wmRemoverOutput.renameFileAria' | transloco"
                          (click)="startRename()"
                        >
                          <span class="wm-rename-text" translate="no">{{ displayFilename(curTitleItem.originalFilename, curTitleItem.outputFormat) }}</span>
                          <ts-icon name="pencil" [size]="13" class="wm-rename-icon" />
                        </button>
                      </h1>
                    }
                  }
                </div>
              </div>

              <div class="wm-header-actions">
                <div
                  class="wm-clean-again-wrap"
                  (mouseenter)="isCleanAgainHovered.set(true)"
                  (mouseleave)="isCleanAgainHovered.set(false)"
                  (focusin)="isCleanAgainHovered.set(true)"
                  (focusout)="isCleanAgainHovered.set(false)"
                >
                  <button
                    type="button"
                    hlmBtn variant="outline"
                    size="sm"
                    class="wm-btn-ghost"
                    [disabled]="isPreparingNextPass() || state.isProcessing()"
                    aria-describedby="wm-clean-again-hint"
                    (click)="cleanAgain()"
                  >
                    <ts-icon name="broom-sparkles" [size]="14" />
                    <span>{{ 'watermark-remover.wmRemoverOutput.cleanAgain' | transloco }}</span>
                  </button>
                  @if (showCleanAgainHint() || isCleanAgainHovered()) {
                    <div id="wm-clean-again-hint" class="wm-clean-again-tooltip" role="tooltip">
                      {{ 'watermark-remover.wmRemoverOutput.cleanAgainTooltip' | transloco }}
                    </div>
                  }
                </div>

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

            <!-- Inline Non-Blocking Result Quality Notice (no scores or technical metrics shown) -->
            @if (sess.items.length > 1 && sess.qualityReviewCount > 0) {
              <div class="wm-quality-notice" role="status">
                <ts-icon name="alert-triangle" [size]="14" />
                <span>{{ 'watermark-remover.wmRemoverOutput.batchQualityNotice' | transloco : { failed: sess.qualityReviewCount, total: sess.items.length } }}</span>
              </div>
            } @else if (selectedItem()?.needsReview) {
              <div class="wm-quality-notice" role="status">
                <ts-icon name="alert-triangle" [size]="14" />
                <span>{{ 'watermark-remover.wmRemoverOutput.singleQualityNotice' | transloco }}</span>
              </div>
            }

            @if (selectedItem(); as item) {
              @if (item.status === 'PROCESSING' || (item.status === 'COMPLETED' && (!item.resultUrl || !item.originalUrl))) {
                <div class="wm-processing-box">
                  <p class="wm-processing-name" translate="no">{{ item.originalFilename }}</p>
                  <ts-progress-bar
                    [value]="item.progress"
                    [label]="'watermark-remover.wmRemoverOutput.cleaningImage' | transloco"
                    [ariaLabel]="'watermark-remover.wmRemoverInput.watermarkRemovalProgressAria' | transloco"
                  />
                </div>
              } @else if (item.status === 'COMPLETED' && item.resultUrl && item.originalUrl) {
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
                  <div class="wm-stage-well" (wheel)="onStageWheel($event)">
                    <div class="wm-stage-inner" [class.is-zoomed]="isSliderZoomed()">
                      <div
                        class="wm-compare-frame"
                        [class.is-zoomed]="isSliderZoomed()"
                        [style.width.px]="sliderZoomedWidth()"
                        [style.height.px]="sliderZoomedHeight()"
                        (pointerdown)="onSliderPointerDown($event)"
                        (pointermove)="onSliderPointerMove($event)"
                        (pointerup)="onSliderPointerUp()"
                        (pointercancel)="onSliderPointerUp()"
                      >
                        <img
                          [src]="item.resultUrl"
                          [attr.alt]="'watermark-remover.wmRemoverOutput.cleanedOutputImage' | transloco"
                          class="wm-compare-img"
                          [class.is-pixelated]="(sliderZoom() ?? 1) > 1"
                          draggable="false"
                        />
                        <div class="wm-before-clip" [style.clip-path]="'inset(0 ' + (100 - sliderPct()) + '% 0 0)'">
                          <img
                            [src]="item.originalUrl"
                            [attr.alt]="'watermark-remover.wmRemoverOutput.originalWatermarkedImage' | transloco"
                            class="wm-compare-img"
                            [class.is-pixelated]="(sliderZoom() ?? 1) > 1"
                            draggable="false"
                          />
                        </div>
                        <div class="wm-slider-line" [style.left.%]="sliderPct()">
                          <div class="wm-slider-handle">
                            <ts-icon name="arrow-left-right" [size]="14" />
                          </div>
                        </div>
                        @if (((sliderZoom() ?? 1) * item.width) >= 160) {
                          <span class="wm-corner-tag is-left">{{ 'common.formats.original' | transloco }}</span>
                          <span class="wm-corner-tag is-right">{{ 'watermark-remover.batchDashboard.cleaned' | transloco }}</span>
                        }
                      </div>
                    </div>

                    <div class="wm-zoom-rail" role="group" [attr.aria-label]="'watermark-remover.wmRemoverInput.zoomControlsAria' | transloco">
                      <button
                        type="button"
                        class="wm-zoom-btn"
                        [disabled]="!canSliderZoomIn()"
                        (click)="sliderZoomIn()"
                        [attr.aria-label]="'watermark-remover.wmRemoverInput.zoomIn' | transloco"
                        [attr.title]="'watermark-remover.wmRemoverInput.zoomIn' | transloco"
                      >
                        <ts-icon name="plus" [size]="14" />
                      </button>
                      <button
                        type="button"
                        class="wm-zoom-readout font-mono"
                        (click)="resetSliderZoom()"
                        [attr.title]="'watermark-remover.wmRemoverInput.resetZoomFit' | transloco"
                        [attr.aria-label]="'watermark-remover.wmRemoverInput.resetZoomFit' | transloco"
                      >
                        {{ sliderZoom() === null ? ('watermark-remover.wmRemoverInput.zoomFit' | transloco) : sliderZoomLabel() }}
                      </button>
                      <button
                        type="button"
                        class="wm-zoom-btn"
                        [disabled]="!canSliderZoomOut()"
                        (click)="sliderZoomOut()"
                        [attr.aria-label]="'watermark-remover.wmRemoverInput.zoomOut' | transloco"
                        [attr.title]="'watermark-remover.wmRemoverInput.zoomOut' | transloco"
                      >
                        <ts-icon name="minus" [size]="14" />
                      </button>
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
              } @else if (item.status === 'FAILED') {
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
                    [class.is-warning]="it.needsReview"
                    (click)="state.selectedResultIndex.set(i)"
                  >
                    @if (it.resultUrl || it.originalUrl; as thumbUrl) {
                      <img [src]="thumbUrl" [alt]="it.originalFilename" class="wm-chip-thumb" />
                    } @else {
                      <span class="wm-chip-thumb-placeholder" aria-hidden="true">
                        <ts-icon name="image" [size]="14" />
                      </span>
                    }
                    <div class="wm-chip-info">
                      <div class="wm-chip-top">
                        <span class="wm-chip-name" translate="no">{{ it.originalFilename }}</span>
                        @if (it.status === 'COMPLETED') {
                          <ts-icon [name]="it.needsReview ? 'alert-triangle' : 'check'" [size]="12" />
                        } @else if (it.status === 'FAILED') {
                          <ts-icon name="x" [size]="12" />
                        } @else {
                          <span class="wm-chip-pct font-mono">{{ it.progress }}%</span>
                        }
                      </div>
                      @if (it.status === 'PROCESSING') {
                        <div class="wm-chip-progress-track">
                          <div class="wm-chip-progress-fill" [style.width.%]="it.progress"></div>
                        </div>
                      }
                    </div>
                  </button>
                }
              </div>
            }
          </section>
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
      animation: wmStageIn 220ms cubic-bezier(0.22, 1, 0.36, 1);
      transition: opacity 180ms ease, transform 180ms ease;
    }
    .wm-output-layout.is-leaving-to-touchup {
      opacity: 0;
      transform: scale(0.985) translateY(6px);
      pointer-events: none;
    }
    @keyframes wmStageIn {
      from { opacity: 0; transform: translateY(8px) scale(0.99); }
      to { opacity: 1; transform: translateY(0) scale(1); }
    }
    @media (prefers-reduced-motion: reduce) {
      .wm-output-layout, .wm-output-layout.is-leaving-to-touchup { animation: none !important; transition: none !important; }
    }
    .wm-output-grid {
      flex: 1 1 0%;
      min-height: 0;
      display: grid;
      grid-template-columns: minmax(0, 1fr);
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
    .wm-btn-ghost { border-radius: 10px !important; font-weight: 600 !important; display: inline-flex; align-items: center; gap: 6px; }
    .wm-clean-again-wrap {
      position: relative;
      display: inline-flex;
      align-items: center;
    }
    .wm-clean-again-tooltip {
      position: absolute;
      top: calc(100% + 8px);
      left: 50%;
      transform: translateX(-50%);
      z-index: 40;
      width: max-content;
      max-width: 240px;
      padding: 7px 11px;
      border-radius: 9px;
      background: #0f172a;
      color: #f8fafc;
      border: 1px solid rgba(148, 163, 184, 0.28);
      font-size: 11.5px;
      font-weight: 600;
      line-height: 1.35;
      text-align: center;
      box-shadow: 0 10px 26px rgba(15, 23, 42, 0.28);
      pointer-events: none;
      animation: wmHintIn 180ms ease-out;
    }
    .wm-clean-again-tooltip::before {
      content: '';
      position: absolute;
      top: -5px;
      left: 50%;
      transform: translateX(-50%) rotate(45deg);
      width: 9px;
      height: 9px;
      background: #0f172a;
      border-top: 1px solid rgba(148, 163, 184, 0.28);
      border-left: 1px solid rgba(148, 163, 184, 0.28);
    }
    @keyframes wmHintIn {
      from { opacity: 0; transform: translateX(-50%) translateY(-4px); }
      to { opacity: 1; transform: translateX(-50%) translateY(0); }
    }
    .wm-title-col { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
    .wm-title {
      margin: 0;
      font-size: 15px;
      font-weight: 700;
      color: var(--text);
      outline: none;
      display: flex;
      align-items: center;
      min-width: 0;
    }
    .wm-rename-trigger {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      max-width: 280px;
      padding: 4px 8px;
      margin: -4px -8px;
      border: 1px solid transparent;
      border-radius: 8px;
      background: transparent;
      color: var(--text);
      font-size: 15px;
      font-weight: 700;
      cursor: pointer;
      transition: background-color 140ms ease, border-color 140ms ease;
    }
    .wm-rename-trigger:hover, .wm-rename-trigger:focus-visible {
      background: color-mix(in srgb, var(--accent) 8%, transparent);
      border-color: color-mix(in srgb, var(--accent) 30%, transparent);
      outline: none;
    }
    .wm-rename-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .wm-rename-icon { color: var(--text-2); flex-shrink: 0; transition: color 140ms ease; }
    .wm-rename-trigger:hover .wm-rename-icon, .wm-rename-trigger:focus-visible .wm-rename-icon { color: var(--accent); }
    .wm-rename-editor {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      max-width: 280px;
      height: 30px;
      padding: 0 8px;
      border-radius: 8px;
      border: 1px solid var(--accent);
      background: var(--ts-surface-raised, var(--bg-card));
      box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 18%, transparent);
    }
    .wm-rename-input {
      border: none;
      outline: none;
      background: transparent;
      color: var(--text);
      font-size: 14px;
      font-weight: 700;
      width: 155px;
      min-width: 60px;
      max-width: 205px;
      padding: 0;
    }
    .wm-rename-ext { font-size: 12px; color: var(--text-2); flex-shrink: 0; }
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
    .wm-quality-notice {
      flex-shrink: 0;
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 8px 12px;
      border-radius: 10px;
      background: rgba(245, 158, 11, 0.12);
      border: 1px solid rgba(245, 158, 11, 0.35);
      color: var(--text);
      font-size: 12.5px;
      font-weight: 600;
    }
    .wm-quality-notice ts-icon { color: #d97706; flex-shrink: 0; }
    .wm-processing-box {
      flex: 1 1 0%;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 12px;
      max-width: 420px;
      width: 100%;
      margin: 0 auto;
    }
    .wm-processing-name { margin: 0; font-size: 13px; font-weight: 600; color: var(--text-2); }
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
    .wm-value-chip { font-size: 12px; color: var(--text-2); }
    .wm-stage-well {
      position: relative;
      flex: 1 1 0%;
      min-height: 0;
      border-radius: 16px;
      background: var(--ts-surface-inset, var(--bg));
      border: 1px solid color-mix(in srgb, var(--border) 60%, transparent);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 12px;
      overflow: hidden;
    }
    .wm-stage-inner {
      width: 100%;
      height: 100%;
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 0;
    }
    .wm-stage-inner.is-zoomed {
      overflow: auto;
      align-items: flex-start;
      justify-content: flex-start;
      scrollbar-width: thin;
    }
    .wm-compare-frame {
      position: relative;
      display: inline-flex;
      max-width: 100%;
      max-height: 100%;
      line-height: 0;
      border-radius: 10px;
      overflow: hidden;
      cursor: ew-resize;
      user-select: none;
      touch-action: none;
    }
    .wm-compare-frame.is-zoomed {
      max-width: none;
      max-height: none;
      flex-shrink: 0;
      margin: auto;
    }
    .wm-compare-img {
      display: block;
      max-width: 100%;
      max-height: 100%;
      width: auto;
      height: auto;
      object-fit: contain;
    }
    .wm-compare-frame.is-zoomed .wm-compare-img {
      width: 100%;
      height: 100%;
      max-width: none;
      max-height: none;
    }
    .wm-compare-img.is-pixelated { image-rendering: pixelated; }
    .wm-zoom-rail {
      position: absolute;
      right: 12px;
      bottom: 12px;
      z-index: 6;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 2px;
      padding: 4px;
      border-radius: 12px;
      background: color-mix(in srgb, var(--ts-surface-raised, var(--bg-card)) 94%, transparent);
      border: 1px solid var(--border);
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.16);
      backdrop-filter: blur(8px);
    }
    .wm-zoom-btn {
      width: 28px;
      height: 28px;
      border: none;
      border-radius: 8px;
      background: transparent;
      color: var(--text);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
    }
    .wm-zoom-btn:hover:not(:disabled) {
      background: color-mix(in srgb, var(--accent) 12%, transparent);
      color: var(--accent);
    }
    .wm-zoom-btn:disabled { opacity: 0.35; cursor: not-allowed; }
    .wm-zoom-readout {
      border: none;
      background: transparent;
      color: var(--text-2);
      font-size: 10px;
      font-weight: 700;
      padding: 3px 4px;
      border-radius: 6px;
      cursor: pointer;
      min-width: 34px;
      text-align: center;
    }
    .wm-zoom-readout:hover {
      background: color-mix(in srgb, var(--text-2) 12%, transparent);
      color: var(--text);
    }
    .wm-before-clip { position: absolute; inset: 0; overflow: hidden; }
    .wm-before-clip .wm-compare-img { width: 100%; height: 100%; }
    .wm-slider-line {
      position: absolute;
      top: 0;
      bottom: 0;
      width: 2px;
      background: var(--accent);
      transform: translateX(-1px);
      pointer-events: none;
    }
    .wm-slider-handle {
      position: absolute;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%);
      width: 30px;
      height: 30px;
      border-radius: 999px;
      background: var(--accent);
      color: #fff;
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 4px 14px rgba(0, 0, 0, 0.25);
    }
    .wm-corner-tag {
      position: absolute;
      top: 10px;
      padding: 3px 8px;
      border-radius: 999px;
      background: rgba(15, 23, 42, 0.72);
      color: #fff;
      font-size: 11px;
      font-weight: 700;
      line-height: 1.2;
      white-space: nowrap;
      pointer-events: none;
    }
    .wm-corner-tag.is-left { left: 10px; }
    .wm-corner-tag.is-right { right: 10px; }
    .wm-side-by-side {
      flex: 1 1 0%;
      min-height: 0;
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
    }
    .wm-zoom-pane {
      position: relative;
      display: flex;
      flex-direction: column;
      border-radius: 12px;
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--bg));
      overflow: hidden;
      min-height: 0;
    }
    .wm-pane-label {
      position: absolute;
      top: 8px;
      left: 8px;
      z-index: 2;
      padding: 2px 8px;
      border-radius: 999px;
      background: rgba(15, 23, 42, 0.7);
      color: #fff;
      font-size: 11px;
      font-weight: 700;
    }
    .wm-scroll-viewport { flex: 1 1 0%; overflow: auto; min-height: 0; }
    .wm-pixel-img { display: block; image-rendering: pixelated; }
    .wm-failed-box {
      flex: 1 1 0%;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
      color: #ef4444;
      font-size: 13px;
      font-weight: 600;
    }
    .wm-batch-strip {
      flex-shrink: 0;
      display: flex;
      align-items: center;
      gap: 8px;
      overflow-x: auto;
      padding-top: 6px;
      scrollbar-width: thin;
    }
    .wm-batch-chip {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 156px;
      max-width: 220px;
      flex-shrink: 0;
      padding: 4px 10px 4px 4px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: var(--ts-surface-raised, var(--bg-card));
      color: var(--text);
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      text-align: left;
      transition: border-color 140ms ease, background-color 140ms ease;
    }
    .wm-batch-chip:hover {
      border-color: color-mix(in srgb, var(--accent) 55%, var(--border));
    }
    .wm-batch-chip.is-active {
      border-color: var(--accent);
      background: color-mix(in srgb, var(--accent) 10%, var(--ts-surface-raised, var(--bg-card)));
    }
    .wm-batch-chip.is-warning { border-color: rgba(245, 158, 11, 0.5); }
    .wm-chip-thumb {
      width: 32px;
      height: 32px;
      border-radius: 6px;
      object-fit: cover;
      flex-shrink: 0;
    }
    .wm-chip-thumb-placeholder {
      width: 32px;
      height: 32px;
      border-radius: 6px;
      background: var(--ts-surface-inset, var(--bg));
      color: var(--text-2);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .wm-chip-info {
      display: flex;
      flex-direction: column;
      gap: 4px;
      min-width: 0;
      flex: 1 1 auto;
    }
    .wm-chip-top { display: flex; align-items: center; justify-content: space-between; gap: 6px; min-width: 0; }
    .wm-chip-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1 1 auto; }
    .wm-chip-pct { font-size: 10.5px; color: var(--text-2); }
    .wm-chip-progress-track {
      height: 4px;
      width: 100%;
      border-radius: 999px;
      background: color-mix(in srgb, var(--text-2) 20%, transparent);
      overflow: hidden;
    }
    .wm-chip-progress-fill {
      height: 100%;
      border-radius: 999px;
      background: var(--accent);
      transition: width 180ms ease;
    }
    @media (max-width: 960px) {
      .wm-output-layout { height: auto; overflow: visible; }
      .wm-output-grid { grid-template-rows: auto; height: auto; }
      .wm-panel { height: auto; overflow: visible; }
      .wm-stage-well { min-height: 280px; height: 340px; }
      .wm-side-by-side { grid-template-columns: 1fr; }
    }
  `],
})
export class WmRemoverOutputComponent implements OnInit, OnDestroy {
  private readonly router = inject(Router);
  private readonly feedbackCtx = inject(FeedbackContextService, { optional: true });
  readonly cloudGoogleDrive = inject(CloudGoogleDriveService, { optional: true });
  readonly cloudDropbox = inject(CloudDropboxService, { optional: true });
  readonly state = inject(WmRemoverStateService);
  readonly selectedItem = computed(() => this.state.selectedResultItem());

  readonly viewMode = signal<'slider' | 'zoom'>('slider');
  readonly sliderPct = signal<number>(50);
  readonly zoomFactor = signal<number>(2);
  readonly zoomLevels = [1, 2, 4, 6, 8];
  readonly titleRenameInput = viewChild<ElementRef<HTMLInputElement>>('titleRenameInput');
  readonly isRenamingTitle = signal<boolean>(false);
  private renameCanceled = false;

  readonly isPreparingNextPass = signal<boolean>(false);

  // Show Remove Another tooltip by default for 10s, then on hover/focus
  readonly showCleanAgainHint = signal<boolean>(true);
  readonly isCleanAgainHovered = signal<boolean>(false);

  readonly sliderZoomSteps = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8];
  readonly sliderZoom = signal<number | null>(null); // null = Fit
  readonly isSliderZoomed = computed(() => this.sliderZoom() !== null);
  readonly sliderZoomedWidth = computed(() => {
    const z = this.sliderZoom();
    const it = this.selectedItem();
    return z !== null && it ? Math.round(it.width * z) : null;
  });
  readonly sliderZoomedHeight = computed(() => {
    const z = this.sliderZoom();
    const it = this.selectedItem();
    return z !== null && it ? Math.round(it.height * z) : null;
  });
  readonly sliderZoomLabel = computed(() => {
    const z = this.sliderZoom();
    return z === null ? 'Fit' : `${Math.round(z * 100)}%`;
  });
  readonly canSliderZoomIn = computed(
    () => (this.sliderZoom() ?? 1) < this.sliderZoomSteps[this.sliderZoomSteps.length - 1]
  );
  readonly canSliderZoomOut = computed(() => (this.sliderZoom() ?? 1) > this.sliderZoomSteps[0]);

  private isDragging = false;
  private syncingScroll = false;
  private cleanAgainTimer: ReturnType<typeof setTimeout> | null = null;

  async ngOnInit(): Promise<void> {
    this.showCleanAgainHint.set(true);
    this.clearCleanAgainTimer();
    this.cleanAgainTimer = setTimeout(() => {
      this.showCleanAgainHint.set(false);
    }, CLEAN_AGAIN_TOOLTIP_MS);

    if (!this.state.localSession()) {
      const restored = await this.state.restoreFromIndexedDbIfEmpty();
      if (!restored) {
        this.state.noticeMessage.set('No cleaned image yet. Upload an image and mark the watermark first.');
        void this.state.navigate(this.router, '');
      }
    }
  }

  ngOnDestroy(): void {
    this.clearCleanAgainTimer();
  }

  private clearCleanAgainTimer(): void {
    if (this.cleanAgainTimer !== null) {
      clearTimeout(this.cleanAgainTimer);
      this.cleanAgainTimer = null;
    }
  }

  sliderZoomIn(): void {
    const cur = this.sliderZoom() ?? 1;
    const next = this.sliderZoomSteps.find((s) => s > cur + 0.001) ?? this.sliderZoomSteps[this.sliderZoomSteps.length - 1];
    this.sliderZoom.set(next);
  }

  sliderZoomOut(): void {
    const cur = this.sliderZoom() ?? 1;
    const prev = [...this.sliderZoomSteps].reverse().find((s) => s < cur - 0.001) ?? this.sliderZoomSteps[0];
    this.sliderZoom.set(prev);
  }

  resetSliderZoom(): void {
    this.sliderZoom.set(null);
  }

  onStageWheel(event: WheelEvent): void {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    if (event.deltaY < 0) this.sliderZoomIn();
    else this.sliderZoomOut();
  }

  downloadFilename(original: string, fmt: string): string {
    const base = original.replace(/\.[^.]+$/, '');
    return `${base}-cleaned.${fmt}`;
  }

  baseFilename(full: string): string {
    return full.replace(/\.[^.]+$/, '');
  }

  displayFilename(full: string, fmt?: string | null): string {
    return `${this.baseFilename(full)}.${fmt || 'png'}`;
  }

  startRename(): void {
    this.renameCanceled = false;
    this.isRenamingTitle.set(true);
    setTimeout(() => {
      const el = this.titleRenameInput()?.nativeElement;
      if (el) { el.focus(); el.select(); }
    }, 0);
  }

  cancelRename(input: HTMLInputElement, current: string): void {
    this.renameCanceled = true;
    input.value = this.baseFilename(current);
    this.isRenamingTitle.set(false);
  }

  commitRename(fileId: string, nextRaw: string, current: string): void {
    const canceled = this.renameCanceled;
    this.renameCanceled = false;
    this.isRenamingTitle.set(false);
    if (canceled) return;
    const cleaned = nextRaw.replace(/[\\/:*?"<>|]/g, '').replace(/\.[^.]+$/, '').trim();
    if (!cleaned || cleaned === this.baseFilename(current)) return;
    void this.state.renameResultItem(fileId, cleaned);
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
    const from = source === 'left' ? left : right;
    const to = source === 'left' ? right : left;
    to.scrollLeft = from.scrollLeft;
    to.scrollTop = from.scrollTop;
    requestAnimationFrame(() => {
      this.syncingScroll = false;
    });
  }

  async cleanAgain(): Promise<void> {
    if (this.isPreparingNextPass()) return;
    this.isPreparingNextPass.set(true);
    try {
      await new Promise((r) => setTimeout(r, 170));
      await this.state.continueCleaningFromResult(this.router);
    } finally {
      this.isPreparingNextPass.set(false);
    }
  }

  startOver(): void {
    this.state.resetAll();
    void this.state.navigate(this.router, '');
  }
}
