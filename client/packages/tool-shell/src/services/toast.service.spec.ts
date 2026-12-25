import '@angular/compiler';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TOAST_DURATION_MS, TOAST_EXIT_MS, TOAST_Z_INDEX, ToastService } from './toast.service';
import { ToastContainerComponent } from '../components/primitive/ts-toast.component';

describe('ToastService', () => {
  let service: ToastService;

  beforeEach(() => {
    vi.useFakeTimers();
    service = new ToastService();
  });

  afterEach(() => {
    service.ngOnDestroy();
    vi.useRealTimers();
  });

  it('uses 5000ms auto-dismiss constant and high overlay z-index constant', () => {
    expect(TOAST_DURATION_MS).toBe(5000);
    expect(TOAST_Z_INDEX).toBeGreaterThanOrEqual(1_100_000);
  });

  it('auto-dismisses a toast after 5000ms with an exit transition phase', () => {
    service.success('Saved');
    expect(service.toasts()).toHaveLength(1);
    expect(service.toasts()[0].leaving).toBe(false);

    vi.advanceTimersByTime(TOAST_DURATION_MS - TOAST_EXIT_MS);
    expect(service.toasts()).toHaveLength(1);
    expect(service.toasts()[0].leaving).toBe(true);

    vi.advanceTimersByTime(TOAST_EXIT_MS - 1);
    expect(service.toasts()).toHaveLength(1);

    vi.advanceTimersByTime(1);
    expect(service.toasts()).toHaveLength(0);
  });

  it('stacks multiple toasts with independent 5-second timers and manages tray overflow', () => {
    service.info('First');
    vi.advanceTimersByTime(1000);
    service.warning('Second');
    vi.advanceTimersByTime(1000);
    service.error('Third');
    service.info('Fourth');

    expect(service.toasts().map(t => t.message)).toEqual(['First', 'Second', 'Third', 'Fourth']);
    expect(service.visibleToasts().map(t => t.message)).toEqual(['Second', 'Third', 'Fourth']);
    expect(service.hiddenCount()).toBe(1);

    service.toggleTrayExpanded();
    expect(service.visibleToasts()).toHaveLength(4);

    vi.advanceTimersByTime(3000); // t = 5000ms: First removed
    expect(service.toasts().map(t => t.message)).toEqual(['Second', 'Third', 'Fourth']);
    expect(service.trayExpanded()).toBe(false);

    vi.advanceTimersByTime(1000); // t = 6000ms: Second removed
    expect(service.toasts().map(t => t.message)).toEqual(['Third', 'Fourth']);

    vi.advanceTimersByTime(1000); // t = 7000ms: Third & Fourth removed
    expect(service.toasts()).toHaveLength(0);
  });

  it('supports manual early dismissal and tray clearAll with exit animation', () => {
    const firstId = service.info('Manual close');
    const secondId = service.success('Keep me');

    service.dismiss(firstId);
    expect(service.toasts().find(t => t.id === firstId)?.leaving).toBe(true);

    vi.advanceTimersByTime(TOAST_EXIT_MS);
    expect(service.toasts().map(t => t.id)).toEqual([secondId]);

    service.clearAll();
    expect(service.toasts()[0].leaving).toBe(true);

    vi.advanceTimersByTime(TOAST_EXIT_MS);
    expect(service.toasts()).toHaveLength(0);
  });

  it('pauses auto-dismiss while hovered across all severities and resumes after hover ends', () => {
    for (const type of ['info', 'success', 'warning', 'error'] as const) {
      const id = service[type](`${type} notice`);
      vi.advanceTimersByTime(2000);
      service.pause(id);

      // Stays visible indefinitely while hovered
      vi.advanceTimersByTime(20_000);
      expect(service.toasts().some((t) => t.id === id && !t.leaving)).toBe(true);

      // Resumes remaining (~2760ms) + exit animation (240ms) on mouseleave
      service.resume(id);
      vi.advanceTimersByTime(2500);
      expect(service.toasts().some((t) => t.id === id)).toBe(true);

      vi.advanceTimersByTime(600);
      expect(service.toasts().some((t) => t.id === id)).toBe(false);
    }
  });

  it('configures ToastContainerComponent as the single global overlay host', () => {
    const cmpMeta = (ToastContainerComponent as any).ɵcmp;
    expect(cmpMeta.selectors[0][0]).toBe('ts-toast-container');
    expect(cmpMeta.standalone).toBe(true);
  });
});
