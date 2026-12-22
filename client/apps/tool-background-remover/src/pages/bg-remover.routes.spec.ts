import { describe, it, expect } from 'vitest';
import { backgroundRemoverRoutes, BACKGROUND_REMOVER_SCREEN_ROUTES } from '../routes';
import { watermarkRemoverRoutes, WATERMARK_REMOVER_SCREEN_ROUTES } from '../../../tool-watermark-remover/src/routes';

describe('Background Remover & Watermark Remover Route Hierarchy', () => {
  it('defines distinct Landing, Upload, and Output routes with route-matching titles', () => {
    const bgPaths = BACKGROUND_REMOVER_SCREEN_ROUTES.map((r) => r.path);
    expect(bgPaths).toEqual(['', 'upload', 'result']);
    expect(BACKGROUND_REMOVER_SCREEN_ROUTES[0].title).toBe('Background Remover — Acklet');
    expect(BACKGROUND_REMOVER_SCREEN_ROUTES[1].title).toBe('Background Remover: Upload — Acklet');
    expect(BACKGROUND_REMOVER_SCREEN_ROUTES[2].title).toBe('Background Remover: Output — Acklet');

    const wmPaths = WATERMARK_REMOVER_SCREEN_ROUTES.map((r) => r.path);
    expect(wmPaths).toEqual(['', 'upload', 'result']);
    expect(WATERMARK_REMOVER_SCREEN_ROUTES[0].title).toBe('Watermark Remover — Acklet');
    expect(WATERMARK_REMOVER_SCREEN_ROUTES[1].title).toBe('Watermark Remover: Upload — Acklet');
    expect(WATERMARK_REMOVER_SCREEN_ROUTES[2].title).toBe('Watermark Remover: Output — Acklet');

    expect(backgroundRemoverRoutes.some((r) => r.path === 'background-remover')).toBe(true);
    expect(watermarkRemoverRoutes.some((r) => r.path === 'watermark-remover')).toBe(true);
  });
});
