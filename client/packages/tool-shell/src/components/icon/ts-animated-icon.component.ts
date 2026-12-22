// packages/tool-shell/src/components/icon/ts-animated-icon.component.ts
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
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { AnimateIcons, IconData } from '@animateicons/angular';
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  Boxes,
  Check,
  CircleQuestionMark,
  Clock,
  Code,
  Crop,
  FileText,
  Gauge,
  Globe,
  Grid3x3,
  History,
  Image,
  Languages,
  LayoutGrid,
  Link,
  MessageSquare,
  Moon,
  Palette,
  RefreshCw,
  Search,
  Settings,
  Share,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Star,
  SunMedium,
  Terminal,
  Wrench,
} from '@animateicons/angular/lucide';

import { TranslocoPipe } from '@jsverse/transloco';
export const ANIMATED_LUCIDE_ICONS: Readonly<Record<string, IconData>> = {
  'sun-medium': SunMedium,
  moon: Moon,
  'layout-grid': LayoutGrid,
  'grid-3x3': Grid3x3,
  languages: Languages,
  sparkles: Sparkles,
  star: Star,
  bookmark: Bookmark,
  link: Link,
  'message-square': MessageSquare,
  share: Share,
  'circle-question-mark': CircleQuestionMark,
  'help-circle': CircleQuestionMark,
  search: Search,
  clock: Clock,
  history: History,
  settings: Settings,
  boxes: Boxes,
  code: Code,
  image: Image,
  palette: Palette,
  gauge: Gauge,
  'refresh-cw': RefreshCw,
  'file-text': FileText,
  crop: Crop,
  terminal: Terminal,
  'shield-check': ShieldCheck,
  'sliders-horizontal': SlidersHorizontal,
  activity: Activity,
  globe: Globe,
  wrench: Wrench,
  'arrow-right': ArrowRight,
  'arrow-up-right': ArrowUpRight,
  check: Check,
};

@Component({
  selector: 'ts-animated-icon',
  standalone: true,
  imports: [CommonModule, AnimateIcons, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (iconData(); as icon) {
      <animate-icons
        #iconRef
        [icon]="icon"
        [size]="size()"
        [duration]="duration()"
        [isAnimated]="!reducedMotion()"
        aria-hidden="true"
      />
    }
  `,
  styles: [`
    :host {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      line-height: 0;
      color: inherit;
      flex-shrink: 0;
    }

    :host ::ng-deep svg {
      display: block;
    }
  `],
})
export class TsAnimatedIconComponent implements OnDestroy {
  readonly name = input.required<string>();
  readonly size = input<number>(18);
  readonly duration = input<number>(1);
  readonly active = input<boolean>(false);
  readonly pulseKey = input<number>(0);

  private readonly platformId = inject(PLATFORM_ID);
  private readonly iconRef = viewChild<AnimateIcons>('iconRef');

  readonly reducedMotion = signal(false);
  readonly iconData = computed<IconData>(() => ANIMATED_LUCIDE_ICONS[this.name()] ?? Sparkles);

  private motionMedia?: MediaQueryList;
  private onMotionChange?: (ev: MediaQueryListEvent) => void;
  private lastPulse = 0;

  constructor() {
    if (
      isPlatformBrowser(this.platformId) &&
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function'
    ) {
      this.motionMedia = window.matchMedia('(prefers-reduced-motion: reduce)');
      this.reducedMotion.set(this.motionMedia.matches);
      this.onMotionChange = (ev: MediaQueryListEvent) => this.reducedMotion.set(ev.matches);
      this.motionMedia.addEventListener?.('change', this.onMotionChange);
    }

    effect(() => {
      const isActive = this.active();
      const reduce = this.reducedMotion();
      const ref = this.iconRef();
      if (!ref) return;
      if (isActive && !reduce) {
        ref.startAnimation();
      } else if (!isActive) {
        ref.stopAnimation();
      }
    });

    effect(() => {
      const pulse = this.pulseKey();
      const reduce = this.reducedMotion();
      const ref = this.iconRef();
      if (!ref || reduce || pulse === 0 || pulse === this.lastPulse) return;
      this.lastPulse = pulse;
      ref.startAnimation();
    });
  }

  play(): void {
    if (this.reducedMotion()) return;
    this.iconRef()?.startAnimation();
  }

  stop(): void {
    this.iconRef()?.stopAnimation();
  }

  ngOnDestroy(): void {
    if (this.motionMedia && this.onMotionChange) {
      this.motionMedia.removeEventListener?.('change', this.onMotionChange);
    }
  }
}
