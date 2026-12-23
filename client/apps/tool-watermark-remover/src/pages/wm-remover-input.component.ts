// apps/tool-watermark-remover/src/pages/wm-remover-input.component.ts
import {
  Component,
  ChangeDetectionStrategy,
  ElementRef,
  HostListener,
  OnInit,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import {
  HlmButton,
  ToastService,
  ToolI18nService,
  TsIconComponent,
  TsProgressBarComponent,
  bindToastSignal,
} from '@acklet/tool-shell';
import { formatBytes } from '@acklet/shared';
import {
  WM_REMOVER_LIMITS,
  WmDetectedRegion,
  WmMaskTool,
  WmOutputFormat,
  WmRemovalMode,
  WmSavedMarkMatch,
} from '../models/wm-remover.models';

interface PerImageEditorState {
  fullMaskCanvas: HTMLCanvasElement | null;
  undoStack: ImageData[];
  detectedRegions: WmDetectedRegion[];
  noWatermarkFound: boolean;
  matchedMark: WmSavedMarkMatch | null;
  hasMaskPixels: boolean;
}
import { WmRemoverStateService } from '../services/wm-remover-state.service';
import { WmRemoverLibraryService } from '../services/wm-remover-library.service';

import { TranslocoPipe } from '@jsverse/transloco';
@Component({
  selector: 'app-wm-remover-input',
  standalone: true,
  imports: [CommonModule, HlmButton, TsIconComponent, TsProgressBarComponent, TranslocoPipe],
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
        <div class="wm-workspace-grid">
          <!-- Left Studio Canvas (Shared mask directly on image 1 for single & batch — no queue screen) -->
          <section
            class="wm-panel wm-stage-panel"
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
                  @if (isRenamingTitle()) {
                    <div class="wm-rename-editor">
                      <input
                        #titleRenameInput
                        type="text"
                        class="wm-rename-input"
                        maxlength="80"
                        translate="no"
                        [value]="baseFilename(primary.file.name)"
                        [attr.aria-label]="'watermark-remover.wmRemoverOutput.renameFileAria' | transloco"
                        (keydown.enter)="$any($event.target).blur()"
                        (keydown.escape)="cancelRename($any($event.target), primary.file.name)"
                        (blur)="commitRename(primary.id, $any($event.target).value, primary.file.name)"
                      />
                      <span class="wm-rename-ext font-mono">.{{ primary.extension || 'png' }}</span>
                    </div>
                  } @else {
                    <h1 class="wm-stage-title" tabindex="-1">
                      <span class="sr-only">{{ 'watermark-remover.wmRemoverInput.watermarkRemoverUpload' | transloco }} </span>
                      <button
                        type="button"
                        class="wm-rename-trigger"
                        [disabled]="state.isProcessing()"
                        [attr.title]="'common.actions.rename' | transloco"
                        [attr.aria-label]="'watermark-remover.wmRemoverOutput.renameFileAria' | transloco"
                        (click)="startRename()"
                      >
                        <span class="wm-rename-text" translate="no">{{ primary.file.name }}</span>
                        <ts-icon name="pencil" [size]="12" class="wm-rename-icon" />
                      </button>
                    </h1>
                  }
                  @if (state.isBatch()) {
                    <span class="wm-stage-meta">{{ 'watermark-remover.wmRemoverInput.batchImagesCount' | transloco : { count: state.files().length } }} · {{ formatSize(primary.sizeBytes) }}</span>
                  } @else {
                    <span class="wm-stage-meta font-mono">{{ formatSize(primary.sizeBytes) }}</span>
                  }
                </div>
              </div>

              <div class="wm-stage-header-actions">
                <button
                  type="button"
                  hlmBtn variant="outline"
                  size="sm"
                  class="wm-btn-ghost"
                  [disabled]="state.isProcessing()"
                  (click)="openLibrary()"
                >
                  <ts-icon name="bookmark" [size]="14" />
                  <span>{{ 'watermark-remover.library.savedMarksBtn' | transloco }}</span>
                  @if (savedMarks().length > 0) {
                    <span class="wm-badge-count font-mono">{{ savedMarks().length }}</span>
                  }
                </button>

                <button
                  type="button"
                  hlmBtn variant="outline"
                  size="sm"
                  class="wm-btn-ghost"
                  [disabled]="state.isProcessing() || state.isDetecting()"
                  (click)="detectAndPaint()"
                >
                  <ts-icon name="wand-2" [size]="14" />
                  <span>{{ (state.isDetecting() ? 'watermark-remover.wmRemoverInput.detecting' : 'watermark-remover.wmRemoverInput.detectWatermark') | transloco }}</span>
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

            <!-- Saved Mark Auto-Match Banner -->
            @if (matchedMark(); as m) {
              <div class="wm-saved-match-banner" role="status">
                <div class="wm-saved-match-info">
                  <ts-icon name="bookmark" [size]="14" />
                  <span>{{ 'watermark-remover.library.savedMarkFound' | transloco : { name: m.name } }}</span>
                </div>
                <div class="wm-saved-match-actions">
                  <button
                    type="button"
                    class="wm-match-apply-btn"
                    [disabled]="state.isProcessing()"
                    (click)="applySavedMatch(m)"
                  >
                    {{ 'watermark-remover.library.apply' | transloco }}
                  </button>
                  <button
                    type="button"
                    class="wm-match-dismiss-btn"
                    (click)="matchedMark.set(null)"
                    [attr.aria-label]="'common.actions.dismiss' | transloco"
                  >
                    <ts-icon name="x" [size]="13" />
                  </button>
                </div>
              </div>
            }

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

            <div class="wm-canvas-stage" (wheel)="onStageWheel($event)">
              <div class="wm-stage-inner" [class.is-zoomed]="isZoomed()">
                <div
                  class="wm-canvas-frame"
                  [class.is-zoomed]="isZoomed()"
                  [style.width.px]="zoomedWidth()"
                  [style.height.px]="zoomedHeight()"
                >
                  <img
                    #sourceImg
                    [src]="primary.previewUrl"
                    [attr.alt]="'watermark-remover.wmRemoverInput.imageToClean' | transloco"
                    class="wm-source-img"
                    [class.is-pixelated]="effectiveZoom() > 1"
                    (load)="onImageReady()"
                  />
                  <canvas
                    #maskCanvas
                    class="wm-mask-canvas"
                    [style.cursor]="canvasCursor()"
                    (pointerdown)="onPointerDown($event)"
                    (pointermove)="onPointerMove($event)"
                    (pointerup)="onPointerUp($event)"
                    (pointercancel)="onPointerUp($event)"
                  ></canvas>
                  @for (r of state.detectedRegions(); track $index) {
                    <button
                      type="button"
                      class="wm-region-outline"
                      [style.left.%]="(r.x / primary.width) * 100"
                      [style.top.%]="(r.y / primary.height) * 100"
                      [style.width.%]="(r.width / primary.width) * 100"
                      [style.height.%]="(r.height / primary.height) * 100"
                      [disabled]="state.isProcessing()"
                      [attr.aria-label]="'watermark-remover.wmRemoverInput.clickToRemoveRegion' | transloco"
                      [attr.title]="'watermark-remover.wmRemoverInput.clickToRemoveRegion' | transloco"
                      (pointerdown)="$event.stopPropagation()"
                      (click)="removeDetectedRegion($index); $event.stopPropagation()"
                    >
                      <span class="wm-region-dismiss" aria-hidden="true">×</span>
                    </button>
                  }
                </div>
              </div>

              <div class="wm-zoom-rail" role="group" [attr.aria-label]="'watermark-remover.wmRemoverInput.zoomControlsAria' | transloco">
                <button
                  type="button"
                  class="wm-zoom-btn"
                  [disabled]="!canZoomIn()"
                  (click)="zoomIn()"
                  [attr.aria-label]="'watermark-remover.wmRemoverInput.zoomIn' | transloco"
                  [attr.title]="'watermark-remover.wmRemoverInput.zoomIn' | transloco"
                >
                  <ts-icon name="plus" [size]="14" />
                </button>
                <button
                  type="button"
                  class="wm-zoom-readout font-mono"
                  (click)="resetZoom()"
                  [attr.title]="'watermark-remover.wmRemoverInput.resetZoomFit' | transloco"
                  [attr.aria-label]="'watermark-remover.wmRemoverInput.resetZoomFit' | transloco"
                >
                  {{ zoomLevel() === null ? ('watermark-remover.wmRemoverInput.zoomFit' | transloco) : zoomLabel() }}
                </button>
                <button
                  type="button"
                  class="wm-zoom-btn"
                  [disabled]="!canZoomOut()"
                  (click)="zoomOut()"
                  [attr.aria-label]="'watermark-remover.wmRemoverInput.zoomOut' | transloco"
                  [attr.title]="'watermark-remover.wmRemoverInput.zoomOut' | transloco"
                >
                  <ts-icon name="minus" [size]="14" />
                </button>
              </div>
            </div>

            @if (state.isBatch()) {
              <div class="wm-batch-filmstrip" [attr.aria-label]="'watermark-remover.wmRemoverInput.batchFilesAria' | transloco">
                @for (item of state.files(); track item.id) {
                  <div
                    class="wm-strip-item"
                    [class.is-primary]="primary.id === item.id"
                    role="button"
                    tabindex="0"
                    [attr.aria-pressed]="primary.id === item.id"
                    [attr.aria-label]="item.file.name"
                    (click)="selectFile(item.id)"
                    (keydown.enter)="selectFile(item.id)"
                    (keydown.space)="$event.preventDefault(); selectFile(item.id)"
                  >
                    <img [src]="item.previewUrl" [alt]="item.file.name" class="wm-strip-thumb" />
                    <span class="wm-strip-name" translate="no" [title]="item.file.name">{{ item.file.name }}</span>
                    @if (hasEditsFor(item.id)) {
                      <span
                        class="wm-strip-edited-dot"
                        [attr.aria-label]="'watermark-remover.wmRemoverInput.maskApplied' | transloco"
                        [attr.title]="'watermark-remover.wmRemoverInput.maskApplied' | transloco"
                      ></span>
                    }
                    @if (!state.isProcessing()) {
                      <button
                        type="button"
                        class="wm-strip-remove"
                        (click)="$event.stopPropagation(); removeFile(item.id)"
                        [attr.aria-label]="'Remove ' + item.file.name"
                      >
                        <ts-icon name="x" [size]="11" />
                      </button>
                    }
                  </div>
                }
              </div>
            }
          </section>

          <!-- Right Controls Panel -->
          <aside class="wm-panel wm-options-panel" [attr.aria-label]="'watermark-remover.wmRemoverInput.watermarkRemovalSettingsAria' | transloco">
            <div class="wm-options-body">
              <div class="wm-option-block">
                <span class="wm-section-label">{{ 'watermark-remover.wmRemoverInput.removalMode' | transloco }}</span>
                <div class="wm-segmented" [class.is-dual]="state.canUseBatchClean()">
                  <button
                    type="button"
                    class="wm-seg-btn"
                    [class.is-active]="state.mode() === 'inpaint'"
                    [disabled]="state.isProcessing()"
                    (click)="setMode('inpaint')"
                  >
                    <strong>{{ 'watermark-remover.wmRemoverInput.smartFill' | transloco }}</strong>
                    <span>{{ 'watermark-remover.wmRemoverInput.bestForMostWatermarks' | transloco }}</span>
                  </button>
                  @if (state.canUseBatchClean()) {
                    <button
                      type="button"
                      class="wm-seg-btn"
                      [class.is-active]="state.mode() === 'semi-transparent'"
                      [disabled]="state.isProcessing()"
                      (click)="setMode('semi-transparent')"
                    >
                      <strong>{{ 'watermark-remover.wmRemoverInput.batchClean' | transloco }}</strong>
                      <span>{{ 'watermark-remover.wmRemoverInput.forManyImagesSameMark' | transloco }}</span>
                    </button>
                  }
                </div>
              </div>

              <div class="wm-divider"></div>

              <div class="wm-option-block">
                <label class="wm-switch-row" [class.is-disabled]="state.isProcessing()">
                  <span class="wm-switch-text">
                    <strong>{{ 'watermark-remover.wmRemoverInput.findTextWatermarks' | transloco }}</strong>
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
                  [label]="'watermark-remover.wmRemoverInput.startingRemoval' | transloco"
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

        <!-- Simple Per-User Saved Watermarks Library Dialog -->
        @if (libraryOpen()) {
          <div class="wm-lib-backdrop" [class.is-closing]="libraryClosing()" (click)="closeLibrary()">
            <div class="wm-lib-dialog" [class.is-closing]="libraryClosing()" role="dialog" aria-modal="true" (click)="$event.stopPropagation()">
              <header class="wm-lib-header">
                <h2>{{ 'watermark-remover.library.title' | transloco }}</h2>
                <button type="button" class="wm-match-dismiss-btn" (click)="closeLibrary()">
                  <ts-icon name="x" [size]="15" />
                </button>
              </header>

              @if (savedMarks().length === 0) {
                <p class="wm-lib-empty">{{ 'watermark-remover.library.empty' | transloco }}</p>
              } @else {
                <div class="wm-lib-list">
                  @for (mark of savedMarks(); track mark.id) {
                    <div class="wm-lib-row">
                      <img [src]="mark.templateDataUrl" [alt]="mark.name" class="wm-lib-thumb" />
                      <div class="wm-lib-meta">
                        <input
                          type="text"
                          class="wm-lib-name-input"
                          maxlength="80"
                          [value]="mark.name"
                          (keydown.enter)="renameSavedMark(mark.id, $any($event.target).value)"
                          (blur)="renameSavedMark(mark.id, $any($event.target).value)"
                        />
                        <span class="wm-lib-dims font-mono">{{ mark.bboxW }}×{{ mark.bboxH }} px</span>
                      </div>
                      <button
                        type="button"
                        class="wm-lib-delete-btn"
                        (click)="deleteSavedMark(mark.id)"
                        [attr.aria-label]="'watermark-remover.library.deleteAria' | transloco"
                      >
                        <ts-icon name="trash-2" [size]="14" />
                      </button>
                    </div>
                  }
                </div>
              }
            </div>
          </div>
        }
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
      animation: wmInputEnter 220ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    @keyframes wmInputEnter {
      from { opacity: 0; transform: translateY(8px) scale(0.99); }
      to { opacity: 1; transform: translateY(0) scale(1); }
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
    .wm-stage-header {
      flex-shrink: 0;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }
    .wm-stage-header-left, .wm-stage-header-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
      flex-wrap: wrap;
    }
    .wm-stage-title-wrap { min-width: 0; display: flex; flex-direction: column; gap: 1px; }
    .wm-stage-title {
      margin: 0;
      font-size: 14px;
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
      gap: 5px;
      max-width: 260px;
      padding: 3px 7px;
      margin: -3px -7px;
      border: 1px solid transparent;
      border-radius: 8px;
      background: transparent;
      color: var(--text);
      font-size: 14px;
      font-weight: 700;
      cursor: pointer;
      transition: background-color 140ms ease, border-color 140ms ease;
    }
    .wm-rename-trigger:hover:not(:disabled), .wm-rename-trigger:focus-visible:not(:disabled) {
      background: color-mix(in srgb, var(--accent) 8%, transparent);
      border-color: color-mix(in srgb, var(--accent) 30%, transparent);
      outline: none;
    }
    .wm-rename-trigger:disabled { cursor: default; }
    .wm-rename-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .wm-rename-icon { color: var(--text-2); flex-shrink: 0; transition: color 140ms ease; }
    .wm-rename-trigger:hover:not(:disabled) .wm-rename-icon, .wm-rename-trigger:focus-visible:not(:disabled) .wm-rename-icon { color: var(--accent); }
    .wm-rename-editor {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      max-width: 260px;
      height: 28px;
      padding: 0 7px;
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
      font-size: 13.5px;
      font-weight: 700;
      width: 145px;
      min-width: 60px;
      max-width: 195px;
      padding: 0;
    }
    .wm-rename-ext { font-size: 11.5px; color: var(--text-2); flex-shrink: 0; }
    .wm-stage-meta { font-size: 11.5px; color: var(--text-2); }
    .wm-btn-ghost { border-radius: 10px !important; font-weight: 600 !important; display: inline-flex; align-items: center; gap: 5px; }
    .wm-badge-count {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 18px;
      height: 18px;
      padding: 0 5px;
      border-radius: 999px;
      background: var(--accent-soft, rgba(37, 99, 235, 0.14));
      color: var(--accent);
      font-size: 10.5px;
      font-weight: 700;
    }
    .wm-saved-match-banner {
      flex-shrink: 0;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 7px 12px;
      border-radius: 11px;
      background: color-mix(in srgb, var(--accent) 10%, transparent);
      border: 1px solid color-mix(in srgb, var(--accent) 30%, transparent);
      color: var(--text);
      font-size: 12.5px;
      font-weight: 600;
    }
    .wm-saved-match-info { display: flex; align-items: center; gap: 7px; color: var(--accent); }
    .wm-saved-match-actions { display: flex; align-items: center; gap: 6px; }
    .wm-match-apply-btn {
      border: none;
      border-radius: 8px;
      padding: 4px 10px;
      background: var(--accent);
      color: var(--accent-ink, #fff);
      font-size: 12px;
      font-weight: 700;
      cursor: pointer;
    }
    .wm-match-dismiss-btn {
      border: none;
      background: transparent;
      color: var(--text-2);
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      padding: 4px;
      border-radius: 6px;
    }
    .wm-tool-bar {
      flex-shrink: 0;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }
    .wm-tool-group { display: flex; align-items: center; gap: 6px; }
    .wm-tool-btn {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 6px 10px;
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
      color: var(--accent-ink, #fff);
    }
    .wm-tool-btn:disabled { opacity: 0.45; cursor: not-allowed; }
    .wm-brush-size { display: inline-flex; align-items: center; gap: 8px; font-size: 12px; color: var(--text-2); }
    .wm-canvas-stage {
      position: relative;
      flex: 1 1 0%;
      min-height: 0;
      border-radius: 14px;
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
    .wm-canvas-frame {
      position: relative;
      display: inline-flex;
      max-width: 100%;
      max-height: 100%;
      line-height: 0;
      border-radius: 10px;
      overflow: hidden;
      box-shadow: 0 8px 28px rgba(0, 0, 0, 0.14);
    }
    .wm-canvas-frame.is-zoomed {
      max-width: none;
      max-height: none;
      flex-shrink: 0;
      margin: auto;
    }
    .wm-source-img {
      display: block;
      max-width: 100%;
      max-height: 100%;
      width: auto;
      height: auto;
      object-fit: contain;
      user-select: none;
      -webkit-user-drag: none;
    }
    .wm-canvas-frame.is-zoomed .wm-source-img {
      width: 100%;
      height: 100%;
      max-width: none;
      max-height: none;
    }
    .wm-source-img.is-pixelated { image-rendering: pixelated; }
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
    .wm-mask-canvas {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      touch-action: none;
    }
    .wm-region-outline {
      position: absolute;
      border: 2px dashed #ef4444;
      background: rgba(239, 68, 68, 0.12);
      border-radius: 4px;
      cursor: pointer;
      padding: 0;
      transition: background-color 140ms ease, border-color 140ms ease;
    }
    .wm-region-outline:hover { background: rgba(239, 68, 68, 0.25); }
    .wm-region-dismiss {
      position: absolute;
      top: -9px;
      right: -9px;
      width: 18px;
      height: 18px;
      border-radius: 999px;
      background: #ef4444;
      color: #fff;
      font-size: 12px;
      font-weight: 700;
      display: flex;
      align-items: center;
      justify-content: center;
      line-height: 1;
    }
    .wm-batch-filmstrip {
      flex-shrink: 0;
      display: flex;
      align-items: center;
      gap: 8px;
      overflow-x: auto;
      padding-top: 4px;
      scrollbar-width: thin;
    }
    .wm-strip-item {
      position: relative;
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 4px 8px 4px 4px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--bg));
      flex-shrink: 0;
      max-width: 196px;
      cursor: pointer;
      transition: border-color 140ms ease, background-color 140ms ease;
    }
    .wm-strip-item:hover {
      border-color: color-mix(in srgb, var(--accent) 55%, var(--border));
    }
    .wm-strip-item:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 1px;
    }
    .wm-strip-item.is-primary {
      border-color: var(--accent);
      background: color-mix(in srgb, var(--accent) 9%, var(--ts-surface-inset, var(--bg)));
    }
    .wm-strip-thumb { width: 32px; height: 32px; border-radius: 6px; object-fit: cover; flex-shrink: 0; }
    .wm-strip-name { font-size: 11.5px; color: var(--text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .wm-strip-edited-dot {
      width: 6px;
      height: 6px;
      border-radius: 999px;
      background: var(--accent);
      flex-shrink: 0;
    }
    .wm-strip-remove {
      border: none;
      background: transparent;
      color: var(--text-2);
      cursor: pointer;
      padding: 2px;
      display: flex;
      align-items: center;
    }
    .wm-options-panel { justify-content: space-between; gap: 14px; }
    .wm-options-body { flex: 1 1 0%; overflow-y: auto; display: flex; flex-direction: column; gap: 14px; margin-right: -16px; padding-right: 16px; scrollbar-width: thin; scrollbar-gutter: stable; }
    .wm-option-block { display: flex; flex-direction: column; gap: 8px; }
    .wm-section-label { font-size: 12px; font-weight: 700; color: var(--text); }
    .wm-segmented { display: grid; grid-template-columns: 1fr; gap: 8px; }
    .wm-segmented.is-dual { grid-template-columns: repeat(2, 1fr); }
    .wm-seg-btn {
      padding: 10px 12px;
      border-radius: 12px;
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--bg));
      color: var(--text);
      text-align: left;
      cursor: pointer;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .wm-seg-btn strong { font-size: 12.5px; font-weight: 700; }
    .wm-seg-btn span { font-size: 11px; color: var(--text-2); }
    .wm-seg-btn.is-active {
      border-color: var(--accent);
      background: color-mix(in srgb, var(--accent) 10%, var(--ts-surface-inset, var(--bg)));
    }
    .wm-seg-btn.is-active strong { color: var(--accent); }
    .wm-divider { height: 1px; background: color-mix(in srgb, var(--border) 65%, transparent); }
    .wm-switch-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 10px 12px;
      border-radius: 12px;
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--bg));
      cursor: pointer;
    }
    .wm-switch-text { font-size: 12.5px; color: var(--text); }
    .wm-switch-input { position: absolute; opacity: 0; pointer-events: none; }
    .wm-switch-track {
      position: relative;
      width: 38px;
      height: 22px;
      border-radius: 999px;
      background: color-mix(in srgb, var(--text-2) 32%, transparent);
      transition: background-color 160ms ease;
      flex-shrink: 0;
    }
    .wm-switch-thumb {
      position: absolute;
      top: 2px;
      left: 2px;
      width: 18px;
      height: 18px;
      border-radius: 999px;
      background: #fff;
      transition: transform 160ms ease;
    }
    .wm-switch-input:checked + .wm-switch-track { background: var(--accent); }
    .wm-switch-input:checked + .wm-switch-track .wm-switch-thumb { transform: translateX(16px); }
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
    .wm-lib-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(15, 23, 42, 0.45);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 2000;
      padding: 16px;
      animation: wmBackdropIn 200ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
    }
    .wm-lib-backdrop.is-closing {
      animation: wmBackdropOut 190ms ease-in forwards;
      pointer-events: none;
    }
    .wm-lib-dialog {
      width: min(440px, 100%);
      max-height: 75vh;
      overflow: hidden;
      background: var(--ts-surface-raised, var(--bg-card));
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 16px;
      display: flex;
      flex-direction: column;
      gap: 12px;
      box-shadow: 0 18px 42px rgba(0, 0, 0, 0.28);
      animation: wmDialogIn 240ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
    }
    .wm-lib-dialog.is-closing {
      animation: wmDialogOut 190ms cubic-bezier(0.4, 0, 1, 1) forwards;
    }
    @keyframes wmBackdropIn { from { opacity: 0; } to { opacity: 1; } }
    @keyframes wmBackdropOut { from { opacity: 1; } to { opacity: 0; } }
    @keyframes wmDialogIn {
      from { opacity: 0; transform: translateY(14px) scale(0.955); }
      to { opacity: 1; transform: translateY(0) scale(1); }
    }
    @keyframes wmDialogOut {
      from { opacity: 1; transform: translateY(0) scale(1); }
      to { opacity: 0; transform: translateY(10px) scale(0.96); }
    }
    @media (prefers-reduced-motion: reduce) {
      .wm-input-layout, .wm-lib-backdrop, .wm-lib-backdrop.is-closing, .wm-lib-dialog, .wm-lib-dialog.is-closing {
        animation: none !important;
      }
    }
    .wm-lib-header { display: flex; align-items: center; justify-content: space-between; flex-shrink: 0; }
    .wm-lib-header h2 { margin: 0; font-size: 15px; font-weight: 700; color: var(--text); }
    .wm-lib-empty { margin: 0; font-size: 13px; color: var(--text-2); padding: 12px 0; text-align: center; }
    .wm-lib-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
      flex: 1 1 auto;
      min-height: 0;
      overflow-y: auto;
      margin-right: -16px;
      padding-right: 16px;
      scrollbar-width: thin;
      scrollbar-gutter: stable;
    }
    .wm-lib-row {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 8px 10px;
      border-radius: 12px;
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--bg));
    }
    .wm-lib-thumb { width: 44px; height: 44px; border-radius: 8px; object-fit: cover; flex-shrink: 0; background: #fff; }
    .wm-lib-meta { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
    .wm-lib-name-input {
      border: 1px solid transparent;
      background: transparent;
      color: var(--text);
      font-size: 13px;
      font-weight: 600;
      padding: 2px 4px;
      border-radius: 6px;
      width: 100%;
    }
    .wm-lib-name-input:focus {
      outline: none;
      border-color: var(--accent);
      background: var(--ts-surface-raised, var(--bg-card));
    }
    .wm-lib-dims { font-size: 11px; color: var(--text-2); padding-left: 4px; }
    .wm-lib-delete-btn {
      border: none;
      background: transparent;
      color: var(--text-2);
      cursor: pointer;
      padding: 6px;
      border-radius: 8px;
      display: flex;
      align-items: center;
    }
    .wm-lib-delete-btn:hover { color: #ef4444; background: rgba(239, 68, 68, 0.12); }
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
  private readonly toast = inject(ToastService, { optional: true });
  private readonly i18n = inject(ToolI18nService, { optional: true });
  private readonly library = inject(WmRemoverLibraryService, { optional: true });
  readonly state = inject(WmRemoverStateService);
  readonly limits = WM_REMOVER_LIMITS;

  readonly maskCanvas = viewChild<ElementRef<HTMLCanvasElement>>('maskCanvas');
  readonly activeTool = signal<WmMaskTool>('brush');
  readonly brushSize = signal<number>(28);
  readonly undoStack = signal<ImageData[]>([]);
  readonly noWatermarkFound = signal<boolean>(false);

  readonly libraryOpen = signal<boolean>(false);
  readonly libraryClosing = signal<boolean>(false);
  readonly titleRenameInput = viewChild<ElementRef<HTMLInputElement>>('titleRenameInput');
  readonly isRenamingTitle = signal<boolean>(false);
  private renameCanceled = false;
  private libraryCloseTimer: ReturnType<typeof setTimeout> | null = null;
  readonly savedMarks = computed(() => this.library?.marks() ?? []);
  readonly matchedMark = signal<WmSavedMarkMatch | null>(null);

  readonly zoomSteps = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8];
  readonly zoomLevel = signal<number | null>(null); // null = Fit
  readonly isZoomed = computed(() => this.zoomLevel() !== null);
  readonly effectiveZoom = computed(() => this.zoomLevel() ?? 1);
  readonly zoomedWidth = computed(() => {
    const z = this.zoomLevel();
    const p = this.state.primaryFile();
    return z !== null && p ? Math.round(p.width * z) : null;
  });
  readonly zoomedHeight = computed(() => {
    const z = this.zoomLevel();
    const p = this.state.primaryFile();
    return z !== null && p ? Math.round(p.height * z) : null;
  });
  readonly zoomLabel = computed(() => {
    const z = this.zoomLevel();
    return z === null ? 'Fit' : `${Math.round(z * 100)}%`;
  });
  readonly canZoomIn = computed(() => (this.zoomLevel() ?? 1) < this.zoomSteps[this.zoomSteps.length - 1]);
  readonly canZoomOut = computed(() => (this.zoomLevel() ?? 1) > this.zoomSteps[0]);

  zoomIn(): void {
    const cur = this.zoomLevel() ?? 1;
    const next = this.zoomSteps.find((s) => s > cur + 0.001) ?? this.zoomSteps[this.zoomSteps.length - 1];
    this.zoomLevel.set(next);
  }

  zoomOut(): void {
    const cur = this.zoomLevel() ?? 1;
    const prev = [...this.zoomSteps].reverse().find((s) => s < cur - 0.001) ?? this.zoomSteps[0];
    this.zoomLevel.set(prev);
  }

  resetZoom(): void {
    this.zoomLevel.set(null);
  }

  onStageWheel(event: WheelEvent): void {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    if (event.deltaY < 0) this.zoomIn();
    else this.zoomOut();
  }

  readonly canvasCursor = computed(() => {
    const tool = this.activeTool();
    if (tool === 'rect') return 'crosshair';
    const diameter = Math.max(16, Math.min(48, Math.round(this.brushSize() * 0.75)));
    const size = diameter + 4;
    const c = Math.floor(size / 2);
    const r = Math.max(4, Math.floor(diameter / 2) - 1);
    const stroke = tool === 'eraser' ? '#0f172a' : '#ef4444';
    const fill = tool === 'eraser' ? 'rgba(255,255,255,0.35)' : 'rgba(239,68,68,0.18)';
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}' viewBox='0 0 ${size} ${size}'><circle cx='${c}' cy='${c}' r='${r + 0.5}' fill='none' stroke='rgba(255,255,255,0.92)' stroke-width='2'/><circle cx='${c}' cy='${c}' r='${r}' fill='${fill}' stroke='${stroke}' stroke-width='1.5'/></svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${c} ${c}, auto`;
  });

  readonly formatOptions: { id: WmOutputFormat; label: string }[] = [
    { id: 'original', label: 'Original' },
    { id: 'png', label: 'PNG' },
    { id: 'jpg', label: 'JPG' },
    { id: 'webp', label: 'WebP' },
  ];

  // Offscreen full-res binary mask (transparent background, white strokes) & per-image editor cache
  private fullMaskCanvas: HTMLCanvasElement | null = null;
  private lastPrimaryFileId: string | null = null;
  private readonly perImageStates = new Map<string, PerImageEditorState>();
  private readonly checkedMatchFileIds = new Set<string>();
  readonly editedFileIds = signal<Set<string>>(new Set());
  private isDrawing = false;
  private lastPt: { x: number; y: number } | null = null;
  private rectStart: { x: number; y: number } | null = null;
  private preRectSnapshot: ImageData | null = null;

  constructor() {
    bindToastSignal(this.noWatermarkFound, () => {
      const title = this.i18n?.t('watermark-remover.wmRemoverInput.noWatermarkDetectedTitle') || 'No Watermark Detected';
      const msg = this.i18n?.t('watermark-remover.wmRemoverInput.noWatermarkFoundMessage') || 'No watermark found. Draw a mask to remove it manually.';
      this.toast?.info(msg, title);
    });

    bindToastSignal(this.state.errorMessage, (err) => {
      const title = this.i18n?.t('watermark-remover.wmRemoverInput.detectionProcessingErrorTitle') || 'Detection / Processing Error';
      this.toast?.error(err, title);
      this.state.errorMessage.set(null);
    });
  }

  ngOnInit(): void {
    if (!this.state.hasFiles()) {
      this.state.noticeMessage.set('Please upload an image first to open the watermark remover.');
      void this.state.navigate(this.router, '');
      return;
    }
    void this.library?.loadMarks(false);
  }

  hasEditsFor(fileId: string): boolean {
    return this.editedFileIds().has(fileId);
  }

  private saveCurrentEditorState(): void {
    const curId = this.lastPrimaryFileId;
    if (!curId) return;
    const hasMaskPixels = this.fullMaskCanvas ? this.hasPaintedPixels(this.fullMaskCanvas) : false;
    const regions = this.state.detectedRegions();
    this.perImageStates.set(curId, {
      fullMaskCanvas: this.fullMaskCanvas,
      undoStack: this.undoStack(),
      detectedRegions: [...regions],
      noWatermarkFound: this.noWatermarkFound(),
      matchedMark: this.matchedMark(),
      hasMaskPixels,
    });
    this.refreshEditedBadge(curId, hasMaskPixels || regions.length > 0);
  }

  private refreshEditedBadge(fileId: string, edited: boolean): void {
    this.editedFileIds.update((prev) => {
      if (prev.has(fileId) === edited) return prev;
      const next = new Set(prev);
      if (edited) next.add(fileId);
      else next.delete(fileId);
      return next;
    });
  }

  selectFile(fileId: string): void {
    const primary = this.state.primaryFile();
    if (this.state.isProcessing() || !primary || primary.id === fileId) return;
    this.saveCurrentEditorState();
    this.state.setActiveFile(fileId);
  }

  onImageReady(): void {
    const primary = this.state.primaryFile();
    const canvasEl = this.maskCanvas()?.nativeElement;
    if (!primary || !canvasEl) return;

    canvasEl.width = primary.width;
    canvasEl.height = primary.height;

    const switchedFile = this.lastPrimaryFileId !== primary.id;
    const dimsChanged =
      !this.fullMaskCanvas ||
      this.fullMaskCanvas.width !== primary.width ||
      this.fullMaskCanvas.height !== primary.height;

    if (switchedFile || dimsChanged) {
      if (switchedFile && this.lastPrimaryFileId) {
        this.saveCurrentEditorState();
      }
      this.lastPrimaryFileId = primary.id;

      const saved = this.perImageStates.get(primary.id);
      if (
        saved &&
        saved.fullMaskCanvas &&
        saved.fullMaskCanvas.width === primary.width &&
        saved.fullMaskCanvas.height === primary.height
      ) {
        this.fullMaskCanvas = saved.fullMaskCanvas;
        this.undoStack.set(saved.undoStack);
        this.state.detectedRegions.set([...saved.detectedRegions]);
        this.noWatermarkFound.set(saved.noWatermarkFound);
        this.matchedMark.set(saved.matchedMark);
      } else {
        this.fullMaskCanvas = document.createElement('canvas');
        this.fullMaskCanvas.width = primary.width;
        this.fullMaskCanvas.height = primary.height;
        this.undoStack.set([]);
        this.state.detectedRegions.set(saved ? [...saved.detectedRegions] : []);
        this.noWatermarkFound.set(saved ? saved.noWatermarkFound : false);
        this.matchedMark.set(saved ? saved.matchedMark : null);
      }
    }
    this.redrawOverlay();

    // Check reusable watermark library once per uploaded image (uses cached fingerprints & downscaled coarse match)
    if (this.library && !this.checkedMatchFileIds.has(primary.id)) {
      this.checkedMatchFileIds.add(primary.id);
      void this.checkSavedLibraryMatch(primary.file, primary.id);
    }
  }

  private async checkSavedLibraryMatch(file: File, fileId: string): Promise<void> {
    if (!this.library) return;
    const match = await this.library.matchUpload(file);
    if (match && this.state.primaryFile()?.id === fileId) {
      this.matchedMark.set(match);
    }
  }

  async applySavedMatch(match: WmSavedMarkMatch): Promise<void> {
    this.state.detectedRegions.update((list) => [
      ...list,
      {
        x: match.x,
        y: match.y,
        width: match.width,
        height: match.height,
        confidence: 1,
        source: 'template',
      },
    ]);

    if (match.maskDataUrl && this.fullMaskCanvas) {
      const ctx = this.fullMaskCanvas.getContext('2d');
      if (ctx) {
        const img = new Image();
        img.onload = () => {
          this.pushUndo();
          ctx.drawImage(img, match.x, match.y, match.width, match.height);
          this.redrawOverlay();
        };
        img.src = match.maskDataUrl;
      }
    }
    this.matchedMark.set(null);
  }

  openLibrary(): void {
    if (this.libraryCloseTimer !== null) {
      clearTimeout(this.libraryCloseTimer);
      this.libraryCloseTimer = null;
    }
    this.libraryClosing.set(false);
    this.libraryOpen.set(true);
    void this.library?.loadMarks(false);
  }

  closeLibrary(): void {
    if (!this.libraryOpen() || this.libraryClosing()) return;
    this.libraryClosing.set(true);
    if (this.libraryCloseTimer !== null) clearTimeout(this.libraryCloseTimer);
    this.libraryCloseTimer = setTimeout(() => {
      this.libraryOpen.set(false);
      this.libraryClosing.set(false);
      this.libraryCloseTimer = null;
    }, 190);
  }

  renameSavedMark(id: string, name: string): void {
    void this.library?.renameMark(id, name);
  }

  deleteSavedMark(id: string): void {
    void this.library?.deleteMark(id);
  }

  baseFilename(full: string): string {
    return full.replace(/\.[^.]+$/, '');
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

  commitRename(id: string, nextRaw: string, current: string): void {
    const canceled = this.renameCanceled;
    this.renameCanceled = false;
    this.isRenamingTitle.set(false);
    if (canceled) return;
    const cleaned = nextRaw.replace(/[\\/:*?"<>|]/g, '').replace(/\.[^.]+$/, '').trim();
    if (!cleaned || cleaned === this.baseFilename(current)) return;
    this.state.renameInputFile(id, cleaned);
  }

  async detectAndPaint(): Promise<void> {
    this.noWatermarkFound.set(false);
    const regions = await this.state.runAutoDetect();
    const primary = this.state.primaryFile();
    if (primary) {
      this.refreshEditedBadge(
        primary.id,
        regions.length > 0 || (this.fullMaskCanvas ? this.hasPaintedPixels(this.fullMaskCanvas) : false)
      );
    }
    if (regions.length === 0 && !this.state.errorMessage()) {
      this.noWatermarkFound.set(true);
    }
  }

  removeDetectedRegion(index: number): void {
    this.state.detectedRegions.update((list) => list.filter((_, i) => i !== index));
    const primary = this.state.primaryFile();
    if (primary) {
      this.refreshEditedBadge(
        primary.id,
        this.state.detectedRegions().length > 0 || (this.fullMaskCanvas ? this.hasPaintedPixels(this.fullMaskCanvas) : false)
      );
    }
  }

  onPointerDown(event: PointerEvent): void {
    const canvasEl = this.maskCanvas()?.nativeElement;
    if (!canvasEl || !this.fullMaskCanvas) return;
    this.noWatermarkFound.set(false);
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
    const primary = this.state.primaryFile();
    if (primary) {
      this.refreshEditedBadge(
        primary.id,
        (this.fullMaskCanvas ? this.hasPaintedPixels(this.fullMaskCanvas) : false) ||
          this.state.detectedRegions().length > 0
      );
    }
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
    const primary = this.state.primaryFile();
    if (primary) {
      this.refreshEditedBadge(
        primary.id,
        this.hasPaintedPixels(this.fullMaskCanvas) || this.state.detectedRegions().length > 0
      );
    }
  }

  clearMask(): void {
    if (!this.fullMaskCanvas) return;
    this.pushUndo();
    const ctx = this.fullMaskCanvas.getContext('2d');
    ctx?.clearRect(0, 0, this.fullMaskCanvas.width, this.fullMaskCanvas.height);
    this.state.detectedRegions.set([]);
    this.noWatermarkFound.set(false);
    this.redrawOverlay();
    const primary = this.state.primaryFile();
    if (primary) {
      this.refreshEditedBadge(primary.id, false);
    }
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
      void this.state.addFiles(files, false);
    }
  }

  onAddFiles(event: Event): void {
    const input = event.target as HTMLInputElement;
    const files = input.files ? Array.from(input.files) : [];
    input.value = '';
    if (files.length > 0) {
      void this.state.addFiles(files, false);
    }
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    const files = event.dataTransfer?.files ? Array.from(event.dataTransfer.files) : [];
    if (files.length > 0) {
      void this.state.addFiles(files, false);
    }
  }

  removeFile(id: string): void {
    this.perImageStates.delete(id);
    this.checkedMatchFileIds.delete(id);
    this.refreshEditedBadge(id, false);
    if (this.lastPrimaryFileId === id) {
      this.lastPrimaryFileId = null;
      this.fullMaskCanvas = null;
    }
    this.state.removeFile(id);
    if (!this.state.hasFiles()) {
      void this.state.navigate(this.router, '');
    }
  }

  formatSize(bytes: number): string {
    return formatBytes(bytes);
  }

  goBack(): void {
    void this.state.navigate(this.router, '');
  }

  startOver(): void {
    this.perImageStates.clear();
    this.checkedMatchFileIds.clear();
    this.editedFileIds.set(new Set());
    this.lastPrimaryFileId = null;
    this.fullMaskCanvas = null;
    this.noWatermarkFound.set(false);
    this.matchedMark.set(null);
    this.zoomLevel.set(null);
    this.state.resetAll();
    void this.state.navigate(this.router, '');
  }

  private canvasToMaskBlob(canvas: HTMLCanvasElement | null): Promise<Blob | null> {
    if (!canvas || !this.hasPaintedPixels(canvas)) return Promise.resolve(null);
    return new Promise<Blob | null>((resolve) => canvas.toBlob((b) => resolve(b), 'image/png'));
  }

  async submit(): Promise<void> {
    this.saveCurrentEditorState();
    const maskBlob = await this.canvasToMaskBlob(this.fullMaskCanvas);
    const regions = this.state.detectedRegions();
    const primary = this.state.primaryFile();

    if (primary && this.library && (maskBlob || regions.length > 0)) {
      void this.library.saveConfirmedMark({
        input: primary,
        maskCanvas: maskBlob ? this.fullMaskCanvas : null,
        maskBlob,
        regions,
      });
    }

    const allFiles = this.state.files();
    let perImageEdits: { masks: (Blob | null)[]; regions: WmDetectedRegion[][] } | undefined;
    if (this.state.mode() === 'inpaint' && allFiles.length > 1) {
      const masks: (Blob | null)[] = [];
      const allRegions: WmDetectedRegion[][] = [];
      for (const f of allFiles) {
        const entry = this.perImageStates.get(f.id);
        if (entry) {
          masks.push(await this.canvasToMaskBlob(entry.fullMaskCanvas));
          allRegions.push([...entry.detectedRegions]);
        } else {
          masks.push(null);
          allRegions.push([]);
        }
      }
      perImageEdits = { masks, regions: allRegions };
    }

    if (perImageEdits) {
      await this.state.submitAndWait(this.router, maskBlob, regions, perImageEdits);
    } else {
      await this.state.submitAndWait(this.router, maskBlob, regions);
    }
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
