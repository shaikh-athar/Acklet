// apps/tool-audio-trimmer/src/pages/audio-trimmer-input.component.ts
import {
  Component,
  ChangeDetectionStrategy,
  ElementRef,
  HostListener,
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
import WaveSurfer from 'wavesurfer.js';
import RegionsPlugin, { type Region } from 'wavesurfer.js/dist/plugins/regions.esm.js';
import {
  FileTransferService,
  HlmButton,
  HlmInput,
  ToastService,
  ToolI18nService,
  ToolThemeService,
  TsIconComponent,
  TsProgressBarComponent,
  TsTooltipDirective,
} from '@acklet/tool-shell';
import { formatBytes, tKey } from '@acklet/shared';
import {
  AUDIO_LIMITS,
  AUDIO_WORKSPACE_SHARED_STYLES,
  AudioFileStoreService,
  AudioFormatSelectorComponent,
  autoFormatTrimTimeInput,
  clampTrimRange,
  formatTimeMmSsMs,
  navigateToAudioScreen,
  validateAndParseTimeInput,
} from '@acklet/audio';
import { AUDIO_TRIMMER_CONTENT } from '../config/audio-trimmer.content';
import { AudioTrimmerStateService, ZOOM_STEPS } from '../services/audio-trimmer-state.service';

import { TranslocoPipe } from '@jsverse/transloco';
@Component({
  selector: 'app-audio-trimmer-input',
  standalone: true,
  imports: [
    CommonModule,
    HlmButton,
    HlmInput,
    TsIconComponent,
    TsProgressBarComponent,
    TsTooltipDirective,
    AudioFormatSelectorComponent, TranslocoPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <input
      #replaceFileInput
      type="file"
      [accept]="limits.acceptedFormatsAttr"
      class="aw-hidden-input"
      (change)="onReplaceFileSelected($event)"
      aria-hidden="true"
      tabindex="-1"
    />

    @if (state.loadedAudio(); as audio) {
      <section
        class="aw-card"
        role="region"
        [attr.aria-label]="'audio-trimmer.audioTrimmerInput.audioTrimmerWorkspaceAria' | transloco"
        (dragover)="onWorkspaceDragOver($event)"
        (drop)="onWorkspaceDrop($event)"
      >
        <div class="aw-top-nav">
          <button
            type="button"
            hlmBtn variant="outline"
            size="sm"
            class="aw-back-btn"
            [disabled]="state.isProcessing()"
            (click)="goBack()"
          >
            <ts-icon name="arrow-left" [size]="15" />
            <span>{{ content.input.backLabel }}</span>
          </button>

          <div class="aw-header-actions">
            <button
              type="button"
              hlmBtn variant="outline"
              size="sm"
              class="aw-secondary-btn"
              [disabled]="state.isProcessing()"
              (click)="openReplacePicker()"
            >
              <ts-icon name="upload" [size]="15" />
              <span>{{ content.input.changeFileLabel }}</span>
            </button>

            <button
              type="button"
              hlmBtn variant="outline"
              size="sm"
              class="aw-danger-outline-btn"
              [disabled]="state.isProcessing()"
              (click)="resetAudio()"
            >
              <ts-icon name="rotate-ccw" [size]="15" />
              <span>{{ content.input.resetLabel }}</span>
            </button>
          </div>
        </div>

        <div class="aw-header-row">
          <div class="aw-file-identity">
            <div class="aw-file-icon" aria-hidden="true">
              <ts-icon name="music" [size]="18" />
            </div>
            <div class="aw-file-meta">
              <h2 class="aw-file-name">{{ audio.file.name }}</h2>
              <div class="aw-file-stats">
                <span class="aw-format-badge font-mono">{{ audio.extension | uppercase }}</span>
                <span class="font-mono">{{ formatSize(audio.file.size) }}</span>
                <span class="aw-meta-dot" aria-hidden="true">{{ 'audio-trimmer.audioTrimmerInput.middot' | transloco }}</span>
                <span class="font-mono">{{ formattedTotalDuration() }}</span>
              </div>
            </div>
          </div>
        </div>

        <!-- Shortcuts + Snap + Zoom Toolbar -->
        <div class="at-waveform-toolbar">
          <div class="at-shortcut-group">
            <button
              type="button"
              hlmBtn variant="outline"
              size="xs"
              class="at-toolbar-btn"
              [disabled]="isWaveformLoading() || state.isProcessing()"
              (click)="setInPointAtPlayhead()"
              [tsTooltip]="'audio-trimmer.audioTrimmerInput.setStartToPlayheadI' | transloco"
              [attr.aria-label]="'audio-trimmer.audioTrimmerInput.setTrimStartToCurrentPlayhead' | transloco"
            >
              <span>{{ content.input.setInLabel }}</span>
            </button>

            <button
              type="button"
              hlmBtn variant="outline"
              size="xs"
              class="at-toolbar-btn"
              [disabled]="isWaveformLoading() || state.isProcessing()"
              (click)="setOutPointAtPlayhead()"
              [tsTooltip]="'audio-trimmer.audioTrimmerInput.setEndToPlayheadO' | transloco"
              [attr.aria-label]="'audio-trimmer.audioTrimmerInput.setTrimEndToCurrentPlayhead' | transloco"
            >
              <span>{{ content.input.setOutLabel }}</span>
            </button>

            <button
              type="button"
              hlmBtn variant="outline"
              size="xs"
              class="at-toolbar-btn"
              [disabled]="!state.canUndo() || state.isProcessing()"
              (click)="undoTrim()"
              [tsTooltip]="'audio-trimmer.audioTrimmerInput.undoTrimCtrlZ' | transloco"
              [attr.aria-label]="'audio-trimmer.audioTrimmerInput.undoTrimChangeAria' | transloco"
            >
              <ts-icon name="undo" [size]="14" />
              <span>{{ content.input.undoLabel }}</span>
            </button>

            <button
              type="button"
              hlmBtn variant="outline"
              size="xs"
              class="at-toolbar-btn"
              [disabled]="!state.canRedo() || state.isProcessing()"
              (click)="redoTrim()"
              [tsTooltip]="'audio-trimmer.audioTrimmerInput.redoTrimCtrlY' | transloco"
              [attr.aria-label]="'audio-trimmer.audioTrimmerInput.redoTrimChangeAria' | transloco"
            >
              <ts-icon name="redo" [size]="14" />
              <span>{{ content.input.redoLabel }}</span>
            </button>

            <button
              type="button"
              class="at-toggle-pill"
              [class.is-active]="state.snapZeroCrossing()"
              [attr.aria-pressed]="state.snapZeroCrossing()"
              [disabled]="state.isProcessing()"
              (click)="state.snapZeroCrossing.update(v => !v)"
              [tsTooltip]="'audio-trimmer.audioTrimmerInput.snapHandlesToNearestZeroCrossing' | transloco"
            >
              <ts-icon name="zap" [size]="13" />
              <span>{{ content.input.snapLabel }}</span>
            </button>
          </div>

          <div class="at-zoom-controls" [attr.aria-label]="'audio-trimmer.audioTrimmerInput.waveformZoomAria' | transloco">
            <button
              type="button"
              class="at-icon-btn"
              [disabled]="isWaveformLoading() || state.zoomPxPerSec() <= 0"
              (click)="zoomOut()"
              [tsTooltip]="'audio-trimmer.audioTrimmerInput.zoomOut' | transloco"
              [attr.aria-label]="'audio-trimmer.audioTrimmerInput.zoomOutWaveformAria' | transloco"
            >
              <ts-icon name="zoom-out" [size]="15" />
            </button>

            <input
              type="range"
              class="aw-range-input at-zoom-slider"
              [style.--fill-pct]="zoomFillPct() + '%'"
              min="0"
              [max]="maxZoomPxPerSec"
              step="25"
              [value]="state.zoomPxPerSec()"
              [disabled]="isWaveformLoading()"
              (input)="onZoomSliderChange($any($event.target).value)"
              [attr.aria-label]="'audio-trimmer.audioTrimmerInput.waveformZoomLevelAria' | transloco"
            />

            <button
              type="button"
              class="at-icon-btn"
              [disabled]="isWaveformLoading() || state.zoomPxPerSec() >= maxZoomPxPerSec"
              (click)="zoomIn()"
              [tsTooltip]="'audio-trimmer.audioTrimmerInput.zoomIn' | transloco"
              [attr.aria-label]="'audio-trimmer.audioTrimmerInput.zoomInWaveformAria' | transloco"
            >
              <ts-icon name="zoom-in" [size]="15" />
            </button>

            <button
              type="button"
              class="at-zoom-fit-btn font-mono"
              [disabled]="isWaveformLoading() || state.zoomPxPerSec() === 0"
              (click)="resetZoom()"
              [attr.aria-label]="'audio-trimmer.audioTrimmerInput.resetWaveformZoomToFitAria' | transloco"
            >
              {{ zoomLabel() }}
            </button>
          </div>
        </div>

        <!-- Waveform Stage -->
        <div class="at-waveform-stage">
          @if (isWaveformLoading()) {
            <div class="at-waveform-loading" role="status" aria-live="polite">
              <span>{{ content.input.waveformLoadingText }}</span>
            </div>
          }
          <div
            #waveformContainer
            class="at-waveform-host"
            role="region"
            [attr.aria-label]="'audio-trimmer.audioTrimmerInput.interactiveAudioWaveformWithDraggableSta' | transloco"
          ></div>
        </div>

        <!-- Playback, Loop, Ringtone & Position Row -->
        <div class="at-transport-row">
          <div class="at-transport-buttons">
            <button
              type="button"
              hlmBtn variant="outline"
              size="sm"
              class="aw-secondary-btn at-transport-btn"
              [class.is-active]="isPlaying() && !isPreviewingSelection()"
              [disabled]="isWaveformLoading() || state.isProcessing()"
              (click)="togglePlayPause()"
              [tsTooltip]="'audio-trimmer.audioTrimmerInput.playPauseSpace' | transloco"
              [attr.aria-label]="isPlaying() && !isPreviewingSelection() ? content.input.pauseLabel : content.input.playLabel"
            >
              <ts-icon [name]="isPlaying() && !isPreviewingSelection() ? 'pause' : 'play'" [size]="15" />
              <span>{{ isPlaying() && !isPreviewingSelection() ? content.input.pauseLabel : content.input.playLabel }}</span>
            </button>

            <button
              #playSelectionBtn
              type="button"
              hlmBtn variant="outline"
              size="sm"
              class="aw-secondary-btn at-transport-btn"
              [class.is-active]="isPlaying() && isPreviewingSelection()"
              [disabled]="isWaveformLoading() || state.isProcessing()"
              (pointerdown)="onPlaySelectionPointerDown()"
              (click)="togglePreviewSelection()"
              [attr.aria-label]="isPlaying() && isPreviewingSelection() ? content.input.pauseSelectionLabel : content.input.playSelectionLabel"
            >
              <ts-icon [name]="isPlaying() && isPreviewingSelection() ? 'pause' : 'play'" [size]="15" />
              <span>{{ isPlaying() && isPreviewingSelection() ? content.input.pauseSelectionLabel : content.input.playSelectionLabel }}</span>
            </button>

            <button
              type="button"
              class="at-toggle-pill"
              [class.is-active]="state.loopSelection()"
              [attr.aria-pressed]="state.loopSelection()"
              [disabled]="isWaveformLoading() || state.isProcessing()"
              (click)="state.loopSelection.update(v => !v)"
              [attr.aria-label]="'audio-trimmer.audioTrimmerInput.loopSelectedRegionDuringPreviewAria' | transloco"
            >
              <ts-icon name="refresh-cw" [size]="14" />
              <span>{{ content.input.loopLabel }}</span>
            </button>

            <button
              type="button"
              class="at-toggle-pill"
              [class.is-active]="state.isRingtoneActive()"
              [attr.aria-pressed]="state.isRingtoneActive()"
              [disabled]="isWaveformLoading() || state.isProcessing()"
              (click)="onToggleRingtone()"
              [attr.aria-label]="'audio-trimmer.audioTrimmerInput.apply30SecondRingtonePresetAria' | transloco"
            >
              <ts-icon name="bell" [size]="14" />
              <span>{{ content.input.ringtoneLabel }}</span>
            </button>
          </div>

          <div class="at-time-readout font-mono" [attr.aria-label]="'audio-trimmer.audioTrimmerInput.playbackPositionAria' | transloco">
            <span>{{ formattedCurrentTime() }}</span>
            <span class="at-time-sep">/</span>
            <span>{{ formattedTotalDuration() }}</span>
          </div>
        </div>

        @if (state.isRingtoneActive()) {
          <div class="at-ringtone-bar" role="radiogroup" [attr.aria-label]="'audio-trimmer.audioTrimmerInput.ringtonePlatformFormatAria' | transloco">
            <span class="at-field-label">{{ 'audio-trimmer.audioTrimmerInput.ringtoneTargetMax30s' | transloco }}</span>
            <button
              type="button"
              role="radio"
              class="at-toggle-pill"
              [class.is-active]="state.ringtonePlatform() === 'android'"
              [attr.aria-checked]="state.ringtonePlatform() === 'android'"
              (click)="state.setRingtonePlatform('android')"
            >
              <span>{{ content.input.ringtoneAndroidLabel }}</span>
            </button>
            <button
              type="button"
              role="radio"
              class="at-toggle-pill"
              [class.is-active]="state.ringtonePlatform() === 'iphone'"
              [attr.aria-checked]="state.ringtonePlatform() === 'iphone'"
              (click)="state.setRingtonePlatform('iphone')"
            >
              <span>{{ content.input.ringtoneIphoneLabel }}</span>
            </button>
          </div>
        }

        <!-- Synced Numeric Trim Inputs -->
        <div class="at-trim-inputs-grid">
          <label class="at-field">
            <span class="at-field-label">{{ content.input.startLabel }}</span>
            <input
              hlmInput
              type="text"
              inputmode="numeric"
              class="at-time-input font-mono"
              [class.is-invalid]="!!state.startFieldError()"
              [class.no-focus-ring]="!!state.startFieldError()"
              [attr.aria-invalid]="!!state.startFieldError()"
              [value]="state.startInputText()"
              [disabled]="state.isProcessing() || isWaveformLoading()"
              (input)="onTimeInput('start', $event)"
              (blur)="commitTimeInputs('start')"
              (keydown.enter)="commitTimeInputs('start')"
              placeholder="00:00.00"
              [attr.aria-label]="'audio-trimmer.audioTrimmerInput.trimStartTimeInMmSs' | transloco"
            />
          </label>

          <label class="at-field">
            <span class="at-field-label">{{ content.input.endLabel }}</span>
            <input
              hlmInput
              type="text"
              inputmode="numeric"
              class="at-time-input font-mono"
              [class.is-invalid]="!!state.endFieldError()"
              [class.no-focus-ring]="!!state.endFieldError()"
              [attr.aria-invalid]="!!state.endFieldError()"
              [value]="state.endInputText()"
              [disabled]="state.isProcessing() || isWaveformLoading()"
              (input)="onTimeInput('end', $event)"
              (blur)="commitTimeInputs('end')"
              (keydown.enter)="commitTimeInputs('end')"
              placeholder="00:00.00"
              [attr.aria-label]="'audio-trimmer.audioTrimmerInput.trimEndTimeInMmSs' | transloco"
            />
          </label>

          <div class="at-field">
            <span class="at-field-label">{{ content.input.selectedDurationLabel }}</span>
            <div class="at-selected-pill font-mono" aria-live="polite">
              {{ formattedSelectedDuration() }}
            </div>
          </div>
        </div>

        @if (activeTrimValidationError(); as trimErr) {
          <p class="at-inline-error" role="alert">{{ trimErr }}</p>
        }

        <!-- Output Format, Quality & Audio Enhancements -->
        <div class="aw-divider-section">
          @if (!state.isRingtoneActive()) {
            <acklet-audio-format-selector
              [format]="state.outputFormat()"
              [bitrateKbps]="state.bitrateKbps()"
              [bitDepth]="state.bitDepth()"
              [sampleRateHz]="state.sampleRateHz()"
              [showKeepOriginalBitrate]="state.hasSameLossySource()"
              [keepOriginalBitrate]="state.keepOriginalBitrate()"
              [sourceBitrateHint]="state.sourceBitrateHint()"
              [disabled]="state.isProcessing()"
              (formatChange)="state.outputFormat.set($event)"
              (bitrateChange)="state.bitrateKbps.set($event)"
              (bitDepthChange)="state.bitDepth.set($event)"
              (sampleRateChange)="state.sampleRateHz.set($event)"
              (keepOriginalBitrateChange)="state.keepOriginalBitrate.set($event)"
            />
          }

          <div class="at-effects-bar" [attr.aria-label]="'audio-trimmer.audioTrimmerInput.audioAdjustmentsAria' | transloco">
            <div class="at-effects-toggles">
              <div class="at-effect-chip">
                <button
                  type="button"
                  class="at-toggle-pill"
                  [class.is-active]="state.fadeInEnabled()"
                  [attr.aria-pressed]="state.fadeInEnabled()"
                  [disabled]="state.isProcessing()"
                  (click)="toggleFadeIn()"
                >
                  <ts-icon name="sliders-horizontal" [size]="14" />
                  <span>{{ content.input.fadeInLabel }}</span>
                </button>
                @if (state.fadeInEnabled()) {
                  <label class="at-fade-dur-wrap" [tsTooltip]="content.input.fadeRangeHintIn">
                    <input
                      type="text"
                      inputmode="decimal"
                      class="at-fade-input borderless-input no-focus-ring font-mono"
                      maxlength="4"
                      [value]="state.fadeInInputText()"
                      [disabled]="state.isProcessing()"
                      (input)="onFadeInputChange('in', $any($event.target).value)"
                      (blur)="commitFadeInput('in')"
                      (keydown.enter)="commitFadeInput('in')"
                      [attr.aria-label]="'audio-trimmer.audioTrimmerInput.fadeInDurationInSecondsAria' | transloco"
                    />
                    <span class="at-fade-unit">s</span>
                  </label>
                }
              </div>

              <div class="at-effect-chip">
                <button
                  type="button"
                  class="at-toggle-pill"
                  [class.is-active]="state.fadeOutEnabled()"
                  [attr.aria-pressed]="state.fadeOutEnabled()"
                  [disabled]="state.isProcessing()"
                  (click)="toggleFadeOut()"
                >
                  <ts-icon name="sliders-horizontal" [size]="14" />
                  <span>{{ content.input.fadeOutLabel }}</span>
                </button>
                @if (state.fadeOutEnabled()) {
                  <label class="at-fade-dur-wrap" [tsTooltip]="content.input.fadeRangeHintOut">
                    <input
                      type="text"
                      inputmode="decimal"
                      class="at-fade-input borderless-input no-focus-ring font-mono"
                      maxlength="4"
                      [value]="state.fadeOutInputText()"
                      [disabled]="state.isProcessing()"
                      (input)="onFadeInputChange('out', $any($event.target).value)"
                      (blur)="commitFadeInput('out')"
                      (keydown.enter)="commitFadeInput('out')"
                      [attr.aria-label]="'audio-trimmer.audioTrimmerInput.fadeOutDurationInSecondsAria' | transloco"
                    />
                    <span class="at-fade-unit">s</span>
                  </label>
                }
              </div>

              <button
                type="button"
                class="at-toggle-pill"
                [class.is-active]="state.normalizeVolume()"
                [attr.aria-pressed]="state.normalizeVolume()"
                [disabled]="state.isProcessing()"
                (click)="state.normalizeVolume.update(v => !v)"
              >
                <ts-icon name="volume-2" [size]="14" />
                <span>{{ content.input.normalizeLabel }}</span>
              </button>

              <button
                type="button"
                class="at-toggle-pill"
                [class.is-active]="state.trimSilence()"
                [attr.aria-pressed]="state.trimSilence()"
                [disabled]="state.isProcessing()"
                (click)="state.trimSilence.update(v => !v)"
              >
                <ts-icon name="scissors" [size]="14" />
                <span>{{ content.input.trimSilenceLabel }}</span>
              </button>
            </div>

            <label class="at-gain-control">
              <span class="at-field-label">{{ content.input.gainLabel }}</span>
              <input
                type="range"
                class="aw-range-input at-gain-slider"
                [style.--fill-pct]="gainFillPct() + '%'"
                [min]="limits.minGainDb"
                [max]="limits.maxGainDb"
                step="1"
                [value]="state.gainDb()"
                [disabled]="state.isProcessing()"
                (input)="onGainDbChange($any($event.target).value)"
                [attr.aria-label]="'audio-trimmer.audioTrimmerInput.audioGainInDecibelsAria' | transloco"
              />
              <span class="at-gain-value font-mono">{{ formattedGainDb() }}</span>
            </label>
          </div>

          @if (state.isProcessing()) {
            <div class="aw-progress-row">
              <div class="aw-progress-bar-wrap">
                <ts-progress-bar
                  [value]="state.progressPercent()"
                  [label]="state.progressLabel()"
                  [ariaLabel]="'audio-trimmer.audioTrimmerInput.audioTrimAndExportProgressAria' | transloco"
                />
              </div>
              <button
                type="button"
                hlmBtn variant="outline"
                size="sm"
                class="aw-danger-outline-btn aw-cancel-btn"
                (click)="state.cancelProcessing()"
                [attr.aria-label]="'audio-trimmer.audioTrimmerInput.cancelAudioProcessingAria' | transloco"
              >
                <ts-icon name="x" [size]="14" />
                <span>{{ 'common.actions.cancel' | transloco }}</span>
              </button>
            </div>
          } @else {
            <div class="aw-cta-row">
              <button
                type="button"
                hlmBtn class="aw-primary-cta"
                [disabled]="isWaveformLoading() || state.hasValidationError() || state.selectedDurationSec() < limits.minClipDurationSec"
                (click)="trimAndExport()"
              >
                <ts-icon name="scissors" [size]="16" />
                <span>{{ content.input.exportButtonLabel }}</span>
              </button>
            </div>
          }
        </div>
      </section>
    }
  `,
  styles: [
    AUDIO_WORKSPACE_SHARED_STYLES,
    `
      .at-waveform-toolbar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        flex-wrap: wrap;
      }

      .at-shortcut-group {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-wrap: wrap;
      }

      .at-toolbar-btn {
        height: 32px !important;
        min-height: 32px !important;
        padding: 0 10px !important;
        gap: 5px !important;
        border-radius: var(--ts-radius-sm, 10px) !important;
        border: 1px solid color-mix(in srgb, var(--accent-border, rgba(37, 99, 235, 0.24)) 42%, var(--border)) !important;
        background: var(--ts-surface-raised, #FFFFFF) !important;
        color: var(--text) !important;
        font-size: 12px !important;
        font-weight: 600 !important;
      }

      :host-context([data-theme="dark"]) .at-toolbar-btn,
      [data-theme="dark"] .at-toolbar-btn {
        background: rgba(255, 255, 255, 0.06) !important;
      }

      .at-toolbar-btn:hover:not(:disabled) {
        background: var(--accent-soft) !important;
        border-color: var(--accent-border) !important;
        color: var(--accent-strong) !important;
      }

      .at-zoom-controls {
        display: flex;
        align-items: center;
        gap: 6px;
      }

      .at-icon-btn {
        width: 32px;
        height: 32px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        border-radius: var(--ts-radius-sm, 10px);
        border: 1px solid var(--at-inset-border);
        background: var(--at-inset-bg);
        color: var(--text-2);
        cursor: pointer;
      }

      .at-icon-btn:hover:not(:disabled) {
        background: var(--accent-soft);
        border-color: var(--accent-border);
        color: var(--accent-strong);
      }

      .at-icon-btn:disabled {
        opacity: 0.45;
        cursor: not-allowed;
      }

      .at-zoom-slider {
        width: 92px;
      }

      .at-zoom-fit-btn {
        min-width: 56px;
        height: 32px;
        padding: 0 8px;
        border-radius: var(--ts-radius-sm, 10px);
        border: 1px solid var(--at-inset-border);
        background: var(--at-inset-bg);
        color: var(--text);
        font-size: 11.5px;
        font-weight: 600;
        cursor: pointer;
      }

      .at-waveform-stage {
        position: relative;
        width: 100%;
        min-height: 120px;
        padding: 8px 12px;
        border-radius: var(--ts-radius-inner, 16px);
        background: var(--ts-surface-raised, #FFFFFF);
        border: 1px solid var(--at-inset-border);
        overflow: hidden;
      }

      :host-context([data-theme="dark"]) .at-waveform-stage,
      [data-theme="dark"] .at-waveform-stage {
        background: rgba(255, 255, 255, 0.04);
      }

      .at-waveform-host {
        width: 100%;
        min-height: 112px;
        touch-action: pan-y;
        cursor: crosshair;
      }

      .at-waveform-host ::part(trim-region) {
        pointer-events: none !important;
        border-radius: 4px;
        border-top: 2px solid var(--accent);
        border-bottom: 2px solid var(--accent);
        box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent) 40%, transparent);
      }

      .at-waveform-host ::part(region-handle) {
        pointer-events: auto !important;
        width: 14px !important;
        background-color: var(--accent) !important;
        background-image: linear-gradient(
          90deg,
          transparent 4px,
          rgba(255, 255, 255, 0.85) 4px,
          rgba(255, 255, 255, 0.85) 6px,
          transparent 6px,
          transparent 8px,
          rgba(255, 255, 255, 0.85) 8px,
          rgba(255, 255, 255, 0.85) 10px,
          transparent 10px
        );
        background-size: 14px 28px;
        background-position: center;
        background-repeat: no-repeat;
        border-left: none !important;
        border-right: none !important;
        opacity: 1 !important;
        touch-action: none;
        cursor: ew-resize !important;
        box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.35);
      }

      .at-waveform-host ::part(region-handle-left) {
        border-top-left-radius: 4px;
        border-bottom-left-radius: 4px;
      }

      .at-waveform-host ::part(region-handle-right) {
        border-top-right-radius: 4px;
        border-bottom-right-radius: 4px;
      }

      .at-waveform-loading {
        position: absolute;
        inset: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 13px;
        font-weight: 500;
        color: var(--text-2);
        background: var(--at-inset-bg);
        z-index: 2;
      }

      .at-transport-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        flex-wrap: wrap;
      }

      .at-transport-buttons {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-wrap: wrap;
      }

      .at-transport-btn {
        height: 32px !important;
        min-height: 32px !important;
        padding: 0 11px !important;
        gap: 6px !important;
      }

      .at-transport-btn.is-active,
      .at-transport-btn.is-active:hover:not(:disabled) {
        background: var(--accent) !important;
        border-color: var(--accent) !important;
        color: var(--accent-ink) !important;
      }

      .at-transport-btn.is-active ts-icon,
      .at-transport-btn.is-active:hover:not(:disabled) ts-icon {
        color: var(--accent-ink) !important;
      }

      .at-ringtone-bar {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
        padding: 10px 12px;
        border-radius: var(--ts-radius-inner, 14px);
        background: var(--at-inset-bg);
        border: 1px solid var(--at-inset-border);
      }

      .at-time-readout {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: 13px;
        font-weight: 600;
        color: var(--text);
        padding: 5px 12px;
        border-radius: var(--ts-radius-control, 12px);
        background: var(--at-inset-bg);
        border: 1px solid var(--at-inset-border);
      }

      .at-time-sep {
        color: var(--text-3);
      }

      .at-trim-inputs-grid {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 12px;
      }

      .at-field {
        display: flex;
        flex-direction: column;
        gap: 6px;
        min-width: 0;
      }

      .at-field-label {
        font-size: 12px;
        font-weight: 600;
        color: var(--text-2);
        letter-spacing: 0.02em;
      }

      .at-time-input {
        height: var(--ts-control-height, 40px);
        padding: 0 12px;
        border-radius: var(--ts-radius-control, 12px);
        background: var(--at-inset-bg);
        border: 1px solid var(--at-inset-border);
        color: var(--text);
        font-size: 13.5px;
        font-weight: 600;
      }

      .at-time-input.is-invalid,
      .at-time-input.is-invalid:focus,
      .at-time-input.is-invalid:focus-visible,
      :host-context(.ts-root) .at-time-input.spartan-input.is-invalid,
      :host-context(.ts-root) .at-time-input.spartan-input.is-invalid:focus,
      :host-context(.ts-root) .at-time-input.spartan-input.is-invalid:focus-visible {
        border-color: var(--danger) !important;
        box-shadow: 0 0 0 3px var(--danger-soft) !important;
        outline: none !important;
      }

      .at-selected-pill {
        height: var(--ts-control-height, 40px);
        padding: 0 12px;
        display: flex;
        align-items: center;
        border-radius: var(--ts-radius-control, 12px);
        background: var(--accent-soft);
        border: 1px solid var(--accent-border);
        color: var(--accent-strong);
        font-size: 13.5px;
        font-weight: 700;
      }

      .at-inline-error {
        margin: 0;
        padding: 8px 12px;
        border-radius: var(--ts-radius-control, 12px);
        background: var(--danger-soft);
        border: 1px solid var(--danger-border);
        color: var(--danger);
        font-size: 13px;
        font-weight: 500;
      }

      .at-effects-bar {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding-top: 10px;
        border-top: 1px solid var(--border);
      }

      .at-effects-toggles {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-wrap: wrap;
      }

      .at-effect-chip {
        display: inline-flex;
        align-items: center;
        gap: 4px;
      }

      .at-toggle-pill {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        min-height: 32px;
        padding: 0 10px;
        border-radius: var(--ts-radius-sm, 10px);
        border: 1px solid var(--at-inset-border);
        background: var(--ts-surface-raised, #FFFFFF);
        color: var(--text-2);
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
        transition: background-color 150ms ease, border-color 150ms ease, color 150ms ease;
      }

      :host-context([data-theme="dark"]) .at-toggle-pill,
      [data-theme="dark"] .at-toggle-pill {
        background: rgba(255, 255, 255, 0.06);
      }

      .at-toggle-pill:hover:not(:disabled):not(.is-active) {
        background: var(--accent-soft);
        border-color: var(--accent-border);
        color: var(--accent-strong);
      }

      .at-toggle-pill.is-active {
        background: var(--accent-soft);
        border-color: var(--accent-border);
        color: var(--accent-strong);
      }

      .at-fade-dur-wrap {
        display: inline-flex;
        align-items: center;
        gap: 2px;
        height: 32px;
        padding: 0 8px;
        border-radius: var(--ts-radius-sm, 10px);
        background: var(--at-inset-bg);
        border: 1px solid var(--at-inset-border);
      }

      .at-fade-dur-wrap:focus-within {
        border-color: var(--accent);
        box-shadow: 0 0 0 2px var(--accent-soft);
      }

      .at-fade-input,
      .at-fade-input:focus,
      .at-fade-input:focus-visible {
        width: 34px;
        padding: 0;
        border: none !important;
        background: transparent !important;
        box-shadow: none !important;
        color: var(--text);
        font-size: 12px;
        font-weight: 600;
        text-align: center;
        outline: none !important;
      }

      .at-fade-unit {
        font-size: 12px;
        color: var(--text-2);
      }

      .at-gain-control {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        min-height: 32px;
        padding: 0 10px;
        border-radius: var(--ts-radius-sm, 10px);
        background: var(--at-inset-bg);
        border: 1px solid var(--at-inset-border);
      }

      .at-gain-slider {
        width: 100px;
      }

      .at-gain-value {
        min-width: 46px;
        text-align: right;
        font-size: 12px;
        font-weight: 600;
        color: var(--text);
      }

      @media (max-width: 720px) {
        .at-trim-inputs-grid {
          grid-template-columns: 1fr;
        }

        .at-zoom-controls,
        .at-gain-control {
          width: 100%;
          justify-content: space-between;
        }

        .at-zoom-slider,
        .at-gain-slider {
          flex: 1;
        }
      }

      @media (max-width: 720px), (pointer: coarse) {
        .at-toolbar-btn,
        .at-toggle-pill,
        .at-transport-btn,
        .at-zoom-fit-btn,
        .at-fade-dur-wrap,
        .at-gain-control {
          min-height: 44px !important;
        }

        .at-icon-btn {
          min-width: 44px;
          min-height: 44px;
        }

        .at-waveform-host ::part(region-handle) {
          width: 24px !important;
        }
      }
    `,
  ],
})
export class AudioTrimmerInputComponent implements OnInit, OnDestroy {
  private readonly router = inject(Router);
  private readonly themeService = inject(ToolThemeService);
  private readonly fileTransfer = inject(FileTransferService);
  private readonly store = inject(AudioFileStoreService);
  readonly state = inject(AudioTrimmerStateService);

  readonly replaceFileInput = viewChild<ElementRef<HTMLInputElement>>('replaceFileInput');
  readonly waveformContainer = viewChild<ElementRef<HTMLDivElement>>('waveformContainer');
  readonly playSelectionBtn = viewChild<ElementRef<HTMLButtonElement>>('playSelectionBtn');

  readonly content = AUDIO_TRIMMER_CONTENT;
  readonly limits = AUDIO_LIMITS;
  readonly maxZoomPxPerSec = ZOOM_STEPS[ZOOM_STEPS.length - 1];

  readonly isWaveformLoading = signal<boolean>(false);
  readonly isPlaying = signal<boolean>(false);
  readonly isPreviewingSelection = signal<boolean>(false);
  readonly currentTimeSec = signal<number>(0);

  readonly formattedTotalDuration = computed(() =>
    formatTimeMmSsMs(this.state.loadedAudio()?.durationSec ?? 0)
  );
  readonly formattedCurrentTime = computed(() =>
    formatTimeMmSsMs(this.currentTimeSec())
  );
  readonly formattedSelectedDuration = computed(() =>
    formatTimeMmSsMs(this.state.selectedDurationSec())
  );
  readonly formattedGainDb = computed(() => {
    const db = this.state.gainDb();
    return db > 0 ? `+${db} dB` : `${db} dB`;
  });
  readonly zoomLabel = computed(() => {
    const px = this.state.zoomPxPerSec();
    return px <= 0 ? 'Fit' : `${px} px/s`;
  });
  readonly zoomFillPct = computed(() => {
    return Math.max(0, Math.min(100, (this.state.zoomPxPerSec() / this.maxZoomPxPerSec) * 100));
  });
  readonly gainFillPct = computed(() => {
    const span = this.limits.maxGainDb - this.limits.minGainDb;
    return Math.max(0, Math.min(100, ((this.state.gainDb() - this.limits.minGainDb) / span) * 100));
  });
  readonly activeTrimValidationError = computed(
    () => this.state.startFieldError() || this.state.endFieldError() || this.state.trimError()
  );

  private waveSurfer: WaveSurfer | null = null;
  private regionsPlugin: ReturnType<typeof RegionsPlugin.create> | null = null;
  private activeRegion: Region | null = null;
  private cleanupDragSelect: (() => void) | null = null;
  private mountedAudioUrl: string | null = null;
  private isSyncingRegion = false;
  private isHandlingIncoming = false;
  private dragStartRange: { start: number; end: number } | null = null;
  private pendingSelectionPreview = false;
  private previewTriggeredByPointer = false;

  private readonly toast = inject(ToastService, { optional: true });
  private readonly i18n = inject(ToolI18nService, { optional: true });

  constructor() {
    effect(() => {
      const err = this.state.errorMessage();
      if (err) {
        untracked(() => {
          const title = this.i18n?.t('audio-trimmer.audioTrimmerInput.audioErrorTitle') || 'Audio Error';
          this.toast?.error(err, title);
          this.state.errorMessage.set(null);
        });
      }
    });

    effect(() => {
      const pending = this.fileTransfer.consumePendingFiles();
      if (pending.length > 0) {
        this.isHandlingIncoming = true;
        untracked(() => {
          void this.state.loadFile(pending[0]).finally(() => {
            this.isHandlingIncoming = false;
          });
        });
      }
    });

    effect(() => {
      const handoff = this.store.consumeHandoffFile();
      if (handoff) {
        this.isHandlingIncoming = true;
        untracked(() => {
          void this.state.loadFile(handoff).finally(() => {
            this.isHandlingIncoming = false;
            if (!this.state.loadedAudio()) {
              navigateToAudioScreen(this.router, 'audio-trimmer', '');
            }
          });
        });
      }
    });

    effect(() => {
      const containerRef = this.waveformContainer();
      const audio = this.state.loadedAudio();
      if (containerRef && audio) {
        const waveUrl = audio.previewObjectUrl ?? audio.objectUrl;
        if (this.mountedAudioUrl !== waveUrl || !this.waveSurfer) {
          this.mountWaveform(containerRef.nativeElement, waveUrl);
        }
      } else if (!audio && this.waveSurfer) {
        this.destroyWaveform();
      }
    });

    effect(() => {
      this.themeService.effectiveTheme();
      if (this.waveSurfer) {
        const colors = this.readThemeWaveColors();
        this.waveSurfer.setOptions({
          waveColor: colors.waveColor,
          progressColor: colors.progressColor,
          cursorColor: colors.cursorColor,
        });
        if (this.activeRegion) {
          this.activeRegion.setOptions({ color: colors.regionColor });
        }
        this.syncRegionToState();
      }
    });
  }

  ngOnInit(): void {
    const handoff = this.store.consumeHandoffFile();
    if (handoff) {
      this.isHandlingIncoming = true;
      void this.state.loadFile(handoff).finally(() => {
        this.isHandlingIncoming = false;
        if (!this.state.loadedAudio()) {
          navigateToAudioScreen(this.router, 'audio-trimmer', '');
        }
      });
      return;
    }

    if (!this.state.loadedAudio() && !this.isHandlingIncoming) {
      this.store.setDeepLinkNotice(
        'Select or drop an audio file first to open the trimmer workspace.'
      );
      navigateToAudioScreen(this.router, 'audio-trimmer', '');
    }
  }

  ngOnDestroy(): void {
    this.destroyWaveform();
  }

  @HostListener('window:keydown', ['$event'])
  onWindowKeydown(event: KeyboardEvent): void {
    if (!this.state.loadedAudio() || this.isWaveformLoading() || this.state.isProcessing()) {
      return;
    }
    const target = event.target as HTMLElement | null;
    if (target) {
      const tag = target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) {
        return;
      }
    }

    const key = event.key.toLowerCase();
    const hasMod = event.ctrlKey || event.metaKey;

    if (hasMod && !event.altKey && key === 'z' && !event.shiftKey) {
      event.preventDefault();
      this.undoTrim();
      return;
    }
    if ((hasMod && key === 'y') || (hasMod && event.shiftKey && key === 'z')) {
      event.preventDefault();
      this.redoTrim();
      return;
    }
    if (event.code === 'Space' && !hasMod && !event.altKey) {
      event.preventDefault();
      this.togglePlayPause();
      return;
    }
    if (!hasMod && !event.altKey && key === 'i') {
      event.preventDefault();
      this.setInPointAtPlayhead();
      return;
    }
    if (!hasMod && !event.altKey && key === 'o') {
      event.preventDefault();
      this.setOutPointAtPlayhead();
    }
  }

  formatSize(bytes: number): string {
    return formatBytes(bytes);
  }

  goBack(): void {
    if (this.state.isProcessing()) return;
    this.destroyWaveform();
    navigateToAudioScreen(this.router, 'audio-trimmer', '');
  }

  openReplacePicker(): void {
    if (this.state.isProcessing()) return;
    this.replaceFileInput()?.nativeElement.click();
  }

  onReplaceFileSelected(event: Event): void {
    const inputEl = event.target as HTMLInputElement | null;
    const file = inputEl?.files?.[0];
    if (file) {
      void this.state.loadFile(file);
    }
    if (inputEl) {
      inputEl.value = '';
    }
  }

  onWorkspaceDragOver(event: DragEvent): void {
    if (this.state.isProcessing()) return;
    event.preventDefault();
  }

  onWorkspaceDrop(event: DragEvent): void {
    if (this.state.isProcessing()) return;
    event.preventDefault();
    const files = event.dataTransfer?.files;
    if (files && files.length > 0) {
      void this.state.loadFile(files[0]);
    }
  }

  resetAudio(): void {
    if (this.state.isProcessing()) return;
    this.destroyWaveform();
    this.state.startOver(this.router);
  }

  onPlaySelectionPointerDown(): void {
    this.previewTriggeredByPointer = true;
  }

  private blurPlaySelectionIfPointer(): void {
    if (!this.previewTriggeredByPointer) return;
    this.previewTriggeredByPointer = false;
    const btn = this.playSelectionBtn()?.nativeElement;
    if (btn && typeof document !== 'undefined' && document.activeElement === btn) {
      btn.blur();
    }
  }

  togglePlayPause(): void {
    if (!this.waveSurfer || this.isWaveformLoading() || this.state.isProcessing()) return;
    this.pendingSelectionPreview = false;
    this.isPreviewingSelection.set(false);
    if (this.waveSurfer.isPlaying()) {
      this.waveSurfer.pause();
    } else {
      void this.waveSurfer.play();
    }
  }

  togglePreviewSelection(): void {
    if (!this.waveSurfer || this.isWaveformLoading() || this.state.isProcessing()) return;
    if (this.waveSurfer.isPlaying() && this.isPreviewingSelection()) {
      this.pendingSelectionPreview = false;
      this.isPreviewingSelection.set(false);
      this.isPlaying.set(false);
      this.waveSurfer.pause();
      this.blurPlaySelectionIfPointer();
      return;
    }

    const start = this.state.trimStartSec();
    const end = this.state.trimEndSec();
    if (end <= start) return;

    this.pendingSelectionPreview = true;
    this.waveSurfer.setTime(start);
    this.currentTimeSec.set(start);
    void this.waveSurfer.play().then(
      () => {
        if (this.pendingSelectionPreview && this.waveSurfer?.isPlaying()) {
          this.isPreviewingSelection.set(true);
        }
        this.pendingSelectionPreview = false;
      },
      () => {
        this.pendingSelectionPreview = false;
        this.isPreviewingSelection.set(false);
        this.isPlaying.set(false);
      }
    );
  }

  setInPointAtPlayhead(): void {
    const audio = this.state.loadedAudio();
    if (!audio || this.isWaveformLoading() || this.state.isProcessing()) return;

    const current = this.currentTimeSec();
    const maxStart = Math.max(0, this.state.trimEndSec() - this.limits.minClipDurationSec);
    if (current > maxStart) {
      this.state.trimError.set('Playhead is at or past the end handle; move end point first.');
      return;
    }

    this.state.trimError.set(null);
    this.state.isRingtoneActive.set(false);
    this.state.setTrimRange(current, this.state.trimEndSec(), true, true, true);
    this.syncRegionToState();
  }

  setOutPointAtPlayhead(): void {
    const audio = this.state.loadedAudio();
    if (!audio || this.isWaveformLoading() || this.state.isProcessing()) return;

    const current = this.currentTimeSec();
    const minEnd = Math.min(audio.durationSec, this.state.trimStartSec() + this.limits.minClipDurationSec);
    if (current < minEnd) {
      this.state.trimError.set('Playhead is at or before the start handle; move start point first.');
      return;
    }

    this.state.trimError.set(null);
    this.state.isRingtoneActive.set(false);
    this.state.setTrimRange(this.state.trimStartSec(), current, true, true, true);
    this.syncRegionToState();
  }

  undoTrim(): void {
    if (this.state.undo()) {
      this.syncRegionToState();
    }
  }

  redoTrim(): void {
    if (this.state.redo()) {
      this.syncRegionToState();
    }
  }

  onToggleRingtone(): void {
    this.state.toggleRingtoneMode();
    this.syncRegionToState();
  }

  zoomIn(): void {
    const curr = this.state.zoomPxPerSec();
    const next = ZOOM_STEPS.find((s) => s > curr) ?? this.maxZoomPxPerSec;
    this.setWaveformZoom(next);
  }

  zoomOut(): void {
    const curr = this.state.zoomPxPerSec();
    const prev = [...ZOOM_STEPS].reverse().find((s) => s < curr) ?? 0;
    this.setWaveformZoom(prev);
  }

  resetZoom(): void {
    this.setWaveformZoom(0);
  }

  onZoomSliderChange(raw: string): void {
    const val = Number(raw);
    if (!Number.isFinite(val)) return;
    this.setWaveformZoom(Math.max(0, Math.min(this.maxZoomPxPerSec, Math.round(val))));
  }

  private setWaveformZoom(pxPerSec: number): void {
    this.state.zoomPxPerSec.set(pxPerSec);
    if (this.waveSurfer && !this.isWaveformLoading()) {
      this.waveSurfer.zoom(pxPerSec);
    }
  }

  onTimeInput(side: 'start' | 'end', event: Event): void {
    const inputEl = event.target as HTMLInputElement | null;
    if (!inputEl) return;

    const prev = side === 'start' ? this.state.startInputText() : this.state.endInputText();
    const cursorAtEnd =
      inputEl.selectionStart === null || inputEl.selectionStart >= inputEl.value.length;
    const formatted = autoFormatTrimTimeInput(inputEl.value, prev, cursorAtEnd);

    if (inputEl.value !== formatted) {
      inputEl.value = formatted;
    }

    if (side === 'start') {
      this.state.startInputText.set(formatted);
    } else {
      this.state.endInputText.set(formatted);
    }

    this.evaluateAndApplyInputs(true, null);
  }

  commitTimeInputs(side: 'start' | 'end' | 'both'): void {
    this.evaluateAndApplyInputs(false, side);
  }

  private evaluateAndApplyInputs(
    allowPartial: boolean,
    normalizeSide: 'start' | 'end' | 'both' | null
  ): boolean {
    const audio = this.state.loadedAudio();
    if (!audio) return false;

    const startRes = validateAndParseTimeInput(
      this.state.startInputText(),
      audio.durationSec,
      'Start',
      allowPartial
    );
    const endRes = validateAndParseTimeInput(
      this.state.endInputText(),
      audio.durationSec,
      'End',
      allowPartial
    );

    this.state.startFieldError.set(startRes.status === 'invalid' ? startRes.error : null);
    this.state.endFieldError.set(endRes.status === 'invalid' ? endRes.error : null);

    if (startRes.status !== 'valid' || endRes.status !== 'valid') {
      if (!allowPartial || startRes.status === 'invalid' || endRes.status === 'invalid') {
        this.state.trimError.set(null);
      }
      return false;
    }

    const startSec = startRes.seconds;
    const endSec = endRes.seconds;
    const diffRounded = Math.round((endSec - startSec) * 1000) / 1000;

    if (startSec >= endSec) {
      this.state.trimError.set(this.content.input.startBeforeEndError);
      return false;
    }

    if (diffRounded < this.limits.minClipDurationSec) {
      this.state.trimError.set(
        `Selected clip must be at least ${this.limits.minClipDurationSec.toFixed(2)}s long.`
      );
      return false;
    }

    this.state.trimError.set(null);
    this.state.isRingtoneActive.set(false);
    this.state.setTrimRange(startSec, endSec, false, !allowPartial, false);

    if (normalizeSide === 'start' || normalizeSide === 'both') {
      this.state.startInputText.set(formatTimeMmSsMs(this.state.trimStartSec()));
    }
    if (normalizeSide === 'end' || normalizeSide === 'both') {
      this.state.endInputText.set(formatTimeMmSsMs(this.state.trimEndSec()));
    }

    this.syncRegionToState();
    return true;
  }

  toggleFadeIn(): void {
    if (this.state.isProcessing()) return;
    this.state.fadeInEnabled.update((v) => !v);
    if (this.state.fadeInEnabled()) {
      this.state.fadeInInputText.set(String(this.state.fadeInSec()));
    }
  }

  toggleFadeOut(): void {
    if (this.state.isProcessing()) return;
    this.state.fadeOutEnabled.update((v) => !v);
    if (this.state.fadeOutEnabled()) {
      this.state.fadeOutInputText.set(String(this.state.fadeOutSec()));
    }
  }

  onFadeInputChange(side: 'in' | 'out', raw: string): void {
    const textSig = side === 'in' ? this.state.fadeInInputText : this.state.fadeOutInputText;
    const valSig = side === 'in' ? this.state.fadeInSec : this.state.fadeOutSec;
    textSig.set(raw);
    const val = Number(raw.trim());
    if (raw.trim() && Number.isFinite(val)) {
      const clamped = Math.max(
        this.limits.minFadeSec,
        Math.min(this.limits.maxFadeSec, Math.round(val * 10) / 10)
      );
      valSig.set(clamped);
    }
  }

  commitFadeInput(side: 'in' | 'out'): void {
    const textSig = side === 'in' ? this.state.fadeInInputText : this.state.fadeOutInputText;
    const valSig = side === 'in' ? this.state.fadeInSec : this.state.fadeOutSec;
    const raw = textSig().trim();
    const val = Number(raw);
    if (raw && Number.isFinite(val)) {
      const clamped = Math.max(
        this.limits.minFadeSec,
        Math.min(this.limits.maxFadeSec, Math.round(val * 10) / 10)
      );
      valSig.set(clamped);
      textSig.set(String(clamped));
    } else {
      textSig.set(String(valSig()));
    }
  }

  onGainDbChange(raw: string): void {
    const val = Number(raw);
    if (!Number.isFinite(val)) return;
    const clamped = Math.max(
      this.limits.minGainDb,
      Math.min(this.limits.maxGainDb, Math.round(val))
    );
    this.state.gainDb.set(clamped);
  }

  trimAndExport(): void {
    if (!this.evaluateAndApplyInputs(false, 'both')) {
      return;
    }
    if (this.waveSurfer?.isPlaying()) {
      this.waveSurfer.pause();
    }
    void this.state.trimAndExport(this.router);
  }

  private syncRegionToState(): void {
    if (!this.activeRegion) return;
    const colors = this.readThemeWaveColors();

    this.isSyncingRegion = true;
    try {
      this.activeRegion.setOptions({
        start: this.state.trimStartSec(),
        end: this.state.trimEndSec(),
        color: colors.regionColor,
      });
    } finally {
      this.isSyncingRegion = false;
    }
  }

  private mountWaveform(container: HTMLElement, objectUrl: string): void {
    this.destroyWaveform();
    this.mountedAudioUrl = objectUrl;
    this.isWaveformLoading.set(true);
    this.isPlaying.set(false);
    this.isPreviewingSelection.set(false);
    this.currentTimeSec.set(0);

    const colors = this.readThemeWaveColors();
    const regions = RegionsPlugin.create();
    this.regionsPlugin = regions;

    const ws = WaveSurfer.create({
      container,
      height: 112,
      waveColor: colors.waveColor,
      progressColor: colors.progressColor,
      cursorColor: colors.cursorColor,
      cursorWidth: 2,
      barWidth: 2,
      barGap: 2,
      barRadius: 2,
      normalize: true,
      url: objectUrl,
      plugins: [regions],
    });

    this.waveSurfer = ws;

    ws.on('ready', () => {
      this.isWaveformLoading.set(false);
      regions.clearRegions();

      this.activeRegion = regions.addRegion({
        id: 'trim-region',
        start: this.state.trimStartSec(),
        end: this.state.trimEndSec(),
        color: colors.regionColor,
        drag: false,
        resize: true,
        minLength: this.limits.minClipDurationSec,
      });

      this.attachWaveformDragSelection(ws);

      if (this.state.zoomPxPerSec() > 0) {
        ws.zoom(this.state.zoomPxPerSec());
      }
    });

    ws.on('dblclick', () => {
      const duration = this.state.loadedAudio()?.durationSec ?? ws.getDuration();
      if (duration <= 0 || this.state.isProcessing()) return;
      this.state.trimError.set(null);
      this.state.isRingtoneActive.set(false);
      this.state.setTrimRange(0, duration, true, true, false);
      this.syncRegionToState();
    });

    ws.on('play', () => this.isPlaying.set(true));
    ws.on('pause', () => {
      this.pendingSelectionPreview = false;
      this.isPlaying.set(false);
      this.isPreviewingSelection.set(false);
      this.blurPlaySelectionIfPointer();
    });
    ws.on('finish', () => {
      this.pendingSelectionPreview = false;
      this.isPlaying.set(false);
      this.isPreviewingSelection.set(false);
      this.blurPlaySelectionIfPointer();
    });

    let isStoppingSelection = false;
    const handleProgress = (time: number) => {
      this.currentTimeSec.set(time);
      if (isStoppingSelection) return;
      if (this.isPreviewingSelection() && time >= this.state.trimEndSec() - 0.005) {
        if (this.state.loopSelection()) {
          const start = this.state.trimStartSec();
          if (Math.abs(time - start) > 0.005) {
            isStoppingSelection = true;
            try {
              ws.setTime(start);
              this.currentTimeSec.set(start);
            } finally {
              isStoppingSelection = false;
            }
          }
        } else {
          isStoppingSelection = true;
          this.pendingSelectionPreview = false;
          this.isPreviewingSelection.set(false);
          this.isPlaying.set(false);
          try {
            const end = this.state.trimEndSec();
            ws.pause();
            ws.setTime(end);
            this.currentTimeSec.set(end);
            this.blurPlaySelectionIfPointer();
          } finally {
            isStoppingSelection = false;
          }
        }
      }
    };

    ws.on('audioprocess', handleProgress);
    ws.on('timeupdate', handleProgress);

    ws.on('error', () => {
      this.isWaveformLoading.set(false);
      this.state.errorMessage.set(tKey('audio-trimmer.audioTrimmerInput.couldNotRenderAudioWaveformFor'));
    });

    regions.on('region-update', (region) => {
      if (this.isSyncingRegion || region.id !== 'trim-region') return;
      if (!this.dragStartRange) {
        this.dragStartRange = {
          start: this.state.trimStartSec(),
          end: this.state.trimEndSec(),
        };
      }
      this.state.trimError.set(null);
      this.state.startFieldError.set(null);
      this.state.endFieldError.set(null);
      this.state.isRingtoneActive.set(false);
      this.state.setTrimRange(region.start, region.end, true, false, false);
    });

    regions.on('region-updated', (region) => {
      if (this.isSyncingRegion || region.id !== 'trim-region') return;
      this.state.trimError.set(null);
      this.state.isRingtoneActive.set(false);
      if (this.dragStartRange) {
        this.state.pushManualDragSnapshot(this.dragStartRange);
        this.dragStartRange = null;
      }
      this.state.setTrimRange(region.start, region.end, true, true, true);
      this.syncRegionToState();
    });
  }

  private attachWaveformDragSelection(ws: WaveSurfer): void {
    this.cleanupDragSelect?.();
    const wrapper = ws.getWrapper();
    if (!wrapper) return;

    const timeAtClientX = (clientX: number, duration: number): number => {
      const rect = wrapper.getBoundingClientRect();
      if (rect.width <= 0 || duration <= 0) return 0;
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      return ratio * duration;
    };

    const onPointerDown = (downEvent: PointerEvent) => {
      if (downEvent.button !== 0 || this.isWaveformLoading() || this.state.isProcessing()) {
        return;
      }

      const path = downEvent.composedPath();
      const hitHandle = path.some(
        (node) =>
          node instanceof HTMLElement &&
          (node.getAttribute('part') || '').includes('region-handle')
      );
      if (hitHandle) {
        return;
      }

      const duration = this.state.loadedAudio()?.durationSec ?? ws.getDuration();
      if (duration <= 0) return;

      const pointerId = downEvent.pointerId;
      const downClientX = downEvent.clientX;
      const anchorSec = timeAtClientX(downClientX, duration);
      let isDraggingSelection = false;
      let priorRange: { start: number; end: number } | null = null;

      const onPointerMove = (moveEvent: PointerEvent) => {
        if (moveEvent.pointerId !== pointerId) return;
        const dx = Math.abs(moveEvent.clientX - downClientX);
        if (!isDraggingSelection && dx < 5) return;

        if (!isDraggingSelection) {
          isDraggingSelection = true;
          priorRange = {
            start: this.state.trimStartSec(),
            end: this.state.trimEndSec(),
          };
          this.state.trimError.set(null);
          this.state.startFieldError.set(null);
          this.state.endFieldError.set(null);
          this.state.isRingtoneActive.set(false);
        }

        moveEvent.preventDefault();
        const currSec = timeAtClientX(moveEvent.clientX, duration);
        const minSec = Math.min(anchorSec, currSec);
        const maxSec = Math.max(anchorSec, currSec);
        const clamped = clampTrimRange(
          minSec,
          Math.max(maxSec, minSec + this.limits.minClipDurationSec),
          duration,
          this.limits.minClipDurationSec
        );
        this.state.setTrimRange(clamped.start, clamped.end, true, false, false);
        this.syncRegionToState();
      };

      const finishDrag = (upEvent: PointerEvent) => {
        if (upEvent.pointerId !== pointerId) return;
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', finishDrag);
        window.removeEventListener('pointercancel', finishDrag);

        if (!isDraggingSelection) return;

        // Prevent synthetic click after drag-select from jumping the playhead to drag end
        const suppressClick = (clickEvent: MouseEvent) => {
          clickEvent.stopPropagation();
          clickEvent.preventDefault();
        };
        document.addEventListener('click', suppressClick, { capture: true, once: true });
        setTimeout(() => {
          document.removeEventListener('click', suppressClick, { capture: true });
        }, 40);

        const currSec = timeAtClientX(upEvent.clientX, duration);
        const minSec = Math.min(anchorSec, currSec);
        const maxSec = Math.max(anchorSec, currSec);
        if (priorRange) {
          this.state.pushManualDragSnapshot(priorRange);
        }
        this.state.setTrimRange(
          minSec,
          Math.max(maxSec, minSec + this.limits.minClipDurationSec),
          true,
          true,
          true
        );
        this.syncRegionToState();

        const newStart = this.state.trimStartSec();
        ws.setTime(newStart);
        this.currentTimeSec.set(newStart);
      };

      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', finishDrag);
      window.addEventListener('pointercancel', finishDrag);
    };

    wrapper.addEventListener('pointerdown', onPointerDown);
    this.cleanupDragSelect = () => {
      wrapper.removeEventListener('pointerdown', onPointerDown);
    };
  }

  private destroyWaveform(): void {
    this.cleanupDragSelect?.();
    this.cleanupDragSelect = null;
    this.activeRegion = null;
    this.regionsPlugin = null;
    this.mountedAudioUrl = null;
    this.dragStartRange = null;
    if (this.waveSurfer) {
      this.waveSurfer.destroy();
      this.waveSurfer = null;
    }
  }

  private readThemeWaveColors(): {
    waveColor: string;
    progressColor: string;
    cursorColor: string;
    regionColor: string;
  } {
    const isDark =
      typeof document !== 'undefined' &&
      (document.documentElement.getAttribute('data-theme') === 'dark' ||
        this.themeService.effectiveTheme() === 'dark');

    if (typeof window === 'undefined') {
      return {
        waveColor: '#7D8796',
        progressColor: '#3B82F6',
        cursorColor: '#60A5FA',
        regionColor: 'rgba(59, 130, 246, 0.18)',
      };
    }

    const target = document.querySelector('.ts-root') || document.documentElement;
    const styles = getComputedStyle(target);
    const waveColor = styles.getPropertyValue('--text-3').trim() || '#7D8796';
    const progressColor = styles.getPropertyValue('--accent').trim() || '#2563EB';
    const cursorColor = styles.getPropertyValue('--accent-strong').trim() || progressColor;
    const regionColor = isDark ? 'rgba(59, 130, 246, 0.2)' : 'rgba(37, 99, 235, 0.14)';
    return { waveColor, progressColor, cursorColor, regionColor };
  }
}
