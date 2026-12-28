import { Directive, ElementRef, HostListener, input, OnDestroy, inject } from '@angular/core';

@Directive({
  selector: '[hlmTooltip]',
  standalone: true,
  host: {
    'data-slot': 'tooltip-trigger',
    '[attr.aria-label]': 'computedAriaLabel()'
  },
})
export class HlmTooltipDirective implements OnDestroy {
  readonly hlmTooltip = input<string>('');
  readonly tooltipPosition = input<'top' | 'bottom' | 'left' | 'right'>('top');

  private readonly el = inject(ElementRef);
  private tooltipEl: HTMLDivElement | null = null;
  private showTimeout: any = null;

  computedAriaLabel(): string | null {
    const text = this.hlmTooltip();
    const hostEl = this.el.nativeElement as HTMLElement | undefined;
    if (!hostEl) return null;

    const existing = hostEl.getAttribute('aria-label');
    if (existing) {
      return existing;
    }

    // Only use tooltip text as aria-label for icon-only interactive controls;
    // never overwrite visible button/tab text (WCAG 2.5.3) or label roleless containers (ARIA 1.2).
    const tag = hostEl.tagName;
    const role = hostEl.getAttribute('role');
    const isInteractive =
      tag === 'BUTTON' ||
      tag === 'A' ||
      tag === 'INPUT' ||
      role === 'button' ||
      role === 'link' ||
      role === 'menuitem';

    if (!isInteractive || hostEl.textContent?.trim()) {
      return null;
    }

    return text || null;
  }

  @HostListener('mouseenter')
  @HostListener('focusin')
  show(): void {
    const text = this.hlmTooltip();
    if (!text || typeof document === 'undefined') return;

    // Suppress on touch devices
    if (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(hover: none), (pointer: coarse)').matches) {
      return;
    }

    this.clearTimer();

    this.showTimeout = setTimeout(() => {
      this.renderTooltip(text);
    }, 300);
  }

  private renderTooltip(text: string): void {
    this.removeBubble();

    const div = document.createElement('div');
    div.className = 'ts-tooltip-bubble';
    div.textContent = text;
    div.setAttribute('role', 'tooltip');
    document.body.appendChild(div);
    this.tooltipEl = div;

    const hostRect = this.el.nativeElement.getBoundingClientRect();
    const tooltipRect = div.getBoundingClientRect();

    let top = 0;
    let left = 0;
    const pos = this.tooltipPosition();

    if (pos === 'top') {
      top = hostRect.top - tooltipRect.height - 6;
      left = hostRect.left + (hostRect.width - tooltipRect.width) / 2;
    } else if (pos === 'bottom') {
      top = hostRect.bottom + 6;
      left = hostRect.left + (hostRect.width - tooltipRect.width) / 2;
    } else if (pos === 'left') {
      top = hostRect.top + (hostRect.height - tooltipRect.height) / 2;
      left = hostRect.left - tooltipRect.width - 6;
    } else {
      top = hostRect.top + (hostRect.height - tooltipRect.height) / 2;
      left = hostRect.right + 6;
    }

    div.style.top = `${Math.max(6, top)}px`;
    div.style.left = `${Math.max(6, left)}px`;

    // Trigger 4px slide-in transition
    requestAnimationFrame(() => {
      if (this.tooltipEl) {
        this.tooltipEl.classList.add('is-visible');
      }
    });
  }

  @HostListener('mouseleave')
  @HostListener('focusout')
  @HostListener('pointerdown')
  hide(): void {
    this.clearTimer();
    this.removeBubble();
  }

  private clearTimer(): void {
    if (this.showTimeout) {
      clearTimeout(this.showTimeout);
      this.showTimeout = null;
    }
  }

  private removeBubble(): void {
    if (this.tooltipEl) {
      this.tooltipEl.remove();
      this.tooltipEl = null;
    }
  }

  ngOnDestroy(): void {
    this.hide();
  }
}

export const HlmTooltipImports = [HlmTooltipDirective] as const;
