// apps/tool-pdf/src/pages/pdf-workspace.styles.ts

export const PDF_WORKSPACE_SHARED_STYLES = `
  :host {
    display: block;
    width: 100%;
    --tool-accent: var(--accent, #2563EB);
    --tool-accent-soft: var(--accent-soft, rgba(37, 99, 235, 0.08));
    --tool-accent-border: var(--accent-border, rgba(37, 99, 235, 0.24));
    --tool-accent-contrast: var(--accent-ink, #FFFFFF);
  }

  .pdf-hidden-input {
    display: none;
  }

  .pdf-workspace-card,
  .pdf-result-view-card {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 18px;
    width: 100%;
    max-width: 780px;
    margin: 0 auto;
    padding: 24px;
    border-radius: var(--shell-radius, var(--ts-radius-card, 20px));
    background: linear-gradient(
      180deg,
      color-mix(in srgb, var(--ts-glass, #F0F3FF) calc(var(--ts-a1, .52) * 58%), transparent),
      color-mix(in srgb, var(--ts-glass, #F0F3FF) calc(var(--ts-a2, .34) * 52%), transparent)
    );
    -webkit-backdrop-filter: var(--ts-blur, blur(10px) saturate(160%));
    backdrop-filter: var(--ts-blur, blur(10px) saturate(160%));
    border: none;
    box-shadow: var(--ts-edge), var(--ts-shadow);
    animation: pdfViewEnter 260ms cubic-bezier(0.22, 1, 0.36, 1) both;
    transition: background-color 160ms ease, box-shadow 160ms ease;
  }

  @keyframes pdfViewEnter {
    from {
      opacity: 0;
      transform: translateY(8px) scale(0.99);
    }
    to {
      opacity: 1;
      transform: translateY(0) scale(1);
    }
  }

  @keyframes pdfPanelEnter {
    from {
      opacity: 0;
      transform: translateY(-6px) scale(0.985);
    }
    to {
      opacity: 1;
      transform: translateY(0) scale(1);
    }
  }

  @keyframes pdfPanelExit {
    from {
      opacity: 1;
      transform: translateY(0) scale(1);
    }
    to {
      opacity: 0;
      transform: translateY(-6px) scale(0.985);
    }
  }

  .pdf-workspace-card.is-drag-over {
    box-shadow: 0 0 0 2px var(--tool-accent, #2563EB), var(--ts-shadow);
    background: color-mix(in srgb, var(--tool-accent-soft, rgba(37, 99, 235, 0.16)) 65%, transparent);
  }

  :host-context([data-theme="dark"]) .pdf-workspace-card,
  :host-context([data-theme="dark"]) .pdf-result-view-card,
  [data-theme="dark"] .pdf-workspace-card,
  [data-theme="dark"] .pdf-result-view-card {
    background: linear-gradient(
      180deg,
      color-mix(in srgb, var(--ts-glass, #1C2029) calc(var(--ts-a1, .52) * 62%), transparent),
      color-mix(in srgb, var(--ts-glass, #1C2029) calc(var(--ts-a2, .34) * 56%), transparent)
    );
    box-shadow: var(--ts-edge), var(--ts-shadow);
  }

  /* Clean transparent rest state -> crisp red outline on hover/focus (no dull red fill) */
  .pdf-workspace-card .pdf-danger-outline-btn,
  .pdf-result-view-card .pdf-danger-outline-btn {
    background: transparent !important;
    border: 1px solid var(--ts-glass-border, rgba(15, 23, 42, 0.14)) !important;
    color: var(--text-2, #475569) !important;
  }

  .pdf-workspace-card .pdf-danger-outline-btn.is-icon-only,
  .pdf-result-view-card .pdf-danger-outline-btn.is-icon-only {
    border-color: transparent !important;
    color: var(--text-3, #64748B) !important;
  }

  :host-context([data-theme="dark"]) .pdf-workspace-card .pdf-danger-outline-btn,
  :host-context([data-theme="dark"]) .pdf-result-view-card .pdf-danger-outline-btn,
  [data-theme="dark"] .pdf-workspace-card .pdf-danger-outline-btn,
  [data-theme="dark"] .pdf-result-view-card .pdf-danger-outline-btn {
    border-color: rgba(255, 255, 255, 0.14) !important;
    color: #94A3B8 !important;
  }

  :host-context([data-theme="dark"]) .pdf-workspace-card .pdf-danger-outline-btn.is-icon-only,
  [data-theme="dark"] .pdf-workspace-card .pdf-danger-outline-btn.is-icon-only {
    border-color: transparent !important;
  }

  @media (hover: hover) {
    .pdf-workspace-card .pdf-danger-outline-btn:hover:not(:disabled),
    .pdf-result-view-card .pdf-danger-outline-btn:hover:not(:disabled) {
      background: transparent !important;
      border-color: #EF4444 !important;
      color: #EF4444 !important;
    }

    .pdf-workspace-card .pdf-danger-outline-btn:hover:not(:disabled) svg,
    .pdf-workspace-card .pdf-danger-outline-btn:hover:not(:disabled) ts-icon,
    .pdf-result-view-card .pdf-danger-outline-btn:hover:not(:disabled) svg,
    .pdf-result-view-card .pdf-danger-outline-btn:hover:not(:disabled) ts-icon {
      color: #EF4444 !important;
    }
  }

  .pdf-workspace-card .pdf-danger-outline-btn:focus-visible,
  .pdf-result-view-card .pdf-danger-outline-btn:focus-visible {
    background: transparent !important;
    border-color: #EF4444 !important;
    color: #EF4444 !important;
    box-shadow: 0 0 0 3px rgba(239, 68, 68, 0.16) !important;
    outline: none !important;
  }

  :host-context([data-theme="dark"]) .pdf-workspace-card .pdf-danger-outline-btn:hover:not(:disabled),
  :host-context([data-theme="dark"]) .pdf-workspace-card .pdf-danger-outline-btn:focus-visible,
  :host-context([data-theme="dark"]) .pdf-result-view-card .pdf-danger-outline-btn:hover:not(:disabled),
  :host-context([data-theme="dark"]) .pdf-result-view-card .pdf-danger-outline-btn:focus-visible,
  [data-theme="dark"] .pdf-workspace-card .pdf-danger-outline-btn:hover:not(:disabled),
  [data-theme="dark"] .pdf-workspace-card .pdf-danger-outline-btn:focus-visible,
  [data-theme="dark"] .pdf-result-view-card .pdf-danger-outline-btn:hover:not(:disabled),
  [data-theme="dark"] .pdf-result-view-card .pdf-danger-outline-btn:focus-visible {
    border-color: #F87171 !important;
    color: #F87171 !important;
  }

  .workspace-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 12px;
    padding-bottom: 12px;
    border-bottom: 1px solid var(--border, rgba(15, 23, 42, 0.08));
  }

  :host-context([data-theme="dark"]) .workspace-header,
  [data-theme="dark"] .workspace-header {
    border-bottom-color: rgba(255, 255, 255, 0.08);
  }

  .workspace-title-group {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .workspace-title {
    margin: 0;
    font-size: 20px;
    font-weight: 700;
    letter-spacing: -0.015em;
    color: var(--text, #0F172A);
  }

  :host-context([data-theme="dark"]) .workspace-title,
  [data-theme="dark"] .workspace-title {
    color: #F8FAFC;
  }

  .workspace-meta-line {
    font-size: 13px;
    color: var(--text-2, #64748B);
  }

  :host-context([data-theme="dark"]) .workspace-meta-line,
  [data-theme="dark"] .workspace-meta-line {
    color: #94A3B8;
  }

  .workspace-header-actions {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }

  /* ── Mode Switch (All pages / Custom pages) ── */
  .merge-mode-switch {
    position: relative;
    display: inline-grid;
    grid-template-columns: 1fr 1fr;
    padding: 4px;
    border-radius: 12px;
    background: color-mix(in srgb, var(--ts-glass, #F0F3FF) 32%, transparent);
    border: 1px solid var(--ts-glass-border, rgba(15, 23, 42, 0.09));
    align-self: flex-start;
    gap: 4px;
    isolation: isolate;
  }

  .merge-mode-indicator {
    position: absolute;
    top: 4px;
    bottom: 4px;
    left: 4px;
    width: calc((100% - 12px) / 2);
    border-radius: 8px;
    background: var(--ts-surface-raised, #FFFFFF);
    box-shadow: 0 1px 4px rgba(15, 23, 42, 0.1), 0 0 0 1px rgba(15, 23, 42, 0.04);
    transform: translateX(0);
    transition: transform 240ms cubic-bezier(0.22, 1, 0.36, 1), background-color 180ms ease;
    pointer-events: none;
    z-index: 0;
  }

  .merge-mode-switch.is-custom .merge-mode-indicator {
    transform: translateX(calc(100% + 4px));
  }

  :host-context([data-theme="dark"]) .merge-mode-switch,
  [data-theme="dark"] .merge-mode-switch {
    background: color-mix(in srgb, var(--ts-glass, #1C2029) 38%, transparent);
    border-color: var(--ts-glass-border, rgba(255, 255, 255, 0.1));
  }

  :host-context([data-theme="dark"]) .merge-mode-indicator,
  [data-theme="dark"] .merge-mode-indicator {
    background: #27272A;
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.45);
  }

  .merge-mode-btn {
    position: relative;
    z-index: 1;
    height: 32px;
    padding: 0 16px;
    border-radius: 8px;
    border: none;
    background: transparent !important;
    color: var(--text-2, #475569);
    font-size: 13px;
    font-weight: 600;
    white-space: nowrap;
    cursor: pointer;
    transition: color 200ms ease;
  }

  :host-context([data-theme="dark"]) .merge-mode-btn,
  [data-theme="dark"] .merge-mode-btn {
    color: #94A3B8;
  }

  .merge-mode-btn.is-active {
    color: var(--tool-accent, var(--text, #0F172A));
  }

  :host-context([data-theme="dark"]) .merge-mode-btn.is-active,
  [data-theme="dark"] .merge-mode-btn.is-active {
    color: #F8FAFC;
  }

  /* ── File Queue Rows & Thumbnails ── */
  .file-queue-list {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .file-queue-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 10px 14px;
    border-radius: var(--ts-radius-inner, 14px);
    background: color-mix(in srgb, var(--ts-glass, #F0F3FF) 28%, transparent);
    border: 1px solid var(--ts-glass-border, rgba(15, 23, 42, 0.09));
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.55);
    transition: border-color 140ms ease, opacity 140ms ease, background-color 140ms ease;
  }

  .file-queue-row.is-dragging {
    opacity: 0.55;
  }

  .file-queue-row.is-drag-target {
    border-color: var(--tool-accent, #2563EB);
    background: var(--tool-accent-soft, rgba(37, 99, 235, 0.08));
  }

  :host-context([data-theme="dark"]) .file-queue-row,
  [data-theme="dark"] .file-queue-row {
    background: color-mix(in srgb, var(--ts-glass, #1C2029) 36%, transparent);
    border-color: var(--ts-glass-border, rgba(255, 255, 255, 0.1));
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.05);
  }

  .file-row-main {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
    flex: 1;
  }

  .drag-handle-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 36px;
    border: none;
    background: transparent;
    color: var(--text-3, #94A3B8);
    cursor: grab;
    touch-action: none;
    flex-shrink: 0;
    border-radius: 6px;
  }

  .drag-handle-btn:active {
    cursor: grabbing;
  }

  .file-index-badge {
    width: 24px;
    height: 24px;
    border-radius: 999px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 12px;
    font-weight: 700;
    background: var(--tool-accent-soft, rgba(37, 99, 235, 0.1));
    color: var(--tool-accent, #2563EB);
    flex-shrink: 0;
  }

  .file-thumb-btn {
    width: 40px;
    height: 52px;
    padding: 0;
    border-radius: 6px;
    border: 1px solid var(--border, rgba(15, 23, 42, 0.1));
    background: #FFFFFF;
    overflow: hidden;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    cursor: pointer;
  }

  :host-context([data-theme="dark"]) .file-thumb-btn,
  [data-theme="dark"] .file-thumb-btn {
    background: #0F1012;
    border-color: rgba(255, 255, 255, 0.12);
  }

  .file-thumb-btn:hover {
    border-color: var(--tool-accent, #2563EB);
  }

  .file-thumb-img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }

  .file-thumb-fallback {
    font-size: 10px;
    font-weight: 700;
    color: var(--text-3, #64748B);
  }

  .file-row-info {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
  }

  .file-row-title-row {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .file-row-name {
    font-size: 14px;
    font-weight: 600;
    color: var(--text, #0F172A);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .file-row-meta {
    font-size: 12.5px;
    color: var(--text-2, #64748B);
  }

  .is-edited-btn {
    border-color: var(--tool-accent-border, rgba(37, 99, 235, 0.35)) !important;
    background: var(--tool-accent-soft, rgba(37, 99, 235, 0.1)) !important;
    color: var(--tool-accent, #2563EB) !important;
  }

  :host-context([data-theme="dark"]) .file-row-name,
  [data-theme="dark"] .file-row-name {
    color: #F8FAFC;
  }

  :host-context([data-theme="dark"]) .file-row-meta,
  [data-theme="dark"] .file-row-meta {
    color: #94A3B8;
  }

  .file-row-actions {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
  }

  /* ── Custom Page Range Rows & Advanced Sequence ── */
  .custom-merge-panel {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 16px;
    border-radius: var(--ts-radius-inner, 14px);
    background: color-mix(in srgb, var(--ts-glass, #F0F3FF) 26%, transparent);
    border: 1px solid var(--ts-glass-border, rgba(15, 23, 42, 0.09));
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.5);
    transform-origin: top center;
    animation: pdfPanelEnter 240ms cubic-bezier(0.22, 1, 0.36, 1) both;
  }

  .custom-merge-panel.is-closing {
    animation: pdfPanelExit 190ms cubic-bezier(0.4, 0, 1, 1) forwards;
    pointer-events: none;
  }

  :host-context([data-theme="dark"]) .custom-merge-panel,
  [data-theme="dark"] .custom-merge-panel {
    background: color-mix(in srgb, var(--ts-glass, #1C2029) 34%, transparent);
    border-color: var(--ts-glass-border, rgba(255, 255, 255, 0.1));
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.05);
  }

  .custom-merge-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
  }

  .custom-rows-list {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .custom-row-block {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .custom-row-controls {
    display: grid;
    grid-template-columns: minmax(0, 1.35fr) minmax(0, 1.05fr) auto;
    gap: 10px;
    align-items: start;
  }

  .custom-range-field-col {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  .custom-range-input-row {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }

  .custom-range-input-row input.spartan-input {
    flex: 1;
    min-width: 0;
  }

  .pdf-workspace-card input.spartan-input,
  .pdf-result-view-card input.spartan-input,
  .output-options-card input.spartan-input,
  .page-selection-panel input.spartan-input {
    width: 100%;
    height: 38px;
    padding: 0 14px;
    margin-top: 2px;
    border-radius: 10px;
    border: 1px solid var(--border, rgba(15, 23, 42, 0.16));
    background: var(--ts-surface-raised, #FFFFFF);
    color: var(--text, #0F172A);
    font-size: 13.5px;
    font-family: inherit;
    box-sizing: border-box;
    transition: border-color 150ms ease, box-shadow 150ms ease;
  }

  .pdf-workspace-card input.spartan-input::placeholder,
  .pdf-result-view-card input.spartan-input::placeholder,
  .output-options-card input.spartan-input::placeholder,
  .page-selection-panel input.spartan-input::placeholder {
    color: var(--text-3, #64748B);
    opacity: 0.9;
  }

  .pdf-workspace-card input.spartan-input:hover:not(:disabled),
  .pdf-result-view-card input.spartan-input:hover:not(:disabled),
  .output-options-card input.spartan-input:hover:not(:disabled),
  .page-selection-panel input.spartan-input:hover:not(:disabled) {
    border-color: var(--tool-accent-border, rgba(37, 99, 235, 0.45));
  }

  .pdf-workspace-card input.spartan-input:focus,
  .pdf-result-view-card input.spartan-input:focus,
  .output-options-card input.spartan-input:focus,
  .page-selection-panel input.spartan-input:focus {
    outline: none;
    border-color: var(--tool-accent, #2563EB);
    box-shadow: 0 0 0 3px var(--tool-accent-soft, rgba(37, 99, 235, 0.14));
  }

  .pdf-workspace-card input.spartan-input.is-invalid,
  .pdf-result-view-card input.spartan-input.is-invalid,
  .output-options-card input.spartan-input.is-invalid,
  .page-selection-panel input.spartan-input.is-invalid {
    border-color: var(--danger, #EF4444) !important;
  }

  .pdf-workspace-card input.spartan-input.is-invalid:focus,
  .pdf-result-view-card input.spartan-input.is-invalid:focus,
  .output-options-card input.spartan-input.is-invalid:focus,
  .page-selection-panel input.spartan-input.is-invalid:focus {
    box-shadow: 0 0 0 3px var(--danger-soft, rgba(239, 68, 68, 0.16)) !important;
  }

  :host-context([data-theme="dark"]) .pdf-workspace-card input.spartan-input,
  :host-context([data-theme="dark"]) .pdf-result-view-card input.spartan-input,
  :host-context([data-theme="dark"]) .output-options-card input.spartan-input,
  :host-context([data-theme="dark"]) .page-selection-panel input.spartan-input,
  [data-theme="dark"] .pdf-workspace-card input.spartan-input,
  [data-theme="dark"] .pdf-result-view-card input.spartan-input,
  [data-theme="dark"] .output-options-card input.spartan-input,
  [data-theme="dark"] .page-selection-panel input.spartan-input {
    background: #141416;
    border-color: rgba(255, 255, 255, 0.18);
    color: #F8FAFC;
  }

  /* ── Custom Acklet Accent File Dropdown ── */
  .custom-dropdown-container {
    position: relative;
    width: 100%;
    min-width: 0;
  }

  .custom-dropdown-trigger {
    width: 100%;
    height: 38px;
    padding: 0 10px;
    border-radius: 10px;
    border: 1px solid var(--border, rgba(15, 23, 42, 0.16));
    background: var(--ts-surface-raised, #FFFFFF);
    color: var(--text, #0F172A);
    font-size: 13px;
    font-weight: 500;
    font-family: inherit;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    cursor: pointer;
    box-sizing: border-box;
    text-align: left;
    transition: border-color 150ms ease, box-shadow 150ms ease, background-color 150ms ease;
  }

  .custom-dropdown-trigger:hover:not(:disabled),
  .custom-dropdown-trigger.is-open {
    border-color: var(--tool-accent, #2563EB);
    box-shadow: 0 0 0 3px var(--tool-accent-soft, rgba(37, 99, 235, 0.12));
  }

  :host-context([data-theme="dark"]) .custom-dropdown-trigger,
  [data-theme="dark"] .custom-dropdown-trigger {
    background: #141416;
    border-color: rgba(255, 255, 255, 0.18);
    color: #F8FAFC;
  }

  .custom-dropdown-value {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    flex: 1;
  }

  .custom-dropdown-badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 20px;
    height: 20px;
    padding: 0 6px;
    border-radius: 999px;
    background: var(--tool-accent-soft, rgba(37, 99, 235, 0.12));
    color: var(--tool-accent, #2563EB);
    font-size: 11px;
    font-weight: 700;
    flex-shrink: 0;
  }

  .custom-dropdown-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    flex: 1;
    min-width: 0;
  }

  .custom-dropdown-meta {
    font-size: 11.5px;
    color: var(--text-3, #64748B);
    flex-shrink: 0;
  }

  .custom-dropdown-chevron {
    color: var(--tool-accent, #2563EB);
    transition: transform 180ms ease;
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
  }

  .custom-dropdown-chevron.is-rotated {
    transform: rotate(180deg);
  }

  .custom-dropdown-panel {
    position: absolute;
    top: calc(100% + 6px);
    left: 0;
    right: 0;
    z-index: 60;
    max-height: 240px;
    overflow-y: auto;
    padding: 5px;
    border-radius: 12px;
    background: var(--ts-surface-raised, #FFFFFF);
    border: 1px solid var(--tool-accent-border, rgba(37, 99, 235, 0.25));
    box-shadow: 0 12px 28px -6px rgba(15, 23, 42, 0.16), 0 4px 10px -2px rgba(15, 23, 42, 0.06);
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  :host-context([data-theme="dark"]) .custom-dropdown-panel,
  [data-theme="dark"] .custom-dropdown-panel {
    background: #18181B;
    border-color: var(--tool-accent-border, rgba(96, 165, 250, 0.35));
    box-shadow: 0 14px 32px -6px rgba(0, 0, 0, 0.65);
  }

  .custom-dropdown-item {
    width: 100%;
    padding: 8px 10px;
    border-radius: 8px;
    border: none;
    background: transparent;
    color: var(--text, #0F172A);
    font-size: 13px;
    font-weight: 500;
    font-family: inherit;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    cursor: pointer;
    text-align: left;
    transition: background-color 120ms ease, color 120ms ease;
  }

  :host-context([data-theme="dark"]) .custom-dropdown-item,
  [data-theme="dark"] .custom-dropdown-item {
    color: #F8FAFC;
  }

  .custom-dropdown-item:hover {
    background: var(--tool-accent-soft, rgba(37, 99, 235, 0.08));
    color: var(--tool-accent, #2563EB);
  }

  .custom-dropdown-item.is-selected {
    background: var(--tool-accent-soft, rgba(37, 99, 235, 0.14));
    color: var(--tool-accent, #2563EB);
    font-weight: 600;
  }

  .custom-dropdown-item-left {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    flex: 1;
  }

  /* ── Highlighted Sequence Expression Card, ? Info & Badges ── */
  .custom-advanced-box {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 14px 16px;
    margin-top: 4px;
    border-radius: 14px;
    background: color-mix(in srgb, var(--ts-glass, #F0F3FF) 32%, transparent);
    border: 1.5px solid var(--tool-accent-border, rgba(37, 99, 235, 0.35));
    box-shadow: 0 0 0 3px var(--tool-accent-soft, rgba(37, 99, 235, 0.06));
    animation: pdfPanelEnter 220ms cubic-bezier(0.22, 1, 0.36, 1) both;
  }

  :host-context([data-theme="dark"]) .custom-advanced-box,
  [data-theme="dark"] .custom-advanced-box {
    background: color-mix(in srgb, var(--ts-glass, #1C2029) 40%, transparent);
    border-color: var(--tool-accent-border, rgba(96, 165, 250, 0.4));
    box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.08);
  }

  .seq-header-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
  }

  .seq-title-group {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }

  .pdf-hint-chip {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 4px 10px;
    border-radius: 999px;
    font-size: 11.5px;
    font-weight: 600;
    color: var(--text-2, #475569);
    background: color-mix(in srgb, var(--ts-glass, #F0F3FF) 36%, transparent);
    border: 1px solid var(--ts-glass-border, rgba(15, 23, 42, 0.1));
    white-space: nowrap;
  }

  :host-context([data-theme="dark"]) .pdf-hint-chip,
  [data-theme="dark"] .pdf-hint-chip {
    color: #CBD5E1;
    background: color-mix(in srgb, var(--ts-glass, #1C2029) 46%, transparent);
    border-color: rgba(255, 255, 255, 0.12);
  }

  .seq-syntax-tag {
    font-size: 11px;
    font-weight: 600;
    padding: 2px 8px;
    border-radius: 999px;
    background: var(--tool-accent-soft, rgba(37, 99, 235, 0.1));
    color: var(--tool-accent, #2563EB);
    border: 1px solid var(--tool-accent-border, rgba(37, 99, 235, 0.24));
  }

  .seq-help-btn {
    width: 24px;
    height: 24px;
    border-radius: 999px;
    border: 1px solid var(--tool-accent-border, rgba(37, 99, 235, 0.32));
    background: var(--tool-accent-soft, rgba(37, 99, 235, 0.08));
    color: var(--tool-accent, #2563EB);
    font-size: 12px;
    font-weight: 700;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    transition: background-color 140ms ease, color 140ms ease, transform 140ms ease;
  }

  .seq-help-btn:hover,
  .seq-help-btn[aria-expanded="true"] {
    background: var(--tool-accent, #2563EB);
    color: var(--tool-accent-contrast, #FFFFFF);
  }

  .seq-help-panel {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px 12px;
    border-radius: 10px;
    background: var(--tool-accent-soft, rgba(37, 99, 235, 0.08));
    border: 1px solid var(--tool-accent-border, rgba(37, 99, 235, 0.22));
    font-size: 12.5px;
    line-height: 1.45;
    color: var(--text, #0F172A);
  }

  :host-context([data-theme="dark"]) .seq-help-panel,
  [data-theme="dark"] .seq-help-panel {
    background: rgba(59, 130, 246, 0.12);
    color: #E2E8F0;
  }

  .seq-help-examples {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
  }

  .seq-example-chip {
    padding: 3px 9px;
    border-radius: 999px;
    border: 1px solid var(--tool-accent-border, rgba(37, 99, 235, 0.32));
    background: var(--ts-surface-raised, #FFFFFF);
    color: var(--tool-accent, #2563EB);
    font-size: 11.5px;
    font-weight: 600;
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    cursor: pointer;
  }

  :host-context([data-theme="dark"]) .seq-example-chip,
  [data-theme="dark"] .seq-example-chip {
    background: #18181B;
    color: #93C5FD;
  }

  .seq-input-wrap {
    position: relative;
  }

  .seq-badges-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
  }

  .seq-file-badge {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 4px 10px;
    border-radius: 999px;
    background: var(--tool-accent-soft, rgba(37, 99, 235, 0.1));
    border: 1px solid var(--tool-accent-border, rgba(37, 99, 235, 0.26));
    color: var(--tool-accent, #2563EB);
    font-size: 12px;
    font-weight: 600;
    max-width: 100%;
  }

  .seq-file-badge.is-invalid {
    background: var(--danger-soft, rgba(239, 68, 68, 0.12));
    border-color: var(--danger-border, rgba(239, 68, 68, 0.3));
    color: var(--danger, #DC2626);
  }

  :host-context([data-theme="dark"]) .seq-file-badge.is-invalid,
  [data-theme="dark"] .seq-file-badge.is-invalid {
    color: #FCA5A5;
  }

  .seq-badge-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: 180px;
  }

  .seq-badge-pages {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-weight: 700;
    opacity: 0.9;
  }

  .seq-suggest-panel {
    position: absolute;
    top: calc(100% + 4px);
    left: 0;
    right: 0;
    z-index: 65;
    padding: 5px;
    border-radius: 12px;
    background: var(--ts-surface-raised, #FFFFFF);
    border: 1px solid var(--tool-accent-border, rgba(37, 99, 235, 0.28));
    box-shadow: 0 12px 26px -6px rgba(15, 23, 42, 0.18);
    display: flex;
    flex-direction: column;
    gap: 2px;
    max-height: 200px;
    overflow-y: auto;
  }

  :host-context([data-theme="dark"]) .seq-suggest-panel,
  [data-theme="dark"] .seq-suggest-panel {
    background: #18181B;
    border-color: var(--tool-accent-border, rgba(96, 165, 250, 0.35));
    box-shadow: 0 14px 30px -6px rgba(0, 0, 0, 0.65);
  }

  .seq-suggest-item {
    width: 100%;
    padding: 7px 10px;
    border: none;
    border-radius: 8px;
    background: transparent;
    color: var(--text, #0F172A);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-size: 12.5px;
    cursor: pointer;
    text-align: left;
  }

  :host-context([data-theme="dark"]) .seq-suggest-item,
  [data-theme="dark"] .seq-suggest-item {
    color: #F8FAFC;
  }

  .seq-suggest-item:hover,
  .seq-suggest-item.is-active {
    background: var(--tool-accent-soft, rgba(37, 99, 235, 0.12));
  }

  .seq-suggest-code {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-weight: 700;
    color: var(--tool-accent, #2563EB);
    flex-shrink: 0;
  }

  .control-section {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .control-label {
    font-size: 13px;
    font-weight: 600;
    color: var(--text, #0F172A);
  }

  :host-context([data-theme="dark"]) .control-label,
  [data-theme="dark"] .control-label {
    color: #F8FAFC;
  }

  .segmented-options-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 10px;
  }

  .option-card-btn {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 4px;
    padding: 12px 14px;
    border-radius: var(--ts-radius-inner, 14px);
    border: 1px solid var(--border, rgba(15, 23, 42, 0.1));
    background: var(--ts-surface-inset, #F8FAFC);
    color: var(--text, #0F172A);
    text-align: left;
    cursor: pointer;
    transition: border-color 150ms ease, background-color 150ms ease;
  }

  :host-context([data-theme="dark"]) .option-card-btn,
  [data-theme="dark"] .option-card-btn {
    background: #1A1B1E;
    border-color: rgba(255, 255, 255, 0.08);
    color: #F8FAFC;
  }

  .option-card-btn.is-selected {
    border-color: var(--tool-accent, #2563EB);
    background: var(--tool-accent-soft, rgba(37, 99, 235, 0.1));
  }

  .option-title {
    font-size: 14px;
    font-weight: 600;
  }

  .option-subtitle {
    font-size: 12px;
    color: var(--text-2, #64748B);
  }

  :host-context([data-theme="dark"]) .option-subtitle,
  [data-theme="dark"] .option-subtitle {
    color: #94A3B8;
  }

  .field-error-text {
    font-size: 12.5px;
    font-weight: 500;
    color: #DC2626;
    margin: 2px 0 0;
  }

  :host-context([data-theme="dark"]) .field-error-text,
  [data-theme="dark"] .field-error-text {
    color: #FCA5A5;
  }

  .output-summary-line {
    font-size: 13px;
    font-weight: 600;
    color: var(--text-2, #475569);
    margin: 0;
  }

  :host-context([data-theme="dark"]) .output-summary-line,
  [data-theme="dark"] .output-summary-line {
    color: #CBD5E1;
  }

  .workspace-footer-actions {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
    padding-top: 8px;
    border-top: 1px solid var(--border, rgba(15, 23, 42, 0.06));
  }

  :host-context([data-theme="dark"]) .workspace-footer-actions,
  [data-theme="dark"] .workspace-footer-actions {
    border-top-color: rgba(255, 255, 255, 0.08);
  }

  /* ── Separate Result View, Back Header & Output .pdf Suffix Input ── */
  .pdf-result-view-card {
    max-width: 680px;
    margin: 0 auto;
    gap: 20px;
  }

  .result-top-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }

  .output-filename-group {
    display: flex;
    align-items: center;
    width: 100%;
    height: 40px;
    border-radius: 12px;
    border: 1px solid var(--border, rgba(15, 23, 42, 0.16));
    background: var(--ts-surface-raised, #FFFFFF);
    overflow: hidden;
    transition: border-color 150ms ease, box-shadow 150ms ease;
  }

  .output-filename-group:hover {
    border-color: var(--tool-accent-border, rgba(37, 99, 235, 0.45));
  }

  .output-filename-group:focus-within {
    border-color: var(--tool-accent, #2563EB);
    box-shadow: 0 0 0 3px var(--tool-accent-soft, rgba(37, 99, 235, 0.14));
  }

  .output-filename-group.is-invalid {
    border-color: var(--danger, #EF4444) !important;
  }

  .output-filename-group.is-invalid:focus-within {
    box-shadow: 0 0 0 3px var(--danger-soft, rgba(239, 68, 68, 0.16)) !important;
  }

  :host-context([data-theme="dark"]) .output-filename-group,
  [data-theme="dark"] .output-filename-group {
    background: #141416;
    border-color: rgba(255, 255, 255, 0.18);
  }

  .output-filename-input {
    flex: 1;
    min-width: 0;
    height: 100%;
    padding: 0 12px;
    border: none !important;
    background: transparent !important;
    color: var(--text, #0F172A);
    font-size: 14px;
    font-family: inherit;
    outline: none !important;
    box-shadow: none !important;
  }

  :host-context([data-theme="dark"]) .output-filename-input,
  [data-theme="dark"] .output-filename-input {
    color: #F8FAFC;
  }

  .output-filename-ext-addon {
    height: 100%;
    padding: 0 14px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 13.5px;
    font-weight: 700;
    letter-spacing: 0.01em;
    color: var(--tool-accent, #2563EB);
    background: var(--tool-accent-soft, rgba(37, 99, 235, 0.1));
    border-left: 1px solid var(--tool-accent-border, rgba(37, 99, 235, 0.24));
    user-select: none;
    flex-shrink: 0;
  }

  :host-context([data-theme="dark"]) .output-filename-ext-addon,
  [data-theme="dark"] .output-filename-ext-addon {
    color: var(--tool-accent, #60A5FA);
    background: rgba(59, 130, 246, 0.14);
    border-left-color: rgba(96, 165, 250, 0.28);
  }

  /* ── Smooth Reduced Motion & Split ZIP Parts List ── */
  .zip-cover-badge {
    width: 84px;
    height: 112px;
    border-radius: 10px;
    border: 1px solid var(--tool-accent-border, rgba(37, 99, 235, 0.25));
    background: var(--tool-accent-soft, rgba(37, 99, 235, 0.1));
    color: var(--tool-accent, #2563EB);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 4px;
    font-size: 12px;
    font-weight: 700;
    flex-shrink: 0;
  }

  .split-parts-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
    max-height: 220px;
    overflow-y: auto;
    padding-right: 2px;
  }

  .split-part-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 8px 12px;
    border-radius: 12px;
    background: color-mix(in srgb, var(--ts-glass, #F0F3FF) 28%, transparent);
    border: 1px solid var(--ts-glass-border, rgba(15, 23, 42, 0.09));
  }

  :host-context([data-theme="dark"]) .split-part-row,
  [data-theme="dark"] .split-part-row {
    background: color-mix(in srgb, var(--ts-glass, #1C2029) 36%, transparent);
    border-color: var(--ts-glass-border, rgba(255, 255, 255, 0.1));
  }

  .split-part-info {
    display: flex;
    flex-direction: column;
    min-width: 0;
    gap: 2px;
  }

  .split-part-name {
    font-size: 13px;
    font-weight: 600;
    color: var(--text, #0F172A);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .split-part-meta {
    font-size: 12px;
    color: var(--text-2, #64748B);
  }

  :host-context([data-theme="dark"]) .split-part-name,
  [data-theme="dark"] .split-part-name {
    color: #F8FAFC;
  }

  :host-context([data-theme="dark"]) .split-part-meta,
  [data-theme="dark"] .split-part-meta {
    color: #94A3B8;
  }

  @media (prefers-reduced-motion: reduce) {
    .pdf-workspace-card,
    .pdf-result-view-card,
    .custom-merge-panel,
    .custom-advanced-box,
    .merge-mode-indicator {
      animation: none !important;
      transition: none !important;
    }
  }

  .result-hero-row {
    display: flex;
    align-items: center;
    gap: 18px;
  }

  .result-cover-thumb {
    width: 84px;
    height: 112px;
    border-radius: 10px;
    border: 1px solid var(--border, rgba(15, 23, 42, 0.1));
    background: #FFFFFF;
    overflow: hidden;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    cursor: pointer;
    padding: 0;
  }

  :host-context([data-theme="dark"]) .result-cover-thumb,
  [data-theme="dark"] .result-cover-thumb {
    background: #0F1012;
    border-color: rgba(255, 255, 255, 0.12);
  }

  .result-cover-img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .result-heading-block {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  .result-ready-title {
    margin: 0;
    font-size: 22px;
    font-weight: 700;
    letter-spacing: -0.02em;
    color: var(--text, #0F172A);
  }

  :host-context([data-theme="dark"]) .result-ready-title,
  [data-theme="dark"] .result-ready-title {
    color: #F8FAFC;
  }

  .result-stats-line {
    font-size: 13.5px;
    color: var(--text-2, #475569);
  }

  :host-context([data-theme="dark"]) .result-stats-line,
  [data-theme="dark"] .result-stats-line {
    color: #94A3B8;
  }

  .result-actions-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 10px;
  }

  .downloaded-confirmation-box {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 12px;
    padding: 12px 14px;
    border-radius: 12px;
    background: color-mix(in srgb, var(--ts-glass, #F0F3FF) 30%, transparent);
    border: 1px solid var(--ts-glass-border, rgba(15, 23, 42, 0.09));
  }

  :host-context([data-theme="dark"]) .downloaded-confirmation-box,
  [data-theme="dark"] .downloaded-confirmation-box {
    background: color-mix(in srgb, var(--ts-glass, #1C2029) 38%, transparent);
    border-color: var(--ts-glass-border, rgba(255, 255, 255, 0.1));
  }

  .downloaded-status-pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 13px;
    font-weight: 600;
    color: #059669;
  }

  :host-context([data-theme="dark"]) .downloaded-status-pill,
  [data-theme="dark"] .downloaded-status-pill {
    color: #34D399;
  }

  .downloaded-handoff-links {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }

  .size-comparison-card {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 12px;
    padding: 14px;
    border-radius: var(--ts-radius-inner, 14px);
    background: color-mix(in srgb, var(--ts-glass, #F0F3FF) 28%, transparent);
    border: 1px solid var(--ts-glass-border, rgba(15, 23, 42, 0.09));
  }

  :host-context([data-theme="dark"]) .size-comparison-card,
  [data-theme="dark"] .size-comparison-card {
    background: color-mix(in srgb, var(--ts-glass, #1C2029) 36%, transparent);
    border-color: var(--ts-glass-border, rgba(255, 255, 255, 0.1));
  }

  .size-stat {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .size-stat-label {
    font-size: 11.5px;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--text-3, #64748B);
  }

  .size-stat-value {
    font-size: 15px;
    font-weight: 700;
    color: var(--text, #0F172A);
  }

  :host-context([data-theme="dark"]) .size-stat-value,
  [data-theme="dark"] .size-stat-value {
    color: #F8FAFC;
  }

  .size-stat-value.is-accent {
    color: var(--tool-accent, #2563EB);
  }

  @media (max-width: 640px) {
    .pdf-workspace-card,
    .pdf-result-view-card {
      padding: 16px;
      border-radius: 16px;
    }

    .segmented-options-grid,
    .size-comparison-card {
      grid-template-columns: minmax(0, 1fr);
    }

    .custom-row-controls {
      grid-template-columns: minmax(0, 1fr);
    }

    .file-queue-row {
      flex-direction: column;
      align-items: stretch;
    }

    .file-row-actions {
      justify-content: flex-end;
    }

    .result-hero-row {
      flex-direction: column;
      align-items: flex-start;
    }
  }

  /* ── Tactile Drag Pick-Up, Socket Placeholder, and Drop-Settle Animations ── */
  .is-drag-placeholder {
    opacity: 0.34 !important;
    border: 2px dashed var(--tool-accent, #2563EB) !important;
    background: var(--tool-accent-soft, rgba(37, 99, 235, 0.08)) !important;
    box-shadow: none !important;
  }

  .is-drag-placeholder > * {
    opacity: 0.25;
  }

  .pdf-drag-floating-clone {
    border: 2px solid var(--tool-accent, #2563EB) !important;
    background: var(--ts-surface-raised, #FFFFFF) !important;
    box-shadow:
      0 22px 46px rgba(15, 23, 42, 0.22),
      0 8px 18px rgba(37, 99, 235, 0.16),
      0 0 0 3px var(--tool-accent-soft, rgba(37, 99, 235, 0.14)) !important;
    cursor: grabbing !important;
    opacity: 0.98 !important;
  }

  :host-context([data-theme="dark"]) .pdf-drag-floating-clone,
  [data-theme="dark"] .pdf-drag-floating-clone {
    background: #1C2029 !important;
    box-shadow:
      0 24px 48px rgba(0, 0, 0, 0.55),
      0 0 0 2px var(--tool-accent, #60A5FA) !important;
  }

  .is-just-dropped {
    animation: pdfDropSettle 360ms cubic-bezier(0.22, 1, 0.36, 1) both;
  }

  @keyframes pdfDropSettle {
    0% {
      transform: scale(1.035);
      box-shadow: 0 12px 26px rgba(37, 99, 235, 0.22), 0 0 0 2px var(--tool-accent, #2563EB);
    }
    55% {
      transform: scale(0.985);
    }
    100% {
      transform: scale(1);
      box-shadow: none;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .is-just-dropped {
      animation: none !important;
    }
  }
`;
