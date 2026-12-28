import type { StartAnimationConfig } from './start-animation';

export type ToolVariant = 'video-editor' | 'gif-maker';
export type OutputMode = 'trim' | 'gif';
export type MediaSourceKind = 'video' | 'image';
export const IMAGE_DEFAULT_CLIP_SECONDS = 3;
export type CropAspect = 'original' | '16:9' | '9:16' | '1:1' | '4:5' | 'custom';
export type GifPanelId =
  | 'text'
  | 'stickers'
  | 'filters'
  | 'vibe'
  | 'loop'
  | 'crop'
  | 'annotate'
  | 'sequence'
  | 'layers';
export type VideoEditorPanelId =
  | 'trim'
  | 'text'
  | 'gif-emoji'
  | 'annotate'
  | 'sequence'
  | 'layers'
  | 'transitions'
  | 'speed'
  | 'crop'
  | 'resize'
  | 'rotate'
  | 'audio'
  | 'format'
  | 'merge'
  | 'loudness';

export interface StudioRailItem<T extends string = string> {
  id: T;
  icon: string;
  label: string;
}
export type GifFilterId = 'none' | 'bw' | 'rainbow' | 'rumble' | 'vhs' | 'groovy';
export type GifVibeId = 'none' | 'glitch' | 'neon' | 'dreamy' | 'retro';
export type GifStickerCategory = 'trending' | 'favorites' | 'effects' | 'emoji' | 'accessories';
export type GifLayerKind = 'caption' | 'sticker';
export type GifTextAlign = 'left' | 'center' | 'right';
export type GifTextAnimation = 'none' | 'fade-in' | 'bounce' | 'typewriter' | 'shake';
export type GifFontFamily = 'sans' | 'serif' | 'mono' | 'impact';
export type GifReactionPresetId = 'mood' | 'vibe-check' | 'pov' | 'me-when' | 'unhinged';

export interface GifLayerItem {
  id: string;
  kind: GifLayerKind;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rotationDeg: number;
  startTime: number;
  endTime: number;
  text?: string;
  color?: string;
  fontSize?: number;
  fontFamily?: GifFontFamily;
  align?: GifTextAlign;
  bgEnabled?: boolean;
  animation?: GifTextAnimation;
  startAnimation?: StartAnimationConfig;
  presetId?: GifReactionPresetId;
  stickerId?: string;
  provider?: 'bundled' | 'giphy';
  externalId?: string;
  externalPreviewUrl?: string;
  externalAnimatedUrl?: string;
  attribution?: string;
}
export type AspectMode = 'crop' | 'pad';
export type SpeedMode = 0.5 | 1 | 1.5 | 2 | 'ramp';
export type LoudnessTarget = 'off' | 'youtube' | 'podcast';
export type CustomAudioMode = 'replace' | 'mix';
export type TimelineZoom = 1 | 2 | 4 | 8;
export type AnnotationTool =
  | 'select'
  | 'crop'
  | 'rectangle'
  | 'circle'
  | 'arrow'
  | 'freehand'
  | 'blur'
  | 'pixelate'
  | 'solid';
export type AnnotationScope = 'single-frame' | 'time-range' | 'whole-clip';

export interface AnnotationPoint {
  x: number;
  y: number;
}

export interface VideoAnnotation {
  id: string;
  type: Exclude<AnnotationTool, 'select' | 'crop'>;
  x: number;
  y: number;
  w: number;
  h: number;
  points?: readonly AnnotationPoint[];
  color: string;
  strokeWidth: number;
  opacity: number;
  scope: AnnotationScope;
  startTime: number;
  endTime: number;
}

export interface ScopedCropConfig {
  rect: NormalizedCropRect;
  scope: AnnotationScope;
  startTime: number;
  endTime: number;
}
export type VideoFormat = 'mp4' | 'webm' | 'mp3' | 'm4a';
export type ResizePreset = 'original' | '1080p' | '720p' | '480p';
export type RotationAngle = 0 | 90 | 180 | 270;
export type GifDirection = 'forward' | 'reverse' | 'boomerang';
export type GifQuality = 'sharp' | 'balanced' | 'compact';
export type GifExportFormat = 'gif' | 'mp4';
export type FrameDropStep = 1 | 2 | 3;
export type CaptionPosition = 'top' | 'center' | 'bottom';
export type CaptionSize = 'small' | 'medium' | 'large';
export type LoopCountMode = 'infinite' | '1' | '2' | '3' | 'custom';

export interface ChapterMarker {
  id: string;
  time: number;
  label: string;
}

export interface NormalizedCropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface VideoEditorPreset {
  id: string;
  chipLabel: string;
  title: string;
  summary: string;
  speed: number;
  crop: CropAspect;
  mute: boolean;
  fade: boolean;
  format: VideoFormat;
  resize?: ResizePreset;
  maxDurationSeconds: number | null;
}

export interface GifMakerPreset {
  id: string;
  chipLabel: string;
  title: string;
  summary: string;
  fps: number;
  width: number;
  loop: boolean;
  direction: GifDirection;
  speed: number;
  crop: CropAspect;
  quality: GifQuality;
  targetMB: number | null;
  maxDurationSeconds: number | null;
}

export interface PopularChipEntry {
  id: string;
  label: string;
  title: string;
  presetId: string;
}

export const VIDEO_EDITOR_PRESETS: readonly VideoEditorPreset[] = [
  {
    id: 'mp4-trim',
    chipLabel: 'MP4 → MP4 (trim)',
    title: 'Fast MP4 Trim',
    summary: 'Lossless cut · Keeps original audio',
    speed: 1,
    crop: 'original',
    mute: false,
    fade: false,
    format: 'mp4',
    resize: 'original',
    maxDurationSeconds: null,
  },
  {
    id: 'reel-vertical',
    chipLabel: 'MP4 → MP4 (9:16 Reel)',
    title: '9:16 Vertical Reel',
    summary: '9:16 crop · Up to 60s',
    speed: 1,
    crop: '9:16',
    mute: false,
    fade: false,
    format: 'mp4',
    maxDurationSeconds: 60,
  },
  {
    id: 'speed-2x',
    chipLabel: 'MP4 → MP4 (2× speed)',
    title: '2× Timelapse Clip',
    summary: 'Double speed · Synced audio',
    speed: 2,
    crop: 'original',
    mute: false,
    fade: false,
    format: 'mp4',
    maxDurationSeconds: null,
  },
  {
    id: 'mute-audio',
    chipLabel: 'MP4 → MP4 (mute audio)',
    title: 'Mute Video Clip',
    summary: 'Strip audio track completely',
    speed: 1,
    crop: 'original',
    mute: true,
    fade: false,
    format: 'mp4',
    maxDurationSeconds: null,
  },
  {
    id: 'whatsapp-status',
    chipLabel: 'MP4 → MP4 (30s clip)',
    title: 'WhatsApp Status',
    summary: 'Capped to 30s clip',
    speed: 1,
    crop: 'original',
    mute: false,
    fade: true,
    format: 'mp4',
    maxDurationSeconds: 30,
  },
  {
    id: 'webm-clip',
    chipLabel: 'MP4 → WebM (clip)',
    title: 'WebM Web Clip',
    summary: 'Convert trimmed clip to WebM',
    speed: 1,
    crop: 'original',
    mute: false,
    fade: false,
    format: 'webm',
    maxDurationSeconds: null,
  },
  {
    id: 'extract-mp3',
    chipLabel: 'MP4 → MP3 (audio)',
    title: 'Extract MP3 Audio',
    summary: 'Audio-only MP3 extraction',
    speed: 1,
    crop: 'original',
    mute: false,
    fade: false,
    format: 'mp3',
    maxDurationSeconds: null,
  },
  {
    id: 'square-social',
    chipLabel: 'MP4 → MP4 (1:1 square)',
    title: '1:1 Square Post',
    summary: 'Square center crop',
    speed: 1,
    crop: '1:1',
    mute: false,
    fade: false,
    format: 'mp4',
    maxDurationSeconds: null,
  },
  {
    id: 'landscape-16-9',
    chipLabel: 'MP4 → MP4 (16:9 crop)',
    title: '16:9 Widescreen',
    summary: '16:9 widescreen crop',
    speed: 1,
    crop: '16:9',
    mute: false,
    fade: false,
    format: 'mp4',
    maxDurationSeconds: null,
  },
  {
    id: 'slow-mo',
    chipLabel: 'MP4 → MP4 (0.5× slow-mo)',
    title: '0.5× Slow Motion',
    summary: 'Half-speed smooth clip',
    speed: 0.5,
    crop: 'original',
    mute: false,
    fade: false,
    format: 'mp4',
    maxDurationSeconds: null,
  },
];

export const GIF_MAKER_PRESETS: readonly GifMakerPreset[] = [
  {
    id: 'under-2mb-gif',
    chipLabel: 'MP4 → GIF (under 2 MB)',
    title: 'Under 2 MB GIF',
    summary: '10 fps · 360 px · Auto-fit',
    fps: 10,
    width: 360,
    loop: true,
    direction: 'forward',
    speed: 1,
    crop: 'original',
    quality: 'balanced',
    targetMB: 2,
    maxDurationSeconds: null,
  },
  {
    id: 'boomerang-gif',
    chipLabel: 'MP4 → GIF (Boomerang)',
    title: 'Boomerang Loop',
    summary: '12 fps · Ping-pong loop',
    fps: 12,
    width: 400,
    loop: true,
    direction: 'boomerang',
    speed: 1,
    crop: 'original',
    quality: 'balanced',
    targetMB: 5,
    maxDurationSeconds: 15,
  },
  {
    id: 'x-post',
    chipLabel: 'MP4 → GIF (X / 5 MB)',
    title: 'X (Twitter) GIF',
    summary: '15 fps · 480 px · Sharp',
    fps: 15,
    width: 480,
    loop: true,
    direction: 'forward',
    speed: 1,
    crop: 'original',
    quality: 'sharp',
    targetMB: 5,
    maxDurationSeconds: null,
  },
  {
    id: 'discord-gif',
    chipLabel: 'MP4 → GIF (Discord)',
    title: 'Discord GIF',
    summary: '15 fps · 480 px · Sharp palette',
    fps: 15,
    width: 480,
    loop: true,
    direction: 'forward',
    speed: 1,
    crop: 'original',
    quality: 'sharp',
    targetMB: 8,
    maxDurationSeconds: 60,
  },
  {
    id: 'email-friendly',
    chipLabel: 'MP4 → GIF (Email 1 MB)',
    title: 'Email-friendly GIF',
    summary: '8 fps · 320 px · Compact',
    fps: 8,
    width: 320,
    loop: true,
    direction: 'forward',
    speed: 1,
    crop: 'original',
    quality: 'compact',
    targetMB: 1,
    maxDurationSeconds: null,
  },
  {
    id: 'sticker-square',
    chipLabel: 'MP4 → GIF (1:1 sticker)',
    title: '1:1 Square Sticker',
    summary: '12 fps · 360 px · 1:1 crop',
    fps: 12,
    width: 360,
    loop: true,
    direction: 'forward',
    speed: 1,
    crop: '1:1',
    quality: 'sharp',
    targetMB: 3,
    maxDurationSeconds: 30,
  },
  {
    id: 'reverse-gif',
    chipLabel: 'MP4 → GIF (Reverse)',
    title: 'Reverse GIF',
    summary: '12 fps · Plays backwards',
    fps: 12,
    width: 400,
    loop: true,
    direction: 'reverse',
    speed: 1,
    crop: 'original',
    quality: 'balanced',
    targetMB: 5,
    maxDurationSeconds: null,
  },
  {
    id: 'fast-gif',
    chipLabel: 'MP4 → GIF (1.5× speed)',
    title: '1.5× Fast GIF',
    summary: '15 fps · 400 px · Compact',
    fps: 15,
    width: 400,
    loop: true,
    direction: 'forward',
    speed: 1.5,
    crop: 'original',
    quality: 'compact',
    targetMB: 4,
    maxDurationSeconds: null,
  },
  {
    id: 'no-loop-gif',
    chipLabel: 'MP4 → GIF (Play once)',
    title: 'Single-Play GIF',
    summary: '10 fps · Loop disabled',
    fps: 10,
    width: 420,
    loop: false,
    direction: 'forward',
    speed: 1,
    crop: 'original',
    quality: 'sharp',
    targetMB: null,
    maxDurationSeconds: null,
  },
];

const editorById = new Map(VIDEO_EDITOR_PRESETS.map((p) => [p.id, p]));
const gifById = new Map(GIF_MAKER_PRESETS.map((p) => [p.id, p]));

function mapEditorChip(id: string, customLabel?: string): PopularChipEntry {
  const preset = editorById.get(id)!;
  return {
    id: customLabel ? `${id}-${customLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-')}` : id,
    label: customLabel || preset.chipLabel,
    title: `${preset.title} — ${preset.summary}`,
    presetId: id,
  };
}

function mapGifChip(id: string, customLabel?: string): PopularChipEntry {
  const preset = gifById.get(id)!;
  return {
    id: customLabel ? `${id}-${customLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-')}` : id,
    label: customLabel || preset.chipLabel,
    title: `${preset.title} — ${preset.summary}`,
    presetId: id,
  };
}

export const VIDEO_EDITOR_CHIP_GROUPS: readonly PopularChipEntry[][] = [
  [
    mapEditorChip('mp4-trim'),
    mapEditorChip('reel-vertical'),
    mapEditorChip('speed-2x'),
    mapEditorChip('mute-audio'),
    mapEditorChip('whatsapp-status'),
    mapEditorChip('webm-clip'),
  ],
  [
    mapEditorChip('mp4-trim', 'MOV → MP4 (trim)'),
    mapEditorChip('mp4-trim', 'WebM → MP4 (convert)'),
    mapEditorChip('extract-mp3'),
    mapEditorChip('square-social'),
    mapEditorChip('landscape-16-9'),
    mapEditorChip('slow-mo'),
  ],
];

export const GIF_MAKER_CHIP_GROUPS: readonly PopularChipEntry[][] = [
  [
    mapGifChip('under-2mb-gif'),
    mapGifChip('reverse-gif'),
    mapGifChip('x-post'),
    mapGifChip('discord-gif'),
    mapGifChip('email-friendly'),
    mapGifChip('sticker-square'),
  ],
  [
    mapGifChip('under-2mb-gif', 'MOV → GIF (under 2 MB)'),
    mapGifChip('x-post', 'WebM → GIF (Slack 5 MB)'),
    mapGifChip('no-loop-gif'),
    mapGifChip('sticker-square', 'MOV → GIF (1:1 crop)'),
    mapGifChip('reverse-gif', 'WebM → GIF (Reverse)'),
    mapGifChip('email-friendly', 'MOV → GIF (Email 1 MB)'),
  ],
];

export interface TimelineHoverPreview {
  clipId: string;
  url: string;
  sourceKind: MediaSourceKind;
  localTime: number;
  globalTime: number;
  clipName: string;
  fallbackThumb: string | null;
}
