// @vitest-environment jsdom
import '@angular/compiler';
import { describe, expect, it, vi } from 'vitest';
import { resolveToolVariantFromUrl } from '../app/app.component';
import {
  GIF_MAKER_CHIP_GROUPS,
  GIF_MAKER_PRESETS,
  VIDEO_EDITOR_CHIP_GROUPS,
  VIDEO_EDITOR_PRESETS,
} from '../lib/presets';
import { resolveLoopCountValue, VideoTrimmerStateService } from './video-trimmer-state.service';

describe('VideoTrimmerStateService & Separate Tool Variants', () => {
  it('resolves distinct tool variants from URL paths', () => {
    expect(resolveToolVariantFromUrl('/video-trimmer')).toBe('video-editor');
    expect(resolveToolVariantFromUrl('/trim-video')).toBe('video-editor');
    expect(resolveToolVariantFromUrl('/gif-maker')).toBe('gif-maker');
    expect(resolveToolVariantFromUrl('/video-to-gif')).toBe('gif-maker');
    expect(resolveToolVariantFromUrl('/mp4-to-gif')).toBe('gif-maker');
  });

  it('provides distinct rotating chip groups for Video Editor and GIF Maker', () => {
    expect(VIDEO_EDITOR_CHIP_GROUPS.length).toBeGreaterThanOrEqual(2);
    expect(GIF_MAKER_CHIP_GROUPS.length).toBeGreaterThanOrEqual(2);

    expect(VIDEO_EDITOR_CHIP_GROUPS[0].map((c) => c.label)).toEqual([
      'MP4 → MP4 (trim)',
      'MP4 → MP4 (9:16 Reel)',
      'MP4 → MP4 (2× speed)',
      'MP4 → MP4 (mute audio)',
      'MP4 → MP4 (30s clip)',
      'MP4 → WebM (clip)',
    ]);

    expect(GIF_MAKER_CHIP_GROUPS[0].map((c) => c.label)).toEqual([
      'MP4 → GIF (under 2 MB)',
      'MP4 → GIF (Boomerang)',
      'MP4 → GIF (X / 5 MB)',
      'MP4 → GIF (Discord)',
      'MP4 → GIF (Email 1 MB)',
      'MP4 → GIF (1:1 sticker)',
    ]);
  });

  it('applies Video Editor presets with crop, speed, mute, and duration caps', () => {
    const svc = new VideoTrimmerStateService();
    svc.setToolVariant('video-editor');
    expect(svc.mode()).toBe('trim');

    const file = new File(['abc'], 'sample.mp4', { type: 'video/mp4' });
    svc.setFile(file, 'blob:src-1');
    svc.setVideoMeta({ duration: 90, width: 1280, height: 720 });

    const reel = VIDEO_EDITOR_PRESETS.find((p) => p.id === 'reel-vertical')!;
    svc.applyVideoEditorPreset(reel);
    expect(svc.videoEditor().crop).toBe('9:16');
    expect(svc.trimEnd()).toBe(60);

    const speed2x = VIDEO_EDITOR_PRESETS.find((p) => p.id === 'speed-2x')!;
    svc.applyVideoEditorPreset(speed2x);
    expect(svc.videoEditor().speed).toBe(2);
    expect(svc.videoEditor().crop).toBe('original');
    expect(svc.trimEnd()).toBe(90);

    const mutePreset = VIDEO_EDITOR_PRESETS.find((p) => p.id === 'mute-audio')!;
    svc.applyVideoEditorPreset(mutePreset);
    expect(svc.videoEditor().mute).toBe(true);
  });

  it('applies GIF Maker presets including boomerang, quality, crop, and targetMB', () => {
    const svc = new VideoTrimmerStateService();
    svc.setToolVariant('gif-maker');
    expect(svc.mode()).toBe('gif');

    const boomerang = GIF_MAKER_PRESETS.find((p) => p.id === 'boomerang-gif')!;
    svc.applyGifPreset(boomerang);
    expect(svc.gif().direction).toBe('boomerang');
    expect(svc.gif().targetMB).toBe('5');

    const sticker = GIF_MAKER_PRESETS.find((p) => p.id === 'sticker-square')!;
    svc.applyGifPreset(sticker);
    expect(svc.gif().crop).toBe('1:1');
    expect(svc.gif().quality).toBe('sharp');
  });

  it('preserves settings on editAgain and revokes object URLs on replace/startOver', () => {
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const svc = new VideoTrimmerStateService();
    svc.setToolVariant('gif-maker');
    const f1 = new File(['a'], 'one.mp4', { type: 'video/mp4' });
    const f2 = new File(['b'], 'two.mp4', { type: 'video/mp4' });

    svc.updateGif({ direction: 'boomerang', captionText: 'ACKLET', fps: 14 });
    svc.setFile(f1, 'blob:src-1');
    svc.setOutput({
      blob: new Blob(['gif'], { type: 'image/gif' }),
      url: 'blob:out-1',
      filename: 'one.gif',
      formatLabel: 'GIF',
      sizeBytes: 1000,
      width: 360,
      height: 202,
      duration: 2,
      note: '',
      noteTone: 'success',
    });
    expect(svc.screen()).toBe('result');

    svc.editAgain();
    expect(svc.screen()).toBe('editor');
    expect(svc.gif().direction).toBe('boomerang');
    expect(svc.gif().captionText).toBe('ACKLET');

    svc.setFile(f2, 'blob:src-2');
    expect(revokeSpy).toHaveBeenCalledWith('blob:src-1');
    expect(revokeSpy).toHaveBeenCalledWith('blob:out-1');

    svc.startOver();
    expect(revokeSpy).toHaveBeenCalledWith('blob:src-2');
    expect(svc.file()).toBeNull();
    expect(svc.output()).toBeNull();
    expect(svc.screen()).toBe('hero');

    revokeSpy.mockRestore();
  });

  it('tracks up to 20 undo/redo steps and clears audio-only formats for silent clips', () => {
    const svc = new VideoTrimmerStateService();
    svc.setToolVariant('video-editor');

    for (let i = 1; i <= 25; i++) {
      svc.updateVideoEditor({ volumePercent: 50 + i });
    }
    expect(svc.videoEditor().volumePercent).toBe(75);
    expect(svc.canUndo()).toBe(true);

    let undoCount = 0;
    while (svc.canUndo()) {
      expect(svc.undo()).toBe(true);
      undoCount++;
    }
    expect(undoCount).toBe(20);
    expect(svc.canRedo()).toBe(true);

    expect(svc.redo()).toBe(true);
    svc.updateVideoEditor({ format: 'mp3' });
    expect(svc.canRedo()).toBe(false);

    svc.setHasAudioTrack(false);
    expect(svc.videoEditor().format).toBe('mp4');
  });

  it('keeps max 3 recent files, caps merge clips at 5 with reorder, and resolves loop count', () => {
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const svc = new VideoTrimmerStateService();

    const files = [1, 2, 3, 4, 5, 6].map(
      (n) => new File([`data-${n}`], `clip-${n}.mp4`, { type: 'video/mp4' })
    );
    files.slice(0, 4).forEach((file, idx) => svc.setFile(file, `blob:f-${idx}`));

    expect(svc.recentFiles().map((r) => r.name)).toEqual([
      'clip-4.mp4',
      'clip-3.mp4',
      'clip-2.mp4',
    ]);

    svc.addMergeClips(
      files.map((file, i) => ({
        id: `m-${i + 1}`,
        file,
        name: file.name,
        width: 1280,
        height: 720,
        duration: 5,
        size: file.size,
      }))
    );
    expect(svc.mergeClips()).toHaveLength(5);
    svc.reorderMergeClips(0, 3);
    expect(svc.mergeClips()[3].file.name).toBe('clip-1.mp4');
    svc.removeMergeClip('m-1');
    expect(svc.mergeClips()).toHaveLength(4);

    svc.updateGif({ loopMode: 'infinite', customLoopCount: 99 });
    expect(resolveLoopCountValue(svc.gif())).toBeNull();
    svc.updateGif({ loopMode: '2' });
    expect(resolveLoopCountValue(svc.gif())).toBe(2);
    svc.updateGif({ loopMode: 'custom', customLoopCount: 25 });
    expect(resolveLoopCountValue(svc.gif())).toBe(20);

    revokeSpy.mockRestore();
  });

  it('supports inline filename renaming while preserving extensions and clearing on startOver', () => {
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const svc = new VideoTrimmerStateService();
    const file = new File(['abc'], 'Screen Recording.mov', { type: 'video/quicktime' });
    svc.setFile(file, 'blob:src-rename');

    expect(svc.displayFilename()).toBe('Screen Recording.mov');

    svc.renameFile('Product Demo');
    expect(svc.displayFilename()).toBe('Product Demo.mov');

    svc.renameFile('custom-cut.mp4');
    expect(svc.displayFilename()).toBe('custom-cut.mp4');

    svc.renameFile('   /\\:*?"<>|   ');
    expect(svc.displayFilename()).toBe('custom-cut.mp4');

    svc.startOver();
    expect(svc.displayFilename()).toBe('');
    revokeSpy.mockRestore();
  });

  it('defaults new Video Editor features off and manages in-memory markers and batch outputs', () => {
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const svc = new VideoTrimmerStateService();
    const cfg = svc.videoEditor();
    expect(cfg.speedPreset).toBe(1);
    expect(cfg.loudness).toBe('off');
    expect(cfg.aspectMode).toBe('crop');
    expect(cfg.batchExport).toBe(false);
    expect(svc.markers()).toEqual([]);
    expect(svc.timelineZoom()).toBe(1);
    expect(svc.annotations()).toEqual([]);

    const f1 = new File(['abc'], 'demo.mp4', { type: 'video/mp4' });
    svc.setFile(f1, 'blob:src-m');
    svc.setVideoMeta({ duration: 30, width: 1280, height: 720 });

    svc.addAnnotation({
      id: 'a-1',
      type: 'rectangle',
      x: 0.1,
      y: 0.1,
      w: 0.3,
      h: 0.2,
      color: '#EF4444',
      strokeWidth: 4,
      opacity: 1,
      scope: 'time-range',
      startTime: 1,
      endTime: 5,
    });
    expect(svc.annotations()).toHaveLength(1);
    svc.updateAnnotation('a-1', { x: 0.25 });
    expect(svc.annotations()[0].x).toBe(0.25);
    expect(svc.undo()).toBe(true);
    expect(svc.annotations()[0].x).toBe(0.1);
    expect(svc.redo()).toBe(true);
    expect(svc.annotations()[0].x).toBe(0.25);
    svc.removeAnnotation('a-1');
    expect(svc.annotations()).toHaveLength(0);
    expect(svc.undo()).toBe(true);
    expect(svc.annotations()).toHaveLength(1);
    svc.clearAnnotations();
    expect(svc.annotations()).toHaveLength(0);

    svc.applyScopedCrop({
      rect: { x: 0.1, y: 0.1, w: 0.5, h: 0.5 },
      scope: 'time-range',
      startTime: 1,
      endTime: 4,
    });
    expect(svc.appliedCrop()?.scope).toBe('time-range');
    expect(svc.undo()).toBe(true);
    expect(svc.appliedCrop()).toBeNull();
    expect(svc.redo()).toBe(true);
    expect(svc.appliedCrop()?.scope).toBe('time-range');
    svc.resetScopedCrop();
    expect(svc.appliedCrop()).toBeNull();
    expect(svc.undo()).toBe(true);
    expect(svc.appliedCrop()?.scope).toBe('time-range');

    const m2 = svc.addMarker(15, 'Middle');
    const m1 = svc.addMarker(2, 'Start');
    expect(svc.markers().map((m) => m.label)).toEqual(['Start', 'Middle']);
    svc.renameMarker(m2.id, 'Main Demo');
    expect(svc.markers()[1].label).toBe('Main Demo');
    svc.removeMarker(m1.id);
    expect(svc.markers()).toHaveLength(1);

    const art1 = {
      blob: new Blob(['1']),
      url: 'blob:out-mp4',
      filename: 'demo.mp4',
      formatLabel: 'MP4' as const,
      sizeBytes: 100,
      width: 1280,
      height: 720,
      duration: 10,
      note: '',
      noteTone: 'success' as const,
    };
    const art2 = {
      ...art1,
      url: 'blob:out-webm',
      filename: 'demo.webm',
      formatLabel: 'WebM' as const,
    };
    svc.setOutput(art1, [art1, art2]);
    expect(svc.batchOutputs()).toHaveLength(2);

    svc.renameOutput('final-release');
    expect(svc.output()?.filename).toBe('final-release.mp4');
    expect(svc.batchOutputs().map((b) => b.filename)).toEqual([
      'final-release.mp4',
      'final-release.webm',
    ]);

    svc.setCustomAudio({
      file: new File(['audio'], 'music.mp3', { type: 'audio/mpeg' }),
      name: 'music.mp3',
      url: 'blob:custom-audio-1',
      duration: 12,
      size: 1024,
      mode: 'mix',
      volumePercent: 100,
      loop: false,
      startOffsetSec: 0,
      applyFade: false,
    });
    expect(svc.customAudio()?.mode).toBe('mix');
    svc.updateCustomAudio({ volumePercent: 250, startOffsetSec: 99, loop: true });
    expect(svc.customAudio()?.volumePercent).toBe(200);
    expect(svc.customAudio()?.startOffsetSec).toBeLessThan(svc.selectedDuration());
    expect(svc.customAudio()?.loop).toBe(true);

    svc.startOver();
    expect(revokeSpy).toHaveBeenCalledWith('blob:custom-audio-1');
    expect(revokeSpy).toHaveBeenCalledWith('blob:out-mp4');
    expect(revokeSpy).toHaveBeenCalledWith('blob:out-webm');
    expect(svc.customAudio()).toBeNull();
    expect(svc.markers()).toEqual([]);
    expect(svc.batchOutputs()).toEqual([]);
    revokeSpy.mockRestore();
  });
});
