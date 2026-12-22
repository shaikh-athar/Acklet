// apps/tool-pdf/src/components/pdf-error-boundary.component.ts
import {
  Component,
  ChangeDetectionStrategy,
  ErrorHandler,
  Injectable,
  inject,
  input,
  output,
  signal
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { TsErrorStateComponent } from '@acklet/tool-shell';

import { TranslocoPipe } from '@jsverse/transloco';
@Injectable()
export class PdfToolErrorService {
  readonly fatalError = signal<string | null>(null);

  capture(error: unknown): void {
    const message = error instanceof Error
      ? error.message
      : 'An unexpected error occurred while rendering this tool.';
    this.fatalError.set(message);
  }

  clear(): void {
    this.fatalError.set(null);
  }
}

@Injectable()
export class PdfBoundaryErrorHandler implements ErrorHandler {
  private readonly errorService = inject(PdfToolErrorService, { optional: true });

  handleError(error: unknown): void {
    if (this.errorService) {
      this.errorService.capture(error);
    }
    console.error('[PDF Tool ErrorBoundary]', error);
  }
}

@Component({
  selector: 'app-pdf-error-boundary',
  standalone: true,
  imports: [CommonModule, TsErrorStateComponent, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (errorService.fatalError(); as err) {
      <div class="pdf-boundary-card">
        <ts-error-state
          [title]="'pdf.pdfErrorBoundary.pdfOperationFailedTitle' | transloco"
          [message]="err"
          retryLabel="Reset workspace"
          (retry)="onReset()"
        />
      </div>
    } @else {
      <ng-content />
    }
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }

    .pdf-boundary-card {
      background: var(--ts-surface-raised, var(--shell-card));
      border: 1px solid var(--border);
      border-radius: var(--ts-radius-card, 20px);
      padding: 24px;
    }
  `]
})
export class PdfErrorBoundaryComponent {
  readonly errorService = inject(PdfToolErrorService);
  readonly resetRequested = output<void>();
  readonly operationKey = input<string>('');

  onReset(): void {
    this.errorService.clear();
    this.resetRequested.emit();
  }
}
