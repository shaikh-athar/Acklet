// apps/tool-resume-builder/src/config/resume-shared.styles.ts
// Injected directly into Resume Builder component styles so styles always apply
// both standalone and when hosted via client/src/main.ts on tools.localhost.

export const RESUME_SHARED_STYLES = `
  /* Override .ts-root * { margin: 0; padding: 0 } for sr-only */
  .rb-sr-only {
    position: absolute !important;
    width: 1px !important;
    height: 1px !important;
    padding: 0 !important;
    margin: -1px !important;
    overflow: hidden !important;
    clip-path: inset(50%) !important;
    white-space: nowrap !important;
    border: 0 !important;
  }

  /* Padded, bordered inputs & textareas in both Light and Dark themes */
  .rb-input,
  input.spartan-input.rb-input,
  .rb-textarea {
    width: 100% !important;
    min-width: 0;
    padding: 10px 14px !important;
    border-radius: var(--ts-radius-control, 12px) !important;
    border: 1.5px solid rgba(15, 23, 42, 0.18) !important;
    background-color: var(--ts-surface-raised, #FFFFFF) !important;
    color: var(--text, #09090B) !important;
    font-family: var(--ts-font-sans);
    font-size: 14px !important;
    line-height: 1.45 !important;
    box-sizing: border-box !important;
    transition: border-color 150ms ease, box-shadow 150ms ease, background-color 150ms ease;
  }

  .rb-input,
  input.spartan-input.rb-input {
    height: 42px !important;
    min-height: 42px !important;
  }

  .rb-textarea {
    min-height: 96px !important;
    resize: vertical;
  }

  :host-context([data-theme="dark"]) .rb-input,
  :host-context([data-theme="dark"]) input.spartan-input.rb-input,
  :host-context([data-theme="dark"]) .rb-textarea {
    background-color: #141416 !important;
    border-color: rgba(255, 255, 255, 0.2) !important;
    color: #F3F4F6 !important;
  }

  .rb-input::placeholder,
  .rb-textarea::placeholder {
    color: var(--text-3, #6B7280) !important;
    opacity: 1;
  }

  .rb-input:hover:not(:disabled):not(.is-invalid):not([aria-invalid="true"]),
  .rb-textarea:hover:not(:disabled):not(.is-invalid):not([aria-invalid="true"]) {
    border-color: rgba(15, 23, 42, 0.36) !important;
  }

  :host-context([data-theme="dark"]) .rb-input:hover:not(:disabled):not(.is-invalid):not([aria-invalid="true"]),
  :host-context([data-theme="dark"]) .rb-textarea:hover:not(:disabled):not(.is-invalid):not([aria-invalid="true"]) {
    border-color: rgba(255, 255, 255, 0.36) !important;
  }

  .rb-input:focus:not(.is-invalid):not([aria-invalid="true"]),
  .rb-textarea:focus:not(.is-invalid):not([aria-invalid="true"]) {
    border-color: var(--accent, #2563EB) !important;
    box-shadow: 0 0 0 3px var(--accent-soft, rgba(37, 99, 235, 0.14)) !important;
    outline: none !important;
  }

  /* Red error state for invalid or empty required fields */
  .rb-input.is-invalid,
  .rb-input[aria-invalid="true"],
  .rb-textarea.is-invalid,
  .rb-textarea[aria-invalid="true"] {
    border-color: #dc2626 !important;
    background-color: rgba(220, 38, 38, 0.05) !important;
    box-shadow: 0 0 0 3px rgba(220, 38, 38, 0.14) !important;
    outline: none !important;
  }

  :host-context([data-theme="dark"]) .rb-input.is-invalid,
  :host-context([data-theme="dark"]) .rb-input[aria-invalid="true"],
  :host-context([data-theme="dark"]) .rb-textarea.is-invalid,
  :host-context([data-theme="dark"]) .rb-textarea[aria-invalid="true"] {
    border-color: #f87171 !important;
    background-color: rgba(248, 113, 113, 0.1) !important;
    box-shadow: 0 0 0 3px rgba(248, 113, 113, 0.18) !important;
  }

  /* Fix hlmAlert & hlmBadge padding overridden by .ts-root * { padding: 0 } */
  [hlmAlert] {
    display: flex !important;
    align-items: flex-start !important;
    gap: 10px !important;
    padding: 12px 14px !important;
    border-radius: 12px !important;
    font-size: 13px !important;
    line-height: 1.45 !important;
  }

  [hlmAlert] > ts-icon {
    position: static !important;
    flex-shrink: 0;
    margin-top: 2px;
  }

  [hlmAlert] .rb-alert-body {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding-left: 0 !important;
  }

  [hlmAlertTitle] {
    font-size: 13px !important;
    font-weight: 700 !important;
    margin: 0 !important;
  }

  [hlmAlertDescription] {
    font-size: 12.5px !important;
    line-height: 1.45 !important;
  }

  [hlmBadge] {
    padding: 3px 10px !important;
    border-radius: 9999px !important;
    font-size: 11.5px !important;
    font-weight: 600 !important;
    line-height: 1.3 !important;
    gap: 5px !important;
  }

  /* Danger hover for Delete, Clear fields, Remove buttons */
  .rb-danger-hover:hover:not(:disabled) {
    background-color: rgba(220, 38, 38, 0.1) !important;
    color: #dc2626 !important;
    border-color: rgba(220, 38, 38, 0.35) !important;
  }

  :host-context([data-theme="dark"]) .rb-danger-hover:hover:not(:disabled) {
    background-color: rgba(248, 113, 113, 0.14) !important;
    color: #f87171 !important;
    border-color: rgba(248, 113, 113, 0.38) !important;
  }

  /* Custom ts-adaptive-dropdown list styling */
  .rb-menu-search-wrap {
    padding: 4px 4px 8px !important;
  }

  .rb-menu-list {
    display: flex !important;
    flex-direction: column !important;
    gap: 3px !important;
    width: 100% !important;
  }

  .rb-menu-option {
    width: 100% !important;
    display: flex !important;
    align-items: center !important;
    justify-content: space-between !important;
    gap: 10px !important;
    padding: 8px 10px !important;
    border-radius: 8px !important;
    border: 0 !important;
    background: transparent !important;
    color: var(--text) !important;
    font-size: 13px !important;
    font-weight: 500 !important;
    text-align: left !important;
    cursor: pointer !important;
    transition: background-color 140ms ease, color 140ms ease;
  }

  .rb-menu-option:hover {
    background: var(--surface-hover, rgba(15, 23, 42, 0.06)) !important;
  }

  :host-context([data-theme="dark"]) .rb-menu-option:hover {
    background: rgba(255, 255, 255, 0.08) !important;
  }

  .rb-menu-option.is-active {
    background: var(--accent-soft) !important;
    color: var(--accent-strong, var(--accent)) !important;
    font-weight: 600 !important;
  }

  .rb-menu-meta {
    font-size: 11px !important;
    color: var(--text-3) !important;
    flex-shrink: 0;
  }

  .rb-menu-divider {
    height: 1px;
    margin: 6px 4px !important;
    background: var(--border);
  }

  .rb-menu-hint {
    margin: 0 !important;
    padding: 4px 8px 2px !important;
    font-size: 11px !important;
    color: var(--text-3) !important;
    line-height: 1.35 !important;
  }

  .rb-interactive:focus-visible {
    outline: 2px solid var(--tool-accent, var(--accent)) !important;
    outline-offset: 2px !important;
  }

  /* Ensure dropdowns can stretch full-width and render above nearby footers/panes */
  :host ::ng-deep ts-adaptive-dropdown.rb-full-dropdown {
    display: block !important;
    width: 100% !important;
  }

  :host ::ng-deep ts-adaptive-dropdown.rb-full-dropdown .dropdown-trigger-wrapper {
    display: flex !important;
    width: 100% !important;
  }

  :host ::ng-deep ts-adaptive-dropdown.rb-full-dropdown .desktop-popover {
    width: 100% !important;
    min-width: 100% !important;
    max-height: 240px !important;
    z-index: 180 !important;
    box-shadow: 0 12px 32px rgba(15, 23, 42, 0.16) !important;
  }

  :host ::ng-deep ts-adaptive-dropdown .desktop-popover {
    z-index: 180 !important;
  }
`;
