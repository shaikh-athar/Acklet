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
      'MP4 → GIF (Reverse)',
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

  it('applies GIF Maker presets including reverse, play once, quality, crop, and targetMB', () => {
    const svc = new VideoTrimmerStateService();
    svc.setToolVariant('gif-maker');
    expect(svc.mode()).toBe('gif');

    const reverse = GIF_MAKER_PRESETS.find((p) => p.id === 'reverse-gif')!;
    svc.applyGifPreset(reverse);
    expect(svc.gif().direction).toBe('reverse');
    expect(svc.gif().targetMB).toBe('5');

    const noLoop = GIF_MAKER_PRESETS.find((p) => p.id === 'no-loop-gif')!;
    svc.applyGifPreset(noLoop);
    expect(svc.gif().playOnce).toBe(true);
    expect(svc.gif().direction).toBe('forward');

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

    // Undo / Redo also covers merge changes, aspect crop preview, and Video Editor panel toggling
    expect(svc.undo()).toBe(true);
    expect(svc.mergeClips()).toHaveLength(5);
    expect(svc.redo()).toBe(true);
    expect(svc.mergeClips()).toHaveLength(4);

    expect(svc.activeVideoEditorPanel()).toBe('trim');
    svc.toggleVideoEditorPanel('speed');
    expect(svc.activeVideoEditorPanel()).toBe('speed');
    svc.toggleVideoEditorPanel('speed');
    expect(svc.activeVideoEditorPanel()).toBeNull();

    svc.previewAspectCrop('16:9');
    expect(svc.pendingCropAspect()).toBe('16:9');
    expect(svc.pendingCropRect()).not.toBeNull();
    expect(svc.videoEditor().crop).toBe('original');
    svc.clearPendingCropPreview();
    expect(svc.pendingCropRect()).toBeNull();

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

  it('manages GIF Maker layers, studio panel toggling, and undo/redo for layer & filter edits', () => {
    const svc = new VideoTrimmerStateService();
    svc.setToolVariant('gif-maker');
    svc.toggleGifPanel('text');
    expect(svc.activeGifPanel()).toBe('text');
    svc.toggleGifPanel('text');
    expect(svc.activeGifPanel()).toBeNull();
    svc.toggleGifPanel('stickers');
    svc.toggleGifPanel('loop');
    expect(svc.activeGifPanel()).toBe('loop');
    svc.toggleGifPanel('filters');
    expect(svc.activeGifPanel()).toBe('filters');

    // Stacked filters stay synchronized and reaction presets add only a caption (no auto-sticker)
    svc.updateGif({ filters: ['groovy', 'vhs'], filterIntensity: 90 });
    expect(svc.gif().filters).toEqual(['groovy', 'vhs']);
    expect(svc.gif().filter).toBe('groovy');

    const countBeforePreset = svc.gif().layers.length;
    const moodCap = svc.applyReactionPreset('unhinged');
    expect(moodCap?.kind).toBe('caption');
    expect(svc.gif().layers).toHaveLength(countBeforePreset + 1);
    expect(svc.gif().layers.some((l) => l.kind === 'sticker')).toBe(false);
    svc.undo();
    svc.undo();

    svc.addGifLayer({
      id: 'layer-1',
      kind: 'caption',
      name: 'Hello',
      text: 'Hello',
      x: 0.1,
      y: 0.7,
      w: 0.8,
      h: 0.15,
      rotationDeg: 0,
      startTime: 0,
      endTime: 2,
    });
    svc.addGifLayer({
      id: 'layer-2',
      kind: 'sticker',
      name: 'WOW',
      stickerId: 'wow-burst',
      x: 0.4,
      y: 0.4,
      w: 0.2,
      h: 0.2,
      rotationDeg: 15,
      startTime: 0.5,
      endTime: 2.5,
    });
    expect(svc.gif().layers.map((l) => l.id)).toEqual(['layer-1', 'layer-2']);

    svc.reorderGifLayers(0, 1);
    expect(svc.gif().layers.map((l) => l.id)).toEqual(['layer-2', 'layer-1']);

    svc.updateGifLayer('layer-2', { rotationDeg: 45 });
    expect(svc.gif().layers[0].rotationDeg).toBe(45);
    expect(svc.undo()).toBe(true);
    expect(svc.gif().layers[0].rotationDeg).toBe(15);
    expect(svc.undo()).toBe(true);
    expect(svc.gif().layers.map((l) => l.id)).toEqual(['layer-1', 'layer-2']);
    expect(svc.redo()).toBe(true);
    expect(svc.gif().layers.map((l) => l.id)).toEqual(['layer-2', 'layer-1']);

    svc.removeGifLayer('layer-2');
    expect(svc.gif().layers.map((l) => l.id)).toEqual(['layer-1']);

    // Session consent and favorites remain strictly in-memory
    expect(svc.giphyConsentGranted()).toBe(false);
    svc.grantGiphyConsent();
    expect(svc.giphyConsentGranted()).toBe(true);

    const giphySample = {
      id: 'g-abc',
      title: 'Pop',
      previewUrl: '/api/giphy/media/g-abc?kind=preview',
      animatedUrl: '/api/giphy/media/g-abc?kind=animated',
      width: 200,
      height: 200,
      attribution: 'Powered by GIPHY',
    };
    svc.toggleGiphyFavorite(giphySample);
    expect(svc.isGiphyFavorite('g-abc')).toBe(true);
    svc.toggleGiphyFavorite(giphySample);
    expect(svc.isGiphyFavorite('g-abc')).toBe(false);

    // Vibe, reaction preset, and text animation undo/redo stay in memory
    svc.updateGif({ vibe: 'glitch', vibeIntensity: 75 });
    expect(svc.gif().vibe).toBe('glitch');
    const rxCap = svc.applyReactionPreset('mood');
    expect(rxCap?.animation).toBe('fade-in');
    expect(svc.gif().layers.some((l) => l.presetId === 'mood')).toBe(true);
    expect(svc.undo()).toBe(true);
    expect(svc.gif().layers.some((l) => l.presetId === 'mood')).toBe(false);
    expect(svc.undo()).toBe(true);
    expect(svc.gif().vibe).toBe('none');
  });

  it('opens Text panel on image upload, keeps video panel state unchanged, and manages sequence clips with URL cleanup', () => {
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const svc = new VideoTrimmerStateService();

    // Preserves custom video panel choice when loading a video
    svc.setActiveGifPanel('filters');
    svc.setActiveVideoEditorPanel('speed');
    const vid = new File(['v'], 'clip-1.mp4', { type: 'video/mp4' });
    svc.setFile(vid, 'blob:vid-1', {
      mediaKind: 'video',
      initialMeta: { duration: 4, width: 1280, height: 720 },
    });
    expect(svc.sourceKind()).toBe('video');
    expect(svc.activeGifPanel()).toBe('filters');
    expect(svc.activeVideoEditorPanel()).toBe('speed');
    expect(svc.sequenceClips()).toHaveLength(1);

    // Loading an image opens Text panel by default in both tools
    const img = new File(['i'], 'photo.png', { type: 'image/png' });
    svc.setFile(img, 'blob:img-1', {
      mediaKind: 'image',
      initialMeta: { duration: 3, width: 800, height: 600 },
    });
    expect(svc.sourceKind()).toBe('image');
    expect(svc.activeGifPanel()).toBe('text');
    expect(svc.activeVideoEditorPanel()).toBe('text');

    // Adding a clip to the sequence preserves the current clip and tracks per-clip state
    svc.updateVideoEditor({ startAnimation: { kind: 'pop-in', durationSec: 0.9 } });
    const vid2 = new File(['v2'], 'clip-2.mp4', { type: 'video/mp4' });
    const seq2Id = svc.addClipToSequence(vid2, 'blob:vid-2', {
      mediaKind: 'video',
      initialMeta: { duration: 5, width: 1920, height: 1080 },
    });
    expect(svc.sequenceClips()).toHaveLength(2);
    expect(svc.activeSequenceClipId()).toBe(seq2Id);

    // Switching back restores first clip's start animation
    const seq1Id = svc.sequenceClips()[0].id;
    svc.selectSequenceClip(seq1Id);
    expect(svc.videoEditor().startAnimation).toEqual({ kind: 'pop-in', durationSec: 0.9 });

    // Reordering and Undo/Redo covers sequence order & removes revoke object URL
    svc.reorderSequenceClips(0, 1);
    expect(svc.sequenceClips()[1].id).toBe(seq1Id);
    expect(svc.undo()).toBe(true);
    expect(svc.sequenceClips()[0].id).toBe(seq1Id);
    expect(svc.redo()).toBe(true);
    expect(svc.sequenceClips()[1].id).toBe(seq1Id);

    svc.removeSequenceClip(seq2Id);
    expect(svc.sequenceClips()).toHaveLength(1);
    expect(revokeSpy).toHaveBeenCalledWith('blob:vid-2');

    svc.startOver();
    expect(svc.sequenceClips()).toHaveLength(0);
    revokeSpy.mockRestore();
  });

  it('splits the active sequence clip at the playhead and guards shared URL revocation', () => {
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const svc = new VideoTrimmerStateService();
    const vid = new File(['v'], 'long.mp4', { type: 'video/mp4' });
    svc.setFile(vid, 'blob:shared-vid', {
      mediaKind: 'video',
      initialMeta: { duration: 6, width: 1280, height: 720 },
    });
    const firstId = svc.activeSequenceClipId()!;
    svc.updateSequenceClipThumbnails(firstId, ['f0', 'f1', 'f2', 'f3', 'f4', 'f5']);

    // Cannot split too close to edge
    expect(svc.splitActiveSequenceClip(0.1)).toBeNull();
    expect(svc.sequenceClips()).toHaveLength(1);

    // Valid split at 2.5s
    const second = svc.splitActiveSequenceClip(2.5);
    expect(second).not.toBeNull();
    expect(svc.sequenceClips()).toHaveLength(2);
    expect(svc.sequenceClips()[0].trimStart).toBe(0);
    expect(svc.sequenceClips()[0].trimEnd).toBe(2.5);
    expect(svc.sequenceClips()[1].trimStart).toBe(2.5);
    expect(svc.sequenceClips()[1].trimEnd).toBe(6);
    expect(svc.activeSequenceClipId()).toBe(second!.id);

    // Removing the first part must NOT revoke the shared blob URL while part 2 still uses it
    svc.removeSequenceClip(firstId);
    expect(svc.sequenceClips()).toHaveLength(1);
    expect(revokeSpy).not.toHaveBeenCalledWith('blob:shared-vid');

    // Undo restores both split clips
    expect(svc.undo()).toBe(true);
    expect(svc.sequenceClips()).toHaveLength(2);

    revokeSpy.mockRestore();
  });

  it('tracks boundary, start, and end transitions with undo/redo and prunes touching boundaries on clip removal', () => {
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const svc = new VideoTrimmerStateService();
    const f1 = new File(['a'], 'c1.mp4', { type: 'video/mp4' });
    const f2 = new File(['b'], 'c2.mp4', { type: 'video/mp4' });
    const f3 = new File(['c'], 'c3.mp4', { type: 'video/mp4' });
    svc.setFile(f1, 'blob:c1', { mediaKind: 'video', initialMeta: { duration: 4, width: 640, height: 360 } });
    const c1 = svc.activeSequenceClipId()!;
    const c2 = svc.addClipToSequence(f2, 'blob:c2', { mediaKind: 'video', initialMeta: { duration: 3, width: 640, height: 360 } });
    const c3 = svc.addClipToSequence(f3, 'blob:c3', { mediaKind: 'video', initialMeta: { duration: 5, width: 640, height: 360 } });

    expect(svc.startTransition().type).toBe('none');
    expect(svc.endTransition().type).toBe('none');

    svc.setStartTransition({ type: 'fade', durationSec: 0.6 });
    svc.setEndTransition({ type: 'wipe', durationSec: 0.8 });
    svc.setBoundaryTransition(c1, c2, { type: 'slideleft', durationSec: 0.7 });
    svc.setBoundaryTransition(c2, c3, { type: 'zoomin', durationSec: 0.5 });

    expect(svc.getBoundaryTransition(c1, c2).type).toBe('slideleft');
    expect(svc.getBoundaryTransition(c2, c3).type).toBe('zoomin');

    // Undo / redo covers transitions
    expect(svc.undo()).toBe(true);
    expect(svc.getBoundaryTransition(c2, c3).type).toBe('none');
    expect(svc.redo()).toBe(true);
    expect(svc.getBoundaryTransition(c2, c3).type).toBe('zoomin');

    // Removing clip 2 removes BOTH boundaries touching clip 2
    svc.removeSequenceClip(c2);
    expect(Object.keys(svc.boundaryTransitions())).toEqual([]);
    expect(svc.startTransition().type).toBe('fade');
    expect(svc.endTransition().type).toBe('wipe');

    // Sequence layer delete & same-clip reorder with undo/redo
    svc.selectSequenceClip(c1);
    svc.addGifLayer({
      id: 'l1', kind: 'caption', name: 'One', text: 'One', x: 0.1, y: 0.1, w: 0.3, h: 0.1,
      rotationDeg: 0, startTime: 0, endTime: 1,
    });
    svc.addGifLayer({
      id: 'l2', kind: 'caption', name: 'Two', text: 'Two', x: 0.2, y: 0.2, w: 0.3, h: 0.1,
      rotationDeg: 0, startTime: 1, endTime: 2,
    });
    svc.reorderSequenceLayerItems(c1, 'layer', 0, 1);
    expect(svc.gif().layers.map((l) => l.id)).toEqual(['l2', 'l1']);
    svc.removeSequenceLayerItem(c1, 'layer', 'l2');
    expect(svc.gif().layers.map((l) => l.id)).toEqual(['l1']);
    expect(svc.undo()).toBe(true);
    expect(svc.gif().layers.map((l) => l.id)).toEqual(['l2', 'l1']);

    revokeSpy.mockRestore();
  });

  it('places a layer or reaction preset across all sequence clips in one undoable step', () => {
    const svc = new VideoTrimmerStateService();
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const f1 = new File(['11'], 'a.mp4', { type: 'video/mp4' });
    const f2 = new File(['22'], 'b.mp4', { type: 'video/mp4' });

    svc.setFile(f1, 'blob:a', { initialMeta: { duration: 4, width: 1280, height: 720 } });
    svc.setTrimRange(0.5, 3.5);
    svc.addClipToSequence(f2, 'blob:b', { initialMeta: { duration: 2, width: 1280, height: 720 } });
    svc.setTrimRange(0, 1.8);

    const rx = svc.buildReactionPresetLayer('mood');
    expect(rx).not.toBeNull();
    svc.addGifLayerToAllClips(rx!, { replacePreset: true });

    const clips = svc.sequenceClips();
    expect(clips).toHaveLength(2);
    expect(clips[0].gif.layers).toHaveLength(1);
    expect(clips[0].gif.layers[0].startTime).toBe(0.5);
    expect(clips[0].gif.layers[0].endTime).toBe(3.5);
    expect(clips[1].gif.layers).toHaveLength(1);
    expect(clips[1].gif.layers[0].startTime).toBe(0);
    expect(clips[1].gif.layers[0].endTime).toBe(1.8);
    expect(clips[0].gif.layers[0].id).not.toBe(clips[1].gif.layers[0].id);

    expect(svc.undo()).toBe(true);
    expect(svc.sequenceClips().every((c) => c.gif.layers.length === 0)).toBe(true);

    revokeSpy.mockRestore();
  });
});
