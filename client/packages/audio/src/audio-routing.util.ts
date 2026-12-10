// packages/audio/src/audio-routing.util.ts
import type { Router } from '@angular/router';

export type AudioScreenSegment = '' | 'input' | 'output';
export type AudioToolSlug = 'audio-trimmer' | 'audio-converter';

export function resolveAudioToolBasePrefix(slug: AudioToolSlug): string {
  if (typeof window === 'undefined') {
    return `/${slug}`;
  }
  const path = window.location.pathname.toLowerCase();
  if (path.startsWith('/tools/')) {
    return `/tools/${slug}`;
  }
  return `/${slug}`;
}

export function navigateToAudioScreen(
  router: Router | null,
  slug: AudioToolSlug,
  screen: AudioScreenSegment
): void {
  if (!router) return;
  const prefix = resolveAudioToolBasePrefix(slug);
  const target = screen ? `${prefix}/${screen}` : prefix;
  void router.navigateByUrl(target);
}

/**
 * Navigates cleanly inside the unified Audio Suite router & origin so AudioFileStoreService
 * preserves the handed-off File in memory without reloading the page.
 */
export function navigateToSiblingAudioInput(
  router: Router | null,
  targetSlug: AudioToolSlug
): void {
  navigateToAudioScreen(router, targetSlug, 'input');
}
