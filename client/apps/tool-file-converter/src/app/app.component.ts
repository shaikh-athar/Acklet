// apps/tool-file-converter/src/app/app.component.ts
import { Component, ChangeDetectionStrategy, viewChild, inject, effect } from '@angular/core';
import { CommonModule, DOCUMENT } from '@angular/common';
import { resolveActiveOperationFromLocation, applyOperationSeoTags } from '@acklet/shared';
import { ToolLayoutComponent, ToolShellConfig, ToolI18nService } from '@acklet/tool-shell';
import { TOOL_REGISTRY, ToolRegistryItem } from '@acklet/tool-registry';
import { FileConverterComponent as ImageConverterToolComponent } from '../file-converter.component';
import { FileConverterComponent as DocumentConverterToolComponent } from '../converter.component';
import { ImageConverterV2Component } from '../image-converter-v2.component';
import { TOOL_CONFIG } from '../tool.config';
import { registerConverterI18n } from '../services/converter-i18n.util';

import { TranslocoPipe } from '@jsverse/transloco';
@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    CommonModule,
    ToolLayoutComponent,
    ImageConverterToolComponent,
    DocumentConverterToolComponent,
    ImageConverterV2Component, TranslocoPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ts-shell [tool]="manifest" [config]="shellConfig">
      @if (isImageConverter) {
        @if (isV2Enabled) {
          <app-image-converter-v2 />
        } @else {
          <app-file-converter-tool #converterComp />
        }
      } @else {
        <app-file-converter />
      }
    </ts-shell>
  `
})
export class AppComponent {
  private readonly i18n = inject(ToolI18nService, { optional: true });
  private readonly doc = inject(DOCUMENT);

  get isImageConverter(): boolean {
    if (typeof window === 'undefined') return false;
    const pathname = window.location.pathname.toLowerCase();
    const queryTool = new URLSearchParams(window.location.search).get('tool')?.toLowerCase();
    return (
      pathname.includes('/image-converter') ||
      pathname.includes('/img-converter') ||
      queryTool === 'image-converter' ||
      queryTool === 'img-converter'
    );
  }

  get isV2Enabled(): boolean {
    if (typeof window === 'undefined') return Boolean((TOOL_CONFIG as any)['converter.v2']);
    const queryParams = new URLSearchParams(window.location.search);
    if (queryParams.get('converter.v2') === 'true' || queryParams.get('v2') === 'true') return true;
    if (queryParams.get('converter.v2') === 'false' || queryParams.get('v2') === 'false') return false;
    if ((window as any).__ACKLET_CONFIG__?.['converter.v2'] !== undefined) {
      return Boolean((window as any).__ACKLET_CONFIG__['converter.v2']);
    }
    if (typeof localStorage !== 'undefined') {
      const local = localStorage.getItem('converter.v2');
      if (local === 'true') return true;
      if (local === 'false') return false;
    }
    return Boolean((TOOL_CONFIG as any)['converter.v2']);
  }

  get manifest(): ToolRegistryItem {
    return this.isImageConverter
      ? (TOOL_REGISTRY['image-converter'] || TOOL_REGISTRY['file-converter'])
      : (TOOL_REGISTRY['file-converter'] || TOOL_REGISTRY['converter']);
  }

  readonly shellConfig: ToolShellConfig = {
    layout: 'fullBleed',
    showDescriptionCard: false
  };

  readonly converterComp = viewChild<ImageConverterToolComponent>('converterComp');

  constructor() {
    registerConverterI18n(this.i18n);
    effect(() => {
      this.i18n?.locale();
      const activeOp = resolveActiveOperationFromLocation();
      if (activeOp) {
        const seo = this.i18n ? this.i18n.resolveOperationSeo(activeOp) : activeOp;
        applyOperationSeoTags(seo, this.doc);
      } else if (this.i18n) {
        const isImg = this.isImageConverter;
        const slug = isImg ? 'image-converter' : 'file-converter';
        const fallbackName = isImg ? 'Image Converter' : 'File Converter';
        const toolName = this.i18n.resolveToolName({ slug, name: fallbackName });
        this.i18n.applyDocumentMeta(
          isImg ? 'image-converter.meta.title' : 'file-converter.meta.title',
          isImg ? 'tools.image-converter.shortDescription' : 'tools.file-converter.shortDescription',
          { tool: toolName }
        );
      }
    });
  }
}

export const ImageConverterAppComponent = AppComponent;
export const FileConverterAppComponent = AppComponent;
