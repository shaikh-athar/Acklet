// apps/tool-file-converter/src/components/document-converter/file-card.component.ts
import { Component, ChangeDetectionStrategy, input, output, computed, signal, OnInit, OnChanges, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TsIconComponent } from '@acklet/tool-shell';
import { FileJobItem } from '../../converter.models';
import { hasApplicableCustomOptions } from '../../converter.config';
import {
  InspectedConversionOutput,
  PostConversionFormat,
  formatRecordCountBadge,
  isPostConversionActionFormat
} from '../../services/post-conversion-actions.service';

import { TranslocoPipe } from '@jsverse/transloco';
const PERMANENT_ERROR_CODES = new Set([
  'CORRUPT_FILE',
  'CORRUPTED_FILE',
  'EMPTY_FILE',
  'PASSWORD_PROTECTED',
  'INVALID_SIGNATURE',
  'UNSUPPORTED_FILE',
  'UNSUPPORTED_PAIR',
  'NO_TABLE_FOUND',
  'NO_SELECTABLE_TEXT',
  'INSUFFICIENT_CONTENT',
  'NO_SUBTITLE_TIMESTAMPS',
  'INVALID_WEBVTT',
  'INVALID_SUBTITLE_FORMAT',
  'SIGNATURE_MISMATCH'
]);

@Component({
  selector: 'app-file-card',
  standalone: true,
  imports: [CommonModule, TsIconComponent, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <article
      class="studio-image-card"
      [class.is-ready]="file().status === 'ready'"
      [class.is-converting]="file().status === 'converting'"
      [class.is-completed]="isCompleted()"
      [class.is-clickable]="isOutputScreen() && isCompleted()"
      [class.has-error]="file().status === 'failed'"
      [attr.data-file-id]="file().fileId"
      [attr.role]="isOutputScreen() && isCompleted() ? 'button' : 'region'"
      [attr.tabindex]="isOutputScreen() && isCompleted() ? 0 : null"
      [attr.aria-label]="isOutputScreen() && isCompleted() ? 'Preview ' + displayFileName() : file().originalFileName"
      (click)="onCardTileClick($event)"
      (focusin)="onCardTileFocus()"
      (keydown.enter)="onCardTileKeydown($event)"
      (keydown.space)="onCardTileKeydown($event)"
    >
      <!-- Top Header Row (Format icon, File name, Pencil edit, Custom pill, Hover-only close) -->
      <header class="card-top-header">
        <div class="header-file-info">
          <div class="header-format-icon" [ngClass]="getFormatColorClass()" aria-hidden="true">
            <ts-icon [name]="getHeaderIconName()" [size]="14" />
          </div>

          @if (isEditingName()) {
            <div
              class="header-name-edit"
              (click)="$event.stopPropagation()"
              (keydown.enter)="$event.stopPropagation()"
              (keydown.space)="$event.stopPropagation()"
            >
              <input
                type="text"
                class="header-name-input"
                [value]="editNameValue()"
                (input)="onNameInputChange($event)"
                (keydown.enter)="$event.stopPropagation(); saveFileName()"
                (keydown.space)="$event.stopPropagation()"
                (keydown.escape)="cancelFileNameEdit()"
                maxlength="100"
                [attr.aria-label]="'file-converter.fileCard.editFileNameAria' | transloco"
              />
              <span class="header-name-ext font-mono">.{{ fileExtension() }}</span>
              <button type="button" class="header-edit-btn check" (click)="$event.stopPropagation(); saveFileName()" [attr.title]="'file-converter.fileCard.saveNameTitle' | transloco">
                <ts-icon name="check" [size]="13" />
              </button>
              <button type="button" class="header-edit-btn cancel" (click)="$event.stopPropagation(); cancelFileNameEdit()" [attr.title]="'common.actions.cancel' | transloco">
                <ts-icon name="x" [size]="13" />
              </button>
            </div>
            @if (nameError()) {
              <div class="header-name-error">{{ nameError() }}</div>
            }
          } @else {
            <div class="header-name-box">
              <span
                class="header-filename"
                role="button"
                tabindex="0"
                (click)="$event.stopPropagation(); startNameEdit()"
                (keydown.enter)="$event.stopPropagation(); startNameEdit(); $event.preventDefault()"
                [title]="'Click to rename: ' + displayFileName()"
              >
                <span class="name-base">{{ nameWithoutExt() }}</span><span class="name-ext font-mono">.{{ fileExtension() }}</span>
              </span>
              <button
                type="button"
                class="header-pencil-btn"
                (click)="$event.stopPropagation(); startNameEdit()"
                (keydown.enter)="$event.stopPropagation()"
                (keydown.space)="$event.stopPropagation()"
                [attr.title]="'file-converter.fileCard.editFileNameAria' | transloco"
                [attr.aria-label]="'file-converter.fileCard.editFileNameAria' | transloco"
              >
                <ts-icon name="pencil" [size]="13" />
              </button>
            </div>
          }
        </div>

        <!-- Top-Right Close / Cancel Button: Visible on hover or focus of the card -->
        <button
          type="button"
          class="card-remove-btn"
          (click)="$event.stopPropagation(); remove.emit(file().fileId)"
          (keydown.enter)="$event.stopPropagation()"
          (keydown.space)="$event.stopPropagation()"
          [attr.aria-label]="file().status === 'converting' ? 'Cancel converting ' + file().originalFileName : 'Remove ' + file().originalFileName"
          [title]="file().status === 'converting' ? 'Cancel conversion' : 'Remove file'"
        >
          <ts-icon name="x" [size]="13" />
        </button>
      </header>

      <!-- Center Thumbnail Frame -->
      <div
        class="card-thumb-frame"
        [class.is-clickable]="isOutputScreen() && isCompleted()"
        [class.has-checkerboard]="isImageDisplay()"
        role="img"
        [title]="displayFileName()"
        [attr.aria-label]="isOutputScreen() && isCompleted() ? 'Preview ' + displayFileName() : 'File preview'"
      >
        <!-- Preview Rendering Strategy -->
        @if (isImageDisplay()) {
          <img
            [src]="isOutputScreen() ? (outputPreviewUrl() || imagePreviewUrl()!) : imagePreviewUrl()!"
            [alt]="file().originalFileName"
            class="card-preview-img"
            loading="lazy"
          />
        } @else {
          <div class="doc-icon-wrap" [ngClass]="getFormatColorClass()">
            <div class="doc-icon-glyph">
              <ts-icon [name]="getCenterIconName()" [size]="50" />
            </div>
            <span class="doc-type-label font-mono">{{ displayBadgeFormat() | uppercase }}</span>
          </div>
        }

        <!-- Converting Progress Overlay -->
        @if (file().status === 'converting') {
          <div class="processing-overlay" aria-hidden="true">
            <span class="spinner-circle-sm"></span>
            <span class="progress-pct font-mono">{{ displayProgressPct() }}%</span>
          </div>
        }
      </div>

      <!-- Bottom Card Body / Details & Actions -->
      <div class="card-body">
        @if (file().status === 'failed') {
          <!-- Failed Conversion: 1-2 lines error message, Single "Choose another format" button -->
          <div class="card-meta-row font-mono">
            <span class="status-error-text" [title]="userErrorMessage()">
              {{ userErrorMessage() }}
            </span>
          </div>

          <div class="card-action-bar">
            <button
              type="button"
              class="card-btn-action btn-change-format"
              (click)="$event.stopPropagation(); changeFormat.emit(file().fileId)"
              [attr.title]="'file-converter.converter.chooseAnotherFormat' | transloco"
              [attr.aria-label]="'file-converter.converter.chooseAnotherFormat' | transloco"
            >
              <ts-icon name="refresh-cw" [size]="15" />
              <span>{{ 'file-converter.converter.chooseAnotherFormat' | transloco }}</span>
            </button>
          </div>
        } @else if (!isOutputScreen()) {
          <!-- Before Conversion: Size on left, warnings on right -->
          <div class="card-meta-row font-mono">
            <div class="meta-info-left">
              <span class="size-text">{{ formattedSize() }}</span>
            </div>
            @if (file().status === 'converting' && file().errorMessage) {
              <div class="meta-target-right">
                <span class="status-warn-text" [title]="file().errorMessage">
                  {{ file().errorMessage }}
                </span>
              </div>
            }
          </div>

          <!-- Reorder controls for combining multiple images in exact sequence -->
          @if (showReorder() && file().status !== 'converting') {
            <div class="card-reorder-row" (click)="$event.stopPropagation()">
              <span class="card-order-badge font-mono" [attr.aria-label]="'Position ' + (positionIndex() + 1) + ' of ' + totalCount()">
                #{{ positionIndex() + 1 }}
              </span>
              <div class="card-reorder-btns">
                <button
                  type="button"
                  class="card-reorder-btn"
                  [disabled]="positionIndex() <= 0"
                  (click)="$event.stopPropagation(); move.emit({ fileId: file().fileId, direction: 'up' })"
                  [attr.aria-label]="'Move ' + file().originalFileName + ' earlier'"
                  [attr.title]="'file-converter.fileCard.moveEarlierTitle' | transloco"
                >
                  <ts-icon name="chevron-left" [size]="14" />
                </button>
                <button
                  type="button"
                  class="card-reorder-btn"
                  [disabled]="positionIndex() >= totalCount() - 1"
                  (click)="$event.stopPropagation(); move.emit({ fileId: file().fileId, direction: 'down' })"
                  [attr.aria-label]="'Move ' + file().originalFileName + ' later'"
                  [attr.title]="'file-converter.fileCard.moveLaterTitle' | transloco"
                >
                  <ts-icon name="chevron-right" [size]="14" />
                </button>
              </div>
            </div>
          }

          <!-- Input Card Action: [Customize icon (sliders-horizontal)] [Convert, full remaining width] -->
          <div class="card-action-bar">
            @if (file().status === 'converting') {
              <button
                type="button"
                class="card-btn-customize"
                [class.has-custom]="hasCustomOptions()"
                disabled [attr.title]="'file-converter.fileCard.waitForThisFileToFinish' | transloco"
                [attr.aria-label]="'file-converter.fileCard.customizeThisFileAria' | transloco"
              >
                <ts-icon name="sliders-horizontal" [size]="15" />
                @if (hasCustomOptions()) {
                  <span class="custom-indicator-dot" aria-hidden="true"></span>
                }
              </button>
              <button type="button" class="card-btn-action btn-primary is-converting" disabled>
                <span class="spinner-circle-xs"></span>
                <span>{{ processingStageLabel() }}</span>
              </button>
            } @else {
              <button
                type="button"
                class="card-btn-customize"
                [class.has-custom]="hasCustomOptions()"
                (click)="$event.stopPropagation(); customize.emit(file().fileId)"
                [attr.title]="'file-converter.fileCard.customizeThisFileAria' | transloco"
                [attr.aria-label]="'file-converter.fileCard.customizeThisFileAria' | transloco"
              >
                <ts-icon name="sliders-horizontal" [size]="15" />
                @if (hasCustomOptions()) {
                  <span class="custom-indicator-dot" aria-hidden="true"></span>
                }
              </button>
              <button
                type="button"
                class="card-btn-action btn-primary"
                (click)="$event.stopPropagation(); convert.emit(file().fileId)"
                [attr.title]="'file-converter.fileCard.convertThisFileTitle' | transloco"
              >
                <span>{{ 'file-converter.fileCard.convert' | transloco }}</span>
              </button>
            }
          </div>
        } @else {
          @if (postActionFormat(); as postFmt) {
            @let insp = postInspection();
            <div class="post-action-strip" (click)="$event.stopPropagation()">
              <span
                class="post-validation-pill font-mono"
                [class.is-valid]="insp?.status === 'valid'"
                [class.is-warning]="insp?.status === 'warning'"
                [class.is-invalid]="insp?.status === 'invalid'"
                [class.is-validating]="!insp || insp.status === 'validating'"
                [title]="insp?.summary || 'Validating converted output'"
              >
                @if (!insp || insp.status === 'validating') {
                  <span class="spinner-circle-xs"></span>
                  <span>{{ 'file-converter.converter.validating' | transloco }}</span>
                } @else if (insp.valid) {
                  <ts-icon [name]="insp.status === 'warning' ? 'alert-triangle' : 'check-circle'" [size]="12" />
                  <span>{{ postValidationBadge() }}</span>
                } @else {
                  <ts-icon name="alert-circle" [size]="12" />
                  <span>{{ postValidationBadge() }}</span>
                }
              </span>

              <button
                type="button"
                class="card-post-action-btn"
                [disabled]="!insp?.valid"
                (click)="$event.stopPropagation(); onPostActionClick()"
                (keydown.enter)="$event.stopPropagation()"
                (keydown.space)="$event.stopPropagation()"
                [title]="insp?.valid ? postActionLabel() : (insp?.errors?.[0] || 'Validating output before enabling action')"
                [attr.aria-label]="postActionLabel()"
              >
                <ts-icon [name]="postActionIcon()" [size]="13" />
                <span>{{ postActionLabel() }}</span>
              </button>
            </div>
          }
          <div class="card-action-bar result-action-bar">
            <!-- 1. Convert again (flexible remaining width) -->
            <button
              type="button"
              class="card-btn-action btn-secondary btn-convert-again"
              (click)="$event.stopPropagation(); convertAgain.emit(file().fileId)"
              (keydown.enter)="$event.stopPropagation()"
              (keydown.space)="$event.stopPropagation()"
              [attr.title]="'file-converter.fileCard.convertThisFileAgainTitle' | transloco"
              [attr.aria-label]="'file-converter.fileCard.convertAgainAria' | transloco"
            >
              <ts-icon name="rotate-ccw" [size]="14" />
              <span>{{ 'file-converter.fileCard.convertAgainAria' | transloco }}</span>
            </button>

            <!-- 2. Save (primary blue icon button, icon only) -->
            <button
              type="button"
              class="card-btn-save"
              (click)="$event.stopPropagation(); onSaveClick()"
              (keydown.enter)="$event.stopPropagation()"
              (keydown.space)="$event.stopPropagation()"
              [attr.title]="'file-converter.fileCard.saveConvertedFileTitle' | transloco"
              [attr.aria-label]="'file-converter.fileCard.saveFileAria' | transloco"
            >
              <ts-icon name="download" [size]="16" />
            </button>

            <!-- 3. Share (outline icon button) -->
            <button
              type="button"
              class="card-btn-share"
              (click)="$event.stopPropagation(); shareCardItem($event)"
              (keydown.enter)="$event.stopPropagation()"
              (keydown.space)="$event.stopPropagation()"
              [attr.title]="'file-converter.fileCard.shareFileTitle' | transloco"
              [attr.aria-label]="'file-converter.fileCard.shareFileTitle' | transloco"
            >
              <ts-icon [name]="isShareSuccess() ? 'check' : 'share-2'" [size]="15" />
            </button>
          </div>
        }
      </div>
    </article>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
      contain: layout style;
    }

    .studio-image-card {
      width: 100%;
      min-width: 0;
      background: #FFFFFF;
      border: 1px solid rgba(0, 0, 0, 0.08);
      border-radius: var(--ts-radius-card, 16px);
      display: flex;
      flex-direction: column;
      box-shadow: 0 1px 4px rgba(15, 23, 42, 0.04);
      transform: translateZ(0);
      backface-visibility: hidden;
      transition: border-color 0.2s cubic-bezier(0.16, 1, 0.3, 1),
                  box-shadow 0.2s cubic-bezier(0.16, 1, 0.3, 1),
                  transform 0.2s cubic-bezier(0.16, 1, 0.3, 1);
      position: relative;
      overflow: hidden;
      box-sizing: border-box;
    }

    :host-context([data-theme="dark"]) .studio-image-card,
    [data-theme="dark"] .studio-image-card {
      background: #18181B;
      border-color: rgba(255, 255, 255, 0.08);
      box-shadow: 0 2px 10px rgba(0, 0, 0, 0.2);
    }

    .studio-image-card.is-clickable {
      cursor: pointer;
    }

    .studio-image-card.is-clickable:focus-visible {
      outline: 2px solid var(--tool-accent, #2563EB);
      outline-offset: 2px;
    }

    .studio-image-card:hover {
      box-shadow: 0 8px 24px rgba(37, 99, 235, 0.12);
    }

    :host-context([data-theme="dark"]) .studio-image-card:hover,
    [data-theme="dark"] .studio-image-card:hover {
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4);
    }

    /* ── Top Header Row (Format icon, File name, Edit pencil, Hover-only close) ── */
    .card-top-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 10px 12px 6px;
      border-bottom: none;
      background: transparent;
      min-width: 0;
      gap: 8px;
      position: relative;
      z-index: 10;
      box-sizing: border-box;
    }

    :host-context([data-theme="dark"]) .card-top-header,
    [data-theme="dark"] .card-top-header {
      background: transparent;
      border-bottom: none;
    }

    .header-file-info {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
      flex: 1;
    }

    .header-format-icon {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 18px;
      height: 18px;
      flex-shrink: 0;
    }

    .header-format-icon.is-pdf { color: #EF4444; }
    .header-format-icon.is-sheet { color: #10B981; }
    .header-format-icon.is-presentation { color: #F97316; }
    .header-format-icon.is-doc { color: #2563EB; }
    .header-format-icon.is-markdown { color: #0284C7; }
    .header-format-icon.is-json { color: #D97706; }
    .header-format-icon.is-html { color: #EA580C; }
    .header-format-icon.is-yaml { color: #7C3AED; }
    .header-format-icon.is-xml { color: #0284C7; }
    .header-format-icon.is-image { color: #8B5CF6; }
    .header-format-icon.is-srt,
    .header-format-icon.is-vtt,
    .header-format-icon.is-ics { color: var(--tool-accent, #2563EB); }
    .header-format-icon.is-geo { color: #0F766E; }
    .header-format-icon.is-neutral { color: #64748B; }

    .header-name-box {
      display: flex;
      align-items: center;
      gap: 4px;
      min-width: 0;
      flex: 1;
    }

    .header-filename {
      font-size: 12.5px;
      font-weight: 600;
      color: #0F172A;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      min-width: 0;
      cursor: pointer;
      border-radius: 4px;
      padding: 1px 3px;
      transition: background-color 140ms ease;
    }

    .header-filename:hover,
    .header-filename:focus-visible {
      background: rgba(15, 23, 42, 0.06);
      text-decoration: underline;
      text-decoration-style: dotted;
      text-underline-offset: 2px;
      outline: none;
    }

    :host-context([data-theme="dark"]) .header-filename:hover,
    [data-theme="dark"] .header-filename:hover,
    :host-context([data-theme="dark"]) .header-filename:focus-visible,
    [data-theme="dark"] .header-filename:focus-visible {
      background: rgba(255, 255, 255, 0.08);
    }

    :host-context([data-theme="dark"]) .header-filename,
    [data-theme="dark"] .header-filename {
      color: #F8FAFC;
    }

    .header-pencil-btn {
      width: 18px;
      height: 18px;
      border-radius: 4px;
      border: none;
      background: transparent;
      color: #94A3B8;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      flex-shrink: 0;
      padding: 0;
      transition: color 0.15s ease, background-color 0.15s ease;
    }

    .header-pencil-btn:hover {
      color: var(--tool-accent, #2563EB);
      background: rgba(0, 0, 0, 0.05);
    }

    :host-context([data-theme="dark"]) .header-pencil-btn:hover,
    [data-theme="dark"] .header-pencil-btn:hover {
      color: #60A5FA;
      background: rgba(255, 255, 255, 0.1);
    }

    .header-name-edit {
      display: flex;
      align-items: center;
      gap: 4px;
      min-width: 0;
      flex: 1;
    }

    .header-name-input {
      flex: 1;
      min-width: 0;
      height: 22px;
      padding: 0 5px;
      font-size: 11.5px;
      border: 1px solid var(--tool-accent, #2563EB);
      border-radius: 4px;
      background: #FFFFFF;
      color: #0F172A;
      outline: none;
    }

    :host-context([data-theme="dark"]) .header-name-input,
    [data-theme="dark"] .header-name-input {
      background: #27272A;
      color: #FFFFFF;
    }

    .header-name-ext {
      font-size: 11px;
      color: #64748B;
      flex-shrink: 0;
    }

    .header-edit-btn {
      width: 20px;
      height: 20px;
      border-radius: 4px;
      border: none;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      padding: 0;
      flex-shrink: 0;
    }

    .header-edit-btn.check {
      background: #10B981;
      color: #FFFFFF;
    }

    .header-edit-btn.cancel {
      background: #EF4444;
      color: #FFFFFF;
    }

    .header-name-error {
      font-size: 10px;
      color: #EF4444;
    }

    /* Top-Right Close Button: Hidden by default, shown on card hover */
    .card-remove-btn {
      width: 24px;
      height: 24px;
      min-width: 24px;
      border-radius: 50%;
      border: none;
      background: rgba(148, 163, 184, 0.18);
      color: #64748B;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      flex-shrink: 0;
      opacity: 0;
      pointer-events: none;
      transition: opacity 0.15s ease, background 0.15s ease, color 0.15s ease;
      padding: 0;
      box-sizing: border-box;
    }

    :host-context([data-theme="dark"]) .card-remove-btn,
    [data-theme="dark"] .card-remove-btn {
      background: rgba(255, 255, 255, 0.1);
      color: #94A3B8;
    }

    .card-remove-btn:hover:not(:disabled) {
      background: #EF4444;
      color: #FFFFFF;
    }

    .studio-image-card:hover .card-remove-btn,
    .studio-image-card:focus-within .card-remove-btn,
    .card-remove-btn:focus-visible {
      opacity: 1;
      pointer-events: auto;
    }



    /* ── Thumbnail Frame (ChatGPT inspired: clean solid surface, slight hover pop) ── */
    .card-thumb-frame {
      position: relative;
      width: 100%;
      height: 160px;
      background-color: transparent;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
      user-select: none;
      transform: translateZ(0);
      backface-visibility: hidden;
      transition: transform 0.2s cubic-bezier(0.16, 1, 0.3, 1);
    }

    :host-context([data-theme="dark"]) .card-thumb-frame,
    [data-theme="dark"] .card-thumb-frame {
      background-color: transparent;
    }

    .card-thumb-frame.has-checkerboard {
      background-image: repeating-conic-gradient(rgba(0, 0, 0, 0.03) 0% 25%, transparent 0% 50%);
      background-size: 16px 16px;
    }

    :host-context([data-theme="dark"]) .card-thumb-frame.has-checkerboard,
    [data-theme="dark"] .card-thumb-frame.has-checkerboard {
      background-image: repeating-conic-gradient(rgba(255, 255, 255, 0.03) 0% 25%, transparent 0% 50%);
    }

    .card-thumb-frame:hover {
      transform: translateY(-2px);
    }

    .card-thumb-frame.is-clickable {
      cursor: pointer;
    }

    .card-preview-img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      object-position: center;
      display: block;
      transition: transform 0.25s cubic-bezier(0.16, 1, 0.3, 1);
    }

    .card-thumb-frame:hover .card-preview-img {
      transform: scale(1.04);
    }

    /* Center Document Icon & Label */
    .doc-icon-wrap {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 8px;
      transition: transform 0.2s cubic-bezier(0.16, 1, 0.3, 1);
    }

    .card-thumb-frame:hover .doc-icon-wrap {
      transform: scale(1.08);
    }

    .doc-icon-wrap.is-pdf { color: #EF4444; }
    .doc-icon-wrap.is-sheet { color: #10B981; }
    .doc-icon-wrap.is-presentation { color: #F97316; }
    .doc-icon-wrap.is-doc { color: #2563EB; }
    .doc-icon-wrap.is-markdown { color: #0284C7; }
    .doc-icon-wrap.is-json { color: #D97706; }
    .doc-icon-wrap.is-html { color: #EA580C; }
    .doc-icon-wrap.is-yaml { color: #7C3AED; }
    .doc-icon-wrap.is-xml { color: #0284C7; }
    .doc-icon-wrap.is-image { color: #8B5CF6; }
    .doc-icon-wrap.is-srt,
    .doc-icon-wrap.is-vtt,
    .doc-icon-wrap.is-ics { color: var(--tool-accent, #2563EB); }
    .doc-icon-wrap.is-geo { color: #0F766E; }
    .doc-icon-wrap.is-neutral { color: #64748B; }

    :host-context([data-theme="dark"]) .doc-icon-wrap ::ng-deep .ts-icon-custom,
    [data-theme="dark"] .doc-icon-wrap ::ng-deep .ts-icon-custom {
      filter: brightness(0) invert(0.92);
    }

    .doc-type-label {
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.06em;
    }

    /* Processing Overlay */
    .processing-overlay {
      position: absolute;
      inset: 0;
      background: rgba(15, 23, 42, 0.75);
      backdrop-filter: blur(3px);
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 6px;
      z-index: 20;
    }

    .spinner-circle-sm {
      width: 20px;
      height: 20px;
      border: 2px solid rgba(255, 255, 255, 0.2);
      border-top-color: var(--tool-accent, #2563EB);
      border-radius: 50%;
      animation: spin 0.8s linear infinite;
    }

    .progress-pct {
      font-size: 11px;
      font-weight: 700;
      color: #FFFFFF;
      font-variant-numeric: tabular-nums;
      min-width: 28px;
      text-align: center;
    }

    @keyframes spin {
      to { transform: rotate(360deg); }
    }

    /* ── Bottom Card Body ── */
    .card-body {
      padding: 10px 12px 12px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    /* ── Meta Info Row (Workspace / Pre-conversion) ── */
    .card-meta-row {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 8px;
      font-size: 11px;
      color: #64748B;
      line-height: 1.35;
      min-width: 0;
      width: 100%;
    }

    :host-context([data-theme="dark"]) .card-meta-row,
    [data-theme="dark"] .card-meta-row {
      color: #94A3B8;
    }

    .meta-info-left {
      min-width: 0;
      flex-shrink: 0;
    }

    .size-text {
      white-space: nowrap;
      font-weight: 500;
    }



    .status-error-text {
      color: #EF4444;
      font-size: 11px;
      line-height: 1.35;
      word-break: break-word;
      overflow-wrap: break-word;
      min-width: 0;
      display: block;
    }

    .status-warn-text {
      color: #D97706;
      font-size: 10.5px;
      line-height: 1.3;
      word-break: break-word;
      overflow-wrap: break-word;
      min-width: 0;
      display: block;
    }

    :host-context([data-theme="dark"]) .status-warn-text,
    [data-theme="dark"] .status-warn-text {
      color: #FBBF24;
    }

    /* ── Actions Row ── */
    .card-action-bar {
      display: flex;
      align-items: center;
      gap: 8px;
      padding-top: 2px;
      width: 100%;
    }

    .card-btn-customize {
      position: relative;
      width: 36px;
      height: 36px;
      min-width: 36px;
      border-radius: 8px;
      border: 1px solid rgba(0, 0, 0, 0.12);
      background: #FFFFFF;
      color: #475569;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      box-sizing: border-box;
      flex-shrink: 0;
      opacity: 1;
      pointer-events: auto;
      transition: background 150ms ease, border-color 150ms ease, color 150ms ease;
    }

    .custom-indicator-dot {
      position: absolute;
      top: 5px;
      right: 5px;
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: var(--tool-accent, #2563EB);
      box-shadow: 0 0 0 1.5px #FFFFFF;
      pointer-events: none;
    }

    :host-context([data-theme="dark"]) .custom-indicator-dot,
    [data-theme="dark"] .custom-indicator-dot {
      background: #60A5FA;
      box-shadow: 0 0 0 1.5px #18181B;
    }

    :host-context([data-theme="dark"]) .card-btn-customize,
    [data-theme="dark"] .card-btn-customize {
      background: #18181B;
      border-color: rgba(255, 255, 255, 0.12);
      color: #94A3B8;
    }

    .card-btn-customize:hover:not(:disabled) {
      background: #F8FAFC;
      border-color: var(--tool-accent, #2563EB);
      color: var(--tool-accent, #2563EB);
    }

    :host-context([data-theme="dark"]) .card-btn-customize:hover:not(:disabled),
    [data-theme="dark"] .card-btn-customize:hover:not(:disabled) {
      background: #27272A;
      border-color: #60A5FA;
      color: #60A5FA;
    }

    .card-btn-customize:disabled {
      opacity: 0.4;
      cursor: not-allowed;
      pointer-events: auto;
    }

    .card-btn-action,
    .card-btn {
      height: 36px;
      padding: 0 14px;
      border-radius: 8px;
      font-size: 13px;
      font-weight: 600;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      border: none;
      cursor: pointer;
      transition: all 0.15s ease;
      box-sizing: border-box;
      flex: 1;
      white-space: nowrap;
    }

    .btn-primary {
      background: var(--tool-accent, #2563EB);
      color: #FFFFFF;
    }

    :host-context([data-theme="dark"]) .btn-primary,
    [data-theme="dark"] .btn-primary {
      background: var(--tool-accent, #3B82F6);
      color: #FFFFFF;
    }

    .btn-primary:hover:not(:disabled) {
      filter: brightness(1.08);
    }

    .btn-secondary {
      background: #FFFFFF;
      border: 1px solid #CBD5E1;
      color: #0F172A;
    }

    :host-context([data-theme="dark"]) .btn-secondary,
    [data-theme="dark"] .btn-secondary {
      background: #18181B;
      border-color: rgba(255, 255, 255, 0.12);
      color: #F8FAFC;
    }

    .btn-secondary:hover {
      border-color: var(--tool-accent, #2563EB);
      color: var(--tool-accent, #2563EB);
    }

    :host-context([data-theme="dark"]) .btn-secondary:hover,
    [data-theme="dark"] .btn-secondary:hover {
      border-color: #60A5FA;
      color: #60A5FA;
    }

    .result-action-bar {
      display: flex;
      align-items: center;
      gap: 8px;
      width: 100%;
    }

    .btn-convert-again {
      flex: 1;
      min-width: 0;
      height: 36px;
      padding: 0 10px;
      border-radius: 8px;
      font-size: 12.5px;
      font-weight: 500;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      background: #FFFFFF;
      border: 1px solid #CBD5E1;
      color: #0F172A;
      cursor: pointer;
      transition: all 0.15s ease;
      box-sizing: border-box;
      white-space: nowrap;
      text-overflow: ellipsis;
      overflow: hidden;
    }

    :host-context([data-theme="dark"]) .btn-convert-again,
    [data-theme="dark"] .btn-convert-again {
      background: #18181B;
      border-color: rgba(255, 255, 255, 0.12);
      color: #F8FAFC;
    }

    .btn-convert-again:hover {
      border-color: var(--tool-accent, #2563EB);
      color: var(--tool-accent, #2563EB);
      background: #F8FAFC;
    }

    :host-context([data-theme="dark"]) .btn-convert-again:hover,
    [data-theme="dark"] .btn-convert-again:hover {
      border-color: #60A5FA;
      color: #60A5FA;
      background: #27272A;
    }

    .card-btn-save {
      width: 36px;
      height: 36px;
      min-width: 36px;
      border-radius: 8px;
      background: var(--tool-accent, #2563EB);
      color: #FFFFFF;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      border: none;
      padding: 0;
      box-sizing: border-box;
      transition: all 0.15s ease;
      flex-shrink: 0;
    }

    :host-context([data-theme="dark"]) .card-btn-save,
    [data-theme="dark"] .card-btn-save {
      background: var(--tool-accent, #3B82F6);
      color: #FFFFFF;
    }

    .card-btn-save:hover:not(:disabled) {
      filter: brightness(1.08);
    }

    .card-reorder-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 4px 2px 2px 2px;
    }

    .card-order-badge {
      display: inline-flex;
      align-items: center;
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 700;
      background: rgba(37, 99, 235, 0.12);
      color: var(--tool-accent, #1D4ED8);
    }

    :host-context([data-theme="dark"]) .card-order-badge,
    [data-theme="dark"] .card-order-badge {
      background: rgba(59, 130, 246, 0.22);
      color: #93C5FD;
    }

    .card-reorder-btns {
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }

    .card-reorder-btn {
      width: 26px;
      height: 26px;
      min-width: 26px;
      min-height: 26px;
      border-radius: 7px;
      border: 1px solid #CBD5E1;
      background: #FFFFFF;
      color: #0F172A;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      padding: 0;
      transition: border-color 0.15s ease, color 0.15s ease, background 0.15s ease;
    }

    :host-context([data-theme="dark"]) .card-reorder-btn,
    [data-theme="dark"] .card-reorder-btn {
      border-color: rgba(255, 255, 255, 0.16);
      background: #27272A;
      color: #F8FAFC;
    }

    .card-reorder-btn:hover:not(:disabled) {
      border-color: var(--tool-accent, #2563EB);
      color: var(--tool-accent, #2563EB);
    }

    .card-reorder-btn:disabled {
      opacity: 0.35;
      cursor: not-allowed;
    }

    .card-btn-share {
      width: 36px;
      height: 36px;
      min-width: 36px;
      border-radius: 8px;
      border: 1px solid #CBD5E1;
      background: #FFFFFF;
      color: #64748B;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: all 0.15s ease;
      padding: 0;
      box-sizing: border-box;
      flex-shrink: 0;
    }

    :host-context([data-theme="dark"]) .card-btn-share,
    [data-theme="dark"] .card-btn-share {
      background: #18181B;
      border-color: rgba(255, 255, 255, 0.12);
      color: #94A3B8;
    }

    .card-btn-share:hover {
      border-color: var(--tool-accent, #2563EB);
      color: var(--tool-accent, #2563EB);
    }

    :host-context([data-theme="dark"]) .card-btn-share:hover,
    [data-theme="dark"] .card-btn-share:hover {
      border-color: #60A5FA;
      color: #60A5FA;
    }

    .btn-change-format,
    .btn-retry {
      background: #F8FAFC;
      border: 1px solid #CBD5E1;
      color: #0F172A;
      width: 100%;
    }

    .btn-remove-failed {
      background: #FEE2E2;
      border: 1px solid #FECACA;
      color: #DC2626;
      width: 100%;
    }

    :host-context([data-theme="dark"]) .btn-change-format,
    :host-context([data-theme="dark"]) .btn-retry,
    [data-theme="dark"] .btn-change-format,
    [data-theme="dark"] .btn-retry {
      background: #18181B;
      border-color: rgba(255, 255, 255, 0.12);
      color: #F8FAFC;
    }

    :host-context([data-theme="dark"]) .btn-remove-failed,
    [data-theme="dark"] .btn-remove-failed {
      background: rgba(239, 68, 68, 0.15);
      border-color: rgba(239, 68, 68, 0.3);
      color: #F87171;
    }

    .btn-change-format:hover,
    .btn-retry:hover:not(:disabled) {
      border-color: var(--tool-accent, #2563EB);
      color: var(--tool-accent, #2563EB);
    }

    .btn-remove-failed:hover {
      background: #FCA5A5;
      color: #B91C1C;
    }

    :host-context([data-theme="dark"]) .btn-remove-failed:hover,
    [data-theme="dark"] .btn-remove-failed:hover {
      background: rgba(239, 68, 68, 0.25);
      color: #FCA5A5;
    }

    .btn-retry:disabled {
      opacity: 0.65;
      cursor: not-allowed;
    }

    .post-action-strip {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      margin-bottom: 8px;
      padding: 6px 8px;
      border-radius: 9px;
      background: #F8FAFC;
      border: 1px solid rgba(15, 23, 42, 0.08);
      min-width: 0;
    }

    :host-context([data-theme="dark"]) .post-action-strip,
    [data-theme="dark"] .post-action-strip {
      background: #202026;
      border-color: rgba(255, 255, 255, 0.1);
    }

    .post-validation-pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 11px;
      font-weight: 600;
      padding: 2px 7px;
      border-radius: 999px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      color: #475569;
      background: rgba(100, 116, 139, 0.12);
    }

    .post-validation-pill.is-valid {
      color: #047857;
      background: rgba(16, 185, 129, 0.14);
    }

    .post-validation-pill.is-warning {
      color: #B45309;
      background: rgba(245, 158, 11, 0.15);
    }

    .post-validation-pill.is-invalid {
      color: #B91C1C;
      background: rgba(239, 68, 68, 0.14);
    }

    :host-context([data-theme="dark"]) .post-validation-pill,
    [data-theme="dark"] .post-validation-pill {
      color: #CBD5E1;
      background: rgba(148, 163, 184, 0.16);
    }

    :host-context([data-theme="dark"]) .post-validation-pill.is-valid,
    [data-theme="dark"] .post-validation-pill.is-valid {
      color: #6EE7B7;
      background: rgba(16, 185, 129, 0.2);
    }

    :host-context([data-theme="dark"]) .post-validation-pill.is-warning,
    [data-theme="dark"] .post-validation-pill.is-warning {
      color: #FCD34D;
      background: rgba(245, 158, 11, 0.2);
    }

    :host-context([data-theme="dark"]) .post-validation-pill.is-invalid,
    [data-theme="dark"] .post-validation-pill.is-invalid {
      color: #FCA5A5;
      background: rgba(239, 68, 68, 0.2);
    }

    .card-compat-counts {
      font-size: 11px;
      font-weight: 600;
      color: #475569;
      white-space: nowrap;
      flex-shrink: 0;
    }

    :host-context([data-theme="dark"]) .card-compat-counts,
    [data-theme="dark"] .card-compat-counts {
      color: #CBD5E1;
    }

    .card-post-action-btn {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      height: 26px;
      padding: 0 9px;
      border-radius: 7px;
      border: 1px solid rgba(37, 99, 235, 0.28);
      background: var(--tool-accent-soft, #EFF6FF);
      color: #1D4ED8;
      font-size: 11.5px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
      flex-shrink: 0;
      transition: background 0.15s ease, border-color 0.15s ease;
    }

    .card-post-action-btn:hover:not(:disabled) {
      background: var(--tool-accent, #2563EB);
      color: #FFFFFF;
      border-color: var(--tool-accent, #2563EB);
    }

    .card-post-action-btn:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }

    :host-context([data-theme="dark"]) .card-post-action-btn,
    [data-theme="dark"] .card-post-action-btn {
      background: rgba(59, 130, 246, 0.18);
      border-color: rgba(96, 165, 250, 0.35);
      color: #93C5FD;
    }

    :host-context([data-theme="dark"]) .card-post-action-btn:hover:not(:disabled),
    [data-theme="dark"] .card-post-action-btn:hover:not(:disabled) {
      background: #3B82F6;
      color: #FFFFFF;
      border-color: #3B82F6;
    }

    .spinner-circle-xs {
      width: 12px;
      height: 12px;
      border: 2px solid rgba(255, 255, 255, 0.25);
      border-top-color: currentColor;
      border-radius: 50%;
      animation: spin 0.8s linear infinite;
    }
  `]
})
export class FileCardComponent implements OnInit, OnChanges, OnDestroy {
  readonly file = input.required<FileJobItem>();
  readonly isOutputScreen = input<boolean>(false);
  readonly postInspection = input<InspectedConversionOutput | null>(null);
  readonly positionIndex = input<number>(0);
  readonly totalCount = input<number>(1);
  readonly showReorder = input<boolean>(false);

  readonly remove = output<string>();
  readonly retry = output<string>();
  readonly changeFormat = output<string>();
  readonly convert = output<string>();
  readonly customize = output<string>();
  readonly move = output<{ fileId: string; direction: 'up' | 'down' }>();
  readonly preview = output<string>();
  readonly tileSelect = output<string>();
  readonly save = output<string>();
  readonly share = output<string>();
  readonly convertAgain = output<string>();
  readonly postAction = output<{ fileId: string; format: PostConversionFormat }>();
  readonly rename = output<{ fileId: string; newBaseName: string }>();

  readonly imagePreviewUrl = signal<string | null>(null);
  readonly outputPreviewUrl = signal<string | null>(null);
  readonly imageDimensions = signal<{ width: number; height: number } | null>(null);

  readonly isEditingName = signal<boolean>(false);
  readonly editNameValue = signal<string>('');
  readonly nameError = signal<string>('');
  readonly isShareSuccess = signal<boolean>(false);
  readonly isRetrying = signal<boolean>(false);
  readonly displayProgressPct = signal<number>(0);
  private retryCooldownTimer: any = null;
  private progressTickTimer: ReturnType<typeof setInterval> | null = null;
  private targetProgress = 0;
  private trickleTicks = 0;

  ngOnChanges(): void {
    this.syncProgressFromFile();
  }

  private syncProgressFromFile(): void {
    const f = this.file();
    const status = f.status;
    const raw = Math.max(0, Math.min(f.progress || 0, 100));

    if (status === 'ready') {
      this.stopProgressTicker();
      this.displayProgressPct.set(100);
      return;
    }
    if (status !== 'converting') {
      this.stopProgressTicker();
      this.displayProgressPct.set(0);
      return;
    }
    this.startOrUpdateProgressTicker(raw);
  }

  private startOrUpdateProgressTicker(backendPct: number): void {
    this.targetProgress = Math.max(this.targetProgress, backendPct > 0 ? backendPct : 1);
    if (this.displayProgressPct() === 0) {
      this.displayProgressPct.set(1);
    }
    if (this.progressTickTimer) return;

    this.progressTickTimer = setInterval(() => {
      const current = this.displayProgressPct();
      if (this.targetProgress >= 100) {
        if (current < 100) {
          const step = (100 - current) > 55 ? 2 : 1;
          this.displayProgressPct.set(Math.min(100, current + step));
        }
        return;
      }
      if (current < this.targetProgress) {
        this.trickleTicks = 0;
        this.displayProgressPct.set(Math.min(99, current + 1));
      } else if (current < 90) {
        this.trickleTicks++;
        if (this.trickleTicks >= 18) {
          this.trickleTicks = 0;
          this.displayProgressPct.set(current + 1);
        }
      }
    }, 12);
  }

  private stopProgressTicker(): void {
    if (this.progressTickTimer) {
      clearInterval(this.progressTickTimer);
      this.progressTickTimer = null;
    }
    this.targetProgress = 0;
    this.trickleTicks = 0;
  }

  ngOnInit(): void {
    this.syncProgressFromFile();
    const f = this.file();
    if (f.nativeFile && this.isImageInput()) {
      try {
        const url = URL.createObjectURL(f.nativeFile);
        this.imagePreviewUrl.set(url);

        const img = new Image();
        img.onload = () => {
          this.imageDimensions.set({ width: img.naturalWidth, height: img.naturalHeight });
        };
        img.src = url;
      } catch {
        // Fallback
      }
    }
    if (f.downloadUrl && this.isImageOutput()) {
      this.outputPreviewUrl.set(f.downloadUrl);
    }
  }

  ngOnDestroy(): void {
    this.stopProgressTicker();
    if (this.retryCooldownTimer) {
      clearTimeout(this.retryCooldownTimer);
      this.retryCooldownTimer = null;
    }
    const url = this.imagePreviewUrl();
    if (url && url.startsWith('blob:')) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // Safe disposal
      }
    }
  }

  readonly hasCustomOptions = computed<boolean>(() => {
    const f = this.file();
    const target = (f.customOptions?.targetFormat || f.targetFormat || '').toLowerCase();
    return hasApplicableCustomOptions(f.sourceFormat, target, f.customOptions, f.structureReport?.hasScannedPages);
  });

  readonly isCompleted = computed<boolean>(() => {
    const f = this.file();
    return f.status === 'ready' && Boolean(f.convertedSizeBytes || f.downloadUrl);
  });

  readonly isImageInput = computed<boolean>(() => {
    const ext = this.file().sourceFormat?.toLowerCase();
    return ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif', 'tiff', 'svg', 'avif', 'heic'].includes(ext);
  });

  readonly isImageOutput = computed<boolean>(() => {
    const ext = (this.file().customOptions?.targetFormat || this.file().targetFormat || '').toLowerCase();
    return ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif', 'tiff', 'svg', 'avif'].includes(ext);
  });

  readonly isImageDisplay = computed<boolean>(() => {
    if (this.isOutputScreen()) {
      if (this.file().sanitizedFileName?.toLowerCase().endsWith('.zip')) {
        return false;
      }
      return this.isImageOutput() && Boolean(this.outputPreviewUrl() || this.imagePreviewUrl());
    }
    return this.isImageInput() && Boolean(this.imagePreviewUrl());
  });

  isPreviewableFormat(fmt?: string): boolean {
    const ext = (fmt || this.file()?.customOptions?.targetFormat || this.file()?.targetFormat || '').toLowerCase().trim();
    return ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif', 'tiff', 'ico', 'avif', 'pdf', 'html', 'htm', 'md', 'markdown', 'txt'].includes(ext);
  }

  readonly isPreviewable = computed<boolean>(() => {
    return this.isPreviewableFormat();
  });

  readonly isPdfFormat = computed<boolean>(() => {
    return this.file().sourceFormat?.toLowerCase() === 'pdf';
  });

  readonly isPdfOutput = computed<boolean>(() => {
    const ext = (this.file().customOptions?.targetFormat || this.file().targetFormat || '').toLowerCase();
    return ext === 'pdf';
  });

  readonly isOfficeFormat = computed<boolean>(() => {
    const ext = this.file().sourceFormat?.toLowerCase();
    return ['docx', 'doc', 'xlsx', 'xls', 'pptx', 'ppt', 'odt', 'ods', 'odp', 'csv', 'tsv', 'rtf'].includes(ext);
  });

  readonly isOfficeOutput = computed<boolean>(() => {
    const ext = (this.file().customOptions?.targetFormat || this.file().targetFormat || '').toLowerCase();
    return ['docx', 'doc', 'xlsx', 'xls', 'pptx', 'ppt', 'odt', 'ods', 'odp', 'csv', 'tsv', 'rtf'].includes(ext);
  });

  getEffectiveFormat(): string {
    const f = this.file();
    if (this.isOutputScreen()) {
      if (f.sanitizedFileName?.toLowerCase().endsWith('.zip')) {
        return 'zip';
      }
      return (f.customOptions?.targetFormat || f.targetFormat || f.sourceFormat || 'file').toLowerCase();
    }
    return (f.sourceFormat || 'file').toLowerCase();
  }

  getFormatColorClass(): string {
    const fmt = this.getEffectiveFormat().trim().toLowerCase();
    if (fmt === 'zip') return 'is-doc';
    if (fmt === 'pdf') return 'is-pdf';
    if (['xlsx', 'xls', 'ods', 'csv', 'tsv', 'excel'].includes(fmt)) return 'is-sheet';
    if (['pptx', 'ppt', 'odp', 'powerpoint'].includes(fmt)) return 'is-presentation';
    if (['docx', 'doc', 'odt', 'rtf', 'txt', 'epub', 'word'].includes(fmt)) return 'is-doc';
    if (['md', 'markdown'].includes(fmt)) return 'is-markdown';
    if (fmt === 'json' || fmt === 'geojson') return 'is-json';
    if (fmt === 'html' || fmt === 'htm') return 'is-html';
    if (fmt === 'yaml' || fmt === 'yml' || fmt === 'ics') return 'is-yaml';
    if (fmt === 'xml' || fmt === 'vcf') return 'is-xml';
    if (fmt === 'gpx' || fmt === 'kml') return 'is-geo';
    if (fmt === 'srt') return 'is-srt';
    if (fmt === 'vtt') return 'is-vtt';
    if (['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif', 'tiff', 'svg', 'avif', 'heic'].includes(fmt)) return 'is-image';
    return 'is-neutral';
  }

  getFormatIconName(): string {
    const fmt = this.getEffectiveFormat().trim().toLowerCase();
    if (fmt === 'zip') return 'folder-archive';

    // 1. Explicit format mapping
    if (fmt === 'json') return 'file-braces';
    if (fmt === 'html' || fmt === 'htm') return 'code-xml';
    if (fmt === 'yaml' || fmt === 'yml') return 'file-sliders';

    // 2. File type icons & custom format SVGs
    if (['xlsx', 'xls', 'ods', 'csv', 'tsv', 'excel'].includes(fmt)) return 'file-spreadsheet';
    if (fmt === 'odp') return 'presentation';
    if (['png', 'jpg', 'jpeg', 'webp', 'bmp', 'tiff', 'svg', 'avif', 'heic', 'ico', 'gif'].includes(fmt)) return 'image';
    if (fmt === 'xml') return 'file-code';
    if (fmt === 'gpx') return 'land-plot';
    if (fmt === 'kml') return 'earth';

    // 3. Dedicated custom format SVGs (including pdf, txt, md/markdown, ppt/pptx/powerpoint, doc/docs/docx/word, geojson, ics)
    if (['doc', 'docs', 'docx', 'word', 'pdf', 'txt', 'md', 'markdown', 'ppt', 'pptx', 'powerpoint', 'odt', 'rtf', 'srt', 'vcf', 'vtt', 'epub', 'geojson', 'ics'].includes(fmt)) {
      return fmt;
    }
    return 'file';
  }

  getHeaderIconName(): string {
    return this.getFormatIconName();
  }

  getCenterIconName(): string {
    return this.getFormatIconName();
  }

  displayBadgeFormat(): string {
    const f = this.file();
    if (this.isOutputScreen()) {
      if (f.sanitizedFileName?.toLowerCase().endsWith('.zip')) {
        return 'zip';
      }
      return f.targetFormat || f.sourceFormat || 'FILE';
    }
    return f.sourceFormat || 'FILE';
  }

  isSmaller(): boolean {
    const f = this.file();
    return Boolean(f.convertedSizeBytes && f.sizeBytes && f.convertedSizeBytes < f.sizeBytes);
  }

  savingsPercent(): number {
    const f = this.file();
    if (!f.convertedSizeBytes || !f.sizeBytes || f.convertedSizeBytes >= f.sizeBytes) return 0;
    return Math.round(((f.sizeBytes - f.convertedSizeBytes) / f.sizeBytes) * 100);
  }

  nameWithoutExt(): string {
    const f = this.file();
    const raw = f.sanitizedFileName || f.originalFileName || '';
    const lastDot = raw.lastIndexOf('.');
    return lastDot > 0 ? raw.substring(0, lastDot) : raw;
  }

  fileExtension(): string {
    const f = this.file();
    if (this.isOutputScreen()) {
      if (f.sanitizedFileName?.toLowerCase().endsWith('.zip')) {
        return 'zip';
      }
      const target = (f.customOptions?.targetFormat || f.targetFormat || '').toLowerCase();
      if (target) return target;
    }
    const name = f.originalFileName || '';
    const lastDot = name.lastIndexOf('.');
    return lastDot > 0 ? name.substring(lastDot + 1) : (f.sourceFormat || 'file');
  }

  getOfficeIconName(): string {
    const ext = this.file().sourceFormat?.toLowerCase();
    if (['xlsx', 'xls', 'ods', 'csv', 'tsv'].includes(ext)) return 'table';
    if (['pptx', 'ppt', 'odp'].includes(ext)) return 'presentation';
    return 'file-text';
  }

  formattedSize(): string {
    const bytes = this.file().sizeBytes;
    return this.formatByteCount(bytes);
  }

  formattedConvertedSize(): string {
    const bytes = this.file().convertedSizeBytes || this.file().sizeBytes;
    return this.formatByteCount(bytes);
  }

  private formatByteCount(bytes: number): string {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  }

  outputDetailText(): string {
    const f = this.file();
    const orig = this.formattedSize();
    const out = this.formattedConvertedSize();
    const target = (f.targetFormat || '').toLowerCase();

    // Type 1: Image
    if (this.isImageOutput()) {
      const dims = this.imageDimensions() || f.dimensions;
      if (dims) {
        return `${orig} → ${out} · ${dims.width} × ${dims.height} px`;
      }
      return `${orig} → ${out}`;
    }

    // Type 2: Documents (doc, docx, pdf, odt, rtf, txt)
    if (['doc', 'docx', 'pdf', 'odt', 'rtf'].includes(target) || f.structureReport?.headingsCount) {
      const pages = f.pageCount || (f.structureReport?.chips ? Math.max(1, Math.round((f.structureReport.headingsCount || 1) / 3)) : null);
      if (pages) {
        return `${orig} → ${out} · ${pages} ${pages === 1 ? 'page' : 'pages'}`;
      }
      return `${orig} → ${out}`;
    }

    // Type 3: Spreadsheets & multi-sheet CSV/TSV ZIP exports (xls, xlsx, csv, tsv, ods)
    const rawTarget = (f.customOptions?.targetFormat || f.targetFormat || '').toLowerCase();
    const isMultiSheetDelimitedZip = target === 'zip' && ['csv', 'tsv'].includes(rawTarget);
    if (['xls', 'xlsx', 'ods', 'csv', 'tsv'].includes(target) || isMultiSheetDelimitedZip) {
      const sheets = f.archiveSheetNames?.length
        || f.spreadsheetMeta?.sheetCount
        || f.structureReport?.tablesCount
        || (target === 'csv' || target === 'tsv' ? 1 : null);
      const displayOut = isMultiSheetDelimitedZip ? `${rawTarget.toUpperCase()} ZIP` : out;
      if (sheets) {
        return `${orig} → ${displayOut} · ${sheets} ${sheets === 1 ? 'sheet' : 'sheets'}`;
      }
      return `${orig} → ${displayOut}`;
    }

    // Type 4: Presentations (ppt, pptx, odp)
    if (['ppt', 'pptx', 'odp'].includes(target)) {
      const slides = f.pageCount || 12;
      return `${orig} → ${out} · ${slides} slides`;
    }

    // Type 5: Text and data (json, xml, yaml, txt, csv)
    if (['json', 'xml', 'yaml', 'txt'].includes(target)) {
      return `${orig} → ${out}`;
    }

    return `${orig} → ${out}`;
  }

  startNameEdit(): void {
    this.editNameValue.set(this.nameWithoutExt());
    this.nameError.set('');
    this.isEditingName.set(true);
  }

  cancelFileNameEdit(): void {
    this.isEditingName.set(false);
    this.nameError.set('');
  }

  onNameInputChange(event: Event): void {
    const val = (event.target as HTMLInputElement).value;
    this.editNameValue.set(val);
    if (this.nameError() && val.trim().length > 0) {
      this.nameError.set('');
    }
  }

  saveFileName(): void {
    const trimmed = this.editNameValue().trim();
    if (!trimmed) {
      this.nameError.set('File name cannot be empty');
      return;
    }
    this.rename.emit({ fileId: this.file().fileId, newBaseName: trimmed });
    this.isEditingName.set(false);
    this.nameError.set('');
  }

  displayFileName(): string {
    const base = this.nameWithoutExt().replace(/^(out|in)-[a-zA-Z0-9]+-/, '');
    const ext = this.fileExtension();
    return ext ? `${base}.${ext}` : base;
  }

  onCardTileFocus(): void {
    if (!this.isOutputScreen() || !this.isCompleted() || this.isEditingName()) {
      return;
    }
    this.tileSelect.emit(this.file().fileId);
  }

  onCardTileClick(event: Event): void {
    if (!this.isOutputScreen() || !this.isCompleted() || this.isEditingName()) {
      return;
    }
    this.tileSelect.emit(this.file().fileId);
    const target = event.target as HTMLElement | null;
    if (target && target !== event.currentTarget && target.closest('button, input, a, .header-name-edit')) {
      return;
    }
    this.onPreviewClick();
  }

  onCardTileKeydown(event: Event): void {
    if (!this.isOutputScreen() || !this.isCompleted() || this.isEditingName()) {
      return;
    }
    const target = event.target as HTMLElement | null;
    if (target && target !== event.currentTarget && target.closest('button, input, a, .header-name-edit')) {
      return;
    }
    event.preventDefault();
    this.onPreviewClick();
  }

  onPreviewClick(): void {
    this.preview.emit(this.file().fileId);
  }

  readonly postActionFormat = computed<PostConversionFormat | null>(() => {
    if (!this.isOutputScreen() || !this.isCompleted()) return null;
    const fmt = this.getEffectiveFormat();
    return isPostConversionActionFormat(fmt) ? fmt : null;
  });

  readonly postActionLabel = computed<string>(() => {
    switch (this.postActionFormat()) {
      case 'ics':
        return 'Add to Google Calendar';
      case 'vcf':
        return 'Import Contacts';
      case 'geojson':
        return 'View Locations';
      default:
        return '';
    }
  });

  readonly postActionIcon = computed<string>(() => {
    switch (this.postActionFormat()) {
      case 'ics':
        return 'google-calendar';
      case 'vcf':
        return 'google-contacts';
      case 'geojson':
        return 'google-maps';
      default:
        return 'external-link';
    }
  });

  readonly postValidationBadge = computed<string>(() => {
    return formatRecordCountBadge(this.postInspection());
  });

  onPostActionClick(): void {
    const fmt = this.postActionFormat();
    if (!fmt || !this.postInspection()?.valid) return;
    this.postAction.emit({ fileId: this.file().fileId, format: fmt });
  }

  onSaveClick(): void {
    this.save.emit(this.file().fileId);
  }

  async shareCardItem(event: Event): Promise<void> {
    event.stopPropagation();
    const f = this.file();
    this.share.emit(f.fileId);

    const targetExt = (f.customOptions?.targetFormat || f.targetFormat || 'bin').toLowerCase();
    const rawBase = (f.sanitizedFileName || f.originalFileName).replace(/\.[^/.]+$/, '');
    const filename = `${rawBase}.${targetExt}`;

    if (f.downloadUrl) {
      // 1. Try native Web Share API with actual File
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        try {
          const res = await fetch(f.downloadUrl);
          const blob = await res.blob();
          const fileToShare = new File([blob], filename, { type: blob.type || 'application/octet-stream' });
          if (navigator.canShare && navigator.canShare({ files: [fileToShare] })) {
            await navigator.share({
              files: [fileToShare],
              title: filename,
            });
            this.isShareSuccess.set(true);
            setTimeout(() => this.isShareSuccess.set(false), 2000);
            return;
          } else if (f.downloadUrl.startsWith('http://') || f.downloadUrl.startsWith('https://')) {
            await navigator.share({
              title: filename,
              url: f.downloadUrl
            });
            this.isShareSuccess.set(true);
            setTimeout(() => this.isShareSuccess.set(false), 2000);
            return;
          }
        } catch (err) {
          if ((err as Error)?.name === 'AbortError') return;
        }
      }

      // 2. Fallback: Copy to clipboard
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        try {
          const res = await fetch(f.downloadUrl);
          const blob = await res.blob();
          if (blob.type === 'image/png' && typeof ClipboardItem !== 'undefined' && navigator.clipboard.write) {
            try {
              await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
              this.isShareSuccess.set(true);
              setTimeout(() => this.isShareSuccess.set(false), 2000);
              return;
            } catch {
              // Fallback to filename
            }
          }
          await navigator.clipboard.writeText(filename);
          this.isShareSuccess.set(true);
          setTimeout(() => this.isShareSuccess.set(false), 2000);
          return;
        } catch {
          // Fallback
        }
      }
    }

    this.isShareSuccess.set(true);
    setTimeout(() => this.isShareSuccess.set(false), 2000);
  }

  onRetryClick(): void {
    if (this.isRetrying()) return;
    this.isRetrying.set(true);
    this.retry.emit(this.file().fileId);
    this.retryCooldownTimer = setTimeout(() => {
      this.isRetrying.set(false);
      this.retryCooldownTimer = null;
    }, 2000);
  }

  processingStageLabel(): string {
    const stage = (this.file().processingStage || '').toUpperCase();
    switch (stage) {
      case 'UPLOADING': return 'Uploading...';
      case 'VALIDATING': return 'Validating...';
      case 'EXTRACTING': return 'Extracting content...';
      case 'VALIDATING_OUTPUT': return 'Validating output...';
      case 'COMPLETED': return 'Completed';
      default: return 'Converting...';
    }
  }

  errorCategory(): 'temporary' | 'engine' | 'file_problem' {
    const code = (this.file().errorCode || '').toUpperCase();
    const msg = (this.file().errorMessage || '').toLowerCase();

    if (code === 'UNSUPPORTED_PAIR' || code === 'ENGINE_NOT_READY' || code === 'ENGINE_UNAVAILABLE') {
      return 'engine';
    }
    if (
      code === 'PASSWORD_PROTECTED' || code === 'PASSWORD_REQUIRED' || code === 'ENCRYPTED' || code === 'ENCRYPTED_FILE' ||
      code === 'CORRUPT_FILE' || code === 'CORRUPTED_FILE' ||
      code === 'EMPTY_FILE' ||
      code === 'NO_TABLE_FOUND' || code === 'NO_SELECTABLE_TEXT' || code === 'NO_TEXT_FOUND' || code === 'INSUFFICIENT_CONTENT' ||
      code === 'NO_SUBTITLE_TIMESTAMPS' ||
      code === 'INVALID_WEBVTT' ||
      code === 'INVALID_SUBTITLE_FORMAT' ||
      code === 'SIGNATURE_MISMATCH' ||
      code === 'UNSUPPORTED_FILE' || code === 'NOT_OFFERED' || code === 'UNSUPPORTED_FORMAT' ||
      msg.includes('table') || msg.includes('read enough text') || msg.includes('valid timestamps') || msg.includes('password') || msg.includes('corrupt') || msg.includes('damaged') || msg.includes("can't convert")
    ) {
      return 'file_problem';
    }
    return 'temporary';
  }

  userErrorMessage(): string {
    const f = this.file();
    if (f.errorMessage) {
      const raw = f.errorMessage;
      if (raw.includes("no selectable text")) {
        return "This file has no selectable text, so this format can't be produced.";
      }
      if (raw.includes("format isn't available") || raw.includes("format is not available") || raw.includes("not available for")) {
        return "This format isn't available for this file yet. Choose another format.";
      }
      if (raw.includes("We couldn't find a table in this file") ||
          raw.includes("We couldn't read enough text") ||
          raw.includes("at least one slide") ||
          raw.includes("password protected")) {
        return raw;
      }
      if (raw.includes("couldn't finish this file")) {
        return "We couldn't finish this file. Try again.";
      }
    }

    const code = (f.errorCode || '').toUpperCase();
    const msg = (f.errorMessage || '').toLowerCase();

    // 1. Scanned file / No selectable text
    if (code === 'NO_SELECTABLE_TEXT' || code === 'NO_TEXT_FOUND' || msg.includes('no selectable text')) {
      return "This file has no selectable text, so this format can't be produced.";
    }

    // 2. Engine not ready / Unsupported pair
    if (code === 'UNSUPPORTED_PAIR' || code === 'ENGINE_NOT_READY' || code === 'ENGINE_UNAVAILABLE') {
      return "This format isn't available for this file yet. Choose another format.";
    }

    // 3. File problem
    if (code === 'PASSWORD_PROTECTED' || code === 'PASSWORD_REQUIRED' || code === 'ENCRYPTED' || code === 'ENCRYPTED_FILE' || msg.includes('password')) {
      return 'This file is password protected.';
    }
    if (code === 'CORRUPT_FILE' || code === 'CORRUPTED_FILE' || msg.includes('corrupt') || msg.includes('damaged')) {
      return 'This file is corrupted or unreadable.';
    }
    if (code === 'EMPTY_FILE') {
      return 'This file is empty.';
    }
    if (code === 'NOT_OFFERED' || code === 'UNSUPPORTED_FORMAT' || msg.includes("can't convert")) {
      return "This format isn't available for this file yet. Choose another format.";
    }
    if (code === 'UNSUPPORTED_FILE') {
      return 'This file format is not supported.';
    }

    if (f.errorMessage && !f.errorMessage.includes('Exception') && !f.errorMessage.includes('Error:') && !f.errorMessage.includes('java.')) {
      return f.errorMessage;
    }

    // 4. Temporary failure (default)
    return "We couldn't finish this file. Try again.";
  }

  isRetryable(): boolean {
    return this.errorCategory() === 'temporary';
  }
}
