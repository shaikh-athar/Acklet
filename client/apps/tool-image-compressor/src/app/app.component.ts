// apps/tool-image-compressor/src/app/app.component.ts
import { Component, ChangeDetectionStrategy, viewChild, inject, effect } from '@angular/core';
import { CommonModule } from '@angular/common';
import { resolveActiveOperationFromLocation, applyOperationSeoTags } from '@acklet/shared';
import { ToolI18nService, ToolLayoutComponent, ToolShellConfig } from '@acklet/tool-shell';
import { TOOL_REGISTRY, ToolRegistryItem } from '@acklet/tool-registry';
import { ImageCompressorComponent } from '../image-compressor.component';

import { TranslocoPipe } from '@jsverse/transloco';
@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, ToolLayoutComponent, ImageCompressorComponent, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ts-shell
      [tool]="manifest"
      [config]="shellConfig"
    >
      <app-image-compressor-tool #compressorComp />
    </ts-shell>
  `
})
export class AppComponent {
  private readonly i18n = inject(ToolI18nService, { optional: true });
  readonly manifest: ToolRegistryItem = TOOL_REGISTRY['image-compressor'];
  readonly shellConfig: ToolShellConfig = {
    layout: 'fullBleed',
    showDescriptionCard: false
  };

  readonly compressorComp = viewChild<ImageCompressorComponent>('compressorComp');

  constructor() {
    effect(() => {
      this.i18n?.locale();
      const activeOp = resolveActiveOperationFromLocation();
      if (activeOp) {
        const localizedOp = this.i18n ? this.i18n.resolveOperationSeo(activeOp) : activeOp;
        applyOperationSeoTags(localizedOp);
      } else if (this.i18n) {
        const toolName = this.i18n.resolveToolName(this.manifest);
        this.i18n.applyDocumentMeta(
          'image-compressor.meta.title',
          'tools.image-compressor.shortDescription',
          { tool: toolName }
        );
      }
    });
  }
}

