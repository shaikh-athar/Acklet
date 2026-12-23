import { CommonModule, NgComponentOutlet, isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  PLATFORM_ID,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { AnimateIcons } from '@animateicons/angular';
import { resolveToolIconEntry } from './tool-icon-map';

import { TranslocoPipe } from '@jsverse/transloco';
/**
 * Renders either a @animateicons/angular animated icon (single) or a custom
 * unified 24x24 composed SVG icon component (combined) from TOOL_ICON_MAP.
 * Animations run only on hover/focus (or external active signal) and respect prefers-reduced-motion.
 */
@Component({
  selector: 'app-tool-mapped-icon',
  standalone: true,
  imports: [CommonModule, NgComponentOutlet, AnimateIcons, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (entry(); as item) {
      @if (item.compositionType === 'single' && item.animateIcon) {
        <animate-icons
          #animateIconRef
          [icon]="item.animateIcon"
          [size]="size()"
          [duration]="item.durationMultiplier ?? 0.45"
          [isAnimated]="!externalTrigger() && !reducedMotion()"
          aria-hidden="true"
        />
      } @else if (item.composedComponent) {
        <ng-container *ngComponentOutlet="item.composedComponent; inputs: composedInputs()" />
      }
    }
  `,
  styles: [
    `
      :host {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        line-height: 0;
        color: inherit;
        flex-shrink: 0;
      }
    `,
  ],
})
export class ToolMappedIconComponent implements OnDestroy {
  readonly toolId = input.required<string>();
  readonly size = input<number>(23);
  readonly active = input<boolean>(false);
  readonly externalTrigger = input<boolean>(true);

  private readonly platformId = inject(PLATFORM_ID);
  private readonly animateRef = viewChild<AnimateIcons>('animateIconRef');
  readonly reducedMotion = signal<boolean>(false);
  private motionMedia?: MediaQueryList;
  private onMotionChange?: (ev: MediaQueryListEvent) => void;

  readonly entry = computed(() => resolveToolIconEntry(this.toolId()));
  readonly composedInputs = computed(() => ({
    size: this.size(),
    active: this.active() && !this.reducedMotion(),
  }));

  constructor() {
    if (isPlatformBrowser(this.platformId) && typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      this.motionMedia = window.matchMedia('(prefers-reduced-motion: reduce)');
      this.reducedMotion.set(this.motionMedia.matches);
      this.onMotionChange = (ev: MediaQueryListEvent) => this.reducedMotion.set(ev.matches);
      this.motionMedia.addEventListener?.('change', this.onMotionChange);
    }

    effect(() => {
      const isActive = this.active();
      const reduce = this.reducedMotion();
      const ref = this.animateRef();
      if (!ref || !this.externalTrigger()) return;
      if (isActive && !reduce) {
        ref.startAnimation();
      } else {
        ref.stopAnimation();
      }
    });
  }

  ngOnDestroy(): void {
    if (this.motionMedia && this.onMotionChange) {
      this.motionMedia.removeEventListener?.('change', this.onMotionChange);
    }
  }
}
