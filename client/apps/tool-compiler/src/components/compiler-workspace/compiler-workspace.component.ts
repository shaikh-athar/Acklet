// apps/tool-compiler/src/components/compiler-workspace/compiler-workspace.component.ts
import {
  AfterViewChecked,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import {
  ToastService,
  ToolI18nService,
  ToolThemeService,
  TsAckletLogoComponent,
  TsIconComponent,
  TsTooltipDirective,
  createAnimatedDisclosure
} from '@acklet/tool-shell';
import { trCompiler } from '../../config/compiler-i18n.util';
import {
  COMPILER_LIMITS,
  CompilerLanguage,
  ExecutionTracePayload,
  IndentSize,
  LanguageId,
  detectStdinRequired
} from '../../models/compiler.models';
import { COMPILER_ACCEPTED_FORMATS_ATTR } from '../../config/compiler.content';
import { CompilerSettingsService } from '../../services/compiler-settings.service';
import {
  CompilerFileTab,
  CompilerRunResult,
  CompilerRunStatus,
  CompilerStateService
} from '../../services/compiler-state.service';
import { CompilerFormatService } from '../../services/compiler-format.service';
import {
  CompilerDraftService,
  CompilerDraftSnapshot
} from '../../services/compiler-draft.service';
import { CodeRunnerService } from '../../services/code-runner.service';
import { CodeRunResult } from '../../services/code-runner.types';
import {
  CompilerApiService,
  CompilerPackageDto,
  SnippetResponse
} from '../../services/compiler-api.service';
import { CompilerTraceService } from '../../services/compiler-trace.service';
import {
  CompilerProblem,
  MultiFileResolverService
} from '../../services/multi-file-resolver.service';
import {
  ApprovedPackageItem,
  CompilerPackageManifestService,
  LanguagePackageManifest
} from '../../services/compiler-package-manifest.service';
import { MonacoEditorComponent } from '../monaco-editor/monaco-editor.component';
import { CompilerMenuComponent } from '../compiler-menu/compiler-menu.component';
import { LangIconComponent } from '../lang-icon/lang-icon.component';
import { ShellTerminalComponent } from '../shell-terminal/shell-terminal.component';
import { ExplorerPanelComponent } from '../explorer-panel/explorer-panel.component';
import { LanguagePickerModalComponent } from '../language-picker-modal/language-picker-modal.component';

@Component({
  selector: 'tc-compiler-workspace',
  standalone: true,
  imports: [
    CommonModule,
    TsAckletLogoComponent,
    TsIconComponent,
    TsTooltipDirective,
    MonacoEditorComponent,
    CompilerMenuComponent,
    LangIconComponent,
    ShellTerminalComponent,
    ExplorerPanelComponent,
    LanguagePickerModalComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="ts-root tc-root tc-shell"
      [attr.data-theme]="effectiveTheme()"
      [class.is-fullscreen]="isFullscreen()"
      [class.is-embedded]="embeddedInShell()"
      [class.is-expanded]="state.expanded()"
      [class.is-drag-over]="isFileDragOver()"
      (transitionend)="onLayoutTransitionEnd($event)"
      (dragover)="onFileDragOver($event)"
      (dragleave)="onFileDragLeave($event)"
      (drop)="onFileDrop($event)"
    >
      <span class="tc-sr-only" aria-live="polite">{{ expandAnnouncement() }}</span>
      <input
        #codeFileInput
        type="file"
        multiple
        [accept]="acceptedFormatsAttr"
        class="tc-hidden-input"
        (change)="onImportFilesSelected($event)"
        aria-hidden="true"
        tabindex="-1"
      />

      @if (!embeddedInShell()) {
        <header class="tc-header">
          <div class="tc-header-brand">
            <ts-acklet-logo [size]="24" [active]="true" ariaLabel="Acklet" />
            <span class="tc-app-name">Online Compiler</span>
            <span class="tc-lang-pill">
              {{ activeLanguage().name }} {{ activeLanguage().version }}
            </span>
          </div>

          <div class="tc-header-actions">
            <button
              type="button"
              class="tc-btn tc-btn-import"
              (click)="openImportPicker()"
              aria-label="Import code files"
              tsTooltip="Import one or more code files"
              tooltipPosition="bottom"
            >
              <ts-icon name="upload" [size]="15" />
              <span class="tc-hide-sm">Import</span>
            </button>

            <button
              type="button"
              class="tc-btn tc-btn-ghost"
              (click)="onDownloadCurrentFile()"
              aria-label="Download active file"
              tsTooltip="Download active file"
              tooltipPosition="bottom"
            >
              <ts-icon name="download" [size]="15" />
              <span class="tc-hide-sm">Download</span>
            </button>

            <button
              type="button"
              class="tc-icon-btn"
              (click)="toggleTheme()"
              [attr.aria-label]="effectiveTheme() === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'"
              [tsTooltip]="effectiveTheme() === 'dark' ? 'Light mode' : 'Dark mode'"
              tooltipPosition="bottom"
            >
              <ts-icon [name]="effectiveTheme() === 'dark' ? 'sun' : 'moon'" [size]="17" />
            </button>
          </div>
        </header>
      }

      <!-- Mobile pane toggle (< 768px) -->
      <div class="tc-mobile-tabs" role="tablist" aria-label="Workspace view">
        <button
          type="button"
          class="tc-mobile-exp-btn"
          (click)="toggleExplorer()"
          aria-label="Toggle file explorer drawer"
          [attr.aria-expanded]="mobileExplorerOpen()"
        >
          <ts-icon name="files" [size]="15" />
        </button>
        <button
          type="button"
          role="tab"
          class="tc-mobile-tab"
          [class.is-active]="mobilePane() === 'editor'"
          [attr.aria-selected]="mobilePane() === 'editor'"
          (click)="mobilePane.set('editor')"
        >
          <tc-lang-icon [lang]="activeLanguageId()" [size]="14" />
          <span>{{ currentFilename() }}</span>
        </button>
        <button
          type="button"
          role="tab"
          class="tc-mobile-tab"
          [class.is-active]="mobilePane() === 'output'"
          [attr.aria-selected]="mobilePane() === 'output'"
          (click)="mobilePane.set('output')"
        >
          <ts-icon name="terminal" [size]="14" />
          <span>{{ tr('output', 'Output') }}</span>
        </button>
      </div>

      <!-- Main IDE Body -->
      <div class="tc-body">
        <!-- Activity Bar (Explorer, History, Settings + quick language access) -->
        <nav class="tc-rail" aria-label="Workspace tools and programming languages">
          <button
            type="button"
            class="tc-rail-btn tc-activity-btn"
            [class.is-active]="settings().explorerOpen || mobileExplorerOpen()"
            [attr.aria-pressed]="settings().explorerOpen"
            [attr.aria-label]="tr('explorerAria', 'Toggle Explorer (Ctrl/Cmd+B)')"
            [tsTooltip]="tr('explorerAria', 'Explorer (Ctrl/Cmd+B)')"
            tooltipPosition="right"
            (click)="toggleExplorer()"
          >
            <ts-icon name="files" [size]="18" />
          </button>
          <button
            type="button"
            class="tc-rail-btn tc-activity-btn"
            [attr.aria-label]="tr('recentVersions', 'Recent versions')"
            [tsTooltip]="tr('recentVersions', 'Recent versions')"
            tooltipPosition="right"
            (click)="onRestore()"
          >
            <ts-icon name="history" [size]="18" />
          </button>

          <span class="tc-rail-sep" aria-hidden="true"></span>

          @for (lang of railLanguages(); track lang.id) {
            <button
              type="button"
              class="tc-rail-btn"
              [class.is-active]="lang.id === activeLanguageId()"
              [class.is-soon]="lang.status !== 'active'"
              [style.--lang-accent]="lang.accentColor"
              [attr.aria-label]="lang.status === 'active' ? lang.name : lang.name + ' (Coming soon)'"
              [attr.aria-current]="lang.id === activeLanguageId() ? 'true' : null"
              [attr.aria-disabled]="lang.status !== 'active' ? 'true' : null"
              [tsTooltip]="lang.status === 'active' ? lang.name + ' ' + lang.version : lang.name + ' — Coming soon'"
              tooltipPosition="right"
              (click)="selectLanguage(lang)"
            >
              <tc-lang-icon [lang]="lang.id" [size]="20" />
              @if (lang.status !== 'active') {
                <span class="tc-soon-dot" aria-hidden="true"></span>
              }
            </button>
          }

          <span class="tc-rail-sep" aria-hidden="true"></span>

          <button
            #moreLangTrigger
            type="button"
            class="tc-rail-btn tc-activity-btn tc-rail-more-btn"
            aria-haspopup="dialog"
            [attr.aria-expanded]="langPickerDisclosure.open()"
            [attr.aria-label]="tr('moreLanguages', 'More languages')"
            [tsTooltip]="tr('moreLanguages', 'More languages')"
            tooltipPosition="right"
            (click)="openLanguagePicker()"
          >
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <rect width="7" height="7" x="3" y="3" rx="1" />
              <rect width="7" height="7" x="14" y="3" rx="1" />
              <rect width="7" height="7" x="3" y="14" rx="1" />
              <path d="M14 17.5h7" />
              <path d="M17.5 14v7" />
            </svg>
          </button>
        </nav>

        <!-- Collapsible & Resizable Explorer Side Panel (animated desktop inline + mobile slide-in drawer) -->
        @if (mobileExplorerOpen()) {
          <div class="tc-exp-backdrop" (click)="mobileExplorerOpen.set(false)" aria-hidden="true"></div>
        }
        <div
          class="tc-explorer-wrap"
          [class.is-collapsed]="!settings().explorerOpen && !mobileExplorerOpen()"
          [class.is-mobile-open]="mobileExplorerOpen()"
          [style.--explorer-w.px]="settings().explorerWidth"
        >
          <tc-explorer-panel
            [files]="state.openFiles()"
            [folders]="state.folders()"
            [activeFileId]="state.activeFileId()"
            (fileSelect)="onExplorerFileSelect($event)"
            (createNamedFile)="onExplorerCreateNamedFile($event)"
            (createFolder)="onExplorerCreateFolder($event)"
            (renameFolder)="onExplorerRenameFolder($event)"
            (renameFile)="onExplorerRenameFile($event)"
            (duplicateFile)="onExplorerDuplicateFile($event)"
            (deleteFile)="requestCloseTab($event)"
          />
        </div>
        @if (settings().explorerOpen) {
          <div
            class="tc-exp-divider"
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize Explorer panel"
            [attr.aria-valuemin]="limits.minExplorerWidth"
            [attr.aria-valuemax]="limits.maxExplorerWidth"
            [attr.aria-valuenow]="settings().explorerWidth"
            tabindex="0"
            (pointerdown)="onExplorerPointerDown($event)"
            (pointermove)="onExplorerPointerMove($event)"
            (pointerup)="onExplorerPointerUp($event)"
            (pointercancel)="onExplorerPointerUp($event)"
            (keydown)="onExplorerDividerKeyDown($event)"
            (dblclick)="resetExplorerWidth()"
          ></div>
        }

        <!-- Split Workspace -->
        <div
          #splitContainer
          class="tc-split"
          [class.is-dragging]="isDragging()"
        >
          <!-- Left Pane: Pure Code Editor with Multi-File Tabs -->
          <section
            class="tc-pane tc-editor-pane"
            [class.tc-mobile-hidden]="mobilePane() !== 'editor'"
            [class.is-full-width]="!settings().outputOpen"
            [style.--split-basis.%]="settings().outputOpen ? settings().splitRatio : 100"
            aria-label="Code editor panel"
          >
            <div class="tc-pane-toolbar tc-editor-toolbar">
              <button
                type="button"
                class="tc-icon-btn tc-exp-toggle-btn"
                (click)="toggleExplorer()"
                [attr.aria-expanded]="settings().explorerOpen"
                aria-label="Toggle Explorer panel (Ctrl/Cmd+B)"
                tsTooltip="Toggle Explorer (Ctrl/Cmd+B)"
                tooltipPosition="bottom"
              >
                <ts-icon [name]="settings().explorerOpen ? 'panel-left-close' : 'panel-left-open'" [size]="15" />
              </button>
              <div class="tc-file-tabs" role="tablist" aria-label="Open files">
                @for (tab of state.openFiles(); track tab.id) {
                  <div
                    class="tc-file-tab"
                    [class.is-active]="tab.id === state.activeFileId()"
                    role="tab"
                    [attr.aria-selected]="tab.id === state.activeFileId()"
                    (click)="selectTab(tab)"
                  >
                    <tc-lang-icon [lang]="tab.languageId" [size]="14" />
                    @if (editingTabId() === tab.id) {
                      <span class="tc-filename-edit-wrap" (click)="$event.stopPropagation()">
                        <input
                          #filenameInput
                          type="text"
                          class="tc-filename-input borderless-input no-focus-ring"
                          [value]="filenameDraft()"
                          [style.width.ch]="Math.max(1, filenameDraft().length)"
                          (input)="filenameDraft.set($any($event.target).value)"
                          (keydown.enter)="commitFilename()"
                          (keydown.escape)="cancelFilenameEdit()"
                          (blur)="commitFilename()"
                          aria-label="Edit file name"
                        />
                        @if (editingTabExt()) {
                          <span class="tc-filename-ext">{{ editingTabExt() }}</span>
                        }
                      </span>
                    } @else {
                      <button
                        type="button"
                        class="tc-filename-btn"
                        (dblclick)="$event.stopPropagation(); startFilenameEdit(tab)"
                        (click)="onTabNameClick(tab)"
                        tsTooltip="Click to switch · Double-click to rename"
                        tooltipPosition="bottom"
                      >
                        {{ tab.filename }}
                      </button>
                    }
                    @if (state.openFiles().length > 1) {
                      <button
                        type="button"
                        class="tc-tab-close"
                        (click)="$event.stopPropagation(); closeTab(tab.id)"
                        [attr.aria-label]="'Close ' + tab.filename"
                        tsTooltip="Close tab"
                        tooltipPosition="bottom"
                      >
                        <ts-icon name="x" [size]="12" />
                      </button>
                    }
                  </div>
                }

                <button
                  type="button"
                  class="tc-new-tab-btn"
                  (click)="addTab()"
                  [attr.aria-label]="tr('newFileTab', 'New file tab')"
                  [tsTooltip]="tr('newFile', 'New file')"
                  tooltipPosition="bottom"
                >
                  <ts-icon name="plus" [size]="14" />
                </button>
              </div>

              <div class="tc-toolbar-actions">
                <button
                  type="button"
                  class="tc-btn tc-btn-import"
                  (click)="openImportPicker()"
                  [attr.aria-label]="tr('importAria', 'Import existing code files')"
                  [tsTooltip]="tr('importTooltip', 'Import files')"
                  tooltipPosition="bottom"
                >
                  <ts-icon name="upload" [size]="14" />
                  <span class="tc-hide-sm">{{ tr('import', 'Import') }}</span>
                </button>

                @if (state.isRunning()) {
                  <button
                    type="button"
                    class="tc-btn tc-btn-cancel"
                    (click)="onCancelRun()"
                    [attr.aria-label]="tr('stopTooltip', 'Stop execution')"
                    [tsTooltip]="tr('stopTooltip', 'Stop execution')"
                    tooltipPosition="bottom"
                  >
                    <span class="tc-inline-spinner" aria-hidden="true"></span>
                    <span>{{ tr('stop', 'Stop') }}</span>
                  </button>
                } @else {
                  <button
                    type="button"
                    class="tc-btn tc-btn-run"
                    [disabled]="!!state.executionLimitWarning()"
                    (click)="onRun()"
                    [attr.aria-label]="state.executionLimitWarning() ? state.executionLimitWarning() : tr('runTooltip', 'Run code (Ctrl/Cmd+Enter)')"
                    [tsTooltip]="state.executionLimitWarning() || tr('runTooltip', 'Run code (Ctrl/Cmd+Enter)')"
                    tooltipPosition="bottom"
                  >
                    <ts-icon name="play" [size]="14" />
                    <span>{{ tr('run', 'Run') }}</span>
                  </button>
                }

                @if (!settings().outputOpen) {
                  <button
                    type="button"
                    class="tc-icon-btn"
                    (click)="toggleOutputPanel()"
                    [attr.aria-label]="tr('showOutput', 'Show Output panel')"
                    [tsTooltip]="tr('showOutput', 'Show Output panel')"
                    tooltipPosition="bottom"
                  >
                    <ts-icon name="panel-right-open" [size]="15" />
                  </button>
                }
              </div>
            </div>

            @if (state.executionLimitWarning(); as limitMsg) {
              <div class="tc-limit-banner is-warning" role="alert">
                <ts-icon name="alert-triangle" [size]="14" />
                <span class="tc-limit-banner-text">{{ limitMsg }}</span>
              </div>
            } @else if (state.storageWarning(); as storageMsg) {
              <div class="tc-limit-banner is-storage" role="status">
                <ts-icon name="alert-triangle" [size]="14" />
                <span class="tc-limit-banner-text">{{ storageMsg }}</span>
                <button
                  type="button"
                  class="tc-limit-banner-close"
                  (click)="state.dismissStorageWarning()"
                  aria-label="Dismiss storage warning"
                >
                  <ts-icon name="x" [size]="13" />
                </button>
              </div>
            } @else if (draftService.storageWarning(); as draftMsg) {
              <div class="tc-limit-banner is-storage" role="status">
                <ts-icon name="alert-triangle" [size]="14" />
                <span class="tc-limit-banner-text">{{ draftMsg }}</span>
                <button
                  type="button"
                  class="tc-limit-banner-close"
                  (click)="draftService.storageWarning.set(null)"
                  aria-label="Dismiss draft history warning"
                >
                  <ts-icon name="x" [size]="13" />
                </button>
              </div>
            }

            <div class="tc-editor-surface">
              <div class="tc-pane-corner-actions" role="group" aria-label="Editor actions">
                <button
                  type="button"
                  class="tc-corner-btn"
                  [class.is-active]="settings().wordWrap"
                  (click)="onToggleEditorWrap()"
                  [attr.aria-label]="settings().wordWrap ? tr('wrapOn', 'Wrap: On') : tr('wrapOff', 'Wrap: Off')"
                  [attr.aria-pressed]="settings().wordWrap"
                  [tsTooltip]="settings().wordWrap ? tr('wrapOn', 'Wrap: On') : tr('wrapOff', 'Wrap: Off')"
                  tooltipPosition="bottom"
                >
                  <ts-icon name="wrap-text" [size]="14" />
                </button>
                <button
                  type="button"
                  class="tc-corner-btn"
                  (click)="copyCode()"
                  [attr.aria-label]="tr('copyCode', 'Copy code')"
                  [tsTooltip]="codeCopied() ? tr('copied', 'Copied!') : tr('copyCode', 'Copy code')"
                  tooltipPosition="bottom"
                >
                  <ts-icon [name]="codeCopied() ? 'check' : 'copy'" [size]="14" />
                </button>
              </div>
              <tc-monaco-editor
                #monacoEditor
                [value]="currentCode()"
                [language]="activeLanguage().monacoId"
                [theme]="effectiveTheme()"
                [autocomplete]="settings().autocomplete"
                [indentSize]="settings().indentSize"
                [wordWrap]="settings().wordWrap"
                [fontSize]="settings().fontSize"
                [errorLine]="errorLine()"
                [highlightLine]="traceLine()"
                [breakpoints]="activeBreakpoints()"
                [ariaLabel]="activeLanguage().name + ' code editor'"
                (valueChange)="onCodeChange($event)"
                (runShortcut)="onRun()"
                (formatShortcut)="onFormat()"
                (cursorChange)="cursorPos.set($event)"
                (breakpointToggle)="toggleBreakpoint($event)"
              />
            </div>

            <footer class="tc-status-bar" aria-label="Editor status">
              <div class="tc-status-group">
                <span class="tc-status-chip">
                  <tc-lang-icon [lang]="activeLanguageId()" [size]="12" />
                  <span>{{ activeLanguage().name }} {{ activeLanguage().version }}</span>
                </span>
                <span class="tc-status-sep" aria-hidden="true"></span>
                <span class="tc-status-item">{{ tr('lnCol', 'Ln {{line}}, Col {{col}}', { line: cursorPos().line, col: cursorPos().column }) }}</span>
                <span class="tc-status-sep" aria-hidden="true"></span>
                <span class="tc-status-item">{{ tr('spaces', 'Spaces: {{size}}', { size: settings().indentSize }) }}</span>
                <span class="tc-status-sep" aria-hidden="true"></span>
                <span class="tc-status-item">{{ tr(state.openFiles().length === 1 ? 'fileOne' : 'fileOther', state.openFiles().length === 1 ? '{{count}} file' : '{{count}} files', { count: state.openFiles().length }) }}</span>
              </div>
              <span class="tc-status-spacer"></span>
              <span class="tc-status-hint tc-hide-sm">
                <kbd class="tc-kbd-sm">Ctrl/Cmd</kbd>
                <span>+</span>
                <kbd class="tc-kbd-sm">Enter</kbd>
                <span>{{ tr('toRun', 'to run') }}</span>
              </span>
            </footer>
          </section>

          <!-- Draggable Split Divider -->
          @if (settings().outputOpen) {
            <div
              class="tc-divider"
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize editor and output panels"
              [attr.aria-valuemin]="limits.minSplitRatio"
              [attr.aria-valuemax]="limits.maxSplitRatio"
              [attr.aria-valuenow]="settings().splitRatio"
              tabindex="0"
              (pointerdown)="onDividerPointerDown($event)"
              (pointermove)="onDividerPointerMove($event)"
              (pointerup)="onDividerPointerUp($event)"
              (pointercancel)="onDividerPointerUp($event)"
              (keydown)="onDividerKeyDown($event)"
              (dblclick)="resetSplitRatio()"
            >
              <span class="tc-divider-grip" aria-hidden="true"></span>
            </div>
          }

          <!-- Right Output Pane -->
          <section
            class="tc-pane tc-output-pane"
            [class.tc-mobile-hidden]="mobilePane() !== 'output'"
            [class.is-collapsed]="!settings().outputOpen"
            aria-label="Output and shell panel"
          >
            <div class="tc-pane-toolbar">
              <div class="tc-tabs" role="tablist" aria-label="Output panel tabs">
                <button
                  type="button"
                  role="tab"
                  class="tc-tab"
                  [class.is-active]="outputTab() === 'output'"
                  [attr.aria-selected]="outputTab() === 'output'"
                  (click)="openOutputTab()"
                >
                  <ts-icon name="terminal" [size]="14" />
                  <span>{{ tr('output', 'Output') }}</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  class="tc-tab"
                  [class.is-active]="outputTab() === 'shell'"
                  [attr.aria-selected]="outputTab() === 'shell'"
                  (click)="openShellTab()"
                >
                  <ts-icon name="code" [size]="14" />
                  <span>{{ tr('shell', 'Shell') }}</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  class="tc-tab"
                  [class.is-active]="outputTab() === 'debug'"
                  [attr.aria-selected]="outputTab() === 'debug'"
                  (click)="openDebugTab()"
                  [tsTooltip]="tr('debugTooltip', 'Step through code line by line')"
                  tooltipPosition="bottom"
                >
                  <ts-icon name="bug" [size]="14" />
                  <span>{{ tr('debug', 'Debug') }}</span>
                </button>
              </div>

              <div class="tc-toolbar-actions">
                <button
                  type="button"
                  class="tc-icon-btn"
                  (click)="onDownloadCurrentFile()"
                  [attr.aria-label]="tr('downloadFile', 'Download active file')"
                  [tsTooltip]="tr('downloadFile', 'Download active file')"
                  tooltipPosition="bottom"
                >
                  <ts-icon name="download" [size]="15" />
                </button>

                <button
                  type="button"
                  class="tc-icon-btn"
                  (click)="onShare()"
                  [attr.aria-label]="tr('shareSnippetAria', 'Share code snippet')"
                  [tsTooltip]="tr('shareSnippet', 'Share snippet')"
                  tooltipPosition="bottom"
                >
                  <ts-icon name="share-2" [size]="15" />
                </button>

                <button
                  type="button"
                  class="tc-icon-btn tc-hide-sm"
                  (click)="toggleOutputPanel()"
                  [attr.aria-label]="tr('hideOutput', 'Hide Output panel')"
                  [tsTooltip]="tr('hideOutput', 'Hide Output panel')"
                  tooltipPosition="bottom"
                >
                  <ts-icon name="panel-right-close" [size]="15" />
                </button>

                <tc-compiler-menu
                  #compilerMenu
                  [autocomplete]="settings().autocomplete"
                  [indentSize]="settings().indentSize"
                  [fullscreen]="isFullscreen()"
                  [versionCount]="draftService.versions().length"
                  (autocompleteToggle)="onToggleAutocomplete()"
                  (indentChange)="onIndentChange($event)"
                  (formatClick)="onFormat()"
                  (restoreClick)="onRestore()"
                  (fullscreenToggle)="toggleFullscreen()"
                  (mySnippetsClick)="onMySnippets()"
                  (packagesClick)="onPackages()"
                  (downloadFileClick)="onDownloadCurrentFile()"
                  (downloadZipClick)="onDownloadProject()"
                  (contactClick)="onContact()"
                />
              </div>
            </div>

            <div class="tc-output-body" role="tabpanel">
              @if (outputTab() === 'output') {
                <div class="tc-output-simple-wrap">
                  @if (state.lastRun(); as run) {
                    @if (run.status !== 'running' && run.status !== 'queued' && !run.previewUrl && !(run.sqlTables && run.sqlTables.length > 0 && state.activeLanguage().runner === 'db')) {
                      <div class="tc-pane-corner-actions" role="group" aria-label="Output actions">
                        <button
                          type="button"
                          class="tc-corner-btn"
                          [class.is-active]="outputWrap()"
                          (click)="outputWrap.set(!outputWrap())"
                          [attr.aria-label]="outputWrap() ? 'Disable output wrap' : 'Enable output wrap'"
                          [attr.aria-pressed]="outputWrap()"
                          [tsTooltip]="outputWrap() ? 'Wrap: On' : 'Wrap: Off'"
                          tooltipPosition="bottom"
                        >
                          <ts-icon name="wrap-text" [size]="14" />
                        </button>
                        <button
                          type="button"
                          class="tc-corner-btn"
                          (click)="copySimpleOutput(run)"
                          aria-label="Copy output"
                          tsTooltip="Copy output"
                          tooltipPosition="bottom"
                        >
                          <ts-icon [name]="outputCopied() ? 'check' : 'copy'" [size]="14" />
                        </button>
                      </div>
                    }
                  }
                  <div class="tc-output-console tc-output-simple">
                    @if (state.lastRun(); as run) {
                      @if (run.status === 'running' || run.status === 'queued') {
                        <div class="tc-running-stage" role="status" aria-live="polite">
                          <span class="tc-run-spinner" aria-hidden="true"></span>
                          @for (label of [runningStageLabel()]; track label) {
                            <span class="tc-run-stage-label tc-shiny-text">{{ label }}</span>
                          }
                        </div>
                      } @else if (run.previewUrl) {
                        <div class="tc-preview-shell">
                          <div class="tc-preview-bar">
                            <span class="tc-preview-url" aria-label="Preview URL">{{ run.previewUrl }}</span>
                            <button type="button" class="tc-preview-stop" (click)="onStopPreview(run.previewSessionId)" [attr.aria-label]="tr('stopPreview', 'Stop')">
                              {{ tr('stopPreview', 'Stop') }}
                            </button>
                          </div>
                          <iframe
                            class="tc-html-preview is-full"
                            [src]="safePreviewUrl(run.previewUrl)"
                            sandbox="allow-scripts allow-forms"
                            aria-label="Live server preview"
                          ></iframe>
                        </div>
                      } @else if (run.htmlPreview) {
                        <iframe
                          #htmlPreviewFrame
                          class="tc-html-preview is-full"
                          sandbox="allow-scripts"
                          aria-label="HTML output preview"
                        ></iframe>
                      } @else if (run.sqlTables && run.sqlTables.length > 0) {
                        <div class="tc-simple-tables">
                          @if (state.activeLanguage().runner === 'db') {
                            <div class="tc-preview-bar">
                              <span class="tc-preview-url">{{ tr('seededSession', '{{lang}} · seeded session', { lang: state.activeLanguage().label }) }}</span>
                              <button type="button" class="tc-preview-stop" (click)="onResetDb()" [attr.aria-label]="tr('resetDb', 'Reset DB')">
                                {{ tr('resetDb', 'Reset DB') }}
                              </button>
                            </div>
                          }
                          @for (tbl of run.sqlTables; track $index) {
                            <div class="tc-sql-wrap notranslate" translate="no" dir="ltr">
                              <table class="tc-viz-table">
                                <thead>
                                  <tr>
                                    @for (col of tbl.columns; track col) {
                                      <th>{{ col }}</th>
                                    }
                                  </tr>
                                </thead>
                                <tbody>
                                  @for (row of tbl.rows; track $index) {
                                    <tr>
                                      @for (cell of row; track $index) {
                                        <td class="tc-viz-val">{{ cell }}</td>
                                      }
                                    </tr>
                                  }
                                </tbody>
                              </table>
                            </div>
                          }
                        </div>
                      } @else {
                        <div class="tc-simple-out">
                          @if (run.stdout) {
                            <pre class="tc-simple-pre notranslate" translate="no" dir="ltr" [class.is-wrap]="outputWrap()">{{ run.stdout }}</pre>
                          }
                          @if (run.compileOutput) {
                            <pre class="tc-simple-pre is-err notranslate" translate="no" dir="ltr" [class.is-wrap]="outputWrap()">{{ run.compileOutput }}</pre>
                          }
                          @if (run.stderr) {
                            <pre class="tc-simple-pre is-err notranslate" translate="no" dir="ltr" [class.is-wrap]="outputWrap()">{{ run.stderr }}</pre>
                          }
                          @if (!run.stdout && !run.stderr && !run.compileOutput) {
                            <span class="tc-simple-muted">{{ run.message }}</span>
                          }
                          @if (run.errorLine) {
                            <span class="tc-simple-err-line">{{ tr('lineLabel', 'Line {{line}}', { line: run.errorLine }) }}</span>
                          }
                        </div>
                      }
                    } @else {
                      <div class="tc-empty-stage">
                        <div class="tc-empty-icon-box" aria-hidden="true">
                          <ts-icon name="terminal" [size]="20" />
                        </div>
                        <h3 class="tc-empty-title">{{ tr('outputEmptyTitle', 'Output appears here') }}</h3>
                        <p class="tc-empty-sub">
                          {{ tr('outputEmptySub', 'Press Run to see what your code prints.') }}
                        </p>
                        <button type="button" class="tc-empty-cta" (click)="onRun()">
                          <ts-icon name="play" [size]="13" />
                          <span>{{ tr('runCode', 'Run code') }}</span>
                        </button>
                      </div>
                    }
                  </div>
                </div>

                @if (problems().length > 0) {
                  <div class="tc-problems-dock" role="region" [attr.aria-label]="tr('problems', 'Problems')">
                    <div class="tc-problems-head">
                      <span class="tc-problems-title">{{ tr('problems', 'Problems') }}</span>
                      <span class="tc-metric-pill">{{ problems().length }}</span>
                    </div>
                    <ul class="tc-problems-list">
                      @for (p of problems(); track $index) {
                        <li>
                          <button
                            type="button"
                            class="tc-problem-row"
                            [class.is-warning]="p.severity === 'warning'"
                            (click)="jumpToProblem(p)"
                          >
                            <span class="tc-problem-dot" aria-hidden="true"></span>
                            <span class="tc-problem-loc">{{ p.file }}:{{ p.line }}</span>
                            <span class="tc-problem-msg">{{ p.message }}</span>
                          </button>
                        </li>
                      }
                    </ul>
                  </div>
                }

                <!-- Show animated stdin dock automatically only when code reads input or hits EOFError -->
                @if (stdinDisclosure.rendered()) {
                  <div class="tc-stdin-dock" [class.is-closing]="stdinDisclosure.closing()" role="region" aria-label="Program input">
                    <div class="tc-stdin-dock-head">
                      <div class="tc-stdin-title-row">
                        <span class="tc-stdin-indicator" aria-hidden="true"></span>
                        <label for="tc-stdin-textarea" class="tc-stdin-label">{{ tr('waitingForInput', 'Program is waiting for input') }}</label>
                      </div>
                      <div class="tc-stdin-head-actions">
                        <button
                          type="button"
                          class="tc-stdin-clear"
                          [disabled]="!state.stdin()"
                          (click)="onClearStdin()"
                          [attr.aria-label]="tr('clear', 'Clear')"
                          [tsTooltip]="tr('clear', 'Clear')"
                          tooltipPosition="top"
                        >{{ tr('clear', 'Clear') }}</button>
                        <button
                          type="button"
                          class="tc-stdin-send"
                          [disabled]="state.isRunning()"
                          (click)="onSendStdin()"
                          [attr.aria-label]="tr('send', 'Send')"
                          [tsTooltip]="tr('sendTooltip', 'Send input and run (Ctrl/Cmd+Enter)')"
                          tooltipPosition="top"
                        >
                          <ts-icon name="send" [size]="12" />
                          <span>{{ tr('send', 'Send') }}</span>
                        </button>
                        <button
                          type="button"
                          class="tc-stdin-close"
                          (click)="onCloseStdin()"
                          [attr.aria-label]="tr('hideInput', 'Hide input panel')"
                          [tsTooltip]="tr('hideInput', 'Hide input panel')"
                          tooltipPosition="left"
                        >
                          <ts-icon name="x" [size]="13" />
                        </button>
                      </div>
                    </div>
                    <textarea
                      #stdinTextarea
                      id="tc-stdin-textarea"
                      class="tc-stdin-input"
                      rows="3"
                      [placeholder]="tr('stdinPlaceholder', 'Type input here (press Ctrl/Cmd+Enter to send)...')"
                      [value]="state.stdin()"
                      (input)="onStdinInput($any($event.target).value)"
                      (keydown)="onStdinKeyDown($event)"
                    ></textarea>
                  </div>
                }
              } @else if (outputTab() === 'shell') {
                <div class="tc-shell-live">
                  <div class="tc-shell-bar">
                    <span class="tc-shell-status">
                      <span
                        class="tc-ws-dot"
                        [class.is-connected]="shellRunning() || shellWaitingInput()"
                        aria-hidden="true"
                      ></span>
                      <span>{{ shellStatusLabel() }}</span>
                    </span>
                    <div class="tc-shell-actions">
                      @if (shellRunning() || shellWaitingInput()) {
                        <button
                          type="button"
                          class="tc-shell-btn tc-shell-btn-stop"
                          (click)="interruptShell()"
                          aria-label="Stop running terminal program"
                          tsTooltip="Stop (Ctrl+C)"
                          tooltipPosition="bottom"
                        >
                          <ts-icon name="square" [size]="11" />
                          <span>{{ tr('stop', 'Stop') }}</span>
                        </button>
                      } @else {
                        <button
                          type="button"
                          class="tc-shell-btn"
                          (click)="runInShell()"
                          [attr.aria-label]="tr('runInTerminal', 'Run in terminal')"
                          [tsTooltip]="tr('runInTerminal', 'Run in terminal')"
                          tooltipPosition="bottom"
                        >
                          <ts-icon name="play" [size]="11" />
                          <span>{{ tr('run', 'Run') }}</span>
                        </button>
                      }
                      <button
                        type="button"
                        class="tc-stream-copy"
                        (click)="clearShell()"
                        [attr.aria-label]="tr('clearTerminal', 'Clear terminal')"
                        [tsTooltip]="tr('clearTerminal', 'Clear terminal (Ctrl+L)')"
                        tooltipPosition="left"
                      >{{ tr('clear', 'Clear') }}</button>
                    </div>
                  </div>
                  <tc-shell-terminal
                    #shellTerminal
                    class="notranslate"
                    translate="no"
                    dir="ltr"
                    [theme]="effectiveTheme()"
                    (ready)="onShellTerminalReady()"
                    (lineSubmit)="onShellLineSubmit($event)"
                    (interrupt)="interruptShell()"
                  />
                </div>
              } @else {
                <div class="tc-output-console tc-dbg-pane">
                  @if (traceLoading()) {
                    <div class="tc-empty-stage">
                      <span class="tc-spinner tc-dbg-spinner" aria-hidden="true"></span>
                      <p class="tc-empty-sub tc-shiny-text">{{ tr('tracing', 'Tracing your code step by step…') }}</p>
                    </div>
                  } @else if (activeTrace(); as trace) {
                    @if (trace.steps.length === 0) {
                      <div class="tc-empty-stage">
                        <div class="tc-empty-icon-box" aria-hidden="true">
                          <ts-icon name="bug" [size]="20" />
                        </div>
                        <h3 class="tc-empty-title">
                          {{ trace.source === 'unsupported' ? tr('debugPythonOnly', 'Debug available for Python') : tr('noSteps', 'No steps recorded') }}
                        </h3>
                        <p class="tc-empty-sub">
                          {{ trace.error || trace.note || tr('debugEmptyNote', 'Add code and start debugging to inspect variables and the call stack line by line.') }}
                        </p>
                        @if (activeLanguageId() === 'python') {
                          <button type="button" class="tc-empty-cta" (click)="openDebugTab()">
                            <ts-icon name="rotate-ccw" [size]="13" />
                            <span>{{ tr('tryAgain', 'Try again') }}</span>
                          </button>
                        }
                      </div>
                    } @else {
                      <div class="tc-dbg-header">
                        <div class="tc-dbg-controls" role="toolbar" aria-label="Debugger controls">
                          <div class="tc-dbg-btns">
                            <button
                              type="button"
                              class="tc-icon-btn"
                              (click)="restartTrace()"
                              [disabled]="traceIndex() <= 0"
                              [tsTooltip]="tr('restartTrace', 'Restart (first step)')"
                              tooltipPosition="bottom"
                              [attr.aria-label]="tr('restartTrace', 'Restart (first step)')"
                            >
                              <ts-icon name="skip-back" [size]="14" />
                            </button>
                            <button
                              type="button"
                              class="tc-icon-btn"
                              (click)="stepTrace(-1)"
                              [disabled]="traceIndex() <= 0"
                              [tsTooltip]="tr('stepBack', 'Step back')"
                              tooltipPosition="bottom"
                              [attr.aria-label]="tr('stepBack', 'Step back')"
                            >
                              <ts-icon name="step-back" [size]="14" />
                            </button>
                            <button
                              type="button"
                              class="tc-btn tc-dbg-play-btn"
                              (click)="toggleTracePlay()"
                              [tsTooltip]="tracePlaying() ? tr('pauseTooltip', 'Pause stepping') : tr('playTooltip', 'Play step by step')"
                              tooltipPosition="bottom"
                              [attr.aria-label]="tracePlaying() ? tr('pause', 'Pause') : tr('play', 'Play')"
                            >
                              <ts-icon [name]="tracePlaying() ? 'pause' : 'play'" [size]="13" />
                              <span>{{ tracePlaying() ? tr('pause', 'Pause') : tr('play', 'Play') }}</span>
                            </button>
                            <button
                              type="button"
                              class="tc-icon-btn"
                              (click)="stepTrace(1)"
                              [disabled]="traceIndex() >= trace.steps.length - 1"
                              [tsTooltip]="tr('stepForward', 'Step forward')"
                              tooltipPosition="bottom"
                              [attr.aria-label]="tr('stepForward', 'Step forward')"
                            >
                              <ts-icon name="step-forward" [size]="14" />
                            </button>
                            <button
                              type="button"
                              class="tc-icon-btn"
                              (click)="continueTrace()"
                              [disabled]="traceIndex() >= trace.steps.length - 1"
                              [tsTooltip]="tr('continueBp', 'Continue to next breakpoint')"
                              tooltipPosition="bottom"
                              [attr.aria-label]="tr('continueBp', 'Continue to next breakpoint')"
                            >
                              <ts-icon name="skip-forward" [size]="14" />
                            </button>
                            <button
                              type="button"
                              class="tc-icon-btn"
                              (click)="openDebugTab()"
                              [tsTooltip]="tr('rerunTrace', 'Re-run debugger trace')"
                              tooltipPosition="bottom"
                              [attr.aria-label]="tr('rerunTrace', 'Re-run debugger trace')"
                            >
                              <ts-icon name="rotate-ccw" [size]="13" />
                            </button>
                            @if (activeBreakpoints().length > 0) {
                              <button
                                type="button"
                                class="tc-icon-btn tc-dbg-clear-bp"
                                (click)="clearBreakpoints()"
                                [tsTooltip]="tr('clearBreakpoints', 'Clear all breakpoints')"
                                tooltipPosition="bottom"
                                [attr.aria-label]="tr('clearBreakpoints', 'Clear all breakpoints')"
                              >
                                <ts-icon name="trash-2" [size]="13" />
                              </button>
                            }
                          </div>

                          <div class="tc-dbg-speed" role="group" aria-label="Playback speed">
                            @for (spd of traceSpeedOptions; track spd) {
                              <button
                                type="button"
                                class="tc-dbg-speed-btn"
                                [class.is-active]="traceSpeed() === spd"
                                [attr.aria-pressed]="traceSpeed() === spd"
                                (click)="setTraceSpeed(spd)"
                                [tsTooltip]="spd + 'x'"
                                tooltipPosition="bottom"
                              >{{ spd }}x</button>
                            }
                          </div>
                        </div>

                        <div class="tc-dbg-meta">
                          <span class="tc-metric-pill tc-dbg-step-pill">
                            {{ tr('stepOf', 'Step {{current}} of {{total}} · Line {{line}}', { current: traceIndex() + 1, total: trace.steps.length, line: currentTraceStep()?.line ?? 1 }) }}
                          </span>
                          <span
                            class="tc-dbg-bp-info"
                            [tsTooltip]="tr('bpHint', 'Click next to a line number to pause there.')"
                            tooltipPosition="bottom"
                          >
                            <span
                              class="tc-dbg-bp-dot"
                              [class.is-active]="activeBreakpoints().length > 0"
                              aria-hidden="true"
                            ></span>
                            @if (activeBreakpoints().length === 0) {
                              <span>{{ tr('noBreakpoints', 'No breakpoints set · Click next to a line number to pause there.') }}</span>
                            } @else {
                              <span>{{ tr(activeBreakpoints().length === 1 ? 'bpOne' : 'bpOther', activeBreakpoints().length === 1 ? '{{count}} breakpoint' : '{{count}} breakpoints', { count: activeBreakpoints().length }) }}</span>
                            }
                          </span>
                        </div>

                        <div class="tc-dbg-slider-wrap">
                          <input
                            type="range"
                            class="tc-dbg-slider"
                            [min]="0"
                            [max]="trace.steps.length > 1 ? trace.steps.length - 1 : 1"
                            [disabled]="trace.steps.length <= 1"
                            [value]="traceIndex()"
                            [style.--tc-progress]="traceProgressPct() + '%'"
                            (input)="setTraceStep(+$any($event.target).value)"
                            aria-label="Debug execution step"
                          />
                        </div>
                      </div>

                      @if (trace.error) {
                        <div class="tc-dbg-error-bar" role="alert">
                          <ts-icon name="alert-circle" [size]="14" />
                          <span>{{ trace.error }}</span>
                        </div>
                      }

                      <div class="tc-term-card tc-dbg-card">
                        <div class="tc-term-head">
                          <span class="tc-term-cmd">{{ tr('output', 'Output') }}</span>
                          @if (debugAutoScrollPaused()) {
                            <button
                              type="button"
                              class="tc-dbg-resume-scroll"
                              (click)="resumeDebugOutputScroll()"
                              [tsTooltip]="tr('latest', 'Latest ↓')"
                              tooltipPosition="left"
                            >{{ tr('latest', 'Latest ↓') }}</button>
                          }
                        </div>
                        <div
                          #dbgOutputBody
                          class="tc-term-body tc-dbg-scroll-body tc-dbg-output-body"
                          (scroll)="onDebugOutputScroll($event)"
                        >
                          @if (traceStdout()) {
                            <pre class="tc-stream-pre notranslate" translate="no" dir="ltr">{{ traceStdout() }}</pre>
                          } @else {
                            <p class="tc-run-info">{{ tr('noOutputYet', 'No output printed yet at this step.') }}</p>
                          }
                        </div>
                      </div>

                      @if (currentTraceStep(); as step) {
                        <div class="tc-term-card tc-dbg-card">
                          <div class="tc-term-head">
                            <span class="tc-term-cmd">{{ tr('variables', 'Variables') }}</span>
                            <span class="tc-metric-pill">{{ step.funcName }} · {{ step.event }}</span>
                          </div>
                          <div #dbgVarsBody class="tc-term-body tc-dbg-scroll-body tc-dbg-vars-body">
                            @if (traceEntries().length === 0) {
                              <p class="tc-run-info">{{ tr('noVarsYet', 'No variables assigned at this step yet.') }}</p>
                            } @else {
                              <table class="tc-viz-table">
                                <thead>
                                  <tr><th>{{ tr('name', 'Name') }}</th><th>{{ tr('value', 'Value') }}</th></tr>
                                </thead>
                                <tbody>
                                  @for (row of traceEntries(); track row.key) {
                                    <tr [class.is-changed]="row.changed" [attr.data-changed]="row.changed ? '1' : null">
                                      <td class="tc-viz-var notranslate" translate="no">
                                        <span>{{ row.key }}</span>
                                        @if (row.changed) {
                                          <span class="tc-dbg-updated-pill">{{ tr('updated', 'updated') }}</span>
                                        }
                                      </td>
                                      <td class="tc-viz-val notranslate" translate="no">{{ row.value }}</td>
                                    </tr>
                                  }
                                </tbody>
                              </table>
                            }
                          </div>
                        </div>

                        <div class="tc-term-card tc-dbg-card">
                          <div class="tc-term-head">
                            <span class="tc-term-cmd">{{ tr('callStack', 'Call stack') }}</span>
                            <span class="tc-metric-pill">{{ tr(traceStackFrames().length === 1 ? 'frameOne' : 'frameOther', traceStackFrames().length === 1 ? '{{count}} frame' : '{{count}} frames', { count: traceStackFrames().length }) }}</span>
                          </div>
                          <div #dbgStackBody class="tc-term-body tc-dbg-scroll-body tc-dbg-stack-body">
                            <ol class="tc-dbg-stack-list">
                              @for (frame of traceStackFrames(); track $index) {
                                <li
                                  class="tc-dbg-stack-item"
                                  [class.is-active]="$index === traceStackFrames().length - 1"
                                >
                                  <span class="tc-dbg-stack-name notranslate" translate="no">{{ frame }}</span>
                                  @if ($index === traceStackFrames().length - 1) {
                                    <span class="tc-dbg-active-pill">{{ tr('active', 'active') }}</span>
                                  }
                                </li>
                              }
                            </ol>
                          </div>
                        </div>
                      }

                      @if (trace.truncated) {
                        <p class="tc-run-info">{{ tr('truncatedNote', 'Showing the first {{count}} steps to keep the debugger responsive.', { count: trace.steps.length }) }}</p>
                      }
                    }
                  } @else {
                    <div class="tc-empty-stage">
                      <div class="tc-empty-icon-box" aria-hidden="true">
                        <ts-icon name="bug" [size]="20" />
                      </div>
                      <h3 class="tc-empty-title">{{ tr('debugEmptyTitle', 'Debug step by step') }}</h3>
                      <p class="tc-empty-sub">
                        {{ tr('debugEmptySub', 'Watch variables, the call stack, and output update line by line. Click next to a line number to pause there.') }}
                      </p>
                      <button type="button" class="tc-empty-cta" (click)="openDebugTab()">
                        <ts-icon name="play" [size]="13" />
                        <span>{{ tr('startDebugging', 'Start debugging') }}</span>
                      </button>
                    </div>
                  }
                </div>
              }
            </div>
          </section>
        </div>
      </div>

      @if (isFileDragOver()) {
        <div class="tc-drop-overlay" aria-hidden="true">
          <div class="tc-drop-box">
            <ts-icon name="upload" [size]="28" />
            <span>{{ tr('dropFiles', 'Drop code files to open as tabs') }}</span>
          </div>
        </div>
      }

      <!-- Fixed bottom-left Expand / Collapse Tool Area button (matches Acklet scroll-to-top style) -->
      <button
        #expandToggleBtn
        type="button"
        class="tc-expand-fab"
        [class.is-expanded]="state.expanded()"
        [attr.aria-label]="state.expanded() ? tr('exitExpanded', 'Exit expanded view') : tr('expandArea', 'Expand tool area (Esc to exit)')"
        [tsTooltip]="state.expanded() ? tr('exitExpandedTooltip', 'Exit expanded view (Esc)') : tr('expandArea', 'Expand tool area (Esc to exit)')"
        tooltipPosition="top"
        [attr.aria-pressed]="state.expanded()"
        (click)="onToggleExpand()"
      >
        <ts-icon [name]="state.expanded() ? 'minimize-2' : 'maximize-2'" [size]="18" />
      </button>

      @if (restoreDisclosure.rendered()) {
        <div
          class="tc-modal-backdrop"
          [class.is-closing]="restoreDisclosure.closing()"
          (click)="closeRestoreDialog()"
        >
          <div
            class="tc-modal-card"
            [class.is-closing]="restoreDisclosure.closing()"
            role="dialog"
            aria-modal="true"
            aria-labelledby="tc-restore-title"
            (click)="$event.stopPropagation()"
          >
            <header class="tc-modal-head">
              <div>
                <h2 id="tc-restore-title" class="tc-modal-title">{{ tr('restoreTitle', 'Restore saved version') }}</h2>
                <p class="tc-modal-sub">{{ tr('restoreSub', 'Auto-saved locally in your browser (last {{count}} snapshots).', { count: maxDraftVersions }) }}</p>
              </div>
              <button
                type="button"
                class="tc-icon-btn"
                (click)="closeRestoreDialog()"
                [attr.aria-label]="tr('close', 'Close')"
                [tsTooltip]="tr('close', 'Close')"
                tooltipPosition="left"
              >
                <ts-icon name="x" [size]="16" />
              </button>
            </header>

            <div class="tc-modal-toolbar">
              <button type="button" class="tc-btn tc-btn-import" (click)="saveManualSnapshot()">
                <ts-icon name="save" [size]="14" />
                <span>{{ tr('saveNow', 'Save snapshot now') }}</span>
              </button>
              @if (draftService.versions().length > 0) {
                <button type="button" class="tc-btn tc-btn-ghost" (click)="clearAllSnapshots()">
                  <ts-icon name="trash-2" [size]="14" />
                  <span>{{ tr('clearHistory', 'Clear history') }}</span>
                </button>
              }
            </div>

            <div class="tc-modal-body">
              @if (draftService.versions().length === 0) {
                <div class="tc-modal-empty">
                  <ts-icon name="history" [size]="22" />
                  <p>{{ tr('restoreEmpty', 'No saved versions yet. Changes auto-save after 2 seconds of inactivity.') }}</p>
                </div>
              } @else {
                <ul class="tc-draft-list" aria-label="Saved code versions">
                  @for (snap of draftService.versions(); track snap.id) {
                    <li class="tc-draft-item">
                      <div class="tc-draft-meta">
                        <div class="tc-draft-title-row">
                          <tc-lang-icon [lang]="snap.languageId" [size]="14" />
                          <span class="tc-draft-name">{{ snap.filename }}</span>
                          @if (snap.label) {
                            <span class="tc-draft-tag">{{ snap.label }}</span>
                          }
                          <span class="tc-draft-count">{{ tr(snap.fileCount === 1 ? 'fileOne' : 'fileOther', snap.fileCount === 1 ? '{{count}} file' : '{{count}} files', { count: snap.fileCount }) }}</span>
                        </div>
                        <span class="tc-draft-time">{{ formatSavedAt(snap.savedAt) }}</span>
                      </div>
                      <div class="tc-draft-actions">
                        <button
                          type="button"
                          class="tc-btn tc-btn-restore"
                          (click)="restoreSnapshot(snap)"
                        >
                          {{ tr('restoreBtn', 'Restore') }}
                        </button>
                        <button
                          type="button"
                          class="tc-icon-btn"
                          (click)="deleteSnapshot(snap.id)"
                          [attr.aria-label]="tr('deleteSnapshot', 'Delete snapshot')"
                          [tsTooltip]="tr('deleteSnapshot', 'Delete snapshot')"
                          tooltipPosition="left"
                        >
                          <ts-icon name="trash-2" [size]="14" />
                        </button>
                      </div>
                    </li>
                  }
                </ul>
              }
            </div>
          </div>
        </div>
      }

      @if (shareDisclosure.rendered()) {
        <div
          class="tc-modal-backdrop"
          [class.is-closing]="shareDisclosure.closing()"
          (click)="closeShareModal()"
        >
          <div
            class="tc-modal-card"
            [class.is-closing]="shareDisclosure.closing()"
            role="dialog"
            aria-modal="true"
            aria-labelledby="tc-share-title"
            (click)="$event.stopPropagation()"
          >
            <header class="tc-modal-head">
              <div>
                <h2 id="tc-share-title" class="tc-modal-title">{{ tr('shareTitle', 'Share snippet') }}</h2>
                <p class="tc-modal-sub">{{ tr('shareSub', 'Creates a read-only link at /c/{code} with fork support.') }}</p>
              </div>
              <button type="button" class="tc-icon-btn" (click)="closeShareModal()" [attr.aria-label]="tr('close', 'Close')" [tsTooltip]="tr('close', 'Close')" tooltipPosition="left">
                <ts-icon name="x" [size]="16" />
              </button>
            </header>
            <div class="tc-modal-body tc-form-stack">
              <div class="tc-share-vis-row" role="group" aria-label="Share link visibility">
                <button
                  type="button"
                  class="tc-share-vis-btn"
                  [class.is-active]="shareIsPublic()"
                  [attr.aria-pressed]="shareIsPublic()"
                  (click)="setShareVisibility(true)"
                >
                  <ts-icon name="globe" [size]="14" />
                  <span>{{ tr('publicLabel', 'Public') }}</span>
                </button>
                <button
                  type="button"
                  class="tc-share-vis-btn"
                  [class.is-active]="!shareIsPublic()"
                  [attr.aria-pressed]="!shareIsPublic()"
                  (click)="setShareVisibility(false)"
                >
                  <ts-icon name="lock" [size]="14" />
                  <span>{{ tr('privateLabel', 'Private') }}</span>
                </button>
              </div>
              <p class="tc-share-vis-note">
                {{ shareIsPublic() ? tr('publicNote', 'Anyone with the link can view and fork this snippet.') : tr('privateNote', 'Private link: only listed in your account when signed in.') }}
              </p>

              @if (shareBusy()) {
                <div class="tc-modal-empty"><span class="tc-inline-spinner"></span><p>{{ tr('generatingShare', 'Generating share link…') }}</p></div>
              } @else if (createdShare(); as sh) {
                <label class="tc-field-label" for="tc-share-url">{{ tr('readOnlyUrl', 'Read-only URL') }}</label>
                <div class="tc-copy-row">
                  <input id="tc-share-url" type="text" class="tc-field-input" [value]="fullShareUrl(sh.shareUrl)" readonly />
                  <button
                    type="button"
                    class="tc-btn tc-btn-restore"
                    (click)="copyShareUrl(sh.shareUrl)"
                  >
                    <ts-icon [name]="shareUrlCopied() ? 'check' : 'copy'" [size]="13" />
                    <span>{{ shareUrlCopied() ? tr('copied', 'Copied!') : tr('copy', 'Copy') }}</span>
                  </button>
                </div>
                <div class="tc-modal-actions">
                  <a class="tc-btn tc-btn-import" [href]="sh.shareUrl" target="_blank" rel="noopener">{{ tr('openPreview', 'Open preview') }}</a>
                </div>
              } @else {
                <p class="tc-run-note">{{ shareError() || tr('shareDefaultNote', 'Share your current open files as a read-only link.') }}</p>
              }
            </div>
          </div>
        </div>
      }

      @if (mySnippetsDisclosure.rendered()) {
        <div
          class="tc-modal-backdrop"
          [class.is-closing]="mySnippetsDisclosure.closing()"
          (click)="closeMySnippetsModal()"
        >
          <div
            class="tc-modal-card"
            [class.is-closing]="mySnippetsDisclosure.closing()"
            role="dialog"
            aria-modal="true"
            aria-labelledby="tc-mysnip-title"
            (click)="$event.stopPropagation()"
          >
            <header class="tc-modal-head">
              <div>
                <h2 id="tc-mysnip-title" class="tc-modal-title">{{ tr('mySnippetsTitle', 'My snippets') }}</h2>
                <p class="tc-modal-sub">{{ tr('mySnippetsSub', 'Saved snippets tied to your signed-in Acklet account.') }}</p>
              </div>
              <button type="button" class="tc-icon-btn" (click)="closeMySnippetsModal()" [attr.aria-label]="tr('close', 'Close')" [tsTooltip]="tr('close', 'Close')" tooltipPosition="left">
                <ts-icon name="x" [size]="16" />
              </button>
            </header>
            <div class="tc-modal-body">
              @if (mySnippetsLoading()) {
                <div class="tc-modal-empty"><span class="tc-inline-spinner"></span><p>{{ tr('loadingSnippets', 'Loading snippets…') }}</p></div>
              } @else if (mySnippetsError(); as err) {
                <div class="tc-modal-empty">
                  <ts-icon name="info" [size]="22" />
                  <p>{{ err }}</p>
                </div>
              } @else if (mySnippets().length === 0) {
                <div class="tc-modal-empty">
                  <ts-icon name="code" [size]="22" />
                  <p>{{ tr('mySnippetsEmpty', 'No saved snippets yet. Click Share to publish one.') }}</p>
                </div>
              } @else {
                <ul class="tc-draft-list">
                  @for (s of mySnippets(); track s.id) {
                    <li class="tc-draft-item">
                      <div class="tc-draft-meta">
                        <div class="tc-draft-title-row">
                          <tc-lang-icon [lang]="s.languageId" [size]="14" />
                          <span class="tc-draft-name">{{ s.title }}</span>
                          <span class="tc-draft-count">{{ tr('views', '{{count}} views', { count: s.viewCount }) }}</span>
                        </div>
                        <span class="tc-draft-time">{{ s.shareUrl }}</span>
                      </div>
                      <div class="tc-draft-actions">
                        <button type="button" class="tc-btn tc-btn-import" (click)="openSnippetInEditor(s)">{{ tr('open', 'Open') }}</button>
                        <button type="button" class="tc-icon-btn" (click)="copyShareUrl(s.shareUrl)" [tsTooltip]="tr('copyLink', 'Copy link')" tooltipPosition="left" [attr.aria-label]="tr('copyLink', 'Copy link')">
                          <ts-icon name="copy" [size]="14" />
                        </button>
                        <button type="button" class="tc-icon-btn" (click)="deleteMySnippet(s.id)" [tsTooltip]="tr('deleteSnippet', 'Delete snippet')" tooltipPosition="left" [attr.aria-label]="tr('deleteSnippet', 'Delete snippet')">
                          <ts-icon name="trash-2" [size]="14" />
                        </button>
                      </div>
                    </li>
                  }
                </ul>
              }
            </div>
          </div>
        </div>
      }

      @if (packagesDisclosure.rendered()) {
        <div
          class="tc-modal-backdrop"
          [class.is-closing]="packagesDisclosure.closing()"
          (click)="closePackagesModal()"
        >
          <div
            class="tc-modal-card"
            [class.is-closing]="packagesDisclosure.closing()"
            role="dialog"
            aria-modal="true"
            aria-labelledby="tc-pkg-title"
            (click)="$event.stopPropagation()"
          >
            <header class="tc-modal-head">
              <div>
                <h2 id="tc-pkg-title" class="tc-modal-title">{{ tr('packagesTitle', 'Packages — {{lang}}', { lang: activeLanguage().name }) }}</h2>
                <p class="tc-modal-sub">{{ tr('packagesSub', 'Approved whitelisted libraries available inside the sandbox.') }}</p>
              </div>
              <button type="button" class="tc-icon-btn" (click)="closePackagesModal()" [attr.aria-label]="tr('close', 'Close')" [tsTooltip]="tr('close', 'Close')" tooltipPosition="left">
                <ts-icon name="x" [size]="16" />
              </button>
            </header>
            <div class="tc-modal-toolbar tc-pkg-toolbar">
              <div class="tc-pkg-add-row">
                <input
                  type="text"
                  class="tc-field-input tc-pkg-single-input"
                  [placeholder]="tr('pkgFilterPlaceholder', 'Filter or add package by name (e.g. gson, numpy)...')"
                  [value]="packageQuery()"
                  (input)="onPackageInput($any($event.target).value)"
                  (keydown.enter)="checkAndImportPackage()"
                  [attr.aria-label]="tr('pkgFilterPlaceholder', 'Filter or add package by name')"
                />
                <button type="button" class="tc-btn tc-btn-import" (click)="checkAndImportPackage()">{{ tr('add', 'Add') }}</button>
              </div>
              @if (packageImportStatus(); as status) {
                <div class="tc-pkg-status" [class.is-warn]="!status.approved">
                  <span>{{ status.message }}</span>
                  @if (!status.approved) {
                    <button type="button" class="tc-stdin-clear" (click)="requestUnapprovedPackage(status.name)">
                      {{ tr('requestPackage', 'Request package') }}
                    </button>
                  }
                </div>
              }
            </div>
            <div class="tc-modal-body">
              @if (packagesLoading()) {
                <div class="tc-modal-empty"><span class="tc-inline-spinner"></span><p>{{ tr('loadingCatalog', 'Loading catalog…') }}</p></div>
              } @else if (manifestPackages().length === 0) {
                <div class="tc-modal-empty">
                  <ts-icon name="boxes" [size]="22" />
                  <p>{{ tr('pkgNone', '{{lang}} does not use extra sandbox packages.', { lang: activeLanguage().name }) }}</p>
                </div>
              } @else if (filteredManifestPackages().length === 0) {
                <div class="tc-modal-empty">
                  <ts-icon name="boxes" [size]="22" />
                  <p>{{ tr('pkgNoMatch', 'No approved packages match this filter for {{lang}}.', { lang: activeLanguage().name }) }}</p>
                </div>
              } @else {
                <ul class="tc-draft-list">
                  @for (pkg of filteredManifestPackages(); track pkg.name) {
                    <li class="tc-draft-item">
                      <div class="tc-draft-meta">
                        <div class="tc-draft-title-row">
                          <span class="tc-draft-name">{{ pkg.name }}</span>
                          <span class="tc-draft-tag">v{{ pkg.version }}</span>
                        </div>
                        <span class="tc-draft-time">{{ pkg.description }}</span>
                      </div>
                      <button
                        type="button"
                        class="tc-btn"
                        [class.tc-btn-restore]="!isPackageInstalled(pkg.name)"
                        [class.tc-btn-ghost]="isPackageInstalled(pkg.name)"
                        (click)="toggleApprovedPackage(pkg)"
                      >
                        {{ isPackageInstalled(pkg.name) ? tr('disable', 'Disable') : tr('enable', 'Enable') }}
                      </button>
                    </li>
                  }
                </ul>
              }
            </div>
          </div>
        </div>
      }

      @if (contactModalOpen()) {
        <div class="tc-modal-backdrop" (click)="contactModalOpen.set(false)">
          <div class="tc-modal-card" role="dialog" aria-modal="true" aria-labelledby="tc-contact-title" (click)="$event.stopPropagation()">
            <header class="tc-modal-head">
              <div>
                <h2 id="tc-contact-title" class="tc-modal-title">{{ tr('contactTitle', 'Contact us') }}</h2>
                <p class="tc-modal-sub">{{ tr('contactSub', 'Report a bug or request a language/package for Online Compiler.') }}</p>
              </div>
              <button type="button" class="tc-icon-btn" (click)="contactModalOpen.set(false)" [attr.aria-label]="tr('close', 'Close')" [tsTooltip]="tr('close', 'Close')" tooltipPosition="left">
                <ts-icon name="x" [size]="16" />
              </button>
            </header>
            <form class="tc-modal-body tc-form-stack" (submit)="submitContact($event)">
              <div>
                <label class="tc-field-label" for="tc-ct-name">{{ tr('name', 'Name') }}</label>
                <input id="tc-ct-name" type="text" class="tc-field-input" required [value]="contactName()" (input)="contactName.set($any($event.target).value)" [placeholder]="tr('namePlaceholder', 'Your name')" />
              </div>
              <div>
                <label class="tc-field-label" for="tc-ct-email">{{ tr('email', 'Email') }}</label>
                <input id="tc-ct-email" type="email" class="tc-field-input" required [value]="contactEmail()" (input)="contactEmail.set($any($event.target).value)" [placeholder]="tr('emailPlaceholder', 'you@example.com')" />
              </div>
              <div>
                <label class="tc-field-label" for="tc-ct-subject">{{ tr('subject', 'Subject') }}</label>
                <input id="tc-ct-subject" type="text" class="tc-field-input" required [value]="contactSubject()" (input)="contactSubject.set($any($event.target).value)" [placeholder]="tr('subjectPlaceholder', 'e.g. Request package or bug report')" />
              </div>
              <div>
                <label class="tc-field-label" for="tc-ct-msg">{{ tr('message', 'Message') }}</label>
                <textarea id="tc-ct-msg" rows="4" class="tc-field-input" required [value]="contactMessage()" (input)="contactMessage.set($any($event.target).value)" [placeholder]="tr('messagePlaceholder', 'Tell us what happened or what you need...')"></textarea>
              </div>
              @if (contactError(); as err) {
                <p class="tc-form-err">{{ err }}</p>
              }
              <div class="tc-modal-actions">
                <button type="button" class="tc-btn tc-btn-ghost" (click)="contactModalOpen.set(false)">{{ tr('cancel', 'Cancel') }}</button>
                <button type="submit" class="tc-btn tc-btn-restore" [disabled]="contactSending()">
                  {{ contactSending() ? tr('sending', 'Sending…') : tr('sendMessage', 'Send message') }}
                </button>
              </div>
            </form>
          </div>
        </div>
      }

      @if (langPickerDisclosure.rendered()) {
        <tc-language-picker-modal
          [activeLanguageId]="activeLanguageId()"
          [closing]="langPickerDisclosure.closing()"
          (selectLanguage)="onPickerLanguageSelected($event)"
          (close)="closeLanguagePicker()"
        />
      }

      @if (pendingLanguageSwitch(); as pendingLang) {
        <div class="tc-modal-backdrop" (click)="pendingLanguageSwitch.set(null)">
          <div class="tc-modal-card tc-confirm-card" role="dialog" aria-modal="true" aria-labelledby="tc-lang-confirm-title" (click)="$event.stopPropagation()">
            <header class="tc-modal-head">
              <div>
                <h2 id="tc-lang-confirm-title" class="tc-modal-title">{{ tr('switchTitle', 'Switch to {{lang}}', { lang: pendingLang.name }) }}</h2>
                <p class="tc-modal-sub">{{ tr('switchSub', 'Create a new file for {{lang}}, or replace this file?', { lang: pendingLang.name }) }}</p>
              </div>
              <button type="button" class="tc-icon-btn" (click)="pendingLanguageSwitch.set(null)" [attr.aria-label]="tr('cancel', 'Cancel')">
                <ts-icon name="x" [size]="16" />
              </button>
            </header>
            <div class="tc-modal-actions">
              <button type="button" class="tc-btn tc-btn-ghost" (click)="pendingLanguageSwitch.set(null)">{{ tr('cancel', 'Cancel') }}</button>
              <button type="button" class="tc-btn tc-btn-ghost" (click)="confirmReplaceWithLanguage(pendingLang)">{{ tr('replaceFile', 'Replace file') }}</button>
              <button type="button" class="tc-btn tc-btn-restore" (click)="confirmNewFileForLanguage(pendingLang)">{{ tr('newFile', 'New file') }}</button>
            </div>
          </div>
        </div>
      }

      @if (pendingDeleteFile(); as pendingDel) {
        <div class="tc-modal-backdrop" (click)="pendingDeleteFile.set(null)">
          <div class="tc-modal-card tc-confirm-card" role="dialog" aria-modal="true" aria-labelledby="tc-del-confirm-title" (click)="$event.stopPropagation()">
            <header class="tc-modal-head">
              <div>
                <h2 id="tc-del-confirm-title" class="tc-modal-title">{{ tr('deleteTitle', 'Delete {{name}}?', { name: pendingDel.filename }) }}</h2>
                <p class="tc-modal-sub">{{ tr('deleteSub', 'This file has unsaved changes that will be lost.') }}</p>
              </div>
              <button type="button" class="tc-icon-btn" (click)="pendingDeleteFile.set(null)" [attr.aria-label]="tr('cancel', 'Cancel')">
                <ts-icon name="x" [size]="16" />
              </button>
            </header>
            <div class="tc-modal-actions">
              <button type="button" class="tc-btn tc-btn-ghost" (click)="pendingDeleteFile.set(null)">{{ tr('cancel', 'Cancel') }}</button>
              <button type="button" class="tc-btn tc-btn-cancel" (click)="confirmDeleteFile(pendingDel.id)">{{ tr('delete', 'Delete') }}</button>
            </div>
          </div>
        </div>
      }

      @if (notice(); as msg) {
        <div class="tc-notice" role="status" aria-live="polite">
          <span>{{ msg }}</span>
          <button type="button" class="tc-notice-close" (click)="notice.set(null)" [attr.aria-label]="tr('dismiss', 'Dismiss message')">
            <ts-icon name="x" [size]="13" />
          </button>
        </div>
      }
    </div>
  `,
  styles: [`
    :host {
      display: flex;
      flex-direction: column;
      flex: 1 1 0%;
      width: 100%;
      height: 100%;
      min-height: 0;
      overflow: hidden;
    }

    .tc-shell {
      position: relative;
      display: flex;
      flex-direction: column;
      width: 100%;
      height: 100dvh;
      min-height: 0;
      overflow: hidden;
      background: var(--tc-bg-chrome);
      color: var(--tc-text);
      font-family: var(--ts-font-sans);
    }

    .tc-shell,
    .tc-shell * {
      scrollbar-width: none !important;
      -ms-overflow-style: none !important;
    }

    .tc-shell::-webkit-scrollbar,
    .tc-shell *::-webkit-scrollbar {
      display: none !important;
      width: 0 !important;
      height: 0 !important;
    }

    .tc-shell.is-embedded {
      height: 100%;
      max-height: 100%;
      transition: height 450ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    .tc-shell.is-expanded {
      height: 100vh;
      height: 100dvh;
      max-height: 100dvh;
    }

    .tc-sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      padding: 0;
      margin: -1px;
      overflow: hidden;
      clip: rect(0, 0, 0, 0);
      white-space: nowrap;
      border: 0;
    }

    /* Bottom-left Expand / Collapse floating button matching .ts-goto-tool-btn (below overlays/modals) */
    .tc-expand-fab {
      position: fixed;
      left: max(8px, env(safe-area-inset-left));
      bottom: max(12px, env(safe-area-inset-bottom));
      z-index: 30;
      width: 40px;
      height: 40px;
      border-radius: 9999px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border: 1px solid var(--tc-border-strong);
      background: var(--tc-bg-panel);
      box-shadow: var(--ts-shadow, 0 4px 14px rgba(0, 0, 0, 0.14)), 0 4px 14px rgba(0, 0, 0, 0.12);
      color: var(--tc-text);
      cursor: pointer;
      transition: transform 420ms cubic-bezier(0.22, 1, 0.36, 1),
                  box-shadow 260ms cubic-bezier(0.22, 1, 0.36, 1),
                  border-color 260ms ease,
                  color 260ms ease,
                  background 260ms ease;
    }

    .tc-expand-fab ts-icon {
      display: inline-flex;
      transition: transform 450ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    .tc-expand-fab.is-expanded ts-icon {
      transform: rotate(90deg);
    }

    .tc-expand-fab:hover {
      transform: translateY(-2px) scale(1.06);
      color: var(--tc-accent);
      border-color: var(--tc-accent);
      box-shadow: 0 8px 22px color-mix(in srgb, var(--tc-accent) 28%, transparent);
    }

    .tc-expand-fab:active {
      transform: translateY(0) scale(0.95);
    }

    .tc-expand-fab:focus-visible {
      outline: 2px solid var(--tc-accent);
      outline-offset: 2px;
    }

    .tc-expand-fab.is-expanded {
      color: var(--tc-accent);
      border-color: color-mix(in srgb, var(--tc-accent) 55%, var(--tc-border-strong));
    }

    @media (prefers-reduced-motion: reduce) {
      .tc-shell.is-embedded,
      .tc-expand-fab {
        transition: none !important;
      }
    }

    .tc-hidden-input {
      display: none;
    }

    .tc-header {
      height: var(--tc-header-h);
      flex-shrink: 0;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 0 14px;
      background: var(--tc-bg-chrome);
      border-bottom: 1px solid var(--tc-border);
    }

    .tc-header-brand {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }

    .tc-app-name {
      font-size: 15px;
      font-weight: 700;
      letter-spacing: -0.015em;
      white-space: nowrap;
      color: var(--tc-text);
    }

    .tc-lang-pill {
      display: inline-flex;
      align-items: center;
      padding: 2px 9px;
      border-radius: 999px;
      font-size: 11.5px;
      font-weight: 600;
      background: var(--tc-bg-subtle);
      color: var(--tc-text-muted);
      border: 1px solid var(--tc-border);
      white-space: nowrap;
    }

    .tc-header-actions {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }

    .tc-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      height: 30px;
      padding: 0 11px;
      border-radius: 7px;
      border: 1px solid transparent;
      font-family: inherit;
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
      transition: background 120ms ease, color 120ms ease, border-color 120ms ease, filter 120ms ease;
    }

    .tc-btn-ghost {
      background: transparent;
      border-color: var(--tc-border);
      color: var(--tc-text);
    }

    .tc-btn-ghost:hover {
      background: var(--tc-bg-hover);
      border-color: var(--tc-border-strong);
    }

    /* Highlighted Import CTA */
    .tc-btn-import {
      background: var(--tc-accent-soft);
      border-color: color-mix(in srgb, var(--tc-accent) 48%, transparent);
      color: var(--tc-accent);
    }

    .tc-btn-import:hover {
      background: color-mix(in srgb, var(--tc-accent) 22%, transparent);
      border-color: var(--tc-accent);
    }

    .tc-btn-run {
      background: var(--tc-run-bg);
      color: var(--tc-run-ink);
    }

    .tc-btn-run:hover:not(:disabled) {
      background: var(--tc-run-hover);
    }

    .tc-btn-run:disabled {
      opacity: 0.52;
      cursor: not-allowed;
    }

    .tc-limit-banner {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 6px 12px;
      font-size: 12px;
      line-height: 1.4;
      border-bottom: 1px solid var(--tc-border);
      flex-shrink: 0;
    }

    .tc-limit-banner.is-warning {
      background: rgba(245, 158, 11, 0.14);
      color: var(--tc-text);
      border-bottom-color: rgba(245, 158, 11, 0.38);
    }

    .tc-limit-banner.is-storage {
      background: rgba(59, 130, 246, 0.12);
      color: var(--tc-text);
      border-bottom-color: rgba(59, 130, 246, 0.32);
    }

    .tc-limit-banner-text {
      flex: 1 1 auto;
      min-width: 0;
    }

    .tc-limit-banner-close {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 22px;
      height: 22px;
      border: none;
      border-radius: 5px;
      background: transparent;
      color: var(--tc-text-muted);
      cursor: pointer;
      flex-shrink: 0;
    }

    .tc-limit-banner-close:hover {
      background: var(--tc-bg-panel);
      color: var(--tc-text);
    }

    .tc-btn-cancel {
      background: color-mix(in srgb, #dc2626 16%, transparent);
      border-color: color-mix(in srgb, #dc2626 52%, transparent);
      color: #dc2626;
    }

    [data-theme="dark"] .tc-btn-cancel {
      color: #f87171;
      background: color-mix(in srgb, #ef4444 18%, transparent);
      border-color: color-mix(in srgb, #ef4444 48%, transparent);
    }

    .tc-inline-spinner {
      width: 13px;
      height: 13px;
      border-radius: 50%;
      border: 2px solid currentColor;
      border-right-color: transparent;
      animation: tcBtnSpin 0.75s linear infinite;
    }

    .tc-inline-spinner.is-sm {
      width: 10px;
      height: 10px;
      border-width: 1.5px;
    }

    @keyframes tcBtnSpin {
      to { transform: rotate(360deg); }
    }

    .tc-icon-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 30px;
      height: 30px;
      border-radius: 7px;
      border: 1px solid transparent;
      background: transparent;
      color: var(--tc-text-muted);
      cursor: pointer;
      transition: background 120ms ease, color 120ms ease;
    }

    .tc-icon-btn:hover {
      background: var(--tc-bg-hover);
      color: var(--tc-text);
    }

    .tc-body {
      display: flex;
      flex: 1 1 0%;
      min-height: 0;
      min-width: 0;
      overflow: hidden;
    }

    /* Left Language Rail */
    .tc-rail {
      width: var(--tc-rail-w);
      flex-shrink: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
      padding: 8px 0 60px;
      background: var(--tc-bg-chrome);
      border-right: 1px solid var(--tc-border);
      overflow-y: auto;
      scrollbar-width: none;
    }

    .tc-rail::-webkit-scrollbar {
      display: none;
    }

    .tc-rail-btn {
      position: relative;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 38px;
      height: 38px;
      border-radius: 9px;
      border: 1px solid transparent;
      background: transparent;
      cursor: pointer;
      transition: background 120ms ease, border-color 120ms ease, transform 120ms ease, opacity 120ms ease;
    }

    .tc-rail-btn:hover {
      background: var(--tc-bg-hover);
      transform: translateY(-1px);
    }

    .tc-rail-btn.is-active {
      background: var(--tc-accent-soft);
      border-color: var(--tc-accent);
    }

    .tc-rail-btn.is-soon {
      opacity: 0.48;
    }

    .tc-rail-btn.is-soon:hover {
      opacity: 0.78;
    }

    .tc-rail-sep {
      width: 24px;
      height: 1px;
      background: var(--tc-border);
      margin: 2px 0;
      flex-shrink: 0;
    }

    .tc-activity-btn {
      color: var(--tc-text-muted);
    }

    .tc-activity-btn.is-active {
      color: var(--tc-accent);
    }

    .tc-explorer-wrap {
      width: var(--explorer-w, 220px);
      flex: 0 0 var(--explorer-w, 220px);
      min-width: 0;
      min-height: 0;
      display: flex;
      border-right: 1px solid var(--tc-border);
      background: var(--tc-bg-chrome);
      overflow: hidden;
      opacity: 1;
      transform: translateX(0);
      transition:
        width 220ms cubic-bezier(0.22, 1, 0.36, 1),
        flex-basis 220ms cubic-bezier(0.22, 1, 0.36, 1),
        opacity 180ms ease,
        transform 220ms cubic-bezier(0.22, 1, 0.36, 1),
        border-color 180ms ease;
    }

    .tc-explorer-wrap.is-collapsed {
      width: 0 !important;
      flex: 0 0 0 !important;
      opacity: 0;
      transform: translateX(-10px);
      border-right-color: transparent;
      pointer-events: none;
    }

    @media (prefers-reduced-motion: reduce) {
      .tc-explorer-wrap {
        transition-duration: 60ms;
      }
    }

    .tc-exp-divider {
      width: 5px;
      margin-left: -2px;
      margin-right: -3px;
      flex: 0 0 5px;
      cursor: col-resize;
      z-index: 6;
      background: transparent;
      transition: background 120ms ease;
    }

    .tc-exp-divider:hover,
    .tc-exp-divider:focus-visible {
      background: var(--tc-accent);
      outline: none;
    }

    .tc-exp-backdrop {
      display: none;
    }

    .tc-editor-pane {
      flex: 0 0 var(--split-basis, 56%);
      transition: flex-basis 260ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    .tc-editor-pane.is-full-width {
      flex: 1 1 100%;
    }

    .tc-output-pane {
      flex: 1 1 0%;
      max-width: 100%;
      opacity: 1;
      transform: translateX(0);
      transition:
        flex-grow 260ms cubic-bezier(0.22, 1, 0.36, 1),
        max-width 260ms cubic-bezier(0.22, 1, 0.36, 1),
        opacity 200ms ease,
        transform 260ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    .tc-output-pane.is-collapsed {
      flex: 0 0 0%;
      max-width: 0;
      opacity: 0;
      transform: translateX(18px);
      pointer-events: none;
      border-left: none;
    }

    @media (prefers-reduced-motion: reduce) {
      .tc-editor-pane,
      .tc-output-pane {
        transition-duration: 1ms;
      }
    }

    .tc-mobile-exp-btn {
      display: none;
    }

    .tc-lang-picker-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      height: 30px;
      padding: 0 9px;
      border-radius: 7px;
      border: 1px solid var(--tc-border-strong);
      background: var(--tc-bg-panel);
      color: var(--tc-text);
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }

    .tc-lang-picker-btn:hover {
      border-color: var(--tc-accent);
      background: var(--tc-accent-soft);
    }

    .tc-confirm-card {
      width: min(440px, 100%);
    }

    .tc-soon-dot {
      position: absolute;
      top: 5px;
      right: 5px;
      width: 5px;
      height: 5px;
      border-radius: 50%;
      background: var(--tc-text-muted);
    }

    /* Split Workspace */
    .tc-split {
      display: flex;
      flex: 1 1 0%;
      min-width: 0;
      min-height: 0;
      overflow: hidden;
    }

    .tc-split.is-dragging {
      cursor: col-resize;
      user-select: none;
    }

    .tc-pane {
      display: flex;
      flex-direction: column;
      min-width: 0;
      min-height: 0;
      overflow: hidden;
      background: var(--tc-bg-panel);
    }

    .tc-editor-pane {
      flex: 0 0 var(--split-basis, 56%);
    }

    .tc-output-pane {
      flex: 1 1 0%;
    }

    .tc-pane-toolbar {
      height: var(--tc-toolbar-h);
      flex-shrink: 0;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 0 10px 0 6px;
      background: var(--tc-bg-chrome);
      border-bottom: 1px solid var(--tc-border);
    }

    /* Multi-file Tab Strip */
    .tc-file-tabs {
      display: flex;
      align-items: center;
      gap: 4px;
      flex: 1 1 0%;
      min-width: 0;
      overflow-x: auto;
      scrollbar-width: none;
      padding: 2px 0;
    }

    .tc-file-tabs::-webkit-scrollbar {
      display: none;
    }

    .tc-file-tab {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      height: 30px;
      padding: 0 8px 0 9px;
      border-radius: 7px;
      border: 1px solid transparent;
      background: transparent;
      color: var(--tc-text-muted);
      cursor: pointer;
      white-space: nowrap;
      flex-shrink: 0;
      transition: background 120ms ease, color 120ms ease, border-color 120ms ease;
    }

    .tc-file-tab:hover {
      background: var(--tc-bg-hover);
      color: var(--tc-text);
    }

    .tc-file-tab.is-active {
      background: var(--tc-bg-panel);
      border-color: var(--tc-border-strong);
      color: var(--tc-text);
      box-shadow: inset 0 -2px 0 var(--tc-accent);
    }

    .tc-filename-btn {
      border: none;
      background: transparent;
      color: inherit;
      font-family: var(--tc-mono);
      font-size: 12px;
      font-weight: 600;
      padding: 0;
      cursor: pointer;
      max-width: 140px;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .tc-filename-edit-wrap {
      display: inline-flex;
      align-items: center;
      min-width: 0;
    }

    .tc-filename-ext {
      font-family: var(--tc-mono);
      font-size: 12px;
      font-weight: 600;
      color: var(--tc-text-muted);
      user-select: none;
      flex-shrink: 0;
    }

    .tc-filename-input {
      min-width: 1ch;
      max-width: 140px;
      height: 20px;
      padding: 0;
      margin: 0;
      border: none;
      background: transparent;
      color: var(--tc-text);
      font-family: var(--tc-mono);
      font-size: 12px;
      font-weight: 600;
      outline: none;
      box-shadow: none;
    }

    .tc-filename-input:focus,
    .tc-filename-input:focus-visible {
      border: none;
      outline: none;
      box-shadow: none;
    }

    .tc-tab-close {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 16px;
      height: 16px;
      border: none;
      border-radius: 4px;
      background: transparent;
      color: var(--tc-text-muted);
      cursor: pointer;
      padding: 0;
    }

    .tc-tab-close:hover {
      background: var(--tc-bg-hover);
      color: var(--tc-text);
    }

    .tc-new-tab-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 26px;
      height: 26px;
      border: 1px dashed var(--tc-border-strong);
      border-radius: 6px;
      background: transparent;
      color: var(--tc-text-muted);
      cursor: pointer;
      flex-shrink: 0;
    }

    .tc-new-tab-btn:hover {
      color: var(--tc-accent);
      border-color: var(--tc-accent);
      background: var(--tc-accent-soft);
    }

    .tc-toolbar-actions {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }

    .tc-editor-surface {
      position: relative;
      display: flex;
      flex: 1 1 0%;
      min-height: 0;
      min-width: 0;
      overflow: hidden;
    }

    .tc-pane-corner-actions {
      position: absolute;
      top: 8px;
      right: 12px;
      z-index: 12;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px;
      border-radius: 7px;
      border: 1px solid var(--tc-border);
      background: color-mix(in srgb, var(--tc-bg-chrome) 86%, transparent);
      backdrop-filter: blur(6px);
    }

    .tc-corner-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 26px;
      height: 26px;
      border: none;
      border-radius: 5px;
      background: transparent;
      color: var(--tc-text-muted);
      cursor: pointer;
      transition: background 120ms ease, color 120ms ease;
    }

    .tc-corner-btn:hover {
      background: var(--tc-bg-hover);
      color: var(--tc-text);
    }

    .tc-corner-btn.is-active {
      background: var(--tc-accent-soft);
      color: var(--tc-accent);
    }

    .tc-icon-btn.is-toggled {
      background: var(--tc-accent-soft);
      color: var(--tc-accent);
    }

    .tc-output-simple-wrap {
      position: relative;
      display: flex;
      flex-direction: column;
      flex: 1 1 0%;
      min-height: 0;
      min-width: 0;
      overflow: hidden;
    }

    .tc-output-simple {
      padding: 16px 18px 24px;
      overflow-y: auto;
      overflow-x: hidden;
    }

    .tc-simple-out {
      display: flex;
      flex-direction: column;
      flex: 0 0 auto;
      gap: 10px;
      width: 100%;
      min-width: 0;
    }

    .tc-simple-pre {
      display: block;
      flex: 0 0 auto;
      margin: 0;
      padding: 0;
      background: transparent;
      border: none;
      color: var(--tc-text);
      font-family: var(--tc-mono);
      font-size: 13.5px;
      line-height: 1.6;
      white-space: pre;
      overflow-x: auto;
      overflow-y: visible;
    }

    .tc-simple-pre.is-wrap {
      white-space: pre-wrap;
      word-break: break-word;
      overflow-x: visible;
    }

    .tc-simple-pre.is-err {
      color: #dc2626;
    }

    [data-theme="dark"] .tc-simple-pre.is-err {
      color: #f87171;
    }

    .tc-simple-status {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      font-size: 13px;
      color: var(--tc-text-muted);
    }

    .tc-running-stage {
      margin: auto;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 12px;
      padding: 24px;
      color: var(--tc-text-muted);
    }

    .tc-run-spinner {
      width: 28px;
      height: 28px;
      border-radius: 50%;
      border: 2.5px solid var(--tc-border-strong);
      border-top-color: var(--tc-accent);
      animation: tcBtnSpin 0.75s linear infinite;
    }

    .tc-run-stage-label {
      font-size: 14px;
      font-weight: 600;
      letter-spacing: -0.01em;
      animation: tcStageSwap 320ms cubic-bezier(0.22, 1, 0.36, 1) both;
    }

    .tc-shiny-text {
      background: linear-gradient(
        110deg,
        var(--tc-text-muted) 15%,
        var(--tc-text) 42%,
        var(--tc-accent) 50%,
        var(--tc-text) 58%,
        var(--tc-text-muted) 85%
      );
      background-size: 240% 100%;
      -webkit-background-clip: text;
      background-clip: text;
      color: transparent;
      animation:
        tcStageSwap 320ms cubic-bezier(0.22, 1, 0.36, 1) both,
        tcTextShine 2.1s linear infinite;
    }

    @keyframes tcStageSwap {
      from {
        opacity: 0;
        transform: translateY(6px);
      }
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }

    @keyframes tcTextShine {
      from {
        background-position: 180% 0;
      }
      to {
        background-position: -60% 0;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .tc-shiny-text {
        background: none;
        color: var(--tc-text);
        animation: none;
      }
    }

    .tc-simple-muted {
      font-size: 13px;
      color: var(--tc-text-muted);
    }

    .tc-simple-err-line {
      font-family: var(--tc-mono);
      font-size: 11.5px;
      color: #dc2626;
      opacity: 0.85;
    }

    [data-theme="dark"] .tc-simple-err-line {
      color: #f87171;
    }

    .tc-simple-tables {
      display: flex;
      flex-direction: column;
      gap: 12px;
      padding-top: 26px;
    }

    .tc-html-preview.is-full {
      width: 100%;
      height: 100%;
      min-height: 360px;
      margin-top: 30px;
      border: 1px solid var(--tc-border);
      border-radius: 8px;
      background: #ffffff;
    }

    .tc-stdin-head-actions {
      display: inline-flex;
      align-items: center;
      gap: 8px;
    }

    .tc-stdin-close {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 20px;
      height: 20px;
      border: none;
      border-radius: 4px;
      background: transparent;
      color: var(--tc-text-muted);
      cursor: pointer;
    }

    .tc-stdin-close:hover {
      background: var(--tc-bg-hover);
      color: var(--tc-text);
    }

    .tc-status-bar {
      height: 30px;
      flex-shrink: 0;
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 0 12px 0 10px;
      background: var(--tc-bg-chrome);
      border-top: 1px solid var(--tc-border);
      font-family: var(--tc-mono);
      font-size: 11px;
      color: var(--tc-text-muted);
      white-space: nowrap;
      overflow: hidden;
    }

    .tc-status-group {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
    }

    .tc-status-chip {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 2px 7px;
      border-radius: 5px;
      background: var(--tc-bg-subtle);
      color: var(--tc-text);
      font-weight: 600;
      line-height: 1.2;
    }

    .tc-status-item {
      font-variant-numeric: tabular-nums;
      color: var(--tc-text-muted);
    }

    .tc-status-sep {
      width: 1px;
      height: 12px;
      background: var(--tc-border-strong);
      flex-shrink: 0;
    }

    .tc-status-hint {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-family: var(--ts-font-sans);
      font-size: 11px;
      color: var(--tc-text-muted);
    }

    .tc-kbd-sm {
      font-family: var(--tc-mono);
      font-size: 10px;
      font-weight: 600;
      padding: 1px 5px;
      border-radius: 4px;
      border: 1px solid var(--tc-border-strong);
      background: var(--tc-bg-panel);
      color: var(--tc-text);
      line-height: 1.3;
    }

    .tc-status-spacer {
      flex: 1 1 auto;
    }

    /* Divider */
    .tc-divider {
      width: var(--tc-divider-w);
      flex-shrink: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: col-resize;
      background: var(--tc-bg-chrome);
      border-left: 1px solid var(--tc-border);
      border-right: 1px solid var(--tc-border);
      transition: background 120ms ease;
    }

    .tc-divider:hover,
    .tc-split.is-dragging .tc-divider {
      background: var(--tc-accent-soft);
    }

    .tc-divider-grip {
      width: 2px;
      height: 28px;
      border-radius: 999px;
      background: var(--tc-border-strong);
    }

    /* Right Output Pane */
    .tc-tabs {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      padding: 2px;
      border-radius: 8px;
      border: 1px solid var(--tc-border);
      background: var(--tc-bg-panel);
    }

    .tc-tab {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      height: 26px;
      padding: 0 10px;
      border-radius: 6px;
      border: 1px solid transparent;
      background: transparent;
      color: var(--tc-text-muted);
      font-family: inherit;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      transition: background 140ms ease, color 140ms ease, border-color 140ms ease;
    }

    .tc-tab:hover {
      background: var(--tc-bg-hover);
      color: var(--tc-text);
    }

    .tc-tab.is-active {
      background: var(--tc-accent-soft);
      border-color: color-mix(in srgb, var(--tc-accent) 28%, transparent);
      color: var(--tc-accent);
    }

    .tc-output-body {
      display: flex;
      flex-direction: column;
      flex: 1 1 0%;
      min-height: 0;
      overflow: hidden;
      background: var(--tc-bg-panel);
    }

    .tc-output-console {
      flex: 1 1 0%;
      min-height: 0;
      overflow-y: auto;
      padding: 20px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .tc-empty-stage {
      margin: auto;
      max-width: 340px;
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: 10px;
      padding: 24px 16px;
    }

    .tc-empty-icon-box {
      width: 44px;
      height: 44px;
      border-radius: 12px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      background: var(--tc-accent-soft);
      border: 1px solid color-mix(in srgb, var(--tc-accent) 24%, transparent);
      color: var(--tc-accent);
    }

    .tc-empty-title {
      margin: 0;
      font-size: 14.5px;
      font-weight: 700;
      letter-spacing: -0.01em;
      color: var(--tc-text);
    }

    .tc-empty-sub {
      margin: 0;
      font-size: 12.5px;
      line-height: 1.5;
      color: var(--tc-text-muted);
    }

    .tc-empty-cta {
      margin-top: 4px;
      display: inline-flex;
      align-items: center;
      gap: 7px;
      height: 34px;
      padding: 0 12px 0 13px;
      border-radius: 8px;
      border: 1px solid var(--tc-border-strong);
      background: var(--tc-bg-chrome);
      color: var(--tc-text);
      font-family: inherit;
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
      transition: border-color 140ms ease, background 140ms ease, color 140ms ease, transform 120ms ease;
    }

    .tc-empty-cta:hover {
      border-color: var(--tc-accent);
      color: var(--tc-accent);
      background: var(--tc-accent-soft);
      transform: translateY(-1px);
    }

    .tc-kbd-cta {
      font-family: var(--tc-mono);
      font-size: 10px;
      font-weight: 600;
      padding: 1px 6px;
      border-radius: 4px;
      border: 1px solid var(--tc-border-strong);
      background: var(--tc-bg-panel);
      color: var(--tc-text-muted);
    }

    /* Shell preview box */
    .tc-shell-preview {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 8px 14px;
      border-radius: 10px;
      border: 1px solid var(--tc-border-strong);
      background: var(--tc-bg-chrome);
      font-family: var(--tc-mono);
      font-size: 12px;
      box-shadow: 0 2px 10px rgba(0, 0, 0, 0.06);
    }

    .tc-term-prompt {
      color: var(--tc-run-bg);
      font-weight: 700;
    }

    .tc-term-cursor {
      display: inline-block;
      width: 7px;
      height: 14px;
      border-radius: 1px;
      background: var(--tc-accent);
      animation: tcBlink 1.1s steps(1, end) infinite;
    }

    @keyframes tcBlink {
      0%, 50% { opacity: 1; }
      51%, 100% { opacity: 0; }
    }

    @media (prefers-reduced-motion: reduce) {
      .tc-term-cursor {
        animation: none;
      }
    }

    .tc-shell-title-row {
      display: inline-flex;
      align-items: center;
      gap: 8px;
    }

    .tc-coming-pill {
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 600;
      background: var(--tc-accent-soft);
      border: 1px solid color-mix(in srgb, var(--tc-accent) 26%, transparent);
      color: var(--tc-accent);
    }

    /* Snapshot terminal card */
    .tc-term-card {
      border-radius: 10px;
      border: 1px solid var(--tc-border-strong);
      background: var(--tc-bg-chrome);
      overflow: hidden;
    }

    .tc-term-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 9px 12px;
      border-bottom: 1px solid var(--tc-border);
    }

    .tc-term-cmd {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-family: var(--tc-mono);
      font-size: 12px;
      font-weight: 600;
      color: var(--tc-text);
    }

    .tc-term-body {
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .tc-term-card.is-error {
      border-color: color-mix(in srgb, #dc2626 42%, var(--tc-border-strong));
    }

    .tc-term-meta {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }

    .tc-metric-pill {
      padding: 2px 7px;
      border-radius: 999px;
      font-family: var(--tc-mono);
      font-size: 10.5px;
      color: var(--tc-text-muted);
      background: var(--tc-bg-panel);
      border: 1px solid var(--tc-border);
    }

    .tc-run-badge {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 600;
      background: var(--tc-accent-soft);
      color: var(--tc-accent);
    }

    .tc-run-badge.is-ok {
      background: color-mix(in srgb, #16a34a 14%, transparent);
      color: #15803d;
    }

    [data-theme="dark"] .tc-run-badge.is-ok {
      background: color-mix(in srgb, #22c55e 18%, transparent);
      color: #4ade80;
    }

    .tc-run-badge.is-err {
      background: color-mix(in srgb, #dc2626 14%, transparent);
      color: #b91c1c;
    }

    [data-theme="dark"] .tc-run-badge.is-err {
      background: color-mix(in srgb, #ef4444 20%, transparent);
      color: #f87171;
    }

    .tc-stream-block {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .tc-stream-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
    }

    .tc-stream-label {
      font-size: 10.5px;
      font-weight: 700;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: var(--tc-text-muted);
    }

    .tc-stream-label.is-err {
      color: #b91c1c;
    }

    [data-theme="dark"] .tc-stream-label.is-err {
      color: #f87171;
    }

    .tc-stream-copy {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      border: 1px solid var(--tc-border);
      background: var(--tc-bg-panel);
      color: var(--tc-text-muted);
      border-radius: 5px;
      padding: 2px 6px;
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
    }

    .tc-stream-copy:hover {
      color: var(--tc-accent);
      border-color: var(--tc-accent);
    }

    .tc-html-preview {
      width: 100%;
      height: 320px;
      border: 1px solid var(--tc-border-strong);
      border-radius: 8px;
      background: #ffffff;
    }

    .tc-sql-wrap {
      overflow-x: auto;
      border: 1px solid var(--tc-border);
      border-radius: 8px;
      background: var(--tc-bg-panel);
    }

    .tc-stream-pre {
      margin: 0;
      padding: 10px 12px;
      border-radius: 8px;
      border: 1px solid var(--tc-border);
      background: var(--tc-bg-panel);
      color: var(--tc-text);
      font-family: var(--tc-mono);
      font-size: 12.5px;
      line-height: 1.5;
      white-space: pre-wrap;
      word-break: break-word;
      max-height: 360px;
      overflow: auto;
    }

    .tc-stream-pre.is-err {
      border-color: color-mix(in srgb, #dc2626 32%, var(--tc-border));
      color: #991b1b;
    }

    [data-theme="dark"] .tc-stream-pre.is-err {
      color: #fca5a5;
    }

    .tc-run-info {
      margin: 0;
      font-family: var(--tc-mono);
      font-size: 11.5px;
      color: var(--tc-text-muted);
    }

    .tc-run-note {
      margin: 0;
      color: var(--tc-text);
      font-size: 12.5px;
      line-height: 1.5;
    }

    .tc-preview-shell {
      display: flex;
      flex-direction: column;
      height: 100%;
      width: 100%;
      min-height: 0;
    }

    .tc-preview-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 6px 10px;
      border-bottom: 1px solid var(--border-subtle);
      background: var(--bg-surface);
      font-size: 11px;
      font-family: var(--tc-mono);
      color: var(--text-secondary);
      flex-shrink: 0;
    }

    .tc-preview-url {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .tc-preview-stop {
      border: 1px solid var(--border-subtle);
      background: var(--bg-elevated);
      color: var(--text-primary);
      border-radius: 6px;
      padding: 3px 9px;
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
      flex-shrink: 0;
    }

    .tc-preview-stop:hover {
      border-color: var(--accent-primary);
      color: var(--accent-primary);
    }

    .tc-problems-dock {
      flex-shrink: 0;
      display: flex;
      flex-direction: column;
      gap: 4px;
      max-height: 148px;
      padding: 8px 12px;
      border-top: 1px solid var(--tc-border);
      background: var(--tc-bg-chrome);
      overflow-y: auto;
      scrollbar-width: none;
    }

    .tc-problems-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--tc-text-muted);
    }

    .tc-problems-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .tc-problem-row {
      display: flex;
      align-items: center;
      gap: 8px;
      width: 100%;
      padding: 4px 6px;
      border: none;
      border-radius: 6px;
      background: transparent;
      color: var(--tc-text);
      font-size: 12px;
      text-align: left;
      cursor: pointer;
    }

    .tc-problem-row:hover {
      background: var(--tc-bg-hover);
    }

    .tc-problem-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: var(--tc-error-glyph);
      flex: 0 0 auto;
    }

    .tc-problem-row.is-warning .tc-problem-dot {
      background: #f59e0b;
    }

    .tc-problem-loc {
      font-family: var(--tc-mono);
      font-size: 11.5px;
      font-weight: 600;
      color: var(--tc-accent);
      white-space: nowrap;
    }

    .tc-problem-msg {
      color: var(--tc-text-muted);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .tc-pkg-toolbar {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .tc-pkg-add-row {
      display: flex;
      align-items: center;
      gap: 8px;
      width: 100%;
    }

    .tc-pkg-single-input {
      flex: 1 1 auto;
      min-width: 0;
    }

    .tc-share-vis-row {
      display: inline-flex;
      gap: 6px;
      padding: 3px;
      border-radius: 9px;
      border: 1px solid var(--tc-border-strong);
      background: var(--tc-bg-chrome);
      align-self: flex-start;
    }

    .tc-share-vis-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      height: 30px;
      padding: 0 12px;
      border: none;
      border-radius: 6px;
      background: transparent;
      color: var(--tc-text-muted);
      font-family: inherit;
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
      transition: background 140ms ease, color 140ms ease;
    }

    .tc-share-vis-btn.is-active {
      background: var(--tc-accent);
      color: #ffffff;
    }

    .tc-share-vis-note {
      margin: -4px 0 4px;
      font-size: 12px;
      color: var(--tc-text-muted);
    }

    .tc-pkg-status {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 12px;
      color: var(--tc-text-muted);
    }

    .tc-pkg-status.is-warn {
      color: #b45309;
    }

    [data-theme="dark"] .tc-pkg-status.is-warn {
      color: #fbbf24;
    }

    /* Bottom-docked stdin area (animated open/close) */
    .tc-stdin-dock {
      flex-shrink: 0;
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: 10px 14px 12px;
      border-top: 1px solid var(--tc-border);
      background: var(--tc-bg-chrome);
      overflow: hidden;
      transform-origin: bottom center;
      animation: tcStdinIn 190ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
    }

    .tc-stdin-dock.is-closing {
      pointer-events: none;
      animation: tcStdinOut 170ms cubic-bezier(0.4, 0, 1, 1) forwards;
    }

    @keyframes tcStdinIn {
      from {
        opacity: 0;
        transform: translateY(14px);
        max-height: 0;
        padding-top: 0;
        padding-bottom: 0;
      }
      to {
        opacity: 1;
        transform: translateY(0);
        max-height: 180px;
        padding-top: 10px;
        padding-bottom: 12px;
      }
    }

    @keyframes tcStdinOut {
      from {
        opacity: 1;
        transform: translateY(0);
        max-height: 180px;
        padding-top: 10px;
        padding-bottom: 12px;
      }
      to {
        opacity: 0;
        transform: translateY(14px);
        max-height: 0;
        padding-top: 0;
        padding-bottom: 0;
      }
    }

    .tc-stdin-dock-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }

    .tc-stdin-title-row {
      display: inline-flex;
      align-items: center;
      gap: 7px;
    }

    .tc-stdin-indicator {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: var(--tc-accent);
      flex: 0 0 auto;
    }

    .tc-stdin-label {
      font-size: 12px;
      font-weight: 600;
      color: var(--tc-text);
    }

    .tc-stdin-clear {
      border: 1px solid var(--tc-border-strong);
      border-radius: 6px;
      background: transparent;
      color: var(--tc-text-muted);
      font-size: 11.5px;
      font-weight: 600;
      cursor: pointer;
      height: 24px;
      padding: 0 8px;
      transition: color 120ms ease, border-color 120ms ease, background 120ms ease;
    }

    .tc-stdin-clear:hover:not(:disabled) {
      color: var(--tc-text);
      background: var(--tc-bg-hover);
    }

    .tc-stdin-clear:disabled {
      opacity: 0.45;
      cursor: default;
    }

    .tc-stdin-send {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      height: 24px;
      padding: 0 10px;
      border: none;
      border-radius: 6px;
      background: var(--tc-accent);
      color: #ffffff;
      font-size: 11.5px;
      font-weight: 600;
      cursor: pointer;
      transition: background 120ms ease, opacity 120ms ease;
    }

    .tc-stdin-send:hover:not(:disabled) {
      background: var(--tc-accent-hover);
    }

    .tc-stdin-send:disabled {
      opacity: 0.55;
      cursor: default;
    }

    .tc-stdin-input {
      width: 100%;
      padding: 8px 10px;
      border-radius: 8px;
      border: 1px solid var(--tc-border-strong);
      background: var(--tc-bg-panel);
      color: var(--tc-text);
      font-family: var(--tc-mono);
      font-size: 12.5px;
      line-height: 1.45;
      resize: none;
    }

    .tc-stdin-input:focus {
      outline: none;
      border-color: var(--tc-accent);
      box-shadow: 0 0 0 2px var(--tc-accent-soft);
    }

    .tc-kbd {
      font-family: var(--tc-mono);
      font-size: 11px;
      padding: 1px 5px;
      border-radius: 4px;
      border: 1px solid var(--tc-border-strong);
      background: var(--tc-bg-chrome);
      color: var(--tc-text);
    }

    .tc-drop-overlay {
      position: absolute;
      inset: 0;
      z-index: 80;
      display: grid;
      place-items: center;
      background: color-mix(in srgb, var(--tc-bg-panel) 84%, transparent);
      backdrop-filter: blur(4px);
      pointer-events: none;
    }

    .tc-drop-box {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
      padding: 24px 36px;
      border-radius: 14px;
      border: 2px dashed var(--tc-accent);
      background: var(--tc-bg-chrome);
      color: var(--tc-accent);
      font-size: 14px;
      font-weight: 700;
    }

    .tc-modal-backdrop {
      position: fixed;
      inset: 0;
      z-index: 120;
      display: grid;
      place-items: center;
      padding: 16px;
      background: rgba(9, 13, 22, 0.56);
      backdrop-filter: blur(4px);
      animation: tcModalFadeIn 180ms cubic-bezier(0.2, 0.8, 0.2, 1) forwards;
    }

    .tc-modal-backdrop.is-closing {
      pointer-events: none;
      animation: tcModalFadeOut 160ms cubic-bezier(0.4, 0, 1, 1) forwards;
    }

    .tc-modal-card {
      width: min(560px, 100%);
      max-height: min(76vh, 620px);
      display: flex;
      flex-direction: column;
      border-radius: 14px;
      border: 1px solid var(--tc-border-strong);
      background: var(--tc-bg-chrome);
      color: var(--tc-text);
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.36);
      overflow: hidden;
      animation: tcModalCardIn 200ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
    }

    .tc-modal-card.is-closing {
      animation: tcModalCardOut 160ms cubic-bezier(0.4, 0, 1, 1) forwards;
    }

    @keyframes tcModalFadeIn {
      from { opacity: 0; }
      to { opacity: 1; }
    }

    @keyframes tcModalFadeOut {
      from { opacity: 1; }
      to { opacity: 0; }
    }

    @keyframes tcModalCardIn {
      from {
        opacity: 0;
        transform: translateY(10px) scale(0.96);
      }
      to {
        opacity: 1;
        transform: translateY(0) scale(1);
      }
    }

    @keyframes tcModalCardOut {
      from {
        opacity: 1;
        transform: translateY(0) scale(1);
      }
      to {
        opacity: 0;
        transform: translateY(8px) scale(0.96);
      }
    }

    .tc-modal-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      padding: 16px 18px 12px;
      border-bottom: 1px solid var(--tc-border);
    }

    .tc-modal-title {
      margin: 0;
      font-size: 16px;
      font-weight: 700;
      color: var(--tc-text);
    }

    .tc-modal-sub {
      margin: 3px 0 0;
      font-size: 12.5px;
      color: var(--tc-text-muted);
    }

    .tc-modal-toolbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 10px 18px;
      border-bottom: 1px solid var(--tc-border);
      background: var(--tc-bg-panel);
    }

    .tc-modal-body {
      flex: 1 1 auto;
      overflow-y: auto;
      padding: 12px 18px 16px;
    }

    .tc-modal-empty {
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: 8px;
      padding: 36px 16px;
      color: var(--tc-text-muted);
      font-size: 13px;
    }

    .tc-draft-list {
      margin: 0;
      padding: 0;
      list-style: none;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .tc-draft-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 10px 12px;
      border-radius: 10px;
      border: 1px solid var(--tc-border);
      background: var(--tc-bg-panel);
    }

    .tc-draft-meta {
      display: flex;
      flex-direction: column;
      gap: 3px;
      min-width: 0;
    }

    .tc-draft-title-row {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      min-width: 0;
    }

    .tc-draft-name {
      font-family: var(--tc-mono);
      font-size: 12.5px;
      font-weight: 600;
      color: var(--tc-text);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .tc-draft-tag {
      padding: 1px 6px;
      border-radius: 999px;
      font-size: 10px;
      font-weight: 600;
      background: var(--tc-accent-soft);
      color: var(--tc-accent);
    }

    .tc-draft-count {
      font-size: 11px;
      color: var(--tc-text-muted);
    }

    .tc-draft-time {
      font-size: 11.5px;
      color: var(--tc-text-muted);
    }

    .tc-draft-actions {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      flex-shrink: 0;
    }

    .tc-btn-restore {
      background: var(--tc-accent);
      color: #ffffff;
      height: 28px;
      padding: 0 11px;
      font-size: 12px;
    }

    .tc-btn-restore:hover {
      filter: brightness(1.06);
    }

    /* Interactive Shell & Visualize Trace */
    .tc-shell-live {
      display: flex;
      flex-direction: column;
      flex: 1 1 0%;
      min-height: 0;
      background: var(--tc-bg-panel);
    }

    .tc-shell-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 6px 12px;
      border-bottom: 1px solid var(--tc-border);
      background: var(--tc-bg-chrome);
      font-size: 11.5px;
      color: var(--tc-text-muted);
    }

    .tc-shell-status {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-weight: 600;
    }

    .tc-shell-actions {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }

    .tc-shell-btn {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      height: 22px;
      padding: 0 8px;
      border-radius: 5px;
      border: 1px solid var(--tc-border-strong);
      background: var(--tc-bg-panel);
      color: var(--tc-text);
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
    }

    .tc-shell-btn:hover {
      border-color: var(--tc-accent);
      color: var(--tc-accent);
    }

    .tc-shell-btn-stop {
      border-color: var(--tc-error-glyph);
      color: var(--tc-error-glyph);
    }

    .tc-ws-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: #94a3b8;
    }

    .tc-ws-dot.is-connected {
      background: #22c55e;
      box-shadow: 0 0 0 3px color-mix(in srgb, #22c55e 22%, transparent);
    }

    .tc-shell-log {
      flex: 1 1 0%;
      overflow-y: auto;
      padding: 12px 14px;
      font-family: var(--tc-mono);
      font-size: 12.5px;
      line-height: 1.5;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .tc-shell-entry.is-cmd {
      display: flex;
      align-items: center;
      gap: 6px;
      color: var(--tc-text);
      font-weight: 600;
    }

    .tc-shell-entry.is-err {
      color: #dc2626;
    }

    [data-theme="dark"] .tc-shell-entry.is-err {
      color: #f87171;
    }

    .tc-shell-pre {
      margin: 0;
      white-space: pre-wrap;
      word-break: break-word;
      color: var(--tc-text-muted);
      font-family: var(--tc-mono);
    }

    .tc-shell-input-row {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 10px 14px;
      border-top: 1px solid var(--tc-border);
      background: var(--tc-bg-chrome);
      font-family: var(--tc-mono);
      font-size: 12.5px;
    }

    .tc-shell-input {
      flex: 1 1 auto;
      border: none;
      background: transparent;
      color: var(--tc-text);
      font-family: var(--tc-mono);
      font-size: 12.5px;
      outline: none;
    }

    .tc-dbg-pane {
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding: 12px 14px;
    }

    .tc-dbg-spinner {
      width: 22px;
      height: 22px;
    }

    .tc-dbg-header {
      display: flex;
      flex-direction: column;
      gap: 8px;
      width: 100%;
    }

    .tc-dbg-controls {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;
    }

    .tc-dbg-btns {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      flex-wrap: wrap;
    }

    .tc-dbg-play-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      height: 30px;
      padding: 0 11px;
      border-radius: 7px;
      border: 1px solid var(--tc-accent);
      background: var(--tc-accent-soft);
      color: var(--tc-accent);
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
      transition: background 120ms ease, color 120ms ease;
    }

    .tc-dbg-play-btn:hover {
      background: var(--tc-accent);
      color: #ffffff;
    }

    .tc-dbg-clear-bp:hover {
      color: var(--tc-error-glyph);
    }

    .tc-dbg-speed {
      display: inline-flex;
      align-items: center;
      padding: 2px;
      border-radius: 7px;
      border: 1px solid var(--tc-border);
      background: var(--tc-bg-chrome);
      gap: 2px;
    }

    .tc-dbg-speed-btn {
      height: 24px;
      padding: 0 7px;
      border: none;
      border-radius: 5px;
      background: transparent;
      color: var(--tc-text-muted);
      font-size: 11px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      cursor: pointer;
      transition: background 120ms ease, color 120ms ease;
    }

    .tc-dbg-speed-btn:hover {
      color: var(--tc-text);
    }

    .tc-dbg-speed-btn.is-active {
      background: var(--tc-bg-panel);
      color: var(--tc-accent);
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.14);
    }

    .tc-dbg-meta {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;
      width: 100%;
    }

    .tc-dbg-step-pill {
      font-variant-numeric: tabular-nums;
    }

    .tc-dbg-bp-info {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 11.5px;
      color: var(--tc-text-muted);
    }

    .tc-dbg-bp-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: var(--tc-border-strong);
      flex: 0 0 auto;
    }

    .tc-dbg-bp-dot.is-active {
      background: var(--tc-error-glyph);
    }

    .tc-dbg-slider-wrap {
      display: flex;
      align-items: center;
      width: 100%;
      padding: 4px 0;
      margin: 0;
    }

    .tc-dbg-slider {
      -webkit-appearance: none;
      appearance: none;
      display: block;
      width: 100%;
      height: 5px;
      margin: 0;
      border-radius: 999px;
      background: linear-gradient(
        to right,
        var(--tc-accent) 0%,
        var(--tc-accent) var(--tc-progress, 0%),
        var(--tc-border-strong) var(--tc-progress, 0%),
        var(--tc-border-strong) 100%
      );
      outline: none;
      cursor: pointer;
    }

    .tc-dbg-slider:disabled {
      opacity: 0.45;
      cursor: default;
    }

    .tc-dbg-slider::-webkit-slider-thumb {
      -webkit-appearance: none;
      appearance: none;
      width: 14px;
      height: 14px;
      border-radius: 50%;
      background: var(--tc-accent);
      border: 2px solid var(--tc-bg-panel);
      box-shadow: 0 1px 4px rgba(0, 0, 0, 0.28);
      cursor: pointer;
      transition: transform 120ms ease;
    }

    .tc-dbg-slider::-webkit-slider-thumb:hover {
      transform: scale(1.12);
    }

    .tc-dbg-slider::-moz-range-thumb {
      width: 14px;
      height: 14px;
      border-radius: 50%;
      background: var(--tc-accent);
      border: 2px solid var(--tc-bg-panel);
      box-shadow: 0 1px 4px rgba(0, 0, 0, 0.28);
      cursor: pointer;
    }

    .tc-dbg-slider:focus-visible {
      outline: 2px solid var(--tc-accent);
      outline-offset: 4px;
    }

    .tc-dbg-error-bar {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px 10px;
      border-radius: 8px;
      border: 1px solid var(--tc-error-glyph);
      background: var(--tc-error-line-bg);
      color: var(--tc-error-glyph);
      font-size: 12px;
      font-family: var(--tc-mono);
    }

    .tc-dbg-card {
      width: 100%;
      margin: 0;
    }

    .tc-dbg-scroll-body {
      overflow-y: auto;
      scroll-behavior: smooth;
      scrollbar-width: none;
    }

    .tc-dbg-output-body {
      max-height: 170px;
    }

    .tc-dbg-vars-body {
      max-height: 210px;
    }

    .tc-dbg-stack-body {
      max-height: 130px;
    }

    .tc-dbg-resume-scroll {
      border: 1px solid var(--tc-border-strong);
      border-radius: 5px;
      background: var(--tc-bg-panel);
      color: var(--tc-accent);
      font-size: 11px;
      font-weight: 600;
      padding: 1px 6px;
      cursor: pointer;
    }

    .tc-dbg-updated-pill,
    .tc-dbg-active-pill {
      display: inline-flex;
      align-items: center;
      margin-left: 6px;
      padding: 0 5px;
      height: 16px;
      border-radius: 999px;
      font-size: 10px;
      font-weight: 600;
      letter-spacing: 0.01em;
      background: var(--tc-accent-soft);
      color: var(--tc-accent);
      font-family: inherit;
    }

    .tc-dbg-stack-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .tc-dbg-stack-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 5px 8px;
      border-radius: 6px;
      font-family: var(--tc-mono);
      font-size: 12px;
      color: var(--tc-text-muted);
      border: 1px solid transparent;
    }

    .tc-dbg-stack-item.is-active {
      background: var(--tc-accent-soft);
      border-color: var(--tc-border-strong);
      color: var(--tc-text);
      font-weight: 600;
    }

    .tc-dbg-stack-name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .tc-viz-table {
      width: 100%;
      border-collapse: collapse;
      font-family: var(--tc-mono);
      font-size: 12px;
    }

    .tc-viz-table th {
      text-align: left;
      padding: 4px 8px;
      color: var(--tc-text-muted);
      border-bottom: 1px solid var(--tc-border);
      font-size: 11px;
    }

    .tc-viz-table td {
      padding: 5px 8px;
      border-bottom: 1px solid var(--tc-border);
    }

    .tc-viz-table tr.is-changed td {
      background: var(--tc-accent-soft);
      color: var(--tc-accent);
      font-weight: 600;
      animation: tcVarFlash 420ms ease;
    }

    @keyframes tcVarFlash {
      0% { filter: brightness(1.22); }
      100% { filter: brightness(1); }
    }

    .tc-viz-var {
      font-weight: 600;
      color: var(--tc-text);
      white-space: nowrap;
    }

    .tc-viz-val {
      color: var(--tc-text-muted);
      word-break: break-word;
    }

    .tc-form-stack {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .tc-field-label {
      display: block;
      margin-bottom: 4px;
      font-size: 12px;
      font-weight: 600;
      color: var(--tc-text);
    }

    .tc-field-input {
      width: 100%;
      padding: 8px 10px;
      border-radius: 8px;
      border: 1px solid var(--tc-border-strong);
      background: var(--tc-bg-panel);
      color: var(--tc-text);
      font-family: inherit;
      font-size: 13px;
      box-sizing: border-box;
    }

    .tc-field-input:focus {
      outline: none;
      border-color: var(--tc-accent);
      box-shadow: 0 0 0 2px var(--tc-accent-soft);
    }

    .tc-copy-row {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .tc-modal-actions {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
      margin-top: 4px;
    }

    .tc-form-err {
      margin: 0;
      font-size: 12px;
      color: #dc2626;
    }

    [data-theme="dark"] .tc-form-err {
      color: #f87171;
    }

    .tc-notice {
      position: fixed;
      right: 16px;
      bottom: 16px;
      z-index: 90;
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 9px 12px;
      border-radius: 9px;
      border: 1px solid var(--tc-border-strong);
      background: var(--tc-bg-chrome);
      color: var(--tc-text);
      font-size: 12.5px;
      box-shadow: 0 12px 30px rgba(0, 0, 0, 0.24);
    }

    .tc-notice-close {
      border: none;
      background: transparent;
      color: var(--tc-text-muted);
      cursor: pointer;
      display: inline-flex;
      padding: 2px;
    }

    .tc-mobile-tabs {
      display: none;
    }

    @media (max-width: 860px) {
      .tc-hide-sm {
        display: none;
      }
    }

    @media (max-width: 767px) {

      .tc-mobile-tabs {
        display: flex;
        align-items: center;
        border-bottom: 1px solid var(--tc-border);
        background: var(--tc-bg-chrome);
      }

      .tc-mobile-exp-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 38px;
        height: 38px;
        flex-shrink: 0;
        border: none;
        border-right: 1px solid var(--tc-border);
        background: transparent;
        color: var(--tc-text-muted);
      }

      .tc-exp-toggle-btn,
      .tc-exp-divider,
      .tc-explorer-wrap:not(.is-mobile-open) {
        display: none;
      }

      .tc-exp-backdrop {
        display: block;
        position: fixed;
        inset: 0;
        z-index: 55;
        background: rgba(0, 0, 0, 0.45);
      }

      .tc-explorer-wrap.is-mobile-open {
        display: flex;
        position: fixed;
        top: 0;
        bottom: 0;
        left: 0;
        z-index: 60;
        width: min(280px, 82vw);
        flex: none;
        box-shadow: 12px 0 32px rgba(0, 0, 0, 0.35);
      }

      .tc-mobile-tab {
        flex: 1 1 50%;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        height: 38px;
        border: none;
        border-bottom: 2px solid transparent;
        background: transparent;
        color: var(--tc-text-muted);
        font-size: 12.5px;
        font-weight: 600;
      }

      .tc-mobile-tab.is-active {
        color: var(--tc-accent);
        border-bottom-color: var(--tc-accent);
      }

      .tc-split {
        flex-direction: column;
      }

      .tc-editor-pane,
      .tc-output-pane {
        flex: 1 1 0%;
        width: 100%;
      }

      .tc-divider {
        display: none;
      }

      .tc-mobile-hidden {
        display: none;
      }
    }
  `]
})
export class CompilerWorkspaceComponent implements AfterViewChecked, OnDestroy {
  readonly embeddedInShell = input<boolean>(false);
  readonly runRequested = output<void>();

  private readonly themeService = inject(ToolThemeService);
  private readonly i18n = inject(ToolI18nService, { optional: true });
  private readonly sanitizer = inject(DomSanitizer);

  tr(key: string, fallback: string, params?: Record<string, string | number>): string {
    return trCompiler(this.i18n, key, fallback, params);
  }
  private readonly settingsService = inject(CompilerSettingsService);
  private readonly formatService = inject(CompilerFormatService);
  private readonly apiService = inject(CompilerApiService);
  private readonly traceService = inject(CompilerTraceService);
  private readonly multiFileResolver = inject(MultiFileResolverService);
  private readonly pkgManifestService = inject(CompilerPackageManifestService);
  readonly codeRunner = inject(CodeRunnerService);
  private readonly toastService = inject(ToastService, { optional: true });
  readonly draftService = inject(CompilerDraftService);
  readonly state = inject(CompilerStateService);

  private readonly splitContainerRef = viewChild<ElementRef<HTMLDivElement>>('splitContainer');
  private readonly filenameInputRef = viewChild<ElementRef<HTMLInputElement>>('filenameInput');
  private readonly codeFileInputRef = viewChild<ElementRef<HTMLInputElement>>('codeFileInput');
  private readonly monacoEditorRef = viewChild<MonacoEditorComponent>('monacoEditor');
  private readonly expandToggleBtnRef = viewChild<ElementRef<HTMLButtonElement>>('expandToggleBtn');
  readonly compilerMenuRef = viewChild<CompilerMenuComponent>('compilerMenu');
  private readonly htmlPreviewFrameRef = viewChild<ElementRef<HTMLIFrameElement>>('htmlPreviewFrame');
  private readonly shellTerminalRef = viewChild<ShellTerminalComponent>('shellTerminal');
  private readonly moreLangTriggerRef = viewChild<ElementRef<HTMLButtonElement>>('moreLangTrigger');
  private readonly dbgOutputBodyRef = viewChild<ElementRef<HTMLDivElement>>('dbgOutputBody');
  private readonly dbgVarsBodyRef = viewChild<ElementRef<HTMLDivElement>>('dbgVarsBody');
  private readonly dbgStackBodyRef = viewChild<ElementRef<HTMLDivElement>>('dbgStackBody');
  private readonly stdinTextareaRef = viewChild<ElementRef<HTMLTextAreaElement>>('stdinTextarea');

  readonly limits = COMPILER_LIMITS;
  readonly acceptedFormatsAttr = COMPILER_ACCEPTED_FORMATS_ATTR;
  readonly languages = this.state.languages;
  readonly railPopularIds = new Set<string>(['python', 'javascript', 'java', 'c', 'typescript', 'go', 'sql', 'html', 'postgresql', 'springboot']);
  readonly railLanguages = computed(() => {
    const all = this.languages();
    const activeId = this.activeLanguageId();
    const popular = all.filter((l) => this.railPopularIds.has(l.id));
    if (this.railPopularIds.has(activeId)) return popular;
    const active = all.find((l) => l.id === activeId);
    return active ? [...popular, active] : popular;
  });
  readonly activeLanguageId = this.state.activeLanguageId;
  readonly activeLanguage = this.state.activeLanguage;
  readonly currentCode = this.state.currentCode;
  readonly currentFilename = this.state.currentFilename;
  readonly errorLine = this.state.errorLine;
  readonly settings = this.settingsService.settings;
  readonly effectiveTheme = this.themeService.effectiveTheme;

  readonly outputWrap = signal<boolean>(true);
  readonly codeCopied = signal<boolean>(false);
  readonly outputCopied = signal<boolean>(false);
  readonly stdinManualOpen = signal<boolean>(false);
  readonly stdinDismissed = signal<boolean>(false);
  readonly stdinRequestedByError = signal<boolean>(false);

  private prevNeedsStdin = false;
  private prevShowStdinDock = false;
  private stdinCheckTimer: ReturnType<typeof setTimeout> | null = null;

  readonly codeNeedsStdin = signal<boolean>(
    detectStdinRequired(this.state.activeLanguageId(), this.state.currentCode())
  );

  readonly showStdinDock = computed<boolean>(
    () =>
      this.stdinManualOpen() ||
      (!this.stdinDismissed() && (this.codeNeedsStdin() || this.stdinRequestedByError()))
  );

  private scheduleStdinCheck(langId: LanguageId, code: string, immediate = false): void {
    if (this.stdinCheckTimer) {
      clearTimeout(this.stdinCheckTimer);
      this.stdinCheckTimer = null;
    }
    if (immediate) {
      this.codeNeedsStdin.set(detectStdinRequired(langId, code));
      return;
    }
    this.stdinCheckTimer = setTimeout(() => {
      this.stdinCheckTimer = null;
      this.codeNeedsStdin.set(detectStdinRequired(langId, code));
    }, COMPILER_LIMITS.stdinCheckDebounceMs);
  }

  readonly stdinDisclosure = createAnimatedDisclosure(180);
  readonly restoreDisclosure = createAnimatedDisclosure(170);
  readonly langPickerDisclosure = createAnimatedDisclosure(180);
  readonly shareDisclosure = createAnimatedDisclosure(170);
  readonly mySnippetsDisclosure = createAnimatedDisclosure(170);
  readonly packagesDisclosure = createAnimatedDisclosure(170);

  constructor() {
    effect(() => {
      const needs = this.codeNeedsStdin();
      if (needs && !this.prevNeedsStdin) {
        this.stdinDismissed.set(false);
      }
      this.prevNeedsStdin = needs;
    });

    effect(() => {
      const shown = this.showStdinDock();
      if (shown) {
        this.stdinDisclosure.show();
      } else {
        this.stdinDisclosure.close();
      }
      if (shown && !this.prevShowStdinDock) {
        this.focusStdinInput(false);
      }
      this.prevShowStdinDock = shown;
    });
  }

  private codeCopyTimer: ReturnType<typeof setTimeout> | null = null;
  private outputCopyTimer: ReturnType<typeof setTimeout> | null = null;
  private runStageTimer: ReturnType<typeof setInterval> | null = null;
  readonly runningStageLabel = signal<string>('Warming up…');

  readonly outputTab = signal<'output' | 'shell' | 'debug'>('output');
  readonly mobilePane = signal<'editor' | 'output'>('editor');
  readonly isFullscreen = signal<boolean>(false);
  readonly mobileExplorerOpen = signal<boolean>(false);
  readonly languagePickerOpen = signal<boolean>(false);
  readonly pendingLanguageSwitch = signal<CompilerLanguage | null>(null);
  readonly pendingDeleteFile = signal<CompilerFileTab | null>(null);
  private isDraggingExplorer = false;
  private explorerDragStartX = 0;
  private explorerDragStartW = 220;

  readonly isDragging = signal<boolean>(false);
  readonly isFileDragOver = signal<boolean>(false);
  readonly editingTabId = signal<string | null>(null);
  readonly filenameDraft = signal<string>('');
  readonly editingTabExt = signal<string>('');
  readonly Math = Math;
  private shellCwd = '';
  private shellBannerShown = false;
  readonly cursorPos = signal<{ line: number; column: number }>({ line: 1, column: 1 });
  readonly notice = signal<string | null>(null);
  readonly expandAnnouncement = signal<string>('');
  readonly restoreDialogOpen = signal<boolean>(false);
  readonly maxDraftVersions = 20;

  // Phase 4: Share & My Snippets
  readonly shareModalOpen = signal<boolean>(false);
  readonly shareIsPublic = signal<boolean>(true);
  readonly shareUrlCopied = signal<boolean>(false);
  readonly shareBusy = signal<boolean>(false);
  readonly shareError = signal<string | null>(null);
  readonly createdShare = signal<SnippetResponse | null>(null);
  readonly mySnippetsOpen = signal<boolean>(false);
  readonly mySnippetsLoading = signal<boolean>(false);
  readonly mySnippetsError = signal<string | null>(null);
  readonly mySnippets = signal<SnippetResponse[]>([]);

  // Phase 5: Shell (xterm.js), Packages & Contact
  readonly shellConnected = signal<boolean>(false);
  readonly shellRunning = signal<boolean>(false);
  readonly shellWaitingInput = signal<boolean>(false);
  readonly shellStatusLabel = computed<string>(() => {
    if (this.shellWaitingInput()) return this.tr('waitingForInput', 'Waiting for input');
    if (this.shellRunning()) return this.tr('runningFile', 'Running {{name}}', { name: this.currentFilename() });
    return this.tr('terminalLabel', '{{lang}} terminal', { lang: this.activeLanguage().name });
  });
  private shellPythonLines: string[] = [];
  private shellPythonPrintedLen = 0;
  private shellPythonRunId = 0;
  private shellActiveCode = '';
  private shellPendingAutoRun = false;
  readonly packagesModalOpen = signal<boolean>(false);
  readonly packagesLoading = signal<boolean>(false);
  readonly packageQuery = signal<string>('');
  readonly packageImportDraft = signal<string>('');
  readonly packageImportStatus = signal<{ approved: boolean; name: string; message: string } | null>(null);
  readonly activePackageManifest = signal<LanguagePackageManifest | null>(null);
  readonly packages = signal<CompilerPackageDto[]>([]);
  readonly installedPackages = signal<string[]>([]);
  readonly problems = signal<ReadonlyArray<CompilerProblem>>([]);
  readonly contactModalOpen = signal<boolean>(false);
  readonly contactName = signal<string>('');
  readonly contactEmail = signal<string>('');
  readonly contactSubject = signal<string>('');
  readonly contactMessage = signal<string>('');
  readonly contactError = signal<string | null>(null);
  readonly contactSending = signal<boolean>(false);

  // Phase 6: Step-by-step Debugger
  readonly activeTrace = signal<ExecutionTracePayload | null>(null);
  readonly traceLoading = signal<boolean>(false);
  readonly traceIndex = signal<number>(0);
  readonly tracePlaying = signal<boolean>(false);
  readonly traceLine = signal<number | null>(null);
  readonly traceSpeed = signal<0.5 | 1 | 2>(1);
  readonly traceSpeedOptions: ReadonlyArray<0.5 | 1 | 2> = [0.5, 1, 2];
  readonly breakpointsByTab = signal<Record<string, ReadonlyArray<number>>>({});
  readonly activeBreakpoints = computed<ReadonlyArray<number>>(
    () => this.breakpointsByTab()[this.state.activeFileId()] ?? []
  );
  readonly debugAutoScrollPaused = signal<boolean>(false);
  readonly traceProgressPct = computed<number>(() => {
    const trace = this.activeTrace();
    if (!trace || trace.steps.length <= 1) return 0;
    return Math.round((this.traceIndex() / (trace.steps.length - 1)) * 1000) / 10;
  });

  private shellSocket: WebSocket | null = null;
  private tracePlayTimer: ReturnType<typeof setInterval> | null = null;

  private noticeTimer: ReturnType<typeof setTimeout> | null = null;
  private expandGuardTimer: ReturnType<typeof setTimeout> | null = null;
  private expandResizeTimer: ReturnType<typeof setTimeout> | null = null;
  private runAbortController: AbortController | null = null;
  private activeExecutionId: string | null = null;
  private isExpandTransitioning = false;
  private dragDepth = 0;

  onToggleEditorWrap(): void {
    this.settingsService.toggleWordWrap();
  }

  toggleStdinDock(): void {
    if (this.showStdinDock()) {
      this.onCloseStdin();
      return;
    }
    this.stdinDismissed.set(false);
    this.stdinManualOpen.set(true);
    this.focusStdinInput(true);
  }

  onCloseStdin(): void {
    this.stdinManualOpen.set(false);
    this.stdinDismissed.set(true);
  }

  onClearStdin(): void {
    this.state.stdin.set('');
    const el = this.stdinTextareaRef()?.nativeElement;
    if (el) {
      el.value = '';
    }
    this.scheduleDraftSave();
    this.focusStdinInput(true);
  }

  onSendStdin(): void {
    if (this.state.isRunning()) return;
    void this.onRun();
  }

  onStdinKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      this.onSendStdin();
    }
  }

  private focusStdinInput(force: boolean): void {
    if (typeof document === 'undefined') return;
    const doFocus = () => {
      if (!force) {
        const active = document.activeElement;
        if (active && active.closest('.monaco-editor')) {
          return;
        }
      }
      this.stdinTextareaRef()?.nativeElement.focus();
    };
    if (typeof requestAnimationFrame !== 'undefined') {
      requestAnimationFrame(doFocus);
    } else {
      doFocus();
    }
  }

  copyCode(): void {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return;
    void navigator.clipboard.writeText(this.currentCode()).then(() => {
      this.codeCopied.set(true);
      if (this.codeCopyTimer) clearTimeout(this.codeCopyTimer);
      this.codeCopyTimer = setTimeout(() => this.codeCopied.set(false), 1400);
    });
  }

  copySimpleOutput(run: CompilerRunResult): void {
    const text = [run.stdout, run.compileOutput, run.stderr].filter(Boolean).join('\n');
    if (!text || typeof navigator === 'undefined' || !navigator.clipboard) return;
    void navigator.clipboard.writeText(text).then(() => {
      this.outputCopied.set(true);
      if (this.outputCopyTimer) clearTimeout(this.outputCopyTimer);
      this.outputCopyTimer = setTimeout(() => this.outputCopied.set(false), 1400);
    });
  }

  ngOnDestroy(): void {
    if (this.noticeTimer) clearTimeout(this.noticeTimer);
    if (this.expandGuardTimer) clearTimeout(this.expandGuardTimer);
    if (this.expandResizeTimer) clearTimeout(this.expandResizeTimer);
    if (this.codeCopyTimer) clearTimeout(this.codeCopyTimer);
    if (this.outputCopyTimer) clearTimeout(this.outputCopyTimer);
    if (this.stdinCheckTimer) clearTimeout(this.stdinCheckTimer);
    this.stopRunStageCycle();
    this.stopTracePlay();
    this.stdinDisclosure.destroy();
    this.restoreDisclosure.destroy();
    this.langPickerDisclosure.destroy();
    this.shareDisclosure.destroy();
    this.mySnippetsDisclosure.destroy();
    this.packagesDisclosure.destroy();
    this.interruptShell(false);
    this.shellSocket?.close();
    this.runAbortController?.abort();
    this.state.flushPendingSave();
    this.draftService.flushPendingSave();
  }

  selectTab(tab: CompilerFileTab): void {
    const changed = tab.id !== this.state.activeFileId();
    this.state.selectFileTab(tab.id);
    if (this.editingTabId() && this.editingTabId() !== tab.id) {
      this.editingTabId.set(null);
    }
    if (changed) {
      this.stopTracePlay();
      this.activeTrace.set(null);
      this.traceIndex.set(0);
      this.traceLine.set(null);
      this.debugAutoScrollPaused.set(false);
      this.stdinRequestedByError.set(false);
      this.stdinDismissed.set(false);
      this.scheduleStdinCheck(this.activeLanguageId(), this.currentCode(), true);
    }
  }

  onTabNameClick(tab: CompilerFileTab): void {
    if (tab.id !== this.state.activeFileId()) {
      this.selectTab(tab);
    }
  }

  addTab(): void {
    this.state.addNewFile();
    this.stopTracePlay();
    this.activeTrace.set(null);
    this.traceIndex.set(0);
    this.traceLine.set(null);
  }

  closeTab(tabId: string): void {
    this.state.closeFileTab(tabId);
    this.breakpointsByTab.update((map) => {
      if (!(tabId in map)) return map;
      const next = { ...map };
      delete next[tabId];
      return next;
    });
    if (this.editingTabId() === tabId) {
      this.editingTabId.set(null);
    }
    this.stopTracePlay();
    this.traceLine.set(null);
  }

  openImportPicker(): void {
    this.codeFileInputRef()?.nativeElement.click();
  }

  async onImportFilesSelected(event: Event): Promise<void> {
    const inputEl = event.target as HTMLInputElement | null;
    const files = inputEl?.files ? Array.from(inputEl.files) : [];
    if (inputEl) inputEl.value = '';
    if (files.length === 0) return;
    await this.handleImportedFiles(files);
  }

  onFileDragOver(event: DragEvent): void {
    if (!event.dataTransfer?.types.includes('Files')) return;
    event.preventDefault();
    if (!this.isFileDragOver()) {
      this.isFileDragOver.set(true);
    }
    this.dragDepth += 1;
  }

  onFileDragLeave(event: DragEvent): void {
    if (!this.isFileDragOver()) return;
    this.dragDepth = Math.max(0, this.dragDepth - 1);
    if (this.dragDepth === 0 || !event.relatedTarget) {
      this.isFileDragOver.set(false);
    }
  }

  onFileDrop(event: DragEvent): void {
    if (!event.dataTransfer?.files?.length) return;
    event.preventDefault();
    this.dragDepth = 0;
    this.isFileDragOver.set(false);
    void this.handleImportedFiles(Array.from(event.dataTransfer.files));
  }

  private async handleImportedFiles(files: File[]): Promise<void> {
    const { imported, rejected } = await this.state.importCodeFiles(files);
    if (imported.length === 1) {
      const item = imported[0];
      this.notify(item.warning ?? `Imported ${item.filename}.`);
    } else if (imported.length > 1) {
      this.notify(`Imported ${imported.length} files as tabs.`);
    }
    if (rejected.length > 0 && rejected[0].error) {
      this.notify(rejected[0].error);
    }
    this.scheduleStdinCheck(this.activeLanguageId(), this.currentCode(), true);
  }

  selectLanguage(lang: CompilerLanguage): void {
    if (!this.state.selectLanguage(lang)) {
      this.notify(`${lang.name} support is coming soon.`);
      return;
    }
    this.editingTabId.set(null);
    this.stopTracePlay();
    this.traceLine.set(null);
    this.stdinRequestedByError.set(false);
    this.stdinDismissed.set(false);
    this.scheduleStdinCheck(this.activeLanguageId(), this.currentCode(), true);
    if (this.outputTab() === 'debug') {
      void this.openDebugTab();
    } else {
      this.activeTrace.set(null);
      this.traceIndex.set(0);
    }
  }

  onCodeChange(code: string): void {
    this.state.setCode(code);
    this.scheduleStdinCheck(this.activeLanguageId(), code, false);
    this.scheduleDraftSave();
  }

  onStdinInput(value: string): void {
    this.state.stdin.set(value);
    this.scheduleDraftSave();
  }

  private scheduleDraftSave(): void {
    this.draftService.scheduleAutoSave({
      activeFilename: this.currentFilename(),
      activeLanguageId: this.activeLanguageId(),
      activeCode: this.currentCode(),
      stdin: this.state.stdin(),
      files: this.state.openFiles()
    });
  }

  startFilenameEdit(tab: CompilerFileTab): void {
    this.state.selectFileTab(tab.id);
    const dotIdx = tab.filename.lastIndexOf('.');
    const hasExt = dotIdx > 0;
    this.filenameDraft.set(hasExt ? tab.filename.slice(0, dotIdx) : tab.filename);
    this.editingTabExt.set(hasExt ? tab.filename.slice(dotIdx) : '');
    this.editingTabId.set(tab.id);
    setTimeout(() => this.filenameInputRef()?.nativeElement.select(), 0);
  }

  commitFilename(): void {
    if (!this.editingTabId()) return;
    let base = this.filenameDraft().trim();
    const ext = this.editingTabExt();
    this.editingTabId.set(null);
    this.editingTabExt.set('');
    if (!base) return;
    if (ext && base.toLowerCase().endsWith(ext.toLowerCase())) {
      base = base.slice(0, -ext.length);
    }
    const finalName = `${base.trim()}${ext}`;
    if (!base.trim()) return;
    const res = this.state.setFilename(finalName);
    if (res.changedLanguageTo) {
      this.notify(`Switched language to ${res.changedLanguageTo.name} based on file extension.`);
    }
  }

  cancelFilenameEdit(): void {
    this.editingTabId.set(null);
  }

  toggleTheme(): void {
    this.themeService.toggleTheme();
  }

  onToggleAutocomplete(): void {
    this.settingsService.toggleAutocomplete();
    this.notify(`Autocomplete ${this.settings().autocomplete ? 'enabled' : 'disabled'}.`);
  }

  onIndentChange(size: IndentSize): void {
    this.settingsService.setIndentSize(size);
    this.notify(`Indentation set to ${size} spaces.`);
  }

  private buildRunStages(languageId: string): readonly string[] {
    const lang = this.languages().find((l) => l.id === languageId);
    if (lang?.runner === 'preview') {
      return languageId === 'springboot'
        ? [
            'Building Spring Boot app (first run is slow)…',
            'Compiling Java sources…',
            'Starting embedded server…',
            'Waiting for health check…'
          ]
        : [
            'Starting server…',
            'Waiting for health check…'
          ];
    }
    if (lang?.runner === 'db') {
      return [
        'Starting database session…',
        'Running query…'
      ];
    }
    if (lang?.runner === 'server') {
      return languageId === 'kotlin' || languageId === 'csharp'
        ? [
            'Compiling…',
            'Checking types and expressions…',
            'Packaging your program…',
            'Firing up your program…',
            'Catching every line of output…'
          ]
        : [
            'Setting up your workspace…',
            'Checking your code for hiccups…',
            'Turning code into speed…',
            'Firing up your program…',
            'Catching every line of output…',
            'Almost there — hanging tight…'
          ];
    }
    if (languageId === 'r') {
      return [
        'Loading R runtime (first time only, several MB)',
        'Parsing your script…',
        'Crunching the numbers…',
        'Arranging your output…'
      ];
    }
    if (languageId === 'python') {
      return [
        'Waking things up…',
        'Reading through your script…',
        'Crunching the logic…',
        'Running your code…',
        'Collecting the results…',
        'Putting the final bow on it…'
      ];
    }
    if (languageId === 'sql') {
      return [
        'Setting the tables…',
        'Parsing your query…',
        'Fetching your rows…',
        'Arranging the results…'
      ];
    }
    if (languageId === 'typescript') {
      return [
        'Checking types & syntax…',
        'Preparing your script…',
        'Running your code…',
        'Polishing the output…'
      ];
    }
    return [
      'Warming things up…',
      'Reading your code…',
      'Running the magic…',
      'Polishing the output…'
    ];
  }

  private startRunStageCycle(languageId: string): void {
    this.stopRunStageCycle();
    const stages = this.buildRunStages(languageId);
    let idx = 0;
    this.runningStageLabel.set(stages[0]);
    this.runStageTimer = setInterval(() => {
      if (idx >= stages.length - 1) {
        this.stopRunStageCycle();
        return;
      }
      idx += 1;
      this.runningStageLabel.set(stages[idx]);
    }, 1150);
  }

  private stopRunStageCycle(): void {
    if (this.runStageTimer) {
      clearInterval(this.runStageTimer);
      this.runStageTimer = null;
    }
  }

  safePreviewUrl(url: string): SafeResourceUrl {
    return this.sanitizer.bypassSecurityTrustResourceUrl(url);
  }

  async onStopPreview(sessionId?: string | null): Promise<void> {
    await this.codeRunner.stopPreview(sessionId);
    const cur = this.state.lastRun();
    if (cur) {
      this.state.lastRun.set({
        ...cur,
        previewUrl: null,
        previewSessionId: null,
        stdout: 'Preview server stopped.',
        message: 'Stopped.'
      });
    }
    this.notify('Preview server stopped.');
  }

  async onResetDb(): Promise<void> {
    const lang = this.state.activeLanguage();
    if (lang.runner !== 'db') return;
    try {
      await this.codeRunner.resetDb(lang.id);
      this.notify(`${lang.name} reset to seed data.`);
      await this.onRun();
    } catch (err) {
      this.notify((err as Error).message || 'Failed to reset database.');
    }
  }

  async onRun(): Promise<void> {
    if (this.state.isRunning()) return;
    this.state.flushPendingSave();
    const limitWarning = this.state.executionLimitWarning();
    if (limitWarning) {
      this.notify(limitWarning);
      return;
    }
    if (!this.settings().outputOpen) {
      this.settingsService.setOutputOpen(true);
      setTimeout(() => this.relayoutEditor(), 280);
    }
    const snapshot = this.state.prepareRunSnapshot();
    this.mobilePane.set('output');
    this.outputTab.set('output');
    this.stopTracePlay();
    this.traceLine.set(null);
    this.runRequested.emit();
    this.state.errorLine.set(null);
    this.state.isRunning.set(true);
    this.startRunStageCycle(snapshot.language.id);
    this.state.lastRun.set({
      ...snapshot,
      status: 'running',
      message: this.runningStageLabel()
    });

    try {
      const openFiles = this.state.openFiles();
      const entryFile = this.state.activeFile();
      const resolution = this.multiFileResolver.resolveForExecution(
        openFiles,
        entryFile,
        snapshot.language.id
      );
      this.problems.set(resolution.problems);

      const filePayload = openFiles.map((f) => ({
        filename: f.filename,
        ...(f.folder ? { folder: f.folder } : {}),
        code: f.code
      }));

      const result: CodeRunResult = await this.codeRunner.run({
        language: snapshot.language.id,
        code: resolution.bundledCode,
        stdin: snapshot.stdinSnapshot,
        filename: snapshot.filename,
        files: filePayload
      });

      const mappedStatus: CompilerRunStatus =
        result.status === 'ok'
          ? 'completed'
          : result.status === 'timeout'
            ? 'timeout'
            : result.status === 'unsupported'
              ? 'pending-sandbox'
              : 'runtime-error';

      this.state.lastRun.set({
        ...snapshot,
        status: mappedStatus,
        stdout: result.stdout,
        stderr: result.status === 'timeout'
          ? (result.stderr && /time limit exceeded/i.test(result.stderr) ? result.stderr : `Time limit exceeded.`)
          : result.stderr,
        compileOutput: '',
        exitCode: result.exitCode,
        errorLine: result.errorLine,
        runtimeMs: result.runtimeMs,
        memoryKb: result.memory,
        htmlPreview: result.htmlPreview ?? resolution.htmlPreview ?? null,
        previewSessionId: result.previewSessionId ?? null,
        previewUrl: result.previewUrl ?? null,
        dbSessionId: result.dbSessionId ?? null,
        sqlTables: result.sqlTables,
        message: result.status === 'output_limit'
          ? 'Output truncated at 64 KB limit.'
          : result.status === 'timeout'
            ? 'Time limit exceeded.'
            : result.stderr || 'Done.'
      });

      if (result.status !== 'ok' && result.stderr && result.errorLine) {
        const errFile = result.errorFile || snapshot.filename;
        this.problems.update((prev) => [
          {
            file: errFile,
            line: result.errorLine!,
            severity: 'error',
            message: result.stderr.split('\n').find((l) => l.trim().length > 0) ?? result.stderr
          },
          ...prev
        ]);
      }

      if (result.errorLine && result.errorLine > 0) {
        if (result.errorFile && result.errorFile !== snapshot.filename) {
          const matchedTab = openFiles.find(
            (f) => f.filename.toLowerCase() === result.errorFile!.toLowerCase()
          );
          if (matchedTab) this.state.selectFileTab(matchedTab.id);
        }
        this.state.errorLine.set(result.errorLine);
      }
      const isPythonEof =
        snapshot.language.id === 'python' && /\bEOFError\b/.test(result.stderr || '');
      if (isPythonEof) {
        this.stdinRequestedByError.set(true);
        this.stdinDismissed.set(false);
        this.focusStdinInput(true);
      } else if (result.status === 'ok') {
        this.stdinRequestedByError.set(false);
      }
      if (result.status === 'timeout') {
        this.notify('Time limit exceeded.');
      } else if (result.status === 'output_limit') {
        this.notify('Output truncated at 64 KB.');
      }
    } finally {
      this.stopRunStageCycle();
      this.state.isRunning.set(false);
    }
  }

  onCancelRun(): void {
    this.stopTracePlay();
    this.traceLine.set(null);
    if (!this.state.isRunning()) return;
    this.stopRunStageCycle();
    this.codeRunner.cancel();
    this.state.isRunning.set(false);
    this.notify('Execution canceled.');
  }

  statusLabel(status: CompilerRunStatus): string {
    switch (status) {
      case 'queued':
        return 'Queued';
      case 'running':
        return 'Running';
      case 'completed':
        return 'Completed';
      case 'compile-error':
        return 'Compile error';
      case 'runtime-error':
        return 'Runtime error';
      case 'timeout':
        return 'Timed out';
      case 'canceled':
        return 'Canceled';
      case 'pending-sandbox':
      default:
        return 'Sandbox offline';
    }
  }

  statusIcon(status: CompilerRunStatus): string {
    switch (status) {
      case 'completed':
        return 'check-circle';
      case 'compile-error':
      case 'runtime-error':
      case 'timeout':
        return 'alert-circle';
      case 'canceled':
        return 'x';
      default:
        return 'info';
    }
  }

  private lastAppliedHtml: string | null = null;

  ngAfterViewChecked(): void {
    const frame = this.htmlPreviewFrameRef()?.nativeElement;
    const html = this.state.lastRun()?.htmlPreview ?? null;
    if (frame && html !== null && html !== this.lastAppliedHtml) {
      // Safe: iframe has sandbox="allow-scripts" with NO allow-same-origin (opaque null origin).
      frame.srcdoc = html;
      this.lastAppliedHtml = html;
    } else if (!frame) {
      this.lastAppliedHtml = null;
    }
  }

  formatMemory(kb: number): string {
    if (kb >= 1024) {
      return `${(kb / 1024).toFixed(1)} MB`;
    }
    return `${kb} KB`;
  }

  copyOutput(text: string): void {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return;
    void navigator.clipboard.writeText(text).then(
      () => this.notify('Output copied to clipboard.'),
      () => this.notify('Could not copy output.')
    );
  }

  async onFormat(): Promise<void> {
    const code = this.currentCode();
    if (!code.trim()) {
      this.notify('Nothing to format yet.');
      return;
    }
    const result = await this.formatService.format(
      code,
      this.activeLanguageId(),
      this.settings().indentSize
    );
    if (!result.changed) {
      this.notify('Code is already formatted.');
      return;
    }
    this.draftService.saveSnapshot({
      activeFilename: this.currentFilename(),
      activeLanguageId: this.activeLanguageId(),
      activeCode: code,
      stdin: this.state.stdin(),
      files: this.state.openFiles(),
      label: 'Before format'
    });
    this.state.setCode(result.code);
    this.scheduleDraftSave();
    this.notify(
      result.engine === 'prettier'
        ? `Formatted with Prettier (${this.settings().indentSize} spaces).`
        : `Formatted indentation (${this.settings().indentSize} spaces).`
    );
  }

  onRestore(): void {
    this.restoreDialogOpen.set(true);
    this.restoreDisclosure.show();
  }

  closeRestoreDialog(): void {
    this.restoreDialogOpen.set(false);
    this.restoreDisclosure.close();
  }

  saveManualSnapshot(): void {
    const saved = this.draftService.saveSnapshot({
      activeFilename: this.currentFilename(),
      activeLanguageId: this.activeLanguageId(),
      activeCode: this.currentCode(),
      stdin: this.state.stdin(),
      files: this.state.openFiles(),
      label: 'Manual save'
    });
    this.notify(saved ? 'Saved snapshot.' : 'Current code matches the latest snapshot.');
  }

  restoreSnapshot(snap: CompilerDraftSnapshot): void {
    this.draftService.saveSnapshot({
      activeFilename: this.currentFilename(),
      activeLanguageId: this.activeLanguageId(),
      activeCode: this.currentCode(),
      stdin: this.state.stdin(),
      files: this.state.openFiles(),
      label: 'Before restore'
    });
    this.state.restoreFiles(snap.files, snap.stdin, snap.filename);
    this.closeRestoreDialog();
    this.notify(`Restored ${snap.filename}.`);
  }

  deleteSnapshot(id: string): void {
    this.draftService.deleteSnapshot(id);
  }

  clearAllSnapshots(): void {
    this.draftService.clearAll();
    this.notify('Cleared saved version history.');
  }

  formatSavedAt(ts: number): string {
    try {
      return new Intl.DateTimeFormat(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      }).format(new Date(ts));
    } catch {
      return new Date(ts).toLocaleString();
    }
  }

  async onShare(): Promise<void> {
    this.shareModalOpen.set(true);
    this.shareDisclosure.show();
    await this.generateShareSnippet();
  }

  closeShareModal(): void {
    this.shareModalOpen.set(false);
    this.shareDisclosure.close();
  }

  async setShareVisibility(isPublic: boolean): Promise<void> {
    if (this.shareIsPublic() === isPublic) return;
    this.shareIsPublic.set(isPublic);
    if (this.shareModalOpen()) {
      await this.generateShareSnippet();
    }
  }

  private async generateShareSnippet(): Promise<void> {
    this.shareBusy.set(true);
    this.shareError.set(null);
    this.shareUrlCopied.set(false);
    this.createdShare.set(null);
    const res = await this.apiService.createSnippet({
      title: this.currentFilename(),
      languageId: this.activeLanguageId(),
      files: this.state.openFiles().map((f) => ({
        filename: f.filename,
        languageId: f.languageId,
        code: f.code
      })),
      stdin: this.state.stdin(),
      isPublic: this.shareIsPublic()
    });
    this.shareBusy.set(false);
    if (!res.ok || !res.data) {
      this.shareError.set(res.error ?? 'Could not create share link right now.');
      return;
    }
    this.createdShare.set(res.data);
  }

  fullShareUrl(path: string): string {
    if (typeof window === 'undefined') return path;
    return `${window.location.origin}${path}`;
  }

  copyShareUrl(path: string): void {
    const url = this.fullShareUrl(path);
    const mark = () => {
      this.shareUrlCopied.set(true);
      setTimeout(() => this.shareUrlCopied.set(false), 2000);
      this.notify('Share link copied to clipboard.');
    };
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(url).then(mark, () => {
        try {
          const ta = document.createElement('textarea');
          ta.value = url;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          ta.remove();
        } catch {}
        mark();
      });
    } else {
      mark();
    }
  }

  async onMySnippets(): Promise<void> {
    this.mySnippetsOpen.set(true);
    this.mySnippetsDisclosure.show();
    this.mySnippetsLoading.set(true);
    this.mySnippetsError.set(null);
    const res = await this.apiService.listMySnippets();
    this.mySnippetsLoading.set(false);
    if (!res.ok || !res.data) {
      this.mySnippets.set([]);
      const needsSignIn = !res.status || res.status === 401 || res.status === 403 || res.status === 500;
      this.mySnippetsError.set(
        needsSignIn
          ? 'Sign in with your Acklet account to view your saved snippets.'
          : (res.error ?? 'Could not load saved snippets right now.')
      );
      return;
    }
    this.mySnippets.set(res.data);
  }

  openSnippetInEditor(s: SnippetResponse): void {
    this.state.restoreFiles(
      s.files.map((f, i) => ({
        id: `snip-${s.id}-${i}`,
        filename: f.filename,
        languageId: f.languageId,
        code: f.code
      })),
      s.stdin ?? '',
      s.files[0]?.filename
    );
    this.mySnippetsOpen.set(false);
    this.notify(`Loaded ${s.title}.`);
  }

  async deleteMySnippet(id: string): Promise<void> {
    const res = await this.apiService.deleteSnippet(id);
    if (!res.ok) {
      this.notify(res.error ?? 'Could not delete snippet.');
      return;
    }
    this.mySnippets.update((list) => list.filter((s) => s.id !== id));
    this.notify('Snippet deleted.');
  }

  // ── Phase 5: Shell (xterm.js real terminal), Packages & Contact ──────
  openShellTab(): void {
    this.outputTab.set('shell');
    this.traceLine.set(null);
    this.stopTracePlay();
    if (typeof requestAnimationFrame !== 'undefined') {
      requestAnimationFrame(() => {
        const term = this.shellTerminalRef();
        if (term?.getMountedState()) {
          term.fit();
          this.ensureShellBanner();
          term.focus();
        }
      });
    }
  }

  onShellTerminalReady(): void {
    const term = this.shellTerminalRef();
    term?.fit();
    this.shellBannerShown = false;
    this.ensureShellBanner();
    term?.focus();
  }

  private shellPromptLabel(): string {
    const cwd = this.shellCwd ? `/project/${this.shellCwd}` : '/project';
    return `\x1b[32macklet@workspace\x1b[0m:\x1b[34m${cwd}\x1b[0m$ `;
  }

  private writeShellPrompt(): void {
    this.shellTerminalRef()?.write(this.shellPromptLabel());
  }

  private ensureShellBanner(): void {
    const term = this.shellTerminalRef();
    if (!term || this.shellBannerShown) return;
    this.shellBannerShown = true;
    const fileCount = this.state.openFiles().length;
    const activeName = this.currentFilename();
    term.writeln(
      `\x1b[36mAcklet Workspace Terminal\x1b[0m \x1b[90m· ${this.activeLanguage().name} · ${fileCount} ${fileCount === 1 ? 'file' : 'files'} (${activeName})\x1b[0m`
    );
    term.writeln(`\x1b[90mType help · ls · cd · pwd · tree · cat · find · run · clear\x1b[0m`);
    this.writeShellPrompt();
  }

  private resolveShellPath(inputPath: string): string {
    const raw = inputPath.trim().replace(/\\/g, '/');
    if (!raw || raw === '~' || raw === '/project' || raw === '/') return '';
    const baseParts = raw.startsWith('/') || raw.startsWith('/project/')
      ? raw.replace(/^\/(?:project\/?)?/, '').split('/')
      : [...(this.shellCwd ? this.shellCwd.split('/') : []), ...raw.split('/')];
    const out: string[] = [];
    for (const part of baseParts) {
      if (!part || part === '.') continue;
      if (part === '..') {
        out.pop();
      } else {
        out.push(part);
      }
    }
    return out.join('/');
  }

  private getProjectRelPaths(): Array<{ path: string; file: CompilerFileTab }> {
    return this.state.openFiles().map((f) => ({
      path: f.folder ? `${f.folder.replace(/^\/+|\/+$/g, '')}/${f.filename}` : f.filename,
      file: f
    }));
  }

  private getKnownFolders(): Set<string> {
    const dirs = new Set<string>();
    for (const { path } of this.getProjectRelPaths()) {
      const parts = path.split('/');
      parts.pop();
      let acc = '';
      for (const p of parts) {
        acc = acc ? `${acc}/${p}` : p;
        dirs.add(acc);
      }
    }
    return dirs;
  }

  private listDirEntries(dirPath: string): { dirs: string[]; files: string[] } {
    const prefix = dirPath ? `${dirPath}/` : '';
    const dirSet = new Set<string>();
    const fileSet = new Set<string>();
    for (const { path } of this.getProjectRelPaths()) {
      if (!path.startsWith(prefix)) continue;
      const rest = path.slice(prefix.length);
      if (!rest) continue;
      const slashIdx = rest.indexOf('/');
      if (slashIdx === -1) {
        fileSet.add(rest);
      } else {
        dirSet.add(rest.slice(0, slashIdx));
      }
    }
    return { dirs: [...dirSet].sort(), files: [...fileSet].sort() };
  }

  async runInShell(targetFile?: CompilerFileTab): Promise<void> {
    const term = this.shellTerminalRef();
    if (!term) return;
    this.interruptShell(false);
    const active = targetFile ?? this.state.activeFile();
    this.shellActiveCode = active.code;
    const lang = this.languages().find((l) => l.id === active.languageId) ?? this.activeLanguage();
    const relPath = active.folder ? `${active.folder}/${active.filename}` : active.filename;
    const projectFiles = this.state.openFiles().map((f) => ({
      filename: f.filename,
      ...(f.folder ? { folder: f.folder } : {}),
      code: f.code
    }));

    term.resetInputLine();
    term.writeln(`\x1b[90m$ ${lang.name} ${relPath}\x1b[0m`);

    if (lang.id === 'python') {
      this.shellPythonLines = [];
      this.shellPythonPrintedLen = 0;
      await this.executePythonShellStep();
      return;
    }

    if (lang.runner === 'server') {
      this.runServerShell(lang.id, active.code, projectFiles);
      return;
    }

    // Browser non-interactive run (JS/TS/R/SQL/HTML)
    this.shellRunning.set(true);
    try {
      const result = await this.codeRunner.run({
        language: lang.id,
        code: active.code,
        stdin: this.state.stdin(),
        filename: active.filename,
        files: projectFiles
      });
      if (result.stdout) term.write(result.stdout.replace(/\r?\n/g, '\r\n'));
      if (result.stderr) term.write(`\x1b[31m${result.stderr.replace(/\r?\n/g, '\r\n')}\x1b[0m`);
      if (result.stdout && !result.stdout.endsWith('\n')) term.write('\r\n');
      term.writeln(`\x1b[90mProcess exited with code ${result.exitCode}\x1b[0m`);
    } finally {
      this.shellRunning.set(false);
      this.shellWaitingInput.set(false);
      this.writeShellPrompt();
    }
  }

  private async executePythonShellStep(): Promise<void> {
    const term = this.shellTerminalRef();
    if (!term) return;
    const runId = ++this.shellPythonRunId;
    this.shellRunning.set(true);
    this.shellWaitingInput.set(false);

    const res = await this.codeRunner.runPythonShell(
      this.shellActiveCode,
      this.shellPythonLines
    );
    if (runId !== this.shellPythonRunId) return;

    const deltaOut = res.stdout.slice(this.shellPythonPrintedLen);
    this.shellPythonPrintedLen = res.stdout.length;
    if (deltaOut) {
      term.write(deltaOut.replace(/\r?\n/g, '\r\n'));
    }
    if (res.stderr) {
      term.write(`\x1b[31m${res.stderr.replace(/\r?\n/g, '\r\n')}\x1b[0m`);
    }

    if (res.needInput) {
      this.shellRunning.set(false);
      this.shellWaitingInput.set(true);
      term.focus();
      return;
    }

    if (deltaOut && !deltaOut.endsWith('\n')) {
      term.write('\r\n');
    }
    this.shellRunning.set(false);
    this.shellWaitingInput.set(false);
    term.writeln(`\x1b[90mProcess exited with code ${res.exitCode}\x1b[0m`);
    this.writeShellPrompt();
  }

  private runServerShell(
    languageId: string,
    code: string,
    files: ReadonlyArray<{ filename: string; folder?: string; code: string }> = []
  ): void {
    const term = this.shellTerminalRef();
    if (!term || typeof WebSocket === 'undefined') return;
    this.shellRunning.set(true);
    this.shellWaitingInput.set(false);

    try {
      const ws = new WebSocket('ws://127.0.0.1:5050/ws/shell');
      this.shellSocket = ws;

      ws.onopen = () => {
        this.shellConnected.set(true);
        ws.send(JSON.stringify({ type: 'run', language: languageId, code, files }));
        term.focus();
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as { type?: string; data?: string; code?: number; killed?: boolean };
          if (msg.type === 'stdout' && msg.data) {
            term.write(msg.data.replace(/\r?\n/g, '\r\n'));
          } else if (msg.type === 'stderr' && msg.data) {
            term.write(`\x1b[31m${msg.data.replace(/\r?\n/g, '\r\n')}\x1b[0m`);
          } else if (msg.type === 'exit') {
            this.shellRunning.set(false);
            this.shellWaitingInput.set(false);
            const label = msg.killed
              ? 'Process interrupted.'
              : `Process exited with code ${msg.code ?? 0}`;
            term.writeln(`\x1b[90m${label}\x1b[0m`);
            this.writeShellPrompt();
            ws.close();
          }
        } catch {
          // Ignore malformed WS frames
        }
      };

      ws.onerror = () => {
        this.shellConnected.set(false);
        this.shellRunning.set(false);
        term.writeln('\x1b[31mTerminal runner is unavailable right now.\x1b[0m');
        this.writeShellPrompt();
      };

      ws.onclose = () => {
        this.shellConnected.set(false);
        this.shellRunning.set(false);
        if (this.shellSocket === ws) {
          this.shellSocket = null;
        }
      };
    } catch {
      this.shellRunning.set(false);
      term.writeln('\x1b[31mCould not connect to the terminal runner.\x1b[0m');
      this.writeShellPrompt();
    }
  }

  onShellLineSubmit(line: string): void {
    const term = this.shellTerminalRef();
    if (!term) return;
    if (this.shellWaitingInput() && this.activeLanguageId() === 'python') {
      this.shellPythonLines.push(line);
      void this.executePythonShellStep();
      return;
    }
    if (this.shellSocket && this.shellSocket.readyState === WebSocket.OPEN && this.shellRunning()) {
      this.shellSocket.send(JSON.stringify({ type: 'stdin', data: `${line}\n` }));
      return;
    }

    const trimmed = line.trim();
    if (!trimmed) {
      this.writeShellPrompt();
      return;
    }

    const parts = trimmed.split(/\s+/);
    const cmd = parts[0].toLowerCase();
    const arg = parts.slice(1).join(' ').trim();

    if (cmd === 'clear' || cmd === 'cls') {
      this.clearShell();
      return;
    }
    if (cmd === 'pwd') {
      term.writeln(this.shellCwd ? `/project/${this.shellCwd}` : '/project');
      this.writeShellPrompt();
      return;
    }
    if (cmd === 'whoami') {
      term.writeln('acklet');
      this.writeShellPrompt();
      return;
    }
    if (cmd === 'echo') {
      term.writeln(arg);
      this.writeShellPrompt();
      return;
    }
    if (cmd === 'help') {
      term.writeln('\x1b[36mWorkspace commands:\x1b[0m');
      term.writeln('  ls [path]     List files and folders in current or target directory');
      term.writeln('  cd <dir>      Change directory (supports nested folders, .., /)');
      term.writeln('  pwd           Print current working directory');
      term.writeln('  tree          Display full nested project file tree');
      term.writeln('  find          List all project file paths');
      term.writeln('  cat <file>    Print contents of any project file');
      term.writeln('  run [file]    Execute active file (or specified file) with full project tree');
      term.writeln('  echo <text>   Print text');
      term.writeln('  clear         Clear terminal output');
      this.writeShellPrompt();
      return;
    }
    if (cmd === 'ls' || cmd === 'dir') {
      const targetArg = parts.slice(1).filter((p) => !p.startsWith('-')).join(' ');
      const targetDir = targetArg ? this.resolveShellPath(targetArg) : this.shellCwd;
      if (targetDir && !this.getKnownFolders().has(targetDir)) {
        const fileHit = this.getProjectRelPaths().find((p) => p.path === targetDir);
        if (fileHit) {
          term.writeln(fileHit.path);
        } else {
          term.writeln(`\x1b[31mls: cannot access '${targetArg}': No such file or directory\x1b[0m`);
        }
        this.writeShellPrompt();
        return;
      }
      const { dirs, files } = this.listDirEntries(targetDir);
      if (dirs.length === 0 && files.length === 0) {
        term.writeln('\x1b[90m(empty directory)\x1b[0m');
      } else {
        const showLong = parts.some((p) => p.startsWith('-') && p.includes('l'));
        if (showLong) {
          for (const d of dirs) term.writeln(`drwxr-xr-x  acklet  \x1b[34m${d}/\x1b[0m`);
          for (const f of files) {
            const full = targetDir ? `${targetDir}/${f}` : f;
            const entry = this.getProjectRelPaths().find((p) => p.path === full);
            const size = entry ? entry.file.code.length : 0;
            term.writeln(`-rw-r--r--  acklet  ${String(size).padStart(5)}  ${f}`);
          }
        } else {
          const formatted = [
            ...dirs.map((d) => `\x1b[34m${d}/\x1b[0m`),
            ...files
          ];
          term.writeln(formatted.join('  '));
        }
      }
      this.writeShellPrompt();
      return;
    }
    if (cmd === 'cd') {
      if (!arg || arg === '~' || arg === '/' || arg === '/project') {
        this.shellCwd = '';
        this.writeShellPrompt();
        return;
      }
      const next = this.resolveShellPath(arg);
      if (next === '' || this.getKnownFolders().has(next)) {
        this.shellCwd = next;
      } else {
        term.writeln(`\x1b[31mcd: ${arg}: No such file or directory\x1b[0m`);
      }
      this.writeShellPrompt();
      return;
    }
    if (cmd === 'find') {
      const prefix = this.shellCwd ? `${this.shellCwd}/` : '';
      const matches = this.getProjectRelPaths()
        .map((p) => p.path)
        .filter((p) => p.startsWith(prefix))
        .sort();
      if (matches.length === 0) term.writeln('\x1b[90m(no files)\x1b[0m');
      else for (const m of matches) term.writeln(`./${m.slice(prefix.length)}`);
      this.writeShellPrompt();
      return;
    }
    if (cmd === 'tree') {
      const rootLabel = this.shellCwd ? `/project/${this.shellCwd}` : '/project';
      term.writeln(`\x1b[34m${rootLabel}\x1b[0m`);
      const printNode = (dir: string, indent: string) => {
        const { dirs, files } = this.listDirEntries(dir);
        const all = [
          ...dirs.map((d) => ({ name: d, isDir: true })),
          ...files.map((f) => ({ name: f, isDir: false }))
        ];
        all.forEach((entry, idx) => {
          const isLast = idx === all.length - 1;
          const branch = isLast ? '└── ' : '├── ';
          const nextIndent = indent + (isLast ? '    ' : '│   ');
          if (entry.isDir) {
            term.writeln(`${indent}${branch}\x1b[34m${entry.name}/\x1b[0m`);
            printNode(dir ? `${dir}/${entry.name}` : entry.name, nextIndent);
          } else {
            term.writeln(`${indent}${branch}${entry.name}`);
          }
        });
      };
      printNode(this.shellCwd, '');
      this.writeShellPrompt();
      return;
    }
    if (cmd === 'cat') {
      if (!arg) {
        term.writeln('\x1b[31mcat: missing file operand\x1b[0m');
        this.writeShellPrompt();
        return;
      }
      const target = this.resolveShellPath(arg);
      const hit = this.getProjectRelPaths().find((p) => p.path === target || p.file.filename === arg);
      if (!hit) {
        term.writeln(`\x1b[31mcat: ${arg}: No such file\x1b[0m`);
      } else {
        const content = hit.file.code.replace(/\r?\n/g, '\r\n');
        term.write(content);
        if (content && !content.endsWith('\n')) term.write('\r\n');
      }
      this.writeShellPrompt();
      return;
    }
    if (cmd === 'run') {
      if (arg) {
        const target = this.resolveShellPath(arg);
        const hit = this.getProjectRelPaths().find((p) => p.path === target || p.file.filename === arg);
        if (!hit) {
          term.writeln(`\x1b[31mrun: ${arg}: No such file\x1b[0m`);
          this.writeShellPrompt();
          return;
        }
        void this.runInShell(hit.file);
        return;
      }
      void this.runInShell();
      return;
    }

    term.writeln(`\x1b[33mCommand not found: ${cmd}\x1b[0m \x1b[90m(type 'help' for workspace commands)\x1b[0m`);
    this.writeShellPrompt();
  }

  interruptShell(logNotice = true): void {
    this.shellPythonRunId += 1;
    const wasActive = this.shellRunning() || this.shellWaitingInput();
    if (this.activeLanguageId() === 'python') {
      this.codeRunner.cancelPythonShell();
    } else {
      this.codeRunner.cancel();
    }
    if (this.shellSocket) {
      if (this.shellSocket.readyState === WebSocket.OPEN) {
        try {
          this.shellSocket.send(JSON.stringify({ type: 'kill' }));
        } catch {}
      }
      this.shellSocket.close();
      this.shellSocket = null;
    }
    this.shellRunning.set(false);
    this.shellWaitingInput.set(false);
    this.shellPythonLines = [];
    this.shellPythonPrintedLen = 0;
    if (logNotice) {
      if (wasActive) {
        this.shellTerminalRef()?.writeln('\x1b[90mProcess interrupted.\x1b[0m');
      }
      this.writeShellPrompt();
    }
  }

  clearShell(): void {
    this.shellTerminalRef()?.clear();
    this.writeShellPrompt();
    this.shellTerminalRef()?.focus();
  }

  jumpToProblem(problem: CompilerProblem): void {
    const target = this.state.openFiles().find(
      (f) => f.filename.toLowerCase() === problem.file.toLowerCase()
    );
    if (target) {
      this.state.selectFileTab(target.id);
    }
    this.state.errorLine.set(problem.line);
    this.mobilePane.set('editor');
    setTimeout(() => this.monacoEditorRef()?.focus(), 0);
  }

  closeMySnippetsModal(): void {
    this.mySnippetsOpen.set(false);
    this.mySnippetsDisclosure.close();
  }

  closePackagesModal(): void {
    this.packagesModalOpen.set(false);
    this.packagesDisclosure.close();
  }

  onPackageInput(value: string): void {
    this.packageQuery.set(value);
    this.packageImportDraft.set(value);
    this.packageImportStatus.set(null);
  }

  async onPackages(): Promise<void> {
    this.packageQuery.set('');
    this.packageImportDraft.set('');
    this.packageImportStatus.set(null);
    this.packagesModalOpen.set(true);
    this.packagesDisclosure.show();
    this.packagesLoading.set(true);
    const manifest = await this.pkgManifestService.loadManifest(this.activeLanguageId());
    this.activePackageManifest.set(manifest);
    this.packagesLoading.set(false);
  }

  manifestPackages(): ReadonlyArray<ApprovedPackageItem> {
    return this.activePackageManifest()?.packages ?? [];
  }

  filteredManifestPackages(): ReadonlyArray<ApprovedPackageItem> {
    const q = this.packageQuery().trim().toLowerCase();
    const list = this.manifestPackages();
    if (!q) return list;
    return list.filter(
      (p) => p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q)
    );
  }

  isPackageInstalled(name: string): boolean {
    return this.pkgManifestService.isEnabled(this.activeLanguageId(), name);
  }

  toggleApprovedPackage(pkg: ApprovedPackageItem): void {
    const enabled = this.pkgManifestService.toggleEnabled(this.activeLanguageId(), pkg.name);
    this.notify(`${enabled ? 'Enabled' : 'Disabled'} ${pkg.name}.`);
  }

  checkAndImportPackage(): void {
    const raw = this.packageImportDraft().trim();
    const manifest = this.activePackageManifest();
    if (!raw || !manifest) return;
    const check = this.pkgManifestService.checkPackageApproval(manifest, raw);
    if (check.approved && check.pkg) {
      this.pkgManifestService.setEnabled(this.activeLanguageId(), check.pkg.name, true);
      this.packageImportDraft.set('');
      this.packageImportStatus.set({
        approved: true,
        name: check.pkg.name,
        message: `Enabled approved package ${check.pkg.name} (v${check.pkg.version}).`
      });
      return;
    }
    this.packageImportStatus.set({
      approved: false,
      name: check.normalized,
      message: `"${check.normalized}" is not approved yet.`
    });
  }

  requestUnapprovedPackage(name: string): void {
    this.packagesModalOpen.set(false);
    this.contactSubject.set(`Request package: ${name} (${this.activeLanguage().name})`);
    this.contactMessage.set(`Please consider approving "${name}" for ${this.activeLanguage().name}.`);
    this.onContact();
  }

  filteredPackages(): CompilerPackageDto[] {
    const q = this.packageQuery().trim().toLowerCase();
    if (!q) return this.packages();
    return this.packages().filter(
      (p) => p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q)
    );
  }

  onContact(): void {
    this.contactError.set(null);
    this.contactModalOpen.set(true);
  }

  async submitContact(event: Event): Promise<void> {
    event.preventDefault();
    this.contactError.set(null);
    this.contactSending.set(true);
    const res = await this.apiService.submitContact({
      name: this.contactName().trim(),
      email: this.contactEmail().trim(),
      subject: this.contactSubject().trim(),
      message: this.contactMessage().trim(),
      languageId: this.activeLanguageId()
    });
    this.contactSending.set(false);
    if (!res.ok) {
      this.contactError.set(res.error ?? 'Could not send message right now.');
      return;
    }
    this.contactModalOpen.set(false);
    this.contactSubject.set('');
    this.contactMessage.set('');
    this.notify(res.data?.message ?? 'Message sent. Thank you!');
  }

  openOutputTab(): void {
    this.outputTab.set('output');
    this.traceLine.set(null);
    this.stopTracePlay();
  }

  // ── Phase 6: Step-by-step Debugger ──────────────────────────────────
  async openDebugTab(): Promise<void> {
    this.outputTab.set('debug');
    this.stopTracePlay();
    this.debugAutoScrollPaused.set(false);
    const langId = this.activeLanguageId();
    if (langId !== 'python') {
      const unsupported = this.traceService.buildUnsupportedTrace(langId);
      this.activeTrace.set(unsupported);
      this.traceIndex.set(0);
      this.traceLine.set(null);
      return;
    }

    this.traceLoading.set(true);
    this.traceLine.set(null);
    try {
      const trace = await this.codeRunner.trace({
        language: langId,
        code: this.currentCode(),
        stdin: this.state.stdin(),
        filename: this.currentFilename()
      });
      if (this.outputTab() !== 'debug' || this.activeLanguageId() !== langId) {
        return;
      }
      this.activeTrace.set(trace);
      this.traceIndex.set(0);
      const firstLine = trace.steps[0]?.line;
      this.traceLine.set(firstLine ?? null);
      this.scheduleDebugScrollSync();
    } finally {
      this.traceLoading.set(false);
    }
  }

  toggleBreakpoint(line: number): void {
    if (!Number.isInteger(line) || line < 1) return;
    const tabId = this.state.activeFileId();
    this.breakpointsByTab.update((map) => {
      const existing = map[tabId] ?? [];
      const next = existing.includes(line)
        ? existing.filter((l) => l !== line)
        : [...existing, line].sort((a, b) => a - b);
      return { ...map, [tabId]: next };
    });
  }

  clearBreakpoints(): void {
    const tabId = this.state.activeFileId();
    this.breakpointsByTab.update((map) => ({ ...map, [tabId]: [] }));
  }

  currentTraceStep() {
    const trace = this.activeTrace();
    if (!trace || trace.steps.length === 0) return null;
    return trace.steps[Math.min(this.traceIndex(), trace.steps.length - 1)] ?? null;
  }

  traceEntries(): Array<{ key: string; value: string; changed: boolean }> {
    const trace = this.activeTrace();
    const idx = this.traceIndex();
    if (!trace || !trace.steps[idx]) return [];
    const cur = trace.steps[idx].locals;
    const prev = idx > 0 ? trace.steps[idx - 1].locals : {};
    return Object.entries(cur).map(([key, value]) => ({
      key,
      value,
      changed: prev[key] !== value
    }));
  }

  traceStackFrames(): ReadonlyArray<string> {
    const step = this.currentTraceStep();
    if (!step) return ['<module>'];
    if (step.stack && step.stack.length > 0) return step.stack;
    return [step.funcName || '<module>'];
  }

  traceStdout(): string {
    const trace = this.activeTrace();
    if (!trace) return '';
    return trace.steps
      .slice(0, this.traceIndex() + 1)
      .map((s) => s.stdoutDelta ?? '')
      .join('');
  }

  restartTrace(): void {
    this.stopTracePlay();
    this.debugAutoScrollPaused.set(false);
    this.setTraceStep(0);
  }

  setTraceStep(idx: number): void {
    const trace = this.activeTrace();
    if (!trace || trace.steps.length === 0) return;
    const clamped = Math.max(0, Math.min(idx, trace.steps.length - 1));
    this.traceIndex.set(clamped);
    this.traceLine.set(trace.steps[clamped].line);
    this.scheduleDebugScrollSync();
  }

  stepTrace(delta: number): void {
    this.setTraceStep(this.traceIndex() + delta);
  }

  continueTrace(): void {
    const trace = this.activeTrace();
    if (!trace || trace.steps.length === 0) return;
    this.stopTracePlay();
    const nextIdx = this.traceService.findNextBreakpointStep(
      trace.steps,
      this.traceIndex(),
      this.activeBreakpoints()
    );
    if (nextIdx >= 0) {
      this.setTraceStep(nextIdx);
      return;
    }
    this.setTraceStep(trace.steps.length - 1);
  }

  setTraceSpeed(speed: 0.5 | 1 | 2): void {
    this.traceSpeed.set(speed);
    if (this.tracePlaying()) {
      this.stopTracePlay();
      this.startTracePlayLoop();
    }
  }

  toggleTracePlay(): void {
    if (this.tracePlaying()) {
      this.stopTracePlay();
      return;
    }
    const trace = this.activeTrace();
    if (!trace || trace.steps.length <= 1) return;
    this.debugAutoScrollPaused.set(false);
    if (this.traceIndex() >= trace.steps.length - 1) {
      this.setTraceStep(0);
    }
    this.startTracePlayLoop();
  }

  onDebugOutputScroll(event: Event): void {
    const el = event.target as HTMLElement | null;
    if (!el) return;
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    this.debugAutoScrollPaused.set(distFromBottom > 24);
  }

  resumeDebugOutputScroll(): void {
    this.debugAutoScrollPaused.set(false);
    const outEl = this.dbgOutputBodyRef()?.nativeElement;
    if (outEl) {
      outEl.scrollTop = outEl.scrollHeight;
    }
  }

  private startTracePlayLoop(): void {
    const speed = this.traceSpeed();
    const intervalMs = speed === 0.5 ? 1100 : speed === 2 ? 275 : 550;
    this.tracePlaying.set(true);
    this.tracePlayTimer = setInterval(() => {
      const t = this.activeTrace();
      if (!t || this.traceIndex() >= t.steps.length - 1) {
        this.stopTracePlay();
        return;
      }
      const nextIdx = this.traceIndex() + 1;
      this.setTraceStep(nextIdx);
      const nextLine = t.steps[nextIdx]?.line;
      if (nextLine && this.activeBreakpoints().includes(nextLine)) {
        this.stopTracePlay();
      }
    }, intervalMs);
  }

  private scheduleDebugScrollSync(): void {
    if (typeof requestAnimationFrame === 'undefined') return;
    requestAnimationFrame(() => {
      if (!this.debugAutoScrollPaused()) {
        const outEl = this.dbgOutputBodyRef()?.nativeElement;
        if (outEl) {
          outEl.scrollTop = outEl.scrollHeight;
        }
      }
      const varsEl = this.dbgVarsBodyRef()?.nativeElement;
      const changedRow = varsEl?.querySelector('tr[data-changed="1"]') as HTMLElement | null;
      if (changedRow) {
        changedRow.scrollIntoView({ block: 'nearest' });
      }
      const stackEl = this.dbgStackBodyRef()?.nativeElement;
      const activeFrame = stackEl?.querySelector('.tc-dbg-stack-item.is-active') as HTMLElement | null;
      if (activeFrame) {
        activeFrame.scrollIntoView({ block: 'nearest' });
      }
    });
  }

  private stopTracePlay(): void {
    this.tracePlaying.set(false);
    if (this.tracePlayTimer) {
      clearInterval(this.tracePlayTimer);
      this.tracePlayTimer = null;
    }
  }

  onDownloadCurrentFile(): void {
    const filename = this.currentFilename();
    const content = this.currentCode();
    if (typeof document === 'undefined') return;
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
    this.notify(`Downloaded ${filename}.`);
  }

  async onDownloadProject(): Promise<void> {
    if (typeof document === 'undefined') return;
    const files = this.state.openFiles();
    if (files.length === 0) return;

    try {
      const JSZipModule = await import('jszip');
      const JSZip = JSZipModule.default ?? JSZipModule;
      const zip = new JSZip();
      for (const file of files) {
        zip.file(file.filename, file.code);
      }
      const stdinVal = this.state.stdin();
      if (stdinVal.trim()) {
        zip.file('stdin.txt', stdinVal);
      }
      const blob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'acklet-project.zip';
      link.click();
      URL.revokeObjectURL(url);
      this.notify(`Downloaded acklet-project.zip (${files.length} ${files.length === 1 ? 'file' : 'files'}).`);
    } catch {
      this.notify('Could not create zip archive. Use Download current file instead.');
    }
  }

  toggleFullscreen(): void {
    if (typeof document === 'undefined') return;
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
      this.isFullscreen.set(true);
    } else {
      document.exitFullscreen?.().catch(() => {});
      this.isFullscreen.set(false);
    }
    setTimeout(() => this.monacoEditorRef()?.layout(), 50);
  }

  @HostListener('document:fullscreenchange')
  onFullscreenChange(): void {
    this.isFullscreen.set(typeof document !== 'undefined' && !!document.fullscreenElement);
  }

  onToggleExpand(fromEscape = false): void {
    if (this.isExpandTransitioning) return;
    const next = !this.state.expanded();
    const reduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const guardMs = reduced ? 0 : 470;
    const resizeMs = reduced ? 0 : 490;

    if (guardMs > 0) {
      this.isExpandTransitioning = true;
    }
    this.state.setExpanded(next);
    this.expandAnnouncement.set(next ? 'Expanded view on' : 'Expanded view off');

    if (this.expandGuardTimer) clearTimeout(this.expandGuardTimer);
    if (guardMs > 0) {
      this.expandGuardTimer = setTimeout(() => {
        this.isExpandTransitioning = false;
        this.expandGuardTimer = null;
      }, guardMs);
    }

    // Trigger a single editor layout pass once transition finishes (fallback if transitionend doesn't fire)
    if (this.expandResizeTimer) clearTimeout(this.expandResizeTimer);
    this.expandResizeTimer = setTimeout(() => {
      this.relayoutEditor();
      this.expandResizeTimer = null;
    }, resizeMs);

    // Keep focus where it was when entering expanded mode; return focus to button on exit
    if (!next && fromEscape) {
      setTimeout(() => this.expandToggleBtnRef()?.nativeElement.focus(), 0);
    }
  }

  onLayoutTransitionEnd(event: TransitionEvent): void {
    if (event.target !== event.currentTarget) return;
    if (event.propertyName !== 'height' && event.propertyName !== 'transform') return;
    if (this.expandResizeTimer) {
      clearTimeout(this.expandResizeTimer);
      this.expandResizeTimer = null;
    }
    this.relayoutEditor();
  }

  private relayoutEditor(): void {
    this.monacoEditorRef()?.layout();
    this.shellTerminalRef()?.fit();
  }

  shouldExitExpandedOnEscape(event: KeyboardEvent): boolean {
    if (!this.state.expanded() || event.defaultPrevented) return false;
    if (this.compilerMenuRef()?.disclosure.open()) return false;
    if (typeof document !== 'undefined') {
      if (
        document.querySelector(
          '.find-widget.visible, .suggest-widget.visible, .parameter-hints-widget.visible, .rename-box, .monaco-menu-container, [role="dialog"], .ts-settings-modal, .ts-command-palette'
        )
      ) {
        return false;
      }
    }
    return true;
  }

  @HostListener('window:resize')
  onWindowResize(): void {
    this.shellTerminalRef()?.fit();
    if (this.state.expanded()) {
      this.monacoEditorRef()?.layout();
    }
  }

  toggleExplorer(): void {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      this.mobileExplorerOpen.update((v) => !v);
      return;
    }
    this.settingsService.toggleExplorer();
    setTimeout(() => this.relayoutEditor(), 230);
  }

  toggleOutputPanel(): void {
    this.settingsService.toggleOutput();
    setTimeout(() => this.relayoutEditor(), 280);
  }

  onExplorerFileSelect(file: CompilerFileTab): void {
    this.selectTab(file);
    this.mobileExplorerOpen.set(false);
    this.mobilePane.set('editor');
  }

  openLanguagePicker(): void {
    this.languagePickerOpen.set(true);
    this.langPickerDisclosure.show();
  }

  closeLanguagePicker(): void {
    this.languagePickerOpen.set(false);
    this.langPickerDisclosure.close();
    setTimeout(() => this.moreLangTriggerRef()?.nativeElement.focus(), 0);
  }

  onPickerLanguageSelected(langId: string): void {
    const lang = this.languages().find((l) => l.id === langId && l.status === 'active');
    this.closeLanguagePicker();
    if (!lang) return;
    if (lang.id === this.activeLanguageId()) return;
    if (this.state.isFileDirty(this.state.activeFile())) {
      this.pendingLanguageSwitch.set(lang);
      return;
    }
    this.state.selectLanguage(lang);
    this.onAfterLanguageSwitched();
  }

  confirmNewFileForLanguage(lang: CompilerLanguage): void {
    this.pendingLanguageSwitch.set(null);
    this.state.addNewFile(lang.id);
    this.onAfterLanguageSwitched();
  }

  confirmReplaceWithLanguage(lang: CompilerLanguage): void {
    this.pendingLanguageSwitch.set(null);
    this.state.replaceActiveFileWithLanguage(lang);
    this.onAfterLanguageSwitched();
  }

  private onAfterLanguageSwitched(): void {
    this.editingTabId.set(null);
    this.stopTracePlay();
    this.traceLine.set(null);
    this.stdinRequestedByError.set(false);
    this.stdinDismissed.set(false);
    this.scheduleStdinCheck(this.activeLanguageId(), this.currentCode(), true);
    if (this.outputTab() === 'debug') {
      void this.openDebugTab();
    } else {
      this.activeTrace.set(null);
      this.traceIndex.set(0);
    }
    this.scheduleDraftSave();
  }

  requestCloseTab(tabId: string): void {
    const file = this.state.openFiles().find((f) => f.id === tabId);
    if (!file || this.state.openFiles().length <= 1) return;
    if (this.state.isFileDirty(file)) {
      this.pendingDeleteFile.set(file);
      return;
    }
    this.closeTab(tabId);
  }

  confirmDeleteFile(tabId: string): void {
    this.pendingDeleteFile.set(null);
    this.closeTab(tabId);
  }

  onExplorerCreateNamedFile(event: { name: string; folder?: string }): void {
    const res = this.state.createNamedFile(event.name, event.folder);
    if (!res.ok) {
      this.notify(res.error ?? 'Could not create file.');
      return;
    }
    this.mobileExplorerOpen.set(false);
    this.scheduleDraftSave();
  }

  onExplorerCreateFolder(name: string): void {
    const res = this.state.addFolder(name);
    if (!res.ok) {
      this.notify(res.error ?? 'Could not create folder.');
    }
  }

  onExplorerRenameFolder(event: { oldName: string; newName: string }): void {
    const res = this.state.renameFolder(event.oldName, event.newName);
    if (!res.ok) {
      this.notify(res.error ?? 'Could not rename folder.');
      return;
    }
    this.notify(`Renamed folder to ${res.name}.`);
    this.scheduleDraftSave();
  }

  onExplorerRenameFile(event: { id: string; name: string }): void {
    const check = this.state.validateFileName(event.name, event.id);
    if (!check.ok) {
      this.notify(check.error ?? 'Invalid file name.');
      return;
    }
    const prevActive = this.state.activeFileId();
    this.state.selectFileTab(event.id);
    const { changedLanguageTo } = this.state.setFilename(event.name);
    if (prevActive !== event.id) {
      this.state.selectFileTab(prevActive);
    }
    if (changedLanguageTo) {
      this.notify(`Switched syntax to ${changedLanguageTo.name}.`);
    }
    this.scheduleDraftSave();
  }

  onExplorerDuplicateFile(fileId: string): void {
    const copy = this.state.duplicateFileTab(fileId);
    if (copy) {
      this.notify(`Duplicated as ${copy.filename}.`);
      this.scheduleDraftSave();
    }
  }

  onExplorerPointerDown(event: PointerEvent): void {
    const handle = event.currentTarget as HTMLElement | null;
    handle?.setPointerCapture?.(event.pointerId);
    this.isDraggingExplorer = true;
    this.explorerDragStartX = event.clientX;
    this.explorerDragStartW = this.settings().explorerWidth;
  }

  onExplorerPointerMove(event: PointerEvent): void {
    if (!this.isDraggingExplorer) return;
    const delta = event.clientX - this.explorerDragStartX;
    this.settingsService.setExplorerWidth(this.explorerDragStartW + delta);
    this.relayoutEditor();
  }

  onExplorerPointerUp(event: PointerEvent): void {
    if (!this.isDraggingExplorer) return;
    const handle = event.currentTarget as HTMLElement | null;
    try {
      handle?.releasePointerCapture?.(event.pointerId);
    } catch {}
    this.isDraggingExplorer = false;
    this.relayoutEditor();
  }

  onExplorerDividerKeyDown(event: KeyboardEvent): void {
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      this.settingsService.setExplorerWidth(this.settings().explorerWidth - 16);
      this.relayoutEditor();
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      this.settingsService.setExplorerWidth(this.settings().explorerWidth + 16);
      this.relayoutEditor();
    }
  }

  resetExplorerWidth(): void {
    this.settingsService.setExplorerWidth(COMPILER_LIMITS.defaultExplorerWidth);
    this.relayoutEditor();
  }

  @HostListener('window:keydown', ['$event'])
  onGlobalKeyDown(event: KeyboardEvent): void {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'b' && !event.shiftKey && !event.altKey) {
      event.preventDefault();
      this.toggleExplorer();
      return;
    }
    if (event.key === 'F11') {
      event.preventDefault();
      this.toggleFullscreen();
      return;
    }
    if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLowerCase() === 'f') {
      event.preventDefault();
      void this.onFormat();
      return;
    }
    if (event.key === 'Escape' && this.closeAnyOpenDialog()) {
      event.preventDefault();
      return;
    }
    if (event.key === 'Escape' && this.shouldExitExpandedOnEscape(event)) {
      event.preventDefault();
      this.onToggleExpand(true);
    }
  }

  private closeAnyOpenDialog(): boolean {
    if (this.pendingLanguageSwitch()) {
      this.pendingLanguageSwitch.set(null);
      return true;
    }
    if (this.pendingDeleteFile()) {
      this.pendingDeleteFile.set(null);
      return true;
    }
    if (this.languagePickerOpen()) {
      this.closeLanguagePicker();
      return true;
    }
    if (this.mobileExplorerOpen()) {
      this.mobileExplorerOpen.set(false);
      return true;
    }
    if (this.restoreDialogOpen()) {
      this.closeRestoreDialog();
      return true;
    }
    if (this.shareModalOpen()) {
      this.closeShareModal();
      return true;
    }
    if (this.mySnippetsOpen()) {
      this.closeMySnippetsModal();
      return true;
    }
    if (this.packagesModalOpen()) {
      this.closePackagesModal();
      return true;
    }
    if (this.contactModalOpen()) {
      this.contactModalOpen.set(false);
      return true;
    }
    return false;
  }

  // Draggable split pane handlers
  onDividerPointerDown(event: PointerEvent): void {
    const target = event.currentTarget as HTMLElement;
    target.setPointerCapture?.(event.pointerId);
    this.isDragging.set(true);
  }

  onDividerPointerMove(event: PointerEvent): void {
    if (!this.isDragging()) return;
    const container = this.splitContainerRef()?.nativeElement;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = ((event.clientX - rect.left) / rect.width) * 100;
    this.settingsService.setSplitRatio(pct);
  }

  onDividerPointerUp(event: PointerEvent): void {
    if (!this.isDragging()) return;
    const target = event.currentTarget as HTMLElement;
    target.releasePointerCapture?.(event.pointerId);
    this.isDragging.set(false);
    this.monacoEditorRef()?.layout();
  }

  onDividerKeyDown(event: KeyboardEvent): void {
    const current = this.settings().splitRatio;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      this.settingsService.setSplitRatio(current - 2);
      this.monacoEditorRef()?.layout();
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      this.settingsService.setSplitRatio(current + 2);
      this.monacoEditorRef()?.layout();
    } else if (event.key === 'Home') {
      event.preventDefault();
      this.resetSplitRatio();
    }
  }

  resetSplitRatio(): void {
    this.settingsService.setSplitRatio(COMPILER_LIMITS.defaultSplitRatio);
    this.monacoEditorRef()?.layout();
  }

  private notify(message: string): void {
    if (this.toastService) {
      this.toastService.show('info', message, { durationMs: 3200 });
      return;
    }
    this.notice.set(message);
    if (this.noticeTimer) clearTimeout(this.noticeTimer);
    this.noticeTimer = setTimeout(() => {
      this.notice.set(null);
      this.noticeTimer = null;
    }, 3200);
  }
}
