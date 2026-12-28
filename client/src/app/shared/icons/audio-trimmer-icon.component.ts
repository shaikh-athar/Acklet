import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { COMPOSED_ICON_BASE_CSS } from './composed-icon-host.styles';

/** Audio Trimmer: dual-animated sound wave bars and snipping scissors on a 24x24 grid. */
@Component({
  selector: 'app-audio-trimmer-icon',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg
      viewBox="0 0 24 24"
      [attr.width]="size()"
      [attr.height]="size()"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
      class="acklet-composed-svg"
      [class.is-active]="active()"
    >
      <path class="at-wave-bar at-bar-1" d="M2 10v4" />
      <path class="at-wave-bar at-bar-2" d="M5 5v14" />
      <path class="at-wave-bar at-bar-3" d="M8 3v18" />
      <path class="at-wave-bar at-bar-4" d="M11 9v6" />
      <g class="at-scissor-arm at-arm-a">
        <circle cx="19.8" cy="6.5" r="2" />
        <path d="M18.83 8.25 14 17" />
      </g>
      <g class="at-scissor-arm at-arm-b">
        <path d="M14 7 18.83 15.75" />
        <circle cx="19.8" cy="17.5" r="2" />
      </g>
    </svg>
  `,
  styles: [
    COMPOSED_ICON_BASE_CSS,
    `
      .at-wave-bar {
        transform-box: view-box;
      }
      .at-bar-1 { transform-origin: 2px 12px; }
      .at-bar-2 { transform-origin: 5px 12px; }
      .at-bar-3 { transform-origin: 8px 12px; }
      .at-bar-4 { transform-origin: 11px 12px; }

      .at-scissor-arm {
        transform-box: view-box;
        transform-origin: 16.76px 12px;
      }

      :host(:hover) .at-bar-1,
      :host(:focus-visible) .at-bar-1,
      .is-active .at-bar-1 {
        animation: atWavePulseLow 340ms ease-in-out;
      }

      :host(:hover) .at-bar-2,
      :host(:focus-visible) .at-bar-2,
      .is-active .at-bar-2 {
        animation: atWaveDip 315ms ease-in-out 45ms;
      }

      :host(:hover) .at-bar-3,
      :host(:focus-visible) .at-bar-3,
      .is-active .at-bar-3 {
        animation: atWaveDip 295ms ease-in-out 80ms;
      }

      :host(:hover) .at-bar-4,
      :host(:focus-visible) .at-bar-4,
      .is-active .at-bar-4 {
        animation: atWavePulseHigh 260ms ease-in-out 110ms;
      }

      :host(:hover) .at-arm-a,
      :host(:focus-visible) .at-arm-a,
      .is-active .at-arm-a {
        animation: atSnipA 360ms ease-in-out;
      }

      :host(:hover) .at-arm-b,
      :host(:focus-visible) .at-arm-b,
      .is-active .at-arm-b {
        animation: atSnipB 360ms ease-in-out;
      }

      @keyframes atWavePulseLow {
        0%, 100% { transform: scaleY(1); }
        45% { transform: scaleY(1.85); }
        75% { transform: scaleY(0.85); }
      }

      @keyframes atWaveDip {
        0%, 100% { transform: scaleY(1); }
        45% { transform: scaleY(0.58); }
        80% { transform: scaleY(1.08); }
      }

      @keyframes atWavePulseHigh {
        0%, 100% { transform: scaleY(1); }
        45% { transform: scaleY(1.45); }
        78% { transform: scaleY(0.82); }
      }

      @keyframes atSnipA {
        0%, 100% { transform: rotate(0deg); }
        28% { transform: rotate(16deg); }
        54% { transform: rotate(0deg); }
        78% { transform: rotate(14deg); }
      }

      @keyframes atSnipB {
        0%, 100% { transform: rotate(0deg); }
        28% { transform: rotate(-16deg); }
        54% { transform: rotate(0deg); }
        78% { transform: rotate(-14deg); }
      }

      @media (prefers-reduced-motion: reduce) {
        .at-wave-bar,
        .at-scissor-arm {
          animation: none !important;
          transform: none !important;
        }
      }
    `,
  ],
})
export class AudioTrimmerIconComponent {
  readonly size = input<number>(24);
  readonly active = input<boolean>(false);
}
