import { formatBytes, getFileExtension } from './format';

export const MAX_FILE_SIZE_BYTES = 150 * 1024 * 1024; // 150 MB in-browser limit
export const MAX_AUDIO_FILE_SIZE_BYTES = 100 * 1024 * 1024; // 100 MB limit for attached audio
export const MAX_DURATION_SECONDS = 180; // 3 minutes max for client-side WASM memory
export const MIN_CLIP_SECONDS = 0.2;

export const ACCEPTED_EXTENSIONS = new Set(['mp4', 'mov', 'webm']);
export const ACCEPTED_IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp']);
export const ACCEPTED_EDITOR_MEDIA_EXTENSIONS = new Set([
  ...ACCEPTED_EXTENSIONS,
  ...ACCEPTED_IMAGE_EXTENSIONS,
]);
export const ACCEPTED_AUDIO_EXTENSIONS = new Set(['mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac']);
export const ACCEPTED_MIME_TYPES = new Set([
  'video/mp4',
  'video/quicktime',
  'video/webm',
  'video/x-m4v',
]);
export const ACCEPTED_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
]);
export const ACCEPTED_EDITOR_MEDIA_MIME_TYPES = new Set([
  ...ACCEPTED_MIME_TYPES,
  ...ACCEPTED_IMAGE_MIME_TYPES,
]);
export const ACCEPTED_AUDIO_MIME_TYPES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/mp4',
  'audio/x-m4a',
  'audio/aac',
  'audio/ogg',
  'audio/flac',
]);

export function validateAudioFile(file: Pick<File, 'name' | 'size' | 'type'>): ValidationResult {
  const ext = getFileExtension(file.name);
  const normalizedType = (file.type || '').toLowerCase();
  const extAllowed = ACCEPTED_AUDIO_EXTENSIONS.has(ext);
  const mimeAllowed = normalizedType === '' || ACCEPTED_AUDIO_MIME_TYPES.has(normalizedType);

  if (!extAllowed || !mimeAllowed) {
    return {
      valid: false,
      title: 'Unsupported audio format',
      message: `"${file.name}" isn't supported. Choose an MP3, WAV, M4A, AAC, OGG, or FLAC audio file.`,
    };
  }
  if (file.size <= 0) {
    return {
      valid: false,
      title: 'Empty audio file',
      message: 'This audio file appears to be empty.',
    };
  }
  if (file.size > MAX_AUDIO_FILE_SIZE_BYTES) {
    return {
      valid: false,
      title: 'Audio file is too large',
      message: `"${file.name}" is ${formatBytes(file.size)}. Attached audio supports files up to ${formatBytes(MAX_AUDIO_FILE_SIZE_BYTES)}.`,
    };
  }
  return { valid: true };
}

export interface ValidationResult {
  valid: boolean;
  title?: string;
  message?: string;
  mediaKind?: 'video' | 'image';
}

export function isImageFile(file: Pick<File, 'name' | 'type'>): boolean {
  const ext = getFileExtension(file.name);
  const mime = (file.type || '').toLowerCase();
  if (ACCEPTED_IMAGE_EXTENSIONS.has(ext)) return true;
  if (ACCEPTED_IMAGE_MIME_TYPES.has(mime)) return true;
  return false;
}

export function validateEditorMediaFile(
  file: Pick<File, 'name' | 'size' | 'type'>
): ValidationResult {
  const ext = getFileExtension(file.name);
  const normalizedType = (file.type || '').toLowerCase();
  const isImg = isImageFile(file);
  const extAllowed = isImg
    ? ACCEPTED_IMAGE_EXTENSIONS.has(ext) || normalizedType.startsWith('image/')
    : ACCEPTED_EXTENSIONS.has(ext);
  const mimeAllowed = isImg
    ? normalizedType === '' || ACCEPTED_IMAGE_MIME_TYPES.has(normalizedType)
    : normalizedType === '' || ACCEPTED_MIME_TYPES.has(normalizedType);

  if (!extAllowed || !mimeAllowed) {
    return {
      valid: false,
      title: 'Unsupported file format',
      message: `"${file.name}" isn't supported. Choose an MP4, MOV, WebM video, or PNG, JPG, WebP image.`,
    };
  }

  if (file.size <= 0) {
    return {
      valid: false,
      title: 'Empty file',
      message: 'This file appears to be empty. Please choose a valid media file.',
    };
  }

  if (file.size > MAX_FILE_SIZE_BYTES) {
    return {
      valid: false,
      title: 'File is too large',
      message: `"${file.name}" is ${formatBytes(file.size)}. Local browser processing supports files up to ${formatBytes(MAX_FILE_SIZE_BYTES)}.`,
    };
  }

  return { valid: true, mediaKind: isImg ? 'image' : 'video' };
}

export function validateVideoFile(file: Pick<File, 'name' | 'size' | 'type'>): ValidationResult {
  const ext = getFileExtension(file.name);
  const normalizedType = (file.type || '').toLowerCase();
  const extAllowed = ACCEPTED_EXTENSIONS.has(ext);
  const mimeAllowed = normalizedType === '' || ACCEPTED_MIME_TYPES.has(normalizedType);

  if (!extAllowed || !mimeAllowed) {
    return {
      valid: false,
      title: 'Unsupported video format',
      message: `"${file.name}" isn't supported. Please choose an MP4, MOV, or WebM video file.`,
    };
  }

  if (file.size <= 0) {
    return {
      valid: false,
      title: 'Empty file',
      message: 'This file appears to be empty. Please choose a valid video.',
    };
  }

  if (file.size > MAX_FILE_SIZE_BYTES) {
    return {
      valid: false,
      title: 'File is too large',
      message: `"${file.name}" is ${formatBytes(file.size)}. Local browser processing supports files up to ${formatBytes(MAX_FILE_SIZE_BYTES)}.`,
    };
  }

  return { valid: true };
}

export function validateDuration(durationSeconds: number): ValidationResult {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    return {
      valid: false,
      title: 'Unreadable video duration',
      message: 'This video may be corrupted or use a codec your browser cannot decode.',
    };
  }

  if (durationSeconds > MAX_DURATION_SECONDS) {
    const mins = Math.round(MAX_DURATION_SECONDS / 60);
    return {
      valid: false,
      title: 'Video is too long',
      message: `Local processing supports videos up to ${mins} minutes to stay within browser memory limits.`,
    };
  }

  return { valid: true };
}

export function validateTrimRange(
  start: number,
  end: number,
  duration: number
): ValidationResult {
  if (!Number.isFinite(start) || !Number.isFinite(end) || !Number.isFinite(duration) || duration <= 0) {
    return {
      valid: false,
      title: 'Invalid clip range',
      message: 'Please select a valid start and end time.',
    };
  }
  const clipLength = end - start;
  const minRequired = Math.min(MIN_CLIP_SECONDS, duration);
  if (clipLength < minRequired - 0.001) {
    return {
      valid: false,
      title: 'Clip is too short',
      message: `Select at least ${minRequired.toFixed(1)}s to export.`,
    };
  }
  return { valid: true };
}

/**
 * Inspects container atoms/elements (ISO BMFF 'soun'/'mp4a' or Matroska 'A_OPUS'/'A_VORBIS'/'A_AAC')
 * plus browser HTMLVideoElement metadata to detect whether a video file contains an audio track.
 */
export function hasAudioMarkersInBytes(bytes: Uint8Array, ext: string): boolean {
  const decodeSlice = (buf: Uint8Array): string => {
    let out = '';
    for (let i = 0; i < buf.length; i++) {
      const code = buf[i];
      out += code >= 32 && code <= 126 ? String.fromCharCode(code) : ' ';
    }
    return out;
  };
  const ascii = decodeSlice(bytes);
  if (ext === 'webm') {
    return /A_OPUS|A_VORBIS|A_AAC|A_PCM|A_FLAC/.test(ascii);
  }
  return /\bsoun\b|mp4a|ac-3|ec-3|\bOpus\b/.test(ascii);
}

export async function detectVideoHasAudio(
  file: File,
  videoEl?: HTMLVideoElement | null
): Promise<boolean> {
  if (videoEl) {
    const anyEl = videoEl as unknown as {
      mozHasAudio?: boolean;
      audioTracks?: { length: number };
      webkitAudioDecodedByteCount?: number;
    };
    if (anyEl.mozHasAudio === true) return true;
    if (anyEl.audioTracks && anyEl.audioTracks.length > 0) return true;
    if ((anyEl.webkitAudioDecodedByteCount ?? 0) > 0) return true;
  }

  const ext = getFileExtension(file.name);
  try {
    const chunkSize = Math.min(file.size, 512 * 1024);
    const headBuf = new Uint8Array(await file.slice(0, chunkSize).arrayBuffer());
    if (hasAudioMarkersInBytes(headBuf, ext)) return true;

    if (file.size > chunkSize) {
      const tailStart = Math.max(chunkSize, file.size - chunkSize);
      const tailBuf = new Uint8Array(await file.slice(tailStart, file.size).arrayBuffer());
      if (hasAudioMarkersInBytes(tailBuf, ext)) return true;
    }
    return false;
  } catch {
    return false;
  }
}
