// packages/tool-shell/src/components/suggestions/ts-next-step-suggestions.component.ts
import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { getToolBySlug, type RankedEcosystemSuggestion } from '@acklet/tool-registry';
import { getToolUrl } from '@acklet/shared';
import type {
  ScoredSuggestion,
  SuggestionResultContext,
} from '../../config/suggestions.config';
import {
  ToolSuggestionsService,
  type SuggestionDismissMode,
} from '../../services/tool-suggestions.service';
import { EcosystemSessionService } from '../../services/ecosystem-session.service';
import { EcosystemNavigationService } from '../../services/ecosystem-navigation.service';
import { FileTransferService, type HandoffTextPayload } from '../../services/file-transfer.service';
import { ToolEventService } from '../../services/tool-event.service';
import { ToolI18nService } from '../../services/tool-i18n.service';
import { TsIconComponent } from '../icon/ts-icon.component';
import { TsToolTileComponent } from '../primitive/ts-tool-tile.component';

@Component({
  selector: 'ts-next-step-suggestions',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, TsIconComponent, TsToolTileComponent],
  template: `
    @if (shouldRender()) {
      <section
        class="ts-sug-root"
        role="region"
        [attr.aria-label]="i18n.t('suggestions.regionAria')"
      >
        <div class="ts-sug-header">
          <span class="ts-sug-heading">{{ i18n.t('suggestions.heading') }}</span>
          <button
            type="button"
            class="ts-sug-hide-btn"
            (click)="onHideSuggestions()"
          >
            {{ i18n.t('suggestions.hideAction') }}
          </button>
        </div>

        <div class="ts-sug-chips" role="list">
          @for (item of suggestions(); track item.slug) {
            <div
              class="ts-sug-chip"
              role="listitem"
              (keydown.escape)="onEscapeChip(item, $event)"
            >
              <div class="ts-sug-chip-top">
                <a
                  class="ts-sug-main"
                  [href]="getToolHref(item)"
                  (click)="onOpenChip($event, item)"
                >
                  <ts-tool-tile
                    [toolId]="item.slug"
                    [icon]="item.icon"
                    [name]="resolveToolName(item)"
                    [category]="item.category"
                    [size]="32"
                    variant="neutral"
                  />
                  <span class="ts-sug-text">
                    <span class="ts-sug-label">{{ resolveToolName(item) }}</span>
                    <span class="ts-sug-reason">{{ formatReason(item) }}</span>
                  </span>
                </a>

                <div class="ts-sug-actions">
                  <a
                    [href]="getToolHref(item)"
                    class="ts-sug-try-btn"
                    (click)="onOpenChip($event, item)"
                  >
                    <span>{{ i18n.t('suggestions.tryIt') }}</span>
                    <ts-icon name="arrow-right" [size]="12" />
                  </a>

                  <button
                    type="button"
                    class="ts-sug-dismiss-btn"
                    [attr.aria-label]="i18n.t('suggestions.dismissAria', { name: resolveToolName(item) })"
                    (click)="onDismissChip(item, 'session', $event)"
                  >
                    <ts-icon name="x" [size]="14" />
                  </button>
                </div>
              </div>

              <div class="ts-sug-meta">
                <button
                  type="button"
                  class="ts-sug-why-btn"
                  [attr.aria-expanded]="expandedWhySlug() === item.slug"
                  (click)="toggleWhy(item.slug)"
                >
                  {{ i18n.t('suggestions.whyThis') }}
                </button>
              </div>

              @if (expandedWhySlug() === item.slug) {
                <div class="ts-sug-why-panel">
                  <p class="ts-sug-why-text">{{ formatWhy(item) }}</p>
                  <div class="ts-sug-why-actions">
                    <button
                      type="button"
                      class="ts-sug-feedback-btn"
                      (click)="onDismissChip(item, 'not_useful', $event)"
                    >
                      {{ i18n.t('suggestions.notUseful') }}
                    </button>
                    <button
                      type="button"
                      class="ts-sug-feedback-btn"
                      (click)="onDismissChip(item, 'never', $event)"
                    >
                      {{ i18n.t('suggestions.dontSuggestAgain') }}
                    </button>
                  </div>
                </div>
              }
            </div>
          }
        </div>
      </section>
    }
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
      max-width: 100%;
      min-width: 0;
      box-sizing: border-box;
    }

    .ts-sug-root {
      width: 100%;
      max-width: 100%;
      min-width: 0;
      box-sizing: border-box;
      margin-top: 12px;
      padding: 12px 14px;
      border-radius: var(--ts-radius-md, 12px);
      background: var(--surface-card, #FFFFFF);
      border: 1px solid var(--border, rgba(15, 23, 42, 0.08));
      color: var(--text, #18181B);
      display: flex;
      flex-direction: column;
      gap: 10px;
      overflow-x: hidden;
    }

    :host-context([data-theme="dark"]) .ts-sug-root {
      background: var(--surface-card, #1A1D24);
      border-color: var(--border, rgba(255, 255, 255, 0.1));
      color: var(--text, #FCFCFC);
    }

    .ts-sug-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
      min-width: 0;
    }

    .ts-sug-heading {
      font-size: 11.5px;
      font-weight: 600;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: var(--text-3, #6B7280);
    }

    .ts-sug-hide-btn {
      background: transparent;
      border: none;
      padding: 4px 6px;
      border-radius: 6px;
      font-family: inherit;
      font-size: 12px;
      font-weight: 500;
      color: var(--text-3, #6B7280);
      cursor: pointer;
      transition: color 120ms ease, background 120ms ease;
    }

    .ts-sug-hide-btn:hover,
    .ts-sug-hide-btn:focus-visible {
      color: var(--text, #18181B);
      background: var(--surface-2, rgba(0, 0, 0, 0.05));
    }

    :host-context([data-theme="dark"]) .ts-sug-hide-btn:hover,
    :host-context([data-theme="dark"]) .ts-sug-hide-btn:focus-visible {
      color: #FFFFFF;
      background: rgba(255, 255, 255, 0.08);
    }

    .ts-sug-chips {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 10px;
      width: 100%;
      min-width: 0;
    }

    @media (min-width: 640px) {
      .ts-sug-chips {
        grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
      }
    }

    .ts-sug-chip {
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: 8px 10px;
      border-radius: 10px;
      background: var(--surface-2, rgba(15, 23, 42, 0.03));
      border: 1px solid var(--border-subtle, rgba(15, 23, 42, 0.07));
      min-width: 0;
      max-width: 100%;
      box-sizing: border-box;
      transition: border-color 120ms ease, background 120ms ease;
    }

    :host-context([data-theme="dark"]) .ts-sug-chip {
      background: rgba(255, 255, 255, 0.04);
      border-color: rgba(255, 255, 255, 0.08);
    }

    .ts-sug-chip:hover {
      border-color: var(--tool-accent, var(--accent, #2563EB));
    }

    .ts-sug-chip-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      min-width: 0;
    }

    .ts-sug-main {
      display: flex;
      align-items: center;
      gap: 10px;
      flex: 1 1 auto;
      min-width: 0;
      text-decoration: none;
      color: inherit;
      border-radius: 8px;
      padding: 2px;
    }

    .ts-sug-text {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
      flex: 1 1 auto;
    }

    .ts-sug-label {
      font-size: 13.5px;
      font-weight: 600;
      color: var(--text, #18181B);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    :host-context([data-theme="dark"]) .ts-sug-label {
      color: #FCFCFC;
    }

    .ts-sug-reason {
      font-size: 12px;
      line-height: 1.35;
      color: var(--text-2, #52525B);
      overflow-wrap: anywhere;
    }

    :host-context([data-theme="dark"]) .ts-sug-reason {
      color: var(--text-2, #A1A1AA);
    }

    .ts-sug-actions {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      flex-shrink: 0;
    }

    .ts-sug-try-btn {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 5px 10px;
      border-radius: 7px;
      font-size: 12px;
      font-weight: 600;
      text-decoration: none;
      color: var(--accent, #2563EB);
      background: color-mix(in srgb, var(--accent, #2563EB) 10%, transparent);
      border: 1px solid color-mix(in srgb, var(--accent, #2563EB) 22%, transparent);
      white-space: nowrap;
      transition: background 120ms ease, border-color 120ms ease;
    }

    .ts-sug-try-btn:hover,
    .ts-sug-try-btn:focus-visible {
      background: color-mix(in srgb, var(--accent, #2563EB) 16%, transparent);
      border-color: var(--accent, #2563EB);
    }

    :host-context([data-theme="dark"]) .ts-sug-try-btn {
      color: #60A5FA;
      background: rgba(59, 130, 246, 0.14);
      border-color: rgba(96, 165, 250, 0.28);
    }

    .ts-sug-dismiss-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 30px;
      height: 30px;
      flex-shrink: 0;
      border-radius: 7px;
      border: none;
      background: transparent;
      color: var(--text-3, #71717A);
      cursor: pointer;
      transition: background 120ms ease, color 120ms ease;
    }

    .ts-sug-dismiss-btn:hover,
    .ts-sug-dismiss-btn:focus-visible {
      background: var(--surface-3, rgba(0, 0, 0, 0.08));
      color: var(--text, #18181B);
    }

    :host-context([data-theme="dark"]) .ts-sug-dismiss-btn:hover,
    :host-context([data-theme="dark"]) .ts-sug-dismiss-btn:focus-visible {
      background: rgba(255, 255, 255, 0.1);
      color: #FFFFFF;
    }

    .ts-sug-meta {
      display: flex;
      align-items: center;
      justify-content: flex-start;
      padding-inline-start: 42px;
    }

    .ts-sug-why-btn {
      background: transparent;
      border: none;
      padding: 2px 4px;
      border-radius: 5px;
      font-family: inherit;
      font-size: 11.5px;
      font-weight: 500;
      color: var(--tool-accent, var(--accent, #2563EB));
      cursor: pointer;
    }

    .ts-sug-why-btn:hover,
    .ts-sug-why-btn:focus-visible {
      text-decoration: underline;
    }

    .ts-sug-why-panel {
      margin-inline-start: 42px;
      padding: 8px 10px;
      border-radius: 8px;
      background: var(--surface-card, #FFFFFF);
      border: 1px solid var(--border-subtle, rgba(15, 23, 42, 0.08));
      display: flex;
      flex-direction: column;
      gap: 6px;
      min-width: 0;
    }

    :host-context([data-theme="dark"]) .ts-sug-why-panel {
      background: rgba(0, 0, 0, 0.25);
      border-color: rgba(255, 255, 255, 0.08);
    }

    .ts-sug-why-text {
      margin: 0;
      font-size: 12px;
      line-height: 1.4;
      color: var(--text-2, #52525B);
      overflow-wrap: anywhere;
    }

    :host-context([data-theme="dark"]) .ts-sug-why-text {
      color: var(--text-2, #D4D4D8);
    }

    .ts-sug-why-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }

    .ts-sug-feedback-btn {
      padding: 3px 8px;
      border-radius: 6px;
      border: 1px solid var(--border, rgba(15, 23, 42, 0.12));
      background: transparent;
      color: var(--text-2, #52525B);
      font-family: inherit;
      font-size: 11.5px;
      font-weight: 500;
      cursor: pointer;
    }

    :host-context([data-theme="dark"]) .ts-sug-feedback-btn {
      border-color: rgba(255, 255, 255, 0.14);
      color: #D4D4D8;
    }

    .ts-sug-feedback-btn:hover,
    .ts-sug-feedback-btn:focus-visible {
      border-color: var(--tool-accent, var(--accent, #2563EB));
      color: var(--text, #18181B);
    }

    :host-context([data-theme="dark"]) .ts-sug-feedback-btn:hover,
    :host-context([data-theme="dark"]) .ts-sug-feedback-btn:focus-visible {
      color: #FFFFFF;
    }

    @media (max-width: 767px) {
      .ts-sug-main {
        min-height: 44px;
      }

      .ts-sug-dismiss-btn,
      .ts-sug-try-btn {
        min-width: 44px;
        min-height: 44px;
      }

      .ts-sug-hide-btn,
      .ts-sug-why-btn,
      .ts-sug-feedback-btn {
        min-height: 44px;
        display: inline-flex;
        align-items: center;
        padding-inline: 10px;
      }

      .ts-sug-meta,
      .ts-sug-why-panel {
        margin-inline-start: 0;
        padding-inline-start: 0;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .ts-sug-hide-btn,
      .ts-sug-chip,
      .ts-sug-try-btn,
      .ts-sug-dismiss-btn {
        transition: none !important;
      }
    }

    :host-context([data-reduce-motion="true"]) .ts-sug-hide-btn,
    :host-context([data-reduce-motion="true"]) .ts-sug-chip,
    :host-context([data-reduce-motion="true"]) .ts-sug-try-btn,
    :host-context([data-reduce-motion="true"]) .ts-sug-dismiss-btn {
      transition: none !important;
    }
  `],
})
export class TsNextStepSuggestionsComponent implements OnDestroy {
  readonly suggestionsService = inject(ToolSuggestionsService);
  readonly ecosystemSession = inject(EcosystemSessionService, { optional: true });
  readonly ecoNav = inject(EcosystemNavigationService, { optional: true });
  readonly fileTransfer = inject(FileTransferService, { optional: true });
  readonly toolEvents = inject(ToolEventService, { optional: true });
  readonly i18n = inject(ToolI18nService);

  readonly context = input<SuggestionResultContext | null>(null);
  readonly resultReady = input<boolean>(false);
  readonly completionKey = input<string | number>('');
  readonly clickMode = input<'navigate' | 'custom'>('navigate');
  readonly emitAdapterEvents = input<boolean>(true);
  readonly outputFile = input<File | Blob | null>(null);
  readonly outputFilename = input<string>('');
  readonly outputTextOrUrl = input<HandoffTextPayload | null>(null);
  readonly suggestionClick = output<ScoredSuggestion>();

  readonly expandedWhySlug = signal<string | null>(null);

  private lastRecordedSignature = '';
  private lastShownSignature = '';
  private activeShownContext: { sourceToolId: string; slugs: string[]; resolved: boolean } | null = null;
  private ecoReasonBySlug = new Map<string, string>();

  readonly suggestions = computed<ScoredSuggestion[]>(() => {
    const ready = this.resultReady();
    const ctx = this.context();
    if (!ready || !ctx || !this.suggestionsService.isEnabled()) {
      return [];
    }

    const legacyScored = this.suggestionsService.getSuggestions(ctx);
    const rankedEco: RankedEcosystemSuggestion[] = this.ecosystemSession
      ? this.ecosystemSession.getRankedSuggestions(
          ctx.sourceToolId,
          ctx.producedType,
          ctx.completedIntent ?? ctx.outputFormat ?? undefined
        )
      : [];

    if (rankedEco.length === 0) {
      return legacyScored.slice(0, 2);
    }

    const map = new Map<string, string>();
    for (const item of rankedEco) {
      map.set(item.tool.slug.toLowerCase(), item.reason);
    }
    this.ecoReasonBySlug = map;

    // Blend existing contextual scorer with strict Ecosystem ranking (never > 2 items, never invalid type)
    const legacyBySlug = new Map(legacyScored.map((s) => [s.slug.toLowerCase(), s]));
    return rankedEco.slice(0, 2).map((eco) => {
      const existing = legacyBySlug.get(eco.tool.slug.toLowerCase());
      if (existing) {
        return existing;
      }
      return {
        toolId: eco.tool.id,
        slug: eco.tool.slug,
        name: eco.tool.name,
        icon: eco.tool.icon,
        category: eco.tool.category,
        score: eco.breakdown.totalScore,
        breakdown: {
          capabilityMatch: 1,
          acceptanceRate: eco.breakdown.sessionFrequencyScore,
          recentUsage: 0,
          contextFit: eco.breakdown.workflowFitScore,
          interestMatch: 0,
          penalty: 0,
          popularityTieBreaker: eco.breakdown.popularityPriorScore,
          weightedCapability: eco.breakdown.typeFitScore,
          weightedAcceptance: eco.breakdown.sessionFrequencyScore,
          weightedUsage: 0,
          weightedContext: eco.breakdown.workflowFitScore,
          weightedInterest: 0,
          totalScore: eco.breakdown.totalScore,
          isColdStart: false,
        },
        reasonKey: 'suggestions.reasons.compatibleNextStep',
        whyKey: 'suggestions.why.capabilityMatch',
      };
    });
  });

  readonly shouldRender = computed<boolean>(() => {
    return (
      this.resultReady() &&
      this.suggestionsService.isEnabled() &&
      this.suggestions().length > 0
    );
  });

  constructor() {
    effect(() => {
      const ready = this.resultReady();
      const ctx = this.context();
      const key = this.completionKey();
      if (!ready || !ctx) {
        this.flushIgnoredIfPending();
        this.lastRecordedSignature = '';
        this.lastShownSignature = '';
        this.expandedWhySlug.set(null);
        return;
      }

      const sig = `${ctx.sourceToolId}|${ctx.producedType}|${ctx.outputSizeBytes ?? ''}|${ctx.pageCount ?? ''}|${ctx.outputFormat ?? ''}|${key}`;
      if (sig !== this.lastRecordedSignature) {
        this.flushIgnoredIfPending();
        this.lastRecordedSignature = sig;
        untracked(() => {
          this.suggestionsService.recordCompletion(ctx);
          if (this.emitAdapterEvents() && this.toolEvents) {
            this.emitAdapterLifecycle(ctx);
          }
        });
      }
    });

    effect(() => {
      const list = this.suggestions();
      const ctx = this.context();
      if (!ctx || list.length === 0) return;

      const slugs = list.map((s) => s.slug);
      const shownSig = `${this.lastRecordedSignature}:${slugs.join(',')}`;
      if (shownSig !== this.lastShownSignature) {
        this.lastShownSignature = shownSig;
        this.activeShownContext = {
          sourceToolId: ctx.sourceToolId,
          slugs,
          resolved: false,
        };
        untracked(() => {
          this.suggestionsService.recordShown(ctx.sourceToolId, slugs);
        });
      }
    });
  }

  ngOnDestroy(): void {
    this.flushIgnoredIfPending();
  }

  getToolHref(item: ScoredSuggestion): string {
    return getToolUrl(item.slug);
  }

  resolveToolName(item: ScoredSuggestion): string {
    const manifest = getToolBySlug(item.slug);
    return manifest ? this.i18n.resolveToolName(manifest) : item.name;
  }

  formatReason(item: ScoredSuggestion): string {
    if (item.reasonParams && Object.keys(item.reasonParams).length > 0) {
      const formattedParams: Record<string, string | number> = {};
      const nf = new Intl.NumberFormat(this.i18n.intlLocale());
      for (const [k, v] of Object.entries(item.reasonParams)) {
        formattedParams[k] = typeof v === 'number' ? nf.format(v) : v;
      }
      return this.i18n.t(item.reasonKey, formattedParams);
    }
    const sourceHint = this.ecoReasonBySlug.get(item.slug.toLowerCase());
    if (sourceHint && (!item.reasonKey || item.reasonKey === 'suggestions.reasons.compatibleNextStep')) {
      return sourceHint;
    }
    return sourceHint ?? this.i18n.t(item.reasonKey);
  }

  formatWhy(item: ScoredSuggestion): string {
    return this.i18n.t(item.whyKey, item.whyParams);
  }

  resolveSourceToolName(sourceToolId: string): string {
    const manifest = getToolBySlug(sourceToolId);
    return manifest ? this.i18n.resolveToolName(manifest, true) : sourceToolId;
  }

  onOpenChip(event: Event, item: ScoredSuggestion): void {
    const ctx = this.context();
    if (ctx) {
      this.markResolved();
      this.suggestionsService.recordAccepted(ctx.sourceToolId, item.slug);
      this.ecosystemSession?.recordTryItTransition(
        ctx.sourceToolId,
        ctx.completedIntent ?? ctx.outputFormat ?? '*',
        item.slug
      );
      this.stageOutputForHandoff(ctx);
    }
    this.suggestionClick.emit(item);
    if (this.clickMode() === 'custom') {
      event.preventDefault();
      return;
    }
    if (this.ecoNav?.hasSpaHost()) {
      event.preventDefault();
      const originUrl =
        typeof window !== 'undefined'
          ? `${window.location.pathname}${window.location.search}`
          : undefined;
      this.ecoNav.navigateToTool(
        item.slug,
        this.getToolHref(item),
        ctx
          ? {
              originToolId: ctx.sourceToolId,
              originToolName: this.resolveSourceToolName(ctx.sourceToolId),
              originUrl,
            }
          : undefined
      );
    }
  }

  private emitAdapterLifecycle(ctx: SuggestionResultContext): void {
    if (!this.toolEvents) return;
    const rawOut = this.outputFile();
    const textOrUrl = this.outputTextOrUrl();
    const opName = String(ctx.completedIntent ?? ctx.outputFormat ?? 'process');
    const outType = ctx.producedType === 'pdf'
      ? 'application/pdf'
      : ctx.producedType === 'gif'
        ? 'image/gif'
        : ctx.producedType === 'png'
          ? 'image/png'
          : ctx.producedType === 'jpeg'
            ? 'image/jpeg'
            : ctx.producedType === 'audio'
              ? 'audio/mpeg'
              : ctx.producedType === 'video'
                ? 'video/mp4'
                : ctx.producedType;

    this.toolEvents.emitOperationCompleted(ctx.sourceToolId, {
      'operation-name': opName,
      'input-type': String(ctx.producedType),
      'output-type': outType,
      'output-size': ctx.outputSizeBytes ?? (rawOut?.size ?? 0),
    });

    let refFile: File | null = null;
    if (rawOut instanceof File) {
      refFile = rawOut;
    } else if (rawOut instanceof Blob) {
      const ext = ctx.outputFormat || (ctx.producedType === 'pdf' ? 'pdf' : ctx.producedType === 'audio' ? 'mp3' : 'png');
      const name = this.outputFilename().trim() || `acklet-output.${ext}`;
      refFile = new File([rawOut], name, { type: rawOut.type || outType });
    } else if (textOrUrl?.value) {
      const ext = textOrUrl.kind === 'code' ? 'json' : 'txt';
      refFile = new File([textOrUrl.value], `acklet-output.${ext}`, { type: 'text/plain' });
    }

    if (refFile) {
      this.toolEvents.emitOutputReady(ctx.sourceToolId, {
        'output-type': outType,
        'output-file-reference': refFile,
      });
    }
  }

  private stageOutputForHandoff(ctx: SuggestionResultContext): void {
    if (!this.fileTransfer) return;

    const rawOut = this.outputFile();
    const sessionFile = this.ecosystemSession?.getLatestOutputFile(ctx.sourceToolId);
    const textOrUrl = this.outputTextOrUrl();

    const files: File[] = [];
    if (rawOut instanceof File) {
      files.push(rawOut);
    } else if (rawOut instanceof Blob) {
      const ext = ctx.outputFormat || (ctx.producedType === 'pdf' ? 'pdf' : ctx.producedType === 'audio' ? 'mp3' : 'png');
      const name = this.outputFilename().trim() || `acklet-output.${ext}`;
      files.push(new File([rawOut], name, { type: rawOut.type || 'application/octet-stream' }));
    } else if (sessionFile) {
      files.push(sessionFile);
    } else if (textOrUrl?.value) {
      const ext = textOrUrl.kind === 'code' ? 'json' : 'txt';
      files.push(new File([textOrUrl.value], `acklet-output.${ext}`, { type: 'text/plain' }));
    }

    if (files.length > 0 || textOrUrl) {
      this.fileTransfer.stageHandoff({
        files,
        textOrUrl,
        sourceTool: ctx.sourceToolId,
      });
    }
  }

  onDismissChip(
    item: ScoredSuggestion,
    mode: SuggestionDismissMode,
    event: Event
  ): void {
    event.preventDefault();
    event.stopPropagation();
    const ctx = this.context();
    if (!ctx) return;

    this.markResolved();
    if (this.expandedWhySlug() === item.slug) {
      this.expandedWhySlug.set(null);
    }
    this.ecosystemSession?.dismissSuggestion(ctx.sourceToolId, item.slug);
    this.suggestionsService.dismissSuggestion(ctx.sourceToolId, item.slug, mode);
  }

  onEscapeChip(item: ScoredSuggestion, event: Event): void {
    if (this.expandedWhySlug() === item.slug) {
      event.preventDefault();
      event.stopPropagation();
      this.expandedWhySlug.set(null);
      return;
    }
    this.onDismissChip(item, 'session', event);
  }

  onHideSuggestions(): void {
    this.markResolved();
    this.suggestionsService.setEnabled(false);
  }

  toggleWhy(slug: string): void {
    this.expandedWhySlug.update((cur) => (cur === slug ? null : slug));
  }

  private markResolved(): void {
    if (this.activeShownContext) {
      this.activeShownContext.resolved = true;
    }
  }

  private flushIgnoredIfPending(): void {
    if (
      this.activeShownContext &&
      !this.activeShownContext.resolved &&
      this.activeShownContext.slugs.length > 0
    ) {
      const { sourceToolId, slugs } = this.activeShownContext;
      this.activeShownContext.resolved = true;
      untracked(() => {
        this.suggestionsService.recordIgnored(sourceToolId, slugs);
      });
    }
    this.activeShownContext = null;
  }
}
