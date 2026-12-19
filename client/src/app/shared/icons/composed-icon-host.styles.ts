// src/app/shared/icons/composed-icon-host.styles.ts

/**
 * Shared SVG and motion rules for Acklet combined tool icons.
 * Keeps a unified 24-unit grid, 2px round strokes, < 360ms hover/focus motion,
 * and full prefers-reduced-motion compliance across all composed icons.
 */
export const COMPOSED_ICON_BASE_CSS = `
  :host {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    line-height: 0;
    color: inherit;
    flex-shrink: 0;
  }

  .acklet-composed-svg {
    display: block;
    overflow: visible;
    color: currentColor;
  }

  .ci-anim-part {
    transform-box: fill-box;
    transform-origin: center;
    transition: transform 280ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease;
  }

  .ci-dash-part {
    transition: stroke-dashoffset 320ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease;
  }

  :host(:hover) .ci-spin-half,
  :host(:focus-visible) .ci-spin-half,
  .is-active .ci-spin-half {
    animation: ciSpinHalf 340ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
  }

  :host(:hover) .ci-spin-half-ccw,
  :host(:focus-visible) .ci-spin-half-ccw,
  .is-active .ci-spin-half-ccw {
    animation: ciSpinHalfCcw 340ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
  }

  :host(:hover) .ci-nudge-right,
  :host(:focus-visible) .ci-nudge-right,
  :host-context(.ts-tool-item:hover) .ci-nudge-right,
  :host-context(.ts-sug-chip:hover) .ci-nudge-right,
  :host-context(.ts-tile-box:hover) .ci-nudge-right,
  :host-context(.tool-card:hover) .ci-nudge-right,
  :host-context(.hub-tool-card:hover) .ci-nudge-right,
  :host-context(.ts-rel-card:hover) .ci-nudge-right,
  .is-active .ci-nudge-right {
    animation: ciNudgeRight 300ms cubic-bezier(0.22, 1, 0.36, 1);
  }

  :host(:hover) .ci-nudge-left,
  :host(:focus-visible) .ci-nudge-left,
  :host-context(.ts-tool-item:hover) .ci-nudge-left,
  :host-context(.ts-sug-chip:hover) .ci-nudge-left,
  :host-context(.ts-tile-box:hover) .ci-nudge-left,
  :host-context(.tool-card:hover) .ci-nudge-left,
  :host-context(.hub-tool-card:hover) .ci-nudge-left,
  :host-context(.ts-rel-card:hover) .ci-nudge-left,
  .is-active .ci-nudge-left {
    animation: ciNudgeLeft 300ms cubic-bezier(0.22, 1, 0.36, 1);
  }

  :host(:hover) .ci-split-up,
  :host(:focus-visible) .ci-split-up,
  :host-context(.ts-tool-item:hover) .ci-split-up,
  :host-context(.ts-sug-chip:hover) .ci-split-up,
  :host-context(.ts-tile-box:hover) .ci-split-up,
  :host-context(.tool-card:hover) .ci-split-up,
  :host-context(.hub-tool-card:hover) .ci-split-up,
  :host-context(.ts-rel-card:hover) .ci-split-up,
  .is-active .ci-split-up {
    transform: translateY(-1.2px);
  }

  :host(:hover) .ci-split-down,
  :host(:focus-visible) .ci-split-down,
  :host-context(.ts-tool-item:hover) .ci-split-down,
  :host-context(.ts-sug-chip:hover) .ci-split-down,
  :host-context(.ts-tile-box:hover) .ci-split-down,
  :host-context(.tool-card:hover) .ci-split-down,
  :host-context(.hub-tool-card:hover) .ci-split-down,
  :host-context(.ts-rel-card:hover) .ci-split-down,
  .is-active .ci-split-down {
    transform: translateY(1.2px);
  }

  :host(:hover) .ci-compress-tl,
  :host(:focus-visible) .ci-compress-tl,
  :host-context(.ts-tool-item:hover) .ci-compress-tl,
  :host-context(.ts-sug-chip:hover) .ci-compress-tl,
  :host-context(.ts-tile-box:hover) .ci-compress-tl,
  :host-context(.tool-card:hover) .ci-compress-tl,
  :host-context(.hub-tool-card:hover) .ci-compress-tl,
  :host-context(.ts-rel-card:hover) .ci-compress-tl,
  .is-active .ci-compress-tl {
    transform: translate(1.2px, 1.2px);
  }

  :host(:hover) .ci-compress-br,
  :host(:focus-visible) .ci-compress-br,
  :host-context(.ts-tool-item:hover) .ci-compress-br,
  :host-context(.ts-sug-chip:hover) .ci-compress-br,
  :host-context(.ts-tile-box:hover) .ci-compress-br,
  :host-context(.tool-card:hover) .ci-compress-br,
  :host-context(.hub-tool-card:hover) .ci-compress-br,
  :host-context(.ts-rel-card:hover) .ci-compress-br,
  .is-active .ci-compress-br {
    transform: translate(-1.2px, -1.2px);
  }

  :host(:hover) .ci-snip-tilt,
  :host(:focus-visible) .ci-snip-tilt,
  .is-active .ci-snip-tilt {
    transform: rotate(-14deg);
  }

  :host(:hover) .ci-dip,
  :host(:focus-visible) .ci-dip,
  .is-active .ci-dip {
    animation: ciDip 320ms cubic-bezier(0.22, 1, 0.36, 1);
  }

  :host(:hover) .ci-pulse-scale,
  :host(:focus-visible) .ci-pulse-scale,
  .is-active .ci-pulse-scale {
    animation: ciPulseScale 320ms cubic-bezier(0.22, 1, 0.36, 1);
  }

  :host(:hover) .ci-clock-hand,
  :host(:focus-visible) .ci-clock-hand,
  .is-active .ci-clock-hand {
    transform-origin: 12px 12px;
    transform-box: view-box;
    transform: rotate(30deg);
  }

  @keyframes ciSpinHalf {
    0% { transform: rotate(0deg); }
    100% { transform: rotate(180deg); }
  }

  @keyframes ciSpinHalfCcw {
    0% { transform: rotate(0deg); }
    100% { transform: rotate(-180deg); }
  }

  @keyframes ciNudgeRight {
    0%, 100% { transform: translateX(0); }
    50% { transform: translateX(1.6px); }
  }

  @keyframes ciNudgeLeft {
    0%, 100% { transform: translateX(0); }
    50% { transform: translateX(-1.6px); }
  }

  @keyframes ciDip {
    0%, 100% { transform: translate(0, 0); }
    50% { transform: translate(-1px, 1px); }
  }

  @keyframes ciPulseScale {
    0%, 100% { transform: scale(1); }
    50% { transform: scale(1.12); }
  }

  @media (prefers-reduced-motion: reduce) {
    .ci-anim-part,
    .ci-dash-part {
      animation: none !important;
      transition: none !important;
      transform: none !important;
    }
  }
`;
