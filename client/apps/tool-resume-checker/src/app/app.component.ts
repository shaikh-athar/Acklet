// apps/tool-resume-checker/src/app/app.component.ts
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
import { RESUME_CHECKER_MANIFEST, type ToolRegistryItem } from '@acklet/tool-registry';
import { ResumeCheckerStateService } from '../services/resume-checker-state.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, RouterOutlet, ToolLayoutComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ts-shell [tool]="manifest" [config]="shellConfig" (filesDropped)="onShellFilesDropped($event)">
      <div class="rc-shell-stage">
        <router-outlet />
      </div>
    </ts-shell>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }

    .rc-shell-stage {
      width: 100%;
      padding: 12px 16px 32px;
      box-sizing: border-box;
    }
  `],
})
export class AppComponent implements OnInit {
  private readonly titleService = inject(Title);
  private readonly router = inject(Router);
  private readonly state = inject(ResumeCheckerStateService);
  private readonly fileTransfer = inject(FileTransferService, { optional: true });
  private readonly toast = inject(ToastService, { optional: true });
  private readonly feedbackCtx = inject(FeedbackContextService, { optional: true });

  readonly manifest: ToolRegistryItem = RESUME_CHECKER_MANIFEST;
  readonly shellConfig: ToolShellConfig = {
    layout: 'fullBleed',
    showDescriptionCard: false,
  };

  constructor() {
    this.titleService.setTitle('Resume ATS Checker — Acklet');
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
              '.rc-shell-stage h1[tabindex="-1"], #main-content h1'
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
    const ok = await this.state.selectFile(files[0]);
    if (!ok) {
      const err = this.state.inputError();
      if (err) this.toast?.error(err);
      await this.router.navigateByUrl(this.state.buildScreenUrl(this.router, ''));
    } else {
      await this.router.navigateByUrl(this.state.buildScreenUrl(this.router, 'analyze'));
    }
    if (typeof document !== 'undefined') {
      setTimeout(() => {
        const container = document.querySelector('.ts-main-scroll-container');
        if (container) container.scrollTop = 0;
      }, 30);
    }
  }
}

export const ResumeCheckerAppComponent = AppComponent;
