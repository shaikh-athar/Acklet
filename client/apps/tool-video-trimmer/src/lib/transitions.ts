import { clamp } from './format';

export type TransitionType =
  | 'none'
  | 'fade'
  | 'dissolve'
  | 'slideleft'
  | 'slideright'
  | 'slideup'
  | 'slidedown'
  | 'wipe'
  | 'zoomin'
  | 'zoomout';

export interface TransitionSpec {
  type: TransitionType;
  durationSec: number;
}

export type TransitionTarget =
  | { kind: 'boundary'; leftClipId: string; rightClipId: string }
  | { kind: 'start' }
  | { kind: 'end' };

export const TRANSITION_MIN_DURATION_SEC = 0.2;
export const TRANSITION_MAX_DURATION_SEC = 1.5;
export const TRANSITION_DEFAULT_DURATION_SEC = 0.5;

export const DEFAULT_TRANSITION_SPEC: TransitionSpec = {
  type: 'none',
  durationSec: TRANSITION_DEFAULT_DURATION_SEC,
};

export interface TransitionOptionDef {
  readonly id: TransitionType;
  readonly label: string;
  readonly icon: string;
  readonly xfadeFilter: string | null;
  readonly customExpr?: string;
  readonly shipped: boolean;
}

/**
 * Custom FFmpeg `xfade` expression for a true Zoom-out transition (outgoing clip shrinks toward
 * center while fading into incoming clip). Needed because `@ffmpeg/core@0.12.10` omits a built-in
 * `zoomout` enum value from `xfade` while supporting `transition=custom` with `a0/a1/a2` and `PLANE`.
 */
export const ZOOM_OUT_XFADE_EXPR =
  "if(between(W/2+(X-W/2)*(1+P),0,W-1)*between(H/2+(Y-H/2)*(1+P),0,H-1),if(eq(PLANE,0),a0(W/2+(X-W/2)*(1+P),H/2+(Y-H/2)*(1+P)),if(eq(PLANE,1),a1(W/2+(X-W/2)*(1+P),H/2+(Y-H/2)*(1+P)),a2(W/2+(X-W/2)*(1+P),H/2+(Y-H/2)*(1+P))))*(1-P)+B*P,B)";

export const TRANSITION_OPTIONS: readonly TransitionOptionDef[] = [
  { id: 'none', label: 'None', icon: 'minus', xfadeFilter: null, shipped: true },
  { id: 'fade', label: 'Fade', icon: 'blend', xfadeFilter: 'fade', shipped: true },
  { id: 'dissolve', label: 'Dissolve', icon: 'sparkles', xfadeFilter: 'dissolve', shipped: true },
  { id: 'slideleft', label: 'Slide left', icon: 'arrow-left', xfadeFilter: 'slideleft', shipped: true },
  { id: 'slideright', label: 'Slide right', icon: 'arrow-right', xfadeFilter: 'slideright', shipped: true },
  { id: 'slideup', label: 'Slide up', icon: 'arrow-up', xfadeFilter: 'slideup', shipped: true },
  { id: 'slidedown', label: 'Slide down', icon: 'arrow-down', xfadeFilter: 'slidedown', shipped: true },
  { id: 'wipe', label: 'Wipe', icon: 'columns', xfadeFilter: 'wipeleft', shipped: true },
  { id: 'zoomin', label: 'Zoom in', icon: 'zoom-in', xfadeFilter: 'zoomin', shipped: true },
  {
    id: 'zoomout',
    label: 'Zoom out',
    icon: 'zoom-out',
    xfadeFilter: 'custom',
    customExpr: ZOOM_OUT_XFADE_EXPR,
    shipped: true,
  },
];

export function getTransitionOption(type: TransitionType): TransitionOptionDef {
  return TRANSITION_OPTIONS.find((opt) => opt.id === type) ?? TRANSITION_OPTIONS[0];
}

export function buildBoundaryKey(leftClipId: string, rightClipId: string): string {
  return `${leftClipId}::${rightClipId}`;
}

export function boundaryKeyTouchesClip(key: string, clipId: string): boolean {
  const sep = key.indexOf('::');
  if (sep === -1) return false;
  return key.slice(0, sep) === clipId || key.slice(sep + 2) === clipId;
}

export function pruneBoundaryTransitionsForClip(
  map: Readonly<Record<string, TransitionSpec>>,
  removedClipId: string
): Record<string, TransitionSpec> {
  const next: Record<string, TransitionSpec> = {};
  for (const [key, spec] of Object.entries(map)) {
    if (!boundaryKeyTouchesClip(key, removedClipId)) {
      next[key] = { ...spec };
    }
  }
  return next;
}

export function clampTransitionDuration(seconds: number): number {
  if (!Number.isFinite(seconds)) return TRANSITION_DEFAULT_DURATION_SEC;
  return Number(
    clamp(seconds, TRANSITION_MIN_DURATION_SEC, TRANSITION_MAX_DURATION_SEC).toFixed(2)
  );
}

export interface ResolvedTransitionDuration {
  effectiveSec: number;
  shortened: boolean;
}

export function resolveBoundaryTransitionDuration(
  requestedSec: number,
  leftClipDurationSec: number,
  rightClipDurationSec: number
): ResolvedTransitionDuration {
  const req = clampTransitionDuration(requestedSec);
  const shortest = Math.max(0, Math.min(leftClipDurationSec, rightClipDurationSec));
  const maxFit = Number(Math.max(0.1, shortest - 0.04).toFixed(2));
  if (shortest <= 0.04) {
    return { effectiveSec: 0, shortened: req > 0 };
  }
  if (req > maxFit) {
    return { effectiveSec: maxFit, shortened: true };
  }
  return { effectiveSec: req, shortened: false };
}

export function resolveEdgeTransitionDuration(
  requestedSec: number,
  clipDurationSec: number
): ResolvedTransitionDuration {
  const req = clampTransitionDuration(requestedSec);
  const maxFit = Number(Math.max(0.1, clipDurationSec - 0.04).toFixed(2));
  if (clipDurationSec <= 0.04) {
    return { effectiveSec: 0, shortened: req > 0 };
  }
  if (req > maxFit) {
    return { effectiveSec: maxFit, shortened: true };
  }
  return { effectiveSec: req, shortened: false };
}

/**
 * Builds the FFmpeg `xfade` filter clause for a given transition spec, duration, and offset.
 * Returns `null` when type is `'none'` or duration <= 0.
 */
export function buildXfadeFilterClause(
  leftPad: string,
  rightPad: string,
  outPad: string,
  spec: TransitionSpec,
  effectiveDurationSec: number,
  offsetSec: number
): string | null {
  if (spec.type === 'none' || effectiveDurationSec <= 0.01) return null;
  const opt = getTransitionOption(spec.type);
  if (!opt.xfadeFilter) return null;
  const dur = Math.max(0.05, effectiveDurationSec).toFixed(3);
  const off = Math.max(0, offsetSec).toFixed(3);
  if (opt.xfadeFilter === 'custom' && opt.customExpr) {
    return `${leftPad}${rightPad}xfade=transition=custom:duration=${dur}:offset=${off}:expr='${opt.customExpr}'${outPad}`;
  }
  return `${leftPad}${rightPad}xfade=transition=${opt.xfadeFilter}:duration=${dur}:offset=${off}${outPad}`;
}

export interface TransitionPreviewStyle {
  opacity: number;
  transform: string;
  clipPath: string;
  backdropOpacity: number;
}

/**
 * Deterministic preview styling for a transition at normalized progress `p` in `[0, 1]`.
 * Used for both start/end edge transitions and clip-boundary playback previews so preview timing
 * matches FFmpeg `xfade` export timing frame-for-frame.
 */
export function computeTransitionPreviewStyle(
  type: TransitionType,
  progress: number,
  role: 'in' | 'out'
): TransitionPreviewStyle {
  const p = clamp(progress, 0, 1);
  if (type === 'none') {
    return { opacity: 1, transform: 'none', clipPath: 'none', backdropOpacity: 0 };
  }

  // Incoming clip goes 0 -> 1; outgoing clip goes 1 -> 0 visually
  const vis = role === 'in' ? p : 1 - p;

  switch (type) {
    case 'fade':
    case 'dissolve':
      return {
        opacity: Number(vis.toFixed(3)),
        transform: 'none',
        clipPath: 'none',
        backdropOpacity: Number((1 - vis).toFixed(3)),
      };
    case 'slideleft': {
      const tx = role === 'in' ? (1 - p) * 100 : -p * 100;
      return {
        opacity: 1,
        transform: `translateX(${tx.toFixed(2)}%)`,
        clipPath: 'none',
        backdropOpacity: 0,
      };
    }
    case 'slideright': {
      const tx = role === 'in' ? -(1 - p) * 100 : p * 100;
      return {
        opacity: 1,
        transform: `translateX(${tx.toFixed(2)}%)`,
        clipPath: 'none',
        backdropOpacity: 0,
      };
    }
    case 'slideup': {
      const ty = role === 'in' ? (1 - p) * 100 : -p * 100;
      return {
        opacity: 1,
        transform: `translateY(${ty.toFixed(2)}%)`,
        clipPath: 'none',
        backdropOpacity: 0,
      };
    }
    case 'slidedown': {
      const ty = role === 'in' ? -(1 - p) * 100 : p * 100;
      return {
        opacity: 1,
        transform: `translateY(${ty.toFixed(2)}%)`,
        clipPath: 'none',
        backdropOpacity: 0,
      };
    }
    case 'wipe': {
      // Matches FFmpeg wipeleft: incoming reveals from right to left across frame
      const pct = (role === 'in' ? (1 - p) * 100 : p * 100).toFixed(2);
      return {
        opacity: 1,
        transform: 'none',
        clipPath: role === 'in' ? `inset(0 0 0 ${pct}%)` : `inset(0 ${pct}% 0 0)`,
        backdropOpacity: 0,
      };
    }
    case 'zoomin': {
      const scale = role === 'in' ? 0.65 + p * 0.35 : 1 + p * 0.55;
      return {
        opacity: Number(vis.toFixed(3)),
        transform: `scale(${scale.toFixed(3)})`,
        clipPath: 'none',
        backdropOpacity: Number((1 - vis).toFixed(3)),
      };
    }
    case 'zoomout': {
      const scale = role === 'in' ? 1.45 - p * 0.45 : 1 / (1 + p);
      return {
        opacity: Number(vis.toFixed(3)),
        transform: `scale(${scale.toFixed(3)})`,
        clipPath: 'none',
        backdropOpacity: Number((1 - vis).toFixed(3)),
      };
    }
    default:
      return { opacity: 1, transform: 'none', clipPath: 'none', backdropOpacity: 0 };
  }
}
