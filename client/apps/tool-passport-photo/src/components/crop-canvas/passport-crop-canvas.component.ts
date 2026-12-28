// apps/tool-passport-photo/src/components/crop-canvas/passport-crop-canvas.component.ts
import {
  Component,
  ChangeDetectionStrategy,
  input,
  output,
  computed,
  signal,
  viewChild,
  ElementRef,
  effect
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { CropRect } from '../../models/passport-photo.models';
import {
  CropHandle,
  clampCropRect,
  resizeCropFromHandle,
  applyZoomToCropRect
} from '../../utils/crop-math.util';

import { TranslocoPipe } from '@jsverse/transloco';
type DragMode =
  | { type: 'move'; startX: number; startY: number; startRect: CropRect }
  | { type: 'resize'; handle: CropHandle; startX: number; startY: number; startRect: CropRect };

@Component({
  selector: 'app-passport-crop-canvas',
  standalone: true,
  imports: [CommonModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="crop-stage-outer">
      <div
        #imageBox
        class="crop-image-wrapper"
        [style.aspectRatio]="imageAspectCss()"
      >
        <canvas
          #displayCanvas
          class="crop-source-canvas"
          role="img"
          [attr.aria-label]="'Uploaded photo ready for cropping, ' + imageWidth() + ' by ' + imageHeight() + ' pixels'"
        ></canvas>

        <!-- Interactive Aspect-Locked Crop Frame -->
        <div
          class="crop-box"
          tabindex="0"
          role="application"
          [attr.aria-label]="'passport-photo.passportCropCanvas.passportCropFrameUseArrowKeys' | transloco"
          aria-describedby="crop-keyboard-hint"
          [style.left.%]="leftPct()"
          [style.top.%]="topPct()"
          [style.width.%]="widthPct()"
          [style.height.%]="heightPct()"
          (pointerdown)="onMoveStart($event)"
          (keydown)="onKeyDown($event)"
        >
          <!-- Rule of thirds hairlines -->
          <div class="thirds-grid" aria-hidden="true">
            <span class="grid-v v1"></span>
            <span class="grid-v v2"></span>
            <span class="grid-h h1"></span>
            <span class="grid-h h2"></span>
          </div>

          <!-- Face & Head Alignment Oval Overlay -->
          @if (showFaceGuide()) {
            <svg
              class="face-guide-svg"
              viewBox="0 0 200 240"
              preserveAspectRatio="xMidYMid meet"
              aria-hidden="true"
            >
              <!-- Crown guideline -->
              <line x1="56" y1="24" x2="144" y2="24" class="guide-dashed" />
              <!-- Eye level guideline -->
              <line x1="34" y1="102" x2="166" y2="102" class="guide-eye-line" />
              <!-- Chin guideline -->
              <line x1="60" y1="176" x2="140" y2="176" class="guide-dashed" />
              <!-- Head oval -->
              <ellipse cx="100" cy="100" rx="52" ry="74" class="guide-oval" />
              <!-- Neck & shoulders contour -->
              <path
                d="M 28 238 C 36 196, 64 186, 100 186 C 136 186, 164 196, 172 238"
                class="guide-shoulders"
              />
            </svg>
          }

          <!-- Corner Resize Handles (28px touch hit area) -->
          <button
            type="button"
            class="crop-handle handle-nw"
            [attr.aria-label]="'passport-photo.passportCropCanvas.resizeCropFrameFromTopLeft' | transloco"
            (pointerdown)="onResizeStart($event, 'nw')"
          >
            <span class="handle-bracket"></span>
          </button>
          <button
            type="button"
            class="crop-handle handle-ne"
            [attr.aria-label]="'passport-photo.passportCropCanvas.resizeCropFrameFromTopRight' | transloco"
            (pointerdown)="onResizeStart($event, 'ne')"
          >
            <span class="handle-bracket"></span>
          </button>
          <button
            type="button"
            class="crop-handle handle-sw"
            [attr.aria-label]="'passport-photo.passportCropCanvas.resizeCropFrameFromBottomLeft' | transloco"
            (pointerdown)="onResizeStart($event, 'sw')"
          >
            <span class="handle-bracket"></span>
          </button>
          <button
            type="button"
            class="crop-handle handle-se"
            [attr.aria-label]="'passport-photo.passportCropCanvas.resizeCropFrameFromBottomRight' | transloco"
            (pointerdown)="onResizeStart($event, 'se')"
          >
            <span class="handle-bracket"></span>
          </button>
        </div>
      </div>
      <p id="crop-keyboard-hint" class="sr-only">
        {{ 'passport-photo.passportCropCanvas.dragInsideTheBoxToPosition' | transloco }}
      </p>
    </div>
  `,
  styles: [`
    :host {
      display: flex;
      flex: 1;
      width: 100%;
      min-height: 0;
      align-items: center;
      justify-content: center;
    }

    .crop-stage-outer {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      width: 100%;
      height: 100%;
      min-height: 280px;
      max-height: 500px;
      padding: 12px;
      border-radius: var(--ts-radius-inner, 16px);
      background: transparent;
      border: 1px dashed var(--border);
      overflow: hidden;
      user-select: none;
    }

    .crop-image-wrapper {
      position: relative;
      max-width: 100%;
      max-height: 470px;
      width: auto;
      height: auto;
      overflow: hidden;
      border-radius: 6px;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.25);
    }

    .crop-source-canvas {
      display: block;
      width: 100%;
      height: 100%;
      max-width: 100%;
      max-height: 470px;
      object-fit: contain;
      pointer-events: none;
    }

    .crop-box {
      position: absolute;
      box-sizing: border-box;
      border: 2px solid var(--tool-accent, var(--accent, #3B82F6));
      box-shadow: 0 0 0 9999px rgba(9, 11, 16, 0.56);
      cursor: move;
      touch-action: none;
      outline: none;
    }

    .crop-box:focus-visible {
      outline: 2px solid #FFFFFF;
      outline-offset: 2px;
    }

    /* Rule of thirds grid */
    .thirds-grid {
      position: absolute;
      inset: 0;
      pointer-events: none;
    }

    .grid-v, .grid-h {
      position: absolute;
      background: rgba(255, 255, 255, 0.24);
    }

    .grid-v {
      top: 0;
      bottom: 0;
      width: 1px;
    }
    .grid-v.v1 { left: 33.333%; }
    .grid-v.v2 { left: 66.666%; }

    .grid-h {
      left: 0;
      right: 0;
      height: 1px;
    }
    .grid-h.h1 { top: 33.333%; }
    .grid-h.h2 { top: 66.666%; }

    /* Face alignment guide */
    .face-guide-svg {
      position: absolute;
      inset: 4% 6%;
      width: 88%;
      height: 92%;
      pointer-events: none;
      opacity: 0.85;
    }

    .guide-oval {
      fill: none;
      stroke: rgba(255, 255, 255, 0.85);
      stroke-width: 1.75;
      stroke-dasharray: 5 4;
      filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.6));
    }

    .guide-shoulders {
      fill: none;
      stroke: rgba(255, 255, 255, 0.65);
      stroke-width: 1.5;
      stroke-dasharray: 4 4;
      filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.6));
    }

    .guide-eye-line {
      stroke: var(--tool-accent, #60A5FA);
      stroke-width: 1.4;
      stroke-dasharray: 4 3;
      opacity: 0.9;
    }

    .guide-dashed {
      stroke: rgba(255, 255, 255, 0.65);
      stroke-width: 1.2;
      stroke-dasharray: 3 3;
    }

    /* Corner resize handles */
    .crop-handle {
      position: absolute;
      width: 28px;
      height: 28px;
      min-width: 28px !important;
      min-height: 28px !important;
      padding: 0;
      margin: 0;
      border: none;
      background: transparent;
      display: flex;
      align-items: center;
      justify-content: center;
      touch-action: none;
      z-index: 4;
    }

    .handle-bracket {
      display: block;
      width: 12px;
      height: 12px;
      border-color: #FFFFFF;
      border-style: solid;
      border-width: 0;
      filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.85));
    }

    .handle-nw {
      top: -12px;
      left: -12px;
      cursor: nwse-resize;
    }
    .handle-nw .handle-bracket {
      border-top-width: 3px;
      border-left-width: 3px;
      border-top-left-radius: 3px;
    }

    .handle-ne {
      top: -12px;
      right: -12px;
      cursor: nesw-resize;
    }
    .handle-ne .handle-bracket {
      border-top-width: 3px;
      border-right-width: 3px;
      border-top-right-radius: 3px;
    }

    .handle-sw {
      bottom: -12px;
      left: -12px;
      cursor: nesw-resize;
    }
    .handle-sw .handle-bracket {
      border-bottom-width: 3px;
      border-left-width: 3px;
      border-bottom-left-radius: 3px;
    }

    .handle-se {
      bottom: -12px;
      right: -12px;
      cursor: nwse-resize;
    }
    .handle-se .handle-bracket {
      border-bottom-width: 3px;
      border-right-width: 3px;
      border-bottom-right-radius: 3px;
    }

    @media (max-width: 1023px) {
      .crop-handle {
        width: 44px;
        height: 44px;
        min-width: 44px !important;
        min-height: 44px !important;
      }
      .handle-nw { top: -18px; left: -18px; }
      .handle-ne { top: -18px; right: -18px; }
      .handle-sw { bottom: -18px; left: -18px; }
      .handle-se { bottom: -18px; right: -18px; }
    }

    .sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip: rect(0, 0, 0, 0);
      white-space: nowrap;
      border: 0;
    }

    @media (max-width: 1023px) {
      .crop-stage-outer {
        min-height: 240px;
        max-height: 360px;
      }
      .crop-image-wrapper,
      .crop-source-canvas {
        max-height: 336px;
      }
    }
  `]
})
export class PassportCropCanvasComponent {
  readonly sourceCanvas = input.required<HTMLCanvasElement>();
  readonly cropRect = input.required<CropRect>();
  readonly aspectRatio = input.required<number>();
  readonly zoom = input<number>(1);
  readonly showFaceGuide = input<boolean>(true);

  readonly cropChange = output<CropRect>();
  readonly zoomDelta = output<number>();

  readonly imageBox = viewChild<ElementRef<HTMLDivElement>>('imageBox');
  readonly displayCanvas = viewChild<ElementRef<HTMLCanvasElement>>('displayCanvas');

  private readonly activeDrag = signal<DragMode | null>(null);

  readonly imageWidth = computed(() => this.sourceCanvas().width);
  readonly imageHeight = computed(() => this.sourceCanvas().height);
  readonly imageAspectCss = computed(() => `${this.imageWidth()} / ${this.imageHeight()}`);

  readonly leftPct = computed(() => (this.cropRect().x / this.imageWidth()) * 100);
  readonly topPct = computed(() => (this.cropRect().y / this.imageHeight()) * 100);
  readonly widthPct = computed(() => (this.cropRect().width / this.imageWidth()) * 100);
  readonly heightPct = computed(() => (this.cropRect().height / this.imageHeight()) * 100);

  constructor() {
    // Paint rotated working canvas onto the display canvas whenever sourceCanvas changes
    effect(() => {
      const src = this.sourceCanvas();
      const elRef = this.displayCanvas();
      if (!src || !elRef) return;

      const canvas = elRef.nativeElement;
      if (canvas.width !== src.width || canvas.height !== src.height) {
        canvas.width = src.width;
        canvas.height = src.height;
      }
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(src, 0, 0);
      }
    });
  }

  onMoveStart(event: PointerEvent): void {
    const target = event.target as HTMLElement | null;
    if (target?.closest('.crop-handle')) return;
    event.preventDefault();
    (event.currentTarget as HTMLElement).focus();

    this.startPointerSession(
      {
        type: 'move',
        startX: event.clientX,
        startY: event.clientY,
        startRect: { ...this.cropRect() }
      },
      event.pointerId
    );
  }

  onResizeStart(event: PointerEvent, handle: CropHandle): void {
    event.preventDefault();
    event.stopPropagation();

    this.startPointerSession(
      {
        type: 'resize',
        handle,
        startX: event.clientX,
        startY: event.clientY,
        startRect: { ...this.cropRect() }
      },
      event.pointerId
    );
  }

  onKeyDown(event: KeyboardEvent): void {
    const step = event.shiftKey ? 20 : 6;
    const rect = this.cropRect();
    const imgW = this.imageWidth();
    const imgH = this.imageHeight();
    const ar = this.aspectRatio();

    let next: CropRect | null = null;
    switch (event.key) {
      case 'ArrowLeft':
        next = clampCropRect({ ...rect, x: rect.x - step }, imgW, imgH, ar);
        break;
      case 'ArrowRight':
        next = clampCropRect({ ...rect, x: rect.x + step }, imgW, imgH, ar);
        break;
      case 'ArrowUp':
        next = clampCropRect({ ...rect, y: rect.y - step }, imgW, imgH, ar);
        break;
      case 'ArrowDown':
        next = clampCropRect({ ...rect, y: rect.y + step }, imgW, imgH, ar);
        break;
      case '+':
      case '=':
        event.preventDefault();
        this.zoomDelta.emit(0.15);
        return;
      case '-':
      case '_':
        event.preventDefault();
        this.zoomDelta.emit(-0.15);
        return;
      case '[':
        next = applyZoomToCropRect(rect, this.zoom() + 0.15, imgW, imgH, ar);
        break;
      case ']':
        next = applyZoomToCropRect(rect, this.zoom() - 0.15, imgW, imgH, ar);
        break;
      default:
        return;
    }

    if (next) {
      event.preventDefault();
      this.cropChange.emit(next);
    }
  }

  private startPointerSession(mode: DragMode, pointerId: number): void {
    this.activeDrag.set(mode);

    const onPointerMove = (moveEvt: PointerEvent) => {
      if (moveEvt.pointerId !== pointerId) return;
      const boxEl = this.imageBox()?.nativeElement;
      if (!boxEl) return;

      const boxRect = boxEl.getBoundingClientRect();
      if (boxRect.width <= 0 || boxRect.height <= 0) return;

      const scaleX = this.imageWidth() / boxRect.width;
      const scaleY = this.imageHeight() / boxRect.height;

      const dx = (moveEvt.clientX - mode.startX) * scaleX;
      const dy = (moveEvt.clientY - mode.startY) * scaleY;

      if (mode.type === 'move') {
        const moved = clampCropRect(
          {
            ...mode.startRect,
            x: mode.startRect.x + dx,
            y: mode.startRect.y + dy
          },
          this.imageWidth(),
          this.imageHeight(),
          this.aspectRatio()
        );
        this.cropChange.emit(moved);
      } else {
        const resized = resizeCropFromHandle(
          mode.startRect,
          mode.handle,
          dx,
          dy,
          this.imageWidth(),
          this.imageHeight(),
          this.aspectRatio()
        );
        this.cropChange.emit(resized);
      }
    };

    const onPointerEnd = (endEvt: PointerEvent) => {
      if (endEvt.pointerId !== pointerId) return;
      this.activeDrag.set(null);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerEnd);
      window.removeEventListener('pointercancel', onPointerEnd);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerEnd);
    window.addEventListener('pointercancel', onPointerEnd);
  }
}
