// apps/tool-audio-converter/src/pages/audio-converter-input.component.ts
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
  FileTransferService,
  HlmButton,
  ToastService,
  ToolI18nService,
  TsIconComponent,
  TsProgressBarComponent,
  TsTooltipDirective,
} from '@acklet/tool-shell';
import { formatBytes } from '@acklet/shared';
import {
  AUDIO_LIMITS,
  AUDIO_LOSSLESS_BIT_DEPTHS,
  AUDIO_LOSSLESS_SAMPLE_RATES,
  AUDIO_LOSSY_BITRATES,
  AUDIO_OUTPUT_FORMATS,
  AUDIO_WORKSPACE_SHARED_STYLES,
  AckletAudioPlayerComponent,
  AudioFileStoreService,
  AudioFormatSelectorComponent,
  AudioOutputFormatId,
  formatTimeMmSsMs,
  getAudioFormatMeta,
  navigateToAudioScreen,
} from '@acklet/audio';
import { AUDIO_CONVERTER_CONTENT } from '../config/audio-converter.content';
import {
  AudioConverterQueueItem,
  AudioConverterStateService,
} from '../services/audio-converter-state.service';

import { TranslocoPipe } from '@jsverse/transloco';
@Component({
  selector: 'app-audio-converter-input',
  standalone: true,
  imports: [
    CommonModule,
    HlmButton,
    TsIconComponent,
    TsProgressBarComponent,
    TsTooltipDirective,
    AckletAudioPlayerComponent,
    AudioFormatSelectorComponent, TranslocoPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <input
      #replaceFileInput
      type="file"
      [accept]="limits.acceptedFormatsAttr"
      [multiple]="state.queue().length > 1"
      class="aw-hidden-input"
      (change)="onReplaceFilesSelected($event)"
      aria-hidden="true"
      tabindex="-1"
    />

    <input
      #addFilesInput
      type="file"
      multiple [accept]="limits.acceptedFormatsAttr"
      class="aw-hidden-input"
      (change)="onAddFilesSelected($event)"
      aria-hidden="true"
      tabindex="-1"
    />

    <input
      #replaceBatchItemInput
      type="file"
      [accept]="limits.acceptedFormatsAttr"
      class="aw-hidden-input"
      (change)="onReplaceBatchItemSelected($event)"
      aria-hidden="true"
      tabindex="-1"
    />

    @if (state.queue().length > 0) {
      <div
        class="ac-working-layout"
        [class.is-batch]="state.queue().length > 1"
        (dragover)="onWorkspaceDragOver($event)"
        (drop)="onWorkspaceDrop($event)"
      >
        <!-- Left Stage: Single File or Batch Queue -->
        <main class="aw-card ac-stage-card" [attr.aria-label]="'audio-converter.audioConverterInput.audioFileQueueAria' | transloco">
          <div class="aw-top-nav">
            <div class="ac-bar-left">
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
              <span class="ac-stage-heading">
                {{
                  state.queue().length > 1 ? content.input.batchStageHeading + ' (' + state.queue().length + ')' : content.input.stageHeading
                }}
              </span>
            </div>

            <div class="aw-header-actions">
              <button
                type="button"
                hlmBtn variant="outline"
                size="sm"
                class="aw-secondary-btn"
                [disabled]="state.isProcessing() || state.queue().length >= limits.maxBatchFiles"
                (click)="openAddFilesPicker()"
              >
                <ts-icon name="plus" [size]="15" />
                <span>{{ content.input.addFilesLabel }}</span>
              </button>

              @if (state.queue().length === 1) {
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
              }

              <button
                type="button"
                hlmBtn variant="outline"
                size="sm"
                class="aw-danger-outline-btn"
                [disabled]="state.isProcessing()"
                (click)="resetFiles()"
              >
                <ts-icon name="rotate-ccw" [size]="15" />
                <span>{{ content.input.resetLabel }}</span>
              </button>
            </div>
          </div>

          @if (state.queue().length === 1) {
            @let audio = state.queue()[0];
            <div class="ac-file-card">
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
                      <span class="aw-meta-dot" aria-hidden="true">{{ 'audio-converter.audioConverterInput.middot' | transloco }}</span>
                      <span class="font-mono">{{ formatDuration(audio.durationSec) }}</span>
                    </div>
                  </div>
                </div>

                <span class="ac-ready-pill">{{ content.input.readyLabel }}</span>
              </div>

              <div class="ac-audio-preview-wrap">
                <acklet-audio-player
                  [src]="audio.previewObjectUrl ?? audio.objectUrl"
                  [durationHintSec]="audio.durationSec"
                  [ariaLabel]="'audio-converter.audioConverterInput.sourceAudioPreviewAria' | transloco"
                />
              </div>
            </div>
          } @else {
            <div class="ac-batch-list" role="list" [attr.aria-label]="'audio-converter.audioConverterInput.queuedAudioFilesAria' | transloco">
              @for (item of state.queue(); track item.id; let i = $index) {
                <div class="ac-batch-row" role="listitem">
                  <div class="ac-batch-row-top">
                    <div class="ac-batch-index font-mono">{{ i + 1 }}</div>
                    <div class="aw-file-meta">
                      <span class="ac-batch-name">{{ item.file.name }}</span>
                      <div class="aw-file-stats">
                        <span class="aw-format-badge font-mono">{{ item.extension | uppercase }}</span>
                        <span class="font-mono">{{ formatSize(item.file.size) }}</span>
                        <span class="aw-meta-dot" aria-hidden="true">{{ 'audio-converter.audioConverterInput.middot' | transloco }}</span>
                        <span class="font-mono">{{ formatDuration(item.durationSec) }}</span>
                        <span class="ac-target-summary-pill font-mono">{{ describeTrackTarget(item) }}</span>
                      </div>
                    </div>
                    <div class="ac-row-actions">
                      <button
                        type="button"
                        class="ac-move-item-btn"
                        [disabled]="state.isProcessing() || i === 0"
                        (click)="state.moveBatchItem(i, i - 1)"
                        [tsTooltip]="'audio-converter.audioConverterInput.moveUp' | transloco"
                        [attr.aria-label]="'Move ' + item.file.name + ' up'"
                      >
                        <ts-icon name="arrow-up" [size]="14" />
                      </button>
                      <button
                        type="button"
                        class="ac-move-item-btn"
                        [disabled]="state.isProcessing() || i === state.queue().length - 1"
                        (click)="state.moveBatchItem(i, i + 1)"
                        [tsTooltip]="'audio-converter.audioConverterInput.moveDown' | transloco"
                        [attr.aria-label]="'Move ' + item.file.name + ' down'"
                      >
                        <ts-icon name="arrow-down" [size]="14" />
                      </button>
                      <button
                        type="button"
                        class="ac-replace-item-btn"
                        [disabled]="state.isProcessing()"
                        (click)="openReplaceBatchItemPicker(i)"
                        [tsTooltip]="'audio-converter.audioConverterInput.replaceFile' | transloco"
                        [attr.aria-label]="'Replace ' + item.file.name"
                      >
                        <ts-icon name="refresh-cw" [size]="14" />
                      </button>
                      <button
                        type="button"
                        class="ac-remove-item-btn"
                        [disabled]="state.isProcessing()"
                        (click)="removeItem(i)"
                        [tsTooltip]="'audio-converter.audioConverterInput.removeFile' | transloco"
                        [attr.aria-label]="'Remove ' + item.file.name"
                      >
                        <ts-icon name="x" [size]="14" />
                      </button>
                    </div>
                  </div>
                  <div class="ac-batch-player-wrap">
                    <acklet-audio-player
                      [src]="item.previewObjectUrl ?? item.objectUrl"
                      [durationHintSec]="item.durationSec"
                      [ariaLabel]="'Preview ' + item.file.name"
                    />
                  </div>
                </div>
              }
            </div>
          }
        </main>

        <!-- Right Sidebar: Conversion Settings & Convert CTA -->
        <aside class="aw-card ac-settings-sidebar" [attr.aria-label]="'audio-converter.audioConverterInput.conversionSettingsAria' | transloco">
          <div class="ac-sidebar-header">
            <ts-icon name="sliders-horizontal" [size]="16" />
            <h3 class="ac-sidebar-title">{{ content.input.settingsHeading }}</h3>
          </div>

          @if (state.queue().length === 1) {
            <!-- Single-file Conversion Settings -->
            <acklet-audio-format-selector
              [stacked]="true"
              [format]="state.outputFormat()"
              [bitrateKbps]="state.bitrateKbps()"
              [bitDepth]="state.bitDepth()"
              [sampleRateHz]="state.sampleRateHz()"
              [showKeepOriginalBitrate]="state.hasSameLossySource()"
              [keepOriginalBitrate]="state.keepOriginalBitrate()"
              [sourceBitrateHint]="state.sourceBitrateHint()"
              [disabled]="state.isProcessing()"
              (formatChange)="state.applySettingsToAll({ outputFormat: $event })"
              (bitrateChange)="state.applySettingsToAll({ bitrateKbps: $event, keepOriginalBitrate: false })"
              (bitDepthChange)="state.applySettingsToAll({ bitDepth: $event })"
              (sampleRateChange)="state.applySettingsToAll({ sampleRateHz: $event })"
              (keepOriginalBitrateChange)="state.applySettingsToAll({ keepOriginalBitrate: $event })"
            />

            <div class="ac-options-box">
              <div class="ac-option-row">
                <span class="ac-option-label" id="ac-channel-label">{{ content.input.channelLabel }}</span>
                <div class="ac-segment-group" role="radiogroup" aria-labelledby="ac-channel-label">
                  <button
                    type="button"
                    role="radio"
                    class="ac-segment-pill"
                    [class.is-active]="state.channelMode() === 'stereo'"
                    [attr.aria-checked]="state.channelMode() === 'stereo'"
                    [disabled]="state.isProcessing()"
                    (click)="state.applySettingsToAll({ channelMode: 'stereo' })"
                  >
                    {{ content.input.stereoLabel }}
                  </button>
                  <button
                    type="button"
                    role="radio"
                    class="ac-segment-pill"
                    [class.is-active]="state.channelMode() === 'mono'"
                    [attr.aria-checked]="state.channelMode() === 'mono'"
                    [disabled]="state.isProcessing()"
                    (click)="state.applySettingsToAll({ channelMode: 'mono' })"
                  >
                    {{ content.input.monoLabel }}
                  </button>
                </div>
              </div>

              <label class="ac-checkbox-row">
                <input
                  type="checkbox"
                  class="ac-checkbox"
                  [checked]="state.keepMetadata()"
                  [disabled]="state.isProcessing()"
                  (change)="onGlobalMetadataToggle($event)"
                />
                <span>{{ content.input.keepMetadataLabel }}</span>
              </label>

              <div class="ac-estimate-row">
                <span class="ac-estimate-label">{{ content.input.estimatedSizeLabel }}</span>
                <span class="ac-estimate-value font-mono">
                  {{ formatSize(state.estimatedSizeBytes()) }}
                </span>
              </div>

              @if (singleMonoCapNote(); as monoNote) {
                <p class="ac-inline-hint" role="note">{{ monoNote }}</p>
              }

              @if (state.hasSameLossySource()) {
                <p class="ac-warning-note" role="note">
                  <ts-icon name="alert-triangle" [size]="14" class="ac-warning-icon" />
                  <span>{{ content.input.sameLossyWarning }}</span>
                </p>
              }
            </div>
          } @else {
            <!-- Multi-file Batch: Scrollable Apply to all + CONVERT EACH FILE with pinned Convert CTA -->
            <div class="ac-batch-scroll-body" (scroll)="closeAnyDropdown()">
              <!-- Apply to all banner -->
              <div class="ac-apply-all-card">
                <div class="ac-apply-all-head">
                  <span class="ac-apply-all-title">
                    {{
                      state.sharedSourceExtension()
                        ? (content.input.applyToAllLabel + ' (' + (state.sharedSourceExtension() | uppercase) + ')')
                        : (content.input.applyToAllLabel + ' ' + content.input.applyToAllFilesSuffix)
                    }}
                  </span>
                </div>

                <!-- Master Format Dropdown -->
                <div class="ac-dropdown-wrap" (click)="$event.stopPropagation()">
                  <button
                    type="button"
                    class="ac-dropdown-trigger"
                    [class.is-open]="openDropdownId() === 'apply-all'"
                    [disabled]="state.isProcessing()"
                    (click)="toggleDropdown('apply-all', $event)"
                    aria-haspopup="listbox"
                    [attr.aria-expanded]="openDropdownId() === 'apply-all'"
                  >
                    <span class="ac-trigger-text">{{ formatLabel(state.outputFormat()) }}</span>
                    <ts-icon
                      name="chevron-down"
                      [size]="14"
                      class="ac-trigger-chevron"
                      [class.is-rotated]="openDropdownId() === 'apply-all'"
                    />
                  </button>

                  @if (openDropdownId() === 'apply-all') {
                    <div
                      class="ac-dropdown-panel"
                      [class.is-upward]="dropdownPlacement().upward"
                      [style.top.px]="dropdownPlacement().top"
                      [style.left.px]="dropdownPlacement().left"
                      [style.width.px]="dropdownPlacement().width"
                      role="listbox"
                      [attr.aria-label]="'audio-converter.audioConverterInput.applyOutputFormatToAllFiles' | transloco"
                    >
                      @for (fmt of converterFormats; track fmt.id) {
                        <button
                          type="button"
                          role="option"
                          class="ac-dropdown-item"
                          [class.is-selected]="state.outputFormat() === fmt.id"
                          (click)="selectApplyAllFormat(fmt.id)"
                        >
                          <span>{{ fmt.label }} (.{{ fmt.extension }})</span>
                          <span class="ac-item-kind-badge font-mono">
                            {{ fmt.kind === 'lossy' ? 'Lossy' : 'Lossless' }}
                          </span>
                        </button>
                      }
                    </div>
                  }
                </div>

                <!-- Quick global Quality / Bitrate / Channels / Metadata for all -->
                <div class="ac-apply-all-controls">
                  @if (isGlobalLossy()) {
                    <div class="ac-mini-pill-row">
                      @if (state.hasSameLossySource()) {
                        <button
                          type="button"
                          class="ac-mini-pill"
                          [class.is-active]="state.keepOriginalBitrate()"
                          [disabled]="state.isProcessing()"
                          (click)="state.applySettingsToAll({ keepOriginalBitrate: true })"
                        >
                          {{ 'common.formats.original' | transloco }}
                        </button>
                      }
                      @for (kbps of lossyBitrates; track kbps) {
                        <button
                          type="button"
                          class="ac-mini-pill font-mono"
                          [class.is-active]="!(state.hasSameLossySource() && state.keepOriginalBitrate()) && state.bitrateKbps() === kbps"
                          [disabled]="state.isProcessing()"
                          (click)="state.applySettingsToAll({ bitrateKbps: kbps, keepOriginalBitrate: false })"
                        >
                          {{ kbps }}k
                        </button>
                      }
                    </div>
                  } @else {
                    <div class="ac-mini-pill-row">
                      @for (depth of losslessBitDepths; track depth) {
                        <button
                          type="button"
                          class="ac-mini-pill font-mono"
                          [class.is-active]="state.bitDepth() === depth"
                          [disabled]="state.isProcessing()"
                          (click)="state.applySettingsToAll({ bitDepth: depth })"
                        >
                          {{ depth }}-bit
                        </button>
                      }
                      @for (sr of losslessSampleRates; track sr.value) {
                        <button
                          type="button"
                          class="ac-mini-pill font-mono"
                          [class.is-active]="state.sampleRateHz() === sr.value"
                          [disabled]="state.isProcessing()"
                          (click)="state.applySettingsToAll({ sampleRateHz: sr.value })"
                        >
                          {{ sr.value === 48000 ? '48k' : '44.1k' }}
                        </button>
                      }
                    </div>
                  }

                  <div class="ac-mini-split-row">
                    <div class="ac-mini-pill-row">
                      <button
                        type="button"
                        class="ac-mini-pill"
                        [class.is-active]="state.channelMode() === 'stereo'"
                        [disabled]="state.isProcessing()"
                        (click)="state.applySettingsToAll({ channelMode: 'stereo' })"
                      >
                        {{ 'audio-converter.audioConverterInput.stereo' | transloco }}
                      </button>
                      <button
                        type="button"
                        class="ac-mini-pill"
                        [class.is-active]="state.channelMode() === 'mono'"
                        [disabled]="state.isProcessing()"
                        (click)="state.applySettingsToAll({ channelMode: 'mono' })"
                      >
                        {{ 'audio-converter.audioConverterInput.mono' | transloco }}
                      </button>
                    </div>

                    <button
                      type="button"
                      class="ac-mini-pill"
                      [class.is-active]="state.keepMetadata()"
                      [disabled]="state.isProcessing()"
                      (click)="state.applySettingsToAll({ keepMetadata: !state.keepMetadata() })"
                    >
                      {{ state.keepMetadata() ? 'Keep meta' : 'Strip meta' }}
                    </button>
                  </div>

                  @if (globalMonoCapNote(); as monoNote) {
                    <p class="ac-inline-hint" role="note">{{ monoNote }}</p>
                  }
                </div>
              </div>

              <!-- CONVERT EACH FILE Section (One customizable card per file) -->
              <div class="ac-each-section">
                <span class="ac-section-label">{{ content.input.convertEachFileLabel }}</span>

                <div class="ac-file-targets-list" role="list" [attr.aria-label]="'audio-converter.audioConverterInput.perFileConversionSettingsAria' | transloco">
                  @for (item of state.queue(); track item.id) {
                    <div
                      class="ac-file-target-card"
                      [class.has-open-dropdown]="openDropdownId() === item.id"
                      role="listitem"
                    >
                      <div class="ac-ft-header">
                        <div class="ac-ft-name-wrap">
                          <ts-icon name="music" [size]="13" class="ac-ft-icon" />
                          <span class="ac-ft-name" [tsTooltip]="item.file.name">{{ item.file.name }}</span>
                        </div>
                        <span class="ac-ft-src-pill font-mono">{{ item.extension | uppercase }}</span>
                      </div>

                      <!-- Per-file Convert To Dropdown -->
                      <div class="ac-ft-convert-row">
                        <span class="ac-ft-label">{{ content.input.convertToLabel }}</span>
                        <div class="ac-dropdown-wrap ac-ft-dropdown" (click)="$event.stopPropagation()">
                          <button
                            type="button"
                            class="ac-dropdown-trigger"
                            [class.is-open]="openDropdownId() === item.id"
                            [disabled]="state.isProcessing()"
                            (click)="toggleDropdown(item.id, $event)"
                            aria-haspopup="listbox"
                            [attr.aria-expanded]="openDropdownId() === item.id"
                          >
                            <span class="ac-trigger-text">{{ formatLabel(item.settings.outputFormat) }}</span>
                            <ts-icon
                              name="chevron-down"
                              [size]="14"
                              class="ac-trigger-chevron"
                              [class.is-rotated]="openDropdownId() === item.id"
                            />
                          </button>

                          @if (openDropdownId() === item.id) {
                            <div
                              class="ac-dropdown-panel"
                              [class.is-upward]="dropdownPlacement().upward"
                              [style.top.px]="dropdownPlacement().top"
                              [style.left.px]="dropdownPlacement().left"
                              [style.width.px]="dropdownPlacement().width"
                              role="listbox"
                              [attr.aria-label]="'Output format for ' + item.file.name"
                            >
                              @for (fmt of converterFormats; track fmt.id) {
                                <button
                                  type="button"
                                  role="option"
                                  class="ac-dropdown-item"
                                  [class.is-selected]="item.settings.outputFormat === fmt.id"
                                  (click)="selectTrackFormat(item.id, fmt.id)"
                                >
                                  <span>{{ fmt.label }} (.{{ fmt.extension }})</span>
                                  <span class="ac-item-kind-badge font-mono">
                                    {{ fmt.kind === 'lossy' ? 'Lossy' : 'Lossless' }}
                                  </span>
                                </button>
                              }
                            </div>
                          }
                        </div>
                      </div>

                      <!-- Per-file Bitrate / Depth / Sample Rate / Channel / Metadata -->
                      <div class="ac-ft-params">
                        @if (isTrackLossy(item)) {
                          <div class="ac-mini-pill-row">
                            @if (state.isTrackSameLossyFormat(item)) {
                              <button
                                type="button"
                                class="ac-mini-pill"
                                [class.is-active]="item.settings.keepOriginalBitrate"
                                [disabled]="state.isProcessing()"
                                (click)="state.updateTrackSettings(item.id, { keepOriginalBitrate: true })"
                              >
                                {{ 'audio-converter.audioConverterInput.origK' | transloco : { v0: (state.getTrackSourceBitrateKbps(item)) } }}
                              </button>
                            }
                            @for (kbps of lossyBitrates; track kbps) {
                              <button
                                type="button"
                                class="ac-mini-pill font-mono"
                                [class.is-active]="!(state.isTrackSameLossyFormat(item) && item.settings.keepOriginalBitrate) && item.settings.bitrateKbps === kbps"
                                [disabled]="state.isProcessing()"
                                (click)="state.updateTrackSettings(item.id, { bitrateKbps: kbps, keepOriginalBitrate: false })"
                              >
                                {{ kbps }}k
                              </button>
                            }
                          </div>
                        } @else {
                          <div class="ac-mini-pill-row">
                            @for (depth of losslessBitDepths; track depth) {
                              <button
                                type="button"
                                class="ac-mini-pill font-mono"
                                [class.is-active]="item.settings.bitDepth === depth"
                                [disabled]="state.isProcessing()"
                                (click)="state.updateTrackSettings(item.id, { bitDepth: depth })"
                              >
                                {{ depth }}-bit
                              </button>
                            }
                            @for (sr of losslessSampleRates; track sr.value) {
                              <button
                                type="button"
                                class="ac-mini-pill font-mono"
                                [class.is-active]="item.settings.sampleRateHz === sr.value"
                                [disabled]="state.isProcessing()"
                                (click)="state.updateTrackSettings(item.id, { sampleRateHz: sr.value })"
                              >
                                {{ sr.value === 48000 ? '48k' : '44.1k' }}
                              </button>
                            }
                          </div>
                        }

                        <div class="ac-mini-split-row">
                          <div class="ac-mini-pill-row">
                            <button
                              type="button"
                              class="ac-mini-pill"
                              [class.is-active]="item.settings.channelMode === 'stereo'"
                              [disabled]="state.isProcessing()"
                              (click)="state.updateTrackSettings(item.id, { channelMode: 'stereo' })"
                            >
                              {{ 'audio-converter.audioConverterInput.stereo' | transloco }}
                            </button>
                            <button
                              type="button"
                              class="ac-mini-pill"
                              [class.is-active]="item.settings.channelMode === 'mono'"
                              [disabled]="state.isProcessing()"
                              (click)="state.updateTrackSettings(item.id, { channelMode: 'mono' })"
                            >
                              {{ 'audio-converter.audioConverterInput.mono' | transloco }}
                            </button>
                          </div>

                          <button
                            type="button"
                            class="ac-mini-pill"
                            [class.is-active]="item.settings.keepMetadata"
                            [disabled]="state.isProcessing()"
                            (click)="state.updateTrackSettings(item.id, { keepMetadata: !item.settings.keepMetadata })"
                          >
                            {{ item.settings.keepMetadata ? 'Keep meta' : 'No meta' }}
                          </button>

                          <span class="ac-ft-est font-mono">
                            {{ formatSize(state.estimateItemOutputSizeBytes(item)) }}
                          </span>
                        </div>

                        @if (trackMonoCapNote(item); as trackMonoNote) {
                          <p class="ac-inline-hint" role="note">{{ trackMonoNote }}</p>
                        }

                        @if (state.isTrackSameLossyFormat(item)) {
                          <p class="ac-warning-note is-compact" role="note">
                            <ts-icon name="alert-triangle" [size]="13" class="ac-warning-icon" />
                            <span>{{ content.input.sameLossyWarning }}</span>
                          </p>
                        }
                      </div>
                    </div>
                  }
                </div>
              </div>
            </div>

              <div class="ac-sidebar-footer">
                <div class="ac-estimate-footer">
                  <span class="ac-estimate-label">{{ content.input.estimatedSizeLabel }}</span>
                  <span class="ac-estimate-value font-mono">
                    {{ formatSize(state.estimatedSizeBytes()) }}
                  </span>
                </div>

                @if (state.isProcessing()) {
                  <div class="aw-progress-row">
                    <div class="aw-progress-bar-wrap">
                      <ts-progress-bar
                        [value]="state.progressPercent()"
                        [label]="state.progressLabel()"
                        [ariaLabel]="'audio-converter.audioConverterInput.audioConversionProgressAria' | transloco"
                      />
                    </div>
                    <button
                      type="button"
                      hlmBtn variant="outline"
                      size="sm"
                      class="aw-danger-outline-btn aw-cancel-btn"
                      (click)="state.cancelProcessing()"
                      [attr.aria-label]="'audio-converter.audioConverterInput.cancelAudioConversionAria' | transloco"
                    >
                      <ts-icon name="x" [size]="14" />
                      <span>{{ 'common.actions.cancel' | transloco }}</span>
                    </button>
                  </div>
                } @else {
                  <button
                    type="button"
                    hlmBtn class="aw-primary-cta ac-full-cta"
                    (click)="convert()"
                  >
                    <ts-icon name="arrow-left-right" [size]="16" />
                    <span>{{ ctaLabel() }}</span>
                  </button>
                }
              </div>
            }

            @if (state.queue().length === 1) {
              @if (state.isProcessing()) {
                <div class="aw-progress-row">
                  <div class="aw-progress-bar-wrap">
                    <ts-progress-bar
                      [value]="state.progressPercent()"
                      [label]="state.progressLabel()"
                      [ariaLabel]="'audio-converter.audioConverterInput.audioConversionProgressAria' | transloco"
                    />
                  </div>
                  <button
                    type="button"
                    hlmBtn variant="outline"
                    size="sm"
                    class="aw-danger-outline-btn aw-cancel-btn"
                    (click)="state.cancelProcessing()"
                    [attr.aria-label]="'audio-converter.audioConverterInput.cancelAudioConversionAria' | transloco"
                  >
                    <ts-icon name="x" [size]="14" />
                    <span>{{ 'common.actions.cancel' | transloco }}</span>
                  </button>
                </div>
              } @else {
                <button
                  type="button"
                  hlmBtn class="aw-primary-cta ac-full-cta"
                  (click)="convert()"
                >
                  <ts-icon name="arrow-left-right" [size]="16" />
                  <span>{{ ctaLabel() }}</span>
                </button>
              }
            }
        </aside>
      </div>
    }
  `,
  styles: [
    AUDIO_WORKSPACE_SHARED_STYLES,
    `
      .ac-working-layout {
        display: grid;
        grid-template-columns: minmax(0, 1fr) 370px;
        gap: 20px;
        align-items: start;
        width: 100%;
        max-width: 1020px;
        margin: 0 auto;
      }

      .ac-working-layout.is-batch {
        grid-template-columns: minmax(0, 1fr) 410px;
        max-width: 1080px;
      }

      .ac-stage-card {
        max-width: none;
        margin: 0;
      }

      .ac-bar-left {
        display: flex;
        align-items: center;
        gap: 10px;
      }

      .ac-stage-heading {
        font-size: 14px;
        font-weight: 700;
        color: var(--text);
      }

      .ac-file-card {
        display: flex;
        flex-direction: column;
        gap: 14px;
        padding: 16px;
        border-radius: var(--ts-radius-inner, 14px);
        background: var(--at-inset-bg);
        border: 1px solid var(--at-inset-border);
      }

      .ac-ready-pill {
        display: inline-flex;
        align-items: center;
        padding: 2px 9px;
        border-radius: 9999px;
        background: var(--success-soft);
        border: 1px solid var(--success-border);
        color: var(--success);
        font-size: 11.5px;
        font-weight: 600;
      }

      .ac-audio-preview-wrap {
        width: 100%;
      }

      .ac-batch-list {
        display: flex;
        flex-direction: column;
        gap: 10px;
        max-height: calc(100vh - 205px);
        overflow-y: auto;
        padding-right: 2px;
      }

      .ac-batch-row {
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding: 10px 12px;
        border-radius: var(--ts-radius-inner, 14px);
        background: var(--at-inset-bg);
        border: 1px solid var(--at-inset-border);
      }

      .ac-batch-row-top {
        display: grid;
        grid-template-columns: 28px minmax(0, 1fr) auto;
        align-items: center;
        gap: 10px;
      }

      .ac-batch-player-wrap {
        width: 100%;
      }

      .ac-batch-index {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 24px;
        height: 24px;
        border-radius: 9999px;
        background: var(--accent-soft);
        color: var(--accent);
        font-size: 11.5px;
        font-weight: 700;
      }

      .ac-batch-name {
        font-size: 13.5px;
        font-weight: 600;
        color: var(--text);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .ac-target-summary-pill {
        display: inline-flex;
        align-items: center;
        padding: 1px 7px;
        border-radius: 6px;
        background: var(--accent-soft);
        border: 1px solid var(--accent-border);
        color: var(--accent-strong);
        font-size: 10.5px;
        font-weight: 600;
      }

      .ac-row-actions {
        display: inline-flex;
        align-items: center;
        gap: 4px;
      }

      .ac-move-item-btn,
      .ac-replace-item-btn,
      .ac-remove-item-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 28px;
        height: 28px;
        border-radius: 8px;
        border: 1px solid transparent;
        background: transparent;
        color: var(--text-muted);
        cursor: pointer;
        transition: background-color 140ms ease, color 140ms ease, border-color 140ms ease;
      }

      .ac-move-item-btn:disabled,
      .ac-replace-item-btn:disabled,
      .ac-remove-item-btn:disabled {
        opacity: 0.35;
        cursor: not-allowed;
      }

      .ac-move-item-btn:hover:not(:disabled),
      .ac-replace-item-btn:hover:not(:disabled) {
        background: var(--accent-soft);
        border-color: var(--accent-border);
        color: var(--accent-strong);
      }

      .ac-remove-item-btn:hover:not(:disabled) {
        background: var(--danger-soft, rgba(239, 68, 68, 0.1));
        border-color: var(--danger-border, rgba(239, 68, 68, 0.35));
        color: var(--danger, #ef4444);
      }

      .ac-settings-sidebar {
        max-width: none;
        margin: 0;
        position: sticky;
        top: 16px;
      }

      .ac-working-layout.is-batch .ac-settings-sidebar {
        height: calc(100vh - 104px);
        max-height: calc(100vh - 104px);
        display: flex;
        flex-direction: column;
        overflow: hidden;
        padding: 18px;
      }

      .ac-sidebar-header {
        display: flex;
        align-items: center;
        gap: 8px;
        color: var(--text);
        flex-shrink: 0;
      }

      .ac-sidebar-title {
        margin: 0;
        font-size: 14.5px;
        font-weight: 700;
      }

      .ac-options-box {
        display: flex;
        flex-direction: column;
        gap: 10px;
        padding: 12px 14px;
        border-radius: var(--ts-radius-inner, 14px);
        background: var(--at-inset-bg);
        border: 1px solid var(--at-inset-border);
      }

      .ac-option-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }

      .ac-option-label {
        font-size: 12px;
        font-weight: 600;
        color: var(--text-muted);
      }

      .ac-segment-group {
        display: inline-flex;
        gap: 4px;
        padding: 2px;
        border-radius: 9px;
        background: var(--at-pill-bg);
        border: 1px solid var(--at-pill-border);
      }

      .ac-segment-pill {
        appearance: none;
        border: none;
        background: transparent;
        color: var(--text-soft);
        padding: 4px 10px;
        border-radius: 7px;
        font-family: inherit;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
        transition: background-color 140ms ease, color 140ms ease;
      }

      .ac-segment-pill.is-active {
        background: var(--accent);
        color: #ffffff;
      }

      .ac-checkbox-row {
        display: flex;
        align-items: center;
        gap: 8px;
        font-size: 12.5px;
        font-weight: 500;
        color: var(--text-soft);
        cursor: pointer;
        user-select: none;
      }

      .ac-checkbox {
        width: 15px;
        height: 15px;
        accent-color: var(--accent);
        cursor: pointer;
      }

      .ac-estimate-row,
      .ac-estimate-footer {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding-top: 8px;
        border-top: 1px solid var(--border);
        font-size: 12px;
      }

      .ac-estimate-label {
        color: var(--text-muted);
        font-weight: 500;
      }

      .ac-estimate-value {
        color: var(--text);
        font-weight: 700;
      }

      .ac-inline-hint {
        margin: 0;
        font-size: 11.5px;
        line-height: 1.4;
        color: var(--text-2);
      }

      .ac-warning-note {
        margin: 0;
        display: flex;
        align-items: flex-start;
        gap: 7px;
        padding: 8px 10px;
        border-radius: 10px;
        background: var(--warning-soft);
        border: 1px solid var(--warning-border);
        color: var(--warning);
        font-size: 12px;
        line-height: 1.4;
        font-weight: 500;
      }

      .ac-warning-note.is-compact {
        padding: 6px 8px;
        font-size: 11px;
        border-radius: 8px;
      }

      .ac-warning-icon {
        flex-shrink: 0;
        margin-top: 1px;
      }

      /* Batch Sidebar: Scrollable Apply to All + CONVERT EACH FILE with Pinned Footer */
      .ac-batch-scroll-body {
        display: flex;
        flex-direction: column;
        gap: 12px;
        flex: 1;
        min-height: 0;
        overflow-y: auto;
        padding-right: 2px;
      }

      .ac-sidebar-footer {
        display: flex;
        flex-direction: column;
        gap: 10px;
        flex-shrink: 0;
        padding-top: 4px;
      }

      .ac-apply-all-card {
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding: 10px 12px;
        border-radius: 10px;
        background: color-mix(in srgb, var(--accent-soft) 52%, transparent);
        border: 1px dashed var(--accent-border);
      }

      .ac-apply-all-title {
        font-size: 11px;
        font-weight: 700;
        color: var(--accent-strong);
      }

      .ac-apply-all-controls {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }

      .ac-each-section {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .ac-section-label {
        font-size: 11px;
        font-weight: 700;
        letter-spacing: 0.04em;
        color: var(--text-muted);
      }

      .ac-file-targets-list {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .ac-file-target-card {
        position: relative;
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding: 10px 12px;
        border-radius: 12px;
        background: var(--at-inset-bg);
        border: 1px solid var(--at-inset-border);
      }

      .ac-file-target-card.has-open-dropdown {
        z-index: 25;
      }

      .ac-ft-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }

      .ac-ft-name-wrap {
        display: flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
        flex: 1;
      }

      .ac-ft-icon {
        color: var(--accent);
        flex-shrink: 0;
      }

      .ac-ft-name {
        font-size: 12.5px;
        font-weight: 600;
        color: var(--text);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .ac-ft-src-pill {
        padding: 1px 6px;
        border-radius: 5px;
        border: 1px solid var(--border);
        background: var(--ts-surface-raised, #FFFFFF);
        color: var(--text-muted);
        font-size: 10px;
        font-weight: 700;
        flex-shrink: 0;
      }

      :host-context([data-theme="dark"]) .ac-ft-src-pill,
      [data-theme="dark"] .ac-ft-src-pill {
        background: rgba(255, 255, 255, 0.06);
      }

      .ac-ft-convert-row {
        display: flex;
        align-items: center;
        gap: 8px;
      }

      .ac-ft-label {
        font-size: 11.5px;
        font-weight: 500;
        color: var(--text-muted);
        white-space: nowrap;
      }

      .ac-ft-dropdown {
        flex: 1;
        min-width: 0;
      }

      .ac-dropdown-wrap {
        position: relative;
        width: 100%;
      }

      .ac-dropdown-trigger {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        width: 100%;
        height: 32px;
        padding: 0 10px;
        border-radius: 8px;
        border: 1px solid var(--border);
        background: var(--ts-surface-raised, #FFFFFF);
        color: var(--text);
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
        text-align: left;
      }

      :host-context([data-theme="dark"]) .ac-dropdown-trigger,
      [data-theme="dark"] .ac-dropdown-trigger {
        background: rgba(255, 255, 255, 0.06);
      }

      .ac-dropdown-trigger.is-open,
      .ac-dropdown-trigger:hover:not(:disabled) {
        border-color: var(--accent);
      }

      .ac-trigger-text {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .ac-trigger-chevron {
        color: var(--text-muted);
        transition: transform 140ms ease;
        flex-shrink: 0;
      }

      .ac-trigger-chevron.is-rotated {
        transform: rotate(180deg);
      }

      .ac-dropdown-panel {
        position: fixed;
        max-height: 220px;
        overflow-y: auto;
        padding: 4px;
        border-radius: 10px;
        border: 1px solid var(--border);
        background: var(--ts-surface-raised, #FFFFFF);
        box-shadow: 0 12px 28px rgba(15, 23, 42, 0.16);
        z-index: 999;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .ac-dropdown-panel.is-upward {
        transform: translateY(-100%);
      }

      :host-context([data-theme="dark"]) .ac-dropdown-panel,
      [data-theme="dark"] .ac-dropdown-panel {
        background: var(--ts-surface, #171B24);
        box-shadow: 0 14px 30px rgba(0, 0, 0, 0.48);
      }

      .ac-dropdown-item {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        width: 100%;
        padding: 6px 8px;
        border-radius: 6px;
        border: none;
        background: transparent;
        color: var(--text);
        font-size: 12px;
        font-weight: 500;
        text-align: left;
        cursor: pointer;
      }

      .ac-dropdown-item:hover,
      .ac-dropdown-item.is-selected {
        background: var(--accent-soft);
        color: var(--accent-strong);
      }

      .ac-item-kind-badge {
        font-size: 10px;
        font-weight: 600;
        padding: 1px 5px;
        border-radius: 4px;
        border: 1px solid var(--border);
        color: var(--text-muted);
      }

      .ac-ft-params {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }

      .ac-mini-pill-row {
        display: flex;
        align-items: center;
        gap: 4px;
        flex-wrap: wrap;
      }

      .ac-mini-split-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        flex-wrap: wrap;
      }

      .ac-mini-pill {
        appearance: none;
        height: 24px;
        padding: 0 8px;
        border-radius: 6px;
        border: 1px solid var(--border);
        background: var(--ts-surface-raised, #FFFFFF);
        color: var(--text-2);
        font-size: 11px;
        font-weight: 600;
        cursor: pointer;
        transition: background-color 120ms ease, border-color 120ms ease, color 120ms ease;
      }

      :host-context([data-theme="dark"]) .ac-mini-pill,
      [data-theme="dark"] .ac-mini-pill {
        background: rgba(255, 255, 255, 0.05);
      }

      .ac-mini-pill:hover:not(:disabled):not(.is-active) {
        border-color: var(--accent-border);
        color: var(--accent-strong);
      }

      .ac-mini-pill.is-active {
        background: var(--accent);
        border-color: var(--accent);
        color: var(--accent-ink, #FFFFFF);
      }

      .ac-ft-est {
        margin-left: auto;
        font-size: 11px;
        font-weight: 600;
        color: var(--text-muted);
      }

      .ac-full-cta {
        width: 100%;
      }

      @media (max-width: 920px) {
        .ac-working-layout,
        .ac-working-layout.is-batch {
          grid-template-columns: 1fr;
        }

        .ac-settings-sidebar,
        .ac-working-layout.is-batch .ac-settings-sidebar {
          position: static;
          height: auto;
          max-height: none;
          overflow: visible;
        }

        .ac-batch-list {
          max-height: none;
        }
      }

      @media (max-width: 720px), (pointer: coarse) {
        .ac-move-item-btn,
        .ac-replace-item-btn,
        .ac-remove-item-btn {
          min-width: 44px;
          min-height: 44px;
        }

        .ac-mini-pill {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          min-width: 44px;
          min-height: 44px;
        }

        .ac-segment-pill,
        .ac-dropdown-trigger,
        .ac-checkbox-row {
          min-height: 44px;
        }
      }

      @media (max-width: 540px) {
        .ac-batch-row-top {
          grid-template-columns: 28px minmax(0, 1fr);
        }

        .ac-row-actions {
          grid-column: 1 / -1;
          width: 100%;
          justify-content: flex-end;
          padding-top: 2px;
        }
      }
    `,
  ],
})
export class AudioConverterInputComponent implements OnInit {
  readonly router = inject(Router);
  private readonly fileTransfer = inject(FileTransferService);
  private readonly store = inject(AudioFileStoreService);
  readonly state = inject(AudioConverterStateService);

  readonly replaceFileInput = viewChild<ElementRef<HTMLInputElement>>('replaceFileInput');
  readonly addFilesInput = viewChild<ElementRef<HTMLInputElement>>('addFilesInput');
  readonly replaceBatchItemInput = viewChild<ElementRef<HTMLInputElement>>('replaceBatchItemInput');

  readonly content = AUDIO_CONVERTER_CONTENT;
  readonly limits = AUDIO_LIMITS;
  readonly converterFormats = AUDIO_OUTPUT_FORMATS.filter((f) => !f.ringtoneOnly);
  readonly lossyBitrates = AUDIO_LOSSY_BITRATES;
  readonly losslessBitDepths = AUDIO_LOSSLESS_BIT_DEPTHS;
  readonly losslessSampleRates = AUDIO_LOSSLESS_SAMPLE_RATES;

  readonly openDropdownId = signal<string | null>(null);
  readonly dropdownPlacement = signal<{ top: number; left: number; width: number; upward: boolean }>({
    top: 0,
    left: 0,
    width: 240,
    upward: false,
  });
  private isHandlingIncoming = false;
  private pendingReplaceIndex: number | null = null;

  readonly isGlobalLossy = computed(
    () => getAudioFormatMeta(this.state.outputFormat()).kind === 'lossy'
  );

  readonly ctaLabel = computed(() => {
    const count = this.state.queue().length;
    return count > 1
      ? `${this.content.input.convertBatchLabelPrefix} (${count})`
      : this.content.input.convertButtonLabel;
  });

  readonly singleMonoCapNote = computed(() => {
    const item = this.state.queue()[0];
    if (!item) return null;
    const effectiveBitrate = this.state.resolveEffectiveBitrateForItem(item, item.settings);
    return this.state.getMonoBitrateCapNote(
      item.settings.outputFormat,
      effectiveBitrate,
      item.settings.channelMode
    );
  });

  readonly globalMonoCapNote = computed(() => {
    if (this.state.queue().length <= 1) return null;
    return this.state.getMonoBitrateCapNote(
      this.state.outputFormat(),
      this.state.bitrateKbps(),
      this.state.channelMode()
    );
  });

  private readonly toast = inject(ToastService, { optional: true });
  private readonly i18n = inject(ToolI18nService, { optional: true });

  constructor() {
    effect(() => {
      const err = this.state.errorMessage();
      if (err) {
        untracked(() => {
          const title = this.i18n?.t('audio-converter.audioConverterInput.audioErrorTitle') || 'Audio Error';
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
          void this.state.loadFiles(pending, this.state.queue().length > 0).finally(() => {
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
            if (this.state.queue().length === 0) {
              navigateToAudioScreen(this.router, 'audio-converter', '');
            }
          });
        });
      }
    });
  }

  @HostListener('document:click')
  @HostListener('window:resize')
  closeAnyDropdown(): void {
    if (this.openDropdownId()) {
      this.openDropdownId.set(null);
    }
  }

  ngOnInit(): void {
    const handoff = this.store.consumeHandoffFile();
    if (handoff) {
      this.isHandlingIncoming = true;
      void this.state.loadFile(handoff).finally(() => {
        this.isHandlingIncoming = false;
        if (this.state.queue().length === 0) {
          navigateToAudioScreen(this.router, 'audio-converter', '');
        }
      });
      return;
    }

    if (this.state.queue().length === 0 && !this.isHandlingIncoming) {
      this.store.setDeepLinkNotice(
        'Select or drop one or more audio files first to open the converter queue.'
      );
      navigateToAudioScreen(this.router, 'audio-converter', '');
    }
  }

  formatSize(bytes: number): string {
    return formatBytes(bytes);
  }

  formatDuration(sec: number): string {
    return formatTimeMmSsMs(sec);
  }

  formatLabel(formatId: AudioOutputFormatId): string {
    const meta = getAudioFormatMeta(formatId);
    return `${meta.label} (.${meta.extension})`;
  }

  isTrackLossy(item: AudioConverterQueueItem): boolean {
    return getAudioFormatMeta(item.settings.outputFormat).kind === 'lossy';
  }

  trackMonoCapNote(item: AudioConverterQueueItem): string | null {
    const effectiveBitrate = this.state.resolveEffectiveBitrateForItem(item, item.settings);
    return this.state.getMonoBitrateCapNote(
      item.settings.outputFormat,
      effectiveBitrate,
      item.settings.channelMode
    );
  }

  describeTrackTarget(item: AudioConverterQueueItem): string {
    const s = item.settings;
    const meta = getAudioFormatMeta(s.outputFormat);
    const ch = s.channelMode === 'mono' ? 'Mono' : 'Stereo';
    if (meta.kind === 'lossy') {
      const kbps = this.state.resolveEffectiveBitrateForItem(item, s);
      return `${meta.label} · ${kbps} kbps · ${ch}`;
    }
    const sr = s.sampleRateHz === 48000 ? '48 kHz' : '44.1 kHz';
    return `${meta.label} · ${s.bitDepth}-bit / ${sr} · ${ch}`;
  }

  toggleDropdown(id: string, event: Event): void {
    event.stopPropagation();
    if (this.openDropdownId() === id) {
      this.openDropdownId.set(null);
      return;
    }

    const triggerEl = event.currentTarget as HTMLElement | null;
    if (triggerEl && typeof window !== 'undefined') {
      const rect = triggerEl.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      const openUp = spaceBelow < 228 && rect.top > 228;
      this.dropdownPlacement.set({
        top: openUp ? rect.top - 4 : rect.bottom + 4,
        left: rect.left,
        width: rect.width,
        upward: openUp,
      });
    }

    this.openDropdownId.set(id);
  }

  selectApplyAllFormat(formatId: AudioOutputFormatId): void {
    this.openDropdownId.set(null);
    this.state.applySettingsToAll({ outputFormat: formatId });
  }

  selectTrackFormat(trackId: string, formatId: AudioOutputFormatId): void {
    this.openDropdownId.set(null);
    this.state.updateTrackSettings(trackId, { outputFormat: formatId });
  }

  goBack(): void {
    if (this.state.isProcessing()) return;
    navigateToAudioScreen(this.router, 'audio-converter', '');
  }

  onWorkspaceDragOver(event: DragEvent): void {
    if (this.state.isProcessing()) return;
    event.preventDefault();
  }

  onWorkspaceDrop(event: DragEvent): void {
    if (this.state.isProcessing()) return;
    event.preventDefault();
    const files = event.dataTransfer?.files ? Array.from(event.dataTransfer.files) : [];
    if (files.length > 0) {
      void this.state.loadFiles(files, true);
    }
  }

  openReplacePicker(): void {
    if (this.state.isProcessing()) return;
    this.replaceFileInput()?.nativeElement.click();
  }

  openAddFilesPicker(): void {
    if (this.state.isProcessing()) return;
    this.addFilesInput()?.nativeElement.click();
  }

  openReplaceBatchItemPicker(index: number): void {
    if (this.state.isProcessing()) return;
    this.pendingReplaceIndex = index;
    this.replaceBatchItemInput()?.nativeElement.click();
  }

  onReplaceBatchItemSelected(event: Event): void {
    const inputEl = event.target as HTMLInputElement | null;
    const file = inputEl?.files?.[0];
    const index = this.pendingReplaceIndex;
    this.pendingReplaceIndex = null;
    if (file && index !== null) {
      void this.state.replaceBatchItem(index, file);
    }
    if (inputEl) {
      inputEl.value = '';
    }
  }

  onReplaceFilesSelected(event: Event): void {
    const inputEl = event.target as HTMLInputElement | null;
    const files = inputEl?.files ? Array.from(inputEl.files) : [];
    if (files.length > 0) {
      void this.state.loadFiles(files, false);
    }
    if (inputEl) {
      inputEl.value = '';
    }
  }

  onAddFilesSelected(event: Event): void {
    const inputEl = event.target as HTMLInputElement | null;
    const files = inputEl?.files ? Array.from(inputEl.files) : [];
    if (files.length > 0) {
      void this.state.loadFiles(files, true);
    }
    if (inputEl) {
      inputEl.value = '';
    }
  }

  removeItem(index: number): void {
    this.state.removeBatchItem(index);
    if (this.state.queue().length === 0) {
      navigateToAudioScreen(this.router, 'audio-converter', '');
    }
  }

  resetFiles(): void {
    if (this.state.isProcessing()) return;
    this.state.startOver(this.router);
  }

  onGlobalMetadataToggle(event: Event): void {
    const target = event.target as HTMLInputElement | null;
    if (target) {
      this.state.applySettingsToAll({ keepMetadata: target.checked });
    }
  }

  convert(): void {
    void this.state.convertAndExport(this.router);
  }
}
