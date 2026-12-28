// apps/tool-audio-converter/src/pages/audio-converter-output.component.ts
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
import { EcosystemNavigationService, FileTransferService, TsNextStepSuggestionsComponent } from '@acklet/tool-shell';
import { AudioFileStoreService, AudioOutputViewComponent, navigateToAudioScreen } from '@acklet/audio';
import { AUDIO_CONVERTER_CONTENT } from '../config/audio-converter.content';
import { AudioConverterStateService } from '../services/audio-converter-state.service';

import { TranslocoPipe } from '@jsverse/transloco';
@Component({
  selector: 'app-audio-converter-output',
  standalone: true,
  imports: [AudioOutputViewComponent, TsNextStepSuggestionsComponent, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (state.exportResult(); as res) {
      <acklet-audio-output-view
        [ariaLabel]="'audio-converter.audioConverterOutput.convertedAudioOutputAria' | transloco"
        [heading]="state.batchOutputs().length > 1 ? content.output.batchHeading : content.output.heading"
        [subheading]="state.batchOutputs().length > 1 ? content.output.batchSubheading : content.output.subheading"
        [downloadLabel]="state.batchOutputs().length > 1 ? content.output.downloadZipLabel : content.output.downloadLabel"
        [convertAgainLabel]="content.output.convertAgainLabel"
        [startOverLabel]="content.output.startOverLabel"
        [crossToolLabel]="content.output.openInTrimmerLabel"
        crossToolIcon="scissors"
        [batchItems]="state.batchOutputs()"
        [result]="res"
        [previewUrl]="state.previewUrl()"
        (download)="state.downloadOutput()"
        (downloadBatchItem)="state.downloadBatchItem($event)"
        (convertAgain)="convertAgain()"
        (startOver)="state.startOver(router)"
        (openInOtherTool)="openInTrimmer()"
        (renameOutput)="state.renameOutputFilename($event)"
        (renameBatchItem)="onRenameBatchItem($event)"
      />
      @if (state.batchOutputs().length <= 1) {
        <div style="max-width: 780px; margin: 0 auto;">
          <ts-next-step-suggestions
            [resultReady]="!!state.exportResult()"
            [context]="{
              sourceToolId: 'audio-converter',
              producedType: 'audio',
              outputSizeBytes: res.sizeBytes,
              outputFormat: res.format,
              requestedFormat: state.outputFormat(),
              completedIntent: 'convert'
            }"
            [completionKey]="res.filename + ':' + res.sizeBytes"
            [outputFile]="res.blob"
            [outputFilename]="res.filename"
          />
        </div>
      }
    }
  `,
})
export class AudioConverterOutputComponent implements OnInit, OnDestroy {
  private readonly fileTransfer = inject(FileTransferService);
  private readonly ecoNav = inject(EcosystemNavigationService, { optional: true });
  private readonly store = inject(AudioFileStoreService);
  readonly router = inject(Router);
  readonly state = inject(AudioConverterStateService);
  readonly content = AUDIO_CONVERTER_CONTENT;

  private preserveQueueOnDestroy = false;

  constructor() {
    effect(() => {
      const pending = this.fileTransfer.consumePendingFiles();
      if (pending.length > 0) {
        this.preserveQueueOnDestroy = true;
        untracked(() => {
          void this.state.loadFiles(pending, false).then(() => {
            navigateToAudioScreen(this.router, 'audio-converter', 'input');
          });
        });
      }
    });
  }

  ngOnInit(): void {
    if (!this.state.exportResult()) {
      this.store.setDeepLinkNotice(
        'No converted audio output is available yet. Select audio files to convert first.'
      );
      navigateToAudioScreen(this.router, 'audio-converter', '');
    }
  }

  ngOnDestroy(): void {
    if (!this.ecoNav?.isSuspendingTransition()) {
      this.state.releaseMemoryOnLeave();
    }
    if (!this.preserveQueueOnDestroy) {
      // Leaving /output via browser back preserves loaded source queue safely while freeing encoded result
    }
  }

  convertAgain(): void {
    this.preserveQueueOnDestroy = true;
    this.state.convertAgain(this.router);
  }

  openInTrimmer(): void {
    this.preserveQueueOnDestroy = true;
    this.state.openOutputInTrimmer(this.router);
  }

  onRenameBatchItem(evt: { index: number; filename: string }): void {
    void this.state.renameBatchOutputItem(evt.index, evt.filename);
  }
}
