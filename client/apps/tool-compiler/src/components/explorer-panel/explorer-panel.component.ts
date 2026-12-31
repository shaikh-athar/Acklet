// apps/tool-compiler/src/components/explorer-panel/explorer-panel.component.ts
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  computed,
  inject,
  input,
  output,
  signal,
  viewChildren
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { ToolI18nService, TsIconComponent, TsTooltipDirective, createAnimatedDisclosure } from '@acklet/tool-shell';
import { CompilerFileTab } from '../../services/compiler-state.service';
import { LangIconComponent } from '../lang-icon/lang-icon.component';
import { trCompiler } from '../../config/compiler-i18n.util';

@Component({
  selector: 'tc-explorer-panel',
  standalone: true,
  imports: [CommonModule, TsIconComponent, TsTooltipDirective, LangIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <aside class="tc-exp" [attr.aria-label]="tr('explorerTitle', 'Explorer')">
      <header class="tc-exp-head">
        <span class="tc-exp-title">{{ tr('explorerTitle', 'Explorer') }}</span>
        <div class="tc-exp-actions">
          <button
            type="button"
            class="tc-exp-icon-btn"
            (click)="startCreateFile()"
            [attr.aria-label]="tr('newFile', 'New file')"
            [tsTooltip]="tr('newFile', 'New file')"
            tooltipPosition="bottom"
          >
            <ts-icon name="file-plus" [size]="14" />
          </button>
          <button
            type="button"
            class="tc-exp-icon-btn"
            (click)="startCreateFolder()"
            [attr.aria-label]="tr('newFolder', 'New folder')"
            [tsTooltip]="tr('newFolder', 'New folder')"
            tooltipPosition="bottom"
          >
            <ts-icon name="folder-plus" [size]="14" />
          </button>
          <button
            type="button"
            class="tc-exp-icon-btn"
            (click)="toggleCollapseAll()"
            [attr.aria-label]="allFoldersCollapsed() ? tr('expandAll', 'Expand all') : tr('collapseAll', 'Collapse all')"
            [tsTooltip]="allFoldersCollapsed() ? tr('expandAll', 'Expand all') : tr('collapseAll', 'Collapse all')"
            tooltipPosition="bottom"
          >
            <ts-icon [name]="allFoldersCollapsed() ? 'chevrons-up-down' : 'chevrons-down-up'" [size]="14" />
          </button>
        </div>
      </header>

      <div class="tc-exp-body">
        @if (creatingFile()) {
          <div class="tc-exp-create-box">
            <input
              type="text"
              class="tc-exp-rename-input"
              [placeholder]="tr('newFilePlaceholder', 'e.g. helper.py')"
              [value]="newNameDraft()"
              (input)="onNewNameInput($any($event.target).value)"
              (keydown.enter)="commitCreateFile()"
              (keydown.escape)="cancelCreate()"
              [attr.aria-label]="tr('newFile', 'New file')"
            />
            @if (inlineError()) {
              <p class="tc-exp-err" role="alert">{{ inlineError() }}</p>
            }
          </div>
        }

        @if (creatingFolder()) {
          <div class="tc-exp-create-box">
            <input
              type="text"
              class="tc-exp-rename-input"
              [placeholder]="tr('newFolderPlaceholder', 'e.g. src')"
              [value]="newNameDraft()"
              (input)="onNewNameInput($any($event.target).value)"
              (keydown.enter)="commitCreateFolder()"
              (keydown.escape)="cancelCreate()"
              [attr.aria-label]="tr('newFolder', 'New folder')"
            />
            @if (inlineError()) {
              <p class="tc-exp-err" role="alert">{{ inlineError() }}</p>
            }
          </div>
        }

        @if (files().length === 0 && folders().length === 0 && !creatingFile() && !creatingFolder()) {
          <div class="tc-exp-empty">
            <p>{{ tr('explorerEmpty', 'No files yet. Click + to create one.') }}</p>
          </div>
        } @else {
          <ul
            class="tc-exp-tree"
            role="tree"
            aria-label="Project files"
            (keydown)="onTreeKeyDown($event)"
          >
            @for (folder of folders(); track folder) {
              <li
                role="treeitem"
                class="tc-exp-row tc-exp-folder"
                tabindex="0"
                [attr.aria-expanded]="!collapsedFolders().has(folder)"
                (click)="toggleFolder(folder)"
                (dblclick)="startRenameFolder($event, folder)"
              >
                <ts-icon
                  [name]="collapsedFolders().has(folder) ? 'chevron-right' : 'chevron-down'"
                  [size]="13"
                />
                <ts-icon name="folder" [size]="14" />
                @if (editingFolderName() === folder) {
                  <input
                    type="text"
                    class="tc-exp-rename-input"
                    [value]="renameDraft()"
                    (input)="renameDraft.set($any($event.target).value)"
                    (keydown.enter)="commitRenameFolder($event, folder)"
                    (keydown.escape)="cancelRename($event)"
                    (blur)="commitRenameFolder($event, folder)"
                    (click)="$event.stopPropagation()"
                    aria-label="Rename folder"
                  />
                } @else {
                  <span class="tc-exp-name">{{ folder }}</span>
                }
              </li>

              @if (!collapsedFolders().has(folder)) {
                @for (file of filesInFolder(folder); track file.id) {
                  <li
                    #treeItem
                    role="treeitem"
                    class="tc-exp-row is-nested"
                    [class.is-active]="file.id === activeFileId()"
                    [attr.aria-selected]="file.id === activeFileId()"
                    [tabindex]="file.id === activeFileId() ? 0 : -1"
                    (click)="onFileClick(file)"
                    (contextmenu)="openContextMenu($event, file)"
                    (keydown.enter)="onFileEnter($event, file)"
                  >
                    <tc-lang-icon [lang]="file.languageId" [size]="14" />
                    @if (editingFileId() === file.id) {
                      <span class="tc-exp-rename-wrap" (click)="$event.stopPropagation()">
                        <input
                          type="text"
                          class="tc-exp-rename-input borderless-input no-focus-ring"
                          [value]="renameDraft()"
                          [style.width.ch]="Math.max(1, renameDraft().length)"
                          (input)="renameDraft.set($any($event.target).value)"
                          (keydown.enter)="commitRename($event, file)"
                          (keydown.escape)="cancelRename($event)"
                          (blur)="commitRename($event, file)"
                          aria-label="Rename file"
                        />
                        @if (renameExt()) {
                          <span class="tc-exp-rename-ext">{{ renameExt() }}</span>
                        }
                      </span>
                    } @else {
                      <span class="tc-exp-name">{{ file.filename }}</span>
                      <button
                        type="button"
                        class="tc-exp-more-btn"
                        [attr.aria-label]="'File actions for ' + file.filename"
                        [attr.aria-expanded]="menuFileId() === file.id"
                        aria-haspopup="menu"
                        (click)="openMenuFromButton($event, file)"
                      >
                        <ts-icon name="ellipsis-vertical" [size]="13" />
                      </button>
                    }
                  </li>
                }
              }
            }

            @for (file of rootFiles(); track file.id) {
              <li
                #treeItem
                role="treeitem"
                class="tc-exp-row"
                [class.is-active]="file.id === activeFileId()"
                [attr.aria-selected]="file.id === activeFileId()"
                [tabindex]="file.id === activeFileId() ? 0 : -1"
                (click)="onFileClick(file)"
                (contextmenu)="openContextMenu($event, file)"
                (keydown.enter)="onFileEnter($event, file)"
              >
                <tc-lang-icon [lang]="file.languageId" [size]="14" />

                @if (editingFileId() === file.id) {
                  <span class="tc-exp-rename-wrap" (click)="$event.stopPropagation()">
                    <input
                      type="text"
                      class="tc-exp-rename-input borderless-input no-focus-ring"
                      [value]="renameDraft()"
                      [style.width.ch]="Math.max(1, renameDraft().length)"
                      (input)="renameDraft.set($any($event.target).value)"
                      (keydown.enter)="commitRename($event, file)"
                      (keydown.escape)="cancelRename($event)"
                      (blur)="commitRename($event, file)"
                      aria-label="Rename file"
                    />
                    @if (renameExt()) {
                      <span class="tc-exp-rename-ext">{{ renameExt() }}</span>
                    }
                  </span>
                } @else {
                  <span class="tc-exp-name">{{ file.filename }}</span>
                  <button
                    type="button"
                    class="tc-exp-more-btn"
                    [attr.aria-label]="'File actions for ' + file.filename"
                    [attr.aria-expanded]="menuFileId() === file.id"
                    aria-haspopup="menu"
                    (click)="openMenuFromButton($event, file)"
                  >
                    <ts-icon name="ellipsis-vertical" [size]="13" />
                  </button>
                }
              </li>
            }
          </ul>
        }
      </div>

      @if (menuDisclosure.rendered() && menuFileId(); as openId) {
        <div
          class="tc-exp-ctx"
          [class.is-closing]="menuDisclosure.closing()"
          role="menu"
          [attr.aria-label]="tr('fileActions', 'File actions')"
          [style.top.px]="menuPos().y"
          [style.left.px]="menuPos().x"
          (click)="$event.stopPropagation()"
        >
          <button type="button" class="tc-exp-ctx-item" role="menuitem" (click)="triggerRename(openId)">
            <ts-icon name="pencil" [size]="13" />
            <span>{{ tr('rename', 'Rename') }}</span>
          </button>
          <button type="button" class="tc-exp-ctx-item" role="menuitem" (click)="triggerDuplicate(openId)">
            <ts-icon name="copy-plus" [size]="13" />
            <span>{{ tr('duplicate', 'Duplicate') }}</span>
          </button>
          <button
            type="button"
            class="tc-exp-ctx-item is-danger"
            role="menuitem"
            [disabled]="files().length <= 1"
            (click)="triggerDelete(openId)"
          >
            <ts-icon name="trash-2" [size]="13" />
            <span>{{ tr('delete', 'Delete') }}</span>
          </button>
        </div>
      }
    </aside>
  `,
  styles: [`
    :host {
      display: flex;
      height: 100%;
      min-height: 0;
      min-width: 0;
      width: 100%;
    }

    .tc-exp {
      position: relative;
      display: flex;
      flex-direction: column;
      flex: 1 1 auto;
      min-height: 0;
      min-width: 0;
      background: var(--tc-bg-chrome);
      color: var(--tc-text);
      overflow: hidden;
      user-select: none;
    }

    .tc-exp-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      height: 40px;
      padding: 0 8px 0 12px;
      border-bottom: 1px solid var(--tc-border);
      flex-shrink: 0;
    }

    .tc-exp-title {
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--tc-text-muted);
    }

    .tc-exp-actions {
      display: inline-flex;
      align-items: center;
      gap: 2px;
    }

    .tc-exp-icon-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 24px;
      height: 24px;
      border: none;
      border-radius: 5px;
      background: transparent;
      color: var(--tc-text-muted);
      cursor: pointer;
    }

    .tc-exp-icon-btn:hover {
      background: var(--tc-bg-hover);
      color: var(--tc-text);
    }

    .tc-exp-icon-btn:focus-visible,
    .tc-exp-row:focus-visible,
    .tc-exp-more-btn:focus-visible,
    .tc-exp-ctx-item:focus-visible {
      outline: 2px solid var(--tc-accent);
      outline-offset: -1px;
    }

    .tc-exp-body {
      flex: 1 1 0%;
      min-height: 0;
      overflow-y: auto;
      padding: 6px 4px;
      scrollbar-width: none;
    }

    .tc-exp-body::-webkit-scrollbar {
      display: none;
    }

    .tc-exp-create-box {
      padding: 4px 6px 6px;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .tc-exp-err {
      margin: 0;
      font-size: 11px;
      color: var(--tc-error-glyph);
    }

    .tc-exp-empty {
      padding: 18px 12px;
      font-size: 12px;
      color: var(--tc-text-muted);
      text-align: center;
    }

    .tc-exp-empty p {
      margin: 0;
    }

    .tc-exp-tree {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 1px;
    }

    .tc-exp-row {
      position: relative;
      display: flex;
      align-items: center;
      gap: 7px;
      height: 28px;
      padding: 0 6px 0 10px;
      border-radius: 6px;
      font-size: 12.5px;
      color: var(--tc-text-muted);
      cursor: pointer;
      transition: background 100ms ease, color 100ms ease;
    }

    .tc-exp-row.is-nested {
      padding-left: 24px;
    }

    .tc-exp-row:hover {
      background: var(--tc-bg-hover);
      color: var(--tc-text);
    }

    .tc-exp-row.is-active {
      background: var(--tc-accent-soft);
      color: var(--tc-text);
      font-weight: 600;
    }

    .tc-exp-name {
      flex: 1 1 auto;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .tc-exp-more-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 20px;
      height: 20px;
      border: none;
      outline: none;
      border-radius: 4px;
      background: transparent;
      color: var(--tc-text-muted);
      opacity: 0;
      cursor: pointer;
      flex-shrink: 0;
    }

    .tc-exp-row:hover .tc-exp-more-btn,
    .tc-exp-row.is-active .tc-exp-more-btn,
    .tc-exp-more-btn:focus-visible {
      opacity: 1;
    }

    .tc-exp-more-btn:focus-visible {
      outline: 2px solid var(--tc-accent);
      outline-offset: -1px;
    }

    .tc-exp-more-btn:hover {
      background: var(--tc-bg-panel);
      color: var(--tc-text);
    }

    .tc-exp-rename-wrap {
      display: inline-flex;
      align-items: center;
      flex: 1 1 auto;
      min-width: 0;
    }

    .tc-exp-rename-wrap .tc-exp-rename-input {
      flex: 0 1 auto;
      width: auto;
      min-width: 1ch;
    }

    .tc-exp-rename-ext {
      font-family: var(--tc-mono);
      font-size: 12px;
      color: var(--tc-text-muted);
      flex-shrink: 0;
      user-select: none;
    }

    .tc-exp-rename-input {
      flex: 1 1 auto;
      min-width: 0;
      width: 100%;
      box-sizing: border-box;
      height: 22px;
      padding: 0;
      margin: 0;
      border: none;
      background: transparent;
      color: var(--tc-text);
      font-family: var(--tc-mono);
      font-size: 12px;
      outline: none;
      box-shadow: none;
    }

    .tc-exp-rename-input:focus,
    .tc-exp-rename-input:focus-visible {
      border: none;
      outline: none;
      box-shadow: none;
    }

    .tc-exp-ctx {
      position: absolute;
      z-index: 80;
      min-width: 148px;
      padding: 4px;
      border-radius: 9px;
      border: 1px solid var(--tc-border-strong);
      background: var(--tc-bg-chrome);
      box-shadow: 0 12px 28px rgba(0, 0, 0, 0.24);
      display: flex;
      flex-direction: column;
      gap: 1px;
      transform-origin: top right;
      animation: tcExpCtxIn 150ms cubic-bezier(0.2, 0.8, 0.2, 1) forwards;
    }

    .tc-exp-ctx.is-closing {
      pointer-events: none;
      animation: tcExpCtxOut 130ms cubic-bezier(0.4, 0, 1, 1) forwards;
    }

    @keyframes tcExpCtxIn {
      from {
        opacity: 0;
        transform: translateY(-6px) scale(0.95);
      }
      to {
        opacity: 1;
        transform: translateY(0) scale(1);
      }
    }

    @keyframes tcExpCtxOut {
      from {
        opacity: 1;
        transform: translateY(0) scale(1);
      }
      to {
        opacity: 0;
        transform: translateY(-4px) scale(0.95);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .tc-exp-ctx,
      .tc-exp-ctx.is-closing {
        animation-duration: 60ms;
      }
    }

    .tc-exp-ctx-item {
      display: flex;
      align-items: center;
      gap: 8px;
      width: 100%;
      padding: 6px 9px;
      border: none;
      border-radius: 6px;
      background: transparent;
      color: var(--tc-text);
      font-family: inherit;
      font-size: 12.5px;
      font-weight: 500;
      text-align: left;
      cursor: pointer;
    }

    .tc-exp-ctx-item:hover:not(:disabled) {
      background: var(--tc-bg-hover);
    }

    .tc-exp-ctx-item.is-danger {
      color: var(--tc-error-glyph);
    }

    .tc-exp-ctx-item:disabled {
      opacity: 0.4;
      cursor: default;
    }
  `]
})
export class ExplorerPanelComponent implements OnDestroy {
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly i18n = inject(ToolI18nService, { optional: true });
  private readonly treeItemRefs = viewChildren<ElementRef<HTMLLIElement>>('treeItem');

  tr(key: string, fallback: string): string {
    return trCompiler(this.i18n, key, fallback);
  }

  readonly files = input<ReadonlyArray<CompilerFileTab>>([]);
  readonly folders = input<ReadonlyArray<string>>([]);
  readonly activeFileId = input<string>('');

  readonly fileSelect = output<CompilerFileTab>();
  readonly createNamedFile = output<{ name: string; folder?: string }>();
  readonly createFolder = output<string>();
  readonly renameFolder = output<{ oldName: string; newName: string }>();
  readonly renameFile = output<{ id: string; name: string }>();
  readonly duplicateFile = output<string>();
  readonly deleteFile = output<string>();

  readonly collapsedFolders = signal<Set<string>>(new Set());
  readonly allFoldersCollapsed = computed<boolean>(() => {
    const list = this.folders();
    if (list.length === 0) return false;
    const collapsed = this.collapsedFolders();
    return list.every((f) => collapsed.has(f));
  });
  readonly menuDisclosure = createAnimatedDisclosure(140);
  readonly menuFileId = signal<string | null>(null);
  readonly menuPos = signal<{ x: number; y: number }>({ x: 8, y: 44 });

  ngOnDestroy(): void {
    this.menuDisclosure.destroy();
  }
  readonly editingFileId = signal<string | null>(null);
  readonly editingFolderName = signal<string | null>(null);
  readonly renameDraft = signal<string>('');
  readonly renameExt = signal<string>('');
  readonly Math = Math;

  readonly creatingFile = signal<boolean>(false);
  readonly creatingFolder = signal<boolean>(false);
  readonly newNameDraft = signal<string>('');
  readonly inlineError = signal<string | null>(null);

  rootFiles(): ReadonlyArray<CompilerFileTab> {
    const folderSet = new Set(this.folders());
    return this.files().filter((f) => !f.folder || !folderSet.has(f.folder));
  }

  filesInFolder(folder: string): ReadonlyArray<CompilerFileTab> {
    return this.files().filter((f) => f.folder === folder);
  }

  startCreateFile(): void {
    this.creatingFolder.set(false);
    this.creatingFile.set(true);
    this.newNameDraft.set('');
    this.inlineError.set(null);
    this.focusInlineInput();
  }

  startCreateFolder(): void {
    this.creatingFile.set(false);
    this.creatingFolder.set(true);
    this.newNameDraft.set('');
    this.inlineError.set(null);
    this.focusInlineInput();
  }

  onNewNameInput(val: string): void {
    this.newNameDraft.set(val);
    if (this.inlineError()) this.inlineError.set(null);
  }

  commitCreateFile(): void {
    const raw = this.newNameDraft().trim();
    if (!raw) {
      this.inlineError.set('Enter a file name.');
      return;
    }
    if (/[/\\:*?"<>|]/.test(raw)) {
      this.inlineError.set('Invalid characters in file name.');
      return;
    }
    if (this.files().some((f) => f.filename.toLowerCase() === raw.toLowerCase())) {
      this.inlineError.set('A file with this name already exists.');
      return;
    }
    this.creatingFile.set(false);
    this.newNameDraft.set('');
    this.inlineError.set(null);
    this.createNamedFile.emit({ name: raw });
  }

  commitCreateFolder(): void {
    const raw = this.newNameDraft().trim();
    if (!raw) {
      this.inlineError.set('Enter a folder name.');
      return;
    }
    if (/[/\\:*?"<>|]/.test(raw)) {
      this.inlineError.set('Invalid characters in folder name.');
      return;
    }
    if (this.folders().some((f) => f.toLowerCase() === raw.toLowerCase())) {
      this.inlineError.set('A folder with this name already exists.');
      return;
    }
    this.creatingFolder.set(false);
    this.newNameDraft.set('');
    this.inlineError.set(null);
    this.createFolder.emit(raw);
  }

  cancelCreate(): void {
    this.creatingFile.set(false);
    this.creatingFolder.set(false);
    this.newNameDraft.set('');
    this.inlineError.set(null);
  }

  onFileClick(file: CompilerFileTab): void {
    this.closeMenu();
    this.fileSelect.emit(file);
  }

  onFileEnter(event: Event, file: CompilerFileTab): void {
    if (this.editingFileId() === file.id) return;
    event.preventDefault();
    this.fileSelect.emit(file);
  }

  toggleFolder(name: string): void {
    this.collapsedFolders.update((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  }

  toggleCollapseAll(): void {
    if (this.allFoldersCollapsed()) {
      this.collapsedFolders.set(new Set());
    } else {
      this.collapsedFolders.set(new Set(this.folders()));
    }
  }

  collapseAll(): void {
    this.collapsedFolders.set(new Set(this.folders()));
  }

  startRenameFolder(event: MouseEvent, folder: string): void {
    event.stopPropagation();
    this.renameDraft.set(folder);
    this.editingFolderName.set(folder);
    this.focusInlineInput();
  }

  commitRenameFolder(event: Event, oldName: string): void {
    event.stopPropagation();
    if (this.editingFolderName() !== oldName) return;
    const next = this.renameDraft().trim();
    this.editingFolderName.set(null);
    if (next && next !== oldName && !/[/\\:*?"<>|]/.test(next)) {
      this.renameFolder.emit({ oldName, newName: next });
    }
  }

  openContextMenu(event: MouseEvent, file: CompilerFileTab): void {
    event.preventDefault();
    event.stopPropagation();
    this.positionMenu(event.clientX, event.clientY, file.id);
  }

  openMenuFromButton(event: MouseEvent, file: CompilerFileTab): void {
    event.stopPropagation();
    if (this.menuDisclosure.open() && this.menuFileId() === file.id) {
      this.closeMenu();
      return;
    }
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    this.positionMenu(rect.right - 148, rect.bottom + 4, file.id);
  }

  private positionMenu(viewportX: number, viewportY: number, fileId: string): void {
    const expEl = this.host.nativeElement.querySelector('.tc-exp') as HTMLElement | null;
    const hostRect = expEl?.getBoundingClientRect() ?? { left: 0, top: 0, width: 220, height: 400 };
    const menuW = 152;
    const menuH = 122;
    const relX = viewportX - hostRect.left;
    const relY = viewportY - hostRect.top;
    const maxX = Math.max(6, hostRect.width - menuW - 6);
    const maxY = Math.max(42, hostRect.height - menuH - 6);
    this.menuPos.set({
      x: Math.max(6, Math.min(relX, maxX)),
      y: Math.max(42, Math.min(relY, maxY))
    });
    this.menuFileId.set(fileId);
    this.menuDisclosure.show();
  }

  closeMenu(): void {
    this.menuDisclosure.close();
  }

  triggerRename(fileId: string): void {
    const file = this.files().find((f) => f.id === fileId);
    this.closeMenu();
    if (!file) return;
    const dotIdx = file.filename.lastIndexOf('.');
    const hasExt = dotIdx > 0;
    this.renameDraft.set(hasExt ? file.filename.slice(0, dotIdx) : file.filename);
    this.renameExt.set(hasExt ? file.filename.slice(dotIdx) : '');
    this.editingFileId.set(fileId);
    this.focusInlineInput();
  }

  commitRename(event: Event, file: CompilerFileTab): void {
    event.stopPropagation();
    if (this.editingFileId() !== file.id) return;
    let base = this.renameDraft().trim();
    const ext = this.renameExt();
    this.editingFileId.set(null);
    this.renameExt.set('');
    if (!base) return;
    if (ext && base.toLowerCase().endsWith(ext.toLowerCase())) {
      base = base.slice(0, -ext.length);
    }
    const next = `${base.trim()}${ext}`;
    if (next && next !== file.filename) {
      this.renameFile.emit({ id: file.id, name: next });
    }
  }

  cancelRename(event: Event): void {
    event.stopPropagation();
    this.editingFileId.set(null);
    this.editingFolderName.set(null);
  }

  triggerDuplicate(fileId: string): void {
    this.closeMenu();
    this.duplicateFile.emit(fileId);
  }

  triggerDelete(fileId: string): void {
    this.closeMenu();
    this.deleteFile.emit(fileId);
  }

  onTreeKeyDown(event: KeyboardEvent): void {
    if (this.editingFileId() || this.editingFolderName() || this.creatingFile() || this.creatingFolder()) {
      return;
    }
    const items = this.treeItemRefs().map((r) => r.nativeElement);
    if (items.length === 0) return;
    const activeIdx = items.indexOf(document.activeElement as HTMLLIElement);
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      const next = items[(activeIdx + 1) % items.length];
      next?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      const prev = items[(activeIdx - 1 + items.length) % items.length];
      prev?.focus();
    }
  }

  private focusInlineInput(): void {
    setTimeout(() => {
      const inputEl = this.host.nativeElement.querySelector('.tc-exp-rename-input') as HTMLInputElement | null;
      inputEl?.focus();
      inputEl?.select();
    }, 0);
  }

  @HostListener('document:click', ['$event'])
  onDocClick(event: MouseEvent): void {
    if (!this.menuDisclosure.open()) return;
    if (!this.host.nativeElement.contains(event.target as Node)) {
      this.closeMenu();
    }
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.menuDisclosure.open()) {
      this.closeMenu();
    }
    if (this.creatingFile() || this.creatingFolder()) {
      this.cancelCreate();
    }
  }
}
