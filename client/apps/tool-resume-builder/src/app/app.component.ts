// apps/tool-resume-builder/src/app/app.component.ts
import { ChangeDetectionStrategy, Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';
import {
  FeedbackContextService,
  FileTransferService,
  ToastService,
  ToolLayoutComponent,
  ToolShellConfig,
} from '@acklet/tool-shell';
import type { ToolRegistryItem } from '@acklet/tool-registry';
import { validateResumeFile } from '@acklet/shared/resume';
import { RESUME_BUILDER_MANIFEST } from '../config/resume-builder.manifest';
import { ResumeStateService } from '../services/resume-state.service';

const MAX_IMPORT_BYTES = 8 * 1024 * 1024;

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, RouterOutlet, ToolLayoutComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ts-shell [tool]="manifest" [config]="shellConfig" (filesDropped)="onShellFilesDropped($event)">
      <div class="rb-shell-stage">
        <router-outlet />
      </div>
    </ts-shell>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }

    .rb-shell-stage {
      width: 100%;
      padding: 8px 16px 24px;
      box-sizing: border-box;
    }
  `],
})
export class AppComponent implements OnInit {
  private readonly titleService = inject(Title);
  private readonly router = inject(Router);
  private readonly state = inject(ResumeStateService);
  private readonly fileTransfer = inject(FileTransferService, { optional: true });
  private readonly toast = inject(ToastService, { optional: true });
  private readonly feedbackCtx = inject(FeedbackContextService, { optional: true });

  readonly manifest: ToolRegistryItem = RESUME_BUILDER_MANIFEST;
  readonly shellConfig: ToolShellConfig = {
    layout: 'fullBleed',
    showDescriptionCard: false,
  };

  constructor() {
    this.titleService.setTitle('ATS Resume PDF Builder — Acklet');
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
              '.rb-shell-stage h1[tabindex="-1"], #main-content h1'
            );
            heading?.focus({ preventScroll: true });
          }, 0);
        }
      });
  }

  ngOnInit(): void {
    const transferred = this.fileTransfer?.consumePendingFiles() ?? [];
    if (transferred.length > 0) {
      void this.onShellFilesDropped(transferred);
    }
  }

  async onShellFilesDropped(files: File[]): Promise<void> {
    if (!files || files.length === 0) return;
    const file = files[0];
    const check = validateResumeFile(file, MAX_IMPORT_BYTES);
    if (!check.valid) {
      this.toast?.error(check.message);
      return;
    }
    this.state.queueDroppedImportFile(file);
    await this.router.navigateByUrl(this.state.buildScreenUrl(this.router, 'input'));
  }
}

export const ResumeBuilderAppComponent = AppComponent;
