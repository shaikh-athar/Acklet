// client/apps/tool-docs/src/app/pages/tools-management/docs-tool-editor.spec.ts

import '@angular/compiler';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { Injector, runInInjectionContext } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { ActivatedRoute, Router } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { DocsToolEditorComponent } from './docs-tool-editor.component';
import { ToolManagementService } from '../../services/tool-management.service';
import { DocsToastService } from '../../services/docs-toast.service';
import { ToolDocRendererComponent } from '../../components/tool-doc-renderer/tool-doc-renderer.component';
import { ToolSectionPreviewComponent } from '../../components/tool-section-preview/tool-section-preview.component';
import { TOOL_SECTION_TEMPLATES, isSectionEmpty } from '../../utils/tool-doc-templates.util';
import { buildToolQualityChecklist, isSupportedVideoUrl } from '../../utils/tool-doc-quality.util';

describe('Advanced Tool Documentation Builder & Shared Renderer', () => {
  let component: DocsToolEditorComponent;
  let mockHttp: { get: ReturnType<typeof vi.fn>; post: ReturnType<typeof vi.fn>; put: ReturnType<typeof vi.fn>; delete: ReturnType<typeof vi.fn> };
  let mockRouter: { navigate: ReturnType<typeof vi.fn> };
  let mockToast: { success: ReturnType<typeof vi.fn>; error: ReturnType<typeof vi.fn> };

  function createEditor(paramSlug: string | null = null): DocsToolEditorComponent {
    mockHttp = {
      get: vi.fn((url: string) => {
        if (url === '/api/v1/categories') {
          return of({ success: true, data: [{ id: 'cat-1', name: 'Developer Tools', slug: 'developer-tools' }] });
        }
        if (url === '/api/v1/publisher/tools/datalens') {
          return of({
            success: true,
            data: {
              id: 't-1',
              name: 'DataLens',
              slug: 'datalens',
              tagline: 'Inspect JSON payloads locally',
              description: 'Fast browser JSON toolkit.',
              categorySlug: 'developer-tools',
              categoryName: 'Developer Tools',
              pricingType: 'FREE',
              isOpenSource: true,
              platforms: ['Web', 'CLI'],
              status: 'DRAFT',
              docVersion: 3,
              docSections: [
                { id: 'sec-1', type: 'overview', title: 'Overview', body: 'Initial overview' }
              ]
            }
          });
        }
        if (url === '/api/v1/publisher/tools/check-slug') {
          return of({ success: true, data: { slug: 'my-tool', available: true } });
        }
        return of({ success: true, data: {} });
      }),
      post: vi.fn((url: string, body: unknown) => {
        if (url === '/api/v1/publisher/tools') {
          return of({ success: true, data: { ...(body as object), id: 't-new', status: 'DRAFT', docVersion: 1 } });
        }
        if (url.endsWith('/publish')) {
          return of({ success: true, data: { slug: 'datalens', status: 'ACTIVE', hasUnpublishedChanges: false } });
        }
        if (url.endsWith('/unpublish')) {
          return of({ success: true, data: { slug: 'datalens', status: 'DRAFT' } });
        }
        return of({ success: true, data: {} });
      }),
      put: vi.fn((_url: string, body: { docVersion?: number }) =>
        of({ success: true, data: { docVersion: (body.docVersion ?? 1) + 1, hasUnpublishedChanges: true } })
      ),
      delete: vi.fn().mockReturnValue(of({ success: true }))
    };

    mockRouter = { navigate: vi.fn() };
    mockToast = { success: vi.fn(), error: vi.fn() };

    const mockRoute = {
      snapshot: {
        paramMap: { get: vi.fn().mockReturnValue(paramSlug) },
        data: {}
      }
    };

    const injector = Injector.create({
      providers: [
        { provide: HttpClient, useValue: mockHttp },
        { provide: ToolManagementService, useFactory: () => new ToolManagementService() },
        { provide: ActivatedRoute, useValue: mockRoute },
        { provide: Router, useValue: mockRouter },
        { provide: DocsToastService, useValue: mockToast }
      ]
    });

    const instance = runInInjectionContext(injector, () => new DocsToolEditorComponent());
    instance.ngOnInit();
    return instance;
  }

  beforeEach(() => {
    vi.useFakeTimers();
    component = createEditor('datalens');
  });

  afterEach(() => {
    component.ngOnDestroy();
    vi.useRealTimers();
  });

  it('keeps all section templates free of fake placeholder prose until filled in', () => {
    let seq = 0;
    const uid = () => `id-${++seq}`;
    expect(TOOL_SECTION_TEMPLATES.length).toBeGreaterThanOrEqual(15);

    for (const tpl of TOOL_SECTION_TEMPLATES) {
      const built = tpl.build(uid);
      expect(isSectionEmpty(built)).toBe(true);
    }
  });

  it('loads tool draft from authenticated publisher endpoint, supports undo/redo, drag reordering, and section CRUD', () => {
    expect(mockHttp.get).toHaveBeenCalledWith('/api/v1/publisher/tools/datalens');
    expect(component.isExisting()).toBe(true);
    expect(component.name).toBe('DataLens');
    expect(component.docVersion()).toBe(3);
    expect(component.docSections().length).toBe(1);

    const faqTpl = TOOL_SECTION_TEMPLATES.find(t => t.sectionType === 'faq')!;
    const ctaTpl = TOOL_SECTION_TEMPLATES.find(t => t.sectionType === 'cta')!;
    component.addTemplate(faqTpl);
    component.addTemplate(ctaTpl);
    expect(component.docSections().map(s => s.type)).toEqual(['overview', 'faq', 'cta']);

    // Duplicate & reorder via drag/drop
    component.duplicateSection(1);
    expect(component.docSections().length).toBe(4);
    expect(component.docSections()[2].title).toContain('(Copy)');

    component.onDragStart(0, { dataTransfer: { setData: vi.fn(), effectAllowed: 'move' } } as unknown as DragEvent);
    component.onDrop(3, { preventDefault: vi.fn() } as unknown as DragEvent);
    expect(component.docSections()[3].type).toBe('overview');

    // Undo restores previous order
    component.undo();
    expect(component.docSections()[0].type).toBe('overview');

    // Redo re-applies drag reorder
    component.redo();
    expect(component.docSections()[3].type).toBe('overview');
  });

  it('autosaves with optimistic version and recovers cleanly on 409 conflict', () => {
    component.tagline = 'Updated tagline for DataLens';
    component.markDirty();
    expect(component.saveState()).toBe('dirty');

    vi.advanceTimersByTime(1250);
    expect(mockHttp.put).toHaveBeenCalledWith(
      '/api/v1/publisher/tools/datalens/documentation',
      expect.objectContaining({ docVersion: 3, tagline: 'Updated tagline for DataLens' })
    );
    expect(component.docVersion()).toBe(4);
    expect(component.saveState()).toBe('saved');

    // Simulate 409 version conflict on next save -> triggers reload
    mockHttp.put.mockReturnValueOnce(throwError(() => ({ status: 409 })));
    component.tagline = 'Conflicting change';
    component.saveDraft();
    expect(mockToast.error).toHaveBeenCalledWith('Save Conflict', expect.any(String));
    expect(mockHttp.get).toHaveBeenCalledTimes(3); // init categories + init tool + conflict reload
  });

  it('publishes cleanly, opens separate preview tab snapshot, and unpublishes back to Draft', () => {
    const winOpen = vi.fn();
    const prevWin = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = { open: winOpen };
    try {
      component.openInSeparateTab();
      expect(winOpen).toHaveBeenCalledWith('/t/datalens/preview', '_blank', 'noopener');
    } finally {
      (globalThis as { window?: unknown }).window = prevWin;
    }

    component.confirmPublish();
    expect(mockHttp.put).toHaveBeenCalled();
    expect(mockHttp.post).toHaveBeenCalledWith('/api/v1/publisher/tools/datalens/publish', {});
    expect(component.toolStatus()).toBe('ACTIVE');

    component.unpublishCurrentTool();
    expect(mockHttp.post).toHaveBeenCalledWith('/api/v1/publisher/tools/datalens/unpublish', {});
    expect(component.toolStatus()).toBe('DRAFT');
  });

  it('validates quality checklist rules without blocking omitted optional sections', () => {
    expect(isSupportedVideoUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe(true);
    expect(isSupportedVideoUrl('javascript:alert(1)')).toBe(false);

    const list = buildToolQualityChecklist({
      name: 'DataLens',
      slug: 'datalens',
      websiteUrl: 'not-a-url',
      launchUrl: 'https://acklet.com/datalens',
      docSections: [
        {
          id: 's1',
          type: 'screenshots',
          title: 'Screenshots',
          screenshots: [{ id: 'img-1', url: 'https://cdn.example.com/screen.png', alt: '' }]
        }
      ]
    });

    const websiteErr = list.find(i => i.id === 'website-url');
    const altWarn = list.find(i => i.id === 'image-alt');
    expect(websiteErr?.status).toBe('error');
    expect(altWarn?.status).toBe('warning');
  });

  it('shared ToolDocRendererComponent and ToolSectionPreviewComponent filter empty sections, block unsafe URLs, and toggle FAQ state', () => {
    const mockSanitizer = {
      bypassSecurityTrustHtml: (v: string) => v,
      bypassSecurityTrustResourceUrl: (v: string) => v
    } as unknown as DomSanitizer;

    const renderer = new ToolDocRendererComponent();
    renderer.tool = { name: 'DataLens', pricingType: 'FREE' };
    renderer.sections = [
      { id: 'empty-overview', type: 'overview', title: 'Overview', body: '' },
      { id: 'faq-1', type: 'faq', title: 'FAQ', faqs: [{ id: 'q1', question: 'Offline?', answer: 'Yes.' }] }
    ];

    const renderable = renderer.renderableSections();
    expect(renderable.length).toBe(1);
    expect(renderable[0].id).toBe('faq-1');
    expect(renderer.safeUrl('javascript:alert(1)')).toBeNull();
    expect(renderer.safeUrl('https://acklet.com')).toBe('https://acklet.com');

    const sectionPreview = new ToolSectionPreviewComponent(mockSanitizer);
    sectionPreview.section = renderable[0];
    expect(sectionPreview.getVideoEmbed('https://youtu.be/dQw4w9WgXcQ')?.safeUrl).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0');

    expect(sectionPreview.isFaqOpen('faq-1', 'q1', 0)).toBe(true);
    sectionPreview.toggleFaq('faq-1', 'q1', 0);
    expect(sectionPreview.isFaqOpen('faq-1', 'q1', 0)).toBe(false);
  });

  it('resolves all 24 Lucide preview icon names cleanly without emojis', async () => {
    const { TOOL_FEATURE_ICON_OPTIONS } = await import('../../components/tdb-lucide-icon/tdb-lucide-icon.component');
    const mockSanitizer = {
      bypassSecurityTrustHtml: (v: string) => v,
      bypassSecurityTrustResourceUrl: (v: string) => v
    } as unknown as DomSanitizer;

    expect(TOOL_FEATURE_ICON_OPTIONS.length).toBe(24);
    const preview = new ToolSectionPreviewComponent(mockSanitizer);
    for (const opt of TOOL_FEATURE_ICON_OPTIONS) {
      expect(preview.resolveFeatureIcon(opt.id)).toBe(opt.iconName);
    }
    expect(preview.resolveFeatureIcon('check')).toBe('check-circle');
    expect(preview.resolveFeatureIcon('rocket')).toBe('rocket');
    expect(preview.resolveFeatureIcon('database')).toBe('database');
    expect(preview.resolveFeatureIcon('cloud')).toBe('cloud');
    expect(preview.resolveFeatureIcon('eye')).toBe('eye');
    expect(preview.resolveFeatureIcon('gauge')).toBe('gauge');
    expect(preview.resolveFeatureIcon('palette')).toBe('palette');
    expect(preview.resolveFeatureIcon('workflow')).toBe('workflow');
    expect(preview.resolveFeatureIcon('file-code')).toBe('file-code');
    expect(preview.resolveFeatureIcon('clock')).toBe('clock');
    expect(preview.resolveFeatureIcon('keyboard')).toBe('keyboard');
    expect(preview.resolveFeatureIcon('download')).toBe('download');
    expect(preview.resolveFeatureIcon('plug')).toBe('plug');
    expect(preview.resolveFeatureIcon(undefined)).toBe('sparkles');
  });

  it('animates section template library open and close transitions before unmounting', async () => {
    const { ToolTemplateLibraryComponent } = await import('./tool-template-library.component');
    const modal = new ToolTemplateLibraryComponent();
    expect(modal.rendered()).toBe(false);

    modal.open = true;
    expect(modal.rendered()).toBe(true);
    expect(modal.closing()).toBe(false);

    modal.open = false;
    expect(modal.rendered()).toBe(true);
    expect(modal.closing()).toBe(true);

    vi.advanceTimersByTime(240);
    expect(modal.rendered()).toBe(false);
    expect(modal.closing()).toBe(false);
    modal.ngOnDestroy();
  });

  it('classifies localhost and webpage screenshot URLs cleanly for live/OpenGraph previews', async () => {
    const { extractHostLabel, isLikelyDirectImageUrl, isLocalhostWebUrl } = await import('../../utils/tool-doc-quality.util');
    expect(isLocalhostWebUrl('http://localhost:4200/')).toBe(true);
    expect(isLocalhostWebUrl('https://21st.dev/')).toBe(false);
    expect(isLikelyDirectImageUrl('https://cdn.example.com/screen.png')).toBe(true);
    expect(isLikelyDirectImageUrl('https://21st.dev/')).toBe(false);
    expect(extractHostLabel('http://localhost:4200/')).toBe('localhost:4200');
    expect(extractHostLabel('https://21st.dev/')).toBe('21st.dev');
  });

  it('tracks scroll-to-top and scroll-to-bottom visibility in Live Preview tab', () => {
    component.setArea('preview');
    component.setPreviewViewport('full');

    const fullCanvas = {
      scrollTop: 320,
      scrollHeight: 2200,
      clientHeight: 700,
      scrollTo: vi.fn()
    } as unknown as HTMLElement;

    const prevDoc = (globalThis as unknown as { document?: unknown }).document;
    (globalThis as unknown as { document?: unknown }).document = {
      querySelector: vi.fn((sel: string) => (sel === '.tdb-preview-workspace--full' ? fullCanvas : null))
    };

    try {
      component.syncPreviewScrollButtons({ target: fullCanvas } as unknown as Event);
      expect(component.renderPreviewScrollTopBtn()).toBe(true);
      expect(component.renderPreviewScrollBottomBtn()).toBe(true);
      expect(component.isPreviewScrollTopClosing()).toBe(false);
      expect(component.isPreviewScrollBottomClosing()).toBe(false);

      component.scrollPreviewToTop();
      expect(component.isPreviewScrollTopClosing()).toBe(true);

      component.scrollPreviewToBottom();
      expect(component.isPreviewScrollBottomClosing()).toBe(true);
    } finally {
      (globalThis as unknown as { document?: unknown }).document = prevDoc;
    }
  });

  it('supports keyboard section reordering on drag handle and clean synchronous section/subsection removal', async () => {
    const faqTpl = TOOL_SECTION_TEMPLATES.find(t => t.sectionType === 'faq')!;
    const ctaTpl = TOOL_SECTION_TEMPLATES.find(t => t.sectionType === 'cta')!;
    component.addTemplate(faqTpl);
    component.addTemplate(ctaTpl);

    const firstId = component.docSections()[0].id;
    const secondId = component.docSections()[1].id;

    component.onSectionHandleKeyDown(firstId, {
      key: 'ArrowDown',
      preventDefault: vi.fn()
    } as unknown as KeyboardEvent);
    expect(component.docSections()[0].id).toBe(secondId);
    expect(component.docSections()[1].id).toBe(firstId);

    component.removeSection(0);
    expect(component.docSections()[0].id).toBe(firstId);
  });
});
