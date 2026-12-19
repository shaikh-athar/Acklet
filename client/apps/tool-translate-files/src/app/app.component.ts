import { Component, ChangeDetectionStrategy, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterOutlet } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { ToolLayoutComponent, ToolShellConfig } from '@acklet/tool-shell';
import { TOOL_REGISTRY, ToolRegistryItem } from '@acklet/tool-registry';
import { TranslateStateService } from '../services/translate-state.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, RouterOutlet, ToolLayoutComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ts-shell [tool]="manifest" [config]="shellConfig" (filesDropped)="onShellFilesDropped($event)">
      <div class="tf-shell-stage">
        <router-outlet />
      </div>
    </ts-shell>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }

    .tf-shell-stage {
      width: 100%;
      padding: 8px 16px 12px;
      box-sizing: border-box;
    }
  `],
})
export class AppComponent {
  private readonly titleService = inject(Title);
  private readonly router = inject(Router);
  private readonly state = inject(TranslateStateService);

  readonly manifest: ToolRegistryItem = TOOL_REGISTRY['translate-files'];
  readonly shellConfig: ToolShellConfig = {
    layout: 'fullBleed',
    showDescriptionCard: false,
  };

  constructor() {
    this.titleService.setTitle('Translate Files — Acklet');
  }

  onShellFilesDropped(files: File[]): void {
    if (!files || files.length === 0) return;
    void this.handleShellDrop(files);
  }

  private async handleShellDrop(files: File[]): Promise<void> {
    await this.state.replaceAllFiles(files);
    if (this.state.files().length > 0) {
      void this.router.navigateByUrl(this.state.buildScreenUrl(this.router, 'input'));
    }
  }
}

export const TranslateFilesAppComponent = AppComponent;
