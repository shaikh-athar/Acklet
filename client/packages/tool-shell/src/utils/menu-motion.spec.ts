import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAnimatedDisclosure } from './menu-motion';

describe('createAnimatedDisclosure', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('keeps rendered() true during close animation and clears after duration', () => {
    const menu = createAnimatedDisclosure(170);
    expect(menu.open()).toBe(false);
    expect(menu.closing()).toBe(false);
    expect(menu.rendered()).toBe(false);

    menu.show();
    expect(menu.open()).toBe(true);
    expect(menu.closing()).toBe(false);
    expect(menu.rendered()).toBe(true);

    menu.close();
    expect(menu.open()).toBe(false);
    expect(menu.closing()).toBe(true);
    expect(menu.rendered()).toBe(true);

    vi.advanceTimersByTime(169);
    expect(menu.closing()).toBe(true);
    expect(menu.rendered()).toBe(true);

    vi.advanceTimersByTime(1);
    expect(menu.closing()).toBe(false);
    expect(menu.rendered()).toBe(false);

    menu.destroy();
  });

  it('cancels close animation immediately when re-opened mid-close', () => {
    const menu = createAnimatedDisclosure(170);
    menu.show();
    menu.close();
    expect(menu.closing()).toBe(true);

    vi.advanceTimersByTime(60);
    menu.show();
    expect(menu.open()).toBe(true);
    expect(menu.closing()).toBe(false);

    vi.advanceTimersByTime(200);
    expect(menu.open()).toBe(true);
    expect(menu.rendered()).toBe(true);

    menu.destroy();
  });
});
