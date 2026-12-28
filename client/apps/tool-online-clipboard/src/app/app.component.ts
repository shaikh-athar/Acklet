import { AfterViewInit, Component, inject, viewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  FileTransferService,
  ToolEventService,
  ToolLayoutComponent,
  ToolShellConfig,
} from '@acklet/tool-shell';
import { TOOL_REGISTRY, ToolRegistryItem } from '@acklet/tool-registry';
import { ClipboardComponent } from '../clipboard.component';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, ToolLayoutComponent, ClipboardComponent],
  template: `
    <ts-shell
      [tool]="manifest"
      [config]="shellConfig"
      (filesDropped)="onFilesDropped($event)"
    >
      <app-clipboard-tool #clipboardComp />
    </ts-shell>
  `,
})
export class AppComponent implements AfterViewInit {
  readonly manifest: ToolRegistryItem = TOOL_REGISTRY['clipboard'];
  readonly shellConfig: ToolShellConfig = {
    layout: 'fullBleed',
    showDescriptionCard: false,
  };

  readonly clipboardComp = viewChild<ClipboardComponent>('clipboardComp');
  private readonly fileTransfer = inject(FileTransferService, { optional: true });
  private readonly toolEvents = inject(ToolEventService, { optional: true });

  ngAfterViewInit(): void {
    const payload = this.fileTransfer?.consumePendingPayload();
    if (!payload) return;

    if (payload.textOrUrl?.value && this.clipboardComp()) {
      const val = payload.textOrUrl.value;
      const cmp = this.clipboardComp()! as unknown as {
        setTab(t: string): void;
        textInput?: { set(v: string): void };
        textContent?: { set(v: string): void };
      };
      if (typeof cmp.textInput?.set === 'function') {
        cmp.setTab('text');
        cmp.textInput.set(val);
      } else if (typeof cmp.textContent?.set === 'function') {
        cmp.setTab('text');
        cmp.textContent.set(val);
      } else if (payload.files.length > 0) {
        this.onFilesDropped(payload.files);
      }
      return;
    }

    if (payload.files.length > 0) {
      this.onFilesDropped(payload.files);
    }
  }

  onFilesDropped(files: File[]): void {
    if (files.length > 0 && this.clipboardComp()) {
      this.toolEvents?.emitFileLoaded('clipboard', {
        type: files[0].type || 'file-any',
        size: files[0].size,
        duration: 0,
        'has-audio': false,
      });
      this.clipboardComp()!.setTab('files');
      this.clipboardComp()!.processFilesUpload(files);
    }
  }
}
