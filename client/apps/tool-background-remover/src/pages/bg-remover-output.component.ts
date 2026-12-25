// apps/tool-background-remover/src/pages/bg-remover-output.component.ts
import {
  Component,
  ChangeDetectionStrategy,
  ElementRef,
  OnDestroy,
  OnInit,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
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
  TsNextStepSuggestionsComponent,
} from '@acklet/tool-shell';
import {
  BG_REMOVER_LIMITS,
  BgAspectRatio,
  BgType,
  GRADIENT_PRESETS,
  SOLID_COLOR_PRESETS,
} from '../models/bg-remover.models';
import { BgLocalResultItem, BgRemoverStateService } from '../services/bg-remover-state.service';
import { TranslocoPipe } from '@jsverse/transloco';
import { tKey } from '@acklet/shared';

const TOUCH_UP_TOOLTIP_MS = 10_000;

@Component({
  selector: 'app-bg-remover-output',
  standalone: true,
  imports: [CommonModule, HlmButton, TsIconComponent, TsDropboxButtonComponent, TsNextStepSuggestionsComponent, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (state.localSession(); as sess) {
      <div class="bg-output-layout">
        <div class="bg-output-grid">
          <!-- Left: Comparison Stage + Output Zoom + Bottom Thumbnail Filmstrip -->
          <section class="bg-panel bg-compare-panel" [attr.aria-label]="'background-remover.bgRemoverOutput.beforeAndAfterComparisonAria' | transloco">
            <header class="bg-stage-header">
              <div class="bg-header-left">
                <button type="button" hlmBtn variant="outline" size="sm" class="bg-btn-ghost" (click)="backToInput()">
                  <ts-icon name="arrow-left" [size]="15" />
                  <span>{{ 'background-remover.bgRemoverOutput.adjust' | transloco }}</span>
                </button>
                <div class="bg-title-col">
                  @if (selectedItem(); as curTitleItem) {
                    @if (isRenamingTitle()) {
                      <div class="bg-rename-editor">
                        <input
                          #titleRenameInput
                          type="text"
                          class="bg-rename-input"
                          maxlength="80"
                          translate="no"
                          [value]="baseFilename(curTitleItem.originalFilename)"
                          [attr.aria-label]="'background-remover.enh.renameFileAria' | transloco"
                          (keydown.enter)="$any($event.target).blur()"
                          (keydown.escape)="cancelRename($any($event.target), curTitleItem.originalFilename)"
                          (blur)="commitRename(curTitleItem.fileId, $any($event.target).value, curTitleItem.originalFilename)"
                        />
                        <span class="bg-rename-ext font-mono">.{{ curTitleItem.outputFormat || 'png' }}</span>
                      </div>
                    } @else {
                      <h1 class="bg-title" tabindex="-1">
                        <span class="sr-only">{{ 'background-remover.bgRemoverOutput.backgroundRemoverOutput' | transloco }} </span>
                        <button
                          type="button"
                          class="bg-rename-trigger"
                          [attr.title]="'common.actions.rename' | transloco"
                          [attr.aria-label]="'background-remover.enh.renameFileAria' | transloco"
                          (click)="startRename()"
                        >
                          <span class="bg-rename-text" translate="no">{{ displayFilename(curTitleItem.originalFilename, curTitleItem.outputFormat) }}</span>
                          <ts-icon name="pencil" [size]="13" class="bg-rename-icon" />
                        </button>
                      </h1>
                    }
                  }
                </div>
              </div>

              <div class="bg-header-actions">
                @if (selectedItem()?.originalBlob) {
                  <div
                    class="bg-touchup-wrap"
                    (mouseenter)="isTouchUpHovered.set(true)"
                    (mouseleave)="isTouchUpHovered.set(false)"
                    (focusin)="isTouchUpHovered.set(true)"
                    (focusout)="isTouchUpHovered.set(false)"
                  >
                    <button
                      type="button"
                      hlmBtn variant="outline"
                      size="sm"
                      class="bg-btn-ghost"
                      [disabled]="state.isProcessing()"
                      aria-describedby="bg-touchup-hint"
                      (click)="openMaskEditor()"
                    >
                      <ts-icon name="brush" [size]="14" />
                      <span>{{ 'background-remover.enh.touchUp' | transloco }}</span>
                    </button>
                    @if (showTouchUpHint() || isTouchUpHovered()) {
                      <div id="bg-touchup-hint" class="bg-touchup-tooltip" role="tooltip">
                        {{ 'background-remover.enh.touchUpTooltip' | transloco }}
                      </div>
                    }
                  </div>
                }

                <button type="button" hlmBtn variant="outline" size="sm" class="bg-btn-ghost" (click)="startOver()">
                  <ts-icon name="rotate-ccw" [size]="14" />
                  <span>{{ 'background-remover.bgRemoverOutput.startOver' | transloco }}</span>
                </button>

                @if (selectedItem(); as cur) {
                  @if (cur.resultUrl) {
                    <a
                      [href]="cur.resultUrl"
                      [download]="downloadFilename(cur)"
                      class="bg-download-btn"
                      (click)="onDownloadClick()"
                    >
                      <ts-icon name="download" [size]="15" />
                      <span>{{ (cur.outputFormat === 'jpg' ? 'background-remover.enh.downloadJpg' : 'background-remover.bgRemoverOutput.downloadPng') | transloco }}</span>
                    </a>
                  }
                }

                @if (sess.zipUrl) {
                  <a href="{{ sess.zipUrl }}" download="background-removed-batch.zip" class="bg-download-btn is-zip" (click)="onDownloadClick()">
                    <ts-icon name="download" [size]="15" />
                    <span>{{ 'background-remover.bgRemoverOutput.allZip' | transloco }}</span>
                  </a>
                }

                @if (selectedItem()?.resultUrl && cloudGoogleDrive?.isPickerConfigured()) {
                  <ts-cloud-button provider="google" mode="export" label="Drive" (exportRequested)="saveToCloud('google')" />
                }
                @if (selectedItem()?.resultUrl && cloudDropbox?.isConfigured()) {
                  <ts-dropbox-button provider="dropbox" mode="export" label="Dropbox" (exportRequested)="saveToCloud('dropbox')" />
                }
              </div>
            </header>

            @if (selectedItem()?.needsEdgeReview) {
              <div class="bg-inline-notice" role="status">
                <ts-icon name="alert-triangle" [size]="14" />
                <span>{{ 'background-remover.enh.edgeSoftNote' | transloco }}</span>
              </div>
            }
            @if (selectedItem()?.settings?.preset === 'passport' && !selectedItem()?.faceDetected) {
              <div class="bg-inline-notice" role="status">
                <ts-icon name="alert-triangle" [size]="14" />
                <span>{{ 'background-remover.enh.passportHeadWarn' | transloco }}</span>
              </div>
            }

            @if (selectedItem(); as item) {
              @if (item.status === 'COMPLETED' && item.resultUrl && item.originalUrl) {
                <div class="bg-stage-well" (wheel)="onStageWheel($event)">
                  <div class="bg-stage-inner" [class.is-zoomed]="isZoomed()">
                    <div
                      class="bg-compare-frame"
                      [class.is-checkerboard]="item.settings.bgType === 'transparent' && item.settings.preset !== 'product' && item.settings.preset !== 'passport'"
                      [class.is-zoomed]="isZoomed()"
                      [style.aspect-ratio]="!isZoomed() ? (item.outputWidth + ' / ' + item.outputHeight) : null"
                      [style.width.px]="zoomedWidth()"
                      [style.height.px]="zoomedHeight()"
                      (pointerdown)="onSliderPointerDown($event)"
                      (pointermove)="onSliderPointerMove($event)"
                      (pointerup)="onSliderPointerUp()"
                      (pointercancel)="onSliderPointerUp()"
                    >
                      <img [src]="item.resultUrl" [attr.alt]="'background-remover.bgRemoverOutput.backgroundRemovedOutput' | transloco" class="bg-compare-img" [class.is-pixelated]="(zoomLevel() ?? 1) > 1" draggable="false" />
                      <div class="bg-before-clip" [style.clip-path]="'inset(0 ' + (100 - sliderPct()) + '% 0 0)'">
                        <img [src]="item.alignedOriginalUrl || item.originalUrl" [attr.alt]="'background-remover.bgRemoverOutput.originalInputImage' | transloco" class="bg-compare-img" [class.is-pixelated]="(zoomLevel() ?? 1) > 1" draggable="false" />
                      </div>
                      <div class="bg-slider-line" [style.left.%]="sliderPct()">
                        <div class="bg-slider-handle"><ts-icon name="arrow-left-right" [size]="14" /></div>
                      </div>
                      @if (((zoomLevel() ?? 1) * item.outputWidth) >= 160) {
                        <span class="bg-corner-tag is-left">{{ 'common.formats.original' | transloco }}</span>
                        <span class="bg-corner-tag is-right">{{ 'background-remover.bgRemoverOutput.cutout' | transloco }}</span>
                      }
                    </div>
                  </div>

                  <div class="bg-zoom-rail" role="group" [attr.aria-label]="'background-remover.enh.zoomControlsAria' | transloco">
                    <button type="button" class="bg-zoom-btn" [disabled]="!canZoomIn()" (click)="zoomIn()" [attr.aria-label]="'background-remover.enh.zoomIn' | transloco" [attr.title]="'background-remover.enh.zoomIn' | transloco">
                      <ts-icon name="plus" [size]="14" />
                    </button>
                    <button type="button" class="bg-zoom-readout font-mono" (click)="resetZoom()" [attr.aria-label]="'background-remover.enh.resetZoomFit' | transloco" [attr.title]="'background-remover.enh.resetZoomFit' | transloco">
                      {{ zoomLevel() === null ? ('background-remover.enh.zoomFit' | transloco) : zoomLabel() }}
                    </button>
                    <button type="button" class="bg-zoom-btn" [disabled]="!canZoomOut()" (click)="zoomOut()" [attr.aria-label]="'background-remover.enh.zoomOut' | transloco" [attr.title]="'background-remover.enh.zoomOut' | transloco">
                      <ts-icon name="minus" [size]="14" />
                    </button>
                  </div>
                </div>

                <!-- Aspect ratio chips -->
                <div class="bg-aspect-row" [attr.aria-label]="'background-remover.enh.aspectRatio' | transloco">
                  <span class="bg-sub-label">{{ 'background-remover.enh.aspectRatio' | transloco }}</span>
                  @for (ar of aspectRatios; track ar.id) {
                    <button type="button" class="bg-pill" [class.is-active]="item.settings.aspectRatio === ar.id" [disabled]="state.isRecomposing()" (click)="applyAspectRatio(ar.id)">
                      {{ ar.labelKey | transloco }}
                    </button>
                  }
                </div>
              } @else {
                <div class="bg-failed-box"><p>{{ item.error || 'This image failed to process.' }}</p></div>
              }
            }

            <!-- Compact Output Thumbnail Filmstrip (matching Watermark Remover) -->
            @if (sess.items.length > 1) {
              <div class="bg-batch-strip" [attr.aria-label]="'background-remover.bgRemoverOutput.batchResultsAria' | transloco">
                @for (it of sess.items; track it.fileId; let i = $index) {
                  <button
                    type="button"
                    class="bg-batch-chip"
                    [class.is-active]="state.selectedResultIndex() === i"
                    [class.is-fail]="it.status === 'FAILED'"
                    (click)="selectResult(i)"
                  >
                    @if (it.resultUrl || it.originalUrl; as tUrl) {
                      <img [src]="tUrl" [alt]="it.originalFilename" class="bg-chip-thumb" />
                    }
                    <span class="bg-chip-name" translate="no">{{ it.originalFilename }}</span>
                    <ts-icon [name]="it.status === 'FAILED' ? 'x' : 'check'" [size]="12" />
                  </button>
                }
              </div>
            }
          </section>

          <!-- Right: Live Background Replacement Panel (with Solid Color Picker) -->
          <aside class="bg-panel bg-backdrop-panel" [attr.aria-label]="'background-remover.bgRemoverOutput.replaceBackgroundAria' | transloco">
            <div class="bg-backdrop-body">
              <div class="bg-panel-title-row">
                <h3 class="bg-panel-title">{{ 'background-remover.bgRemoverOutput.replaceBackground' | transloco }}</h3>
                @if (sess.items.length > 1 && selectedItem(); as sc) {
                  <span class="bg-scope-pill" translate="no">{{ sc.originalFilename }}</span>
                }
              </div>

              <div class="bg-type-pills">
                <button type="button" class="bg-pill" [class.is-active]="selectedItem()?.settings?.bgType === 'transparent'" [disabled]="state.isRecomposing()" (click)="applyBg('transparent', '')">
                  {{ 'background-remover.bgRemoverOutput.transparent' | transloco }}
                </button>
                <button type="button" class="bg-pill" [class.is-active]="selectedItem()?.settings?.bgType === 'color'" [disabled]="state.isRecomposing()" (click)="applyBg('color', activeColorHex())">
                  {{ 'background-remover.bgRemoverOutput.solidColor' | transloco }}
                </button>
                <button type="button" class="bg-pill" [class.is-active]="selectedItem()?.settings?.bgType === 'gradient'" [disabled]="state.isRecomposing()" (click)="applyBg('gradient', gradientPresets[0].value)">
                  {{ 'background-remover.bgRemoverOutput.gradient' | transloco }}
                </button>
                <button type="button" class="bg-pill" [class.is-active]="selectedItem()?.settings?.bgType === 'image'" [disabled]="state.isRecomposing()" (click)="bgFileInput.click()">
                  {{ 'background-remover.bgRemoverOutput.customImage' | transloco }}
                </button>
              </div>

              <input #bgFileInput type="file" [accept]="limits.acceptedFormatsAttr" class="bg-hidden-input" (change)="onUploadCustomBg($event)" />

              <div class="bg-sub-block">
                <span class="bg-sub-label">{{ 'background-remover.bgRemoverOutput.solidColors' | transloco }}</span>
                <div class="bg-swatches">
                  @for (c of colorPresets; track c) {
                    <button
                      type="button"
                      class="bg-swatch"
                      [style.background]="c"
                      [class.is-active]="selectedItem()?.settings?.bgType === 'color' && selectedItem()?.settings?.bgValue === c"
                      [disabled]="state.isRecomposing()"
                      (click)="applyBg('color', c)"
                      [attr.aria-label]="'Solid color ' + c"
                    ></button>
                  }
                  <label class="bg-color-picker-btn" [attr.title]="'background-remover.enh.pickColor' | transloco">
                    <span class="bg-color-wheel" aria-hidden="true"></span>
                    <ts-icon name="pipette" [size]="13" />
                    <span class="bg-color-picker-label font-mono">{{ activeColorHex() }}</span>
                    <input
                      type="color"
                      class="bg-color-picker-native"
                      [value]="activeColorHex()"
                      (input)="applyBg('color', $any($event.target).value.toUpperCase())"
                      [attr.aria-label]="'background-remover.enh.pickColor' | transloco"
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
                      [class.is-active]="selectedItem()?.settings?.bgType === 'gradient' && selectedItem()?.settings?.bgValue === g.value"
                      [disabled]="state.isRecomposing()"
                      (click)="applyBg('gradient', g.value)"
                      [title]="g.label"
                    ></button>
                  }
                </div>
              </div>
            </div>

            @if (selectedItem(); as activeBgItem) {
              @if (activeBgItem.status === 'COMPLETED' && activeBgItem.resultBlob) {
                <ts-next-step-suggestions
                  [resultReady]="true"
                  [context]="{
                    sourceToolId: 'background-remover',
                    producedType: 'image',
                    outputSizeBytes: activeBgItem.resultBlob.size,
                    completedIntent: 'edit'
                  }"
                  [completionKey]="activeBgItem.fileId + ':' + activeBgItem.resultBlob.size"
                  [outputFile]="activeBgItem.resultBlob"
                  [outputFilename]="activeBgItem.originalFilename || ('cutout.' + activeBgItem.outputFormat)"
                />
              }
            }
          </aside>
        </div>

        <!-- Touch Up Modal Editor (animated open/close + circular SVG brush cursor) -->
        @if (maskEditorOpen() && selectedItem(); as edItem) {
          <div class="bg-modal-backdrop" [class.is-closing]="maskEditorClosing()" (click)="closeMaskEditor()">
            <div class="bg-mask-modal" [class.is-closing]="maskEditorClosing()" role="dialog" aria-modal="true" (click)="$event.stopPropagation()">
              <header class="bg-mask-header">
                <div>
                  <h2>{{ 'background-remover.enh.touchUp' | transloco }}</h2>
                  <p>{{ 'background-remover.enh.touchUpTooltip' | transloco }}</p>
                </div>
                <button type="button" class="bg-icon-close" (click)="closeMaskEditor()"><ts-icon name="x" [size]="16" /></button>
              </header>

              <div class="bg-mask-toolbar">
                <button type="button" class="bg-pill" [class.is-active]="maskTool() === 'keep'" (click)="maskTool.set('keep')">
                  <ts-icon name="brush" [size]="13" />
                  <span>{{ 'background-remover.enh.keepBrush' | transloco }}</span>
                </button>
                <button type="button" class="bg-pill" [class.is-active]="maskTool() === 'remove'" (click)="maskTool.set('remove')">
                  <ts-icon name="eraser" [size]="13" />
                  <span>{{ 'background-remover.enh.eraseBrush' | transloco }}</span>
                </button>
                <label class="bg-mask-size">
                  <span>{{ maskBrushSize() + 'px' }}</span>
                  <input type="range" min="8" max="120" [value]="maskBrushSize()" (input)="maskBrushSize.set(+$any($event.target).value)" />
                </label>
                <button type="button" class="bg-pill" [disabled]="maskUndoStack().length === 0" (click)="undoMask()">
                  <ts-icon name="undo" [size]="13" />
                  <span>{{ 'background-remover.enh.undo' | transloco }}</span>
                </button>
              </div>

              <div class="bg-mask-stage">
                <div class="bg-mask-frame">
                  <img [src]="edItem.originalUrl" class="bg-mask-bg" alt="" />
                  <canvas
                    #fixMaskCanvas
                    class="bg-mask-canvas"
                    [style.cursor]="maskCanvasCursor()"
                    (pointerdown)="onMaskDown($event)"
                    (pointermove)="onMaskMove($event)"
                    (pointerup)="onMaskUp()"
                    (pointercancel)="onMaskUp()"
                  ></canvas>
                </div>
              </div>

              <footer class="bg-mask-footer">
                <button type="button" hlmBtn variant="outline" size="sm" (click)="closeMaskEditor()">{{ 'background-remover.enh.cancel' | transloco }}</button>
                <button type="button" hlmBtn size="sm" class="bg-rerun-btn" [disabled]="isRerunningMask()" (click)="submitMaskRerun()">
                  {{ (isRerunningMask() ? 'background-remover.enh.rerunning' : 'background-remover.enh.rerun') | transloco }}
                </button>
              </footer>
            </div>
          </div>
        }
      </div>
    }
  `,
  styles: [`
    :host { display: flex; flex-direction: column; width: 100%; height: 100%; min-height: 0; flex: 1 1 0%; }
    .bg-hidden-input { display: none; }
    .bg-output-layout {
      width: 100%; max-width: 1240px; height: 100%; min-height: 0; flex: 1 1 0%;
      margin: 0 auto; display: flex; flex-direction: column; gap: 12px; overflow: hidden;
    }
    .bg-output-grid {
      flex: 1 1 0%; min-height: 0; display: grid;
      grid-template-columns: minmax(0, 1.6fr) 310px; grid-template-rows: minmax(0, 1fr); gap: 16px;
    }
    .bg-panel {
      height: 100%; min-height: 0; box-sizing: border-box;
      background: var(--ts-surface-raised, var(--bg-card));
      border: 1px solid var(--border); border-radius: 18px; padding: 16px;
      display: flex; flex-direction: column; overflow: hidden;
    }
    .bg-compare-panel { gap: 10px; background: transparent; border-color: transparent; box-shadow: none; padding: 6px 4px 12px; }
    .bg-stage-header { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; flex-shrink: 0; }
    .bg-header-left, .bg-header-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .bg-title-col { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
    .bg-title { margin: 0; font-size: 15px; font-weight: 700; color: var(--text); outline: none; display: flex; align-items: center; min-width: 0; }
    .bg-rename-trigger {
      display: inline-flex; align-items: center; gap: 6px; max-width: 280px;
      padding: 4px 8px; margin: -4px -8px; border: 1px solid transparent; border-radius: 8px;
      background: transparent; color: var(--text); font-size: 15px; font-weight: 700;
      cursor: pointer; transition: background-color 140ms ease, border-color 140ms ease;
    }
    .bg-rename-trigger:hover, .bg-rename-trigger:focus-visible {
      background: color-mix(in srgb, var(--accent) 8%, transparent);
      border-color: color-mix(in srgb, var(--accent) 30%, transparent);
      outline: none;
    }
    .bg-rename-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .bg-rename-icon { color: var(--text-2); flex-shrink: 0; transition: color 140ms ease; }
    .bg-rename-trigger:hover .bg-rename-icon, .bg-rename-trigger:focus-visible .bg-rename-icon { color: var(--accent); }
    .bg-rename-editor {
      display: inline-flex; align-items: center; gap: 3px; max-width: 280px;
      height: 30px; padding: 0 8px; border-radius: 8px;
      border: 1px solid var(--accent);
      background: var(--ts-surface-raised, var(--bg-card));
      box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 18%, transparent);
    }
    .bg-rename-input {
      border: none; outline: none; background: transparent; color: var(--text);
      font-size: 14px; font-weight: 700; width: 155px; min-width: 60px; max-width: 205px; padding: 0;
    }
    .bg-rename-ext { font-size: 12px; color: var(--text-2); flex-shrink: 0; }
    .bg-btn-ghost { border-radius: 10px !important; font-weight: 600 !important; display: inline-flex; align-items: center; gap: 5px; }
    .bg-touchup-wrap { position: relative; display: inline-flex; align-items: center; }
    .bg-touchup-tooltip {
      position: absolute; top: calc(100% + 8px); left: 50%; transform: translateX(-50%); z-index: 40;
      width: max-content; max-width: 245px; padding: 7px 11px; border-radius: 9px;
      background: #0f172a; color: #f8fafc; border: 1px solid rgba(148,163,184,0.28);
      font-size: 11.5px; font-weight: 600; line-height: 1.35; text-align: center;
      box-shadow: 0 10px 26px rgba(15,23,42,0.28); pointer-events: none;
    }
    .bg-touchup-tooltip::before {
      content: ''; position: absolute; top: -5px; left: 50%; transform: translateX(-50%) rotate(45deg);
      width: 9px; height: 9px; background: #0f172a;
      border-top: 1px solid rgba(148,163,184,0.28); border-left: 1px solid rgba(148,163,184,0.28);
    }
    .bg-download-btn, .bg-download-btn:visited {
      display: inline-flex; align-items: center; gap: 6px; height: 34px; padding: 0 14px;
      border-radius: 10px; background: var(--accent); color: var(--accent-ink, #fff) !important;
      font-size: 13px; font-weight: 700; text-decoration: none;
    }
    .bg-download-btn.is-zip { background: var(--accent-strong, #1d4ed8); }
    .bg-inline-notice {
      flex-shrink: 0; display: inline-flex; align-items: center; gap: 8px;
      padding: 7px 11px; border-radius: 10px;
      background: rgba(245,158,11,0.12); border: 1px solid rgba(245,158,11,0.35);
      color: var(--text); font-size: 12px; font-weight: 600;
    }
    .bg-inline-notice ts-icon { color: #d97706; flex-shrink: 0; }
    .bg-stage-well {
      position: relative; flex: 1 1 0%; min-height: 0; border-radius: 16px;
      background: var(--ts-surface-inset, var(--bg));
      border: 1px solid color-mix(in srgb, var(--border) 60%, transparent);
      display: flex; align-items: center; justify-content: center; padding: 10px; overflow: hidden;
    }
    .bg-stage-inner { width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; min-height: 0; }
    .bg-stage-inner.is-zoomed { overflow: auto; align-items: flex-start; justify-content: flex-start; scrollbar-width: thin; }
    .bg-compare-frame { position: relative; display: block; max-width: 100%; max-height: 100%; height: 100%; width: auto; line-height: 0; border-radius: 10px; overflow: hidden; cursor: ew-resize; user-select: none; touch-action: none; }
    .bg-compare-frame.is-zoomed { max-width: none; max-height: none; flex-shrink: 0; margin: auto; }
    .bg-compare-frame.is-checkerboard { background: repeating-conic-gradient(rgba(148,163,184,.22) 0% 25%, transparent 0% 50%) 0 0 / 16px 16px; }
    .bg-compare-img { display: block; width: 100%; height: 100%; object-fit: fill; }
    .bg-compare-img.is-pixelated { image-rendering: pixelated; }
    .bg-before-clip { position: absolute; inset: 0; overflow: hidden; }
    .bg-before-clip .bg-compare-img { width: 100%; height: 100%; }
    .bg-slider-line { position: absolute; top: 0; bottom: 0; width: 2px; background: var(--accent); transform: translateX(-1px); pointer-events: none; }
    .bg-slider-handle { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); width: 30px; height: 30px; border-radius: 999px; background: var(--accent); color: #fff; display: flex; align-items: center; justify-content: center; box-shadow: 0 4px 14px rgba(0,0,0,.25); }
    .bg-corner-tag { position: absolute; top: 10px; padding: 3px 8px; border-radius: 999px; background: rgba(15,23,42,.72); color: #fff; font-size: 11px; font-weight: 700; line-height: 1.2; white-space: nowrap; pointer-events: none; }
    .bg-corner-tag.is-left { left: 10px; }
    .bg-corner-tag.is-right { right: 10px; }
    .bg-zoom-rail {
      position: absolute; right: 12px; bottom: 12px; z-index: 6;
      display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 4px;
      border-radius: 12px;
      background: color-mix(in srgb, var(--ts-surface-raised, var(--bg-card)) 94%, transparent);
      border: 1px solid var(--border); box-shadow: 0 8px 24px rgba(0,0,0,.16); backdrop-filter: blur(8px);
    }
    .bg-zoom-btn { width: 28px; height: 28px; border: none; border-radius: 8px; background: transparent; color: var(--text); display: inline-flex; align-items: center; justify-content: center; cursor: pointer; }
    .bg-zoom-btn:hover:not(:disabled) { background: color-mix(in srgb, var(--accent) 12%, transparent); color: var(--accent); }
    .bg-zoom-btn:disabled { opacity: 0.35; cursor: not-allowed; }
    .bg-zoom-readout { border: none; background: transparent; color: var(--text-2); font-size: 10px; font-weight: 700; padding: 3px 4px; border-radius: 6px; cursor: pointer; min-width: 34px; text-align: center; }
    .bg-aspect-row { flex-shrink: 0; display: flex; align-items: center; gap: 6px; flex-wrap: wrap; padding-bottom: 2px; }
    .bg-batch-strip { flex-shrink: 0; display: flex; align-items: center; gap: 8px; overflow-x: auto; padding-top: 2px; scrollbar-width: thin; }
    .bg-batch-chip {
      display: flex; align-items: center; gap: 7px; max-width: 210px; flex-shrink: 0;
      padding: 4px 10px 4px 4px; border-radius: 10px; border: 1px solid var(--border);
      background: var(--ts-surface-raised, var(--bg-card)); color: var(--text);
      font-size: 12px; font-weight: 600; cursor: pointer;
    }
    .bg-batch-chip.is-active { border-color: var(--accent); background: color-mix(in srgb, var(--accent) 10%, var(--ts-surface-raised, var(--bg-card))); }
    .bg-batch-chip.is-fail { border-color: rgba(239,68,68,.5); }
    .bg-chip-thumb { width: 32px; height: 32px; border-radius: 6px; object-fit: cover; flex-shrink: 0; }
    .bg-chip-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 130px; }
    .bg-backdrop-body { flex: 1 1 0%; overflow-y: auto; display: flex; flex-direction: column; gap: 14px; margin-right: -16px; padding-right: 16px; scrollbar-width: thin; scrollbar-gutter: stable; }
    .bg-panel-title-row { display: flex; align-items: center; justify-content: space-between; gap: 6px; flex-wrap: wrap; }
    .bg-panel-title { margin: 0; font-size: 13.5px; font-weight: 700; color: var(--text); }
    .bg-scope-pill { font-size: 10.5px; padding: 2px 7px; border-radius: 999px; background: color-mix(in srgb, var(--accent) 12%, transparent); color: var(--accent); max-width: 140px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .bg-type-pills { display: flex; flex-wrap: wrap; gap: 6px; }
    .bg-pill { padding: 6px 10px; border-radius: 999px; border: 1px solid var(--border); background: var(--ts-surface-inset, var(--bg)); color: var(--text); font-size: 12px; font-weight: 600; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; }
    .bg-pill.is-active { background: var(--accent); border-color: var(--accent); color: var(--accent-ink, #fff); }
    .bg-sub-block { display: flex; flex-direction: column; gap: 7px; }
    .bg-sub-label { font-size: 11.5px; font-weight: 600; color: var(--text-2); }
    .bg-swatches { display: flex; flex-wrap: wrap; align-items: center; gap: 7px; }
    .bg-swatch { width: 28px; height: 28px; border-radius: 7px; border: 1px solid rgba(15,23,42,.18); cursor: pointer; }
    .bg-swatch.is-active { outline: 2px solid var(--accent); outline-offset: 2px; }
    .bg-color-picker-btn {
      position: relative; display: inline-flex; align-items: center; gap: 5px;
      height: 28px; padding: 0 8px 0 4px; border-radius: 8px;
      border: 1px solid var(--border); background: var(--ts-surface-inset, var(--bg));
      color: var(--text); cursor: pointer; overflow: hidden;
    }
    .bg-color-wheel {
      width: 18px; height: 18px; border-radius: 999px;
      background: conic-gradient(#ef4444, #f59e0b, #eab308, #22c55e, #06b6d4, #3b82f6, #a855f7, #ec4899, #ef4444);
      border: 1px solid rgba(15,23,42,.15); flex-shrink: 0;
    }
    .bg-color-picker-label { font-size: 11px; font-weight: 700; }
    .bg-color-picker-native { position: absolute; inset: 0; opacity: 0; width: 100%; height: 100%; cursor: pointer; }
    .bg-failed-box { flex: 1; display: flex; align-items: center; justify-content: center; color: #ef4444; font-size: 13px; }
    .bg-modal-backdrop {
      position: fixed; inset: 0; background: rgba(15,23,42,.55);
      display: flex; align-items: center; justify-content: center; z-index: 2000; padding: 16px;
      animation: bgBackdropIn 200ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
    }
    .bg-modal-backdrop.is-closing {
      animation: bgBackdropOut 190ms ease-in forwards;
      pointer-events: none;
    }
    .bg-mask-modal {
      width: min(760px, 100%); max-height: 90vh; background: var(--ts-surface-raised, var(--bg-card));
      border: 1px solid var(--border); border-radius: 16px; padding: 16px;
      display: flex; flex-direction: column; gap: 12px;
      box-shadow: 0 22px 54px rgba(15,23,42,.32);
      animation: bgModalIn 240ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
    }
    .bg-mask-modal.is-closing {
      animation: bgModalOut 190ms cubic-bezier(0.4, 0, 1, 1) forwards;
    }
    @keyframes bgBackdropIn { from { opacity: 0; } to { opacity: 1; } }
    @keyframes bgBackdropOut { from { opacity: 1; } to { opacity: 0; } }
    @keyframes bgModalIn {
      from { opacity: 0; transform: translateY(14px) scale(0.955); }
      to { opacity: 1; transform: translateY(0) scale(1); }
    }
    @keyframes bgModalOut {
      from { opacity: 1; transform: translateY(0) scale(1); }
      to { opacity: 0; transform: translateY(10px) scale(0.96); }
    }
    @media (prefers-reduced-motion: reduce) {
      .bg-modal-backdrop, .bg-modal-backdrop.is-closing, .bg-mask-modal, .bg-mask-modal.is-closing {
        animation: none !important;
      }
    }
    .bg-mask-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
    .bg-mask-header h2 { margin: 0; font-size: 15px; color: var(--text); }
    .bg-mask-header p { margin: 2px 0 0; font-size: 12px; color: var(--text-2); }
    .bg-icon-close { border: none; background: transparent; color: var(--text-2); cursor: pointer; padding: 4px; }
    .bg-mask-toolbar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .bg-mask-size { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--text-2); }
    .bg-mask-stage { flex: 1; min-height: 280px; max-height: 55vh; background: var(--ts-surface-inset, var(--bg)); border-radius: 12px; display: flex; align-items: center; justify-content: center; overflow: hidden; padding: 10px; }
    .bg-mask-frame { position: relative; display: inline-flex; max-width: 100%; max-height: 100%; line-height: 0; }
    .bg-mask-bg { max-width: 100%; max-height: 52vh; object-fit: contain; display: block; pointer-events: none; }
    .bg-mask-canvas { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0.52; touch-action: none; }
    .bg-mask-footer { display: flex; justify-content: flex-end; gap: 8px; }
    .bg-rerun-btn { background: var(--accent) !important; color: var(--accent-ink, #fff) !important; }
    .sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0,0,0,0); white-space: nowrap; border: 0; }
    @media (max-width: 960px) {
      .bg-output-layout { height: auto; overflow: visible; }
      .bg-output-grid { grid-template-columns: 1fr; grid-template-rows: auto; height: auto; }
      .bg-panel { height: auto; overflow: visible; }
      .bg-stage-well { min-height: 260px; height: 320px; }
    }
  `],
})
export class BgRemoverOutputComponent implements OnInit, OnDestroy {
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

  // Touch Up tooltip shown by default for 10s, then on hover/focus
  readonly showTouchUpHint = signal<boolean>(true);
  readonly isTouchUpHovered = signal<boolean>(false);
  private touchUpTimer: ReturnType<typeof setTimeout> | null = null;

  // Output Zoom controls
  readonly zoomSteps = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8];
  readonly zoomLevel = signal<number | null>(null);
  readonly isZoomed = computed(() => this.zoomLevel() !== null);
  readonly zoomedWidth = computed(() => {
    const z = this.zoomLevel();
    const it = this.selectedItem();
    return z !== null && it ? Math.round((it.outputWidth || it.width) * z) : null;
  });
  readonly zoomedHeight = computed(() => {
    const z = this.zoomLevel();
    const it = this.selectedItem();
    return z !== null && it ? Math.round((it.outputHeight || it.height) * z) : null;
  });
  readonly zoomLabel = computed(() => (this.zoomLevel() === null ? 'Fit' : `${Math.round(this.zoomLevel()! * 100)}%`));
  readonly canZoomIn = computed(() => (this.zoomLevel() ?? 1) < this.zoomSteps[this.zoomSteps.length - 1]);
  readonly canZoomOut = computed(() => (this.zoomLevel() ?? 1) > this.zoomSteps[0]);

  readonly activeColorHex = computed(() => {
    const v = this.selectedItem()?.settings?.bgValue ?? this.state.bgValue();
    return /^#[0-9a-f]{6}$/i.test(v) ? v.toUpperCase() : '#FFFFFF';
  });

  // Inline title rename state
  readonly titleRenameInput = viewChild<ElementRef<HTMLInputElement>>('titleRenameInput');
  readonly isRenamingTitle = signal<boolean>(false);
  private renameCanceled = false;

  // Touch Up Mask Editor state
  readonly fixMaskCanvas = viewChild<ElementRef<HTMLCanvasElement>>('fixMaskCanvas');
  readonly maskEditorOpen = signal<boolean>(false);
  readonly maskEditorClosing = signal<boolean>(false);
  readonly maskTool = signal<'keep' | 'remove'>('keep');
  readonly maskBrushSize = signal<number>(30);
  readonly maskUndoStack = signal<ImageData[]>([]);
  readonly isRerunningMask = signal<boolean>(false);
  private maskCloseTimer: ReturnType<typeof setTimeout> | null = null;
  private isMaskDrawing = false;
  private isDragging = false;

  readonly maskCanvasCursor = computed(() => {
    const tool = this.maskTool();
    const diameter = Math.max(16, Math.min(48, Math.round(this.maskBrushSize() * 0.75)));
    const size = diameter + 4;
    const c = Math.floor(size / 2);
    const r = Math.max(4, Math.floor(diameter / 2) - 1);
    const stroke = tool === 'remove' ? '#ef4444' : '#2563eb';
    const fill = tool === 'remove' ? 'rgba(239,68,68,0.18)' : 'rgba(37,99,235,0.18)';
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}' viewBox='0 0 ${size} ${size}'><circle cx='${c}' cy='${c}' r='${r + 0.5}' fill='none' stroke='rgba(255,255,255,0.92)' stroke-width='2'/><circle cx='${c}' cy='${c}' r='${r}' fill='${fill}' stroke='${stroke}' stroke-width='1.5'/></svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${c} ${c}, auto`;
  });

  readonly aspectRatios: { id: BgAspectRatio; labelKey: string }[] = [
    { id: 'original', labelKey: 'background-remover.enh.ratioOriginal' },
    { id: '1:1', labelKey: 'background-remover.enh.ratioSquare' },
    { id: '4:5', labelKey: 'background-remover.enh.ratioInsta' },
    { id: '16:9', labelKey: 'background-remover.enh.ratioWide' },
  ];

  constructor() {
    effect(() => {
      const err = this.state.errorMessage();
      if (err) {
        untracked(() => {
          const title = this.i18n?.t('background-remover.bgRemoverOutput.backgroundUpdateErrorTitle') || 'Background Update Error';
          this.toast?.error(err, title);
          this.state.errorMessage.set(null);
        });
      }
    });
  }

  async ngOnInit(): Promise<void> {
    this.showTouchUpHint.set(true);
    this.clearTouchUpTimer();
    this.touchUpTimer = setTimeout(() => this.showTouchUpHint.set(false), TOUCH_UP_TOOLTIP_MS);

    if (!this.state.localSession()) {
      const restored = await this.state.restoreFromIndexedDbIfEmpty();
      if (!restored) {
        this.state.noticeMessage.set('No processed image yet. Upload an image first.');
        void this.state.navigate(this.router, '');
      }
    }
  }

  ngOnDestroy(): void {
    this.clearTouchUpTimer();
    if (this.maskCloseTimer !== null) {
      clearTimeout(this.maskCloseTimer);
      this.maskCloseTimer = null;
    }
  }

  private clearTouchUpTimer(): void {
    if (this.touchUpTimer !== null) {
      clearTimeout(this.touchUpTimer);
      this.touchUpTimer = null;
    }
  }

  zoomIn(): void {
    const cur = this.zoomLevel() ?? 1;
    this.zoomLevel.set(this.zoomSteps.find((s) => s > cur + 0.001) ?? this.zoomSteps[this.zoomSteps.length - 1]);
  }
  zoomOut(): void {
    const cur = this.zoomLevel() ?? 1;
    this.zoomLevel.set([...this.zoomSteps].reverse().find((s) => s < cur - 0.001) ?? this.zoomSteps[0]);
  }
  resetZoom(): void { this.zoomLevel.set(null); }
  onStageWheel(event: WheelEvent): void {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    if (event.deltaY < 0) this.zoomIn(); else this.zoomOut();
  }

  selectResult(index: number): void {
    this.state.selectedResultIndex.set(index);
  }

  downloadFilename(item: BgLocalResultItem): string {
    const base = item.originalFilename.replace(/\.[^.]+$/, '');
    const shadowSuffix = item.hasShadow ? '-shadow' : '';
    return `${base}-nobg${shadowSuffix}.${item.outputFormat || 'png'}`;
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

  applyAspectRatio(ratio: BgAspectRatio): void {
    const targetId = this.selectedItem()?.fileId ?? null;
    void this.state.recompositeWithSettings({ aspectRatio: ratio }, targetId);
  }

  applyBg(bgType: BgType, bgValue: string): void {
    const isBatch = (this.state.localSession()?.items.length ?? 0) > 1;
    const targetId = isBatch ? (this.selectedItem()?.fileId ?? null) : null;
    void this.state.recompositeWithSettings({ bgType, bgValue }, targetId);
  }

  onUploadCustomBg(event: Event): void {
    const input = event.target as HTMLInputElement;
    const f = input.files?.[0] ?? null;
    input.value = '';
    if (f) {
      this.state.setCustomBgImage(f);
      const isBatch = (this.state.localSession()?.items.length ?? 0) > 1;
      void this.state.recompositeWithSettings(
        { bgType: 'image', bgValue: '' },
        isBatch ? (this.selectedItem()?.fileId ?? null) : null,
        f
      );
    }
  }

  async openMaskEditor(): Promise<void> {
    const item = this.selectedItem();
    if (!item?.foregroundUrl) return;
    if (this.maskCloseTimer !== null) {
      clearTimeout(this.maskCloseTimer);
      this.maskCloseTimer = null;
    }
    this.maskEditorClosing.set(false);
    this.maskUndoStack.set([]);
    this.maskEditorOpen.set(true);
    setTimeout(() => {
      const canvasEl = this.fixMaskCanvas()?.nativeElement;
      if (!canvasEl) return;
      canvasEl.width = item.width;
      canvasEl.height = item.height;
      const ctx = canvasEl.getContext('2d');
      if (!ctx) return;
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, item.width, item.height);
      const fgImg = new Image();
      fgImg.onload = () => {
        const tmp = document.createElement('canvas');
        tmp.width = item.width;
        tmp.height = item.height;
        const tCtx = tmp.getContext('2d');
        if (!tCtx) return;
        tCtx.drawImage(fgImg, 0, 0, item.width, item.height);
        tCtx.globalCompositeOperation = 'source-in';
        tCtx.fillStyle = '#FFFFFF';
        tCtx.fillRect(0, 0, item.width, item.height);
        ctx.drawImage(tmp, 0, 0);
      };
      fgImg.src = item.foregroundUrl!;
    }, 30);
  }

  closeMaskEditor(): void {
    if (!this.maskEditorOpen() || this.maskEditorClosing()) return;
    this.maskEditorClosing.set(true);
    if (this.maskCloseTimer !== null) clearTimeout(this.maskCloseTimer);
    this.maskCloseTimer = setTimeout(() => {
      this.maskEditorOpen.set(false);
      this.maskEditorClosing.set(false);
      this.maskCloseTimer = null;
    }, 190);
  }

  onMaskDown(event: PointerEvent): void {
    const canvas = this.fixMaskCanvas()?.nativeElement;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    this.maskUndoStack.update((st) => [...st.slice(-10), ctx.getImageData(0, 0, canvas.width, canvas.height)]);
    canvas.setPointerCapture(event.pointerId);
    this.isMaskDrawing = true;
    this.paintMaskDot(canvas, ctx, event);
  }
  onMaskMove(event: PointerEvent): void {
    if (!this.isMaskDrawing) return;
    const canvas = this.fixMaskCanvas()?.nativeElement;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) this.paintMaskDot(canvas, ctx, event);
  }
  onMaskUp(): void { this.isMaskDrawing = false; }
  private paintMaskDot(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D, event: PointerEvent): void {
    const rect = canvas.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / Math.max(1, rect.width)) * canvas.width;
    const y = ((event.clientY - rect.top) / Math.max(1, rect.height)) * canvas.height;
    const r = Math.max(4, this.maskBrushSize() * Math.max(1, canvas.width / 640));
    ctx.fillStyle = this.maskTool() === 'keep' ? '#FFFFFF' : '#000000';
    ctx.beginPath();
    ctx.arc(x, y, r / 2, 0, Math.PI * 2);
    ctx.fill();
  }
  undoMask(): void {
    const stack = this.maskUndoStack();
    const canvas = this.fixMaskCanvas()?.nativeElement;
    const ctx = canvas?.getContext('2d');
    if (!stack.length || !ctx) return;
    ctx.putImageData(stack[stack.length - 1], 0, 0);
    this.maskUndoStack.set(stack.slice(0, -1));
  }
  async submitMaskRerun(): Promise<void> {
    const canvas = this.fixMaskCanvas()?.nativeElement;
    const item = this.selectedItem();
    if (!canvas || !item) return;
    this.isRerunningMask.set(true);
    try {
      const blob = await new Promise<Blob | null>((res) => canvas.toBlob((b) => res(b), 'image/png'));
      if (!blob) return;
      const ok = await this.state.rerunWithEditedMask(item.fileId, blob);
      if (ok) this.closeMaskEditor();
    } finally {
      this.isRerunningMask.set(false);
    }
  }
  toCssGradient(val: string): string {
    const parts = (val || '').split(',').map((s) => s.trim()).filter(Boolean);
    return parts.length < 2 ? '#2563EB' : `linear-gradient(${parts.join(', ')})`;
  }
  onDownloadClick(): void { this.feedbackCtx?.triggerSuccessEvent('bg_remover_download_success'); }
  async saveToCloud(provider: 'google' | 'dropbox'): Promise<void> {
    const item = this.selectedItem();
    if (!item?.resultBlob) return;
    try {
      const fileName = this.downloadFilename(item);
      if (provider === 'google' && this.cloudGoogleDrive) {
        await this.cloudGoogleDrive.openExportModal({ title: 'Save cutout to Google Drive', files: [{ blob: item.resultBlob, fileName }] });
      } else if (provider === 'dropbox' && this.cloudDropbox) {
        await this.cloudDropbox.openExportModal({ title: 'Save cutout to Dropbox', files: [{ blob: item.resultBlob, fileName }] });
      }
    } catch {
      this.state.errorMessage.set(tKey('background-remover.bgRemoverOutput.couldNotPrepareImageForCloud'));
    }
  }
  onSliderPointerDown(event: PointerEvent): void {
    this.isDragging = true;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    this.updateSlider(event);
  }
  onSliderPointerMove(event: PointerEvent): void { if (this.isDragging) this.updateSlider(event); }
  onSliderPointerUp(): void { this.isDragging = false; }
  private updateSlider(event: PointerEvent): void {
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    if (rect.width <= 0) return;
    this.sliderPct.set(Math.max(0, Math.min(100, Math.round(((event.clientX - rect.left) / rect.width) * 100))));
  }
  backToInput(): void { void this.state.navigate(this.router, 'upload'); }
  startOver(): void { this.state.resetAll(); void this.state.navigate(this.router, ''); }
}
