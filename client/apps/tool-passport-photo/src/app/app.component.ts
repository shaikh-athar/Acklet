// apps/tool-passport-photo/src/app/app.component.ts
import { Component, ChangeDetectionStrategy, inject, viewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Title } from '@angular/platform-browser';
import { resolveActiveOperationFromLocation, applyOperationSeoTags, tKey } from '@acklet/shared';
import { ToolLayoutComponent, ToolShellConfig } from '@acklet/tool-shell';
import { TOOL_REGISTRY, ToolRegistryItem } from '@acklet/tool-registry';
import { PassportPhotoComponent } from '../passport-photo.component';

import { TranslocoPipe } from '@jsverse/transloco';
@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, ToolLayoutComponent, PassportPhotoComponent, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ts-shell
      [tool]="manifest"
      [config]="shellConfig"
      (filesDropped)="onFilesDropped($event)"
    >
      <app-passport-photo #passportComp />
    </ts-shell>
  `
})
export class AppComponent {
  private readonly titleService = inject(Title);
  readonly manifest: ToolRegistryItem = TOOL_REGISTRY['passport-photo'];
  readonly shellConfig: ToolShellConfig = {
    layout: 'fullBleed',
    showDescriptionCard: false
  };

  readonly passportComp = viewChild<PassportPhotoComponent>('passportComp');

  constructor() {
    const activeOp = resolveActiveOperationFromLocation();
    if (activeOp) {
      applyOperationSeoTags(activeOp);
    } else {
      this.titleService.setTitle(tKey('passport-photo.app.passportIdPhotoResizerAcklet'));
    }
  }

  onFilesDropped(files: File[]): void {
    if (files.length > 0 && this.passportComp()) {
      this.passportComp()!.handleIncomingFiles(files);
    }
  }
}
