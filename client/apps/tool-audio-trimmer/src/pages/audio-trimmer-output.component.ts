// apps/tool-audio-trimmer/src/pages/audio-trimmer-output.component.ts
import {
  Component,
  ChangeDetectionStrategy,
  OnDestroy,
  OnInit,
  effect,
  inject,
  untracked,
} from '@angular/core';
import { Router } from '@angular/router';
import { EcosystemNavigationService, FileTransferService, ToastService, ToolI18nService, TsNextStepSuggestionsComponent } from '@acklet/tool-shell';
import { AudioFileStoreService, AudioOutputViewComponent, navigateToAudioScreen } from '@acklet/audio';
import { AUDIO_TRIMMER_CONTENT } from '../config/audio-trimmer.content';
import { AudioTrimmerStateService } from '../services/audio-trimmer-state.service';

import { TranslocoPipe } from '@jsverse/transloco';
@Component({
  selector: 'app-audio-trimmer-output',
  standalone: true,
  imports: [AudioOutputViewComponent, TsNextStepSuggestionsComponent, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (state.exportResult(); as res) {
      <acklet-audio-output-view
        [ariaLabel]="'audio-trimmer.audioTrimmerOutput.trimmedAudioOutputAria' | transloco"
        [heading]="content.output.heading"
        [subheading]="content.output.subheading"
        [downloadLabel]="content.output.downloadLabel"
        [convertAgainLabel]="content.output.trimAgainLabel"
        [startOverLabel]="content.output.startOverLabel"
        [crossToolLabel]="content.output.openInConverterLabel"
        crossToolIcon="arrow-left-right"
        [downloadOptions]="content.output.downloadOptions"
        [isPreparingAlternate]="state.isPreparingAlternate()"
        [result]="res"
        [previewUrl]="state.previewUrl()"
        (download)="state.downloadTrimmed()"
        (downloadOptionSelect)="onDownloadOption($event)"
        (convertAgain)="state.trimAgain(router)"
        (startOver)="state.startOver(router)"
        (openInOtherTool)="state.openOutputInConverter(router)"
        (renameOutput)="state.renameOutputFilename($event)"
      />
      <div style="max-width: 780px; margin: 0 auto;">
        <ts-next-step-suggestions
          [resultReady]="!!state.exportResult()"
          [context]="{
            sourceToolId: 'audio-trimmer',
            producedType: 'audio',
            outputSizeBytes: res.sizeBytes,
            outputFormat: res.format,
            requestedFormat: state.outputFormat(),
            completedIntent: 'edit'
          }"
          [completionKey]="res.filename + ':' + res.sizeBytes"
          [outputFile]="res.blob"
          [outputFilename]="res.filename"
        />
      </div>
    }
  `,
})
export class AudioTrimmerOutputComponent implements OnInit, OnDestroy {
  private readonly fileTransfer = inject(FileTransferService);
  private readonly ecoNav = inject(EcosystemNavigationService, { optional: true });
  private readonly store = inject(AudioFileStoreService);
  private readonly toast = inject(ToastService, { optional: true });
  private readonly i18n = inject(ToolI18nService, { optional: true });
  readonly router = inject(Router);
  readonly state = inject(AudioTrimmerStateService);
  readonly content = AUDIO_TRIMMER_CONTENT;

  constructor() {
    effect(() => {
      const pending = this.fileTransfer.consumePendingFiles();
      if (pending.length > 0) {
        untracked(() => {
          void this.state.loadFile(pending[0]).then(() => {
            navigateToAudioScreen(this.router, 'audio-trimmer', 'input');
          });
        });
      }
    });

    effect(() => {
      const err = this.state.errorMessage();
      if (err) {
        untracked(() => {
          const title = this.i18n?.t('audio-trimmer.audioTrimmerOutput.exportErrorTitle') || 'Export Error';
          this.toast?.error(err, title);
          this.state.errorMessage.set(null);
        });
      }
    });
  }

  ngOnInit(): void {
    if (!this.state.exportResult()) {
      this.store.setDeepLinkNotice(
        'No trimmed audio output is available yet. Select an audio file to trim and export first.'
      );
      navigateToAudioScreen(this.router, 'audio-trimmer', '');
    }
  }

  ngOnDestroy(): void {
    if (!this.ecoNav?.isSuspendingTransition()) {
      this.state.releaseMemoryOnLeave();
    }
  }

  onDownloadOption(optionId: 'trimmed' | 'full'): void {
    if (optionId === 'full') {
      void this.state.downloadFullFile();
    } else {
      this.state.downloadTrimmed();
    }
  }
}
