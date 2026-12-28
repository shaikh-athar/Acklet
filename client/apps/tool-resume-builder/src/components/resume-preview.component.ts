// apps/tool-resume-builder/src/components/resume-preview.component.ts
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { ResumeSheetComponent } from '@acklet/tool-shell';
import type {
  CountryCode,
  ResumeAccentSpec,
  ResumeData,
  ResumePageSize,
  ResumeSectionKey,
  ResumeTemplateSpec,
} from '@acklet/shared/resume';

/**
 * Resume Builder preview wrapper delegating layout & rendering to the shared
 * ResumeSheetComponent so Builder and ATS Checker stay 100% unified.
 */
@Component({
  selector: 'app-resume-preview',
  standalone: true,
  imports: [ResumeSheetComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ts-resume-sheet
      [data]="data()"
      [template]="template()"
      [accent]="accent()"
      [pageSize]="pageSize()"
      [country]="country()"
      [sectionOrder]="sectionOrder()"
      [photoDataUrl]="photoDataUrl()"
      [showFullUrls]="showFullUrls()"
      [showPhotoSlotPlaceholder]="showPhotoSlotPlaceholder()"
      [singlePageNumber]="singlePageNumber()"
      [minWidthPx]="resolvedMinWidthPx()"
      [exactScale]="resolvedExactScale()"
      [pageGapPx]="pageGapPx()"
      [thumbnailMode]="hideBanner()"
      [clickableLinks]="!hideBanner()"
      [showPageBanner]="!hideBanner()"
      [showPageFooter]="!hideBanner()"
      [pageLabelPattern]="'Page {page} of {total}'"
      [highlightTag]="highlightTag()"
      [highlightNonce]="highlightNonce()"
      emptyStateText="Start with your details, or import a PDF or DOCX."
      ariaLabel="Paginated resume preview"
    />
  `,
})
export class ResumePreviewComponent {
  readonly data = input.required<ResumeData>();
  readonly template = input.required<ResumeTemplateSpec>();
  readonly accent = input.required<ResumeAccentSpec>();
  readonly pageSize = input<ResumePageSize | undefined>(undefined);
  readonly country = input<CountryCode>('US');
  readonly sectionOrder = input<ResumeSectionKey[] | null>(null);
  readonly photoDataUrl = input<string>('');
  readonly showFullUrls = input<boolean>(false);
  readonly showPhotoSlotPlaceholder = input<boolean>(false);
  readonly zoomMode = input<'fit' | 1 | 0.75>('fit');
  readonly singlePageNumber = input<number | null>(null);
  readonly hideBanner = input<boolean>(false);
  readonly minWidthPx = input<number>(180);
  readonly pageGapPx = input<number>(12);
  readonly highlightTag = input<string | null>(null);
  readonly highlightNonce = input<number>(0);

  readonly resolvedExactScale = computed<number | null>(() => {
    const z = this.zoomMode();
    if (z === 1) return 1;
    if (z === 0.75) return 0.75;
    return null;
  });

  readonly resolvedMinWidthPx = computed(() => this.minWidthPx());
}
