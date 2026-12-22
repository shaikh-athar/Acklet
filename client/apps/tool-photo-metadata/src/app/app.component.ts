// apps/tool-photo-metadata/src/app/app.component.ts
import { Component, ChangeDetectionStrategy, inject, viewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Title } from '@angular/platform-browser';
import { resolveActiveOperationFromLocation, applyOperationSeoTags, tKey } from '@acklet/shared';
import { ToolLayoutComponent, ToolShellConfig } from '@acklet/tool-shell';
import { TOOL_REGISTRY, ToolRegistryItem } from '@acklet/tool-registry';
import { PhotoMetadataComponent } from '../photo-metadata.component';

import { TranslocoPipe } from '@jsverse/transloco';
@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, ToolLayoutComponent, PhotoMetadataComponent, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ts-shell
      [tool]="manifest"
      [config]="shellConfig"
      (filesDropped)="onFilesDropped($event)"
    >
      <app-photo-metadata-tool #metadataTool />
    </ts-shell>
  `,
})
export class AppComponent {
  private readonly titleService = inject(Title);
  readonly manifest: ToolRegistryItem = TOOL_REGISTRY['photo-metadata'];
  readonly shellConfig: ToolShellConfig = {
    layout: 'fullBleed',
    showDescriptionCard: false,
  };

  readonly metadataTool = viewChild<PhotoMetadataComponent>('metadataTool');

  constructor() {
    const activeOp = resolveActiveOperationFromLocation();
    if (activeOp) {
      applyOperationSeoTags(activeOp);
    } else {
      this.titleService.setTitle(tKey('photo-metadata.app.photoMetadataViewerRemoverAcklet'));
    }
  }

  onFilesDropped(files: File[]): void {
    if (files.length > 0 && this.metadataTool()) {
      void this.metadataTool()!.handleIncomingFiles(files);
    }
  }
}
