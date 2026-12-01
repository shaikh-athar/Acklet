// client/apps/tool-docs/src/app/components/doc-block-renderer/doc-block-renderer.component.ts

import { Component, Input, Output, EventEmitter, ChangeDetectionStrategy, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DomSanitizer, SafeHtml, SafeResourceUrl } from '@angular/platform-browser';
import { DocBlock, MediaCropRect, MediaLayout, BlockTextFormat } from '../../models/doc.model';
import { renderInlineHtml } from '../../utils/inline-format.util';
import { getCodeLanguageLabel, highlightCodeHtml, resolveCodeLanguage } from '../../utils/syntax-highlight.util';
import { DocsTooltipComponent } from '../docs-tooltip/docs-tooltip.component';
import { ToolSectionPreviewComponent } from '../tool-section-preview/tool-section-preview.component';

export function quantizeRotatedAspectRatio(naturalWidth: number, naturalHeight: number): string {
  if (!naturalWidth || !naturalHeight) return '1';
  const clamped = Math.max(0.4, Math.min(2.5, Math.round((naturalHeight / naturalWidth) * 20) / 20));
  return Number(clamped.toFixed(2)).toString();
}

export function hasActiveCrop(cropRect: MediaCropRect | undefined | null): cropRect is MediaCropRect {
  if (!cropRect) return false;
  return (
    cropRect.width > 0 &&
    cropRect.height > 0 &&
    (cropRect.x > 0.2 || cropRect.y > 0.2 || cropRect.width < 99.8 || cropRect.height < 99.8)
  );
}

export function getMediaCropFrameStyle(block: DocBlock): Record<string, string | null> {
  const c = block.cropRect;
  if (!hasActiveCrop(c)) return {};
  const natRatio = c.naturalRatio && c.naturalRatio > 0 ? c.naturalRatio : 1.5;
  const croppedRatio = (natRatio * c.width) / c.height;
  return {
    aspectRatio: croppedRatio.toFixed(4),
    height: block.heightPx ? `${block.heightPx}px` : null,
    width: block.heightPx ? 'auto' : '100%',
    maxWidth: '100%'
  };
}

export function getMediaCropImgStyle(block: DocBlock): Record<string, string | null> {
  const c = block.cropRect;
  if (!hasActiveCrop(c)) return {};
  const safeW = Math.max(5, c.width);
  const safeH = Math.max(5, c.height);
  return {
    width: `${(10000 / safeW).toFixed(4)}%`,
    height: `${(10000 / safeH).toFixed(4)}%`,
    left: `${(-(c.x * 100) / safeW).toFixed(4)}%`,
    top: `${(-(c.y * 100) / safeH).toFixed(4)}%`
  };
}

export function getMediaRotationFlipTransform(block: DocBlock): string | null {
  const parts: string[] = [];
  if (block.rotation) parts.push(`rotate(${block.rotation}deg)`);
  if (block.flipH) parts.push('scaleX(-1)');
  return parts.length > 0 ? parts.join(' ') : null;
}

@Component({
  selector: 'app-doc-block-renderer',
  standalone: true,
  imports: [CommonModule, DocsTooltipComponent, ToolSectionPreviewComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <article class="docs-blocks-container" [class.docs-blocks-container--interactive]="interactive">
      @for (block of blocks; track block.id; let idx = $index) {
        <div
          class="docs-block-wrapper"
          [attr.data-block-id]="block.id"
          [attr.data-block-type]="block.type"
          [attr.data-block-font]="block.fontFamily && block.fontFamily !== 'default' ? block.fontFamily : null"
          [class.docs-block-wrapper--clickable]="interactive"
          (click)="onBlockClick(block.id, $event)"
        >
          <!-- ── HEADING 1 ─────────────────────────────────────────────── -->
          @if (block.type === 'heading1') {
            <h2 class="docs-block__heading1" [innerHTML]="formatInline(block.text || '', block.formats)"></h2>
          }

          <!-- ── HEADING 2 ─────────────────────────────────────────────── -->
          @else if (block.type === 'heading2') {
            <h3 class="docs-block__heading2" [innerHTML]="formatInline(block.text || '', block.formats)"></h3>
          }

          <!-- ── HEADING 3 ─────────────────────────────────────────────── -->
          @else if (block.type === 'heading3') {
            <h4 class="docs-block__heading3" [innerHTML]="formatInline(block.text || '', block.formats)"></h4>
          }

          <!-- ── PARAGRAPH ─────────────────────────────────────────────── -->
          @else if (block.type === 'paragraph') {
            <p class="docs-block__paragraph" [innerHTML]="formatInline(block.text || '', block.formats)"></p>
          }

          <!-- ── QUOTE ─────────────────────────────────────────────────── -->
          @else if (block.type === 'quote') {
            <blockquote class="docs-block__quote">
              <p [innerHTML]="formatInline(block.text || '', block.formats)"></p>
            </blockquote>
          }

          <!-- ── CHECKLIST ─────────────────────────────────────────────── -->
          @else if (block.type === 'checklist') {
            <ul class="docs-block__checklist">
              @for (item of block.checklistItems || []; track item.id || $index) {
                <li class="docs-block__checklist-item" [class.docs-block__checklist-item--checked]="item.checked">
                  <span class="docs-block__checklist-box" aria-hidden="true">{{ item.checked ? '☑' : '☐' }}</span>
                  <span class="docs-block__checklist-label" [innerHTML]="formatInline(item.text)"></span>
                </li>
              }
            </ul>
          }

          <!-- ── TABLE ─────────────────────────────────────────────────── -->
          @else if (block.type === 'table') {
            <div class="docs-block__table-wrapper">
              <table class="docs-block__table">
                @if (block.tableData?.headerRow && block.tableData?.rows && block.tableData!.rows.length > 0) {
                  <thead>
                    <tr>
                      @for (cell of block.tableData!.rows[0]; track $index) {
                        <th [attr.data-align]="block.tableData?.alignments?.[$index] || 'left'" [innerHTML]="formatInline(cell)"></th>
                      }
                    </tr>
                  </thead>
                  <tbody>
                    @for (row of block.tableData!.rows.slice(1); track $index) {
                      <tr>
                        @for (cell of row; track $index) {
                          <td [attr.data-align]="block.tableData?.alignments?.[$index] || 'left'" [innerHTML]="formatInline(cell)"></td>
                        }
                      </tr>
                    }
                  </tbody>
                } @else {
                  <tbody>
                    @for (row of block.tableData?.rows || []; track $index) {
                      <tr>
                        @for (cell of row; track $index) {
                          <td [attr.data-align]="block.tableData?.alignments?.[$index] || 'left'" [innerHTML]="formatInline(cell)"></td>
                        }
                      </tr>
                    }
                  </tbody>
                }
              </table>
            </div>
          }

          <!-- ── TOGGLE / COLLAPSIBLE ─────────────────────────────────── -->
          @else if (block.type === 'toggle') {
            <details class="docs-block__toggle" [open]="block.toggleOpen">
              <summary class="docs-block__toggle-summary">{{ block.toggleTitle || 'Toggle section' }}</summary>
              <div class="docs-block__toggle-content" [innerHTML]="formatInline(block.text || '')"></div>
            </details>
          }

          <!-- ── FILE ATTACHMENT ───────────────────────────────────────── -->
          @else if (block.type === 'file') {
            <div class="docs-block__file-card">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                <path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/>
                <polyline points="14 2 14 8 20 8"/>
              </svg>
              <div class="docs-block__file-info">
                <span class="docs-block__file-name">{{ block.fileName || 'Attachment' }}</span>
                @if (block.fileSize) {
                  <span class="docs-block__file-size">{{ formatFileSize(block.fileSize) }}</span>
                }
              </div>
              @if (block.fileUrl) {
                <a [href]="block.fileUrl" download class="docs-block__file-download" aria-label="Download attachment">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                    <polyline points="7 10 12 15 17 10"/>
                    <line x1="12" y1="15" x2="12" y2="3"/>
                  </svg>
                </a>
              }
            </div>
          }

          <!-- ── BULLET LIST ───────────────────────────────────────────── -->
          @else if (block.type === 'bullet_list') {
            <ul class="docs-block__bullet-list">
              @for (item of block.items || []; track $index) {
                <li
                  [attr.data-level]="block.itemLevels?.[$index] || 0"
                  [class.docs-block__list-item--indent-1]="(block.itemLevels?.[$index] || 0) === 1"
                  [class.docs-block__list-item--indent-2]="(block.itemLevels?.[$index] || 0) === 2"
                  [class.docs-block__list-item--indent-3]="(block.itemLevels?.[$index] || 0) === 3"
                  [class.docs-block__list-item--indent-4]="(block.itemLevels?.[$index] || 0) === 4"
                  [class.docs-block__list-item--indent-5]="(block.itemLevels?.[$index] || 0) === 5"
                  [innerHTML]="formatInline(item)"
                ></li>
              }
            </ul>
          }

          <!-- ── NUMBERED LIST ─────────────────────────────────────────── -->
          @else if (block.type === 'numbered_list') {
            <ol class="docs-block__numbered-list">
              @for (item of block.items || []; track $index) {
                <li
                  [attr.data-level]="block.itemLevels?.[$index] || 0"
                  [class.docs-block__list-item--indent-1]="(block.itemLevels?.[$index] || 0) === 1"
                  [class.docs-block__list-item--indent-2]="(block.itemLevels?.[$index] || 0) === 2"
                  [class.docs-block__list-item--indent-3]="(block.itemLevels?.[$index] || 0) === 3"
                  [class.docs-block__list-item--indent-4]="(block.itemLevels?.[$index] || 0) === 4"
                  [class.docs-block__list-item--indent-5]="(block.itemLevels?.[$index] || 0) === 5"
                  [innerHTML]="formatInline(item)"
                ></li>
              }
            </ol>
          }

          <!-- ── CODE BLOCK ────────────────────────────────────────────── -->
          @else if (block.type === 'code') {
            <div class="docs-block__code-box">
              <div class="docs-block__code-header">
                <div class="docs-block__code-lang-wrap">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <polyline points="16 18 22 12 16 6" />
                    <polyline points="8 6 2 12 8 18" />
                  </svg>
                  <span class="docs-block__code-lang">{{ getDisplayCodeLanguage(block) }}</span>
                </div>
                <div class="docs-block__code-actions">
                  <button
                    type="button"
                    class="docs-editor__code-action-btn"
                    [class.docs-editor__code-action-btn--active]="isCodeBlockWrapped(block)"
                    (click)="toggleCodeWrap(block, $event)"
                    [attr.aria-label]="isCodeBlockWrapped(block) ? 'Disable line wrap' : 'Wrap lines'"
                    [attr.aria-pressed]="isCodeBlockWrapped(block)"
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <line x1="3" y1="6" x2="21" y2="6" />
                      <path d="M3 12h15a3 3 0 1 1 0 6h-4" />
                      <polyline points="16 16 14 18 16 20" />
                      <line x1="3" y1="18" x2="10" y2="18" />
                    </svg>
                    <docs-tooltip [text]="isCodeBlockWrapped(block) ? 'Disable line wrap' : 'Wrap lines'" />
                  </button>
                  <button
                    type="button"
                    class="docs-block__code-copy"
                    (click)="copyCode(block.text || '', block.id, $event)"
                    aria-label="Copy code"
                  >
                    @if (copiedBlockId() === block.id) {
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    } @else {
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                      </svg>
                    }
                    <docs-tooltip [text]="copiedBlockId() === block.id ? 'Copied' : 'Copy code'" />
                  </button>
                </div>
              </div>
              <pre
                class="docs-block__code-content"
                [class.docs-block__code-content--wrap]="isCodeBlockWrapped(block)"
              ><code [innerHTML]="formatCodeHtml(block)"></code></pre>
            </div>
          }

          <!-- ── DIVIDER ───────────────────────────────────────────────── -->
          @else if (block.type === 'divider') {
            <div class="docs-block__divider-wrap">
              <hr class="docs-block__divider" />
            </div>
          }

          <!-- ── CALLOUT ───────────────────────────────────────────────── -->
          @else if (block.type === 'callout') {
            <div
              class="docs-block__callout"
              [class.docs-block__callout--tip]="block.calloutType === 'tip'"
              [class.docs-block__callout--warning]="block.calloutType === 'warning'"
            >
              <div class="docs-block__callout-icon">
                @if (block.calloutType === 'warning') {
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
                    <line x1="12" y1="9" x2="12" y2="13" />
                    <line x1="12" y1="17" x2="12.01" y2="17" />
                  </svg>
                } @else if (block.calloutType === 'tip') {
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <circle cx="12" cy="12" r="10" />
                    <line x1="12" y1="16" x2="12" y2="12" />
                    <line x1="12" y1="8" x2="12.01" y2="8" />
                  </svg>
                } @else {
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <circle cx="12" cy="12" r="10" />
                    <line x1="12" y1="16" x2="12" y2="12" />
                    <line x1="12" y1="8" x2="12.01" y2="8" />
                  </svg>
                }
              </div>
              <div class="docs-block__callout-text" [innerHTML]="formatInline(block.text || '')"></div>
            </div>
          }

          <!-- ── IMAGE ─────────────────────────────────────────────────── -->
          @else if (block.type === 'image') {
            <figure
              class="docs-block__media docs-block__media--image"
              [class.docs-block__media--inset]="!block.layout || block.layout === 'inset'"
              [class.docs-block__media--wide]="block.layout === 'wide'"
              [class.docs-block__media--full]="block.layout === 'full'"
              [class.docs-block__media--twoup]="block.layout === 'two_up'"
              [class.docs-block__media--threeup]="block.layout === 'three_up'"
              [class.docs-block__media--gallery]="block.layout === 'gallery'"
              [class.docs-block__media--align-left]="block.align === 'left'"
              [class.docs-block__media--align-center]="!block.align || block.align === 'center'"
              [class.docs-block__media--align-right]="block.align === 'right'"
              [style.maxWidth.px]="block.widthPx || null"
            >
              @if (block.layout === 'two_up' || block.layout === 'three_up' || block.layout === 'gallery') {
                <div
                  class="docs-block__gallery-grid"
                  [class.docs-block__gallery-grid--twoup]="block.layout === 'two_up'"
                  [class.docs-block__gallery-grid--threeup]="block.layout === 'three_up'"
                  [class.docs-block__gallery-grid--gallery]="block.layout === 'gallery'"
                >
                  @for (img of (block.images && block.images.length ? block.images : [{ url: block.url || '', alt: block.alt || '', caption: block.caption }]); track $index) {
                    <div class="docs-block__gallery-item">
                      <img
                        [src]="img.url"
                        [alt]="img.alt || 'Story illustration'"
                        loading="lazy"
                        class="docs-block__image-elem"
                        [class.docs-block__image-elem--rot-90]="block.rotation === 90"
                        [class.docs-block__image-elem--rot-180]="block.rotation === 180"
                        [class.docs-block__image-elem--rot-270]="block.rotation === 270"
                      />
                    </div>
                  }
                </div>
              } @else if (hasCrop(block)) {
                <div
                  class="docs-block__crop-frame docs-editor__crop-frame"
                  [class.docs-block__image-elem--radius-sharp]="block.radius === 'sharp'"
                  [class.docs-block__image-elem--radius-soft]="!block.radius || block.radius === 'soft'"
                  [class.docs-block__image-elem--radius-rounded]="block.radius === 'rounded'"
                  [class.docs-block__image-elem--radius-pill]="block.radius === 'pill'"
                  [ngStyle]="cropFrameStyle(block)"
                  [style.transform]="mediaTransform(block)"
                >
                  <img
                    [src]="block.url"
                    [alt]="block.alt || 'Story illustration'"
                    loading="lazy"
                    (load)="onMediaImageLoad(block.id, $event)"
                    class="docs-editor__crop-img"
                    [ngStyle]="cropImgStyle(block)"
                  />
                </div>
              } @else {
                <div
                  class="docs-block__media-wrapper"
                  [class.docs-block__media-wrapper--quarter]="block.rotation === 90 || block.rotation === 270"
                  [attr.data-rot-ratio]="(block.rotation === 90 || block.rotation === 270) ? getMediaRotatedAspectRatioBucket(block.id) : null"
                >
                  <img
                    [src]="block.url"
                    [alt]="block.alt || 'Story illustration'"
                    loading="lazy"
                    (load)="onMediaImageLoad(block.id, $event)"
                    class="docs-block__image-elem"
                    [class.docs-block__image-elem--rot-90]="block.rotation === 90"
                    [class.docs-block__image-elem--rot-180]="block.rotation === 180"
                    [class.docs-block__image-elem--rot-270]="block.rotation === 270"
                    [class.docs-block__image-elem--radius-sharp]="block.radius === 'sharp'"
                    [class.docs-block__image-elem--radius-soft]="!block.radius || block.radius === 'soft'"
                    [class.docs-block__image-elem--radius-rounded]="block.radius === 'rounded'"
                    [class.docs-block__image-elem--radius-pill]="block.radius === 'pill'"
                    [style.height.px]="block.heightPx || null"
                    [style.objectFit]="block.heightPx ? (block.mediaFit || 'cover') : null"
                    [style.transform]="mediaTransform(block)"
                  />
                </div>
              }

              @if (block.caption) {
                <figcaption class="docs-block__caption">{{ block.caption }}</figcaption>
              }
            </figure>
          }

          <!-- ── VIDEO ─────────────────────────────────────────────────── -->
          @else if (block.type === 'video') {
            <figure
              class="docs-block__media docs-block__media--video"
              [class.docs-block__media--inset]="!block.layout || block.layout === 'inset'"
              [class.docs-block__media--wide]="block.layout === 'wide'"
              [class.docs-block__media--full]="block.layout === 'full'"
              [class.docs-block__media--align-left]="block.align === 'left'"
              [class.docs-block__media--align-center]="!block.align || block.align === 'center'"
              [class.docs-block__media--align-right]="block.align === 'right'"
              [style.maxWidth.px]="block.widthPx || null"
            >
              @if (block.embedType === 'youtube' || block.embedType === 'vimeo') {
                <div
                  class="docs-block__video-embed-box"
                  [class.docs-block__image-elem--radius-sharp]="block.radius === 'sharp'"
                  [class.docs-block__image-elem--radius-soft]="!block.radius || block.radius === 'soft'"
                  [class.docs-block__image-elem--radius-rounded]="block.radius === 'rounded'"
                  [class.docs-block__image-elem--radius-pill]="block.radius === 'pill'"
                  [style.height.px]="block.heightPx || null"
                  [style.paddingBottom]="block.heightPx ? '0' : null"
                >
                  <iframe
                    [src]="getEmbedUrl(block)"
                    sandbox="allow-scripts allow-same-origin allow-presentation"
                    loading="lazy"
                    frameborder="0"
                    allowfullscreen
                    class="docs-block__video-iframe"
                  ></iframe>
                </div>
              } @else {
                <video
                  [src]="block.url"
                  [poster]="block.posterUrl || null"
                  controls
                  preload="metadata"
                  playsinline
                  class="docs-block__video-elem"
                  [class.docs-block__image-elem--radius-sharp]="block.radius === 'sharp'"
                  [class.docs-block__image-elem--radius-soft]="!block.radius || block.radius === 'soft'"
                  [class.docs-block__image-elem--radius-rounded]="block.radius === 'rounded'"
                  [class.docs-block__image-elem--radius-pill]="block.radius === 'pill'"
                  [style.height.px]="block.heightPx || null"
                  [style.objectFit]="block.heightPx ? (block.mediaFit || 'contain') : null"
                ></video>
              }

              @if (block.caption) {
                <figcaption class="docs-block__caption">{{ block.caption }}</figcaption>
              }
            </figure>
          }

          <!-- ── EXTERNAL LINK CARD ────────────────────────────────────── -->
          @else if (block.type === 'link_card') {
            @if (block.url) {
              <a [href]="block.url" target="_blank" rel="noopener noreferrer" class="docs-block__link-card">
                <div class="docs-block__link-card-body">
                  <strong class="docs-block__link-card-title">{{ block.linkTitle || block.text || block.url }}</strong>
                  @if (block.linkDescription) {
                    <span class="docs-block__link-card-desc">{{ block.linkDescription }}</span>
                  }
                  <span class="docs-block__link-card-url">{{ block.url }}</span>
                </div>
                <span aria-hidden="true">↗</span>
              </a>
            }
          }

          <!-- ── BUTTON CTA ────────────────────────────────────────────── -->
          @else if (block.type === 'button_cta') {
            @if (block.url) {
              <div class="docs-block__button-wrap">
                <a
                  [href]="block.url"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="docs-button docs-button--md"
                  [class.docs-button--primary]="!block.buttonStyle || block.buttonStyle === 'primary'"
                  [class.docs-button--secondary]="block.buttonStyle === 'secondary'"
                  [class.docs-button--ghost]="block.buttonStyle === 'outline'"
                >
                  {{ block.text || block.linkTitle || 'Open Link' }} ↗
                </a>
              </div>
            }
          }

          <!-- ── DIAGRAM / WORKFLOW IMAGE ──────────────────────────────── -->
          @else if (block.type === 'diagram') {
            @if (block.url) {
              <figure class="docs-block__media docs-block__media--wide docs-block__diagram">
                <div class="docs-block__media-wrapper">
                  <img [src]="block.url" [alt]="block.alt || block.caption || 'Workflow diagram'" loading="lazy" class="docs-block__image-elem" />
                </div>
                @if (block.caption) {
                  <figcaption class="docs-block__caption">{{ block.caption }}</figcaption>
                }
              </figure>
            }
          }

          <!-- ── PRESENTATION / SLIDES / GENERIC EMBED ─────────────────── -->
          @else if (block.type === 'presentation' || block.type === 'embed') {
            @if (block.url) {
              <figure class="docs-block__media docs-block__media--wide">
                <div class="docs-block__video-embed-box">
                  <iframe
                    [src]="getSafeIframeUrl(block.url)"
                    sandbox="allow-scripts allow-same-origin allow-presentation"
                    loading="lazy"
                    frameborder="0"
                    allowfullscreen
                    [title]="block.caption || block.linkTitle || 'Embedded presentation'"
                    class="docs-block__video-iframe"
                  ></iframe>
                </div>
                @if (block.caption) {
                  <figcaption class="docs-block__caption">{{ block.caption }}</figcaption>
                }
              </figure>
            }
          }

          <!-- ── MODULAR SECTION BLOCK (Overview, FAQ, Pros & Cons, Pricing, etc.) ── -->
          @else if (block.type === 'tool_section' && block.toolSection) {
            @if (block.toolSection.type === 'custom' && block.toolSection.blocks?.length) {
              <app-doc-block-renderer [blocks]="block.toolSection.blocks" />
            } @else {
              <app-tool-section-preview [section]="block.toolSection" />
            }
          }
        </div>
      }
    </article>
  `
})
export class DocBlockRendererComponent {
  @Input() blocks: DocBlock[] = [];
  @Input() interactive: boolean = false;
  @Output() blockClick = new EventEmitter<{ blockId: string; offset?: number }>();

  readonly copiedBlockId = signal<string | null>(null);
  private readonly mediaRotRatioBuckets = signal<Record<string, string>>({});
  private readonly codeWrapOverrides = signal<Record<string, boolean>>({});

  constructor(private sanitizer: DomSanitizer) {}

  getDisplayCodeLanguage(block: DocBlock): string {
    return getCodeLanguageLabel(resolveCodeLanguage(block.text, block.codeLanguage));
  }

  formatCodeHtml(block: DocBlock): SafeHtml {
    return this.sanitizer.bypassSecurityTrustHtml(
      highlightCodeHtml(block.text || '', block.codeLanguage, block.codeSyntaxCheck !== false)
    );
  }

  isCodeBlockWrapped(block: DocBlock): boolean {
    const override = this.codeWrapOverrides()[block.id];
    return override !== undefined ? override : !!block.codeWrap;
  }

  toggleCodeWrap(block: DocBlock, event: MouseEvent): void {
    event.stopPropagation();
    const next = !this.isCodeBlockWrapped(block);
    this.codeWrapOverrides.update(prev => ({ ...prev, [block.id]: next }));
  }

  onMediaImageLoad(blockId: string, event: Event): void {
    const img = event.target as HTMLImageElement | null;
    if (!img || !img.naturalWidth || !img.naturalHeight) return;
    const bucket = quantizeRotatedAspectRatio(img.naturalWidth, img.naturalHeight);
    if (this.mediaRotRatioBuckets()[blockId] === bucket) return;
    this.mediaRotRatioBuckets.update(prev => ({ ...prev, [blockId]: bucket }));
  }

  getMediaRotatedAspectRatioBucket(blockId: string): string {
    return this.mediaRotRatioBuckets()[blockId] || '1';
  }

  hasCrop(block: DocBlock): boolean {
    return hasActiveCrop(block.cropRect);
  }

  cropFrameStyle(block: DocBlock): Record<string, string | null> {
    return getMediaCropFrameStyle(block);
  }

  cropImgStyle(block: DocBlock): Record<string, string | null> {
    return getMediaCropImgStyle(block);
  }

  mediaTransform(block: DocBlock): string | null {
    return getMediaRotationFlipTransform(block);
  }

  onBlockClick(blockId: string, event: MouseEvent): void {
    if (!this.interactive) return;
    this.blockClick.emit({ blockId });
  }

  copyCode(code: string, blockId: string, event: MouseEvent): void {
    event.stopPropagation();
    if (!code) return;
    navigator.clipboard.writeText(code).then(() => {
      this.copiedBlockId.set(blockId);
      setTimeout(() => {
        if (this.copiedBlockId() === blockId) {
          this.copiedBlockId.set(null);
        }
      }, 2000);
    }).catch(() => {});
  }

  formatInline(text: string, formats?: BlockTextFormat[]): SafeHtml {
    if (!text) return '';
    return this.sanitizer.bypassSecurityTrustHtml(renderInlineHtml(text, formats));
  }

  formatFileSize(bytes: number): string {
    if (!bytes) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  getEmbedUrl(block: DocBlock): SafeResourceUrl {
    let url = '';
    if (block.embedType === 'youtube') {
      const id = block.embedId || this.extractYoutubeId(block.url || '');
      url = `https://www.youtube-nocookie.com/embed/${id}?rel=0`;
    } else if (block.embedType === 'vimeo') {
      const id = block.embedId || this.extractVimeoId(block.url || '');
      url = `https://player.vimeo.com/video/${id}?dnt=1`;
    }
    return this.sanitizer.bypassSecurityTrustResourceUrl(url);
  }

  getSafeIframeUrl(rawUrl: string): SafeResourceUrl {
    const trimmed = (rawUrl || '').trim();
    if (!/^https?:\/\//i.test(trimmed)) {
      return this.sanitizer.bypassSecurityTrustResourceUrl('about:blank');
    }
    return this.sanitizer.bypassSecurityTrustResourceUrl(trimmed);
  }

  private extractYoutubeId(url: string): string {
    const match = url.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=))([\w-]{11})/);
    return match ? match[1] : url;
  }

  private extractVimeoId(url: string): string {
    const match = url.match(/vimeo\.com\/(?:video\/)?(\d+)/);
    return match ? match[1] : url;
  }
}
