// apps/tool-background-remover/src/pages/bg-remover-input.component.ts
import {
  Component,
  ChangeDetectionStrategy,
  ElementRef,
  HostListener,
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
  HlmButton,
  ToastService,
  ToolI18nService,
  TsIconComponent,
  TsProgressBarComponent,
} from '@acklet/tool-shell';
import { formatBytes } from '@acklet/shared';
import {
  BG_REMOVER_LIMITS,
  BgAspectRatio,
  BgLogoPlacement,
  BgPassportSize,
  BgPresetId,
  BgQualityMode,
  BgType,
  GRADIENT_PRESETS,
  SOLID_COLOR_PRESETS,
} from '../models/bg-remover.models';
import { BgPerImageInputConfig, BgRemoverStateService } from '../services/bg-remover-state.service';
import { BgRemoverBrandService } from '../services/bg-remover-brand.service';

import { TranslocoPipe } from '@jsverse/transloco';

interface PerImageBrushState {
  fullMaskCanvas: HTMLCanvasElement | null;
  undoStack: ImageData[];
  hasMaskPixels: boolean;
}

@Component({
  selector: 'app-bg-remover-input',
  standalone: true,
  imports: [CommonModule, HlmButton, TsIconComponent, TsProgressBarComponent, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <input
      #addImagesInput
      type="file"
      multiple [accept]="limits.acceptedFormatsAttr"
      class="bg-hidden-input"
      (change)="onAddFiles($event)"
      aria-hidden="true"
      tabindex="-1"
    />
    <input
      #customBgInput
      type="file"
      [accept]="limits.acceptedFormatsAttr"
      class="bg-hidden-input"
      (change)="onCustomBgFileSelected($event)"
      aria-hidden="true"
      tabindex="-1"
    />
    <input
      #brandLogoInput
      type="file"
      accept=".png,.svg,image/png,image/svg+xml"
      class="bg-hidden-input"
      (change)="onBrandLogoSelected($event)"
      aria-hidden="true"
      tabindex="-1"
    />

    @if (state.hasFiles() && primaryFile(); as active) {
      <div class="bg-input-layout" (dragover)="onDragOver($event)" (drop)="onDrop($event)">
        <div class="bg-workspace-grid">
          <!-- Left Studio Canvas + Brush Toolbar + Bottom Filmstrip -->
          <section
            class="bg-panel bg-stage-panel"
            [attr.aria-label]="'background-remover.bgRemoverInput.uploadedImagesAria' | transloco"
          >
            <header class="bg-stage-header">
              <div class="bg-stage-header-left">
                <button
                  type="button"
                  hlmBtn variant="outline"
                  size="sm"
                  class="bg-btn-ghost"
                  [disabled]="state.isProcessing()"
                  (click)="goBack()"
                >
                  <ts-icon name="arrow-left" [size]="15" />
                  <span>{{ 'common.actions.back' | transloco }}</span>
                </button>
                <div class="bg-stage-title-wrap">
                  @if (isRenamingTitle()) {
                    <div class="bg-rename-editor">
                      <input
                        #titleRenameInput
                        type="text"
                        class="bg-rename-input"
                        maxlength="80"
                        translate="no"
                        [value]="baseFilename(active.file.name)"
                        [attr.aria-label]="'background-remover.enh.renameFileAria' | transloco"
                        (keydown.enter)="$any($event.target).blur()"
                        (keydown.escape)="cancelRename($any($event.target), active.file.name)"
                        (blur)="commitRename(active.id, $any($event.target).value, active.file.name)"
                      />
                      <span class="bg-rename-ext font-mono">.{{ active.extension || 'png' }}</span>
                    </div>
                  } @else {
                    <h1 class="bg-stage-title" tabindex="-1">
                      <span class="sr-only">{{ 'background-remover.bgRemoverInput.backgroundRemoverUpload' | transloco }} </span>
                      <button
                        type="button"
                        class="bg-rename-trigger"
                        [disabled]="state.isProcessing()"
                        [attr.title]="'common.actions.rename' | transloco"
                        [attr.aria-label]="'background-remover.enh.renameFileAria' | transloco"
                        (click)="startRename()"
                      >
                        <span class="bg-rename-text" translate="no">{{ active.file.name }}</span>
                        <ts-icon name="pencil" [size]="12" class="bg-rename-icon" />
                      </button>
                    </h1>
                  }
                  @if (state.isBatch()) {
                    <span class="bg-stage-meta">{{ state.files().length }} {{ 'background-remover.input.imagesQueued' | transloco }} · {{ formatSize(active.sizeBytes) }}</span>
                  } @else {
                    <span class="bg-stage-meta font-mono">{{ formatSize(active.sizeBytes) }}</span>
                  }
                </div>
              </div>

              <div class="bg-stage-header-actions">
                <button
                  type="button"
                  hlmBtn variant="outline"
                  size="sm"
                  class="bg-btn-ghost"
                  [disabled]="state.isProcessing() || state.files().length >= limits.maxBatchFiles"
                  (click)="addImagesInput.click()"
                >
                  <ts-icon name="plus" [size]="14" />
                  <span>{{ 'background-remover.bgRemoverInput.addImages' | transloco }}</span>
                </button>
                <button
                  type="button"
                  hlmBtn variant="outline"
                  size="sm"
                  class="bg-btn-ghost"
                  [disabled]="state.isProcessing()"
                  (click)="startOver()"
                >
                  <ts-icon name="rotate-ccw" [size]="14" />
                  <span>{{ 'background-remover.bgRemoverInput.reset' | transloco }}</span>
                </button>
              </div>
            </header>

            <!-- Compact Input Brush Toolbar -->
            <div class="bg-tool-bar">
              <div class="bg-tool-group">
                <button
                  type="button"
                  class="bg-tool-btn"
                  [class.is-active]="brushTool() === 'keep'"
                  (click)="brushTool.set('keep')"
                >
                  <ts-icon name="brush" [size]="14" />
                  <span>{{ 'background-remover.enh.keepBrush' | transloco }}</span>
                </button>
                <button
                  type="button"
                  class="bg-tool-btn"
                  [class.is-active]="brushTool() === 'remove'"
                  (click)="brushTool.set('remove')"
                >
                  <ts-icon name="eraser" [size]="14" />
                  <span>{{ 'background-remover.enh.eraseBrush' | transloco }}</span>
                </button>
              </div>

              <label class="bg-brush-size">
                <input
                  type="range"
                  min="8"
                  max="120"
                  [value]="brushSize()"
                  (input)="brushSize.set(+$any($event.target).value)"
                />
                <span class="font-mono">{{ brushSize() + 'px' }}</span>
              </label>

              <div class="bg-tool-group">
                <button type="button" class="bg-tool-btn" [disabled]="undoStack().length === 0" (click)="undoBrush()">
                  <ts-icon name="undo" [size]="14" />
                  <span>{{ 'background-remover.enh.undo' | transloco }}</span>
                </button>
                <button type="button" class="bg-tool-btn" (click)="clearBrush()">
                  <ts-icon name="trash-2" [size]="14" />
                  <span>{{ 'background-remover.enh.clear' | transloco }}</span>
                </button>
              </div>
            </div>

            <div class="bg-single-stage" [style]="stageBackdropStyle()" (wheel)="onStageWheel($event)">
              <div class="bg-stage-inner" [class.is-zoomed]="isZoomed()">
                <div
                  class="bg-canvas-frame"
                  [class.is-zoomed]="isZoomed()"
                  [style.width.px]="zoomedWidth()"
                  [style.height.px]="zoomedHeight()"
                >
                  <img
                    [src]="active.previewUrl"
                    [alt]="active.file.name"
                    class="bg-single-img"
                    [class.is-pixelated]="(zoomLevel() ?? 1) > 1"
                    (load)="onImageReady()"
                  />
                  <canvas
                    #inputMaskCanvas
                    class="bg-mask-canvas"
                    [style.cursor]="canvasCursor()"
                    (pointerdown)="onBrushDown($event)"
                    (pointermove)="onBrushMove($event)"
                    (pointerup)="onBrushUp()"
                    (pointercancel)="onBrushUp()"
                  ></canvas>
                </div>
              </div>

              <div class="bg-zoom-rail" role="group" [attr.aria-label]="'background-remover.enh.zoomControlsAria' | transloco">
                <button
                  type="button"
                  class="bg-zoom-btn"
                  [disabled]="!canZoomIn()"
                  (click)="zoomIn()"
                  [attr.aria-label]="'background-remover.enh.zoomIn' | transloco"
                  [attr.title]="'background-remover.enh.zoomIn' | transloco"
                >
                  <ts-icon name="plus" [size]="14" />
                </button>
                <button
                  type="button"
                  class="bg-zoom-readout font-mono"
                  (click)="resetZoom()"
                  [attr.aria-label]="'background-remover.enh.resetZoomFit' | transloco"
                  [attr.title]="'background-remover.enh.resetZoomFit' | transloco"
                >
                  {{ zoomLevel() === null ? ('background-remover.enh.zoomFit' | transloco) : zoomLabel() }}
                </button>
                <button
                  type="button"
                  class="bg-zoom-btn"
                  [disabled]="!canZoomOut()"
                  (click)="zoomOut()"
                  [attr.aria-label]="'background-remover.enh.zoomOut' | transloco"
                  [attr.title]="'background-remover.enh.zoomOut' | transloco"
                >
                  <ts-icon name="minus" [size]="14" />
                </button>
              </div>
            </div>

            <!-- Bottom Clickable Thumbnail Filmstrip (matching Watermark Remover) -->
            @if (state.isBatch()) {
              <div class="bg-batch-filmstrip" [attr.aria-label]="'background-remover.enh.batchFilesAria' | transloco">
                @for (item of state.files(); track item.id) {
                  <div
                    class="bg-strip-item"
                    [class.is-primary]="active.id === item.id"
                    role="button"
                    tabindex="0"
                    [attr.aria-pressed]="active.id === item.id"
                    [attr.aria-label]="item.file.name"
                    (click)="selectFile(item.id)"
                    (keydown.enter)="selectFile(item.id)"
                    (keydown.space)="$event.preventDefault(); selectFile(item.id)"
                  >
                    <img [src]="item.previewUrl" [alt]="item.file.name" class="bg-strip-thumb" />
                    <span class="bg-strip-name" translate="no" [title]="item.file.name">{{ item.file.name }}</span>
                    @if (hasEditsFor(item.id)) {
                      <span
                        class="bg-strip-edited-dot"
                        [attr.aria-label]="'background-remover.enh.maskApplied' | transloco"
                        [attr.title]="'background-remover.enh.maskApplied' | transloco"
                      ></span>
                    }
                    @if (!state.isProcessing()) {
                      <button
                        type="button"
                        class="bg-strip-remove"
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

          <!-- Right Minimal Controls Panel -->
          <aside class="bg-panel bg-options-panel" [attr.aria-label]="'background-remover.bgRemoverInput.backgroundRemovalSettingsAria' | transloco">
            <div class="bg-options-body">
              @if (state.isBatch()) {
                <div class="bg-apply-all-banner">
                  <div class="bg-apply-all-info">
                    <ts-icon name="layers" [size]="14" />
                    <div>
                      <strong>{{ 'background-remover.enh.applyToAll' | transloco }}</strong>
                      <span>{{ 'background-remover.enh.applyToAllDesc' | transloco }}</span>
                    </div>
                  </div>
                  <button type="button" class="bg-apply-all-btn" (click)="applyCurrentToAll()">
                    {{ 'background-remover.enh.applyToAllBtn' | transloco }}
                  </button>
                </div>
              }

              <!-- 1. Quality Mode -->
              <div class="bg-option-block">
                <span class="bg-section-label">{{ 'background-remover.bgRemoverInput.qualityMode' | transloco }}</span>
                <div class="bg-segmented">
                  <button
                    type="button"
                    class="bg-seg-btn"
                    [class.is-active]="state.mode() === 'fast'"
                    [disabled]="state.isProcessing()"
                    (click)="setMode('fast')"
                  >
                    <div class="bg-seg-top">
                      <ts-icon name="zap" [size]="14" />
                      <strong>{{ 'background-remover.bgRemoverInput.fast' | transloco }}</strong>
                    </div>
                    <span>{{ 'background-remover.bgRemoverInput.onePassAiCutout' | transloco }}</span>
                  </button>
                  <button
                    type="button"
                    class="bg-seg-btn"
                    [class.is-active]="state.mode() === 'precise'"
                    [disabled]="state.isProcessing()"
                    (click)="setMode('precise')"
                  >
                    <div class="bg-seg-top">
                      <ts-icon name="sparkles" [size]="14" />
                      <strong>{{ 'background-remover.bgRemoverInput.precise' | transloco }}</strong>
                    </div>
                    <span>{{ 'background-remover.enh.smoothHairEdgesDesc' | transloco }}</span>
                  </button>
                </div>
              </div>

              <div class="bg-divider"></div>

              <!-- 2. Core Presets -->
              <div class="bg-option-block">
                <span class="bg-section-label">{{ 'background-remover.bgRemover.popularPresets' | transloco }}</span>
                <div class="bg-preset-row">
                  @for (p of corePresets; track p.id) {
                    <button
                      type="button"
                      class="bg-pill"
                      [class.is-active]="state.activePreset() === p.id"
                      [disabled]="state.isProcessing()"
                      (click)="selectPreset(p.id)"
                    >
                      {{ p.labelKey | transloco }}
                    </button>
                  }
                </div>
              </div>

              <!-- Contextual Preset Options -->
              @if (state.activePreset() === 'passport') {
                <div class="bg-preset-box">
                  <span class="bg-sub-label">{{ 'background-remover.enh.passportSize' | transloco }}</span>
                  <div class="bg-type-pills">
                    <button type="button" class="bg-pill" [class.is-active]="state.passportSize() === '35x45'" (click)="setPassportSize('35x45')">{{ 'background-remover.enh.size35x45' | transloco }}</button>
                    <button type="button" class="bg-pill" [class.is-active]="state.passportSize() === '50x70'" (click)="setPassportSize('50x70')">{{ 'background-remover.enh.size50x70' | transloco }}</button>
                    <button type="button" class="bg-pill" [class.is-active]="state.passportSize() === 'custom'" (click)="setPassportSize('custom')">{{ 'background-remover.enh.customMm' | transloco }}</button>
                  </div>
                  @if (state.passportSize() === 'custom') {
                    <div class="bg-inline-inputs">
                      <input type="number" class="bg-num-input font-mono" min="10" max="200" [value]="state.passportWmm()" (input)="state.passportWmm.set(+$any($event.target).value || 35)" [attr.aria-label]="'background-remover.enh.widthMmAria' | transloco" />
                      <span>×</span>
                      <input type="number" class="bg-num-input font-mono" min="10" max="200" [value]="state.passportHmm()" (input)="state.passportHmm.set(+$any($event.target).value || 45)" [attr.aria-label]="'background-remover.enh.heightMmAria' | transloco" />
                    </div>
                  }
                  <span class="bg-sub-label">{{ 'background-remover.enh.passportBg' | transloco }}</span>
                  <div class="bg-type-pills">
                    <button type="button" class="bg-pill" [class.is-active]="state.bgValue() !== '#DBEAFE'" (click)="state.bgType.set('color'); state.bgValue.set('#FFFFFF')">{{ 'background-remover.enh.white' | transloco }}</button>
                    <button type="button" class="bg-pill" [class.is-active]="state.bgValue() === '#DBEAFE'" (click)="state.bgType.set('color'); state.bgValue.set('#DBEAFE')">{{ 'background-remover.enh.lightBlue' | transloco }}</button>
                  </div>
                  <label class="bg-field-row">
                    <span>{{ 'background-remover.enh.targetKb' | transloco }}</span>
                    <input type="number" class="bg-num-input font-mono" min="10" max="5000" placeholder="100" [value]="state.passportTargetKb() ?? ''" (input)="onTargetKbInput($event)" />
                  </label>
                </div>
              } @else if (state.activePreset() === 'brand') {
                <div class="bg-preset-box">
                  <div class="bg-label-row">
                    <span class="bg-sub-label">{{ 'background-remover.enh.brandProfiles' | transloco }}</span>
                  </div>
                  @if (brandProfiles().length > 0) {
                    <div class="bg-brand-list">
                      @for (bp of brandProfiles(); track bp.id) {
                        <div class="bg-brand-row" [class.is-active]="state.selectedBrandId() === bp.id">
                          <button type="button" class="bg-brand-select" (click)="selectBrand(bp.id)">
                            <span class="bg-brand-swatch" [style.background]="bp.bgType === 'gradient' ? toCssGradient(bp.bgValue) : bp.bgValue"></span>
                            <span>{{ bp.name }}</span>
                          </button>
                          <button type="button" class="bg-brand-del" (click)="deleteBrand(bp.id)" [attr.aria-label]="'background-remover.enh.deleteProfileAria' | transloco">
                            <ts-icon name="trash-2" [size]="12" />
                          </button>
                        </div>
                      }
                    </div>
                  }
                  <div class="bg-brand-form">
                    <input type="text" class="bg-text-input" [placeholder]="'background-remover.enh.newBrandName' | transloco" [value]="newBrandName()" (input)="newBrandName.set($any($event.target).value)" />
                    <div class="bg-brand-actions">
                      <button type="button" class="bg-pill" (click)="brandLogoInput.click()">
                        <ts-icon name="upload" [size]="12" />
                        <span>{{ pendingLogoName() || ('background-remover.enh.uploadLogo' | transloco) }}</span>
                      </button>
                      <button type="button" class="bg-pill is-active" (click)="saveBrandProfile()">{{ 'background-remover.enh.saveProfile' | transloco }}</button>
                    </div>
                  </div>
                </div>
              } @else if (state.activePreset() === 'plain') {
                <div class="bg-option-block">
                  <span class="bg-section-label">{{ 'background-remover.bgRemoverInput.outputBackground' | transloco }}</span>
                  <div class="bg-type-pills">
                    @for (t of bgTypeOptions; track t.id) {
                      <button type="button" class="bg-pill" [class.is-active]="state.bgType() === t.id" [disabled]="state.isProcessing()" (click)="selectBgType(t.id)">
                        {{ t.label }}
                      </button>
                    }
                  </div>
                  @if (state.bgType() === 'color') {
                    <div class="bg-swatches">
                      @for (c of colorPresets; track c) {
                        <button type="button" class="bg-swatch" [style.background]="c" [class.is-active]="state.bgValue() === c" (click)="state.bgValue.set(c)" [attr.aria-label]="'Solid color ' + c"></button>
                      }
                      <label class="bg-color-picker-btn" [attr.title]="'background-remover.enh.pickColor' | transloco">
                        <span class="bg-color-wheel" aria-hidden="true"></span>
                        <ts-icon name="pipette" [size]="13" />
                        <span class="bg-color-picker-label font-mono">{{ activeColorHex() }}</span>
                        <input
                          type="color"
                          class="bg-color-picker-native"
                          [value]="activeColorHex()"
                          (input)="state.bgValue.set($any($event.target).value.toUpperCase())"
                          [attr.aria-label]="'background-remover.enh.pickColor' | transloco"
                        />
                      </label>
                    </div>
                  } @else if (state.bgType() === 'gradient') {
                    <div class="bg-swatches">
                      @for (g of gradientPresets; track g.id) {
                        <button type="button" class="bg-swatch" [style.background]="toCssGradient(g.value)" [class.is-active]="state.bgValue() === g.value" (click)="state.bgValue.set(g.value)" [title]="g.label"></button>
                      }
                    </div>
                  }
                </div>
              }

              <div class="bg-divider"></div>

              <!-- 3. Auto Edge Refinement (ON by default) -->
              <div class="bg-option-block">
                <label class="bg-switch-row" [class.is-disabled]="state.isProcessing()">
                  <span class="bg-switch-text">
                    <strong>{{ 'background-remover.enh.smoothHairEdges' | transloco }} ({{ 'background-remover.enh.auto' | transloco }})</strong>
                    <span>{{ 'background-remover.enh.smoothHairEdgesDesc' | transloco }}</span>
                  </span>
                  <input type="checkbox" class="bg-switch-input" [checked]="state.autoEdge()" [disabled]="state.isProcessing()" (change)="state.autoEdge.set($any($event.target).checked)" />
                  <span class="bg-switch-track" aria-hidden="true"><span class="bg-switch-thumb"></span></span>
                </label>
              </div>

              <!-- 4. Collapsed Advanced Section -->
              <div class="bg-advanced-wrap">
                <button type="button" class="bg-advanced-toggle" [attr.aria-expanded]="advancedOpen()" (click)="advancedOpen.set(!advancedOpen())">
                  <span>{{ 'background-remover.enh.advanced' | transloco }}</span>
                  <ts-icon [name]="advancedOpen() ? 'chevron-up' : 'chevron-down'" [size]="14" />
                </button>

                @if (advancedOpen()) {
                  <div class="bg-advanced-body">
                    <div class="bg-label-row">
                      <label for="bg-edge-slider" class="bg-sub-label">{{ 'background-remover.enh.manualEdgeSmoothing' | transloco }}</label>
                      <span class="bg-value-chip font-mono">{{ state.edgeCleanup() }}%</span>
                    </div>
                    <input id="bg-edge-slider" type="range" min="0" max="100" step="5" class="bg-range" [value]="state.edgeCleanup()" [disabled]="state.isProcessing()" (input)="onManualEdgeInput(+$any($event.target).value)" />
                    <p class="bg-hint">{{ 'background-remover.enh.manualEdgeSmoothingDesc' | transloco }}</p>

                    <label class="bg-switch-row" [class.is-disabled]="state.isProcessing()">
                      <span class="bg-switch-text">
                        <strong>{{ 'background-remover.bgRemoverInput.defringeEdges' | transloco }}</strong>
                        <span>{{ 'background-remover.bgRemoverInput.stripOldBackgroundColorHalo' | transloco }}</span>
                      </span>
                      <input type="checkbox" class="bg-switch-input" [checked]="state.defringe()" [disabled]="state.isProcessing()" (change)="state.defringe.set($any($event.target).checked)" />
                      <span class="bg-switch-track" aria-hidden="true"><span class="bg-switch-thumb"></span></span>
                    </label>

                    @if (state.activePreset() === 'product') {
                      <div class="bg-sub-block">
                        <span class="bg-sub-label">{{ 'background-remover.enh.productSize' | transloco }}</span>
                        <div class="bg-type-pills">
                          <button type="button" class="bg-pill" [class.is-active]="state.productSize() === 1000" (click)="state.productSize.set(1000)">1000×1000</button>
                          <button type="button" class="bg-pill" [class.is-active]="state.productSize() === 2000" (click)="state.productSize.set(2000)">2000×2000</button>
                        </div>
                        <label class="bg-switch-row">
                          <span class="bg-switch-text">
                            <strong>{{ 'background-remover.enh.softShadow' | transloco }}</strong>
                            <span>{{ 'background-remover.enh.softShadowDesc' | transloco }}</span>
                          </span>
                          <input type="checkbox" class="bg-switch-input" [checked]="state.productShadow()" (change)="state.productShadow.set($any($event.target).checked)" />
                          <span class="bg-switch-track"><span class="bg-switch-thumb"></span></span>
                        </label>
                        @if (state.productShadow()) {
                          <div class="bg-label-row">
                            <span class="bg-sub-label">{{ 'background-remover.enh.shadowAmount' | transloco }}</span>
                            <span class="bg-value-chip font-mono">{{ state.productShadowAmount() }}%</span>
                          </div>
                          <input type="range" min="0" max="100" step="5" class="bg-range" [value]="state.productShadowAmount()" (input)="state.productShadowAmount.set(+$any($event.target).value)" />
                        }
                      </div>
                    }

                    @if (state.activePreset() === 'passport') {
                      <div class="bg-sub-block">
                        <span class="bg-sub-label">{{ 'background-remover.enh.dpi' | transloco }}</span>
                        <div class="bg-type-pills">
                          <button type="button" class="bg-pill" [class.is-active]="state.passportDpi() === 300" (click)="state.passportDpi.set(300)">{{ 'background-remover.enh.dpi300' | transloco }}</button>
                          <button type="button" class="bg-pill" [class.is-active]="state.passportDpi() === 600" (click)="state.passportDpi.set(600)">{{ 'background-remover.enh.dpi600' | transloco }}</button>
                        </div>
                      </div>
                    }

                    @if (state.activePreset() === 'brand') {
                      <div class="bg-sub-block">
                        <span class="bg-sub-label">{{ 'background-remover.enh.logoPlacement' | transloco }}</span>
                        <div class="bg-type-pills">
                          @for (lp of logoPlacements; track lp.id) {
                            <button type="button" class="bg-pill" [class.is-active]="state.brandLogoPlacement() === lp.id" (click)="state.brandLogoPlacement.set(lp.id)">
                              {{ lp.labelKey | transloco }}
                            </button>
                          }
                        </div>
                      </div>
                    }

                    @if (state.isBatch()) {
                      <div class="bg-sub-block">
                        <span class="bg-sub-label">{{ 'background-remover.enh.aspectRatio' | transloco }}</span>
                        <div class="bg-type-pills">
                          @for (ar of aspectRatios; track ar.id) {
                            <button type="button" class="bg-pill" [class.is-active]="state.aspectRatio() === ar.id" (click)="state.aspectRatio.set(ar.id)">
                              {{ ar.labelKey | transloco }}
                            </button>
                          }
                        </div>
                      </div>
                    }
                  </div>
                }
              </div>
            </div>

            <div class="bg-cta-wrap">
              @if (state.isProcessing()) {
                <ts-progress-bar
                  [value]="state.progress()"
                  [label]="state.etaSeconds() ? ('background-remover.enh.etaLabel' | transloco : { seconds: state.etaSeconds() }) : ('background-remover.bgRemoverInput.removingBackground' | transloco)"
                  [ariaLabel]="'background-remover.bgRemoverInput.backgroundRemovalProgressAria' | transloco"
                />
              } @else {
                <button type="button" hlmBtn class="bg-primary-cta" (click)="submit()">
                  <ts-icon name="wand-2" [size]="16" />
                  <span>{{ state.isBatch() ? 'Remove Backgrounds (' + state.files().length + ')' : 'Remove Background' }}</span>
                </button>
              }
            </div>
          </aside>
        </div>
      </div>
    }
  `,
  styles: [`
    :host { display: flex; flex-direction: column; width: 100%; height: 100%; min-height: 0; flex: 1 1 0%; }
    .bg-hidden-input { display: none; }
    .bg-input-layout {
      width: 100%; max-width: 1240px; height: 100%; min-height: 0; flex: 1 1 0%;
      margin: 0 auto; display: flex; flex-direction: column; gap: 12px; overflow: hidden;
    }
    .bg-workspace-grid {
      flex: 1 1 0%; min-height: 0; display: grid;
      grid-template-columns: minmax(0, 1.55fr) 360px; grid-template-rows: minmax(0, 1fr); gap: 16px;
    }
    .bg-panel {
      height: 100%; min-height: 0; box-sizing: border-box;
      background: var(--ts-surface-raised, var(--bg-card));
      border: 1px solid var(--border); border-radius: 18px; padding: 16px;
      display: flex; flex-direction: column; overflow: hidden;
    }
    .bg-stage-panel { gap: 10px; }
    .bg-stage-header { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; flex-shrink: 0; }
    .bg-stage-header-left, .bg-stage-header-actions { display: flex; align-items: center; gap: 8px; min-width: 0; flex-wrap: wrap; }
    .bg-stage-title-wrap { min-width: 0; display: flex; flex-direction: column; gap: 1px; }
    .bg-stage-title { margin: 0; font-size: 14px; font-weight: 700; color: var(--text); outline: none; display: flex; align-items: center; min-width: 0; }
    .bg-rename-trigger {
      display: inline-flex; align-items: center; gap: 5px; max-width: 260px;
      padding: 3px 7px; margin: -3px -7px; border: 1px solid transparent; border-radius: 8px;
      background: transparent; color: var(--text); font-size: 14px; font-weight: 700;
      cursor: pointer; transition: background-color 140ms ease, border-color 140ms ease;
    }
    .bg-rename-trigger:hover:not(:disabled), .bg-rename-trigger:focus-visible:not(:disabled) {
      background: color-mix(in srgb, var(--accent) 8%, transparent);
      border-color: color-mix(in srgb, var(--accent) 30%, transparent);
      outline: none;
    }
    .bg-rename-trigger:disabled { cursor: default; }
    .bg-rename-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .bg-rename-icon { color: var(--text-2); flex-shrink: 0; transition: color 140ms ease; }
    .bg-rename-trigger:hover:not(:disabled) .bg-rename-icon, .bg-rename-trigger:focus-visible:not(:disabled) .bg-rename-icon { color: var(--accent); }
    .bg-rename-editor {
      display: inline-flex; align-items: center; gap: 3px; max-width: 260px;
      height: 28px; padding: 0 7px; border-radius: 8px;
      border: 1px solid var(--accent);
      background: var(--ts-surface-raised, var(--bg-card));
      box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 18%, transparent);
    }
    .bg-rename-input {
      border: none; outline: none; background: transparent; color: var(--text);
      font-size: 13.5px; font-weight: 700; width: 145px; min-width: 60px; max-width: 195px; padding: 0;
    }
    .bg-rename-ext { font-size: 11.5px; color: var(--text-2); flex-shrink: 0; }
    .bg-stage-meta { font-size: 11.5px; color: var(--text-2); }
    .bg-btn-ghost { border-radius: 10px !important; font-weight: 600 !important; display: inline-flex; align-items: center; gap: 5px; }
    .bg-tool-bar { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; flex-shrink: 0; }
    .bg-tool-group { display: flex; align-items: center; gap: 6px; }
    .bg-tool-btn {
      display: inline-flex; align-items: center; gap: 5px; padding: 5px 10px;
      border-radius: 9px; border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--bg)); color: var(--text);
      font-size: 12px; font-weight: 600; cursor: pointer;
    }
    .bg-tool-btn.is-active { background: var(--accent); border-color: var(--accent); color: var(--accent-ink, #fff); }
    .bg-tool-btn:disabled { opacity: 0.45; cursor: not-allowed; }
    .bg-brush-size { display: inline-flex; align-items: center; gap: 6px; font-size: 11.5px; color: var(--text-2); }
    .bg-single-stage {
      position: relative; flex: 1 1 0%; min-height: 0; border-radius: 14px;
      border: 1px solid color-mix(in srgb, var(--border) 60%, transparent);
      display: flex; align-items: center; justify-content: center; padding: 12px; overflow: hidden;
      background: repeating-conic-gradient(rgba(148,163,184,.16) 0% 25%, transparent 0% 50%) 0 0 / 18px 18px;
    }
    .bg-stage-inner { width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; min-height: 0; }
    .bg-stage-inner.is-zoomed { overflow: auto; align-items: flex-start; justify-content: flex-start; scrollbar-width: thin; }
    .bg-canvas-frame {
      position: relative; display: inline-flex; max-width: 100%; max-height: 100%;
      line-height: 0; border-radius: 10px; overflow: hidden; box-shadow: 0 8px 28px rgba(0,0,0,.14);
    }
    .bg-canvas-frame.is-zoomed { max-width: none; max-height: none; flex-shrink: 0; margin: auto; }
    .bg-single-img { display: block; max-width: 100%; max-height: 100%; width: auto; height: auto; object-fit: contain; user-select: none; -webkit-user-drag: none; }
    .bg-canvas-frame.is-zoomed .bg-single-img { width: 100%; height: 100%; max-width: none; max-height: none; }
    .bg-single-img.is-pixelated { image-rendering: pixelated; }
    .bg-mask-canvas { position: absolute; inset: 0; width: 100%; height: 100%; touch-action: none; }
    .bg-zoom-rail {
      position: absolute; right: 12px; bottom: 12px; z-index: 6;
      display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 4px;
      border-radius: 12px;
      background: color-mix(in srgb, var(--ts-surface-raised, var(--bg-card)) 94%, transparent);
      border: 1px solid var(--border); box-shadow: 0 8px 24px rgba(0,0,0,.16); backdrop-filter: blur(8px);
    }
    .bg-zoom-btn {
      width: 28px; height: 28px; border: none; border-radius: 8px;
      background: transparent; color: var(--text); display: inline-flex; align-items: center; justify-content: center; cursor: pointer;
    }
    .bg-zoom-btn:hover:not(:disabled) { background: color-mix(in srgb, var(--accent) 12%, transparent); color: var(--accent); }
    .bg-zoom-btn:disabled { opacity: 0.35; cursor: not-allowed; }
    .bg-zoom-readout { border: none; background: transparent; color: var(--text-2); font-size: 10px; font-weight: 700; padding: 3px 4px; border-radius: 6px; cursor: pointer; min-width: 34px; text-align: center; }
    .bg-batch-filmstrip {
      flex-shrink: 0; display: flex; align-items: center; gap: 8px; overflow-x: auto; padding-top: 4px; scrollbar-width: thin;
    }
    .bg-strip-item {
      position: relative; display: flex; align-items: center; gap: 6px; padding: 4px 8px 4px 4px;
      border-radius: 10px; border: 1px solid var(--border); background: var(--ts-surface-inset, var(--bg));
      flex-shrink: 0; max-width: 196px; cursor: pointer; transition: border-color 140ms ease, background-color 140ms ease;
    }
    .bg-strip-item:hover { border-color: color-mix(in srgb, var(--accent) 55%, var(--border)); }
    .bg-strip-item.is-primary { border-color: var(--accent); background: color-mix(in srgb, var(--accent) 9%, var(--ts-surface-inset, var(--bg))); }
    .bg-strip-thumb { width: 32px; height: 32px; border-radius: 6px; object-fit: cover; flex-shrink: 0; }
    .bg-strip-name { font-size: 11.5px; color: var(--text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .bg-strip-edited-dot { width: 6px; height: 6px; border-radius: 999px; background: var(--accent); flex-shrink: 0; }
    .bg-strip-remove { border: none; background: transparent; color: var(--text-2); cursor: pointer; padding: 2px; display: flex; align-items: center; }
    .bg-options-panel { justify-content: space-between; gap: 12px; }
    .bg-options-body { flex: 1 1 0%; overflow-y: auto; display: flex; flex-direction: column; gap: 12px; margin-right: -16px; padding-right: 16px; scrollbar-width: thin; scrollbar-gutter: stable; }
    .bg-apply-all-banner {
      display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 9px 11px; border-radius: 11px;
      background: color-mix(in srgb, var(--accent) 10%, transparent);
      border: 1px solid color-mix(in srgb, var(--accent) 28%, transparent);
      color: var(--text); font-size: 11.5px;
    }
    .bg-apply-all-info { display: flex; align-items: flex-start; gap: 7px; }
    .bg-apply-all-info ts-icon { color: var(--accent); margin-top: 2px; flex-shrink: 0; }
    .bg-apply-all-info div { display: flex; flex-direction: column; gap: 1px; }
    .bg-apply-all-info strong { font-size: 12px; color: var(--accent); }
    .bg-apply-all-btn {
      flex-shrink: 0; border: none; border-radius: 8px; padding: 5px 9px;
      background: var(--accent); color: var(--accent-ink, #fff); font-size: 11px; font-weight: 700; cursor: pointer;
    }
    .bg-option-block, .bg-sub-block { display: flex; flex-direction: column; gap: 7px; }
    .bg-section-label { font-size: 12px; font-weight: 700; color: var(--text); }
    .bg-sub-label { font-size: 11.5px; font-weight: 600; color: var(--text-2); }
    .bg-segmented { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; }
    .bg-seg-btn {
      padding: 10px 11px; border-radius: 12px; border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--bg)); color: var(--text);
      text-align: left; cursor: pointer; display: flex; flex-direction: column; gap: 3px;
    }
    .bg-seg-top { display: flex; align-items: center; gap: 5px; }
    .bg-seg-btn strong { font-size: 12.5px; font-weight: 700; }
    .bg-seg-btn span { font-size: 10.5px; color: var(--text-2); line-height: 1.3; }
    .bg-seg-btn.is-active { border-color: var(--accent); background: color-mix(in srgb, var(--accent) 10%, var(--ts-surface-inset, var(--bg))); }
    .bg-seg-btn.is-active strong, .bg-seg-btn.is-active ts-icon { color: var(--accent); }
    .bg-divider { height: 1px; background: color-mix(in srgb, var(--border) 65%, transparent); }
    .bg-preset-row, .bg-type-pills { display: flex; flex-wrap: wrap; gap: 6px; }
    .bg-pill {
      padding: 6px 10px; border-radius: 999px; border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--bg)); color: var(--text);
      font-size: 11.5px; font-weight: 600; cursor: pointer;
      display: inline-flex; align-items: center; gap: 4px;
    }
    .bg-pill.is-active { background: var(--accent); border-color: var(--accent); color: var(--accent-ink, #fff); }
    .bg-preset-box { padding: 10px; border-radius: 12px; border: 1px solid var(--border); background: var(--ts-surface-inset, var(--bg)); display: flex; flex-direction: column; gap: 8px; }
    .bg-inline-inputs { display: flex; align-items: center; gap: 6px; }
    .bg-field-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 11.5px; color: var(--text-2); }
    .bg-num-input, .bg-text-input { border: 1px solid var(--border); border-radius: 8px; padding: 5px 8px; background: var(--ts-surface-raised, var(--bg-card)); color: var(--text); font-size: 12px; }
    .bg-num-input { width: 78px; }
    .bg-text-input { width: 100%; box-sizing: border-box; }
    .bg-brand-list { display: flex; flex-direction: column; gap: 5px; }
    .bg-brand-row { display: flex; align-items: center; justify-content: space-between; gap: 6px; padding: 4px 6px; border-radius: 8px; border: 1px solid var(--border); }
    .bg-brand-row.is-active { border-color: var(--accent); }
    .bg-brand-select { flex: 1; display: flex; align-items: center; gap: 7px; border: none; background: transparent; color: var(--text); font-size: 12px; font-weight: 600; cursor: pointer; text-align: left; }
    .bg-brand-swatch { width: 18px; height: 18px; border-radius: 5px; border: 1px solid rgba(15,23,42,.15); flex-shrink: 0; }
    .bg-brand-del { border: none; background: transparent; color: var(--text-2); cursor: pointer; padding: 4px; }
    .bg-brand-form { display: flex; flex-direction: column; gap: 6px; }
    .bg-brand-actions { display: flex; gap: 6px; flex-wrap: wrap; }
    .bg-mini-note { font-size: 10.5px; color: var(--text-2); }
    .bg-swatches { display: flex; flex-wrap: wrap; align-items: center; gap: 7px; }
    .bg-swatch { width: 26px; height: 26px; border-radius: 7px; border: 1px solid rgba(15,23,42,.18); cursor: pointer; }
    .bg-swatch.is-active { outline: 2px solid var(--accent); outline-offset: 2px; }
    .bg-color-picker-btn {
      position: relative; display: inline-flex; align-items: center; gap: 5px;
      height: 26px; padding: 0 8px 0 4px; border-radius: 8px;
      border: 1px solid var(--border); background: var(--ts-surface-raised, var(--bg-card));
      color: var(--text); cursor: pointer; overflow: hidden;
    }
    .bg-color-wheel {
      width: 18px; height: 18px; border-radius: 999px;
      background: conic-gradient(#ef4444, #f59e0b, #eab308, #22c55e, #06b6d4, #3b82f6, #a855f7, #ec4899, #ef4444);
      border: 1px solid rgba(15,23,42,.15); flex-shrink: 0;
    }
    .bg-color-picker-label { font-size: 11px; font-weight: 700; }
    .bg-color-picker-native { position: absolute; inset: 0; opacity: 0; width: 100%; height: 100%; cursor: pointer; }
    .bg-switch-row {
      display: flex; align-items: center; justify-content: space-between; gap: 10px;
      padding: 9px 11px; border-radius: 11px; border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--bg)); cursor: pointer;
    }
    .bg-switch-text { display: flex; flex-direction: column; gap: 2px; }
    .bg-switch-text strong { font-size: 12px; color: var(--text); }
    .bg-switch-text span { font-size: 11px; color: var(--text-2); line-height: 1.3; }
    .bg-switch-input { position: absolute; opacity: 0; pointer-events: none; }
    .bg-switch-track { position: relative; width: 36px; height: 20px; border-radius: 999px; background: color-mix(in srgb, var(--text-2) 32%, transparent); flex-shrink: 0; transition: background-color 150ms ease; }
    .bg-switch-thumb { position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 999px; background: #fff; transition: transform 150ms ease; }
    .bg-switch-input:checked + .bg-switch-track { background: var(--accent); }
    .bg-switch-input:checked + .bg-switch-track .bg-switch-thumb { transform: translateX(16px); }
    .bg-advanced-wrap { border: 1px solid var(--border); border-radius: 12px; overflow: hidden; }
    .bg-advanced-toggle {
      width: 100%; display: flex; align-items: center; justify-content: space-between;
      padding: 9px 12px; border: none; background: var(--ts-surface-inset, var(--bg));
      color: var(--text); font-size: 12px; font-weight: 700; cursor: pointer;
    }
    .bg-advanced-body { padding: 10px 12px 12px; display: flex; flex-direction: column; gap: 9px; border-top: 1px solid var(--border); }
    .bg-label-row { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
    .bg-value-chip { font-size: 11px; color: var(--text-2); }
    .bg-range { width: 100%; accent-color: var(--accent); }
    .bg-hint { margin: 0; font-size: 11px; color: var(--text-2); }
    .bg-cta-wrap { flex-shrink: 0; padding-top: 4px; }
    .bg-primary-cta {
      width: 100%; height: 44px; background: var(--accent) !important; color: var(--accent-ink, #fff) !important;
      font-weight: 700 !important; font-size: 14px !important; border-radius: 12px !important;
      display: inline-flex; align-items: center; justify-content: center; gap: 8px;
    }
    .sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0,0,0,0); white-space: nowrap; border: 0; }
    @media (max-width: 960px) {
      .bg-input-layout { height: auto; overflow: visible; }
      .bg-workspace-grid { grid-template-columns: 1fr; grid-template-rows: auto; height: auto; }
      .bg-panel { height: auto; overflow: visible; }
      .bg-single-stage { min-height: 260px; height: 320px; }
    }
  `],
})
export class BgRemoverInputComponent implements OnInit {
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService, { optional: true });
  private readonly i18n = inject(ToolI18nService, { optional: true });
  private readonly brandService = inject(BgRemoverBrandService, { optional: true });
  readonly state = inject(BgRemoverStateService);
  readonly limits = BG_REMOVER_LIMITS;
  readonly colorPresets = SOLID_COLOR_PRESETS;
  readonly gradientPresets = GRADIENT_PRESETS;

  readonly inputMaskCanvas = viewChild<ElementRef<HTMLCanvasElement>>('inputMaskCanvas');
  readonly titleRenameInput = viewChild<ElementRef<HTMLInputElement>>('titleRenameInput');
  readonly isRenamingTitle = signal<boolean>(false);
  private renameCanceled = false;
  readonly advancedOpen = signal<boolean>(false);
  readonly newBrandName = signal<string>('');
  readonly pendingLogoFile = signal<File | null>(null);
  readonly pendingLogoName = signal<string | null>(null);
  readonly brandProfiles = computed(() => this.brandService?.profiles() ?? []);
  readonly primaryFile = computed(() => this.state.primaryFile());

  // Brush & Zoom state
  readonly brushTool = signal<'keep' | 'remove'>('keep');
  readonly brushSize = signal<number>(28);
  readonly undoStack = signal<ImageData[]>([]);
  readonly editedFileIds = signal<Set<string>>(new Set());

  readonly zoomSteps = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8];
  readonly zoomLevel = signal<number | null>(null);
  readonly isZoomed = computed(() => this.zoomLevel() !== null);
  readonly zoomedWidth = computed(() => {
    const z = this.zoomLevel();
    const p = this.primaryFile();
    return z !== null && p ? Math.round(p.width * z) : null;
  });
  readonly zoomedHeight = computed(() => {
    const z = this.zoomLevel();
    const p = this.primaryFile();
    return z !== null && p ? Math.round(p.height * z) : null;
  });
  readonly zoomLabel = computed(() => (this.zoomLevel() === null ? 'Fit' : `${Math.round(this.zoomLevel()! * 100)}%`));
  readonly canZoomIn = computed(() => (this.zoomLevel() ?? 1) < this.zoomSteps[this.zoomSteps.length - 1]);
  readonly canZoomOut = computed(() => (this.zoomLevel() ?? 1) > this.zoomSteps[0]);

  readonly canvasCursor = computed(() => {
    const tool = this.brushTool();
    const diameter = Math.max(16, Math.min(48, Math.round(this.brushSize() * 0.75)));
    const size = diameter + 4;
    const c = Math.floor(size / 2);
    const r = Math.max(4, Math.floor(diameter / 2) - 1);
    const stroke = tool === 'remove' ? '#ef4444' : '#2563eb';
    const fill = tool === 'remove' ? 'rgba(239,68,68,0.18)' : 'rgba(37,99,235,0.18)';
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}' viewBox='0 0 ${size} ${size}'><circle cx='${c}' cy='${c}' r='${r + 0.5}' fill='none' stroke='rgba(255,255,255,0.92)' stroke-width='2'/><circle cx='${c}' cy='${c}' r='${r}' fill='${fill}' stroke='${stroke}' stroke-width='1.5'/></svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${c} ${c}, auto`;
  });

  readonly activeColorHex = computed(() => {
    const v = this.state.bgValue();
    return /^#[0-9a-f]{6}$/i.test(v) ? v.toUpperCase() : '#FFFFFF';
  });

  private fullMaskCanvas: HTMLCanvasElement | null = null;
  private lastActiveFileId: string | null = null;
  private readonly perImageBrush = new Map<string, PerImageBrushState>();
  private readonly perImageConfigs = new Map<string, BgPerImageInputConfig>();
  private isDrawing = false;
  private lastPt: { x: number; y: number } | null = null;

  readonly corePresets: { id: BgPresetId; labelKey: string }[] = [
    { id: 'product', labelKey: 'background-remover.presets.product' },
    { id: 'passport', labelKey: 'background-remover.presets.passport' },
    { id: 'brand', labelKey: 'background-remover.presets.brand' },
    { id: 'plain', labelKey: 'background-remover.presets.plain' },
  ];

  readonly bgTypeOptions: { id: BgType; label: string }[] = [
    { id: 'transparent', label: 'Transparent' },
    { id: 'color', label: 'Solid Color' },
    { id: 'gradient', label: 'Gradient' },
    { id: 'image', label: 'Image' },
  ];

  readonly aspectRatios: { id: BgAspectRatio; labelKey: string }[] = [
    { id: 'original', labelKey: 'background-remover.enh.ratioOriginal' },
    { id: '1:1', labelKey: 'background-remover.enh.ratioSquare' },
    { id: '4:5', labelKey: 'background-remover.enh.ratioInsta' },
    { id: '16:9', labelKey: 'background-remover.enh.ratioWide' },
  ];

  readonly logoPlacements: { id: BgLogoPlacement; labelKey: string }[] = [
    { id: 'bottom-right', labelKey: 'background-remover.enh.bottomRight' },
    { id: 'bottom-left', labelKey: 'background-remover.enh.bottomLeft' },
    { id: 'top-right', labelKey: 'background-remover.enh.topRight' },
    { id: 'top-left', labelKey: 'background-remover.enh.topLeft' },
  ];

  readonly stageBackdropStyle = computed(() => {
    const t = this.state.bgType();
    if (t === 'color') return { background: this.state.bgValue() || '#FFFFFF' };
    if (t === 'gradient') return { background: this.toCssGradient(this.state.bgValue()) };
    return {};
  });

  constructor() {
    effect(() => {
      const err = this.state.errorMessage();
      if (err) {
        untracked(() => {
          const title = this.i18n?.t('background-remover.bgRemoverInput.processingErrorTitle') || 'Processing Error';
          this.toast?.error(err, title);
          this.state.errorMessage.set(null);
        });
      }
    });
  }

  ngOnInit(): void {
    if (!this.state.hasFiles()) {
      this.state.noticeMessage.set('Please upload an image first to open the background remover.');
      void this.state.navigate(this.router, '');
      return;
    }
    void this.brandService?.loadProfiles();
  }

  hasEditsFor(fileId: string): boolean {
    return this.editedFileIds().has(fileId);
  }

  private refreshBadge(fileId: string, edited: boolean): void {
    this.editedFileIds.update((prev) => {
      if (prev.has(fileId) === edited) return prev;
      const next = new Set(prev);
      if (edited) next.add(fileId);
      else next.delete(fileId);
      return next;
    });
  }

  private saveCurrentImageState(): void {
    const curId = this.lastActiveFileId;
    if (!curId) return;
    const hasMaskPixels = this.fullMaskCanvas ? this.hasPaintedPixels(this.fullMaskCanvas) : false;
    this.perImageBrush.set(curId, {
      fullMaskCanvas: this.fullMaskCanvas,
      undoStack: this.undoStack(),
      hasMaskPixels,
    });
    this.perImageConfigs.set(curId, this.state.captureInputConfig());
    this.refreshBadge(curId, hasMaskPixels || this.perImageConfigs.has(curId));
  }

  selectFile(fileId: string): void {
    const cur = this.primaryFile();
    if (this.state.isProcessing() || !cur || cur.id === fileId) return;
    this.saveCurrentImageState();
    const targetCfg = this.perImageConfigs.get(fileId);
    if (targetCfg) {
      this.state.applyInputConfig(targetCfg);
    }
    this.state.setActiveFile(fileId);
  }

  applyCurrentToAll(): void {
    const cfg = this.state.captureInputConfig();
    for (const f of this.state.files()) {
      this.perImageConfigs.set(f.id, { ...cfg, settings: { ...cfg.settings } });
    }
    this.toast?.info('Applied current settings to all images.', 'Apply to all');
  }

  onImageReady(): void {
    const active = this.primaryFile();
    const canvasEl = this.inputMaskCanvas()?.nativeElement;
    if (!active || !canvasEl) return;

    canvasEl.width = active.width;
    canvasEl.height = active.height;

    if (this.lastActiveFileId !== active.id || !this.fullMaskCanvas) {
      if (this.lastActiveFileId && this.lastActiveFileId !== active.id) {
        this.saveCurrentImageState();
      }
      this.lastActiveFileId = active.id;
      const saved = this.perImageBrush.get(active.id);
      if (saved?.fullMaskCanvas && saved.fullMaskCanvas.width === active.width && saved.fullMaskCanvas.height === active.height) {
        this.fullMaskCanvas = saved.fullMaskCanvas;
        this.undoStack.set(saved.undoStack);
      } else {
        this.fullMaskCanvas = document.createElement('canvas');
        this.fullMaskCanvas.width = active.width;
        this.fullMaskCanvas.height = active.height;
        this.undoStack.set([]);
      }
    }
    this.redrawOverlay();
  }

  onBrushDown(event: PointerEvent): void {
    const canvas = this.inputMaskCanvas()?.nativeElement;
    if (!canvas || !this.fullMaskCanvas) return;
    const ctx = this.fullMaskCanvas.getContext('2d');
    if (!ctx) return;
    this.undoStack.update((st) => [...st.slice(-12), ctx.getImageData(0, 0, this.fullMaskCanvas!.width, this.fullMaskCanvas!.height)]);
    canvas.setPointerCapture(event.pointerId);
    const pt = this.toNatural(event, canvas);
    this.isDrawing = true;
    this.lastPt = pt;
    this.paintStroke(ctx, pt, pt);
    this.redrawOverlay();
  }

  onBrushMove(event: PointerEvent): void {
    if (!this.isDrawing || !this.fullMaskCanvas) return;
    const canvas = this.inputMaskCanvas()?.nativeElement;
    const ctx = this.fullMaskCanvas.getContext('2d');
    if (!canvas || !ctx || !this.lastPt) return;
    const pt = this.toNatural(event, canvas);
    this.paintStroke(ctx, this.lastPt, pt);
    this.lastPt = pt;
    this.redrawOverlay();
  }

  onBrushUp(): void {
    this.isDrawing = false;
    this.lastPt = null;
    const cur = this.primaryFile();
    if (cur && this.fullMaskCanvas) {
      this.refreshBadge(cur.id, this.hasPaintedPixels(this.fullMaskCanvas));
    }
  }

  private paintStroke(ctx: CanvasRenderingContext2D, from: { x: number; y: number }, to: { x: number; y: number }): void {
    const scale = Math.max(1, (this.fullMaskCanvas?.width ?? 640) / 800);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = this.brushSize() * scale;
    ctx.strokeStyle = this.brushTool() === 'keep' ? '#3B82F6' : '#EF4444';
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
    ctx.restore();
  }

  private redrawOverlay(): void {
    const disp = this.inputMaskCanvas()?.nativeElement;
    if (!disp || !this.fullMaskCanvas) return;
    const ctx = disp.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, disp.width, disp.height);
    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.drawImage(this.fullMaskCanvas, 0, 0);
    ctx.restore();
  }

  undoBrush(): void {
    const st = this.undoStack();
    if (!st.length || !this.fullMaskCanvas) return;
    this.fullMaskCanvas.getContext('2d')?.putImageData(st[st.length - 1], 0, 0);
    this.undoStack.set(st.slice(0, -1));
    this.redrawOverlay();
  }

  clearBrush(): void {
    if (!this.fullMaskCanvas) return;
    const ctx = this.fullMaskCanvas.getContext('2d');
    ctx?.clearRect(0, 0, this.fullMaskCanvas.width, this.fullMaskCanvas.height);
    this.undoStack.set([]);
    this.redrawOverlay();
    const cur = this.primaryFile();
    if (cur) this.refreshBadge(cur.id, false);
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

  private toNatural(event: PointerEvent, canvas: HTMLCanvasElement): { x: number; y: number } {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / Math.max(1, rect.width)) * canvas.width,
      y: ((event.clientY - rect.top) / Math.max(1, rect.height)) * canvas.height,
    };
  }

  private hasPaintedPixels(canvas: HTMLCanvasElement): boolean {
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;
    const d = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    for (let i = 3; i < d.length; i += 16) if (d[i] > 10) return true;
    return false;
  }

  private async toBinaryMaskBlob(canvas: HTMLCanvasElement | null): Promise<Blob | null> {
    if (!canvas || !this.hasPaintedPixels(canvas)) return null;
    const bin = document.createElement('canvas');
    bin.width = canvas.width;
    bin.height = canvas.height;
    const bCtx = bin.getContext('2d');
    const sCtx = canvas.getContext('2d');
    if (!bCtx || !sCtx) return null;
    const src = sCtx.getImageData(0, 0, canvas.width, canvas.height);
    const out = bCtx.createImageData(canvas.width, canvas.height);
    for (let i = 0; i < src.data.length; i += 4) {
      const a = src.data[i + 3];
      const isKeep = a > 10 && src.data[i + 2] > src.data[i]; // blue = keep, red = remove
      const v = isKeep ? 255 : 0;
      out.data[i] = v;
      out.data[i + 1] = v;
      out.data[i + 2] = v;
      out.data[i + 3] = 255;
    }
    bCtx.putImageData(out, 0, 0);
    return new Promise<Blob | null>((res) => bin.toBlob((b) => res(b), 'image/png'));
  }

  selectPreset(id: BgPresetId): void {
    this.state.selectCorePreset(id);
    if (id === 'brand') void this.brandService?.loadProfiles();
  }
  setMode(mode: BgQualityMode): void { this.state.mode.set(mode); }
  setPassportSize(size: BgPassportSize): void {
    this.state.passportSize.set(size);
    if (size === '35x45') { this.state.passportWmm.set(35); this.state.passportHmm.set(45); }
    else if (size === '50x70') { this.state.passportWmm.set(50); this.state.passportHmm.set(70); }
  }
  onTargetKbInput(event: Event): void {
    const raw = ((event.target as HTMLInputElement | null)?.value ?? '').trim();
    const num = Number(raw);
    this.state.passportTargetKb.set(raw && Number.isFinite(num) && num >= 10 ? Math.round(num) : null);
  }
  onManualEdgeInput(value: number): void { this.state.autoEdge.set(false); this.state.edgeCleanup.set(value); }
  selectBgType(type: BgType): void {
    if (type === 'image') {
      const input = document.querySelectorAll('input.bg-hidden-input')[1] as HTMLInputElement | undefined;
      input?.click();
      return;
    }
    this.state.bgType.set(type);
    if (type === 'color' && !this.state.bgValue().startsWith('#')) this.state.bgValue.set('#FFFFFF');
    else if (type === 'gradient' && !this.state.bgValue().includes(',')) this.state.bgValue.set(GRADIENT_PRESETS[0].value);
  }
  onBrandLogoSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const f = input.files?.[0] ?? null;
    input.value = '';
    this.pendingLogoFile.set(f);
    this.pendingLogoName.set(f ? f.name : null);
  }
  async saveBrandProfile(): Promise<void> {
    if (!this.brandService) return;
    const bgType: 'color' | 'gradient' = this.state.bgType() === 'gradient' ? 'gradient' : 'color';
    const bgValue = this.state.bgValue() || (bgType === 'gradient' ? GRADIENT_PRESETS[0].value : '#FFFFFF');
    const saved = await this.brandService.saveProfile({
      name: this.newBrandName() || 'My Brand', bgType, bgValue, logoFile: this.pendingLogoFile(), logoPlacement: this.state.brandLogoPlacement(),
    });
    this.state.selectedBrandId.set(saved.id);
    this.newBrandName.set('');
    this.pendingLogoFile.set(null);
    this.pendingLogoName.set(null);
  }
  selectBrand(id: string): void {
    const bp = this.brandService?.getById(id);
    if (!bp) return;
    this.state.selectedBrandId.set(bp.id);
    this.state.bgType.set(bp.bgType);
    this.state.bgValue.set(bp.bgValue);
    this.state.brandLogoPlacement.set(bp.logoPlacement);
  }
  deleteBrand(id: string): void {
    void this.brandService?.deleteProfile(id);
    if (this.state.selectedBrandId() === id) this.state.selectedBrandId.set(null);
  }
  toCssGradient(val: string): string {
    const parts = (val || '').split(',').map((s) => s.trim()).filter(Boolean);
    return parts.length < 2 ? '#2563EB' : `linear-gradient(${parts.join(', ')})`;
  }

  @HostListener('window:paste', ['$event'])
  onPaste(event: ClipboardEvent): void {
    if (this.state.isProcessing()) return;
    const target = event.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
    const items = event.clipboardData?.items;
    const files: File[] = [];
    if (items) {
      for (let i = 0; i < items.length; i++) if (items[i].kind === 'file') { const f = items[i].getAsFile(); if (f) files.push(f); }
    }
    if (files.length > 0) { event.preventDefault(); void this.state.addFiles(files, false); }
  }
  onAddFiles(event: Event): void {
    const input = event.target as HTMLInputElement;
    const files = input.files ? Array.from(input.files) : [];
    input.value = '';
    if (files.length > 0) void this.state.addFiles(files, false);
  }
  onCustomBgFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const f = input.files?.[0] ?? null;
    input.value = '';
    if (f) this.state.setCustomBgImage(f);
  }
  onDragOver(event: DragEvent): void { event.preventDefault(); }
  onDrop(event: DragEvent): void {
    event.preventDefault();
    const files = event.dataTransfer?.files ? Array.from(event.dataTransfer.files) : [];
    if (files.length > 0) void this.state.addFiles(files, false);
  }
  removeFile(id: string): void {
    this.perImageBrush.delete(id);
    this.perImageConfigs.delete(id);
    this.refreshBadge(id, false);
    if (this.lastActiveFileId === id) { this.lastActiveFileId = null; this.fullMaskCanvas = null; }
    this.state.removeFile(id);
    if (!this.state.hasFiles()) void this.state.navigate(this.router, '');
  }
  formatSize(bytes: number): string { return formatBytes(bytes); }
  baseFilename(full: string): string { return full.replace(/\.[^.]+$/, ''); }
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
  goBack(): void { void this.state.navigate(this.router, ''); }
  startOver(): void {
    this.perImageBrush.clear();
    this.perImageConfigs.clear();
    this.editedFileIds.set(new Set());
    this.lastActiveFileId = null;
    this.fullMaskCanvas = null;
    this.zoomLevel.set(null);
    this.state.resetAll();
    void this.state.navigate(this.router, '');
  }
  async submit(): Promise<void> {
    this.saveCurrentImageState();
    const allFiles = this.state.files();
    const masks: (Blob | null)[] = [];
    const configs: BgPerImageInputConfig[] = [];
    const fallback = this.state.captureInputConfig();
    for (const f of allFiles) {
      const br = this.perImageBrush.get(f.id);
      masks.push(await this.toBinaryMaskBlob(br?.fullMaskCanvas ?? null));
      configs.push(this.perImageConfigs.get(f.id) ?? fallback);
    }
    await this.state.submitAndWait(this.router, { masks, configs });
  }
}
