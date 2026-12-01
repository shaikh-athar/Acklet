// client/apps/tool-docs/src/app/pages/editor/docs-editor-plus.spec.ts

import '@angular/compiler';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { Injector, runInInjectionContext } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { ActivatedRoute, Router } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { of, throwError, Subject } from 'rxjs';
import { DocsEditorComponent } from './docs-editor.component';
import { DocsPublishPageComponent } from '../publish/docs-publish.component';
import { DocService } from '../../services/doc.service';
import { DocsAuthService } from '../../services/docs-auth.service';
import { DocsToastService } from '../../services/docs-toast.service';
import { DocsTooltipComponent } from '../../components/docs-tooltip/docs-tooltip.component';
import { getMediaCropFrameStyle, getMediaCropImgStyle, hasActiveCrop } from '../../components/doc-block-renderer/doc-block-renderer.component';
import { DocBlock } from '../../models/doc.model';

describe('DocsEditorComponent — Round Controls, Click-to-Open Menu, Close Button & Categories', () => {
  let component: DocsEditorComponent;
  let injector: Injector;

  beforeEach(() => {
    vi.useFakeTimers();

    const mockHttp = {
      get: vi.fn().mockReturnValue(of({ success: true, data: { id: 'doc-123', title: 'Test Story', version: 1, blocks: [] } })),
      post: vi.fn().mockReturnValue(of({ success: true, data: { id: 'doc-123', title: 'Test Story', version: 1, blocks: [] } })),
      put: vi.fn().mockReturnValue(of({ success: true, data: { id: 'doc-123', title: 'Test Story', version: 2, blocks: [] } })),
      delete: vi.fn().mockReturnValue(of({ success: true }))
    };

    const mockRoute = {
      snapshot: {
        paramMap: { get: vi.fn().mockReturnValue(null) },
        queryParamMap: { get: vi.fn().mockReturnValue(null) }
      },
      params: of({})
    };

    const mockRouter = {
      navigate: vi.fn(),
      navigateByUrl: vi.fn()
    };

    const mockToast = {
      success: vi.fn(),
      error: vi.fn(),
      info: vi.fn(),
      showWithAction: vi.fn()
    };

    injector = Injector.create({
      providers: [
        { provide: HttpClient, useValue: mockHttp },
        { provide: ActivatedRoute, useValue: mockRoute },
        { provide: Router, useValue: mockRouter },
        { provide: DocsToastService, useValue: mockToast },
        { provide: DomSanitizer, useValue: { bypassSecurityTrustHtml: (v: string) => v } },
        DocService
      ]
    });

    runInInjectionContext(injector, () => {
      component = new DocsEditorComponent();
    });

    // Provide default initial paragraph block
    const initialBlock: DocBlock = {
      id: 'block-1',
      type: 'paragraph',
      text: ''
    };
    component.blocks.set([initialBlock]);
    component.focusedBlockId.set('block-1');
  });

  afterEach(() => {
    component.ngOnDestroy();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  describe('Problem 4 / Fix 4: Click-to-Open Menu (Zero Hover-to-Open)', () => {
    it('hovering "+" does NOT open the menu (even after 150ms or 5000ms)', () => {
      component.onPlusMouseEnter('block-1');
      expect(component.activePlusBlockId()).toBeNull();

      vi.advanceTimersByTime(150);
      expect(component.activePlusBlockId()).toBeNull();

      vi.advanceTimersByTime(5000);
      expect(component.activePlusBlockId()).toBeNull();

      component.onPlusMouseLeave();
      expect(component.activePlusBlockId()).toBeNull();
    });

    it('clicking "+" opens menu immediately', () => {
      const mockEvent = { stopPropagation: vi.fn() } as unknown as MouseEvent;
      component.togglePlusMenu('block-1', mockEvent);

      expect(component.activePlusBlockId()).toBe('block-1');
      expect(mockEvent.stopPropagation).toHaveBeenCalled();
    });

    it('clicking "+" when open closes menu', () => {
      component.openPlusMenu('block-1');
      expect(component.activePlusBlockId()).toBe('block-1');

      const mockEvent = { stopPropagation: vi.fn() } as unknown as MouseEvent;
      component.togglePlusMenu('block-1', mockEvent);

      expect(component.isPlusClosing()).toBe(true);
      vi.advanceTimersByTime(540);
      expect(component.activePlusBlockId()).toBeNull();
    });

    it('Enter key on "+" button opens menu immediately', () => {
      const preventDefault = vi.fn();
      const stopPropagation = vi.fn();
      const event = {
        key: 'Enter',
        preventDefault,
        stopPropagation
      } as unknown as KeyboardEvent;

      component.onPlusKeyDown(event, 'block-1');

      expect(preventDefault).toHaveBeenCalled();
      expect(stopPropagation).toHaveBeenCalled();
      expect(component.activePlusBlockId()).toBe('block-1');
    });

    it('Space key on "+" button opens menu immediately', () => {
      const preventDefault = vi.fn();
      const stopPropagation = vi.fn();
      const event = {
        key: ' ',
        preventDefault,
        stopPropagation
      } as unknown as KeyboardEvent;

      component.onPlusKeyDown(event, 'block-1');

      expect(preventDefault).toHaveBeenCalled();
      expect(stopPropagation).toHaveBeenCalled();
      expect(component.activePlusBlockId()).toBe('block-1');
    });
  });

  describe('Problem 4 / Fix 4: All 4 Menu Closing Paths', () => {
    beforeEach(() => {
      component.openPlusMenu('block-1');
      expect(component.activePlusBlockId()).toBe('block-1');
    });

    it('Path 1: close button triggers close animation and closes menu returning focus', () => {
      component.closePlusMenuAndFocusBtn('block-1');
      expect(component.isPlusClosing()).toBe(true);
      vi.advanceTimersByTime(540);
      expect(component.activePlusBlockId()).toBeNull();
    });

    it('Path 2: Escape key closes menu and returns focus', () => {
      const mockToolbar = {
        querySelectorAll: vi.fn().mockReturnValue([])
      };
      const preventDefault = vi.fn();
      const stopPropagation = vi.fn();
      const event = {
        key: 'Escape',
        currentTarget: mockToolbar,
        preventDefault,
        stopPropagation
      } as unknown as KeyboardEvent;

      component.onQuickToolbarKeyDown(event, 'block-1');

      expect(preventDefault).toHaveBeenCalled();
      expect(component.isPlusClosing()).toBe(true);
      vi.advanceTimersByTime(540);
      expect(component.activePlusBlockId()).toBeNull();
    });

    it('Path 3: outside click closes menu', () => {
      const mockEvent = {} as MouseEvent;
      component.onCanvasBackgroundClick(mockEvent);

      expect(component.activePlusBlockId()).toBeNull();
    });

    it('Path 4: item selection converts block and closes menu', () => {
      component.convertBlockAndClose('block-1', 'heading1');

      expect(component.activePlusBlockId()).toBeNull();
      const updatedBlock = component.blocks().find(b => b.id === 'block-1');
      expect(updatedBlock?.type).toBe('heading1');
    });
  });

  describe('Problem 3 / Fix 3: "+" Visibility and Placement Below Elements', () => {
    it('is visible in edit mode and remains available ("we do not have to hide it at any situation")', () => {
      component.focusedBlockId.set('block-1');
      expect(component.isPlusVisible('block-1')).toBe(true);

      // Does not hide when caret leaves
      component.focusedBlockId.set('block-other');
      expect(component.isPlusVisible('block-1')).toBe(true);

      // Does not hide when paragraph has text
      const block = component.blocks().find(b => b.id === 'block-1')!;
      block.text = 'Hello story';
      expect(component.isPlusVisible('block-1')).toBe(true);
    });

    it('sticky bottom-center "+" tracks active cursor block via plusAnchorBlockId instead of inline rows', () => {
      expect(component.shouldShowPlusRow('block-1', 0)).toBe(false);
      expect(component.plusAnchorBlockId()).toBe('block-1');

      component.blocks.set([
        { id: 'h2-1', type: 'heading2', text: 'Section Title' },
        { id: 'p-mid', type: 'paragraph', text: 'Middle paragraph text' },
        { id: 'p-trailing', type: 'paragraph', text: '' }
      ]);
      component.lastCaret.set({ blockId: 'p-mid', start: 6, end: 6 });
      expect(component.plusAnchorBlockId()).toBe('p-mid');

      // Inserts divider cleanly at caret inside p-mid
      component.convertBlockAndClose('p-mid', 'divider');
      const types = component.blocks().map(b => b.type);
      expect(types).toEqual(['heading2', 'paragraph', 'divider', 'paragraph', 'paragraph']);
      expect(component.blocks()[1].text).toBe('Middle');
      expect(component.blocks()[3].text).toBe(' paragraph text');
    });

    it('confirmEmbedVideo inserts video at captured cursor offset mid-text', () => {
      component.blocks.set([{ id: 'p1', type: 'paragraph', text: 'Before\nAfter' }]);
      component.lastCaret.set({ blockId: 'p1', start: 6, end: 6 });
      component.openPlusEmbedInput('p1');
      component.embedUrl.set('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
      component.confirmEmbedVideo();

      const blocks = component.blocks();
      expect(blocks.map(b => b.type)).toEqual(['paragraph', 'video', 'paragraph']);
      expect(blocks[0].text).toBe('Before');
      expect(blocks[2].text).toBe('After');
    });

    it('openPlusEmbedInput + confirmEmbedVideo inserts a new block after filled last block instead of overwriting it', () => {
      component.blocks.set([{ id: 'p1', type: 'paragraph', text: 'nothing' }]);
      component.openPlusEmbedInput('p1');
      component.embedUrl.set('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
      component.confirmEmbedVideo();

      const blocks = component.blocks();
      expect(blocks.length).toBe(2);
      expect(blocks[0].type).toBe('paragraph');
      expect(blocks[0].text).toBe('nothing');
      expect(blocks[1].type).toBe('video');
    });

    it('hides when modal is open', () => {
      component.showShortcutsModal.set(true);
      expect(component.isPlusVisible('block-1')).toBe(false);
    });

    it('convertBlockAndClose inserts a new block after when block has content or is non-paragraph', () => {
      component.blocks.set([{ id: 'h2-1', type: 'heading2', text: 'Existing Heading' }]);
      component.focusedBlockId.set('h2-1');

      component.convertBlockAndClose('h2-1', 'quote');

      const blocks = component.blocks();
      expect(blocks.length).toBe(2);
      expect(blocks[0].type).toBe('heading2');
      expect(blocks[1].type).toBe('quote');
      expect(component.focusedBlockId()).toBe(blocks[1].id);
    });
  });

  describe('ArrowUp / ArrowDown Text-First Component Navigation', () => {
    it('prioritizes internal text lines before moving to adjacent text or non-text components', () => {
      component.blocks.set([
        { id: 'p1', type: 'paragraph', text: 'Alpha\nBeta' },
        { id: 'h1', type: 'heading1', text: 'Heading' },
        { id: 'div1', type: 'divider' }
      ]);
      component.focusedBlockId.set('p1');

      // Caret on line 2 of p1: ArrowUp prioritizes moving up inside text (does not preventDefault)
      const upInsideText = {
        key: 'ArrowUp',
        shiftKey: false,
        altKey: false,
        ctrlKey: false,
        metaKey: false,
        preventDefault: vi.fn(),
        target: { tagName: 'TEXTAREA', value: 'Alpha\nBeta', selectionStart: 8, selectionEnd: 8 }
      } as unknown as KeyboardEvent;
      component.onBlockKeyDown('p1', 0, upInsideText);
      expect(upInsideText.preventDefault).not.toHaveBeenCalled();
      expect(component.focusedBlockId()).toBe('p1');

      // Caret on line 1 of p1: ArrowDown prioritizes moving down inside text
      const downInsideText = {
        key: 'ArrowDown',
        shiftKey: false,
        altKey: false,
        ctrlKey: false,
        metaKey: false,
        preventDefault: vi.fn(),
        target: { tagName: 'TEXTAREA', value: 'Alpha\nBeta', selectionStart: 2, selectionEnd: 2 }
      } as unknown as KeyboardEvent;
      component.onBlockKeyDown('p1', 0, downInsideText);
      expect(downInsideText.preventDefault).not.toHaveBeenCalled();
      expect(component.focusedBlockId()).toBe('p1');

      // Caret at very end of p1: ArrowDown moves to h1 text block
      const downAtEnd = {
        key: 'ArrowDown',
        shiftKey: false,
        altKey: false,
        ctrlKey: false,
        metaKey: false,
        preventDefault: vi.fn(),
        target: { tagName: 'TEXTAREA', value: 'Alpha\nBeta', selectionStart: 10, selectionEnd: 10 }
      } as unknown as KeyboardEvent;
      component.onBlockKeyDown('p1', 0, downAtEnd);
      expect(downAtEnd.preventDefault).toHaveBeenCalled();
      expect(component.focusedBlockId()).toBe('h1');

      // Single-line input on h1: ArrowDown moves onto divider component, ArrowUp moves back to p1
      const downFromH1 = {
        key: 'ArrowDown',
        shiftKey: false,
        altKey: false,
        ctrlKey: false,
        metaKey: false,
        preventDefault: vi.fn(),
        target: { tagName: 'INPUT', value: 'Heading', selectionStart: 3, selectionEnd: 3 }
      } as unknown as KeyboardEvent;
      component.onBlockKeyDown('h1', 1, downFromH1);
      expect(downFromH1.preventDefault).toHaveBeenCalled();
      expect(component.selectedBlockId()).toBe('div1');

      // ArrowUp at start of p1 (index 0) moves up to title (clears focusedBlockId)
      component.focusedBlockId.set('p1');
      const upFromTop = {
        key: 'ArrowUp',
        shiftKey: false,
        altKey: false,
        ctrlKey: false,
        metaKey: false,
        preventDefault: vi.fn(),
        target: { tagName: 'TEXTAREA', value: 'Alpha\nBeta', selectionStart: 0, selectionEnd: 0 }
      } as unknown as KeyboardEvent;
      component.onBlockKeyDown('p1', 0, upFromTop);
      expect(upFromTop.preventDefault).toHaveBeenCalled();
      expect(component.focusedBlockId()).toBeNull();

      // ArrowDown from end of title enters blocks[0]
      const downFromTitle = {
        key: 'ArrowDown',
        shiftKey: false,
        altKey: false,
        ctrlKey: false,
        metaKey: false,
        preventDefault: vi.fn(),
        target: { tagName: 'TEXTAREA', value: 'Story', selectionStart: 5, selectionEnd: 5 }
      } as unknown as KeyboardEvent;
      component.onTitleKeyDown(downFromTitle);
      expect(downFromTitle.preventDefault).toHaveBeenCalled();
      expect(component.focusedBlockId()).toBe('p1');
    });
  });

  describe('Content-Only Zoom Controls', () => {
    it('supports zoomIn, zoomOut, and actual-size reset bounded cleanly between 50% and 200%', () => {
      expect(component.zoomPercent()).toBe(100);
      expect(component.contentZoom()).toBe(1);

      component.zoomIn();
      expect(component.zoomPercent()).toBe(110);

      for (let i = 0; i < 15; i++) component.zoomIn();
      expect(component.zoomPercent()).toBe(200);

      component.resetZoom();
      expect(component.zoomPercent()).toBe(100);
      expect(component.contentZoom()).toBe(1);

      for (let i = 0; i < 10; i++) component.zoomOut();
      expect(component.zoomPercent()).toBe(50);
    });
  });

  describe('Fix 1: Tooltips Render Label Text Only (Zero Shortcut Keycaps)', () => {
    it('DocsTooltipComponent has only text input and no shortcut input or element', () => {
      runInInjectionContext(injector, () => {
        const tooltip = new DocsTooltipComponent();
        expect((tooltip as any).shortcut).toBeUndefined();
        expect(tooltip.text).toBeDefined();
      });
    });
  });

  describe('Phase 1 Rebuild: Save Status, Keyboard Deletion & Undo Engine, Focus Mode Purge', () => {
    it('sets saveState to "dirty" (NOT "saving") immediately when editing before debounce completes', () => {
      component.saveState.set('saved');
      component.triggerAutosave();
      expect(component.saveState()).toBe('dirty');
    });

    it('Focus Mode is completely removed from component state', () => {
      expect((component as any).isFocusMode).toBeUndefined();
      expect((component as any).toggleFocusMode).toBeUndefined();
    });

    it('Backspace on an empty block deletes the block and transfers focus to previous block', () => {
      component.blocks.set([
        { id: 'b-1', type: 'paragraph', text: 'First block' },
        { id: 'b-2', type: 'paragraph', text: '' }
      ]);
      component.focusedBlockId.set('b-2');

      const mockEvent = {
        key: 'Backspace',
        target: { selectionStart: 0, selectionEnd: 0 },
        preventDefault: vi.fn()
      } as unknown as KeyboardEvent;

      component.onBlockKeyDown('b-2', 1, mockEvent);

      expect(mockEvent.preventDefault).toHaveBeenCalled();
      expect(component.blocks().length).toBe(1);
      expect(component.blocks()[0].id).toBe('b-1');
      expect(component.focusedBlockId()).toBe('b-1');
    });

    it('Backspace at start of non-empty block merges text into previous block', () => {
      component.blocks.set([
        { id: 'b-1', type: 'paragraph', text: 'Hello ' },
        { id: 'b-2', type: 'paragraph', text: 'World' }
      ]);
      component.focusedBlockId.set('b-2');

      const mockEvent = {
        key: 'Backspace',
        target: { selectionStart: 0, selectionEnd: 0 },
        preventDefault: vi.fn()
      } as unknown as KeyboardEvent;

      component.onBlockKeyDown('b-2', 1, mockEvent);

      expect(mockEvent.preventDefault).toHaveBeenCalled();
      expect(component.blocks().length).toBe(1);
      expect(component.blocks()[0].text).toBe('Hello World');
      expect(component.focusedBlockId()).toBe('b-1');
    });

    it('Undo and Redo restore previous states accurately', () => {
      component.blocks.set([{ id: 'b-1', type: 'paragraph', text: 'Original' }]);
      component.pushHistorySnapshot();

      component.blocks.set([{ id: 'b-1', type: 'paragraph', text: 'Modified' }]);
      expect(component.blocks()[0].text).toBe('Modified');

      component.undo();
      expect(component.blocks()[0].text).toBe('Original');

      component.redo();
      expect(component.blocks()[0].text).toBe('Modified');
    });
  });

  describe('Part 2 & 3: Floating Selection Toolbar, Tables, Checklists, Toggles & Outline', () => {
    it('applies bold, italic, code formatting to selected text range', () => {
      component.blocks.set([{ id: 'b-1', type: 'paragraph', text: 'Hello wonderful world' }]);
      // Simulate selecting "wonderful" (index 6 to 15)
      const mockEvent = {
        target: { selectionStart: 6, selectionEnd: 15, getBoundingClientRect: () => ({ top: 100, bottom: 120, left: 200, width: 400 }) }
      } as unknown as Event;

      component.onTextSelect(mockEvent, 'b-1');
      expect(component.hasTextSelection()).toBe(true);
      expect(component.showSelectionToolbar()).toBe(true);

      component.applyFormat('bold');
      // Part 7: clean text without raw markers, formatted via block.formats
      expect(component.blocks()[0].text).toBe('Hello wonderful world');
      expect(component.blocks()[0].formats?.some(f => f.type === 'bold' && f.start === 6 && f.end === 15)).toBe(true);
      expect(component.hasTextSelection()).toBe(false);
      expect(component.showSelectionToolbar()).toBe(false);

      // Re-selecting and applying italic stacks without corrupting overlapping HTML tags; re-clicking bold toggles off
      component.onTextSelect(mockEvent, 'b-1');
      expect(component.isSelectionFormatActive('bold')).toBe(true);
      expect(component.isSelectionFormatActive('italic')).toBe(false);
      expect(component.isSelectionBlockType('paragraph')).toBe(true);

      component.applyFormat('italic');
      expect(component.blocks()[0].formats?.length).toBe(2);
      const renderedHtml = String(component.formatBlockInlineHtml(component.blocks()[0]));
      expect(renderedHtml).toContain('<em><strong>wonderful</strong></em>');

      component.onTextSelect(mockEvent, 'b-1');
      expect(component.isSelectionFormatActive('bold')).toBe(true);
      expect(component.isSelectionFormatActive('italic')).toBe(true);
      component.applyFormat('bold');
      expect(component.blocks()[0].formats?.some(f => f.type === 'bold')).toBe(false);
      expect(component.blocks()[0].formats?.some(f => f.type === 'italic')).toBe(true);
    });

    it('cycleImageRadius cycles image border curve presets and right sidebar displays image context name', () => {
      component.blocks.set([
        { id: 'img-1', type: 'image', url: 'https://cdn.example.com/uploads/sunset.png' }
      ]);
      component.selectBlock('img-1');

      expect(component.rightSidebarShortLabel()).toBe('sunset.png');
      expect(component.rightSidebarFullLabel()).toBe('Image · sunset.png');

      component.cycleImageRadius('img-1');
      expect(component.blocks()[0].radius).toBe('rounded');
      component.cycleImageRadius('img-1');
      expect(component.blocks()[0].radius).toBe('pill');
      component.cycleImageRadius('img-1');
      expect(component.blocks()[0].radius).toBe('sharp');
      component.cycleImageRadius('img-1');
      expect(component.blocks()[0].radius).toBe('soft');
    });

    it('table operations: add row/column and toggle header', () => {
      component.blocks.set([{
        id: 't-1',
        type: 'table',
        tableData: { rows: [['A', 'B'], ['C', 'D']], headerRow: false }
      }]);

      component.addTableRow('t-1');
      expect(component.blocks()[0].tableData?.rows.length).toBe(3);
      expect(component.blocks()[0].tableData?.rows[2]).toEqual(['', '']);

      component.addTableColumn('t-1');
      expect(component.blocks()[0].tableData?.rows[0].length).toBe(3);

      component.toggleTableHeader('t-1');
      expect(component.blocks()[0].tableData?.headerRow).toBe(true);

      component.deleteTableRow('t-1');
      expect(component.blocks()[0].tableData?.rows.length).toBe(2);

      component.deleteTableColumn('t-1');
      expect(component.blocks()[0].tableData?.rows[0].length).toBe(2);
    });

    it('checklist operations: enter adds item, backspace on empty removes item', () => {
      component.blocks.set([{
        id: 'c-1',
        type: 'checklist',
        checklistItems: [{ id: 'item-1', text: 'First task', checked: false }]
      }]);

      const enterEvent = { key: 'Enter', preventDefault: vi.fn() } as unknown as KeyboardEvent;
      component.onChecklistKeyDown('c-1', 0, enterEvent);
      expect(enterEvent.preventDefault).toHaveBeenCalled();
      expect(component.blocks()[0].checklistItems?.length).toBe(2);

      const backspaceEvent = { key: 'Backspace', preventDefault: vi.fn() } as unknown as KeyboardEvent;
      component.onChecklistKeyDown('c-1', 1, backspaceEvent);
      expect(backspaceEvent.preventDefault).toHaveBeenCalled();
      expect(component.blocks()[0].checklistItems?.length).toBe(1);
    });

    it('toggle block toggles collapsed state', () => {
      component.blocks.set([{
        id: 'tog-1',
        type: 'toggle',
        toggleTitle: 'Section',
        toggleOpen: false,
        text: 'Hidden body'
      }]);

      component.toggleCollapse('tog-1');
      expect(component.blocks()[0].toggleOpen).toBe(true);

      component.toggleCollapse('tog-1');
      expect(component.blocks()[0].toggleOpen).toBe(false);
    });

    it('outline headings computed signal collects H1, H2, H3 hierarchy with correct depth', () => {
      component.blocks.set([
        { id: 'h-1', type: 'heading1', text: 'Overview' },
        { id: 'p-1', type: 'paragraph', text: 'Some text' },
        { id: 'h-2', type: 'heading2', text: 'Architecture' },
        { id: 'h-3', type: 'heading3', text: 'Database Details' }
      ]);

      const outline = component.outlineHeadings();
      expect(outline.length).toBe(3);
      expect(outline[0]).toEqual({ id: 'h-1', type: 'heading1', text: 'Overview', depth: 1 });
      expect(outline[1]).toEqual({ id: 'h-2', type: 'heading2', text: 'Architecture', depth: 2 });
      expect(outline[2]).toEqual({ id: 'h-3', type: 'heading3', text: 'Database Details', depth: 3 });
    });

    it('outline includes tool_section blocks using title or fallback type label and redirects cleanly', () => {
      const secBlock: DocBlock = {
        id: 'sec-outline-1',
        type: 'tool_section',
        toolSection: { id: 'inner-1', type: 'overview', title: 'Tool Overview' }
      };
      const untitledSecBlock: DocBlock = {
        id: 'sec-outline-2',
        type: 'tool_section',
        toolSection: { id: 'inner-2', type: 'features', title: '' }
      };
      component.blocks.set([
        secBlock,
        { id: 'h-sub', type: 'heading2', text: 'Capabilities' },
        untitledSecBlock
      ]);

      let outline = component.outlineHeadings();
      expect(outline).toEqual([
        { id: 'sec-outline-1', type: 'tool_section', text: 'Tool Overview', depth: 1 },
        { id: 'h-sub', type: 'heading2', text: 'Capabilities', depth: 2 },
        { id: 'sec-outline-2', type: 'tool_section', text: 'Key Features', depth: 1 }
      ]);

      // Renaming a section in-place refreshes outline after onBlockContentChange
      secBlock.toolSection!.title = 'Architecture Summary';
      component.onBlockContentChange();
      outline = component.outlineHeadings();
      expect(outline[0].text).toBe('Architecture Summary');

      // Clicking outline section focuses and scrolls smoothly to block start
      const scrollIntoViewMock = vi.fn();
      const prevDoc = (globalThis as unknown as { document?: unknown }).document;
      (globalThis as unknown as { document?: unknown }).document = {
        querySelector: vi.fn((sel: string) => (sel === '[data-block-id="sec-outline-1"]' ? { scrollIntoView: scrollIntoViewMock } : null))
      };
      try {
        component.scrollToBlock('sec-outline-1');
        expect(component.activeOutlineId()).toBe('sec-outline-1');
        expect(component.focusedBlockId()).toBe('sec-outline-1');
        expect(scrollIntoViewMock).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
      } finally {
        (globalThis as unknown as { document?: unknown }).document = prevDoc;
      }
    });

    it('find and replace accurately updates matching block content', () => {
      component.blocks.set([
        { id: 'b-1', type: 'paragraph', text: 'The quick brown fox jumps over the lazy dog' }
      ]);

      component.findQuery.set('fox');
      component.replaceQuery.set('cat');
      component.replaceAll();

      expect(component.blocks()[0].text).toBe('The quick brown cat jumps over the lazy dog');
    });
  });

  describe('Phase 1 Additional Verification: Live Markdown, Emoji/Slash Purge & Upload Queue', () => {
    it('converts *nothing* live without literal asterisks', () => {
      component.blocks.set([{ id: 'b-md1', type: 'paragraph', text: 'This has *nothing*' }]);
      component.onParagraphChange('b-md1', 'This has *nothing*');

      const block = component.blocks()[0];
      expect(block.text).toBe('This has nothing');
      expect(block.formats).toBeDefined();
      expect(block.formats?.some(f => f.type === 'italic' && f.start === 9 && f.end === 16)).toBe(true);
    });

    it('converts **bold** live without literal asterisks', () => {
      component.blocks.set([{ id: 'b-md2', type: 'paragraph', text: 'Make **bold** text' }]);
      component.onParagraphChange('b-md2', 'Make **bold** text');

      const block = component.blocks()[0];
      expect(block.text).toBe('Make bold text');
      expect(block.formats?.some(f => f.type === 'bold' && f.start === 5 && f.end === 9)).toBe(true);
    });

    it('converts `code` live without backticks', () => {
      component.blocks.set([{ id: 'b-md3', type: 'paragraph', text: 'Inline `const x = 1` here' }]);
      component.onParagraphChange('b-md3', 'Inline `const x = 1` here');

      const block = component.blocks()[0];
      expect(block.text).toBe('Inline const x = 1 here');
      expect(block.formats?.some(f => f.type === 'code' && f.start === 7 && f.end === 18)).toBe(true);
    });

    it('converts # Heading live to heading1 without raw #', () => {
      component.blocks.set([{ id: 'b-md4', type: 'paragraph', text: '# Modern Architecture' }]);
      component.onParagraphChange('b-md4', '# Modern Architecture');

      const block = component.blocks()[0];
      expect(block.type).toBe('heading1');
      expect(block.text).toBe('Modern Architecture');
    });

    it('typing : or / never opens any popup or emoji modal', () => {
      component.blocks.set([{ id: 'b-clean', type: 'paragraph', text: '' }]);
      component.onParagraphChange('b-clean', ':smile');
      expect((component as any).showEmojiPicker).toBeUndefined();

      component.onParagraphChange('b-clean', '/heading');
      expect((component as any).showSlashMenu?.()).toBeFalsy();
    });

    it('queues upload until draft ID exists and triggers ensureDraftCreated', () => {
      component.docId.set('');
      const fakeFile = new File(['mock content'], 'test.png', { type: 'image/png' });
      const fakeEvent = {
        target: { files: [fakeFile], value: '' }
      } as unknown as Event;

      const uploadSpy = vi.spyOn((component as any).docService, 'uploadImage');
      component.onImageFileSelected('b-1', fakeEvent);

      expect(component.toast.info).toHaveBeenCalledWith('Saving your draft first…');
      expect(uploadSpy).toHaveBeenCalledWith('doc-123', fakeFile);
    });
  });

  describe('Part 2: Batched Autosave Engine', () => {
    it('debounces saving: typing marks dirty and waits 1500ms before firing save', () => {
      component.docId.set('doc-123');
      const saveSpy = vi.spyOn((component as any).docService, 'saveBlocks').mockReturnValue(of({ id: 'doc-123', version: 2 }));

      component.onTitleChange();
      expect(component.saveState()).toBe('dirty');
      expect(saveSpy).not.toHaveBeenCalled();

      // Advancing 800ms does NOT fire save yet (1500ms debounce)
      vi.advanceTimersByTime(800);
      expect(saveSpy).not.toHaveBeenCalled();

      // User continues typing at 1000ms: resets debounce timer
      component.onTitleChange();
      vi.advanceTimersByTime(1000);
      expect(saveSpy).not.toHaveBeenCalled();

      // 1500ms after last keystroke: save fires!
      vi.advanceTimersByTime(500);
      expect(saveSpy).toHaveBeenCalledTimes(1);
    });

    it('forces save after 5000ms max interval during continuous typing', () => {
      component.docId.set('doc-123');
      const saveSpy = vi.spyOn((component as any).docService, 'saveBlocks').mockReturnValue(of({ id: 'doc-123', version: 2 }));

      // Simulate rapid continuous typing every 400ms for 5200ms
      for (let i = 0; i < 13; i++) {
        component.onTitleChange();
        vi.advanceTimersByTime(400);
      }

      // Max interval of 5000ms reached: save must have fired despite continuous typing!
      expect(saveSpy).toHaveBeenCalledTimes(1);
    });

    it('holds "Saving…" indicator for at least 300ms to prevent UI flicker', () => {
      component.docId.set('doc-123');
      vi.spyOn((component as any).docService, 'saveBlocks').mockReturnValue(of({ id: 'doc-123', version: 2 }));

      component.triggerImmediateSave();
      expect(component.saveState()).toBe('saving');

      // Even if network responded immediately (0ms), indicator stays "saving" at 150ms
      vi.advanceTimersByTime(150);
      expect(component.saveState()).toBe('saving');

      // After 300ms total, transitions cleanly to "saved"
      vi.advanceTimersByTime(150);
      expect(component.saveState()).toBe('saved');
    });

    it('guarantees single in-flight request and queues subsequent save', () => {
      component.docId.set('doc-123');
      let completeResponse: any;
      const delayed$ = new (of({ id: 'doc-123', version: 2 }).constructor as any)((observer: any) => {
        completeResponse = () => {
          observer.next({ id: 'doc-123', version: 2 });
          observer.complete();
        };
      });

      const saveSpy = vi.spyOn((component as any).docService, 'saveBlocks').mockReturnValue(delayed$);

      component.triggerImmediateSave();
      expect(saveSpy).toHaveBeenCalledTimes(1);
      expect(component.saveState()).toBe('saving');

      // User types while save is in flight: should NOT fire overlapping request
      component.onTitleChange();
      vi.advanceTimersByTime(2000);
      expect(saveSpy).toHaveBeenCalledTimes(1);

      // Now complete first request
      completeResponse();
      vi.advanceTimersByTime(300);

      // Second queued save fires immediately after first completes!
      expect(saveSpy).toHaveBeenCalledTimes(2);
    });

    it('retries on failure up to 3 times with exponential backoff (1s, 2s, 4s)', () => {
      component.docId.set('doc-123');
      const saveSpy = vi.spyOn((component as any).docService, 'saveBlocks').mockReturnValue(throwError(() => new Error('500 Server Error')));

      component.triggerImmediateSave();
      expect(saveSpy).toHaveBeenCalledTimes(1);

      // Finish min indicator delay
      vi.advanceTimersByTime(300);

      // 1st retry after 1000ms
      vi.advanceTimersByTime(1000);
      expect(saveSpy).toHaveBeenCalledTimes(2);
      vi.advanceTimersByTime(300);

      // 2nd retry after 2000ms
      vi.advanceTimersByTime(2000);
      expect(saveSpy).toHaveBeenCalledTimes(3);
      vi.advanceTimersByTime(300);

      // 3rd retry after 4000ms
      vi.advanceTimersByTime(4000);
      expect(saveSpy).toHaveBeenCalledTimes(4);
      vi.advanceTimersByTime(300);

      // Exhausted retries -> transition to error state
      expect(component.saveState()).toBe('error');
    });

    it('handles 409 Conflict without auto-retrying and alerts user', () => {
      component.docId.set('doc-123');
      const saveSpy = vi.spyOn((component as any).docService, 'saveBlocks').mockReturnValue(throwError(() => ({ status: 409 })));

      component.triggerImmediateSave();
      expect(saveSpy).toHaveBeenCalledTimes(1);

      vi.advanceTimersByTime(300);
      expect(component.saveState()).toBe('error');
      expect(component.toast.error).toHaveBeenCalledWith('Conflict: This story was modified elsewhere. Please refresh.');

      // Does NOT auto-retry on 409
      vi.advanceTimersByTime(10000);
      expect(saveSpy).toHaveBeenCalledTimes(1);
    });

    it('flushes save on window blur and beforeunload', () => {
      component.docId.set('doc-123');
      const saveSpy = vi.spyOn((component as any).docService, 'saveBlocks').mockReturnValue(of({ id: 'doc-123', version: 2 }));

      component.onTitleChange();
      expect(component.saveState()).toBe('dirty');

      component.handleWindowBlur();
      expect(saveSpy).toHaveBeenCalledTimes(1);

      vi.advanceTimersByTime(300);
      expect(component.saveState()).toBe('saved');

      // Another edit
      component.onTitleChange();
      expect(component.saveState()).toBe('dirty');

      component.handleBeforeUnload();
      expect(saveSpy).toHaveBeenCalledTimes(2);
    });
  });

  describe('Part 3: Story Placeholder Rules', () => {
    it('shows "Tell your story..." ONLY on the first block of an empty story', () => {
      const block1: DocBlock = { id: 'b1', type: 'paragraph', text: '' };
      component.blocks.set([block1]);

      expect(component.getParagraphPlaceholder(block1, 0)).toBe('Tell your story...');
    });

    it('hides placeholder when block has text', () => {
      const block1: DocBlock = { id: 'b1', type: 'paragraph', text: 'Hello world' };
      component.blocks.set([block1]);

      expect(component.getParagraphPlaceholder(block1, 0)).toBe('');
    });

    it('hides placeholder on subsequent paragraphs created after Enter', () => {
      const block1: DocBlock = { id: 'b1', type: 'paragraph', text: '' };
      const block2: DocBlock = { id: 'b2', type: 'paragraph', text: '' };
      component.blocks.set([block1, block2]);

      // Both blocks return empty string (blank line)
      expect(component.getParagraphPlaceholder(block1, 0)).toBe('');
      expect(component.getParagraphPlaceholder(block2, 1)).toBe('');
    });
  });

  describe('Part 4: Single Trailing Plus & Explicit Section Insertion', () => {
    it('does not auto-append trailing paragraphs when the last block is a heading or has text, keeping bottom-center "+" active', () => {
      component.blocks.set([
        { id: 'h2', type: 'heading2', text: 'My Heading' }
      ]);
      component.focusedBlockId.set('h2');

      component.ensureTrailingParagraph();

      const list = component.blocks();
      expect(list.length).toBe(1);
      expect(list[0].type).toBe('heading2');
      expect(component.isPlusVisible()).toBe(true);
      expect(component.plusAnchorBlockId()).toBe('h2');

      // Adding a component happens explicitly via bottom-center "+" action
      component.convertBlockAndClose('h2', 'code');
      const updated = component.blocks();
      expect(updated.length).toBe(2);
      expect(updated[1].type).toBe('code');
    });

    it('initializes one empty paragraph when document blocks are empty', () => {
      component.blocks.set([]);
      component.ensureTrailingParagraph();
      expect(component.blocks().length).toBe(1);
      expect(component.blocks()[0].type).toBe('paragraph');
    });
  });

  describe('Part 5: Enter Keeps Same Block & Flat Model', () => {
    it('pressing Enter inside a paragraph keeps a single block for native newline without section wrappers', () => {
      component.blocks.set([
        { id: 'p1', type: 'paragraph', text: 'First line' }
      ]);
      component.focusedBlockId.set('p1');

      const mockEvent = {
        key: 'Enter',
        shiftKey: false,
        preventDefault: vi.fn(),
        target: { selectionStart: 10, selectionEnd: 10 }
      } as unknown as KeyboardEvent;

      component.onBlockKeyDown('p1', 0, mockEvent);

      expect(mockEvent.preventDefault).not.toHaveBeenCalled();
      const list = component.blocks();
      expect(list.length).toBe(1);
      expect(list[0].type).toBe('paragraph');
      expect((list as any).sections).toBeUndefined();
    });
  });

  describe('Right Sidebar Selection-Scoped Visibility', () => {
    it('shows sidebar only while text or element is selected and hides immediately when selection clears', () => {
      vi.useFakeTimers();
      try {
        component.blocks.set([{ id: 'p1', type: 'paragraph', text: 'hello world' }]);

        const mockTarget = {
          selectionStart: 0,
          selectionEnd: 5,
          getBoundingClientRect: () => ({ top: 100, bottom: 120, left: 40, width: 200 })
        };

        component.onTextSelect({ target: mockTarget } as unknown as Event, 'p1');
        expect(component.activeRightSidebar()).toBe('selection');
        expect(component.isSelectionToolbarClosing()).toBe(false);

        // Collapsing input/textarea selection dismisses selection sidebar via selectionchange handler
        class MockTextarea {
          selectionStart = 2;
          selectionEnd = 2;
          classList = { contains: () => false };
        }
        vi.stubGlobal('HTMLInputElement', class MockInput {});
        vi.stubGlobal('HTMLTextAreaElement', MockTextarea);
        vi.stubGlobal('window', { innerWidth: 1280, innerHeight: 800, getSelection: () => ({ toString: () => '' }) });
        vi.stubGlobal('document', { activeElement: new MockTextarea() });
        (component as any).handleDocumentSelectionChange();
        expect(component.isSelectionToolbarClosing()).toBe(true);

        vi.advanceTimersByTime(500);
        expect(component.activeRightSidebar()).toBeNull();
        expect(component.isSelectionToolbarClosing()).toBe(false);

        // Collapsing window selection outside inputs also dismisses selection sidebar
        component.onTextSelect({ target: mockTarget } as unknown as Event, 'p1');
        expect(component.activeRightSidebar()).toBe('selection');
        vi.stubGlobal('document', { activeElement: {} });
        (component as any).handleDocumentSelectionChange();
        expect(component.isSelectionToolbarClosing()).toBe(true);

        vi.advanceTimersByTime(500);
        expect(component.activeRightSidebar()).toBeNull();
        expect(component.isSelectionToolbarClosing()).toBe(false);

        // Re-open, then verify clicking inside sidebar preserves it while clicking outside hides it
        component.onTextSelect({ target: mockTarget } as unknown as Event, 'p1');
        expect(component.activeRightSidebar()).toBe('selection');

        const sidebarTarget = { closest: (sel: string) => (sel === '.docs-editor__right-sidebar' ? {} : null) };
        component.onDocumentClick({ target: sidebarTarget } as unknown as MouseEvent);
        expect(component.isSelectionToolbarClosing()).toBe(false);
        expect(component.activeRightSidebar()).toBe('selection');

        const outsideTarget = { closest: () => null };
        component.onDocumentClick({ target: outsideTarget } as unknown as MouseEvent);
        expect(component.isSelectionToolbarClosing()).toBe(true);

        vi.advanceTimersByTime(500);
        expect(component.activeRightSidebar()).toBeNull();
      } finally {
        vi.unstubAllGlobals();
        vi.useRealTimers();
      }
    });
  });

  describe('Stage B1: Block Selection & Keyboard Navigation', () => {
    it('identifies non-text blocks correctly', () => {
      expect(component.isNonTextBlock('divider')).toBe(true);
      expect(component.isNonTextBlock('image')).toBe(true);
      expect(component.isNonTextBlock('video')).toBe(true);
      expect(component.isNonTextBlock('table')).toBe(true);
      expect(component.isNonTextBlock('file')).toBe(true);
      expect(component.isNonTextBlock('paragraph')).toBe(false);
      expect(component.isNonTextBlock('heading1')).toBe(false);
    });

    it('selects non-text block on selection call', () => {
      component.blocks.set([
        { id: 'p1', type: 'paragraph', text: 'Intro' },
        { id: 'img1', type: 'image', url: 'https://example.com/test.png' }
      ]);

      component.selectBlock('img1');
      expect(component.selectedBlockId()).toBe('img1');
      expect(component.isBlockSelected('img1')).toBe(true);
      expect(component.focusedBlockId()).toBeNull();
    });

    it('arrow down at end of text block navigates selection to adjacent non-text block', () => {
      component.blocks.set([
        { id: 'p1', type: 'paragraph', text: 'Hello' },
        { id: 'div1', type: 'divider' }
      ]);
      component.focusedBlockId.set('p1');

      const mockEvent = {
        key: 'ArrowDown',
        shiftKey: false,
        preventDefault: vi.fn(),
        target: { value: 'Hello', selectionStart: 5, selectionEnd: 5 }
      } as unknown as KeyboardEvent;

      component.onBlockKeyDown('p1', 0, mockEvent);
      expect(mockEvent.preventDefault).toHaveBeenCalled();
      expect(component.selectedBlockId()).toBe('div1');
    });

    it('arrow up at start of text block navigates selection to adjacent non-text block', () => {
      component.blocks.set([
        { id: 'div1', type: 'divider' },
        { id: 'p1', type: 'paragraph', text: 'World' }
      ]);
      component.focusedBlockId.set('p1');

      const mockEvent = {
        key: 'ArrowUp',
        shiftKey: false,
        preventDefault: vi.fn(),
        target: { value: 'World', selectionStart: 0, selectionEnd: 0 }
      } as unknown as KeyboardEvent;

      component.onBlockKeyDown('p1', 1, mockEvent);
      expect(mockEvent.preventDefault).toHaveBeenCalled();
      expect(component.selectedBlockId()).toBe('div1');
    });

    it('escape key clears block selection and focuses nearest text block', () => {
      component.blocks.set([
        { id: 'p1', type: 'paragraph', text: 'Text block' },
        { id: 'div1', type: 'divider' }
      ]);
      component.selectBlock('div1');
      expect(component.selectedBlockId()).toBe('div1');

      const mockEvent = {
        key: 'Escape',
        preventDefault: vi.fn(),
        target: { tagName: 'DIV' }
      } as unknown as KeyboardEvent;

      component.onBlockContainerKeyDown(mockEvent, component.blocks()[1], 1);
      expect(mockEvent.preventDefault).toHaveBeenCalled();
      expect(component.selectedBlockId()).toBeNull();
      expect(component.focusedBlockId()).toBe('p1');
    });

    it('backspace/delete removes selected block and maintains undo snapshot', () => {
      component.blocks.set([
        { id: 'p1', type: 'paragraph', text: 'First' },
        { id: 'div1', type: 'divider' },
        { id: 'p2', type: 'paragraph', text: 'Second' }
      ]);
      component.selectBlock('div1');

      const mockEvent = {
        key: 'Backspace',
        preventDefault: vi.fn(),
        target: { tagName: 'DIV' }
      } as unknown as KeyboardEvent;

      component.onBlockContainerKeyDown(mockEvent, component.blocks()[1], 1);
      expect(mockEvent.preventDefault).toHaveBeenCalled();
      expect(component.blocks().length).toBe(2);
      expect(component.blocks().find(b => b.id === 'div1')).toBeUndefined();

      // Undo restores the deleted block
      component.undo();
      expect(component.blocks().length).toBe(3);
      expect(component.blocks().find(b => b.id === 'div1')).toBeDefined();
    });

    it('shift+arrow extends multi-block selection', () => {
      component.blocks.set([
        { id: 'b1', type: 'divider' },
        { id: 'b2', type: 'image', url: 'https://example.com/1.png' },
        { id: 'b3', type: 'table' }
      ]);
      component.selectBlock('b1');

      const mockEvent = {
        key: 'ArrowDown',
        shiftKey: true,
        preventDefault: vi.fn(),
        target: { tagName: 'DIV' }
      } as unknown as KeyboardEvent;

      component.onBlockContainerKeyDown(mockEvent, component.blocks()[0], 0);
      expect(component.selectedBlockIds()).toEqual(['b1', 'b2']);
    });

    it('alt+shift+arrow moves block up and down', () => {
      component.blocks.set([
        { id: 'b1', type: 'paragraph', text: 'Block 1' },
        { id: 'b2', type: 'paragraph', text: 'Block 2' }
      ]);

      const mockEventDown = {
        altKey: true,
        shiftKey: true,
        key: 'ArrowDown',
        preventDefault: vi.fn(),
        target: { tagName: 'DIV' }
      } as unknown as KeyboardEvent;

      component.onBlockContainerKeyDown(mockEventDown, component.blocks()[0], 0);
      expect(mockEventDown.preventDefault).toHaveBeenCalled();
      expect(component.blocks()[0].id).toBe('b2');
      expect(component.blocks()[1].id).toBe('b1');

      const mockEventUp = {
        altKey: true,
        shiftKey: true,
        key: 'ArrowUp',
        preventDefault: vi.fn(),
        target: { tagName: 'DIV' }
      } as unknown as KeyboardEvent;

      component.onBlockContainerKeyDown(mockEventUp, component.blocks()[1], 1);
      expect(mockEventUp.preventDefault).toHaveBeenCalled();
      expect(component.blocks()[0].id).toBe('b1');
      expect(component.blocks()[1].id).toBe('b2');
    });

    it('whole-block clipboard (copy, cut, paste)', () => {
      component.blocks.set([
        { id: 'b1', type: 'quote', text: 'Important quote' },
        { id: 'b2', type: 'paragraph', text: 'After' }
      ]);
      component.selectBlock('b1');

      component.copySelectedBlocks();
      component.pasteClipboardBlocks();

      expect(component.blocks().length).toBe(3);
      expect(component.blocks()[1].text).toBe('Important quote');
      expect(component.blocks()[1].id).not.toBe('b1');

      component.selectBlock('b1');
      component.cutSelectedBlocks();
      expect(component.blocks().length).toBe(2);
      expect(component.blocks().find(b => b.id === 'b1')).toBeUndefined();
    });

    it('keyboard Ctrl+C preserves highlighted text copy and copies full block text across list/table/section blocks', async () => {
      const { serializeDocBlocksToText } = await import('../../utils/docs-clipboard.util');

      const textRepr = serializeDocBlocksToText([
        { id: 'l1', type: 'bullet_list', items: ['Fast parsing', 'Zero uploads'] },
        { id: 'c1', type: 'checklist', checklistItems: [{ text: 'Verify schema', checked: true }] },
        { id: 't1', type: 'table', tableData: { headerRow: true, rows: [['Key', 'Value'], ['Mode', 'Local']] } }
      ]);
      expect(textRepr).toContain('- Fast parsing\n- Zero uploads');
      expect(textRepr).toContain('- [x] Verify schema');
      expect(textRepr).toContain('Key\tValue\nMode\tLocal');

      const writeTextSpy = vi.fn().mockResolvedValue(undefined);
      Object.assign(navigator, { clipboard: { writeText: writeTextSpy } });

      component.blocks.set([
        { id: 'l1', type: 'bullet_list', items: ['Item A', 'Item B'] }
      ]);
      component.selectBlock('l1');

      // 1. Highlighted DOM selection must NOT be hijacked by block copy
      vi.stubGlobal('window', {
        isSecureContext: true,
        getSelection: vi.fn(() => ({ isCollapsed: false, toString: () => 'Item A' }))
      });
      try {
        const selCopyEvent = {
          ctrlKey: true,
          metaKey: false,
          shiftKey: false,
          altKey: false,
          key: 'c',
          target: { tagName: 'DIV' },
          preventDefault: vi.fn(),
          stopPropagation: vi.fn()
        } as unknown as KeyboardEvent;
        component.onBlockContainerKeyDown(selCopyEvent, component.blocks()[0], 0);
        expect(selCopyEvent.preventDefault).not.toHaveBeenCalled();
        expect(writeTextSpy).not.toHaveBeenCalled();

        // 2. When no text is highlighted, Ctrl+C copies real list content and Ctrl+V pastes block
        vi.stubGlobal('window', {
          isSecureContext: true,
          getSelection: vi.fn(() => ({ isCollapsed: true, toString: () => '' }))
        });
        const copyEvent = {
          ctrlKey: true,
          metaKey: false,
          shiftKey: false,
          altKey: false,
          key: 'c',
          target: { tagName: 'DIV' },
          preventDefault: vi.fn(),
          stopPropagation: vi.fn()
        } as unknown as KeyboardEvent;
        component.handleGlobalShortcuts(copyEvent);
        expect(copyEvent.preventDefault).toHaveBeenCalled();
        expect(writeTextSpy).toHaveBeenCalledWith('- Item A\n- Item B');

        const pasteEvent = {
          ctrlKey: true,
          metaKey: false,
          shiftKey: false,
          altKey: false,
          key: 'v',
          target: { tagName: 'DIV' },
          preventDefault: vi.fn(),
          stopPropagation: vi.fn()
        } as unknown as KeyboardEvent;
        component.handleGlobalShortcuts(pasteEvent);
        expect(pasteEvent.preventDefault).toHaveBeenCalled();
        expect(component.blocks().length).toBe(2);
        expect(component.blocks()[1].items).toEqual(['Item A', 'Item B']);
      } finally {
        vi.unstubAllGlobals();
      }
    });
  });

  describe('Stage B2: Side Toolbar Operations', () => {
    it('duplicateBlock duplicates block with fresh ID directly after target', () => {
      component.blocks.set([
        { id: 'img1', type: 'image', url: 'https://example.com/orig.png', layout: 'wide' }
      ]);

      component.duplicateBlock('img1');
      const list = component.blocks();
      expect(list.length).toBe(2);
      expect(list[0].id).toBe('img1');
      expect(list[1].id).not.toBe('img1');
      expect(list[1].url).toBe('https://example.com/orig.png');
      expect(list[1].layout).toBe('wide');
    });

    it('deleteBlockWithUndo removes block without showing a delete toast and supports undo', () => {
      component.blocks.set([
        { id: 'p1', type: 'paragraph', text: 'One' },
        { id: 'p2', type: 'paragraph', text: 'Two' }
      ]);

      const toastService = (component as unknown as { toast: { showWithAction: ReturnType<typeof vi.fn> } }).toast;
      toastService.showWithAction = vi.fn();

      component.deleteBlockWithUndo('p1');
      expect(component.blocks().length).toBe(1);
      expect(component.blocks()[0].id).toBe('p2');
      expect(toastService.showWithAction).not.toHaveBeenCalled();

      component.undo();
      expect(component.blocks().length).toBe(2);
      expect(component.blocks()[0].id).toBe('p1');
    });
  });

  describe('Stage B3: Image Operations', () => {
    it('rotateImage rotates 90 degrees per call', () => {
      component.blocks.set([
        { id: 'img1', type: 'image', url: 'https://example.com/test.png', rotation: 0 }
      ]);

      component.rotateImage('img1');
      expect(component.blocks()[0].rotation).toBe(90);

      component.rotateImage('img1');
      expect(component.blocks()[0].rotation).toBe(180);

      component.rotateImage('img1');
      expect(component.blocks()[0].rotation).toBe(270);

      component.rotateImage('img1');
      expect(component.blocks()[0].rotation).toBe(0);
    });

    it('cycleBlockAlign cycles alignment left -> right -> center', () => {
      component.blocks.set([
        { id: 'img1', type: 'image', url: 'https://example.com/test.png', align: 'center' }
      ]);

      component.cycleBlockAlign('img1');
      expect(component.blocks()[0].align).toBe('left');

      component.cycleBlockAlign('img1');
      expect(component.blocks()[0].align).toBe('right');

      component.cycleBlockAlign('img1');
      expect(component.blocks()[0].align).toBe('center');
    });

    it('cycleBlockLayout cycles width presets inset -> wide -> full', () => {
      component.blocks.set([
        { id: 'img1', type: 'image', url: 'https://example.com/test.png', layout: 'inset' }
      ]);

      component.cycleBlockLayout('img1');
      expect(component.blocks()[0].layout).toBe('wide');

      component.cycleBlockLayout('img1');
      expect(component.blocks()[0].layout).toBe('full');

      component.cycleBlockLayout('img1');
      expect(component.blocks()[0].layout).toBe('inset');
    });

    it('openAltTextModal and saveAltText update image alt attribute', () => {
      component.blocks.set([
        { id: 'img1', type: 'image', url: 'https://example.com/test.png', alt: '' }
      ]);

      component.openAltTextModal('img1');
      expect(component.showAltTextModal()).toBe(true);

      component.altTextInput.set('Architecture system diagram');
      component.saveAltText();

      expect(component.showAltTextModal()).toBe(false);
      expect(component.blocks()[0].alt).toBe('Architecture system diagram');
    });
  });

  describe('Stage B4: Video Operations', () => {
    it('openPosterModal and savePosterUrl update video posterUrl attribute', () => {
      component.blocks.set([
        { id: 'v1', type: 'video', url: 'https://example.com/video.mp4', posterUrl: '' }
      ]);

      component.openPosterModal('v1');
      expect(component.showPosterModal()).toBe(true);

      component.posterUrlInput.set('https://example.com/poster.jpg');
      component.savePosterUrl();

      expect(component.showPosterModal()).toBe(false);
      expect(component.blocks()[0].posterUrl).toBe('https://example.com/poster.jpg');
    });
  });

  describe('Stage B5: Table Enhancements', () => {
    it('openTablePicker and confirmTableInsert create table with custom dimensions', () => {
      component.blocks.set([
        { id: 'p1', type: 'paragraph', text: '' }
      ]);
      component.focusedBlockId.set('p1');

      component.openTablePicker('p1');
      expect(component.showTablePickerModal()).toBe(true);

      component.tablePickerRows.set(4);
      component.tablePickerCols.set(5);
      component.confirmTableInsert();

      expect(component.showTablePickerModal()).toBe(false);
      const tableBlock = component.blocks().find(b => b.type === 'table');
      expect(tableBlock).toBeDefined();
      expect(tableBlock?.tableData?.rows.length).toBe(4);
      expect(tableBlock?.tableData?.rows[0].length).toBe(5);
      expect(tableBlock?.tableData?.headerRow).toBe(true);
      expect(tableBlock?.tableData?.alignments?.length).toBe(5);
    });

    it('insertTableRowAbove and insertTableRowBelow insert rows at proper position', () => {
      component.blocks.set([
        {
          id: 't1',
          type: 'table',
          tableData: {
            headerRow: true,
            rows: [['A1', 'B1'], ['A2', 'B2']],
            alignments: ['left', 'left']
          }
        }
      ]);
      component.onTableCellFocus('t1', 1, 0);

      component.insertTableRowAbove('t1');
      expect(component.blocks()[0].tableData?.rows.length).toBe(3);
      expect(component.blocks()[0].tableData?.rows[1]).toEqual(['', '']);

      component.insertTableRowBelow('t1');
      expect(component.blocks()[0].tableData?.rows.length).toBe(4);
    });

    it('insertTableColumnLeft and insertTableColumnRight insert column and alignment', () => {
      component.blocks.set([
        {
          id: 't1',
          type: 'table',
          tableData: {
            headerRow: true,
            rows: [['A1', 'B1'], ['A2', 'B2']],
            alignments: ['left', 'center']
          }
        }
      ]);
      component.onTableCellFocus('t1', 0, 1);

      component.insertTableColumnRight('t1');
      const td = component.blocks()[0].tableData!;
      expect(td.rows[0].length).toBe(3);
      expect(td.alignments?.length).toBe(3);
    });

    it('deleteActiveTableRow and deleteActiveTableColumn delete focused row/col', () => {
      component.blocks.set([
        {
          id: 't1',
          type: 'table',
          tableData: {
            headerRow: true,
            rows: [['A1', 'B1'], ['A2', 'B2'], ['A3', 'B3']],
            alignments: ['left', 'center']
          }
        }
      ]);
      component.onTableCellFocus('t1', 1, 0);

      component.deleteActiveTableRow('t1');
      expect(component.blocks()[0].tableData?.rows.length).toBe(2);
      expect(component.blocks()[0].tableData?.rows[1]).toEqual(['A3', 'B3']);

      component.deleteActiveTableColumn('t1');
      expect(component.blocks()[0].tableData?.rows[0].length).toBe(1);
    });

    it('cycleTableCellAlignment cycles alignment between left -> center -> right', () => {
      component.blocks.set([
        {
          id: 't1',
          type: 'table',
          tableData: {
            headerRow: true,
            rows: [['A1', 'B1']],
            alignments: ['left', 'left']
          }
        }
      ]);
      component.onTableCellFocus('t1', 0, 1);

      component.cycleTableCellAlignment('t1');
      expect(component.blocks()[0].tableData?.alignments?.[1]).toBe('center');

      component.cycleTableCellAlignment('t1');
      expect(component.blocks()[0].tableData?.alignments?.[1]).toBe('right');

      component.cycleTableCellAlignment('t1');
      expect(component.blocks()[0].tableData?.alignments?.[1]).toBe('left');
    });
  });

  describe('Stage B6: Categories & "+" Quick Menu', () => {
    it('triggerTableInsertPrompt opens table size picker', () => {
      component.triggerTableInsertPrompt();
      expect(component.showTablePickerModal()).toBe(true);
    });
  });

  describe('Stage B7: Clipboard Image Paste', () => {
    it('onCanvasPaste ignores non-image pastes and intercepts image files', () => {
      const mockFile = new File(['mock'], 'pasted.png', { type: 'image/png' });
      const mockEvent = {
        clipboardData: {
          files: [mockFile]
        },
        preventDefault: vi.fn()
      } as unknown as ClipboardEvent;

      component.onCanvasPaste(mockEvent);
      expect(mockEvent.preventDefault).toHaveBeenCalled();
      const imgBlock = component.blocks().find(b => b.type === 'image');
      expect(imgBlock).toBeDefined();
    });
  });

  describe('Phase 1: Audit Bug Fixes', () => {
    it('1. Divider: is a selectable non-text block with keyboard Backspace removal and undo', () => {
      const divBlock: DocBlock = { id: 'd1', type: 'divider' };
      const pBlock: DocBlock = { id: 'p1', type: 'paragraph', text: 'Hello' };
      component.blocks.set([pBlock, divBlock]);

      expect(component.isNonTextBlock('divider')).toBe(true);

      component.selectBlock('d1');
      expect(component.isBlockSelected('d1')).toBe(true);

      // Backspace on selected divider removes it and pushes history
      const keyEvent = {
        key: 'Backspace',
        preventDefault: vi.fn(),
        target: { tagName: 'DIV' }
      } as unknown as KeyboardEvent;

      component.onBlockContainerKeyDown(keyEvent, divBlock, 1);
      expect(component.blocks().some(b => b.id === 'd1')).toBe(false);

      // Undo restores the divider
      component.undo();
      expect(component.blocks().some(b => b.id === 'd1')).toBe(true);
    });

    it('2. Table: deletes active cell row and column, not only the last row/col', () => {
      component.blocks.set([
        {
          id: 't1',
          type: 'table',
          tableData: {
            headerRow: true,
            rows: [
              ['R0C0', 'R0C1', 'R0C2'],
              ['R1C0', 'R1C1', 'R1C2'],
              ['R2C0', 'R2C1', 'R2C2']
            ],
            alignments: ['left', 'center', 'right']
          }
        }
      ]);

      // Focus middle cell (Row 1, Col 1)
      component.onTableCellFocus('t1', 1, 1);

      // Delete active row (Row 1 should be removed)
      component.deleteActiveTableRow('t1');
      const rowsAfterRowDel = component.blocks()[0].tableData?.rows || [];
      expect(rowsAfterRowDel.length).toBe(2);
      expect(rowsAfterRowDel[0][0]).toBe('R0C0');
      expect(rowsAfterRowDel[1][0]).toBe('R2C0');

      // Delete active column (Col 1 should be removed)
      component.deleteActiveTableColumn('t1');
      const rowsAfterColDel = component.blocks()[0].tableData?.rows || [];
      expect(rowsAfterColDel[0]).toEqual(['R0C0', 'R0C2']);
      expect(rowsAfterColDel[1]).toEqual(['R2C0', 'R2C2']);
      expect(component.blocks()[0].tableData?.alignments).toEqual(['left', 'right']);
    });

    it('3. Table insert: initializes tableData in convertBlock and convertBlockAndClose', () => {
      component.blocks.set([
        { id: 'p1', type: 'paragraph', text: '' }
      ]);

      component.convertBlock('p1', 'table');
      const converted = component.blocks()[0];
      expect(converted.type).toBe('table');
      expect(converted.tableData).toBeDefined();
      expect(converted.tableData?.headerRow).toBe(true);
      expect(converted.tableData?.rows.length).toBe(3);
      expect(converted.tableData?.rows[0].length).toBe(3);

      // Also via convertBlockAndClose
      component.blocks.set([
        { id: 'p2', type: 'paragraph', text: 'Some existing text' }
      ]);
      component.convertBlockAndClose('p2', 'table');
      const inserted = component.blocks().find(b => b.type === 'table');
      expect(inserted).toBeDefined();
      expect(inserted?.tableData).toBeDefined();
      expect(inserted?.tableData?.rows.length).toBe(3);
    });

    it('4. Image & file replace: preserves layout and alt text when replacing image', () => {
      component.blocks.set([
        {
          id: 'img1',
          type: 'image',
          url: 'https://example.com/old.png',
          alt: 'Old Alt Text',
          layout: 'wide',
          caption: 'My Caption'
        }
      ]);
      component.docId.set('doc-1');

      const mockFile = new File(['content'], 'new.png', { type: 'image/png' });
      const event = {
        target: {
          files: [mockFile]
        }
      } as unknown as Event;

      const uploadSpy = vi.spyOn((component as any).docService, 'uploadImage').mockReturnValue(of({
        id: 'u1',
        url: 'https://example.com/new.png',
        filename: 'new.png',
        originalFilename: 'new.png',
        mediaType: 'image/png',
        sizeBytes: 100
      }));

      component.onReplaceImageFile('img1', event);
      const updatedImg = component.blocks()[0];
      expect(updatedImg.url).toBe('https://example.com/new.png');
      expect(updatedImg.alt).toBe('Old Alt Text');
      expect(updatedImg.layout).toBe('wide');
      expect(updatedImg.caption).toBe('My Caption');
    });

    it('5. List indent: Tab indents and Shift+Tab outdents list items up to 6 levels', () => {
      component.blocks.set([
        {
          id: 'l1',
          type: 'bullet_list',
          items: ['Item 1', 'Item 2'],
          itemLevels: [0, 0]
        }
      ]);

      const tabEvent = {
        key: 'Tab',
        shiftKey: false,
        preventDefault: vi.fn()
      } as unknown as KeyboardEvent;

      // Tab indents item 1 from 0 to 1
      component.onListKeyDown('l1', 1, tabEvent, 'bullet');
      expect(tabEvent.preventDefault).toHaveBeenCalled();
      expect(component.blocks()[0].itemLevels?.[1]).toBe(1);

      // Repeat indents up to max 5 (6 levels total: 0..5)
      for (let i = 0; i < 10; i++) {
        component.onListKeyDown('l1', 1, tabEvent, 'bullet');
      }
      expect(component.blocks()[0].itemLevels?.[1]).toBe(5);

      // Shift+Tab outdents back
      const shiftTabEvent = {
        key: 'Tab',
        shiftKey: true,
        preventDefault: vi.fn()
      } as unknown as KeyboardEvent;

      component.onListKeyDown('l1', 1, shiftTabEvent, 'bullet');
      expect(component.blocks()[0].itemLevels?.[1]).toBe(4);

      // Enter on indented item preserves level on next item
      const enterEvent = {
        key: 'Enter',
        preventDefault: vi.fn()
      } as unknown as KeyboardEvent;
      component.blocks()[0].items = ['Item 1', 'Item 2 with text'];
      component.onListKeyDown('l1', 1, enterEvent, 'bullet');
      expect(component.blocks()[0].items?.length).toBe(3);
      expect(component.blocks()[0].itemLevels?.[2]).toBe(4);
    });

    it('6. Code block: getCodeLineNumbers and copyCode work in edit mode', async () => {
      const lineCount = component.getCodeLineNumbers('line 1\nline 2\nline 3');
      expect(lineCount.length).toBe(3);

      const emptyLineCount = component.getCodeLineNumbers('');
      expect(emptyLineCount.length).toBe(1);

      const mockEvent = {
        stopPropagation: vi.fn()
      } as unknown as MouseEvent;

      const writeTextSpy = vi.fn().mockResolvedValue(undefined);
      Object.assign(navigator, {
        clipboard: {
          writeText: writeTextSpy
        }
      });

      component.copyCode('const x = 10;', 'code-block-1', mockEvent);
      expect(mockEvent.stopPropagation).toHaveBeenCalled();
      expect(writeTextSpy).toHaveBeenCalledWith('const x = 10;');
      await Promise.resolve();
      expect(component.copiedBlockId()).toBe('code-block-1');
    });

    it('7. Verify block deletion and undo restoration across block types', () => {
      // Test Backspace on empty paragraph deletes and undo restores it
      const p1: DocBlock = { id: 'p1', type: 'paragraph', text: 'First' };
      const p2: DocBlock = { id: 'p2', type: 'paragraph', text: '' };
      component.blocks.set([p1, p2]);

      const backspaceEvent = {
        key: 'Backspace',
        preventDefault: vi.fn(),
        target: { selectionStart: 0, selectionEnd: 0 }
      } as unknown as KeyboardEvent;

      component.onBlockKeyDown('p2', 1, backspaceEvent);
      expect(component.blocks().length).toBe(1);
      expect(component.blocks()[0].id).toBe('p1');

      // Undo restores p2
      component.undo();
      expect(component.blocks().length).toBe(2);
      expect(component.blocks()[1].id).toBe('p2');

      // Test deleteBlockWithUndo on code block
      const codeBlock: DocBlock = { id: 'c1', type: 'code', text: 'console.log(1)' };
      component.blocks.set([p1, codeBlock]);
      component.deleteBlockWithUndo('c1');
      expect(component.blocks().some(b => b.id === 'c1')).toBe(false);

      // Undo restores code block
      component.undo();
      expect(component.blocks().some(b => b.id === 'c1')).toBe(true);
      expect(component.blocks().find(b => b.id === 'c1')?.text).toBe('console.log(1)');
    });
  });

  describe('Editor Enhancements Parts 1-6 (Selection Toolbar, Block Controls, Active Highlight, Erase Icon, Keyboard Delete & Fast Ops)', () => {
    it('Part 1: Selection toolbar opens in right sidebar and slides out cleanly on close before unmounting', () => {
      // 1. Text selection triggers openSelectionToolbar -> right sidebar 'selection' mode
      component.openSelectionToolbar({ x: 100, y: 150, placement: 'top' });
      expect(component.showSelectionToolbar()).toBe(true);
      expect(component.activeRightSidebar()).toBe('selection');
      expect(component.isSelectionToolbarClosing()).toBe(false);
      expect(component.activeSelectionToolbar()).toEqual({ x: 100, y: 150, placement: 'top' });

      // 2. Dismiss triggers closing animation state while keeping right sidebar in DOM
      component.dismissSelectionToolbar();
      expect(component.isSelectionToolbarClosing()).toBe(true);
      expect(component.activeRightSidebar()).toBe('selection');
      expect(component.activeSelectionToolbar()).not.toBeNull();

      // 3. animationend completes exit and unmounts right sidebar from DOM
      component.onSelectionToolbarAnimationEnd({} as AnimationEvent);
      expect(component.isSelectionToolbarClosing()).toBe(false);
      expect(component.activeSelectionToolbar()).toBeNull();
      expect(component.activeRightSidebar()).toBeNull();
      expect(component.showSelectionToolbar()).toBe(false);
    });

    it('Right Sidebar: Selecting a non-text element opens element inspector and animates closed on dismiss or title focus', () => {
      const p1: DocBlock = { id: 'p1', type: 'paragraph', text: 'Body paragraph' };
      const img1: DocBlock = { id: 'img1', type: 'image', url: 'https://example.com/pic.png' };
      component.blocks.set([p1, img1]);

      // 1. Selecting image opens right sidebar in 'element' mode
      component.selectBlock('img1');
      expect(component.activeRightSidebar()).toBe('element');
      expect(component.displayElementBlock()?.id).toBe('img1');
      expect(component.isSelectionToolbarClosing()).toBe(false);

      // 2. Focusing a text block deselects element and starts slide-out close animation
      component.setFocusedBlock('p1');
      expect(component.selectedBlockId()).toBeNull();
      expect(component.isSelectionToolbarClosing()).toBe(true);
      expect(component.activeRightSidebar()).toBe('element');
      expect(component.displayElementBlock()?.id).toBe('img1');

      // 3. animationend removes right sidebar
      component.onSelectionToolbarAnimationEnd({} as AnimationEvent);
      expect(component.activeRightSidebar()).toBeNull();
      expect(component.isSelectionToolbarClosing()).toBe(false);

      // 4. Focusing title clears active block highlight and closes sidebar if open
      component.selectBlock('img1');
      expect(component.activeRightSidebar()).toBe('element');
      component.onTitleFocus();
      expect(component.focusedBlockId()).toBeNull();
      expect(component.selectedBlockId()).toBeNull();
      expect(component.isSelectionToolbarClosing()).toBe(true);
    });

    it('Part 2: Block controls stay visible when block is focused (working/active) or selected', () => {
      const p1: DocBlock = { id: 'b1', type: 'paragraph', text: 'Active block' };
      const p2: DocBlock = { id: 'b2', type: 'paragraph', text: 'Second block' };
      component.blocks.set([p1, p2]);

      // When cursor is in block 1
      component.focusedBlockId.set('b1');
      const isB1Visible = component.focusedBlockId() === 'b1' || component.hoveredBlockId() === 'b1' || component.isBlockSelected('b1');
      const isB2Visible = component.focusedBlockId() === 'b2' || component.hoveredBlockId() === 'b2' || component.isBlockSelected('b2');
      expect(isB1Visible).toBe(true);
      expect(isB2Visible).toBe(false);

      // When moving to block 2
      component.focusedBlockId.set('b2');
      expect(component.focusedBlockId() === 'b1' || component.hoveredBlockId() === 'b1' || component.isBlockSelected('b1')).toBe(false);
      expect(component.focusedBlockId() === 'b2' || component.hoveredBlockId() === 'b2' || component.isBlockSelected('b2')).toBe(true);
    });

    it('Part 5: Non-text block identification and keyboard deletion with nearest text focus', () => {
      // 1. Verify all required non-text types are recognized
      expect(component.isNonTextBlock('image')).toBe(true);
      expect(component.isNonTextBlock('video')).toBe(true);
      expect(component.isNonTextBlock('embed')).toBe(true);
      expect(component.isNonTextBlock('file')).toBe(true);
      expect(component.isNonTextBlock('divider')).toBe(true);
      expect(component.isNonTextBlock('table')).toBe(true);
      expect(component.isNonTextBlock('paragraph')).toBe(false);

      // 2. Test deleting an image block moves cursor to previous text block first
      const p1: DocBlock = { id: 'p1', type: 'paragraph', text: 'Before' };
      const img: DocBlock = { id: 'img1', type: 'image', url: 'https://example.com/test.png' };
      const p2: DocBlock = { id: 'p2', type: 'paragraph', text: 'After' };
      component.blocks.set([p1, img, p2]);

      // Select image block and press Delete via global shortcut
      component.selectBlock('img1');
      const deleteEvent = {
        key: 'Delete',
        ctrlKey: false,
        metaKey: false,
        shiftKey: false,
        altKey: false,
        preventDefault: vi.fn()
      } as unknown as KeyboardEvent;

      component.handleGlobalShortcuts(deleteEvent);
      expect(component.blocks().length).toBe(2);
      expect(component.blocks().map(b => b.id)).toEqual(['p1', 'p2']);
      expect(component.focusedBlockId()).toBe('p1'); // previous text block focused first

      // 3. Undo restores the image block
      component.undo();
      expect(component.blocks().length).toBe(3);
      expect(component.blocks()[1].id).toBe('img1');

      // 4. Test deleting a divider at index 0 moves cursor to next text block
      const divBlock: DocBlock = { id: 'div1', type: 'divider' };
      component.blocks.set([divBlock, p2]);
      component.selectBlock('div1');
      component.handleGlobalShortcuts(deleteEvent);
      expect(component.blocks().length).toBe(1);
      expect(component.blocks()[0].id).toBe('p2');
      expect(component.focusedBlockId()).toBe('p2'); // next text block focused when no previous
    });

    it('Part 5 & 3: Backspace guard in text blocks preserves text editing and does not delete non-empty blocks', () => {
      const p1: DocBlock = { id: 'p1', type: 'paragraph', text: 'Hello' };
      component.blocks.set([p1]);

      // Backspace while text is present does NOT delete the block
      const backspaceWithText = {
        key: 'Backspace',
        preventDefault: vi.fn(),
        target: { selectionStart: 3, selectionEnd: 3, value: 'Hello' }
      } as unknown as KeyboardEvent;

      component.onBlockKeyDown('p1', 0, backspaceWithText);
      expect(component.blocks().length).toBe(1);
      expect(backspaceWithText.preventDefault).not.toHaveBeenCalled();
    });

    it('Part 6: Fast operations — Alt+ArrowUp/Down to move and Ctrl+Shift+D to duplicate', () => {
      const t1: DocBlock = {
        id: 't1',
        type: 'table',
        tableData: {
          rows: [['A', 'B'], ['1', '2']],
          headerRow: true
        }
      };
      const p1: DocBlock = { id: 'p1', type: 'paragraph', text: 'Text block' };
      component.blocks.set([t1, p1]);

      // 1. Move table down via Alt+ArrowDown
      component.focusedBlockId.set('t1');
      const altArrowDown = {
        key: 'ArrowDown',
        altKey: true,
        ctrlKey: false,
        metaKey: false,
        shiftKey: false,
        preventDefault: vi.fn()
      } as unknown as KeyboardEvent;

      component.handleGlobalShortcuts(altArrowDown);
      expect(component.blocks()[0].id).toBe('p1');
      expect(component.blocks()[1].id).toBe('t1');

      // Undo restores original order
      component.undo();
      expect(component.blocks()[0].id).toBe('t1');
      expect(component.blocks()[1].id).toBe('p1');

      // 2. Duplicate table via Ctrl+Shift+D
      const ctrlShiftD = {
        key: 'd',
        altKey: false,
        ctrlKey: true,
        metaKey: false,
        shiftKey: true,
        preventDefault: vi.fn()
      } as unknown as KeyboardEvent;

      component.handleGlobalShortcuts(ctrlShiftD);
      expect(component.blocks().length).toBe(3);
      expect(component.blocks()[1].type).toBe('table');
      expect(component.blocks()[1].tableData?.rows).toEqual([['A', 'B'], ['1', '2']]);
      expect(component.blocks()[1].id).not.toBe('t1'); // new unique ID

      // Undo restores 2 blocks
      component.undo();
      expect(component.blocks().length).toBe(2);
    });
  });

  describe('Multi-Block Markdown Paste, Multi-Row Wrapping & Selection Turn-Into Paragraph', () => {
    it('parsePastedContentToBlocks splits headings, paragraphs, lists, quotes, code, dividers, and inline styles cleanly', () => {
      const sample = [
        '# Acklet Content Architecture',
        '',
        '## Objective',
        '',
        'Paragraph with **bold** and `inline` text.',
        'Second line in same paragraph.',
        '',
        '### Sub-section',
        '- Stories',
        '- Tools',
        '  - Nested utility',
        '',
        '1. First step',
        '2. Second step',
        '',
        '---',
        '',
        '> Important editorial quote',
        '',
        '```ts',
        'const x = 1;',
        '```'
      ].join('\n');

      const parsed = component.parsePastedContentToBlocks(sample);
      expect(parsed.map(b => b.type)).toEqual([
        'heading1',
        'heading2',
        'paragraph',
        'heading3',
        'bullet_list',
        'numbered_list',
        'divider',
        'quote',
        'code'
      ]);
      expect(parsed[0].text).toBe('Acklet Content Architecture');
      expect(parsed[1].text).toBe('Objective');
      expect(parsed[2].text).toBe('Paragraph with bold and inline text.\nSecond line in same paragraph.');
      expect(parsed[2].formats).toEqual([
        { start: 15, end: 19, type: 'bold' },
        { start: 24, end: 30, type: 'code' }
      ]);
      expect(parsed[4].items).toEqual(['Stories', 'Tools', 'Nested utility']);
      expect(parsed[4].itemLevels).toEqual([0, 0, 1]);
      expect(parsed[5].items).toEqual(['First step', 'Second step']);
      expect(parsed[7].text).toBe('Important editorial quote');
      expect(parsed[8].codeLanguage).toBe('ts');
      expect(parsed[8].text).toBe('const x = 1;');
    });

    it('onTextBlockPaste into an empty heading1 or paragraph creates multiple typed blocks instead of forcing one format', () => {
      component.blocks.set([{ id: 'h1-empty', type: 'heading1', text: '' }]);
      const preventDefault = vi.fn();
      const pasteEvent = {
        preventDefault,
        clipboardData: {
          files: [],
          getData: (t: string) => t === 'text/plain' ? '# Main Title\n\nBody paragraph\n- Bullet one' : ''
        },
        target: { selectionStart: 0, selectionEnd: 0 }
      } as unknown as ClipboardEvent;

      component.onTextBlockPaste(pasteEvent, 'h1-empty', 0);
      expect(preventDefault).toHaveBeenCalled();
      expect(component.blocks().map(b => b.type)).toEqual(['heading1', 'paragraph', 'bullet_list']);
      expect(component.blocks()[0].text).toBe('Main Title');
      expect(component.blocks()[1].text).toBe('Body paragraph');
      expect(component.blocks()[2].items).toEqual(['Bullet one']);

      component.undo();
      expect(component.blocks().length).toBe(1);
      expect(component.blocks()[0].text).toBe('');
    });

    it('onTextBlockPaste mid-block starts pasted content on new subsequent blocks without flattening existing text', () => {
      component.blocks.set([{ id: 'p-1', type: 'paragraph', text: 'Intro words after' }]);
      const preventDefault = vi.fn();
      const pasteEvent = {
        preventDefault,
        clipboardData: {
          files: [],
          getData: (t: string) => t === 'text/plain' ? '## Section\nDetails here' : ''
        },
        target: { selectionStart: 11, selectionEnd: 12 }
      } as unknown as ClipboardEvent;

      component.onTextBlockPaste(pasteEvent, 'p-1', 0);
      expect(preventDefault).toHaveBeenCalled();
      expect(component.blocks().map(b => b.type)).toEqual(['paragraph', 'heading2', 'paragraph', 'paragraph']);
      expect(component.blocks()[0].text).toBe('Intro words');
      expect(component.blocks()[1].text).toBe('Section');
      expect(component.blocks()[2].text).toBe('Details here');
      expect(component.blocks()[3].text).toBe('after');
    });

    it('onParagraphChange does not flatten multi-line # markdown text into a single heading1 block', () => {
      component.blocks.set([{ id: 'p-multi', type: 'paragraph', text: '# Line 1\nLine 2' }]);
      component.onParagraphChange('p-multi', '# Line 1\nLine 2');
      expect(component.blocks()[0].type).toBe('paragraph');
    });

    it('convertSelectedBlock turns only the selected line(s) into H1 without altering above lines and supports Ctrl+Z / Ctrl+Y / Cmd+Shift+Z', () => {
      const fullText = 'At the end, report.\n\nnothing here\n\nhello wold how are you there';
      component.blocks.set([{ id: 'p-wrap', type: 'paragraph', text: fullText }]);
      component.focusedBlockId.set('p-wrap');

      const selStart = fullText.indexOf('hello wold');
      const selEnd = fullText.length;
      component.onTextSelect({
        target: {
          selectionStart: selStart,
          selectionEnd: selEnd,
          getBoundingClientRect: () => ({ top: 100, bottom: 130, left: 40, width: 200 })
        }
      } as unknown as Event, 'p-wrap');

      component.convertSelectedBlock('heading1');

      expect(component.blocks().map(b => b.type)).toEqual(['paragraph', 'heading1']);
      expect(component.blocks()[0].text).toBe('At the end, report.\n\nnothing here');
      expect(component.blocks()[1].text).toBe('hello wold how are you there');

      // Ctrl+Z undoes H1 split cleanly back to original multi-line paragraph
      const ctrlZ = { key: 'z', ctrlKey: true, metaKey: false, shiftKey: false, altKey: false, preventDefault: vi.fn() } as unknown as KeyboardEvent;
      component.handleGlobalShortcuts(ctrlZ);
      expect(ctrlZ.preventDefault).toHaveBeenCalled();
      expect(component.blocks().length).toBe(1);
      expect(component.blocks()[0].type).toBe('paragraph');
      expect(component.blocks()[0].text).toBe(fullText);

      // Ctrl+Y redoes H1 conversion
      const ctrlY = { key: 'y', ctrlKey: true, metaKey: false, shiftKey: false, altKey: false, preventDefault: vi.fn() } as unknown as KeyboardEvent;
      component.handleGlobalShortcuts(ctrlY);
      expect(ctrlY.preventDefault).toHaveBeenCalled();
      expect(component.blocks().map(b => b.type)).toEqual(['paragraph', 'heading1']);

      // Undo again then Cmd+Shift+Z redoes H1 conversion
      component.handleGlobalShortcuts(ctrlZ);
      expect(component.blocks().length).toBe(1);
      const cmdShiftZ = { key: 'Z', ctrlKey: false, metaKey: true, shiftKey: true, altKey: false, preventDefault: vi.fn() } as unknown as KeyboardEvent;
      component.handleGlobalShortcuts(cmdShiftZ);
      expect(cmdShiftZ.preventDefault).toHaveBeenCalled();
      expect(component.blocks().map(b => b.type)).toEqual(['paragraph', 'heading1']);
    });

    it('keyboard Undo and Redo revert and reapply inline styling and typing bursts cleanly', () => {
      component.blocks.set([{ id: 'p-style', type: 'paragraph', text: 'Initial' }]);
      component.focusedBlockId.set('p-style');

      // Simulate typing burst then format bold
      component.onBlockKeyDown('p-style', 0, {
        key: '!',
        ctrlKey: false,
        metaKey: false,
        altKey: false,
        shiftKey: false,
        preventDefault: vi.fn()
      } as unknown as KeyboardEvent);
      component.blocks()[0].text = 'Initial!';

      component.onTextSelect({
        target: {
          selectionStart: 0,
          selectionEnd: 7,
          getBoundingClientRect: () => ({ top: 100, bottom: 130, left: 40, width: 120 })
        }
      } as unknown as Event, 'p-style');
      component.applyFormat('bold');
      expect(component.blocks()[0].formats?.length).toBe(1);

      const ctrlZ = { key: 'z', ctrlKey: true, metaKey: false, shiftKey: false, altKey: false, preventDefault: vi.fn() } as unknown as KeyboardEvent;
      component.handleGlobalShortcuts(ctrlZ);
      expect(component.blocks()[0].formats || []).toEqual([]);
      expect(component.blocks()[0].text).toBe('Initial!');

      component.handleGlobalShortcuts(ctrlZ);
      expect(component.blocks()[0].text).toBe('Initial');

      const ctrlY = { key: 'y', ctrlKey: true, metaKey: false, shiftKey: false, altKey: false, preventDefault: vi.fn() } as unknown as KeyboardEvent;
      component.handleGlobalShortcuts(ctrlY);
      expect(component.blocks()[0].text).toBe('Initial!');
      component.handleGlobalShortcuts(ctrlY);
      expect(component.blocks()[0].formats?.length).toBe(1);
    });

    it('tracks rotated media aspect ratio buckets cleanly from natural dimensions', () => {
      component.blocks.set([{ id: 'img-rot', type: 'image', url: 'https://example.com/screen.png', rotation: 90 }]);
      expect(component.getMediaRotatedAspectRatioBucket('img-rot')).toBe('1');

      component.onMediaImageLoad('img-rot', {
        target: { naturalWidth: 1366, naturalHeight: 768 }
      } as unknown as Event);
      expect(component.getMediaRotatedAspectRatioBucket('img-rot')).toBe('0.55');

      component.onMediaImageLoad('img-rot', {
        target: { naturalWidth: 400, naturalHeight: 720 }
      } as unknown as Event);
      expect(component.getMediaRotatedAspectRatioBucket('img-rot')).toBe('1.8');
    });

    it('targets the active element or text selection block for the right sidebar and flips upward above the zoom bar near bottom', () => {
      component.blocks.set([
        { id: 'b1', type: 'paragraph', text: 'First block' },
        { id: 'b2', type: 'image', url: 'https://example.com/pic.png' }
      ]);

      component.selectBlock('b2');
      expect(component.activeRightSidebar()).toBe('element');
      expect(component.inspectorTargetBlockId()).toBe('b2');

      const prevDoc = (globalThis as unknown as { document?: unknown }).document;
      try {
        (globalThis as unknown as { document?: unknown }).document = {
          querySelector: (sel: string) => {
            if (sel === '.docs-editor__viewport') {
              return { getBoundingClientRect: () => ({ top: 0, bottom: 800, height: 800 }) };
            }
            if (sel === '[data-block-id="b2"]') {
              return { getBoundingClientRect: () => ({ top: 620, bottom: 760, height: 140 }) };
            }
            return null;
          }
        };

        component.updateRightSidebarEdge();
        expect(component.rightSidebarAnchorEdge()).toBe('bottom-up');

        (globalThis as unknown as { document?: unknown }).document = {
          querySelector: (sel: string) => {
            if (sel === '.docs-editor__viewport') {
              return { getBoundingClientRect: () => ({ top: 0, bottom: 800, height: 800 }) };
            }
            if (sel === '[data-block-id="b2"]') {
              return { getBoundingClientRect: () => ({ top: 120, bottom: 320, height: 200 }) };
            }
            return null;
          }
        };
        component.updateRightSidebarEdge();
        expect(component.rightSidebarAnchorEdge()).toBe('top-down');

        // Scrolled past top of viewport: keep top-down so sidebar stays pinned at top of viewport
        (globalThis as unknown as { document?: unknown }).document = {
          querySelector: (sel: string) => {
            if (sel === '.docs-editor__viewport') {
              return { getBoundingClientRect: () => ({ top: 0, bottom: 800, height: 800 }) };
            }
            if (sel === '[data-block-id="b2"]') {
              return { getBoundingClientRect: () => ({ top: -180, bottom: 320, height: 500 }) };
            }
            return null;
          }
        };
        component.updateRightSidebarEdge();
        expect(component.rightSidebarAnchorEdge()).toBe('top-down');
      } finally {
        (globalThis as unknown as { document?: unknown }).document = prevDoc;
      }

      component.onTextSelect({
        target: {
          selectionStart: 0,
          selectionEnd: 5,
          getBoundingClientRect: () => ({ top: 80, bottom: 110, left: 40, width: 100 })
        }
      } as unknown as Event, 'b1');
      expect(component.activeRightSidebar()).toBe('selection');
      expect(component.inspectorTargetBlockId()).toBe('b1');
    });

    it('tracks canvas scroll-to-top visibility and jumps back to targeted component on header click', () => {
      component.blocks.set([
        { id: 'b1', type: 'paragraph', text: 'First block' },
        { id: 'b2', type: 'image', url: 'https://example.com/pic.png', radius: 'sharp' }
      ]);
      component.selectBlock('b2');

      expect(component.isCanvasScrolledDown()).toBe(false);
      expect(component.renderScrollTopBtn()).toBe(false);
      component.onCanvasScroll({ target: { scrollTop: 320 } } as unknown as Event);
      expect(component.isCanvasScrolledDown()).toBe(true);
      expect(component.renderScrollTopBtn()).toBe(true);
      expect(component.isScrollTopClosing()).toBe(false);

      const scrollToMock = vi.fn();
      const scrollIntoViewMock = vi.fn();
      const focusMock = vi.fn();
      const prevDoc = (globalThis as unknown as { document?: unknown }).document;
      try {
        (globalThis as unknown as { document?: unknown }).document = {
          querySelector: (sel: string) => {
            if (sel === '.docs-editor__canvas') {
              return { scrollTo: scrollToMock, scrollTop: 320 };
            }
            if (sel === '[data-block-id="b2"]') {
              return { scrollIntoView: scrollIntoViewMock, focus: focusMock };
            }
            return null;
          }
        };

        component.scrollToInspectorTarget();
        expect(scrollIntoViewMock).toHaveBeenCalledWith({ behavior: 'smooth', block: 'center' });
        expect(focusMock).toHaveBeenCalled();

        component.scrollCanvasToTop();
        expect(scrollToMock).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
        expect(component.isCanvasScrolledDown()).toBe(false);
        expect(component.isScrollTopClosing()).toBe(true);
        component.onScrollTopAnimationEnd({ animationName: 'docsScrollTopExit' } as unknown as AnimationEvent);
        expect(component.renderScrollTopBtn()).toBe(false);
        expect(component.isScrollTopClosing()).toBe(false);
      } finally {
        (globalThis as unknown as { document?: unknown }).document = prevDoc;
      }
    });

    it('auto-detects code languages, supports manual dropdown override, wrap toggle, and syntax color tokens', async () => {
      const { detectCodeLanguage, highlightCodeHtml } = await import('../../utils/syntax-highlight.util');

      const jsonCode = '{\n  "version": 1,\n  "skills": {\n    "source": "github"\n  }\n}';
      const javaCode = 'private int gcd(int a, int b) {\n  while (b != 0) {\n    int temp = b;\n    b = a % b;\n  }\n  return a;\n}';

      expect(detectCodeLanguage(jsonCode)).toBe('json');
      expect(detectCodeLanguage(javaCode)).toBe('java');

      const highlightedJson = highlightCodeHtml(jsonCode, 'auto');
      expect(highlightedJson).toContain('docs-syntax-property');
      expect(highlightedJson).toContain('docs-syntax-number');
      expect(highlightedJson).toContain('docs-syntax-string');

      const highlightedJava = highlightCodeHtml(javaCode, 'auto');
      expect(highlightedJava).toContain('docs-syntax-keyword');
      expect(highlightedJava).toContain('docs-syntax-function');

      component.blocks.set([
        { id: 'c1', type: 'code', text: jsonCode, codeLanguage: 'auto', codeWrap: false }
      ]);
      expect(component.getDetectedCodeLanguageLabel(jsonCode)).toBe('JSON');
      expect(component.getCodeLanguageSelection(component.blocks()[0])).toBe('auto');

      component.onCodeLanguageChange('c1', 'java');
      expect(component.blocks()[0].codeLanguage).toBe('java');

      component.toggleCodeWrap('c1');
      expect(component.blocks()[0].codeWrap).toBe(true);
      component.toggleCodeWrap('c1');
      expect(component.blocks()[0].codeWrap).toBe(false);
    });

    it('preserves caret & selection, inserts Tab indentation without moving focus, syncs scroll, and auto-selects detected language cleanly', async () => {
      const { highlightCodeIncremental, createCodeLineHighlightCache } = await import('../../utils/syntax-highlight.util');

      const cache = createCodeLineHighlightCache();
      const first = highlightCodeIncremental(cache, 'c-inc', '{"a": 1}\n{"b": 2}', 'auto');
      const second = highlightCodeIncremental(cache, 'c-inc', '{"a": 1}\n{"b": 3}', 'auto');
      expect(first).toContain('docs-syntax-property');
      expect(second).toContain('3');

      const jsonBody = '{"version": 1, "active": true}';
      component.blocks.set([
        { id: 'c2', type: 'code', text: jsonBody, codeLanguage: 'typescript', codeLanguageManual: true, codeWrap: false },
        { id: 'c2-auto', type: 'code', text: jsonBody, codeLanguage: 'auto', codeWrap: false },
        { id: 'c2-empty', type: 'code', text: '', codeLanguage: 'auto', codeWrap: false }
      ]);

      // Explicit manual choice stays locked
      expect(component.blocks()[0].codeLanguage).toBe('typescript');
      expect(component.getCodeTriggerLabel(component.blocks()[0])).toBe('TypeScript');
      expect(component.isCodeLanguageOptionSelected(component.blocks()[0], 'typescript')).toBe(true);

      // Auto mode directly shows and selects the detected language (JSON), or Auto when empty
      expect(component.getCodeTriggerLabel(component.blocks()[1])).toBe('JSON');
      expect(component.isCodeLanguageOptionSelected(component.blocks()[1], 'json')).toBe(true);
      expect(component.isCodeLanguageOptionSelected(component.blocks()[1], 'auto')).toBe(false);
      expect(component.getCodeTriggerLabel(component.blocks()[2])).toBe('Auto');
      expect(component.isCodeLanguageOptionSelected(component.blocks()[2], 'auto')).toBe(true);

      // Tab inserts 2 spaces at caret inside code block instead of changing focus
      const setSelectionRangeMock = vi.fn();
      const tabEvent = {
        key: 'Tab',
        shiftKey: false,
        ctrlKey: false,
        metaKey: false,
        altKey: false,
        target: {
          selectionStart: 1,
          selectionEnd: 1,
          value: jsonBody,
          setSelectionRange: setSelectionRangeMock
        },
        preventDefault: vi.fn(),
        stopPropagation: vi.fn()
      } as unknown as KeyboardEvent;
      component.onBlockKeyDown('c2', 0, tabEvent);
      expect(tabEvent.preventDefault).toHaveBeenCalled();
      expect(component.blocks()[0].text).toBe('{  "version": 1, "active": true}');
      expect(setSelectionRangeMock).toHaveBeenCalledWith(3, 3);

      // Ctrl+A stays scoped inside code textarea
      const ctrlA = {
        key: 'a',
        ctrlKey: true,
        metaKey: false,
        shiftKey: false,
        altKey: false,
        preventDefault: vi.fn(),
        stopPropagation: vi.fn()
      } as unknown as KeyboardEvent;
      component.onBlockKeyDown('c2', 0, ctrlA);
      expect(ctrlA.stopPropagation).toHaveBeenCalled();

      // Mouse / keyboard selection updates active selection cleanly inside code block
      component.onTextSelect({
        target: {
          selectionStart: 3,
          selectionEnd: 12,
          getBoundingClientRect: () => ({ top: 100, bottom: 130, left: 40, width: 120 })
        }
      } as unknown as Event, 'c2');
      expect(component.activeSelectionRange()).toEqual({ start: 3, end: 12, blockId: 'c2' });

      // Scroll sync keeps highlight pre aligned with textarea both vertically and horizontally
      const preMock = { scrollTop: 0, scrollLeft: 0 } as unknown as HTMLElement;
      component.onCodeScroll({ target: { scrollTop: 48, scrollLeft: 64 } } as unknown as Event, preMock);
      expect(preMock.scrollTop).toBe(48);
      expect(preMock.scrollLeft).toBe(64);
    });

    it('supports multi-line Tab/Shift+Tab, smart Enter auto-indent, bracket pairing, and red wavy syntax checking with toggle', async () => {
      const { highlightCodeHtml, validateCodeSyntax } = await import('../../utils/syntax-highlight.util');

      // 1. Multi-line Tab & Shift+Tab
      component.blocks.set([
        { id: 'c4', type: 'code', text: '"a": 1,\n"b": 2', codeLanguage: 'json' }
      ]);
      const setRange = vi.fn();
      const target4 = { selectionStart: 0, selectionEnd: 14, value: '"a": 1,\n"b": 2', setSelectionRange: setRange };
      component.onBlockKeyDown('c4', 0, {
        key: 'Tab', shiftKey: false, ctrlKey: false, metaKey: false, altKey: false,
        target: target4, preventDefault: vi.fn(), stopPropagation: vi.fn()
      } as unknown as KeyboardEvent);
      expect(component.blocks()[0].text).toBe('  "a": 1,\n  "b": 2');
      expect(setRange).toHaveBeenCalledWith(2, 18);

      target4.selectionStart = 2;
      target4.selectionEnd = 18;
      target4.value = component.blocks()[0].text!;
      component.onBlockKeyDown('c4', 0, {
        key: 'Tab', shiftKey: true, ctrlKey: false, metaKey: false, altKey: false,
        target: target4, preventDefault: vi.fn(), stopPropagation: vi.fn()
      } as unknown as KeyboardEvent);
      expect(component.blocks()[0].text).toBe('"a": 1,\n"b": 2');
      expect(setRange).toHaveBeenLastCalledWith(0, 14);

      // 2. Smart Enter auto-indent & bracket split ({|})
      component.blocks.set([{ id: 'c5', type: 'code', text: '{\n  "k": {}', codeLanguage: 'json' }]);
      const ta5 = { selectionStart: 10, selectionEnd: 10, value: '{\n  "k": {}', setSelectionRange: vi.fn() };
      component.onBlockKeyDown('c5', 0, {
        key: 'Enter', shiftKey: false, ctrlKey: false, metaKey: false, altKey: false,
        target: ta5, preventDefault: vi.fn(), stopPropagation: vi.fn()
      } as unknown as KeyboardEvent);
      expect(component.blocks()[0].text).toBe('{\n  "k": {\n    \n  }');
      expect(ta5.setSelectionRange).toHaveBeenCalledWith(15, 15);

      // 3. Auto-pair { and empty pair Backspace removal
      component.blocks.set([{ id: 'c6', type: 'code', text: '', codeLanguage: 'json' }]);
      const ta6 = { selectionStart: 0, selectionEnd: 0, value: '', setSelectionRange: vi.fn() };
      component.onBlockKeyDown('c6', 0, {
        key: '{', shiftKey: true, ctrlKey: false, metaKey: false, altKey: false,
        target: ta6, preventDefault: vi.fn(), stopPropagation: vi.fn()
      } as unknown as KeyboardEvent);
      expect(component.blocks()[0].text).toBe('{}');
      expect(ta6.setSelectionRange).toHaveBeenCalledWith(1, 1);

      ta6.selectionStart = 1;
      ta6.selectionEnd = 1;
      ta6.value = '{}';
      component.onBlockKeyDown('c6', 0, {
        key: 'Backspace', shiftKey: false, ctrlKey: false, metaKey: false, altKey: false,
        target: ta6, preventDefault: vi.fn(), stopPropagation: vi.fn()
      } as unknown as KeyboardEvent);
      expect(component.blocks()[0].text).toBe('');

      // 4. Syntax-only red underline highlighting + toggle button
      const brokenJson = '{\n  "version": 1,\n  "skills": {not\n}';
      const errors = validateCodeSyntax(brokenJson, 'json');
      expect(errors.length).toBeGreaterThan(0);

      const htmlOn = highlightCodeHtml(brokenJson, 'auto', true);
      expect(htmlOn).toContain('docs-syntax-error');

      const htmlOff = highlightCodeHtml(brokenJson, 'auto', false);
      expect(htmlOff).not.toContain('docs-syntax-error');

      component.blocks.set([
        { id: 'c7', type: 'code', text: brokenJson, codeLanguage: 'auto' }
      ]);
      expect(component.isCodeSyntaxCheckEnabled(component.blocks()[0])).toBe(true);
      expect(component.hasCodeSyntaxErrors(component.blocks()[0])).toBe(true);

      component.toggleCodeSyntaxCheck('c7');
      expect(component.isCodeSyntaxCheckEnabled(component.blocks()[0])).toBe(false);
      expect(component.hasCodeSyntaxErrors(component.blocks()[0])).toBe(false);
      const renderedDisabled = String(component.formatHighlightedCodeHtml(component.blocks()[0]));
      expect(renderedDisabled).not.toContain('docs-syntax-error');

      component.toggleCodeSyntaxCheck('c7');
      expect(component.isCodeSyntaxCheckEnabled(component.blocks()[0])).toBe(true);
      const renderedEnabled = String(component.formatHighlightedCodeHtml(component.blocks()[0]));
      expect(renderedEnabled).toContain('docs-syntax-error');
    });

    it('opens custom language dropdown on click, supports Arrow/Enter/type-ahead navigation, and returns focus on Escape', () => {
      component.blocks.set([
        { id: 'c3', type: 'code', text: 'print("hi")', codeLanguage: 'auto' }
      ]);

      const triggerFocus = vi.fn();
      const menuFocus = vi.fn();
      const prevDoc = (globalThis as unknown as { document?: unknown }).document;
      try {
        (globalThis as unknown as { document?: unknown }).document = {
          querySelector: (sel: string) => {
            if (sel === '.docs-editor__viewport') {
              return { getBoundingClientRect: () => ({ top: 0, bottom: 800, height: 800 }) };
            }
            if (sel === '[data-code-lang-trigger="c3"]') {
              return { getBoundingClientRect: () => ({ top: 120, bottom: 150 }), focus: triggerFocus };
            }
            if (sel === '[data-code-lang-menu="c3"]') {
              return { focus: menuFocus };
            }
            return null;
          }
        };

        component.toggleCodeLanguageMenu('c3');
        expect(component.openCodeLangBlockId()).toBe('c3');

        // Type-ahead 'py' jumps to Python
        component.onCodeLangMenuKeyDown('c3', { key: 'p', preventDefault: vi.fn(), stopPropagation: vi.fn(), ctrlKey: false, metaKey: false, altKey: false } as unknown as KeyboardEvent);
        component.onCodeLangMenuKeyDown('c3', { key: 'y', preventDefault: vi.fn(), stopPropagation: vi.fn(), ctrlKey: false, metaKey: false, altKey: false } as unknown as KeyboardEvent);
        expect(component.codeLanguageOptions[component.codeLangActiveIndex()].value).toBe('python');

        // ArrowDown moves to next option, ArrowUp returns to python, Enter selects
        component.onCodeLangMenuKeyDown('c3', { key: 'ArrowDown', preventDefault: vi.fn(), stopPropagation: vi.fn() } as unknown as KeyboardEvent);
        component.onCodeLangMenuKeyDown('c3', { key: 'ArrowUp', preventDefault: vi.fn(), stopPropagation: vi.fn() } as unknown as KeyboardEvent);
        component.onCodeLangMenuKeyDown('c3', { key: 'Enter', preventDefault: vi.fn(), stopPropagation: vi.fn() } as unknown as KeyboardEvent);
        expect(component.blocks()[0].codeLanguage).toBe('python');
        expect(component.openCodeLangBlockId()).toBeNull();

        // Re-open and close on Escape -> closes menu and restores trigger focus
        component.toggleCodeLanguageMenu('c3');
        expect(component.openCodeLangBlockId()).toBe('c3');
        component.onCodeLangMenuKeyDown('c3', { key: 'Escape', preventDefault: vi.fn(), stopPropagation: vi.fn() } as unknown as KeyboardEvent);
        expect(component.openCodeLangBlockId()).toBeNull();
        vi.runAllTimers();
        expect(triggerFocus).toHaveBeenCalled();
      } finally {
        (globalThis as unknown as { document?: unknown }).document = prevDoc;
      }
    });

    it('opens Section Templates library from + dock and inserts Overview, FAQ, and Pros & Cons blocks', async () => {
      const { TOOL_SECTION_TEMPLATES } = await import('../../utils/tool-doc-templates.util');

      component.blocks.set([{ id: 'p1', type: 'paragraph', text: '' }]);
      component.openSectionLibrary('p1');
      expect(component.showTemplateLibrary()).toBe(true);

      const overviewTpl = TOOL_SECTION_TEMPLATES.find(t => t.sectionType === 'overview')!;
      component.onSectionTemplatePicked(overviewTpl);
      expect(component.showTemplateLibrary()).toBe(false);
      expect(component.blocks()[0].type).toBe('tool_section');
      expect(component.blocks()[0].toolSection?.type).toBe('overview');

      const faqTpl = TOOL_SECTION_TEMPLATES.find(t => t.sectionType === 'faq')!;
      const prosConsTpl = TOOL_SECTION_TEMPLATES.find(t => t.sectionType === 'pros_cons')!;
      component.openSectionLibrary(component.blocks()[0].id);
      component.onSectionTemplatePicked(faqTpl);
      component.openSectionLibrary(component.blocks()[1].id);
      component.onSectionTemplatePicked(prosConsTpl);

      const types = component.blocks().filter(b => b.type === 'tool_section').map(b => b.toolSection?.type);
      expect(types).toEqual(['overview', 'faq', 'pros_cons']);
    });

    it('shows and animates scroll-to-top and scroll-to-bottom buttons in edit and preview modes', () => {
      component.setMode('preview');
      expect(component.mode()).toBe('preview');

      const previewCanvas = {
        scrollTop: 320,
        scrollHeight: 2000,
        clientHeight: 700,
        scrollTo: vi.fn()
      } as unknown as HTMLElement;
      const prevDoc = (globalThis as unknown as { document?: unknown }).document;
      (globalThis as unknown as { document?: unknown }).document = {
        querySelector: vi.fn((sel: string) => (sel === '.docs-editor__preview-canvas' ? previewCanvas : null))
      };

      try {
        component.onCanvasScroll({ target: previewCanvas } as unknown as Event);
        expect(component.isCanvasScrolledDown()).toBe(true);
        expect(component.renderScrollTopBtn()).toBe(true);
        expect(component.renderScrollBottomBtn()).toBe(true);
        expect(component.isScrollTopClosing()).toBe(false);
        expect(component.isScrollBottomClosing()).toBe(false);

        component.scrollCanvasToTop();
        expect(component.isCanvasScrolledDown()).toBe(false);
        expect(component.isScrollTopClosing()).toBe(true);

        component.scrollCanvasToBottom();
        expect(component.isCanvasScrolledDown()).toBe(true);
        expect(component.isScrollBottomClosing()).toBe(true);
      } finally {
        (globalThis as unknown as { document?: unknown }).document = prevDoc;
      }
    });

    it('supports granular undo and redo within modular tool sections without deleting the whole section', () => {
      component.blocks.set([{ id: 'p0', type: 'paragraph', text: 'Intro' }]);
      component.undoStack = [];
      component.redoStack = [];

      // Insert an Overview section block
      component.pushHistorySnapshot();
      component.blocks.set([
        { id: 'p0', type: 'paragraph', text: 'Intro' },
        {
          id: 'sec1',
          type: 'tool_section',
          sectionData: { id: 'sec1', type: 'overview', title: 'Overview', summary: '' }
        }
      ]);

      // Simulate typing summary inside section (field A)
      const summaryField = { id: 'summary-input' } as unknown as HTMLElement;
      component.onToolSectionTyping(summaryField);
      component.blocks()[1].sectionData!.summary = 'First summary';

      // Simulate attaching an uploaded image inside the section (discrete edit)
      component.pushHistorySnapshot();
      component.blocks()[1].sectionData!.overviewMediaUrl = '/api/v1/docs/media/shot.png';
      component.blocks()[1].sectionData!.overviewMediaType = 'image';

      // Undo #1 removes only the attached image while keeping the section & summary
      component.undo();
      expect(component.blocks().length).toBe(2);
      expect(component.blocks()[1].type).toBe('tool_section');
      expect(component.blocks()[1].sectionData?.summary).toBe('First summary');
      expect(component.blocks()[1].sectionData?.overviewMediaUrl).toBeUndefined();

      // Undo #2 reverts only the summary edit while still keeping the section block
      component.undo();
      expect(component.blocks().length).toBe(2);
      expect(component.blocks()[1].sectionData?.summary).toBe('');

      // Redo restores summary then attached image step-by-step
      component.redo();
      expect(component.blocks()[1].sectionData?.summary).toBe('First summary');
      expect(component.blocks()[1].sectionData?.overviewMediaUrl).toBeUndefined();

      component.redo();
      expect(component.blocks()[1].sectionData?.overviewMediaUrl).toBe('/api/v1/docs/media/shot.png');
    });

    it('exposes Font Style dropdown on text selection, updates block font with undo support, and animates close', () => {
      const h1: DocBlock = { id: 'h1', type: 'heading1', text: 'Architecture & Technical Appendix' };
      const codeBlk: DocBlock = { id: 'c1', type: 'code', text: 'const x = 1;', codeLanguage: 'typescript' };
      component.blocks.set([h1, codeBlk]);
      component.undoStack = [];
      component.redoStack = [];

      // Simulate selecting text in Heading 1
      component.onTextSelect({
        target: {
          selectionStart: 0,
          selectionEnd: 12,
          getBoundingClientRect: () => ({ top: 180, bottom: 220, left: 200, width: 400 })
        }
      } as unknown as Event, 'h1');

      expect(component.activeRightSidebar()).toBe('selection');
      expect(component.canCustomizeSelectionFont()).toBe(true);
      expect(component.selectedBlockFont()).toBe('default');
      expect(component.fontStyleOptions.map(o => o.value)).toEqual([
        'default',
        'sans',
        'serif',
        'geist',
        'instrument',
        'classic-serif',
        'mono',
        'geist-mono'
      ]);

      // Toggle dropdown open -> apply 'geist' -> animates menu close while keeping selection sidebar open
      component.toggleFontMenu();
      expect(component.showFontMenu()).toBe(true);
      expect(component.isFontMenuClosing()).toBe(false);

      component.applySelectedBlockFont('geist');
      expect(component.blocks()[0].fontFamily).toBe('geist');
      expect(component.selectedBlockFontOption().label).toBe('Geist');
      expect(component.isFontMenuClosing()).toBe(true);
      expect(component.activeRightSidebar()).toBe('selection');

      vi.advanceTimersByTime(175);
      expect(component.showFontMenu()).toBe(false);
      expect(component.isFontMenuClosing()).toBe(false);

      // Reset to default removes override; Undo restores 'geist'
      component.applySelectedBlockFont('default');
      expect(component.blocks()[0].fontFamily).toBeUndefined();
      component.undo();
      expect(component.blocks()[0].fontFamily).toBe('geist');

      // Code blocks do not allow arbitrary non-mono font style overrides
      component.onTextSelect({
        target: {
          selectionStart: 0,
          selectionEnd: 5,
          getBoundingClientRect: () => ({ top: 260, bottom: 300, left: 200, width: 400 })
        }
      } as unknown as Event, 'c1');
      expect(component.canCustomizeSelectionFont()).toBe(false);
    });

    it('keeps left outline tree closed by default and animates open/close with topic & section metadata', () => {
      component.title.set('JSONLens Deep Dive');
      component.blocks.set([
        { id: 'h-intro', type: 'heading1', text: 'Introduction' },
        {
          id: 'sec-faq',
          type: 'tool_section',
          toolSection: { id: 'inner-faq', type: 'faq', title: 'Common Questions' }
        }
      ]);

      // Hidden by default until the list-tree trigger button is clicked
      expect(component.outlineOpen()).toBe(false);
      expect(component.isOutlineClosing()).toBe(false);
      expect(component.outlineSectionTypeLabel('sec-faq')).toBe('FAQ');

      // Open animates in and exposes headings + sections
      component.openOutline();
      expect(component.outlineOpen()).toBe(true);
      expect(component.isOutlineClosing()).toBe(false);
      expect(component.outlineHeadings().map(h => h.text)).toEqual(['Introduction', 'Common Questions']);

      // Selecting topic root resets active heading
      component.activeOutlineId.set('sec-faq');
      component.scrollOutlineToTop();
      expect(component.activeOutlineId()).toBeNull();

      // Close icon triggers animated slide-out before unmounting
      component.closeOutline();
      expect(component.outlineOpen()).toBe(true);
      expect(component.isOutlineClosing()).toBe(true);

      component.onOutlineAnimationEnd({} as AnimationEvent);
      expect(component.outlineOpen()).toBe(false);
      expect(component.isOutlineClosing()).toBe(false);
    });

    it('shows animated between-section prompt only in valid inter-block gaps and activates full-page tail editor on click', () => {
      const sec1: DocBlock = {
        id: 'sec-1',
        type: 'tool_section',
        toolSection: { id: 's1', type: 'features', title: 'Capabilities & Features' }
      };
      const sec2: DocBlock = {
        id: 'sec-2',
        type: 'tool_section',
        toolSection: { id: 's2', type: 'use_cases', title: 'Use Cases Cards' }
      };
      component.blocks.set([sec1, sec2]);
      component.undoStack = [];
      component.redoStack = [];

      // Top & between-section prompt shown; bottom after final section is open tail canvas (false)
      expect(component.shouldShowBetweenPrompt(0, 'top')).toBe(true);
      expect(component.shouldShowBetweenPrompt(0, 'bottom')).toBe(true);
      expect(component.shouldShowBetweenPrompt(1, 'bottom')).toBe(false);

      // Clicking "Click to add content here" between sec-1 and sec-2 inserts a live paragraph editor at index 1
      component.insertEditorBlockAt(1);
      expect(component.blocks().length).toBe(3);
      const inserted = component.blocks()[1];
      expect(inserted.type).toBe('paragraph');
      expect(component.focusedBlockId()).toBe(inserted.id);
      expect(component.lastInsertedEditorBlockId()).toBe(inserted.id);
      expect(component.lastCaret()).toEqual({ blockId: inserted.id, start: 0, end: 0 });

      // While an empty paragraph sits between sections, redundant adjacent between-prompts stay hidden
      expect(component.shouldShowBetweenPrompt(0, 'bottom')).toBe(false);
      expect(component.shouldShowBetweenPrompt(1, 'bottom')).toBe(false);

      vi.advanceTimersByTime(350);
      expect(component.lastInsertedEditorBlockId()).toBeNull();

      // Inserted block supports inline formatting and markdown Space shortcuts identically to any editor block
      inserted.text = 'Hello world';
      expect(component.shouldShowBetweenPrompt(0, 'bottom')).toBe(true);
      expect(component.shouldShowBetweenPrompt(1, 'bottom')).toBe(true);

      component.onTextSelect({
        target: {
          selectionStart: 0,
          selectionEnd: 5,
          getBoundingClientRect: () => ({ top: 200, bottom: 230, left: 200, width: 300 })
        }
      } as unknown as Event, inserted.id);
      component.applyFormat('bold');
      expect(component.blocks()[1].formats).toEqual([{ start: 0, end: 5, type: 'bold' }]);

      // Space after '#' converts the inserted paragraph into heading1 cleanly
      component.blocks()[1].text = '#';
      component.onBlockKeyDown(inserted.id, 1, {
        key: ' ',
        preventDefault: vi.fn(),
        target: { selectionStart: 1, selectionEnd: 1, value: '#' }
      } as unknown as KeyboardEvent);
      expect(component.blocks()[1].type).toBe('heading1');
      expect(component.blocks()[2].id).toBe('sec-2');

      // Undo reverts back cleanly
      component.undo();
      expect(component.blocks()[1].type).toBe('paragraph');

      // Bottom + quick toolbar "Add text" option inserts a new live paragraph line after active section and closes menu
      component.openPlusMenu('sec-1');
      expect(component.activePlusBlockId()).toBe('sec-1');
      component.insertTextBlockFromQuickToolbar('sec-1');
      expect(component.activePlusBlockId()).toBeNull();
      expect(component.blocks()[1].type).toBe('paragraph');
      expect(component.focusedBlockId()).toBe(component.blocks()[1].id);

      // Clicking empty space below the last section creates + focuses a trailing paragraph, and subsequent clicks reuse it
      component.blocks.set([sec1, sec2]);
      component.focusedBlockId.set('sec-1');
      component.onCanvasTailClick();
      expect(component.blocks().length).toBe(3);
      const tailBlock = component.blocks()[2];
      expect(tailBlock.type).toBe('paragraph');
      expect(component.focusedBlockId()).toBe(tailBlock.id);
      expect(component.isTrailingBlockFocusedEmptyParagraph()).toBe(true);

      // Clicking tail space again when focus moved away re-focuses the existing trailing empty paragraph without duplicating it
      component.focusedBlockId.set('sec-2');
      expect(component.isTrailingBlockFocusedEmptyParagraph()).toBe(false);
      component.onCanvasTailClick();
      expect(component.blocks().length).toBe(3);
      expect(component.focusedBlockId()).toBe(tailBlock.id);
      expect(component.lastCaret()).toEqual({ blockId: tailBlock.id, start: 0, end: 0 });

      // Clicking empty space below a non-empty paragraph appends a new live paragraph ready to type
      tailBlock.text = 'Finished line';
      component.onCanvasTailClick();
      expect(component.blocks().length).toBe(4);
      expect(component.blocks()[3].type).toBe('paragraph');
      expect(component.blocks()[3].text).toBe('');
      expect(component.focusedBlockId()).toBe(component.blocks()[3].id);
    });
  });

  describe('Drag & Drop Resources & Live Drop Target Indicator', () => {
    it('shows context-aware drop indicator during dragover and clears on dragleave or dragend', () => {
      const sec1: DocBlock = {
        id: 'sec-1',
        type: 'tool_section',
        toolSection: { id: 's1', type: 'features', title: 'Features' }
      };
      const tailEmpty: DocBlock = { id: 'p-tail', type: 'paragraph', text: '' };
      component.blocks.set([sec1, tailEmpty]);

      const dtImg = {
        types: ['Files'],
        items: [{ kind: 'file', type: 'image/png' }],
        files: [],
        dropEffect: 'none'
      } as unknown as DataTransfer;

      const dragOverEvent = {
        dataTransfer: dtImg,
        clientY: 400,
        preventDefault: vi.fn()
      } as unknown as DragEvent;

      component.onCanvasDragOver(dragOverEvent);
      expect(dragOverEvent.preventDefault).toHaveBeenCalled();
      expect(dtImg.dropEffect).toBe('copy');
      expect(component.dropHintLabel()).toBe('Drop image here');
      // Clamped right before trailing empty paragraph so order stays clean
      expect(component.dropInsertIndex()).toBe(1);

      const dtMultiVideo = {
        types: ['Files'],
        items: [
          { kind: 'file', type: 'video/mp4' },
          { kind: 'file', type: 'video/webm' }
        ],
        files: []
      } as unknown as DataTransfer;
      expect(component.resolveDropHintLabel(dtMultiVideo)).toBe('Drop 2 videos here');
      expect(component.resolveDropHintLabel({ types: ['text/uri-list'], items: [], files: [] } as unknown as DataTransfer))
        .toBe('Drop link or media here');

      component.onWindowDragEnd();
      expect(component.dropInsertIndex()).toBeNull();
    });

    it('drops multiple images and video files at exact index and uploads via DocService', async () => {
      const docService = injector.get(DocService);
      component.docId.set('doc-123');
      const uploadImageSpy = vi.spyOn(docService, 'uploadImage').mockReturnValue(of({
        id: 'img-1',
        url: 'https://cdn.example.com/shot.png',
        filename: 'shot.png',
        originalFilename: 'shot.png',
        mediaType: 'image/png',
        sizeBytes: 1200
      }));
      const uploadVideoSpy = vi.spyOn(docService, 'uploadVideo').mockReturnValue(of({
        id: 'vid-1',
        url: 'https://cdn.example.com/demo.mp4',
        filename: 'demo.mp4',
        originalFilename: 'demo.mp4',
        mediaType: 'video/mp4',
        sizeBytes: 4200
      }));

      const sec1: DocBlock = {
        id: 'sec-1',
        type: 'tool_section',
        toolSection: { id: 's1', type: 'features', title: 'Features' }
      };
      const sec2: DocBlock = {
        id: 'sec-2',
        type: 'tool_section',
        toolSection: { id: 's2', type: 'use_cases', title: 'Use Cases' }
      };
      component.blocks.set([sec1, sec2]);

      const imgFile = new File(['pngbytes'], 'shot.png', { type: 'image/png' });
      const vidFile = new File(['mp4bytes'], 'demo.mp4', { type: 'video/mp4' });
      const dt = {
        types: ['Files'],
        files: [imgFile, vidFile],
        getData: vi.fn().mockReturnValue('')
      } as unknown as DataTransfer;

      await component.handleDroppedDataTransfer(dt, 1);

      const blocks = component.blocks();
      expect(blocks[0].id).toBe('sec-1');
      expect(blocks[1].type).toBe('image');
      expect(blocks[1].url).toBe('https://cdn.example.com/shot.png');
      expect(blocks[2].type).toBe('video');
      expect(blocks[2].url).toBe('https://cdn.example.com/demo.mp4');
      expect(blocks[2].embedType).toBe('upload');
      expect(blocks[3].id).toBe('sec-2');
      expect(uploadImageSpy).toHaveBeenCalledTimes(1);
      expect(uploadVideoSpy).toHaveBeenCalledTimes(1);
    });

    it('drops code, markdown, and binary attachment files accurately', async () => {
      component.blocks.set([{ id: 'b1', type: 'paragraph', text: 'Intro' }]);

      const jsonFile = new File(['{"ok":true}'], 'config.json', { type: 'application/json' });
      (jsonFile as unknown as { text: () => Promise<string> }).text = vi.fn().mockResolvedValue('{"ok":true}');

      const mdFile = new File(['# Overview\n\nBody paragraph'], 'notes.md', { type: 'text/markdown' });
      (mdFile as unknown as { text: () => Promise<string> }).text = vi.fn().mockResolvedValue('# Overview\n\nBody paragraph');

      const pdfFile = new File(['%PDF-1.4'], 'spec.pdf', { type: 'application/pdf' });

      const dt = {
        types: ['Files'],
        files: [jsonFile, mdFile, pdfFile],
        getData: vi.fn().mockReturnValue('')
      } as unknown as DataTransfer;

      await component.handleDroppedDataTransfer(dt, 1);

      const list = component.blocks();
      expect(list[1].type).toBe('code');
      expect(list[1].codeLanguage).toBe('json');
      expect(list[1].text).toBe('{"ok":true}');
      expect(list[2].type).toBe('heading1');
      expect(list[2].text).toBe('Overview');
      expect(list[3].type).toBe('paragraph');
      expect(list[3].text).toBe('Body paragraph');
      expect(list[4].type).toBe('file');
      expect(list[4].fileName).toBe('spec.pdf');
    });

    it('drops YouTube video URLs, direct image URLs, and enriches web resource URLs cleanly', async () => {
      const docService = injector.get(DocService);
      vi.spyOn(docService, 'resolveUrlPreview').mockReturnValue(of({
        url: 'https://acklet.com/tools/jsonlens',
        directImage: false,
        blockedLocal: false,
        title: 'JSONLens Workspace',
        description: 'Inspect and format JSON instantly.'
      }));

      component.blocks.set([{ id: 'b1', type: 'paragraph', text: 'Start' }]);

      const dt = {
        types: ['text/uri-list'],
        files: [],
        getData: (type: string) =>
          type === 'text/uri-list'
            ? [
                '# comment',
                'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
                'https://example.com/diagram.webp',
                'https://acklet.com/tools/jsonlens'
              ].join('\n')
            : ''
      } as unknown as DataTransfer;

      await component.handleDroppedDataTransfer(dt, 1);

      const list = component.blocks();
      expect(list[1].type).toBe('video');
      expect(list[1].embedType).toBe('youtube');
      expect(list[1].embedId).toBe('dQw4w9WgXcQ');
      expect(list[2].type).toBe('image');
      expect(list[2].url).toBe('https://example.com/diagram.webp');
      expect(list[3].type).toBe('link_card');
      expect(list[3].linkTitle).toBe('JSONLens Workspace');
      expect(list[3].linkDescription).toBe('Inspect and format JSON instantly.');
    });
  });

  describe('Image & Video Sizing, Fit, Flip & Image-Only Crop', () => {
    it('cycles width and height presets in one button click for both images and videos alongside fit, flip, and reset', () => {
      const imgBlock: DocBlock = {
        id: 'img-1',
        type: 'image',
        url: 'https://example.com/tall-bridge.jpg',
        layout: 'full'
      };
      const vidBlock: DocBlock = {
        id: 'vid-1',
        type: 'video',
        url: 'https://example.com/demo.mp4',
        embedType: 'upload',
        layout: 'inset'
      };
      component.blocks.set([imgBlock, vidBlock]);
      component.undoStack = [];
      component.redoStack = [];

      // Cycle Height presets repeatedly with a single button handler (Auto -> 240 -> 360 -> 480 -> 600 -> Auto)
      component.cycleMediaHeight('img-1');
      expect(component.blocks()[0].heightPx).toBe(240);
      component.cycleMediaHeight('img-1');
      expect(component.blocks()[0].heightPx).toBe(360);
      component.cycleMediaHeight('img-1');
      expect(component.blocks()[0].heightPx).toBe(480);
      component.cycleMediaHeight('img-1');
      expect(component.blocks()[0].heightPx).toBe(600);
      component.cycleMediaHeight('img-1');
      expect(component.blocks()[0].heightPx).toBeUndefined();

      // Flip, fit, and Width cycle
      component.flipImageHorizontal('img-1');
      component.cycleMediaFit('img-1');
      component.cycleBlockLayout('img-1');
      const updatedImg = component.blocks()[0];
      expect(updatedImg.flipH).toBe(true);
      expect(updatedImg.mediaFit).toBe('contain');
      expect(updatedImg.layout).toBe('inset');
      expect(updatedImg.widthPx).toBeUndefined();

      // Custom dragged height snaps to next larger preset on click
      component.blocks.update(list => list.map(b => (b.id === 'vid-1' ? { ...b, widthPx: 640, heightPx: 300 } : b)));
      component.cycleMediaHeight('vid-1');
      expect(component.blocks()[1].heightPx).toBe(360);
      component.cycleMediaFit('vid-1');
      expect(component.blocks()[1].mediaFit).toBe('cover');

      component.resetMediaSize('vid-1', 'all');
      const updatedVid = component.blocks()[1];
      expect(updatedVid.widthPx).toBeUndefined();
      expect(updatedVid.heightPx).toBeUndefined();
    });

    it('supports interactive image crop with Save, Discard, Aspect presets, Reset, and blocks Crop on video', () => {
      const imgBlock: DocBlock = {
        id: 'img-crop',
        type: 'image',
        url: 'https://example.com/photo.jpg',
        layout: 'inset'
      };
      const vidBlock: DocBlock = {
        id: 'vid-nocrop',
        type: 'video',
        url: 'https://example.com/clip.mp4',
        embedType: 'upload',
        layout: 'inset'
      };
      component.blocks.set([imgBlock, vidBlock]);

      // Video must never enter crop mode
      component.startImageCrop('vid-nocrop');
      expect(component.croppingBlockId()).toBeNull();

      // Open image crop mode
      component.startImageCrop('img-crop');
      expect(component.croppingBlockId()).toBe('img-crop');
      expect(component.cropDraftRect()).toMatchObject({ x: 0, y: 0, width: 100, height: 100 });

      // Apply 1:1 aspect preset & discard does not mutate block
      component.setCropAspectPreset('1:1');
      expect(component.cropAspectPreset()).toBe('1:1');
      component.discardImageCrop();
      expect(component.croppingBlockId()).toBeNull();
      expect(component.blocks()[0].cropRect).toBeUndefined();

      // Re-open, adjust draft crop, and save
      component.startImageCrop('img-crop');
      component.cropDraftRect.set({
        x: 10,
        y: 25,
        width: 80,
        height: 50,
        naturalRatio: 0.5,
        aspect: 'free'
      });
      component.saveImageCrop();
      expect(component.croppingBlockId()).toBeNull();
      const croppedBlock = component.blocks()[0];
      expect(hasActiveCrop(croppedBlock.cropRect)).toBe(true);
      expect(getMediaCropFrameStyle(croppedBlock)).toMatchObject({
        aspectRatio: '0.8000',
        width: '100%'
      });
      expect(getMediaCropImgStyle(croppedBlock)).toEqual({
        width: '125.0000%',
        height: '200.0000%',
        left: '-12.5000%',
        top: '-50.0000%'
      });

      // Undo restores pre-crop state cleanly
      component.undo();
      expect(component.blocks()[0].cropRect).toBeUndefined();

      // Full reset crop + save removes cropRect cleanly
      component.startImageCrop('img-crop');
      component.resetCropDraft();
      component.saveImageCrop();
      expect(component.blocks()[0].cropRect).toBeUndefined();
    });
  });

  describe('UX Audit Refinements — Loading, Publish Sync, Shortcuts & Publish Workbench', () => {
    it('tracks initial loading and recoverable load errors in DocsEditorComponent and removes obsolete shortcuts', () => {
      // Obsolete slash/emoji triggers are absent while real active shortcuts are listed
      const allLabels = component.shortcutGroups.flatMap(g => g.items.map(i => i.label));
      const allKeys = component.shortcutGroups.flatMap(g => g.items.map(i => i.keys));
      expect(allLabels).not.toContain('Slash Commands');
      expect(allLabels).not.toContain('Emoji Picker');
      expect(allKeys).not.toContain('/');
      expect(allKeys).not.toContain(':');
      expect(allKeys).toContain('Ctrl+F');
      expect(allLabels).toContain('Move Block Up / Down');

      // Failed document load sets loadError and retryLoadDocument recovers cleanly
      component.docId.set('doc-retry');
      const getDocSpy = vi.spyOn((component as any).docService, 'getDocument')
        .mockReturnValueOnce(throwError(() => ({ error: { message: 'Temporary outage' } })))
        .mockReturnValueOnce(of({
          id: 'doc-retry',
          title: 'Recovered Story',
          status: 'DRAFT',
          version: 3,
          blocks: [{ id: 'b1', type: 'paragraph', text: 'Body text' }]
        }));

      (component as any).loadDocument('doc-retry');
      expect(component.isInitialLoading()).toBe(false);
      expect(component.loadError()).toContain('Temporary outage');

      component.retryLoadDocument();
      expect(getDocSpy).toHaveBeenCalledTimes(2);
      expect(component.loadError()).toBeNull();
      expect(component.title()).toBe('Recovered Story');
    });

    it('goToPublish creates a draft for unsaved stories and flushes dirty edits before navigating', () => {
      const routerSpy = vi.spyOn((component as any).router, 'navigate');
      const createSpy = vi.spyOn((component as any).docService, 'createDocument')
        .mockReturnValue(of({ id: 'new-doc-77', version: 1 }));
      const saveSpy = vi.spyOn((component as any).docService, 'saveBlocks')
        .mockReturnValue(of({ id: 'new-doc-77', version: 2 }));

      // Brand-new unsaved story at /new creates draft + saves before navigating
      component.docId.set('');
      component.title.set('Fresh Story');
      component.blocks.set([{ id: 'b1', type: 'paragraph', text: 'Hello world' }]);
      component.goToPublish();

      expect(createSpy).toHaveBeenCalled();
      expect(saveSpy).toHaveBeenCalledWith('new-doc-77', expect.objectContaining({ title: 'Fresh Story' }));
      expect(routerSpy).toHaveBeenCalledWith(['/write', 'new-doc-77', 'publish']);

      // Existing dirty story flushes save before navigating
      saveSpy.mockClear();
      routerSpy.mockClear();
      component.saveState.set('dirty');
      component.goToPublish();
      expect(saveSpy).toHaveBeenCalledTimes(1);
      expect(component.saveState()).toBe('saved');
      expect(routerSpy).toHaveBeenCalledWith(['/write', 'new-doc-77', 'publish']);
    });

    it('DocsPublishPageComponent shows loading/retry recovery, dynamic reading time, and accurate badge state', () => {
      const doc$ = new Subject<any>();
      const getDocumentMock = vi.fn().mockReturnValueOnce(doc$.asObservable());
      const publishInjector = Injector.create({
        providers: [
          { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => 'doc-pub-1' } } } },
          { provide: Router, useValue: { navigate: vi.fn() } },
          { provide: DocService, useValue: { getDocument: getDocumentMock } },
          { provide: DocsAuthService, useValue: { currentUser: () => ({ displayName: 'Atharva' }) } },
          { provide: DocsToastService, useValue: { error: vi.fn(), success: vi.fn() } }
        ]
      });

      const publishCmp = runInInjectionContext(publishInjector, () => new DocsPublishPageComponent());
      publishCmp.ngOnInit();
      expect(publishCmp.isLoading()).toBe(true);

      // Network failure sets retryable loadError instead of silently redirecting
      doc$.error({ error: { message: 'Service unavailable' } });
      expect(publishCmp.isLoading()).toBe(false);
      expect(publishCmp.loadError()).toContain('Service unavailable');

      // Retry loads published story and computes realistic reading time (~450 words -> 3 min read)
      const longBody = Array.from({ length: 450 }, () => 'word').join(' ');
      getDocumentMock.mockReturnValueOnce(of({
        id: 'doc-pub-1',
        slug: 'my-published-story',
        title: 'Published Guide',
        summary: 'Short intro',
        status: 'PUBLISHED',
        blocks: [{ id: 'p1', type: 'paragraph', text: longBody }]
      }));

      publishCmp.retryLoad();
      expect(publishCmp.isLoading()).toBe(false);
      expect(publishCmp.loadError()).toBeNull();
      expect(publishCmp.isPublished()).toBe(true);
      expect(publishCmp.estimatedReadTime()).toBe('3 min read');
    });
  });
});
