import { describe, expect, it } from 'vitest';
import {
  MAX_AUDIO_FILE_SIZE_BYTES,
  MAX_DURATION_SECONDS,
  MAX_FILE_SIZE_BYTES,
  hasAudioMarkersInBytes,
  isImageFile,
  validateAudioFile,
  validateDuration,
  validateEditorMediaFile,
  validateTrimRange,
  validateVideoFile,
} from './validation';

function encodeAsciiBytes(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

describe('Video Trimmer validation utilities', () => {
  it('accepts MP4, MOV, and WebM files within limits', () => {
    expect(validateVideoFile({ name: 'clip.mp4', size: 1024, type: 'video/mp4' }).valid).toBe(true);
    expect(validateVideoFile({ name: 'clip.MOV', size: 2048, type: 'video/quicktime' }).valid).toBe(true);
    expect(validateVideoFile({ name: 'clip.webm', size: 4096, type: 'video/webm' }).valid).toBe(true);
  });

  it('rejects unsupported extensions, empty files, and oversized files', () => {
    expect(validateVideoFile({ name: 'clip.avi', size: 1024, type: 'video/x-msvideo' }).valid).toBe(false);
    expect(validateVideoFile({ name: 'empty.mp4', size: 0, type: 'video/mp4' }).valid).toBe(false);
    expect(
      validateVideoFile({ name: 'huge.mp4', size: MAX_FILE_SIZE_BYTES + 1, type: 'video/mp4' }).valid
    ).toBe(false);
  });

  it('validates duration and trim range bounds', () => {
    expect(validateDuration(10).valid).toBe(true);
    expect(validateDuration(0).valid).toBe(false);
    expect(validateDuration(MAX_DURATION_SECONDS + 1).valid).toBe(false);

    expect(validateTrimRange(0, 2, 10).valid).toBe(true);
    expect(validateTrimRange(1, 1.05, 10).valid).toBe(false);
  });

  it('detects audio markers accurately for MP4, MOV, and WebM containers', () => {
    expect(hasAudioMarkersInBytes(encodeAsciiBytes('ftypisom...moov...trak...hdlr...vide'), 'mp4')).toBe(false);
    expect(hasAudioMarkersInBytes(encodeAsciiBytes('ftypisom...moov...trak...hdlr...soun...mp4a'), 'mp4')).toBe(true);
    expect(hasAudioMarkersInBytes(encodeAsciiBytes('ftypqt  ...moov...trak...hdlr...soun'), 'mov')).toBe(true);
    expect(hasAudioMarkersInBytes(encodeAsciiBytes('webm...V_VP9'), 'webm')).toBe(false);
    expect(hasAudioMarkersInBytes(encodeAsciiBytes('webm...V_VP9...A_OPUS'), 'webm')).toBe(true);
  });

  it('validates custom audio files (MP3, WAV, M4A, OGG) and rejects invalid or oversized files', () => {
    expect(validateAudioFile({ name: 'track.mp3', size: 1024, type: 'audio/mpeg' }).valid).toBe(true);
    expect(validateAudioFile({ name: 'voice.wav', size: 2048, type: 'audio/wav' }).valid).toBe(true);
    expect(validateAudioFile({ name: 'clip.m4a', size: 2048, type: 'audio/mp4' }).valid).toBe(true);
    expect(validateAudioFile({ name: 'notes.txt', size: 2048, type: 'text/plain' }).valid).toBe(false);
    expect(validateAudioFile({ name: 'empty.mp3', size: 0, type: 'audio/mpeg' }).valid).toBe(false);
    expect(
      validateAudioFile({ name: 'huge.mp3', size: MAX_AUDIO_FILE_SIZE_BYTES + 1, type: 'audio/mpeg' }).valid
    ).toBe(false);
  });

  it('accepts supported image files and detects image vs video media kind', () => {
    expect(isImageFile({ name: 'banner.png', type: 'image/png' })).toBe(true);
    expect(isImageFile({ name: 'clip.mp4', type: 'video/mp4' })).toBe(false);

    const imgCheck = validateEditorMediaFile({ name: 'cover.webp', size: 2048, type: 'image/webp' });
    expect(imgCheck.valid).toBe(true);
    expect(imgCheck.mediaKind).toBe('image');

    const vidCheck = validateEditorMediaFile({ name: 'clip.mp4', size: 2048, type: 'video/mp4' });
    expect(vidCheck.valid).toBe(true);
    expect(vidCheck.mediaKind).toBe('video');

    expect(validateEditorMediaFile({ name: 'bad.txt', size: 2048, type: 'text/plain' }).valid).toBe(false);
  });
});
