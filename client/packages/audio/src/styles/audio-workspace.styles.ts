// packages/audio/src/styles/audio-workspace.styles.ts

export const AUDIO_WORKSPACE_SHARED_STYLES = `
  :host {
    display: block;
    width: 100%;
    --tool-accent: var(--accent, #2563EB);
    --tool-accent-soft: var(--accent-soft, rgba(37, 99, 235, 0.08));
    --tool-accent-border: var(--accent-border, rgba(37, 99, 235, 0.24));
    --tool-accent-contrast: var(--accent-ink, #FFFFFF);
    --at-inset-bg: color-mix(
      in srgb,
      var(--accent-soft, rgba(37, 99, 235, 0.08)) 42%,
      color-mix(in srgb, var(--ts-surface-raised, #FFFFFF) 86%, transparent)
    );
    --at-inset-border: color-mix(in srgb, var(--accent-border, rgba(37, 99, 235, 0.24)) 55%, var(--border));
  }

  :host-context([data-theme="dark"]),
  [data-theme="dark"] {
    --at-inset-bg: color-mix(in srgb, var(--accent-soft, rgba(59, 130, 246, 0.14)) 34%, rgba(255, 255, 255, 0.03));
    --at-inset-border: color-mix(in srgb, var(--accent-border, rgba(96, 165, 250, 0.28)) 52%, rgba(255, 255, 255, 0.1));
  }

  .aw-hidden-input {
    position: absolute;
    width: 1px;
    height: 1px;
    opacity: 0;
    pointer-events: none;
    overflow: hidden;
  }

  .aw-card {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 16px;
    width: 100%;
    max-width: 820px;
    margin: 0 auto;
    padding: 22px;
    border-radius: var(--shell-radius, var(--ts-radius-card, 20px));
    background: linear-gradient(
      180deg,
      color-mix(in srgb, var(--ts-glass, #F0F3FF) calc(var(--ts-a1, .52) * 58%), transparent),
      color-mix(in srgb, var(--ts-glass, #F0F3FF) calc(var(--ts-a2, .34) * 52%), transparent)
    );
    -webkit-backdrop-filter: var(--ts-blur, blur(10px) saturate(160%));
    backdrop-filter: var(--ts-blur, blur(10px) saturate(160%));
    box-shadow: var(--ts-edge), var(--ts-shadow);
    animation: awViewEnter 240ms cubic-bezier(0.22, 1, 0.36, 1) both;
    transition: background-color 160ms ease, box-shadow 160ms ease;
  }

  :host-context([data-theme="dark"]) .aw-card,
  [data-theme="dark"] .aw-card {
    background: linear-gradient(
      180deg,
      color-mix(in srgb, var(--ts-glass, #1C2029) calc(var(--ts-a1, .52) * 62%), transparent),
      color-mix(in srgb, var(--ts-glass, #1C2029) calc(var(--ts-a2, .34) * 56%), transparent)
    );
  }

  .aw-card.is-drag-over {
    box-shadow: 0 0 0 2px var(--tool-accent, #2563EB), var(--ts-shadow);
    background: color-mix(in srgb, var(--tool-accent-soft, rgba(37, 99, 235, 0.16)) 65%, transparent);
  }

  @keyframes awViewEnter {
    from {
      opacity: 0;
      transform: translateY(8px) scale(0.99);
    }
    to {
      opacity: 1;
      transform: translateY(0) scale(1);
    }
  }

  .aw-top-nav {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
  }

  .aw-back-btn,
  .aw-secondary-btn {
    border: 1px solid color-mix(in srgb, var(--accent-border, rgba(37, 99, 235, 0.24)) 42%, var(--border)) !important;
    background: var(--ts-surface-raised, #FFFFFF) !important;
    color: var(--text) !important;
    transition: background-color 150ms ease, border-color 150ms ease, color 150ms ease !important;
  }

  :host-context([data-theme="dark"]) .aw-back-btn,
  :host-context([data-theme="dark"]) .aw-secondary-btn,
  [data-theme="dark"] .aw-back-btn,
  [data-theme="dark"] .aw-secondary-btn {
    background: rgba(255, 255, 255, 0.06) !important;
  }

  .aw-back-btn:hover:not(:disabled),
  .aw-secondary-btn:hover:not(:disabled) {
    background: color-mix(in srgb, var(--accent-soft) 45%, var(--ts-surface-raised, #FFFFFF)) !important;
    border-color: var(--accent-border) !important;
    color: var(--text) !important;
  }

  :host-context([data-theme="dark"]) .aw-back-btn:hover:not(:disabled),
  :host-context([data-theme="dark"]) .aw-secondary-btn:hover:not(:disabled),
  [data-theme="dark"] .aw-back-btn:hover:not(:disabled),
  [data-theme="dark"] .aw-secondary-btn:hover:not(:disabled) {
    background: rgba(255, 255, 255, 0.11) !important;
    color: var(--text) !important;
  }

  .aw-back-btn:hover:not(:disabled) ts-icon,
  .aw-secondary-btn:hover:not(:disabled) ts-icon {
    color: var(--accent-strong) !important;
  }

  .aw-header-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
  }

  .aw-file-identity {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
    flex: 1;
  }

  .aw-file-icon {
    width: 40px;
    height: 40px;
    border-radius: var(--ts-radius-control, 12px);
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--accent-soft);
    color: var(--accent-strong);
    border: 1px solid var(--accent-border);
    flex-shrink: 0;
  }

  .aw-file-meta {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
  }

  .aw-file-name {
    margin: 0;
    font-size: 15px;
    font-weight: 700;
    color: var(--text);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .aw-file-stats {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 12.5px;
    color: var(--text-2);
    flex-wrap: wrap;
  }

  .aw-meta-dot {
    color: var(--text-3);
    padding: 0 1px;
  }

  .aw-format-badge {
    display: inline-flex;
    align-items: center;
    padding: 2px 7px;
    border-radius: 9999px;
    background: var(--accent-soft);
    border: 1px solid var(--accent-border);
    color: var(--accent-strong);
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.03em;
    line-height: 1.35;
  }

  .aw-header-actions {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }

  .aw-card .aw-danger-outline-btn {
    background: transparent !important;
    border: 1px solid var(--border) !important;
    color: var(--text-2) !important;
    transition: background-color 150ms ease, border-color 150ms ease, color 150ms ease !important;
  }

  .aw-card .aw-danger-outline-btn:hover:not(:disabled),
  .aw-card .aw-danger-outline-btn:focus-visible {
    background: var(--danger-soft, rgba(239, 68, 68, 0.1)) !important;
    border-color: #EF4444 !important;
    color: #DC2626 !important;
  }

  :host-context([data-theme="dark"]) .aw-card .aw-danger-outline-btn:hover:not(:disabled),
  :host-context([data-theme="dark"]) .aw-card .aw-danger-outline-btn:focus-visible,
  [data-theme="dark"] .aw-card .aw-danger-outline-btn:hover:not(:disabled),
  [data-theme="dark"] .aw-card .aw-danger-outline-btn:focus-visible {
    background: var(--danger-soft, rgba(239, 68, 68, 0.14)) !important;
    border-color: #F87171 !important;
    color: #F87171 !important;
  }

  .aw-divider-section {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding-top: 14px;
    border-top: 1px solid var(--border);
  }

  .aw-cta-row {
    display: flex;
    justify-content: flex-end;
    align-items: center;
    gap: 10px;
  }

  .aw-progress-row {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
  }

  .aw-progress-bar-wrap {
    flex: 1;
    min-width: 180px;
  }

  .aw-cancel-btn {
    min-height: 36px !important;
    flex-shrink: 0;
  }

  .aw-primary-cta {
    min-height: 44px !important;
    padding: 0 22px !important;
    border-radius: var(--ts-radius-control, 12px) !important;
    background: var(--accent) !important;
    color: var(--accent-ink) !important;
    font-size: 14px !important;
    font-weight: 600 !important;
  }

  .aw-primary-cta:hover:not(:disabled) {
    background: var(--accent-hover) !important;
  }

  /* Custom Acklet Range Slider */
  .aw-range-input {
    -webkit-appearance: none;
    appearance: none;
    height: 6px;
    border-radius: 999px;
    outline: none;
    background: linear-gradient(
      to right,
      var(--tool-accent, #2563EB) 0%,
      var(--tool-accent, #2563EB) var(--fill-pct, 0%),
      var(--border, rgba(15, 23, 42, 0.14)) var(--fill-pct, 0%),
      var(--border, rgba(15, 23, 42, 0.14)) 100%
    );
    cursor: pointer;
  }

  :host-context([data-theme="dark"]) .aw-range-input,
  [data-theme="dark"] .aw-range-input {
    background: linear-gradient(
      to right,
      var(--tool-accent, #2563EB) 0%,
      var(--tool-accent, #2563EB) var(--fill-pct, 0%),
      rgba(255, 255, 255, 0.16) var(--fill-pct, 0%),
      rgba(255, 255, 255, 0.16) 100%
    );
  }

  .aw-range-input::-webkit-slider-thumb {
    -webkit-appearance: none;
    appearance: none;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: #FFFFFF;
    border: 2px solid var(--tool-accent, #2563EB);
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.18);
    cursor: grab;
    transition: transform 150ms ease, box-shadow 150ms ease;
  }

  .aw-range-input::-moz-range-thumb {
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: #FFFFFF;
    border: 2px solid var(--tool-accent, #2563EB);
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.18);
    cursor: grab;
  }

  .aw-range-input:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  @media (max-width: 720px) {
    .aw-card {
      padding: 16px;
    }

    .aw-primary-cta {
      width: 100%;
    }
  }

  @media (max-width: 720px), (pointer: coarse) {
    .aw-back-btn,
    .aw-secondary-btn,
    .aw-danger-outline-btn,
    .aw-cancel-btn {
      min-height: 44px !important;
    }
  }
`;
