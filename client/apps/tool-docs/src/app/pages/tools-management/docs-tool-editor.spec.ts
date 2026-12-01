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
import { TOOL_SECTION_TEMPLATES, LIMITATION_CATEGORY_EXAMPLES, isSectionEmpty } from '../../utils/tool-doc-templates.util';
import { SNIPPET_LANGUAGE_OPTIONS } from '../../utils/syntax-highlight.util';
import { buildToolQualityChecklist, isSupportedVideoUrl, isValidHttpOrMediaUrl } from '../../utils/tool-doc-quality.util';
import { runAccordionToggle } from '../../utils/docs-reorder-animation.util';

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

  it('resolves all 38 Lucide preview icon names cleanly without emojis', async () => {
    const { TOOL_FEATURE_ICON_OPTIONS } = await import('../../components/tdb-lucide-icon/tdb-lucide-icon.component');
    const mockSanitizer = {
      bypassSecurityTrustHtml: (v: string) => v,
      bypassSecurityTrustResourceUrl: (v: string) => v
    } as unknown as DomSanitizer;

    expect(TOOL_FEATURE_ICON_OPTIONS.length).toBe(38);
    const preview = new ToolSectionPreviewComponent(mockSanitizer);
    for (const opt of TOOL_FEATURE_ICON_OPTIONS) {
      expect(preview.resolveFeatureIcon(opt.id)).toBe(opt.iconName);
    }
    expect(preview.resolveFeatureIcon('check')).toBe('check-circle');
    expect(preview.resolveFeatureIcon('sliders')).toBe('sliders-horizontal');
    expect(preview.resolveFeatureIcon('handshake')).toBe('handshake');
    expect(preview.resolveFeatureIcon('brain-circuit')).toBe('brain-circuit');
    expect(preview.resolveFeatureIcon('package-open')).toBe('package-open');
    expect(preview.resolveFeatureIcon(undefined)).toBe('sparkles');
  });

  it('animates section template library open and close transitions before unmounting', async () => {
    const { ToolTemplateLibraryComponent } = await import('./tool-template-library.component');
    const injector = Injector.create({ providers: [] });
    const modal = runInInjectionContext(injector, () => new ToolTemplateLibraryComponent());
    expect(modal.rendered()).toBe(false);

    modal.open = true;
    expect(modal.rendered()).toBe(true);
    expect(modal.closing()).toBe(false);
    expect(modal.categoryCount('all')).toBe(TOOL_SECTION_TEMPLATES.length);

    modal.setCategory('guides');
    expect(modal.activeCategory()).toBe('guides');
    expect(modal.filteredTemplates().length).toBe(modal.categoryCount('guides'));

    modal.onSearchChange('security');
    expect(modal.categoryCount('evaluation')).toBe(1);
    expect(modal.filteredTemplates().length).toBe(0);

    modal.setCategory('evaluation');
    expect(modal.filteredTemplates().length).toBe(1);

    modal.clearSearch();
    expect(modal.search()).toBe('');

    modal.resetFilters();
    expect(modal.activeCategory()).toBe('all');
    expect(modal.filteredTemplates().length).toBe(TOOL_SECTION_TEMPLATES.length);

    modal.open = false;
    expect(modal.rendered()).toBe(true);
    expect(modal.closing()).toBe(true);

    vi.advanceTimersByTime(240);
    expect(modal.rendered()).toBe(false);
    expect(modal.closing()).toBe(false);

    modal.setCategory('guides');
    modal.onSearchChange('shortcuts');
    expect(modal.activeCategory()).toBe('guides');
    expect(modal.search()).toBe('shortcuts');

    modal.open = true;
    expect(modal.activeCategory()).toBe('all');
    expect(modal.search()).toBe('');
    expect(modal.filteredTemplates().length).toBe(TOOL_SECTION_TEMPLATES.length);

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

  it('uses collapsible sub-card defaults cleanly when multiple filled items exist', async () => {
    const { ToolSectionEditorComponent } = await import('./tool-section-editor.component');
    const { DocService } = await import('../../services/doc.service');
    const injector = Injector.create({
      providers: [
        { provide: HttpClient, useValue: mockHttp },
        { provide: ToolManagementService, useFactory: () => new ToolManagementService() },
        { provide: DocService, useValue: {} },
        { provide: DocsToastService, useValue: mockToast }
      ]
    });
    const editor = runInInjectionContext(injector, () => new ToolSectionEditorComponent());
    editor.section = {
      id: 'uc-sec',
      type: 'use_cases',
      title: 'Use Cases',
      useCases: [
        { id: 'u1', title: 'First case', description: 'Desc 1' },
        { id: 'u2', title: 'Second case', description: 'Desc 2' }
      ]
    };

    expect(editor.isSubItemOpen('u1', 0, false, 2)).toBe(true);
    expect(editor.isSubItemOpen('u2', 1, false, 2)).toBe(false);
    expect(editor.isSubItemOpen('u3', 2, true, 3)).toBe(true);

    editor.toggleSubItem('u2', false);
    expect(editor.isSubItemOpen('u2', 1, false, 2)).toBe(true);

    expect(editor.areAllSubItemsOpen(['u1', 'u2'])).toBe(true);
    editor.toggleAllSubItems(['u1', 'u2']);
    expect(editor.areAllSubItemsOpen(['u1', 'u2'])).toBe(false);

    expect(editor.videoSourceBadgeLabel('/api/v1/docs/media/demo.mp4')).toBe('Uploaded Video');
    expect(editor.videoSourceBadgeLabel('https://youtu.be/dQw4w9WgXcQ')).toBe('YouTube');
    expect(editor.videoSourceBadgeLabel('https://vimeo.com/123456')).toBe('Vimeo');
    expect(editor.youtubeThumbUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe(
      'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg'
    );
    expect(editor.isDirectVideoPreviewable('/api/v1/docs/media/demo.webm')).toBe(true);
    expect(editor.isDirectVideoPreviewable('/api/v1/docs/media/shot.png')).toBe(false);
    expect(editor.isDirectVideoPreviewable('/api/v1/docs/media/banner.webp?v=2')).toBe(false);
    expect(editor.isDirectVideoPreviewable('https://vimeo.com/123456')).toBe(false);

    expect(editor.sectionIcon()).toBe('compass');
    editor.section = { id: 'empty-faq', type: 'faq', title: 'FAQ', faqs: [{ id: 'q1', question: '', answer: '' }] };
    expect(editor.sectionIcon()).toBe('check-circle');
  });

  it('supports Requirements, Integrations, Shortcuts, Troubleshooting, Security, and Changelog templates end-to-end', async () => {
    const { ToolSectionEditorComponent } = await import('./tool-section-editor.component');
    const { ToolSectionPreviewComponent } = await import('../../components/tool-section-preview/tool-section-preview.component');
    const { DocService } = await import('../../services/doc.service');
    const { DomSanitizer } = await import('@angular/platform-browser');
    const mockSanitizer = {
      bypassSecurityTrustHtml: (v: string) => v,
      bypassSecurityTrustResourceUrl: (v: string) => v
    } as unknown as InstanceType<typeof DomSanitizer>;
    const preview = new ToolSectionPreviewComponent(mockSanitizer);

    const injector = Injector.create({
      providers: [
        { provide: HttpClient, useValue: mockHttp },
        { provide: ToolManagementService, useFactory: () => new ToolManagementService() },
        { provide: DocService, useValue: {} },
        { provide: DocsToastService, useValue: mockToast }
      ]
    });
    const editor = runInInjectionContext(injector, () => new ToolSectionEditorComponent());

    for (const type of ['requirements', 'integrations', 'shortcuts', 'troubleshooting', 'security', 'changelog'] as const) {
      const tpl = TOOL_SECTION_TEMPLATES.find(t => t.sectionType === type);
      expect(tpl).toBeDefined();
      const emptyBuilt = tpl!.build(() => `empty-${type}`);
      expect(isSectionEmpty(emptyBuilt)).toBe(true);
    }

    editor.section = {
      id: 'sec-reqs',
      type: 'requirements',
      title: 'Requirements',
      requirements: [{ id: 'r1', label: 'Node.js', value: '20+', level: 'required' }]
    };
    expect(editor.sectionIcon()).toBe('cpu');
    expect(isSectionEmpty(editor.section)).toBe(false);

    editor.section = {
      id: 'sec-intg',
      type: 'integrations',
      title: 'Integrations',
      integrations: [{ id: 'i1', name: 'REST API', kind: 'api', description: 'Webhook + REST endpoints', url: 'https://example.com/docs' }]
    };
    expect(editor.sectionIcon()).toBe('plug');
    expect(isSectionEmpty(editor.section)).toBe(false);

    editor.section = {
      id: 'sec-shortcuts',
      type: 'shortcuts',
      title: 'Shortcuts',
      shortcuts: [{ id: 's1', keys: 'Ctrl + K', action: 'Command palette' }]
    };
    expect(editor.sectionIcon()).toBe('keyboard');
    expect(preview.parseShortcutKeys('Ctrl + Shift + P')).toEqual(['Ctrl', 'Shift', 'P']);

    editor.section = {
      id: 'sec-trouble',
      type: 'troubleshooting',
      title: 'Troubleshooting',
      troubleshooting: [{ id: 't1', issue: 'Timeout', solution: 'Enable streaming mode' }]
    };
    expect(editor.sectionIcon()).toBe('wrench');
    expect(isSectionEmpty(editor.section)).toBe(false);

    editor.section = {
      id: 'sec-sec',
      type: 'security',
      title: 'Security & Privacy',
      securityItems: [{ id: 'sc1', title: 'Local Execution', badge: 'Offline', detail: 'Zero server uploads.' }]
    };
    expect(editor.sectionIcon()).toBe('lock');
    expect(isSectionEmpty(editor.section)).toBe(false);

    editor.section = {
      id: 'sec-rel',
      type: 'changelog',
      title: 'Changelog',
      releases: [{ id: 'rel1', version: 'v2.0.0', kind: 'major', highlights: ['Added batch export'] }]
    };
    expect(editor.sectionIcon()).toBe('history');
    expect(preview.nonEmptyReleases(editor.section).length).toBe(1);

    // Custom dropdown options replace native <select>
    expect(editor.connectionTypeOptions.map(o => o.value)).toEqual(['native', 'api', 'webhook', 'plugin', 'format']);
    expect(editor.releaseKindOptions.map(o => o.value)).toEqual(['feature', 'major', 'fix', 'breaking']);

    // Verify sub-section moveArrayItem reordering across ID-tracked & index-tracked sections
    const intgArr = [
      { id: 'i1', name: 'GitHub', kind: 'native' as const, description: 'Sync repos' },
      { id: 'i2', name: 'Slack', kind: 'webhook' as const, description: 'Notify team' }
    ];
    editor.moveArrayItem(intgArr, 0, 1);
    expect(intgArr.map(i => i.id)).toEqual(['i2', 'i1']);

    editor.moveArrayItem(intgArr, 1, -1);
    expect(intgArr.map(i => i.id)).toEqual(['i1', 'i2']);

    const bullets = ['Offline mode', 'Zero telemetry'];
    editor.moveArrayItem(bullets, 0, 1, undefined, true);
    expect(bullets).toEqual(['Zero telemetry', 'Offline mode']);

    // Verify granular mutation hooks emit on discrete actions and typing
    let discreteMutations = 0;
    const typingTargets: (HTMLElement | null)[] = [];
    editor.willMutate.subscribe(() => { discreteMutations++; });
    editor.willMutateTyping.subscribe(target => { typingTargets.push(target); });

    editor.section = {
      id: 'sec-hooks',
      type: 'overview',
      title: 'Overview',
      overviewMediaUrl: '/api/v1/docs/media/overview.png',
      overviewMediaType: 'image',
      features: []
    };
    editor.clearOverviewMedia();
    expect(editor.section.overviewMediaUrl).toBe('');
    expect(editor.section.overviewMediaType).toBeUndefined();

    editor.addFeature();
    expect(discreteMutations).toBe(2);

    const hadHtmlInput = 'HTMLInputElement' in globalThis;
    const prevHtmlInput = (globalThis as unknown as { HTMLInputElement?: unknown }).HTMLInputElement;
    if (!hadHtmlInput) {
      (globalThis as unknown as { HTMLInputElement?: unknown }).HTMLInputElement = class {};
    }
    try {
      const HtmlInputCtor = (globalThis as unknown as { HTMLInputElement: { prototype: object } }).HTMLInputElement;
      const textInput = Object.create(HtmlInputCtor.prototype) as HTMLInputElement;
      Object.assign(textInput, { type: 'text' });
      editor.onCardBeforeInput({ target: textInput } as unknown as Event);
      expect(typingTargets.length).toBe(1);

      const fileInput = Object.create(HtmlInputCtor.prototype) as HTMLInputElement;
      Object.assign(fileInput, { type: 'file' });
      editor.onCardBeforeInput({ target: fileInput } as unknown as Event);
      expect(typingTargets.length).toBe(1);
    } finally {
      if (!hadHtmlInput) {
        delete (globalThis as unknown as { HTMLInputElement?: unknown }).HTMLInputElement;
      } else {
        (globalThis as unknown as { HTMLInputElement?: unknown }).HTMLInputElement = prevHtmlInput;
      }
    }
  });

  it('auto-expands newly added screenshots, supports playable video/image preview, 30 limitation categories, searchable snippet language combobox, and / library hotkey', async () => {
    const { ToolSectionEditorComponent } = await import('./tool-section-editor.component');
    const { TdbComboboxComponent } = await import('../../components/tdb-combobox/tdb-combobox.component');
    const { ToolTemplateLibraryComponent } = await import('./tool-template-library.component');
    const { DocService } = await import('../../services/doc.service');

    const mockSanitizer = {
      bypassSecurityTrustHtml: (v: string) => v,
      bypassSecurityTrustResourceUrl: (v: string) => v
    } as unknown as InstanceType<typeof DomSanitizer>;

    const injector = Injector.create({
      providers: [
        { provide: HttpClient, useValue: mockHttp },
        { provide: ToolManagementService, useFactory: () => new ToolManagementService() },
        { provide: DocService, useValue: {} },
        { provide: DocsToastService, useValue: mockToast },
        { provide: DomSanitizer, useValue: mockSanitizer }
      ]
    });

    const editor = runInInjectionContext(injector, () => new ToolSectionEditorComponent());
    editor.section = {
      id: 'sec-media',
      type: 'screenshots',
      title: 'Screenshots',
      screenshots: [
        { id: 's1', url: '/api/v1/docs/media/1.png', alt: 'First' }
      ]
    };

    // Adding a screenshot expands the new item immediately instead of leaving it collapsed
    editor.addScreenshot();
    expect(editor.section.screenshots!.length).toBe(2);
    const addedShot = editor.section.screenshots![1];
    expect(editor.isSubItemOpen(addedShot.id, 1, false, 2)).toBe(true);

    // Clicking uploaded screenshot opens image preview modal cleanly and Escape closes it
    editor.openScreenshotPreview({ id: 's1', url: '/api/v1/docs/media/1.png', alt: 'Light UI', caption: 'Clean view' }, 0);
    expect(editor.activeMediaPreview()?.kind).toBe('image');
    expect(editor.activeMediaPreview()?.title).toBe('Light UI');
    editor.onEscapePreview();
    expect(editor.activeMediaPreview()).toBeNull();

    // Video Demo YouTube Shorts embed is playable inline and in preview modal
    const ytUrl = 'https://youtube.com/shorts/P9GkuEVomiU?si=Cc6yewiMQvS4kORQ';
    const embed = editor.getVideoEmbed(ytUrl);
    expect(embed?.kind).toBe('iframe');
    expect(String(embed?.safeUrl)).toContain('youtube-nocookie.com/embed/P9GkuEVomiU?autoplay=1');
    editor.playInlineVideo('sec-media');
    expect(editor.inlineVideoPlaying()['sec-media']).toBe(true);
    editor.openVideoPreview(ytUrl, 'Product Tour');
    expect(editor.activeMediaPreview()?.kind).toBe('iframe');

    // Limitation category catalog provides 30 examples, live filtering, multi-badge toggle/add/remove, and custom creation
    expect(LIMITATION_CATEGORY_EXAMPLES.length).toBe(30);
    expect(editor.filteredLimitationCategories('perf')).toEqual(['Performance']);
    expect(editor.isCustomLimitationCategory('Offline Sync Cap')).toBe(true);
    expect(editor.isCustomLimitationCategory('Security')).toBe(false);
    const limItem: { id: string; title: string; explanation: string; category?: string; categories?: string[] } = {
      id: 'l1',
      title: 'Cap',
      explanation: 'Max 50MB',
      category: ''
    };
    editor.toggleLimitationCategory(limItem, 'File Size');
    editor.toggleLimitationCategory(limItem, 'Performance');
    expect(editor.getLimitationCategories(limItem)).toEqual(['File Size', 'Performance']);
    expect(limItem.category).toBe('File Size, Performance');

    // Custom category via Enter key adds as a badge and clears search query
    editor.setLimitationCategoryQuery('l1', 'Offline Sync Cap');
    editor.onLimitationCategoryKeyDown(limItem, {
      key: 'Enter',
      preventDefault: vi.fn(),
      stopPropagation: vi.fn()
    } as unknown as KeyboardEvent);
    expect(editor.getLimitationCategories(limItem)).toEqual(['File Size', 'Performance', 'Offline Sync Cap']);
    expect(editor.getLimitationCategoryQuery('l1')).toBe('');

    // Backspace when query empty removes the last badge
    editor.onLimitationCategoryKeyDown(limItem, {
      key: 'Backspace',
      preventDefault: vi.fn(),
      stopPropagation: vi.fn()
    } as unknown as KeyboardEvent);
    expect(editor.getLimitationCategories(limItem)).toEqual(['File Size', 'Performance']);

    editor.toggleLimitationCategory(limItem, 'File Size');
    expect(editor.getLimitationCategories(limItem)).toEqual(['Performance']);

    // Snippet language combobox prioritizes curated options and allows custom languages
    expect(SNIPPET_LANGUAGE_OPTIONS.length).toBeGreaterThanOrEqual(45);
    const combobox = runInInjectionContext(injector, () => new TdbComboboxComponent());
    combobox.options = SNIPPET_LANGUAGE_OPTIONS;
    combobox.onInputChange('py');
    expect(combobox.filteredOptions().some(o => o.value === 'python')).toBe(true);
    combobox.onInputChange('mylang');
    expect(combobox.customDraftValue()).toBe('mylang');
    combobox.selectOption('mylang');
    expect(combobox.value).toBe('mylang');
    expect(combobox.menuOpen()).toBe(false);

    // '/' focuses section library search bar when open and ignores typing inside inputs
    const library = runInInjectionContext(injector, () => new ToolTemplateLibraryComponent());
    library.open = true;
    const focusMock = vi.fn();
    const selectMock = vi.fn();
    library.searchInputRef = { nativeElement: { focus: focusMock, select: selectMock } } as never;
    const preventMock = vi.fn();
    library.onDocumentKeyDown({
      key: '/',
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      target: { tagName: 'DIV' },
      preventDefault: preventMock,
      stopPropagation: vi.fn()
    } as unknown as KeyboardEvent);
    expect(preventMock).toHaveBeenCalled();
    expect(focusMock).toHaveBeenCalled();

    const focusInputMock = vi.fn();
    library.searchInputRef = { nativeElement: { focus: focusInputMock, select: vi.fn() } } as never;
    library.onDocumentKeyDown({
      key: '/',
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      target: { tagName: 'INPUT' },
      preventDefault: vi.fn(),
      stopPropagation: vi.fn()
    } as unknown as KeyboardEvent);
    expect(focusInputMock).not.toHaveBeenCalled();
  });

  it('runAccordionToggle executes mutations synchronously and animates height/opacity smoothly when heights change', () => {
    let executed = false;
    runAccordionToggle([], () => {
      executed = true;
    });
    expect(executed).toBe(true);

    // Exercise live DOM transition branch with lightweight stubs
    let heightNow = 48;
    const rafCallbacks: FrameRequestCallback[] = [];
    const listeners = new Map<string, Array<(e: unknown) => void>>();

    const makeElement = (isBody = false): Record<string, unknown> => ({
      style: {
        position: '',
        boxSizing: '',
        overflow: '',
        overflowAnchor: '',
        height: '',
        minHeight: '',
        paddingTop: '',
        paddingBottom: '',
        transition: '',
        willChange: '',
        animation: '',
        opacity: '',
        transform: ''
      } as Record<string, string>,
      offsetHeight: 0,
      classList: { add: vi.fn(), remove: vi.fn() },
      setAttribute: vi.fn(),
      remove: vi.fn(),
      closest: vi.fn(() => (isBody ? null : listEl)),
      querySelector: vi.fn(() => (isBody ? null : heightNow > 100 ? bodyEl : null)),
      querySelectorAll: vi.fn(() => []),
      getBoundingClientRect: vi.fn(() => ({
        height: isBody ? 160 : heightNow,
        width: 500,
        top: isBody ? 48 : 0,
        left: 0
      })),
      cloneNode: vi.fn(() => makeElement(true)),
      addEventListener: vi.fn((type: string, cb: (e: unknown) => void) => {
        const list = listeners.get(type) ?? [];
        list.push(cb);
        listeners.set(type, list);
      }),
      removeEventListener: vi.fn((type: string, cb: (e: unknown) => void) => {
        const list = listeners.get(type) ?? [];
        listeners.set(type, list.filter(fn => fn !== cb));
      }),
      appendChild: vi.fn()
    });

    const listEl = {
      style: { minHeight: '' } as Record<string, string>,
      getBoundingClientRect: vi.fn(() => ({ height: 640, width: 500, top: 0, left: 0 }))
    };
    const bodyEl = makeElement(true);
    const cardEl = makeElement(false);
    vi.stubGlobal('document', {});
    vi.stubGlobal('window', {
      matchMedia: vi.fn(() => ({ matches: false })),
      setTimeout: vi.fn(() => 101),
      clearTimeout: vi.fn()
    });
    vi.stubGlobal('getComputedStyle', vi.fn(() => ({
      paddingTop: '12px',
      paddingBottom: '12px',
      position: 'relative'
    })));
    vi.stubGlobal('requestAnimationFrame', vi.fn((cb: FrameRequestCallback) => {
      rafCallbacks.push(cb);
      return rafCallbacks.length;
    }));

    try {
      let open = false;
      let listMinHeightDuringMutate = '';
      runAccordionToggle(
        [cardEl as unknown as HTMLElement],
        () => {
          listMinHeightDuringMutate = listEl.style.minHeight;
          open = true;
          heightNow = 220;
        },
        { staggerMs: 22 }
      );
      expect(open).toBe(true);
      expect(listMinHeightDuringMutate).toBe('640px');
      expect(listEl.style.minHeight).toBe('');
      expect((cardEl.classList as { add: ReturnType<typeof vi.fn> }).add).toHaveBeenCalledWith('tdb-accordion-animating');
      expect((bodyEl.classList as { add: ReturnType<typeof vi.fn> }).add).toHaveBeenCalledWith('tdb-accordion-settled');
      expect((cardEl.style as Record<string, string>).overflow).toBe('hidden');
      expect((cardEl.style as Record<string, string>).animation).toBe('');
      expect((cardEl.style as Record<string, string>).height).toBe('48px');
      expect((bodyEl.style as Record<string, string>).opacity).toBe('0');
      expect(rafCallbacks.length).toBe(1);

      rafCallbacks[0](16);
      expect((cardEl.style as Record<string, string>).height).toBe('220px');
      expect((cardEl.style as Record<string, string>).transition).toContain('290ms');
      expect((bodyEl.style as Record<string, string>).opacity).toBe('1');

      // Completing height transition cleans up inline styles without re-triggering animations
      const endCbs = listeners.get('transitionend') ?? [];
      expect(endCbs.length).toBe(1);
      endCbs[0]({ target: cardEl, propertyName: 'height' });
      expect((cardEl.style as Record<string, string>).overflow).toBe('');
      expect((cardEl.style as Record<string, string>).overflowAnchor).toBe('');
      expect((cardEl.style as Record<string, string>).height).toBe('');
      expect((cardEl.classList as { remove: ReturnType<typeof vi.fn> }).remove).toHaveBeenCalledWith('tdb-accordion-animating');
      expect((bodyEl.classList as { remove: ReturnType<typeof vi.fn> }).remove).not.toHaveBeenCalledWith('tdb-accordion-settled');

      // Collapsing captures exiting body clone and animates height smoothly back to 48px
      runAccordionToggle(
        [cardEl as unknown as HTMLElement],
        () => {
          open = false;
          heightNow = 48;
        },
        { staggerMs: 22 }
      );
      expect(open).toBe(false);
      expect((cardEl.style as Record<string, string>).height).toBe('220px');
      expect(cardEl.appendChild).toHaveBeenCalledTimes(1);
      expect(rafCallbacks.length).toBe(2);

      rafCallbacks[1](32);
      expect((cardEl.style as Record<string, string>).height).toBe('48px');
      const collapseCbs = listeners.get('transitionend') ?? [];
      expect(collapseCbs.length).toBe(1);
      collapseCbs[0]({ target: cardEl, propertyName: 'height' });
      expect((cardEl.style as Record<string, string>).height).toBe('');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('supports searching Acklet tools collection for alternatives, auto-populating link and logo, and adding manual custom alternatives', async () => {
    expect(isValidHttpOrMediaUrl('/tools/qr-generator')).toBe(true);
    expect(isValidHttpOrMediaUrl('/docs/t/qr-generator')).toBe(true);
    expect(isValidHttpOrMediaUrl('//evil.example.com/tool')).toBe(false);

    const { ToolSectionEditorComponent } = await import('./tool-section-editor.component');
    const { DocService } = await import('../../services/doc.service');
    const catalogTools = [
      {
        id: 'tool-qr',
        name: 'QR Generator',
        slug: 'qr-generator',
        tagline: 'Instant high-contrast QR codes with custom frames.',
        description: 'Generate SVG and PNG QR codes offline.',
        categoryName: 'Generators',
        logoUrl: '/api/v1/tools/media/qr-logo.png',
        pricingType: 'FREE',
        isOpenSource: false,
        status: 'ACTIVE' as const,
        createdAt: '',
        updatedAt: ''
      },
      {
        id: 'tool-self',
        name: 'JSONLens',
        slug: 'datalens',
        tagline: 'Self tool should be excluded.',
        pricingType: 'FREE',
        isOpenSource: false,
        status: 'ACTIVE' as const,
        createdAt: '',
        updatedAt: ''
      }
    ];
    const mockToolSvc = {
      tools: () => [],
      searchCatalogTools: vi.fn(() => of({ success: true, data: { content: catalogTools, totalElements: 2 } }))
    };
    const injector = Injector.create({
      providers: [
        { provide: HttpClient, useValue: mockHttp },
        { provide: ToolManagementService, useValue: mockToolSvc },
        { provide: DocService, useValue: {} },
        { provide: DocsToastService, useValue: mockToast }
      ]
    });
    const editor = runInInjectionContext(injector, () => new ToolSectionEditorComponent());
    editor.toolSlug = 'datalens';
    editor.section = {
      id: 'sec-alt',
      type: 'alternatives',
      title: 'Similar Tools & Alternatives',
      alternatives: [{ id: 'empty-starter', name: '', description: '', url: '', pricingLabel: '' }]
    };

    editor.onAltSearchFocus();
    expect(mockToolSvc.searchCatalogTools).toHaveBeenCalledWith('');
    expect(editor.altSuggestionsOpen()).toBe(true);
    expect(editor.filteredCatalogAlternativeTools().map(t => t.slug)).toEqual(['qr-generator']);

    const pickedTool = editor.filteredCatalogAlternativeTools()[0];
    editor.selectCatalogAlternative(pickedTool);

    expect(editor.section.alternatives?.length).toBe(1);
    const savedAlt = editor.section.alternatives![0];
    expect(savedAlt.name).toBe('QR Generator');
    expect(savedAlt.url).toBe('/tools/qr-generator');
    expect(savedAlt.logoUrl).toBe('/api/v1/tools/media/qr-logo.png');
    expect(savedAlt.pricingLabel).toBe('Free');
    expect(savedAlt.categoryName).toBe('Generators');
    expect(savedAlt.isCatalogTool).toBe(true);
    expect(savedAlt.toolSlug).toBe('qr-generator');
    expect(editor.hasAlternativeTool(pickedTool)).toBe(true);
    expect(editor.lastAddedAltId()).toBe(savedAlt.id);

    // Animated close transition for suggestions panel
    expect(editor.altSuggestionsClosing()).toBe(true);
    vi.advanceTimersByTime(170);
    expect(editor.altSuggestionsOpen()).toBe(false);
    expect(editor.altSuggestionsClosing()).toBe(false);

    // Selecting duplicate catalog tool is ignored
    editor.selectCatalogAlternative(pickedTool);
    expect(editor.section.alternatives?.length).toBe(1);

    // Manual custom alternative button prepends to top of list with enter animation tracking
    editor.addAlternative('Insomnia');
    expect(editor.section.alternatives?.length).toBe(2);
    expect(editor.section.alternatives![0].name).toBe('Insomnia');
    expect(editor.section.alternatives![0].isCatalogTool).toBeUndefined();
    expect(editor.lastAddedAltId()).toBe(editor.section.alternatives![0].id);

    vi.advanceTimersByTime(360);
    expect(editor.lastAddedAltId()).toBeNull();

    // Unlink and clear logo helpers work cleanly
    editor.unlinkCatalogAlternative(savedAlt);
    expect(savedAlt.isCatalogTool).toBe(false);
    expect(savedAlt.toolSlug).toBeUndefined();
    editor.clearAlternativeLogo(savedAlt);
    expect(savedAlt.logoUrl).toBe('');

    // Pricing tag suggestions cover Free, Freemium, Premium, etc. with custom typing support
    const { TdbComboboxComponent } = await import('../../components/tdb-combobox/tdb-combobox.component');
    const priceValues = editor.pricingTagOptions.map(o => o.value);
    expect(priceValues).toContain('Free');
    expect(priceValues).toContain('Freemium');
    expect(priceValues).toContain('Premium');
    expect(priceValues).toContain('Open Source');

    const priceBox = runInInjectionContext(injector, () => new TdbComboboxComponent());
    priceBox.options = editor.pricingTagOptions;
    priceBox.allowCustom = true;
    priceBox.onInputChange('prem');
    expect(priceBox.filteredOptions().map(o => o.value)).toContain('Premium');
    priceBox.onInputChange('Early Bird');
    expect(priceBox.customDraftValue()).toBe('Early Bird');
  });

  it('clears limitation category query when picking a suggestion and triggers badge enter animation', async () => {
    const { ToolSectionEditorComponent } = await import('./tool-section-editor.component');
    const { DocService } = await import('../../services/doc.service');
    const injector = Injector.create({
      providers: [
        { provide: HttpClient, useValue: mockHttp },
        { provide: ToolManagementService, useFactory: () => new ToolManagementService() },
        { provide: DocService, useValue: {} },
        { provide: DocsToastService, useValue: mockToast }
      ]
    });
    const editor = runInInjectionContext(injector, () => new ToolSectionEditorComponent());
    const lim = { id: 'lim-1', title: 'Browser cap', explanation: 'Local RAM bound', categories: [] as string[] };
    editor.section = {
      id: 'sec-lim',
      type: 'limitations',
      title: 'Limitations',
      limitations: [lim]
    };

    editor.setLimitationCategoryQuery(lim.id, 'Perf');
    expect(editor.getLimitationCategoryQuery(lim.id)).toBe('Perf');

    editor.toggleLimitationCategory(lim, 'Performance');
    expect(editor.getLimitationCategories(lim)).toEqual(['Performance']);
    expect(editor.getLimitationCategoryQuery(lim.id)).toBe('');
    expect(editor.lastAddedCatTag()).toBe('lim-1:Performance');

    vi.advanceTimersByTime(320);
    expect(editor.lastAddedCatTag()).toBeNull();
  });

  it('tracks initial loading, retryable error recovery, uploadingAsset state, brand asset undo, and Undo toast on removeSection', async () => {
    const { Subject } = await import('rxjs');
    const pendingTool$ = new Subject<any>();
    mockHttp.get.mockImplementation((url: string) => {
      if (url === '/api/v1/publisher/tools/slow-tool') return pendingTool$.asObservable();
      if (url === '/api/v1/categories') return of({ success: true, data: [{ id: 'cat-1', name: 'Dev', slug: 'dev' }] });
      return of({ success: true, data: [] });
    });

    const slowInjector = Injector.create({
      providers: [
        { provide: HttpClient, useValue: mockHttp },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => 'slow-tool' } } } },
        { provide: Router, useValue: { navigate: vi.fn() } },
        { provide: DocsToastService, useValue: { ...mockToast, showWithAction: vi.fn() } },
        { provide: ToolManagementService, useFactory: () => new ToolManagementService() }
      ]
    });

    const slowEditor = runInInjectionContext(slowInjector, () => new DocsToolEditorComponent());
    slowEditor.ngOnInit();
    expect(slowEditor.isInitialLoading()).toBe(true);
    expect(slowEditor.loadError()).toBeNull();

    // Error state exposes retryable message cleanly
    pendingTool$.error({ error: { message: 'Gateway timeout' } });
    expect(slowEditor.isInitialLoading()).toBe(false);
    expect(slowEditor.loadError()).toContain('Gateway timeout');

    // Retry recovers into loaded tool
    mockHttp.get.mockImplementation((url: string) => {
      if (url === '/api/v1/publisher/tools/slow-tool') {
        return of({
          success: true,
          data: {
            id: 't-slow',
            name: 'SlowTool',
            slug: 'slow-tool',
            logoUrl: 'https://example.com/logo.png',
            docSections: [{ id: 's1', type: 'overview', order: 0, title: 'Overview', body: 'Hello' }]
          }
        });
      }
      return of({ success: true, data: [] });
    });
    slowEditor.retryLoadTool();
    expect(slowEditor.isInitialLoading()).toBe(false);
    expect(slowEditor.loadError()).toBeNull();
    expect(slowEditor.name).toBe('SlowTool');

    // Brand asset upload tracks busy signal and clearBrandAsset supports Undo
    const upload$ = new Subject<any>();
    mockHttp.post.mockImplementationOnce(() => upload$.asObservable());
    const file = new File(['abc'], 'new-logo.png', { type: 'image/png' });
    const fileEvt = { target: { files: [file], value: 'fake' } } as unknown as Event;
    slowEditor.uploadAsset(fileEvt, 'logo');
    expect(slowEditor.uploadingAsset()).toBe('logo');
    upload$.next({ success: true, data: { url: '/api/v1/docs/media/new-logo.png' } });
    expect(slowEditor.uploadingAsset()).toBeNull();
    expect(slowEditor.logoUrl).toBe('/api/v1/docs/media/new-logo.png');

    slowEditor.clearBrandAsset('logo');
    expect(slowEditor.logoUrl).toBe('');
    slowEditor.undo();
    expect(slowEditor.logoUrl).toBe('/api/v1/docs/media/new-logo.png');

    // removeSection triggers Undo toast action and restores section on invocation
    const toastSpy = slowInjector.get(DocsToastService) as unknown as { showWithAction: ReturnType<typeof vi.fn> };
    expect(slowEditor.docSections().length).toBe(1);
    slowEditor.removeSection(0);
    expect(slowEditor.docSections().length).toBe(0);
    expect(toastSpy.showWithAction).toHaveBeenCalledWith(
      'Section removed',
      expect.objectContaining({ label: 'Undo' }),
      5000,
      'info'
    );
    const undoAction = toastSpy.showWithAction.mock.calls[0][1];
    undoAction.run();
    expect(slowEditor.docSections().length).toBe(1);
  });

  it('shows syntax-only guidance on structured ToolSectionEditorComponent types and omits redundant prose guidance', async () => {
    const { ToolSectionEditorComponent } = await import('./tool-section-editor.component');
    const { DocService } = await import('../../services/doc.service');
    const injector = Injector.create({
      providers: [
        { provide: HttpClient, useValue: mockHttp },
        { provide: ToolManagementService, useFactory: () => new ToolManagementService() },
        { provide: DocService, useValue: {} },
        { provide: DocsToastService, useValue: mockToast }
      ]
    });
    const sectionEditor = runInInjectionContext(injector, () => new ToolSectionEditorComponent());

    sectionEditor.section = { id: 'o1', type: 'overview', order: 0, title: 'Overview', body: '' };
    expect(sectionEditor.guidance()).toBe('');

    sectionEditor.section = { id: 'f1', type: 'features', order: 1, title: 'Features', items: [] };
    expect(sectionEditor.guidance()).toBe('');

    sectionEditor.section = { id: 'k1', type: 'shortcuts', order: 2, title: 'Shortcuts', rows: [] };
    expect(sectionEditor.guidance().length).toBeGreaterThan(0);

    sectionEditor.section = { id: 'p1', type: 'pricing', order: 3, title: 'Pricing', items: [] };
    expect(sectionEditor.guidance().length).toBeGreaterThan(0);
  });
});
