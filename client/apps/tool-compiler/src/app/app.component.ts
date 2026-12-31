// apps/tool-compiler/src/app/app.component.ts
import { ChangeDetectionStrategy, Component, effect, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';
import {
  FeedbackContextService,
  ToastService,
  ToolI18nService,
  ToolLayoutComponent,
  ToolShellConfig,
} from '@acklet/tool-shell';
import { TOOL_REGISTRY, ToolRegistryItem } from '@acklet/tool-registry';
import { COMPILER_CONTENT } from '../config/compiler.content';
import { CompilerStateService } from '../services/compiler-state.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, RouterOutlet, ToolLayoutComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ts-shell
      [tool]="manifest"
      [config]="shellConfig"
      [collapsibleTopbar]="true"
      [expanded]="state.expanded()"
      (filesDropped)="onShellFilesDropped($event)"
    >
      <div class="tc-shell-stage">
        <router-outlet />
      </div>
    </ts-shell>
  `,
  styles: [`
    :host {
      display: flex;
      flex-direction: column;
      width: 100%;
      height: 100%;
    }

    .tc-shell-stage {
      display: flex;
      flex-direction: column;
      flex: 1 1 auto;
      width: 100%;
      min-height: 0;
    }
  `],
})
export class AppComponent {
  private readonly titleService = inject(Title);
  private readonly router = inject(Router);
  readonly state = inject(CompilerStateService);
  private readonly i18n = inject(ToolI18nService);
  private readonly toast = inject(ToastService, { optional: true });
  private readonly feedbackCtx = inject(FeedbackContextService, { optional: true });

  readonly manifest: ToolRegistryItem = TOOL_REGISTRY['compiler'];
  readonly shellConfig: ToolShellConfig = {
    layout: 'fullBleed',
    showDescriptionCard: false,
  };

  constructor() {
    effect(() => {
      this.titleService.setTitle(this.i18n.t(COMPILER_CONTENT.toolTitle));
    });
    this.router.events
      .pipe(
        filter((e): e is NavigationEnd => e instanceof NavigationEnd),
        takeUntilDestroyed()
      )
      .subscribe((e) => {
        const url = e.urlAfterRedirects || e.url;
        if (this.state.expanded() && !/^\/(tools\/)?compiler(\/|$)/.test(url)) {
          this.state.setExpanded(false);
        }
        this.feedbackCtx?.syncFromRoute(this.manifest, url);
      });
  }

  async onShellFilesDropped(files: File[]): Promise<void> {
    if (!files || files.length === 0) return;
    const { imported, rejected } = await this.state.importCodeFiles(files);
    if (imported.length === 1) {
      const res = imported[0];
      if (res.warning) this.toast?.warning(res.warning, 'Language notice');
      else this.toast?.success(`Imported ${res.filename}`, 'Code imported');
    } else if (imported.length > 1) {
      this.toast?.success(`Imported ${imported.length} files as tabs.`, 'Code imported');
    }
    if (rejected.length > 0 && rejected[0].error) {
      this.toast?.error(rejected[0].error, 'Could not import code');
    }
  }
}

export const CompilerAppComponent = AppComponent;
