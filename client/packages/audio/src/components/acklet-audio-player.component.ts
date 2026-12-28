// packages/audio/src/components/acklet-audio-player.component.ts
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  OnChanges,
  OnDestroy,
  SimpleChanges,
  computed,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { TsIconComponent, TsTooltipDirective } from '@acklet/tool-shell';
import { formatTimeMmSsMs } from '../audio-time.util';

import { TranslocoPipe } from '@jsverse/transloco';
const PLAYBACK_SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;

interface WaveRibbonSpec {
  freq: number;
  speed: number;
  phaseOffset: number;
  ampScale: number;
  alpha: number;
  width: number;
}

const WAVE_RIBBONS: readonly WaveRibbonSpec[] = [
  { freq: 2.1, speed: 2.6, phaseOffset: 0.0, ampScale: 1.0, alpha: 0.95, width: 2.0 },
  { freq: 2.4, speed: 2.1, phaseOffset: 0.65, ampScale: 0.86, alpha: 0.56, width: 1.5 },
  { freq: 1.85, speed: 2.9, phaseOffset: 1.35, ampScale: 0.78, alpha: 0.44, width: 1.35 },
  { freq: 2.75, speed: 1.75, phaseOffset: 2.1, ampScale: 0.68, alpha: 0.34, width: 1.2 },
  { freq: 1.55, speed: 3.1, phaseOffset: 2.95, ampScale: 0.58, alpha: 0.24, width: 1.1 },
  { freq: 2.95, speed: 2.35, phaseOffset: 3.7, ampScale: 0.48, alpha: 0.16, width: 1.0 },
];

@Component({
  selector: 'acklet-audio-player',
  standalone: true,
  imports: [CommonModule, TsIconComponent, TsTooltipDirective, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="aap-shell"
      [class.is-playing]="isPlaying()"
      role="region"
      [attr.aria-label]="ariaLabel()"
    >
      <audio
        #audioEl
        preload="metadata"
        [src]="src()"
        [loop]="isLooping()"
        (loadedmetadata)="onLoadedMetadata()"
        (timeupdate)="onTimeUpdate()"
        (play)="onNativePlay()"
        (pause)="onNativePause()"
        (ended)="onNativeEnded()"
        (error)="onNativeError()"
      ></audio>

      <!-- Left: Play / Pause Trigger -->
      <button
        type="button"
        class="aap-play-btn"
        [disabled]="hasError()"
        (click)="togglePlay()"
        [attr.aria-label]="isPlaying() ? 'Pause audio' : 'Play audio'"
      >
        <ts-icon [name]="isPlaying() ? 'pause' : 'play'" [size]="16" />
      </button>

      <!-- Center: Animated Multi-Ribbon Flowing Wave Canvas (Seekable) -->
      <div
        class="aap-wave-wrap"
        #waveWrap (pointerdown)="onWavePointerDown($event)"
        (pointermove)="onWavePointerMove($event)"
        (pointerup)="onWavePointerUp($event)"
        (pointercancel)="onWavePointerUp($event)"
        role="slider"
        tabindex="0"
        [attr.aria-label]="'audioShared.ackletAudioPlayer.audioPlaybackProgressAria' | transloco"
        [attr.aria-valuemin]="0"
        [attr.aria-valuemax]="effectiveDuration()"
        [attr.aria-valuenow]="currentTime()"
        (keydown.arrowLeft)="nudgeBy(-5, $event)"
        (keydown.arrowRight)="nudgeBy(5, $event)"
        (keydown.space)="togglePlay($event)"
      >
        <canvas #waveCanvas class="aap-canvas"></canvas>
      </div>

      <!-- Right: Time Readout + Quick Mute + More Menu -->
      <div class="aap-meta-controls">
        @if (playbackRate() !== 1) {
          <span class="aap-speed-badge font-mono">{{ playbackRate() }}x</span>
        }

        <div class="aap-time font-mono" [attr.aria-label]="'audioShared.ackletAudioPlayer.elapsedAndTotalTimeAria' | transloco">
          <span>{{ formattedCurrentTime() }}</span>
          <span class="aap-time-sep">/</span>
          <span>{{ formattedDuration() }}</span>
        </div>

        <button
          type="button"
          class="aap-icon-btn"
          (click)="toggleMute()"
          [tsTooltip]="isMuted() || volume() === 0 ? 'Unmute' : 'Mute'"
          [attr.aria-label]="isMuted() || volume() === 0 ? 'Unmute audio' : 'Mute audio'"
        >
          <ts-icon [name]="isMuted() || volume() === 0 ? 'volume-x' : 'volume-2'" [size]="15" />
        </button>

        <div class="aap-more-wrap" #moreContainer>
          <button
            type="button"
            class="aap-icon-btn"
            [class.is-active]="isMoreOpen()"
            (click)="toggleMoreMenu($event)"
            [tsTooltip]="'audioShared.ackletAudioPlayer.speedOptions' | transloco"
            [attr.aria-label]="'audioShared.ackletAudioPlayer.playbackSpeedAndAudioOptionsAria' | transloco"
            aria-haspopup="menu"
            [attr.aria-expanded]="isMoreOpen()"
          >
            <ts-icon name="more-vertical" [size]="15" />
          </button>

          @if (isMoreOpen()) {
            <div class="aap-more-popover" role="menu" [attr.aria-label]="'audioShared.ackletAudioPlayer.playbackOptionsAria' | transloco">
              <div class="aap-pop-section">
                <span class="aap-pop-label">{{ 'audioShared.ackletAudioPlayer.playbackSpeed' | transloco }}</span>
                <div class="aap-speed-grid">
                  @for (spd of speeds; track spd) {
                    <button
                      type="button"
                      role="menuitemradio"
                      class="aap-speed-pill font-mono"
                      [class.is-active]="playbackRate() === spd"
                      [attr.aria-checked]="playbackRate() === spd"
                      (click)="setPlaybackRate(spd)"
                    >
                      {{ spd }}x
                    </button>
                  }
                </div>
              </div>

              <div class="aap-pop-section">
                <div class="aap-pop-row">
                  <span class="aap-pop-label">{{ 'audioShared.ackletAudioPlayer.volume' | transloco }}</span>
                  <span class="aap-pop-val font-mono">{{ Math.round((isMuted() ? 0 : volume()) * 100) }}%</span>
                </div>
                <input
                  type="range"
                  class="aw-range-input aap-vol-slider"
                  [style.--fill-pct]="(isMuted() ? 0 : volume() * 100) + '%'"
                  min="0"
                  max="1"
                  step="0.02"
                  [value]="isMuted() ? 0 : volume()"
                  (input)="onVolumeSlider($any($event.target).value)"
                  [attr.aria-label]="'audioShared.ackletAudioPlayer.playbackVolumeAria' | transloco"
                />
              </div>

              <div class="aap-pop-actions">
                <button
                  type="button"
                  role="menuitem"
                  class="aap-mini-btn font-mono"
                  (click)="nudgeBy(-5)"
                >
                  -5s
                </button>
                <button
                  type="button"
                  role="menuitem"
                  class="aap-mini-btn font-mono"
                  (click)="nudgeBy(5)"
                >
                  +5s
                </button>
                <button
                  type="button"
                  role="menuitemcheckbox"
                  class="aap-mini-btn aap-loop-btn"
                  [class.is-active]="isLooping()"
                  [attr.aria-checked]="isLooping()"
                  (click)="isLooping.update(v => !v)"
                >
                  <ts-icon name="repeat" [size]="13" />
                  <span>{{ 'audioShared.ackletAudioPlayer.loop' | transloco }}</span>
                </button>
              </div>
            </div>
          }
        </div>
      </div>

      @if (hasError()) {
        <span class="aap-error-note">{{ 'audioShared.ackletAudioPlayer.previewUnavailableForThisFile' | transloco }}</span>
      }
    </div>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }

    .aap-shell {
      position: relative;
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 8px 12px;
      border-radius: 14px;
      background: var(--ts-surface-raised, #FFFFFF);
      border: 1px solid var(--border);
      transition: border-color 180ms ease, box-shadow 180ms ease;
    }

    :host-context([data-theme="dark"]) .aap-shell,
    [data-theme="dark"] .aap-shell {
      background: rgba(255, 255, 255, 0.045);
    }

    .aap-shell.is-playing {
      border-color: var(--accent-border);
      box-shadow: 0 4px 18px color-mix(in srgb, var(--accent) 12%, transparent);
    }

    .aap-play-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 36px;
      height: 36px;
      border-radius: 9999px;
      border: none;
      background: var(--accent);
      color: var(--accent-ink, #FFFFFF);
      cursor: pointer;
      flex-shrink: 0;
      transition: transform 140ms ease, background-color 140ms ease, box-shadow 160ms ease;
    }

    .aap-play-btn:hover:not(:disabled) {
      background: var(--accent-hover);
      transform: scale(1.04);
      box-shadow: 0 3px 12px color-mix(in srgb, var(--accent) 32%, transparent);
    }

    .aap-play-btn:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }

    .aap-wave-wrap {
      position: relative;
      flex: 1;
      min-width: 90px;
      height: 44px;
      cursor: pointer;
      touch-action: none;
      outline: none;
      display: flex;
      align-items: center;
    }

    .aap-wave-wrap:focus-visible {
      border-radius: 8px;
      box-shadow: 0 0 0 2px var(--accent-border);
    }

    .aap-canvas {
      display: block;
      width: 100%;
      height: 44px;
    }

    .aap-meta-controls {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }

    .aap-speed-badge {
      font-size: 10.5px;
      font-weight: 700;
      padding: 2px 6px;
      border-radius: 6px;
      background: var(--accent-soft);
      color: var(--accent-strong);
      border: 1px solid var(--accent-border);
    }

    .aap-time {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      font-size: 11.5px;
      font-weight: 600;
      color: var(--text-2);
      white-space: nowrap;
      margin-right: 2px;
    }

    .aap-time-sep {
      color: var(--text-3);
    }

    .aap-icon-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 30px;
      height: 30px;
      border-radius: 8px;
      border: 1px solid transparent;
      background: transparent;
      color: var(--text-2);
      cursor: pointer;
      transition: background-color 140ms ease, color 140ms ease, border-color 140ms ease;
    }

    .aap-icon-btn:hover,
    .aap-icon-btn.is-active {
      background: var(--accent-soft);
      border-color: var(--accent-border);
      color: var(--accent-strong);
    }

    .aap-more-wrap {
      position: relative;
      display: inline-flex;
    }

    .aap-more-popover {
      position: absolute;
      right: 0;
      bottom: calc(100% + 8px);
      width: 224px;
      padding: 12px;
      border-radius: 14px;
      background: var(--ts-surface-raised, #FFFFFF);
      border: 1px solid var(--border);
      box-shadow: 0 12px 32px rgba(15, 23, 42, 0.16);
      display: flex;
      flex-direction: column;
      gap: 10px;
      z-index: 45;
      animation: aapPop 140ms ease-out both;
    }

    :host-context([data-theme="dark"]) .aap-more-popover,
    [data-theme="dark"] .aap-more-popover {
      background: var(--ts-surface, #171B24);
      box-shadow: 0 14px 36px rgba(0, 0, 0, 0.45);
    }

    @keyframes aapPop {
      from { opacity: 0; transform: translateY(4px) scale(0.98); }
      to { opacity: 1; transform: translateY(0) scale(1); }
    }

    .aap-pop-section {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .aap-pop-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
    }

    .aap-pop-label {
      font-size: 11px;
      font-weight: 700;
      color: var(--text-3);
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }

    .aap-pop-val {
      font-size: 11px;
      font-weight: 600;
      color: var(--text-2);
    }

    .aap-speed-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 4px;
    }

    .aap-speed-pill {
      padding: 5px 4px;
      border-radius: 7px;
      border: 1px solid var(--border);
      background: transparent;
      color: var(--text-2);
      font-size: 11.5px;
      font-weight: 600;
      cursor: pointer;
      transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease;
    }

    .aap-speed-pill:hover {
      border-color: var(--accent-border);
      color: var(--accent-strong);
    }

    .aap-speed-pill.is-active {
      background: var(--accent);
      border-color: var(--accent);
      color: var(--accent-ink, #FFFFFF);
    }

    .aap-vol-slider {
      width: 100%;
    }

    .aap-pop-actions {
      display: flex;
      align-items: center;
      gap: 6px;
      padding-top: 6px;
      border-top: 1px solid var(--border);
    }

    .aap-mini-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 4px;
      height: 28px;
      padding: 0 9px;
      border-radius: 7px;
      border: 1px solid var(--border);
      background: transparent;
      color: var(--text-2);
      font-size: 11.5px;
      font-weight: 600;
      cursor: pointer;
    }

    .aap-mini-btn:hover {
      border-color: var(--accent-border);
      color: var(--accent-strong);
      background: var(--accent-soft);
    }

    .aap-loop-btn {
      margin-left: auto;
    }

    .aap-loop-btn.is-active {
      background: var(--accent-soft);
      border-color: var(--accent-border);
      color: var(--accent-strong);
    }

    .aap-error-note {
      font-size: 11.5px;
      color: var(--danger, #dc2626);
    }

    @media (max-width: 560px) {
      .aap-shell {
        flex-wrap: wrap;
        gap: 8px;
      }

      .aap-wave-wrap {
        order: 3;
        flex: 1 1 100%;
        height: 40px;
      }

      .aap-meta-controls {
        margin-left: auto;
      }
    }

    @media (max-width: 720px), (pointer: coarse) {
      .aap-play-btn,
      .aap-icon-btn {
        min-width: 44px;
        min-height: 44px;
      }

      .aap-speed-pill,
      .aap-mini-btn {
        min-height: 44px;
      }
    }
  `],
})
export class AckletAudioPlayerComponent implements AfterViewInit, OnChanges, OnDestroy {
  readonly src = input.required<string>();
  readonly durationHintSec = input<number>(0);
  readonly ariaLabel = input<string>('Audio player');

  readonly audioEl = viewChild<ElementRef<HTMLAudioElement>>('audioEl');
  readonly waveCanvas = viewChild<ElementRef<HTMLCanvasElement>>('waveCanvas');
  readonly moreContainer = viewChild<ElementRef<HTMLElement>>('moreContainer');

  protected readonly Math = Math;
  readonly speeds = PLAYBACK_SPEEDS;

  readonly isPlaying = signal<boolean>(false);
  readonly currentTime = signal<number>(0);
  readonly loadedDuration = signal<number>(0);
  readonly volume = signal<number>(1);
  readonly isMuted = signal<boolean>(false);
  readonly playbackRate = signal<number>(1);
  readonly isLooping = signal<boolean>(false);
  readonly isMoreOpen = signal<boolean>(false);
  readonly hasError = signal<boolean>(false);

  readonly effectiveDuration = computed(() => {
    const d = this.loadedDuration();
    if (Number.isFinite(d) && d > 0) return d;
    const hint = this.durationHintSec();
    return Number.isFinite(hint) && hint > 0 ? hint : 0;
  });

  readonly formattedCurrentTime = computed(() =>
    formatTimeMmSsMs(this.currentTime()).slice(0, 5)
  );
  readonly formattedDuration = computed(() =>
    formatTimeMmSsMs(this.effectiveDuration()).slice(0, 5)
  );

  private rafId: number | null = null;
  private wavePhase = 0;
  private liveAmp = 0.08;
  private isSeeking = false;
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private freqBins: Uint8Array<ArrayBuffer> | null = null;
  private connectedAudioEl: HTMLAudioElement | null = null;
  private resizeObserver: ResizeObserver | null = null;

  @HostListener('document:click', ['$event'])
  onDocClick(event: MouseEvent): void {
    if (!this.isMoreOpen()) return;
    const el = this.moreContainer()?.nativeElement;
    if (el && !el.contains(event.target as Node)) {
      this.isMoreOpen.set(false);
    }
  }

  @HostListener('window:acklet-audio-play', ['$event'])
  onOtherPlayerStarted(event: Event): void {
    const customEvent = event as CustomEvent<AckletAudioPlayerComponent>;
    if (customEvent.detail !== this && this.isPlaying()) {
      const audio = this.audioEl()?.nativeElement;
      if (audio && !audio.paused) {
        audio.pause();
      }
    }
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['src']) {
      this.hasError.set(false);
      this.isPlaying.set(false);
      this.currentTime.set(0);
      this.loadedDuration.set(0);
      this.drawWaveFrame();
    }
  }

  ngAfterViewInit(): void {
    const canvas = this.waveCanvas()?.nativeElement;
    if (canvas && typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.drawWaveFrame());
      this.resizeObserver.observe(canvas);
    }
    this.startAnimationLoop();
  }

  ngOnDestroy(): void {
    if (this.rafId !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.resizeObserver?.disconnect();
    const audio = this.audioEl()?.nativeElement;
    if (audio && !audio.paused) {
      audio.pause();
    }
    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
  }

  togglePlay(event?: Event): void {
    event?.preventDefault();
    const audio = this.audioEl()?.nativeElement;
    if (!audio || this.hasError()) return;

    this.ensureAudioAnalyser(audio);
    if (audio.paused) {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('acklet-audio-play', { detail: this }));
      }
      audio.playbackRate = this.playbackRate();
      void audio.play().catch(() => {
        this.isPlaying.set(false);
      });
    } else {
      audio.pause();
    }
  }

  toggleMute(): void {
    const audio = this.audioEl()?.nativeElement;
    const nextMuted = !this.isMuted();
    this.isMuted.set(nextMuted);
    if (audio) {
      audio.muted = nextMuted;
    }
  }

  onVolumeSlider(raw: string): void {
    const val = Math.max(0, Math.min(1, Number(raw)));
    if (!Number.isFinite(val)) return;
    this.volume.set(val);
    this.isMuted.set(val === 0);
    const audio = this.audioEl()?.nativeElement;
    if (audio) {
      audio.volume = val;
      audio.muted = val === 0;
    }
  }

  setPlaybackRate(rate: number): void {
    this.playbackRate.set(rate);
    const audio = this.audioEl()?.nativeElement;
    if (audio) {
      audio.playbackRate = rate;
    }
  }

  nudgeBy(deltaSec: number, event?: Event): void {
    event?.preventDefault();
    const audio = this.audioEl()?.nativeElement;
    if (!audio) return;
    const maxD = this.effectiveDuration() || audio.duration || 0;
    const next = Math.max(0, Math.min(maxD, (audio.currentTime || 0) + deltaSec));
    audio.currentTime = next;
    this.currentTime.set(next);
  }

  toggleMoreMenu(event: Event): void {
    event.stopPropagation();
    this.isMoreOpen.update((v) => !v);
  }

  onLoadedMetadata(): void {
    const audio = this.audioEl()?.nativeElement;
    if (audio && Number.isFinite(audio.duration) && audio.duration > 0) {
      this.loadedDuration.set(audio.duration);
    }
    this.hasError.set(false);
  }

  onTimeUpdate(): void {
    if (this.isSeeking) return;
    const audio = this.audioEl()?.nativeElement;
    if (audio) {
      this.currentTime.set(audio.currentTime || 0);
    }
  }

  onNativePlay(): void {
    this.isPlaying.set(true);
  }

  onNativePause(): void {
    this.isPlaying.set(false);
  }

  onNativeEnded(): void {
    this.isPlaying.set(false);
    if (!this.isLooping()) {
      const audio = this.audioEl()?.nativeElement;
      if (audio) {
        audio.currentTime = 0;
      }
      this.currentTime.set(0);
    }
  }

  onNativeError(): void {
    this.hasError.set(true);
    this.isPlaying.set(false);
  }

  onWavePointerDown(event: PointerEvent): void {
    const el = this.waveCanvas()?.nativeElement;
    if (!el || this.hasError()) return;
    this.isSeeking = true;
    try {
      el.setPointerCapture(event.pointerId);
    } catch {
      // Ignore synthetic events
    }
    this.seekFromClientX(event.clientX);
  }

  onWavePointerMove(event: PointerEvent): void {
    if (!this.isSeeking) return;
    this.seekFromClientX(event.clientX);
  }

  onWavePointerUp(event: PointerEvent): void {
    if (!this.isSeeking) return;
    this.isSeeking = false;
    try {
      this.waveCanvas()?.nativeElement.releasePointerCapture(event.pointerId);
    } catch {
      // Ignore
    }
  }

  private seekFromClientX(clientX: number): void {
    const canvas = this.waveCanvas()?.nativeElement;
    const audio = this.audioEl()?.nativeElement;
    const dur = this.effectiveDuration();
    if (!canvas || !audio || dur <= 0) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const targetSec = ratio * dur;
    audio.currentTime = targetSec;
    this.currentTime.set(targetSec);
  }

  private ensureAudioAnalyser(audio: HTMLAudioElement): void {
    if (this.connectedAudioEl === audio) {
      if (this.audioCtx?.state === 'suspended') {
        void this.audioCtx.resume().catch(() => {});
      }
      return;
    }

    if (typeof AudioContext === 'undefined') return;
    try {
      const ctx = this.audioCtx ?? new AudioContext();
      const srcNode = ctx.createMediaElementSource(audio);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      srcNode.connect(analyser);
      analyser.connect(ctx.destination);
      this.audioCtx = ctx;
      this.analyser = analyser;
      this.freqBins = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      this.connectedAudioEl = audio;
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
    } catch {
      // If browser blocks WebAudio node wiring, procedural harmonic wave still animates cleanly
    }
  }

  private startAnimationLoop(): void {
    if (typeof requestAnimationFrame === 'undefined') return;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const playing = this.isPlaying();
      let targetAmp = playing ? 0.62 : 0.08;

      if (playing && this.analyser && this.freqBins) {
        this.analyser.getByteFrequencyData(this.freqBins);
        let sum = 0;
        for (let i = 0; i < this.freqBins.length; i++) {
          sum += this.freqBins[i];
        }
        const avgNorm = sum / (this.freqBins.length * 255);
        targetAmp = Math.max(0.32, Math.min(1.0, avgNorm * 1.9 + 0.28));
      }

      this.liveAmp += (targetAmp - this.liveAmp) * Math.min(1, dt * 10);
      this.wavePhase += dt * (playing ? 3.2 * this.playbackRate() : 0.45);
      this.drawWaveFrame();

      this.rafId = requestAnimationFrame(tick);
    };

    this.rafId = requestAnimationFrame(tick);
  }

  private drawWaveFrame(): void {
    const canvas = this.waveCanvas()?.nativeElement;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const rect = canvas.getBoundingClientRect();
    const width = Math.max(80, Math.floor(rect.width || 260));
    const height = Math.max(36, Math.floor(rect.height || 44));
    const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;

    if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
    }

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    const rootEl = canvas.closest('.ts-root') || document.documentElement;
    const accent = getComputedStyle(rootEl).getPropertyValue('--accent').trim() || '#2563EB';

    const dur = this.effectiveDuration();
    const progress = dur > 0 ? Math.max(0, Math.min(1, this.currentTime() / dur)) : 0;
    const midY = height / 2;
    const maxSwing = (height * 0.42) * this.liveAmp;
    const steps = 68;

    // Draw layered flowing ribbons matching the Siri-style layered blue wave motion
    for (let r = WAVE_RIBBONS.length - 1; r >= 0; r--) {
      const spec = WAVE_RIBBONS[r];
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const x = u * width;
        // Zero-anchored smooth envelope at both edges (sin(pi * u)^1.6)
        const envelope = Math.pow(Math.sin(Math.PI * u), 1.6);
        const wave =
          Math.sin(u * Math.PI * spec.freq - this.wavePhase * spec.speed + spec.phaseOffset) * 0.72 +
          Math.sin(u * Math.PI * (spec.freq * 1.65) + this.wavePhase * 1.4 + spec.phaseOffset) * 0.28;
        const y = midY + wave * envelope * maxSwing * spec.ampScale;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = accent;
      ctx.globalAlpha = spec.alpha * (this.isPlaying() ? 1 : 0.55);
      ctx.lineWidth = spec.width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
    }

    // Subtle seek progress hairline across played span
    if (progress > 0.005) {
      const px = progress * width;
      ctx.globalAlpha = 0.25;
      ctx.fillStyle = accent;
      ctx.fillRect(0, midY - 1, px, 2);

      ctx.globalAlpha = 0.9;
      ctx.beginPath();
      ctx.arc(px, midY, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }
}
