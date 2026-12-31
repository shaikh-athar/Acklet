import { Component, ChangeDetectionStrategy, OnInit, effect, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';
import {
  FeedbackContextService,
  FileTransferService,
  ToolI18nService,
  ToolLayoutComponent,
  ToolShellConfig,
} from '@acklet/tool-shell';
import { TOOL_REGISTRY, ToolRegistryItem } from '@acklet/tool-registry';
import { TRANSLATE_FILES_CONTENT } from '../config/translate-files.content';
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
export class AppComponent implements OnInit {
  private readonly titleService = inject(Title);
  private readonly router = inject(Router);
  private readonly state = inject(TranslateStateService);
  private readonly i18n = inject(ToolI18nService);
  private readonly fileTransfer = inject(FileTransferService, { optional: true });
  private readonly feedbackCtx = inject(FeedbackContextService, { optional: true });

  readonly manifest: ToolRegistryItem = TOOL_REGISTRY['translate-files'];
  readonly shellConfig: ToolShellConfig = {
    layout: 'fullBleed',
    showDescriptionCard: false,
  };

  constructor() {
    effect(() => {
      this.titleService.setTitle(this.i18n.t(TRANSLATE_FILES_CONTENT.toolTitle));
    });
    this.router.events
      .pipe(
        filter((e): e is NavigationEnd => e instanceof NavigationEnd),
        takeUntilDestroyed()
      )
      .subscribe((e) => {
        this.feedbackCtx?.syncFromRoute(this.manifest, e.urlAfterRedirects || e.url);
        if (typeof document !== 'undefined') {
          setTimeout(() => {
            const heading = document.querySelector<HTMLElement>(
              '.tf-shell-stage h1[tabindex="-1"], #main-content h1'
            );
            heading?.focus({ preventScroll: true });
          }, 0);
        }
      });
  }

  ngOnInit(): void {
    const transferred = this.fileTransfer?.consumePendingFiles() ?? [];
    if (transferred.length > 0) {
      void this.handleShellDrop(transferred);
    }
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
