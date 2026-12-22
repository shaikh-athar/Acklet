// apps/tool-background-remover/src/pages/bg-remover-input.component.ts
import { Component, ChangeDetectionStrategy, ElementRef, HostListener, OnInit, computed, effect, inject, untracked, viewChild } from '@angular/core';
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
  BgQualityMode,
  BgType,
  GRADIENT_PRESETS,
  SOLID_COLOR_PRESETS,
} from '../models/bg-remover.models';
import { BgRemoverStateService } from '../services/bg-remover-state.service';

import { TranslocoPipe } from '@jsverse/transloco';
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

    @if (state.hasFiles()) {
      <div class="bg-input-layout" (dragover)="onDragOver($event)" (drop)="onDrop($event)">
        <div class="bg-workspace-grid">
          <!-- Left Studio Canvas Card (Transparent container in batch mode) -->
          <section
            class="bg-panel bg-stage-panel"
            [class.is-batch]="state.files().length > 1"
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
                  @if (primaryFile(); as first) {
                    @if (state.files().length === 1) {
                      <h1 class="bg-stage-title" tabindex="-1" [title]="first.file.name">
                        <span class="sr-only">{{ 'background-remover.bgRemoverInput.backgroundRemoverUpload' | transloco }} </span><span translate="no">{{ first.file.name }}</span>
                      </h1>
                      <span class="bg-stage-meta font-mono">{{ formatSize(first.sizeBytes) }}</span>
                    } @else {
                      <h1 class="bg-stage-title" tabindex="-1">
                        <span class="sr-only">{{ 'background-remover.bgRemoverInput.backgroundRemoverUpload' | transloco }} </span>{{ state.files().length }} {{ 'background-remover.input.imagesQueued' | transloco }}
                      </h1>
                      <span class="bg-stage-meta">{{ 'background-remover.bgRemoverInput.batchModeZipDownloadReadyAfter' | transloco }}</span>
                    }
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

            @if (state.files().length === 1 && primaryFile(); as single) {
              <div class="bg-single-stage" [style]="stageBackdropStyle()">
                <div class="bg-stage-inner">
                  <img [src]="single.previewUrl" [alt]="single.file.name" class="bg-single-img" />
                </div>
              </div>
            } @else {
              <div class="bg-gallery-scroll">
                <div class="bg-gallery-grid">
                  @for (item of state.files(); track item.id) {
                    <article class="bg-thumb-card">
                      <div class="bg-thumb-media">
                        <img [src]="item.previewUrl" [alt]="item.file.name" class="bg-thumb-img" />
                        @if (!state.isProcessing()) {
                          <button
                            type="button"
                            class="bg-remove-btn"
                            (click)="removeFile(item.id)"
                            [attr.aria-label]="'Remove ' + item.file.name"
                            [attr.title]="'background-remover.bgRemoverInput.removeImageTitle' | transloco"
                          >
                            <ts-icon name="x" [size]="13" />
                          </button>
                        }
                      </div>
                      <div class="bg-thumb-meta">
                        <span class="bg-thumb-name" translate="no" [title]="item.file.name">{{ item.file.name }}</span>
                        <span class="bg-thumb-specs font-mono">{{ formatSize(item.sizeBytes) }}</span>
                      </div>
                    </article>
                  }
                </div>
              </div>
            }
          </section>

          <!-- Right Controls Panel (Exact equal fixed height) -->
          <aside class="bg-panel bg-options-panel" [attr.aria-label]="'background-remover.bgRemoverInput.backgroundRemovalSettingsAria' | transloco">
            <div class="bg-options-body">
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
                    <span>{{ 'background-remover.bgRemoverInput.hairAmpFurAlphaMatting' | transloco }}</span>
                  </button>
                </div>
              </div>

              <div class="bg-divider"></div>

              <div class="bg-option-block">
                <div class="bg-label-row">
                  <label for="bg-edge-slider" class="bg-section-label">{{ 'background-remover.bgRemoverInput.edgeCleanup' | transloco }}</label>
                  <span class="bg-value-chip font-mono">{{ state.edgeCleanup() }}%</span>
                </div>
                <input
                  id="bg-edge-slider"
                  type="range"
                  min="0"
                  max="100"
                  step="5"
                  class="bg-range"
                  [style.--fill-pct]="state.edgeCleanup() + '%'"
                  [value]="state.edgeCleanup()"
                  [disabled]="state.isProcessing()"
                  (input)="state.edgeCleanup.set(+$any($event.target).value)"
                />
                <p class="bg-hint">{{ 'background-remover.bgRemoverInput.smoothsCutoutBordersAndRemovesBackground' | transloco }}</p>

                <label class="bg-switch-row" [class.is-disabled]="state.isProcessing()">
                  <span class="bg-switch-text">
                    <strong>{{ 'background-remover.bgRemoverInput.defringeEdges' | transloco }}</strong>
                    <span>{{ 'background-remover.bgRemoverInput.stripOldBackgroundColorHalo' | transloco }}</span>
                  </span>
                  <input
                    type="checkbox"
                    class="bg-switch-input"
                    [checked]="state.defringe()"
                    [disabled]="state.isProcessing()"
                    (change)="state.defringe.set($any($event.target).checked)"
                  />
                  <span class="bg-switch-track" aria-hidden="true">
                    <span class="bg-switch-thumb"></span>
                  </span>
                </label>
              </div>

              <div class="bg-divider"></div>

              <div class="bg-option-block">
                <span class="bg-section-label">{{ 'background-remover.bgRemoverInput.outputBackground' | transloco }}</span>
                <div class="bg-type-pills">
                  @for (t of bgTypeOptions; track t.id) {
                    <button
                      type="button"
                      class="bg-pill"
                      [class.is-active]="state.bgType() === t.id"
                      [disabled]="state.isProcessing()"
                      (click)="selectBgType(t.id)"
                    >
                      {{ t.label }}
                    </button>
                  }
                </div>

                @if (state.bgType() === 'color') {
                  <div class="bg-swatches">
                    @for (c of colorPresets; track c) {
                      <button
                        type="button"
                        class="bg-swatch"
                        [style.background]="c"
                        [class.is-active]="state.bgValue() === c"
                        (click)="state.bgValue.set(c)"
                        [attr.aria-label]="'Solid color ' + c"
                      ></button>
                    }
                    <label class="bg-color-picker-btn" [attr.title]="'background-remover.bgRemoverInput.pickCustomSolidColorTitle' | transloco">
                      <span class="bg-color-wheel" aria-hidden="true"></span>
                      <ts-icon name="pipette" [size]="13" />
                      <span class="bg-color-picker-label font-mono">{{ activeColorHex() }}</span>
                      <input
                        type="color"
                        class="bg-color-picker-native"
                        [value]="activeColorHex()"
                        (input)="state.bgValue.set($any($event.target).value.toUpperCase())"
                        [attr.aria-label]="'background-remover.bgRemoverInput.customSolidBackgroundColorAria' | transloco"
                      />
                    </label>
                  </div>
                }

                @if (state.bgType() === 'gradient') {
                  <div class="bg-swatches">
                    @for (g of gradientPresets; track g.id) {
                      <button
                        type="button"
                        class="bg-swatch"
                        [style.background]="toCssGradient(g.value)"
                        [class.is-active]="state.bgValue() === g.value"
                        (click)="state.bgValue.set(g.value)"
                        [title]="g.label"
                      ></button>
                    }
                  </div>
                }

                @if (state.bgType() === 'image') {
                  <div class="bg-custom-bg-row">
                    <button
                      type="button"
                      hlmBtn variant="outline"
                      size="sm"
                      class="bg-btn-ghost"
                      (click)="customBgInput.click()"
                    >
                      <ts-icon name="image" [size]="14" />
                      <span>{{ state.customBgFile() ? 'Change Background Image' : 'Choose Background Image' }}</span>
                    </button>
                    @if (state.customBgFile(); as bgf) {
                      <span class="bg-hint font-mono">{{ bgf.name }}</span>
                    }
                  </div>
                }
              </div>
            </div>

            <div class="bg-cta-wrap">
              @if (state.isProcessing()) {
                <ts-progress-bar
                  [value]="state.progress()"
                  [label]="state.mode() === 'precise' ? 'Segmenting & refining hair edges...' : 'Removing background...'"
                  [ariaLabel]="'background-remover.bgRemoverInput.backgroundRemovalProgressAria' | transloco"
                />
              } @else {
                <button
                  type="button"
                  hlmBtn class="bg-primary-cta"
                  [disabled]="!state.hasFiles()"
                  (click)="processImages()"
                >
                  <ts-icon name="sparkles" [size]="16" />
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
    :host {
      display: flex;
      flex-direction: column;
      width: 100%;
      height: 100%;
      min-height: 0;
      flex: 1 1 0%;
    }
    .bg-hidden-input { display: none; }
    .bg-input-layout {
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
    .bg-workspace-grid {
      flex: 1 1 0%;
      min-height: 0;
      display: grid;
      grid-template-columns: minmax(0, 1.5fr) 360px;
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
    .bg-stage-panel {
      gap: 12px;
    }
    .bg-stage-panel.is-batch {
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
      gap: 12px;
      flex-wrap: wrap;
      padding-bottom: 12px;
      border-bottom: 1px solid var(--border);
    }
    .bg-stage-panel.is-batch .bg-stage-header {
      border-bottom-color: color-mix(in srgb, var(--border) 65%, transparent);
    }
    .bg-stage-header-left,
    .bg-stage-header-actions {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }
    .bg-stage-title-wrap {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }
    .bg-stage-title {
      margin: 0;
      font-size: 14.5px;
      font-weight: 700;
      color: var(--text);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 320px;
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
    .bg-stage-meta {
      font-size: 12px;
      color: var(--text-2);
    }
    .bg-btn-ghost {
      border-radius: 10px !important;
      font-weight: 600 !important;
    }
    .bg-single-stage {
      flex: 1 1 0%;
      min-height: 0;
      width: 100%;
      box-sizing: border-box;
      padding: 14px;
      border-radius: 14px;
      border: 1px solid var(--border);
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
      background-color: var(--ts-surface-inset, #f1f5f9);
      background-image:
        linear-gradient(45deg, rgba(128, 128, 128, 0.08) 25%, transparent 25%),
        linear-gradient(-45deg, rgba(128, 128, 128, 0.08) 25%, transparent 25%),
        linear-gradient(45deg, transparent 75%, rgba(128, 128, 128, 0.08) 75%),
        linear-gradient(-45deg, transparent 75%, rgba(128, 128, 128, 0.08) 75%);
      background-size: 20px 20px;
      background-position: 0 0, 0 10px, 10px -10px, -10px 0;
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
    .bg-single-img {
      display: block;
      max-width: 100cqw;
      max-height: 100cqh;
      width: auto;
      height: auto;
      object-fit: contain;
      border-radius: 10px;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.14);
    }
    .bg-gallery-scroll {
      flex: 1 1 0%;
      min-height: 0;
      overflow-y: auto;
      padding-right: 4px;
    }
    .bg-gallery-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(176px, 1fr));
      gap: 12px;
      align-content: start;
    }
    .bg-thumb-card {
      border: 1px solid var(--border);
      border-radius: 14px;
      overflow: hidden;
      background: var(--ts-surface-raised, var(--bg-card));
      box-shadow: 0 2px 10px rgba(15, 23, 42, 0.04);
    }
    .bg-thumb-media {
      position: relative;
      height: 168px;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 10px;
      background: var(--ts-surface-inset, var(--bg));
      overflow: hidden;
    }
    .bg-thumb-img {
      max-width: 100%;
      max-height: 100%;
      border-radius: 8px;
      object-fit: contain;
    }
    .bg-remove-btn {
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
    .bg-thumb-meta {
      padding: 9px 11px;
      display: flex;
      flex-direction: column;
      gap: 2px;
      border-top: 1px solid var(--border);
    }
    .bg-thumb-name {
      font-size: 12.5px;
      font-weight: 600;
      color: var(--text);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .bg-thumb-specs { font-size: 11.5px; color: var(--text-2); }
    .bg-options-panel {
      justify-content: space-between;
      gap: 12px;
    }
    .bg-options-body {
      flex: 1 1 0%;
      min-height: 0;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 14px;
      padding-right: 2px;
    }
    .bg-divider {
      height: 1px;
      flex-shrink: 0;
      background: var(--border);
    }
    .bg-option-block { display: flex; flex-direction: column; gap: 8px; }
    .bg-label-row { display: flex; align-items: center; justify-content: space-between; }
    .bg-section-label { font-size: 13px; font-weight: 700; color: var(--text); }
    .bg-value-chip {
      font-size: 12px;
      font-weight: 700;
      color: var(--accent-strong);
      background: var(--accent-soft);
      padding: 2px 8px;
      border-radius: 999px;
    }
    .bg-hint { margin: 0; font-size: 12px; color: var(--text-2); line-height: 1.35; }
    .bg-segmented { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .bg-seg-btn {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 3px;
      padding: 9px 11px;
      border-radius: 12px;
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--bg));
      color: var(--text);
      cursor: pointer;
      text-align: left;
      transition: background-color 140ms ease, border-color 140ms ease;
    }
    .bg-seg-top {
      display: flex;
      align-items: center;
      gap: 5px;
      font-size: 13px;
    }
    .bg-seg-btn span { color: var(--text-2); font-size: 11px; }
    .bg-seg-btn.is-active {
      background: var(--accent-soft);
      border-color: var(--accent-border);
      color: var(--accent-strong);
    }
    .bg-range {
      width: 100%;
      height: 6px;
      appearance: none;
      border-radius: 999px;
      background: linear-gradient(to right, var(--accent) 0%, var(--accent) var(--fill-pct, 15%), var(--border) var(--fill-pct, 15%), var(--border) 100%);
      cursor: pointer;
    }
    .bg-range::-webkit-slider-thumb {
      appearance: none;
      width: 16px;
      height: 16px;
      border-radius: 999px;
      background: var(--accent);
      border: 2px solid #fff;
      box-shadow: 0 1px 4px rgba(0, 0, 0, 0.25);
    }
    .bg-switch-row {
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
    .bg-switch-text { display: flex; flex-direction: column; gap: 1px; }
    .bg-switch-text strong { font-size: 12.5px; color: var(--text); }
    .bg-switch-text span { font-size: 11px; color: var(--text-2); }
    .bg-switch-input { position: absolute; opacity: 0; pointer-events: none; }
    .bg-switch-track {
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
    .bg-switch-thumb {
      width: 18px;
      height: 18px;
      border-radius: 999px;
      background: #fff;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.25);
      transition: transform 150ms ease;
    }
    .bg-switch-input:checked + .bg-switch-track { background: var(--accent); }
    .bg-switch-input:checked + .bg-switch-track .bg-switch-thumb { transform: translateX(16px); }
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
    .bg-custom-bg-row { display: flex; flex-direction: column; gap: 6px; align-items: flex-start; }
    .bg-cta-wrap { flex-shrink: 0; padding-top: 4px; }
    .bg-primary-cta {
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
      .bg-input-layout { height: auto; overflow: visible; }
      .bg-workspace-grid { grid-template-columns: 1fr; grid-template-rows: auto; height: auto; }
      .bg-panel { height: auto; overflow: visible; }
      .bg-single-stage { min-height: 280px; height: 360px; }
      .bg-options-body { overflow: visible; }
    }
  `],
})
export class BgRemoverInputComponent implements OnInit {
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService, { optional: true });
  private readonly i18n = inject(ToolI18nService, { optional: true });
  readonly state = inject(BgRemoverStateService);
  readonly limits = BG_REMOVER_LIMITS;
  readonly colorPresets = SOLID_COLOR_PRESETS;
  readonly gradientPresets = GRADIENT_PRESETS;

  readonly primaryFile = computed(() => this.state.files()[0] ?? null);
  readonly addImagesInput = viewChild<ElementRef<HTMLInputElement>>('addImagesInput');

  readonly bgTypeOptions: { id: BgType; label: string }[] = [
    { id: 'transparent', label: 'Transparent' },
    { id: 'color', label: 'Solid Color' },
    { id: 'gradient', label: 'Gradient' },
    { id: 'image', label: 'Custom Image' },
  ];

  constructor() {
    effect(() => {
      const err = this.state.errorMessage();
      if (err) {
        untracked(() => {
          const title = this.i18n?.t('background-remover.bgRemoverInput.couldNotProcessImageTitle') || 'Could not process image';
          this.toast?.error(err, title);
          this.state.errorMessage.set(null);
        });
      }
    });
  }

  ngOnInit(): void {
    if (!this.state.hasFiles()) {
      this.state.noticeMessage.set('Please select one or more JPG, PNG, or WebP images first.');
      void this.state.navigate(this.router, '');
    }
  }

  stageBackdropStyle(): string {
    const t = this.state.bgType();
    if (t === 'color') {
      return `background: ${this.state.bgValue() || '#FFFFFF'};`;
    }
    if (t === 'gradient') {
      return `background: ${this.toCssGradient(this.state.bgValue())};`;
    }
    if (t === 'image' && this.state.customBgPreviewUrl()) {
      return `background: url('${this.state.customBgPreviewUrl()}') center/cover no-repeat;`;
    }
    return '';
  }

  setMode(mode: BgQualityMode): void {
    this.state.mode.set(mode);
  }

  selectBgType(type: BgType): void {
    this.state.bgType.set(type);
    if (type === 'color' && !this.state.bgValue().startsWith('#')) {
      this.state.bgValue.set('#FFFFFF');
    } else if (type === 'gradient' && !this.state.bgValue().includes(',')) {
      this.state.bgValue.set(GRADIENT_PRESETS[0].value);
    }
  }

  activeColorHex(): string {
    const val = this.state.bgValue();
    return val && val.startsWith('#') ? val.toUpperCase() : '#FFFFFF';
  }

  toCssGradient(val: string): string {
    const parts = val.split(',').map((p) => p.trim()).filter(Boolean);
    if (parts.length >= 3) {
      return `linear-gradient(${parts[0]}, ${parts.slice(1).join(', ')})`;
    }
    return 'linear-gradient(135deg, #F8FAFC, #E0ECFF, #F3EDE2)';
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

  onCustomBgFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    input.value = '';
    if (file) {
      this.state.setCustomBgImage(file);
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
    this.state.resetAll();
    void this.state.navigate(this.router, '');
  }

  processImages(): void {
    void this.state.submitAndWait(this.router);
  }
}
