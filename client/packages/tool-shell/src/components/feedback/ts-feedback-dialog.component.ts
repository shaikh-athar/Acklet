// packages/tool-shell/src/components/feedback/ts-feedback-dialog.component.ts
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { formatBytes } from '@acklet/shared';
import {
  FEEDBACK_EVIDENCE_LIMITS,
  FEEDBACK_LIMITS,
  FEEDBACK_PRIVACY_COPY,
  FEEDBACK_VARIANTS,
  FeedbackJourneyDraft,
  FeedbackLikedChoice,
  FeedbackStepId,
  FeedbackWrongChoice,
  createEmptyFeedbackDraft,
  deriveFeedbackSubmissionPayload,
  resolveFeedbackJourneySteps,
} from '../../config/feedback.config';
import { validateDropZoneFiles } from '../../directives/drop-zone.directive';
import { FeedbackContextService } from '../../services/feedback-context.service';
import { ToolAuthService } from '../../services/tool-auth.service';
import { ToolI18nService } from '../../services/tool-i18n.service';
import { TsIconComponent } from '../icon/ts-icon.component';
import { TsAckletLogoComponent } from '../icon/ts-acklet-logo.component';
import { TsToolTileComponent } from '../primitive/ts-tool-tile.component';

import { TranslocoPipe } from '@jsverse/transloco';
const EMAIL_CHECK_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const WRONG_CHOICE_OPTIONS: ReadonlyArray<{ value: FeedbackWrongChoice; labelKey: string }> = [
  { value: 'Slow', labelKey: 'shell.feedback.opt_slow' },
  { value: 'Confusing', labelKey: 'shell.feedback.opt_confusing' },
  { value: 'Bug', labelKey: 'shell.feedback.opt_bug' },
  { value: 'Missing feature', labelKey: 'shell.feedback.opt_missingFeature' },
  { value: 'Other', labelKey: 'shell.feedback.opt_other' },
];

const LIKED_CHOICE_OPTIONS: ReadonlyArray<{ value: FeedbackLikedChoice; labelKey: string }> = [
  { value: 'Fast & simple', labelKey: 'shell.feedback.opt_fastSimple' },
  { value: 'Clean design', labelKey: 'shell.feedback.opt_cleanDesign' },
  { value: 'Accurate results', labelKey: 'shell.feedback.opt_accurate' },
  { value: 'Privacy-first', labelKey: 'shell.feedback.opt_privacyFirst' },
];

const ENV_PRESET_OPTIONS: ReadonlyArray<{ value: string; labelKey: string }> = [
  { value: 'Chrome (Desktop)', labelKey: 'shell.feedback.env_chromeDesktop' },
  { value: 'Safari (Mac / iPhone)', labelKey: 'shell.feedback.env_safari' },
  { value: 'Firefox', labelKey: 'shell.feedback.env_firefox' },
  { value: 'Android Browser', labelKey: 'shell.feedback.env_mobileAndroid' },
  { value: 'Other browser / device', labelKey: 'shell.feedback.env_other' },
];

const TOPIC_KEY_BY_OPTION: Readonly<Record<string, string>> = {
  'Works well': 'shell.feedback.opt_worksWell',
  'Bug or error': 'shell.feedback.opt_bugOrError',
  'Feature request': 'shell.feedback.opt_featureRequest',
  'Unclear instructions': 'shell.feedback.opt_unclear',
  'Something works well': 'shell.feedback.opt_somethingWorksWell',
  'Something is not working': 'shell.feedback.opt_somethingNotWorking',
  'Suggestion for Acklet': 'shell.feedback.opt_suggestionAcklet',
  'Other': 'shell.feedback.opt_other',
};

interface SubmittedSummary {
  readonly rating: number | null;
  readonly topic: string;
  readonly answeredCount: number;
  readonly hasEvidence: boolean;
}

@Component({
  selector: 'ts-feedback-dialog',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    TsIconComponent,
    TsAckletLogoComponent,
    TsToolTileComponent, TranslocoPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (feedbackCtx.dialogOpen()) {
      <div
        class="ts-fb-backdrop"
        role="presentation"
        (click)="onCancel()"
      >
        <div
          #dialogCard
          class="ts-fb-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ts-fb-dialog-title"
          tabindex="-1"
          (click)="$event.stopPropagation()"
          (keydown)="onDialogKeydown($event)"
        >
          <!-- Header -->
          <div class="ts-fb-header">
            <div class="ts-fb-header-identity">
              @if (feedbackCtx.dialogScope() === 'tool' && feedbackCtx.toolId()) {
                <ts-tool-tile
                  [toolId]="feedbackCtx.toolId()!"
                  [icon]="feedbackCtx.toolIcon() || 'wrench'"
                  [category]="feedbackCtx.toolCategory() || 'Utilities'"
                  [size]="34"
                  variant="solid"
                />
                <div class="ts-fb-title-group">
                  <h2 id="ts-fb-dialog-title" class="ts-fb-title">
                    {{ toolDisplayName() }}
                  </h2>
                  <span class="ts-fb-subtitle">
                    {{ i18n.t('shell.feedback.toolFeedbackSubtitle') }}
                  </span>
                </div>
              } @else {
                <span class="ts-fb-brand-badge" aria-hidden="true">
                  <ts-acklet-logo [size]="28" />
                </span>
                <div class="ts-fb-title-group">
                  <h2 id="ts-fb-dialog-title" class="ts-fb-title">
                    {{ i18n.t('shell.drawer.feedbackTitle') }}
                  </h2>
                  <span class="ts-fb-subtitle">
                    {{ i18n.t('shell.feedback.platformFeedbackSubtitle') }}
                  </span>
                </div>
              }
            </div>

            <button
              type="button"
              class="ts-fb-close-btn"
              [attr.aria-label]="i18n.t('shell.feedback.close')"
              (click)="onCancel()"
            >
              <ts-icon name="x" [size]="17" />
            </button>
          </div>

          @if (submittedSummary(); as summary) {
            <!-- Final Thank You + Sent Summary -->
            <div class="ts-fb-success-panel" role="status" aria-live="polite">
              <div class="ts-fb-success-icon" aria-hidden="true">
                <ts-icon name="check" [size]="24" />
              </div>
              <h3 class="ts-fb-success-title">{{ i18n.t('shell.feedback.thankYouTitle') }}</h3>
              <p class="ts-fb-success-body">{{ i18n.t('shell.feedback.thankYouBody') }}</p>

              <dl class="ts-fb-summary-grid">
                <div class="ts-fb-summary-item">
                  <dt>{{ i18n.t('shell.feedback.summaryRating') }}</dt>
                  <dd>{{ summary.rating ? (summary.rating + ' / 5') : i18n.t('shell.feedback.noValue') }}</dd>
                </div>
                <div class="ts-fb-summary-item">
                  <dt>{{ i18n.t('shell.feedback.summaryFocus') }}</dt>
                  <dd>{{ translateTopicLabel(summary.topic) }}</dd>
                </div>
                <div class="ts-fb-summary-item">
                  <dt>{{ i18n.t('shell.feedback.summaryQuestionsAnswered') }}</dt>
                  <dd>{{ i18n.formatNumber(summary.answeredCount) }}</dd>
                </div>
                <div class="ts-fb-summary-item">
                  <dt>{{ i18n.t('shell.feedback.summaryEvidence') }}</dt>
                  <dd>{{ summary.hasEvidence ? i18n.t('shell.feedback.yesValue') : i18n.t('shell.feedback.noValue') }}</dd>
                </div>
              </dl>

              <button
                #successCloseBtn
                type="button"
                class="ts-fb-btn ts-fb-btn-primary"
                (click)="onCancel()"
              >
                {{ i18n.t('shell.feedback.close') }}
              </button>
            </div>
          } @else {
            <!-- Progress + Estimated time + Draft Resume notice -->
            <div class="ts-fb-journey-meta">
              <div class="ts-fb-progress-row">
                <span class="ts-fb-progress-text">{{ progressLabel() }}</span>
              </div>
              <div class="ts-fb-progress-track" aria-hidden="true">
                <div class="ts-fb-progress-fill" [style.width.%]="progressPercent()"></div>
              </div>

              @if (resumedFromDraft()) {
                <div class="ts-fb-resume-bar">
                  <span>{{ i18n.t('shell.feedback.resumedNote') }}</span>
                  <button type="button" class="ts-fb-link-btn" (click)="resetDraft()">
                    {{ i18n.t('shell.feedback.startFresh') }}
                  </button>
                </div>
              }
            </div>

            @if (feedbackCtx.attachedErrorCode(); as errCode) {
              <div class="ts-fb-error-context" role="note">
                <ts-icon name="alert-circle" [size]="14" />
                <code class="ts-fb-error-chip" dir="ltr">{{ errCode }}</code>
              </div>
            }

            <!-- Single-Question Stage (one question per screen) -->
            <form class="ts-fb-stage" (ngSubmit)="onPrimaryStepAction()" novalidate>
              @switch (activeStepId()) {
                @case ('q_rating') {
                  <div class="ts-fb-question-block">
                    <h3 class="ts-fb-question-title">{{ i18n.t('shell.feedback.q_rating') }}</h3>
                    <p class="ts-fb-question-hint">{{ i18n.t('shell.feedback.q_ratingHint') }}</p>

                    <div class="ts-fb-stars" role="radiogroup" [attr.aria-label]="i18n.t('shell.feedback.q_rating')">
                      @for (star of starValues; track star) {
                        <button
                          type="button"
                          role="radio"
                          class="ts-fb-star-btn"
                          [class.is-filled]="(hoveredStar() ?? draft().rating ?? 0) >= star"
                          [attr.aria-checked]="draft().rating === star"
                          [attr.aria-label]="i18n.t('shell.feedback.starsLabel', { count: star })"
                          (pointerenter)="hoveredStar.set(star)"
                          (pointerleave)="hoveredStar.set(null)"
                          (click)="selectRating(star)"
                        >
                          <ts-icon name="star" [size]="24" />
                        </button>
                      }
                    </div>
                  </div>
                }

                @case ('q_wrong') {
                  <div class="ts-fb-question-block">
                    <h3 class="ts-fb-question-title">{{ i18n.t('shell.feedback.q_wrong') }}</h3>
                    <div class="ts-fb-choice-grid" role="radiogroup" [attr.aria-label]="i18n.t('shell.feedback.q_wrong')">
                      @for (opt of wrongOptions; track opt.value) {
                        <button
                          type="button"
                          role="radio"
                          class="ts-fb-choice-chip"
                          [class.is-selected]="draft().wrongOption === opt.value"
                          [attr.aria-checked]="draft().wrongOption === opt.value"
                          (click)="selectWrongOption(opt.value)"
                        >
                          {{ i18n.t(opt.labelKey) }}
                        </button>
                      }
                    </div>
                  </div>
                }

                @case ('q_liked') {
                  <div class="ts-fb-question-block">
                    <h3 class="ts-fb-question-title">{{ i18n.t('shell.feedback.q_liked') }}</h3>
                    <div class="ts-fb-choice-grid" role="radiogroup" [attr.aria-label]="i18n.t('shell.feedback.q_liked')">
                      @for (opt of likedOptions; track opt.value) {
                        <button
                          type="button"
                          role="radio"
                          class="ts-fb-choice-chip"
                          [class.is-selected]="draft().likedOption === opt.value"
                          [attr.aria-checked]="draft().likedOption === opt.value"
                          (click)="selectLikedOption(opt.value)"
                        >
                          {{ i18n.t(opt.labelKey) }}
                        </button>
                      }
                    </div>
                  </div>
                }

                @case ('q_topic') {
                  <div class="ts-fb-question-block">
                    <h3 class="ts-fb-question-title">{{ i18n.t('shell.feedback.q_topic') }}</h3>
                    <div class="ts-fb-choice-grid" role="radiogroup" [attr.aria-label]="i18n.t('shell.feedback.q_topic')">
                      @for (opt of variantConfig().typeOptions; track opt) {
                        <button
                          type="button"
                          role="radio"
                          class="ts-fb-choice-chip"
                          [class.is-selected]="draft().selectedType === opt"
                          [attr.aria-checked]="draft().selectedType === opt"
                          (click)="selectTopicOption(opt)"
                        >
                          {{ translateTopicLabel(opt) }}
                        </button>
                      }
                    </div>
                  </div>
                }

                @case ('q_bug_action') {
                  <div class="ts-fb-question-block">
                    <div class="ts-fb-label-row">
                      <label for="ts-fb-step-textarea" class="ts-fb-question-title">
                        {{ i18n.t('shell.feedback.q_bug_action') }}
                      </label>
                      <span class="ts-fb-counter">
                        {{ i18n.t('shell.feedback.charsCount', { count: draft().bugAction.length, max: maxMessageLength }) }}
                      </span>
                    </div>
                    <textarea
                      #stepTextInput
                      id="ts-fb-step-textarea"
                      name="bugAction"
                      rows="4"
                      [maxlength]="maxMessageLength"
                      [placeholder]="i18n.t('shell.feedback.q_bug_actionPlaceholder')"
                      [ngModel]="draft().bugAction"
                      (ngModelChange)="updateDraftField('bugAction', $event)"
                      class="ts-fb-textarea"
                    ></textarea>
                  </div>
                }

                @case ('q_bug_env') {
                  <div class="ts-fb-question-block">
                    <h3 class="ts-fb-question-title">{{ i18n.t('shell.feedback.q_bug_env') }}</h3>
                    <div class="ts-fb-choice-grid" role="radiogroup" [attr.aria-label]="i18n.t('shell.feedback.q_bug_env')">
                      @for (opt of envPresets; track opt.value) {
                        <button
                          type="button"
                          role="radio"
                          class="ts-fb-choice-chip"
                          [class.is-selected]="draft().bugEnv === opt.value"
                          [attr.aria-checked]="draft().bugEnv === opt.value"
                          (click)="selectBugEnv(opt.value)"
                        >
                          {{ i18n.t(opt.labelKey) }}
                        </button>
                      }
                    </div>
                  </div>
                }

                @case ('q_feature_idea') {
                  <div class="ts-fb-question-block">
                    <div class="ts-fb-label-row">
                      <label for="ts-fb-step-textarea" class="ts-fb-question-title">
                        {{ i18n.t('shell.feedback.q_feature_idea') }}
                      </label>
                      <span class="ts-fb-counter">
                        {{ i18n.t('shell.feedback.charsCount', { count: draft().featureIdea.length, max: maxMessageLength }) }}
                      </span>
                    </div>
                    <textarea
                      #stepTextInput
                      id="ts-fb-step-textarea"
                      name="featureIdea"
                      rows="4"
                      [maxlength]="maxMessageLength"
                      [placeholder]="i18n.t('shell.feedback.q_feature_ideaPlaceholder')"
                      [ngModel]="draft().featureIdea"
                      (ngModelChange)="updateDraftField('featureIdea', $event)"
                      class="ts-fb-textarea"
                    ></textarea>
                  </div>
                }

                @case ('q_details') {
                  <div class="ts-fb-question-block">
                    <div class="ts-fb-label-row">
                      <label for="ts-fb-step-textarea" class="ts-fb-question-title">
                        {{ i18n.t('shell.feedback.q_details') }}
                      </label>
                      <span class="ts-fb-counter">
                        {{ i18n.t('shell.feedback.charsCount', { count: draft().details.length, max: maxMessageLength }) }}
                      </span>
                    </div>
                    <textarea
                      #stepTextInput
                      id="ts-fb-step-textarea"
                      name="details"
                      rows="4"
                      [maxlength]="maxMessageLength"
                      [placeholder]="detailsPlaceholder()"
                      [ngModel]="draft().details"
                      (ngModelChange)="updateDraftField('details', $event)"
                      class="ts-fb-textarea"
                    ></textarea>
                  </div>
                }

                @case ('q_evidence') {
                  <div class="ts-fb-question-block">
                    <h3 class="ts-fb-question-title">{{ i18n.t('shell.feedback.q_evidence') }}</h3>

                    <input
                      #evidenceInput
                      type="file"
                      [attr.accept]="evidenceAccept"
                      class="ts-fb-sr-input"
                      (change)="onEvidenceFilePicked($event)"
                    />

                    <div class="ts-fb-evidence-box">
                      @if (!pendingEvidenceFile() && !draft().evidenceId) {
                        <button
                          type="button"
                          class="ts-fb-evidence-pick-btn"
                          (click)="evidenceInput.click()"
                        >
                          <ts-icon name="upload" [size]="16" />
                          <span>{{ i18n.t('shell.feedback.chooseFile') }}</span>
                        </button>
                      } @else if (pendingEvidenceFile(); as pending) {
                        <div class="ts-fb-evidence-file-row">
                          <div class="ts-fb-evidence-meta">
                            <span class="ts-fb-evidence-name" dir="ltr">{{ pending.name }}</span>
                            <span class="ts-fb-evidence-size" dir="ltr">{{ formatFileSize(pending.size) }}</span>
                          </div>
                          <button
                            type="button"
                            class="ts-fb-link-btn"
                            [disabled]="uploadingEvidence()"
                            (click)="clearEvidence()"
                          >
                            {{ i18n.t('shell.feedback.removeFile') }}
                          </button>
                        </div>

                        <p class="ts-fb-question-hint">{{ i18n.t('shell.feedback.evidencePending') }}</p>

                        <button
                          type="button"
                          class="ts-fb-btn ts-fb-btn-secondary ts-fb-upload-confirm-btn"
                          [disabled]="uploadingEvidence()"
                          (click)="uploadSelectedEvidence()"
                        >
                          <ts-icon name="upload" [size]="15" />
                          <span>
                            {{ uploadingEvidence() ? i18n.t('shell.feedback.uploadingFile') : i18n.t('shell.feedback.uploadFile') }}
                          </span>
                        </button>
                      } @else if (draft().evidenceId) {
                        <div class="ts-fb-evidence-file-row">
                          <div class="ts-fb-evidence-meta">
                            <span class="ts-fb-evidence-name" dir="ltr">{{ draft().evidenceName }}</span>
                            @if (draft().evidenceSizeBytes; as bytes) {
                              <span class="ts-fb-evidence-size" dir="ltr">{{ formatFileSize(bytes) }}</span>
                            }
                          </div>
                          <button type="button" class="ts-fb-link-btn" (click)="clearEvidence()">
                            {{ i18n.t('shell.feedback.removeFile') }}
                          </button>
                        </div>
                        <p class="ts-fb-evidence-ok">
                          <ts-icon name="check" [size]="14" />
                          <span>{{ i18n.t('shell.feedback.evidenceUploaded') }}</span>
                        </p>
                      }
                    </div>
                  </div>
                }

                @case ('q_email') {
                  <div class="ts-fb-question-block">
                    <label for="ts-fb-email" class="ts-fb-question-title">
                      {{ i18n.t('shell.feedback.q_email') }}
                    </label>
                    <input
                      #stepTextInput
                      id="ts-fb-email"
                      name="feedbackEmail"
                      type="email"
                      autocomplete="email"
                      [placeholder]="i18n.t('shell.feedback.emailPlaceholder')"
                      [ngModel]="draft().email"
                      (ngModelChange)="updateDraftField('email', $event)"
                      class="ts-fb-input"
                      aria-describedby="ts-fb-email-helper"
                    />
                    <p id="ts-fb-email-helper" class="ts-fb-helper">
                      {{ i18n.t('shell.feedback.emailHelper') }}
                    </p>
                    <p class="ts-fb-privacy-line">
                      {{ i18n.t('shell.feedback.anonymousNote') }}
                      {{ i18n.t('shell.feedback.privacyNotice') }}
                    </p>
                  </div>
                }

                @case ('q_review') {
                  <div class="ts-fb-question-block">
                    <h3 class="ts-fb-question-title">{{ i18n.t('shell.feedback.q_review') }}</h3>

                    <div class="ts-fb-review-list">
                      @for (item of reviewRows(); track item.stepId) {
                        <div class="ts-fb-review-row">
                          <div class="ts-fb-review-meta">
                            <span class="ts-fb-review-label">{{ item.label }}</span>
                            <span class="ts-fb-review-val">{{ item.value }}</span>
                          </div>
                          <button
                            type="button"
                            class="ts-fb-link-btn"
                            (click)="jumpToStep(item.stepId)"
                          >
                            {{ i18n.t('shell.feedback.edit') }}
                          </button>
                        </div>
                      } @empty {
                        <p class="ts-fb-question-hint">{{ i18n.t('shell.feedback.q_reviewEmpty') }}</p>
                      }
                    </div>

                    <p class="ts-fb-privacy-line">
                      {{ i18n.t('shell.feedback.anonymousNote') }}
                    </p>
                  </div>
                }
              }

              @if (microMessage(); as micro) {
                <p class="ts-fb-micro-note" role="status" aria-live="polite">{{ micro }}</p>
              }

              @if (validationError()) {
                <div class="ts-fb-alert" role="alert">
                  <ts-icon name="alert-triangle" [size]="15" />
                  <span>{{ validationError() }}</span>
                </div>
              }

              @if (submitError()) {
                <div class="ts-fb-alert" role="alert">
                  <ts-icon name="alert-triangle" [size]="15" />
                  <span>{{ submitError() }}</span>
                  @if (submitRequiresAuth()) {
                    <button
                      type="button"
                      class="ts-fb-link-btn"
                      (click)="toolAuth.signIn('google')"
                    >
                      {{ i18n.t('shell.feedback.signInCta') }}
                    </button>
                  }
                </div>
              }

              <!-- Footer Navigation: Back / Skip / Next or Submit -->
              <div class="ts-fb-footer">
                <div class="ts-fb-footer-left">
                  @if (canGoBack()) {
                    <button
                      type="button"
                      class="ts-fb-btn ts-fb-btn-secondary"
                      [disabled]="submitting() || uploadingEvidence()"
                      (click)="goBack()"
                    >
                      {{ i18n.t('shell.feedback.back') }}
                    </button>
                  } @else {
                    <button
                      type="button"
                      class="ts-fb-btn ts-fb-btn-secondary"
                      [disabled]="submitting()"
                      (click)="onCancel()"
                    >
                      {{ i18n.t('shell.feedback.cancel') }}
                    </button>
                  }
                </div>

                <div class="ts-fb-footer-right">
                  @if (canSkipCurrentStep()) {
                    <button
                      type="button"
                      class="ts-fb-btn ts-fb-btn-ghost"
                      [disabled]="submitting() || uploadingEvidence()"
                      (click)="skipCurrentStep()"
                    >
                      {{ i18n.t('shell.feedback.skip') }}
                    </button>
                  }

                  @if (isReviewStep()) {
                    <button
                      type="submit"
                      class="ts-fb-btn ts-fb-btn-primary"
                      [disabled]="submitting()"
                    >
                      @if (submitError()) {
                        {{ submitting() ? i18n.t('shell.feedback.submitting') : i18n.t('shell.feedback.retry') }}
                      } @else {
                        {{ submitting() ? i18n.t('shell.feedback.submitting') : i18n.t('shell.feedback.submit') }}
                      }
                    </button>
                  } @else {
                    <button
                      type="submit"
                      class="ts-fb-btn ts-fb-btn-primary"
                      [disabled]="uploadingEvidence()"
                    >
                      {{ i18n.t('shell.feedback.continue') }}
                    </button>
                  }
                </div>
              </div>
            </form>
          }
        </div>
      </div>
    }
  `,
  styles: [`
    .ts-fb-backdrop {
      position: fixed;
      inset: 0;
      z-index: 240;
      background: rgba(15, 23, 42, 0.52);
      backdrop-filter: blur(4px);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 16px;
      animation: tsFbBackdropIn 180ms ease-out;
    }

    .ts-fb-dialog {
      width: min(500px, 100%);
      max-height: min(92vh, 690px);
      overflow-y: auto;
      overflow-x: hidden;
      border-radius: 18px;
      background: var(--ts-surface, #ffffff);
      border: 1px solid var(--ts-border, rgba(15, 23, 42, 0.12));
      box-shadow: 0 24px 64px -16px rgba(15, 23, 42, 0.35);
      padding: 20px;
      color: var(--ts-text, #0f172a);
      outline: none;
      animation: tsFbDialogIn 200ms cubic-bezier(0.22, 1, 0.36, 1);
      box-sizing: border-box;
    }

    :host-context([data-theme="dark"]) .ts-fb-dialog {
      background: var(--ts-surface, #111827);
      border-color: rgba(255, 255, 255, 0.12);
      color: #f8fafc;
    }

    .ts-fb-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 12px;
    }

    .ts-fb-header-identity {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }

    .ts-fb-brand-badge {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 34px;
      height: 34px;
      border-radius: 9px;
      background: color-mix(in srgb, #2563EB 10%, transparent);
      flex-shrink: 0;
    }

    .ts-fb-title-group {
      min-width: 0;
      display: flex;
      flex-direction: column;
    }

    .ts-fb-title {
      margin: 0;
      font-size: 16px;
      font-weight: 700;
      line-height: 1.25;
      color: inherit;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .ts-fb-subtitle {
      font-size: 12px;
      color: var(--ts-text-muted, #475569);
    }

    :host-context([data-theme="dark"]) .ts-fb-subtitle {
      color: #94a3b8;
    }

    .ts-fb-close-btn {
      width: 36px;
      height: 36px;
      border-radius: 9px;
      border: none !important;
      outline: none !important;
      background: transparent;
      color: var(--ts-text-muted, #64748b);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      flex-shrink: 0;
      transition: background-color 140ms ease, color 140ms ease;
    }

    .ts-fb-close-btn:hover,
    .ts-fb-close-btn:focus-visible {
      background: var(--ts-surface-hover, rgba(15, 23, 42, 0.06));
      color: var(--ts-text, #0f172a);
      border: none !important;
      outline: none !important;
    }

    .ts-fb-journey-meta {
      display: flex;
      flex-direction: column;
      gap: 6px;
      margin-bottom: 14px;
    }

    .ts-fb-progress-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 12px;
    }

    .ts-fb-progress-text {
      font-weight: 600;
      color: #2563EB;
    }

    :host-context([data-theme="dark"]) .ts-fb-progress-text {
      color: #93C5FD;
    }

    .ts-fb-progress-track {
      height: 4px;
      border-radius: 999px;
      background: rgba(148, 163, 184, 0.24);
      overflow: hidden;
    }

    .ts-fb-progress-fill {
      height: 100%;
      border-radius: 999px;
      background: #2563EB;
      transition: width 220ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    .ts-fb-resume-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 6px 10px;
      border-radius: 9px;
      background: color-mix(in srgb, #2563EB 8%, transparent);
      font-size: 12px;
      color: var(--ts-text-muted, #475569);
    }

    .ts-fb-link-btn {
      border: none;
      background: transparent;
      color: #2563EB;
      font-family: inherit;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      padding: 4px 6px;
      border-radius: 6px;
      text-decoration: underline;
    }

    :host-context([data-theme="dark"]) .ts-fb-link-btn {
      color: #93C5FD;
    }

    .ts-fb-error-context {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 5px 9px;
      border-radius: 8px;
      background: color-mix(in srgb, #F59E0B 12%, transparent);
      border: 1px solid color-mix(in srgb, #F59E0B 35%, transparent);
      color: #B45309;
      margin-bottom: 10px;
    }

    :host-context([data-theme="dark"]) .ts-fb-error-context {
      color: #FCD34D;
    }

    .ts-fb-error-chip {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 11.5px;
      font-weight: 600;
    }

    .ts-fb-stage {
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .ts-fb-question-block {
      display: flex;
      flex-direction: column;
      gap: 10px;
      min-height: 152px;
      padding: 6px 0;
    }

    .ts-fb-question-title {
      margin: 0;
      font-size: 17px;
      font-weight: 700;
      line-height: 1.35;
      color: inherit;
    }

    .ts-fb-question-hint {
      margin: 0;
      font-size: 13px;
      line-height: 1.45;
      color: var(--ts-text-muted, #475569);
    }

    :host-context([data-theme="dark"]) .ts-fb-question-hint {
      color: #94a3b8;
    }

    .ts-fb-stars {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      padding: 16px 0 8px;
    }

    .ts-fb-star-btn {
      width: 50px;
      height: 50px;
      border-radius: 12px;
      border: 1px solid var(--ts-border, rgba(15, 23, 42, 0.14));
      background: var(--ts-surface-inset, rgba(15, 23, 42, 0.03));
      color: var(--ts-text-muted, #94a3b8);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: transform 140ms ease, color 140ms ease, background-color 140ms ease, border-color 140ms ease;
    }

    .ts-fb-star-btn:hover {
      transform: translateY(-2px);
      border-color: #F59E0B;
    }

    .ts-fb-star-btn.is-filled {
      color: #F59E0B;
      background: color-mix(in srgb, #F59E0B 14%, transparent);
      border-color: #F59E0B;
    }

    .ts-fb-star-btn:focus-visible {
      outline: 2px solid #2563EB;
      outline-offset: 2px;
    }

    .ts-fb-choice-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
    }

    .ts-fb-choice-chip {
      min-height: 46px;
      padding: 10px 12px;
      border-radius: 11px;
      border: 1px solid var(--ts-border, rgba(15, 23, 42, 0.14));
      background: var(--ts-surface-inset, rgba(15, 23, 42, 0.03));
      color: var(--ts-text, #0f172a);
      font-family: inherit;
      font-size: 13.5px;
      font-weight: 500;
      text-align: start;
      cursor: pointer;
      transition: border-color 140ms ease, background-color 140ms ease, color 140ms ease;
    }

    :host-context([data-theme="dark"]) .ts-fb-choice-chip {
      color: #f1f5f9;
      border-color: rgba(255, 255, 255, 0.14);
      background: rgba(255, 255, 255, 0.04);
    }

    .ts-fb-choice-chip:hover {
      border-color: color-mix(in srgb, #2563EB 60%, transparent);
      background: color-mix(in srgb, #2563EB 8%, transparent);
    }

    .ts-fb-choice-chip.is-selected {
      border-color: #2563EB;
      background: color-mix(in srgb, #2563EB 14%, transparent);
      color: #1D4ED8;
      font-weight: 600;
    }

    :host-context([data-theme="dark"]) .ts-fb-choice-chip.is-selected {
      color: #93C5FD;
    }

    .ts-fb-label-row {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px;
    }

    .ts-fb-counter {
      font-size: 12px;
      font-variant-numeric: tabular-nums;
      color: var(--ts-text-muted, #64748b);
      flex-shrink: 0;
    }

    .ts-fb-textarea,
    .ts-fb-input {
      width: 100%;
      box-sizing: border-box;
      border-radius: 10px;
      border: 1px solid var(--ts-border, rgba(15, 23, 42, 0.18));
      background: var(--ts-surface-inset, rgba(15, 23, 42, 0.03));
      color: var(--ts-text, #0f172a);
      font-family: inherit;
      font-size: 14px;
      line-height: 1.45;
      padding: 10px 12px;
    }

    :host-context([data-theme="dark"]) .ts-fb-textarea,
    :host-context([data-theme="dark"]) .ts-fb-input {
      background: rgba(255, 255, 255, 0.04);
      color: #f8fafc;
      border-color: rgba(255, 255, 255, 0.16);
    }

    .ts-fb-textarea:focus,
    .ts-fb-input:focus {
      outline: none;
      border-color: #2563EB;
      box-shadow: 0 0 0 3px color-mix(in srgb, #2563EB 18%, transparent);
    }

    .ts-fb-sr-input {
      position: absolute;
      width: 1px;
      height: 1px;
      opacity: 0;
      pointer-events: none;
    }

    .ts-fb-evidence-box {
      padding: 14px;
      border-radius: 12px;
      border: 1px dashed var(--ts-border, rgba(15, 23, 42, 0.24));
      background: var(--ts-surface-inset, rgba(15, 23, 42, 0.02));
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .ts-fb-evidence-pick-btn {
      min-height: 44px;
      border-radius: 10px;
      border: 1px solid var(--ts-border, rgba(15, 23, 42, 0.16));
      background: var(--ts-surface, #fff);
      color: var(--ts-text, #0f172a);
      font-family: inherit;
      font-size: 13.5px;
      font-weight: 600;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      cursor: pointer;
    }

    :host-context([data-theme="dark"]) .ts-fb-evidence-pick-btn {
      background: rgba(255, 255, 255, 0.05);
      color: #f1f5f9;
      border-color: rgba(255, 255, 255, 0.16);
    }

    .ts-fb-evidence-file-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }

    .ts-fb-evidence-meta {
      min-width: 0;
      display: flex;
      flex-direction: column;
    }

    .ts-fb-evidence-name {
      font-size: 13px;
      font-weight: 600;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .ts-fb-evidence-size {
      font-size: 11.5px;
      color: var(--ts-text-muted, #64748b);
    }

    .ts-fb-upload-confirm-btn {
      align-self: flex-start;
    }

    .ts-fb-evidence-ok {
      margin: 0;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 12.5px;
      font-weight: 600;
      color: #059669;
    }

    :host-context([data-theme="dark"]) .ts-fb-evidence-ok {
      color: #6EE7B7;
    }

    .ts-fb-helper,
    .ts-fb-privacy-line {
      margin: 0;
      font-size: 12px;
      line-height: 1.45;
      color: var(--ts-text-muted, #475569);
    }

    :host-context([data-theme="dark"]) .ts-fb-helper,
    :host-context([data-theme="dark"]) .ts-fb-privacy-line {
      color: #94a3b8;
    }

    .ts-fb-review-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .ts-fb-review-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 9px 11px;
      border-radius: 10px;
      background: var(--ts-surface-inset, rgba(15, 23, 42, 0.03));
      border: 1px solid var(--ts-border, rgba(15, 23, 42, 0.1));
    }

    .ts-fb-review-meta {
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .ts-fb-review-label {
      font-size: 11.5px;
      color: var(--ts-text-muted, #64748b);
    }

    .ts-fb-review-val {
      font-size: 13px;
      font-weight: 600;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .ts-fb-micro-note {
      margin: 0;
      font-size: 12.5px;
      font-weight: 500;
      color: #2563EB;
    }

    :host-context([data-theme="dark"]) .ts-fb-micro-note {
      color: #93C5FD;
    }

    .ts-fb-alert {
      display: flex;
      align-items: flex-start;
      gap: 8px;
      padding: 10px 12px;
      border-radius: 10px;
      background: color-mix(in srgb, #DC2626 11%, transparent);
      border: 1px solid color-mix(in srgb, #DC2626 30%, transparent);
      color: #991B1B;
      font-size: 13px;
      line-height: 1.4;
    }

    :host-context([data-theme="dark"]) .ts-fb-alert {
      color: #FCA5A5;
    }

    .ts-fb-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-top: 2px;
    }

    .ts-fb-footer-left,
    .ts-fb-footer-right {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .ts-fb-btn {
      min-height: 44px;
      padding: 0 16px;
      border-radius: 10px;
      font-family: inherit;
      font-size: 13.5px;
      font-weight: 600;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      transition: background-color 140ms ease, opacity 140ms ease;
    }

    .ts-fb-btn:disabled {
      opacity: 0.6;
      cursor: not-allowed;
    }

    .ts-fb-btn-primary {
      border: none;
      background: #2563EB;
      color: #ffffff;
    }

    .ts-fb-btn-primary:hover:not(:disabled) {
      background: #1D4ED8;
    }

    .ts-fb-btn-secondary {
      border: 1px solid var(--ts-border, rgba(15, 23, 42, 0.16));
      background: transparent;
      color: inherit;
    }

    .ts-fb-btn-ghost {
      border: none;
      background: transparent;
      color: var(--ts-text-muted, #64748b);
    }

    .ts-fb-btn:focus-visible {
      outline: 2px solid #2563EB;
      outline-offset: 2px;
    }

    .ts-fb-success-panel {
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      padding: 12px 4px 6px;
      gap: 10px;
    }

    .ts-fb-success-icon {
      width: 48px;
      height: 48px;
      border-radius: 999px;
      background: color-mix(in srgb, #10B981 16%, transparent);
      color: #059669;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }

    .ts-fb-success-title {
      margin: 0;
      font-size: 17px;
      font-weight: 700;
    }

    .ts-fb-success-body {
      margin: 0;
      font-size: 13.5px;
      color: var(--ts-text-muted, #475569);
    }

    .ts-fb-summary-grid {
      width: 100%;
      margin: 6px 0 8px;
      padding: 12px;
      border-radius: 12px;
      background: var(--ts-surface-inset, rgba(15, 23, 42, 0.03));
      border: 1px solid var(--ts-border, rgba(15, 23, 42, 0.1));
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
      text-align: start;
    }

    .ts-fb-summary-item dt {
      font-size: 11px;
      color: var(--ts-text-muted, #64748b);
    }

    .ts-fb-summary-item dd {
      margin: 2px 0 0;
      font-size: 13px;
      font-weight: 600;
    }

    @media (max-width: 600px) {
      .ts-fb-backdrop {
        align-items: flex-end;
        padding: 0;
      }

      .ts-fb-dialog {
        width: 100%;
        max-height: 90dvh;
        border-radius: 20px 20px 0 0;
        padding: 18px 16px calc(18px + env(safe-area-inset-bottom, 0px));
        animation: tsFbSheetIn 220ms cubic-bezier(0.22, 1, 0.36, 1);
      }

      .ts-fb-choice-grid {
        grid-template-columns: 1fr;
      }

      .ts-fb-star-btn {
        width: 48px;
        height: 48px;
      }
    }

    @keyframes tsFbBackdropIn {
      from { opacity: 0; }
      to { opacity: 1; }
    }

    @keyframes tsFbDialogIn {
      from { opacity: 0; transform: translateY(8px) scale(0.98); }
      to { opacity: 1; transform: translateY(0) scale(1); }
    }

    @keyframes tsFbSheetIn {
      from { opacity: 0; transform: translateY(20px); }
      to { opacity: 1; transform: translateY(0); }
    }

    @media (prefers-reduced-motion: reduce) {
      .ts-fb-backdrop,
      .ts-fb-dialog,
      .ts-fb-progress-fill,
      .ts-fb-star-btn,
      .ts-fb-choice-chip,
      .ts-fb-close-btn,
      .ts-fb-btn {
        animation: none !important;
        transition: none !important;
      }
    }
  `],
})
export class TsFeedbackDialogComponent {
  readonly feedbackCtx = inject(FeedbackContextService);
  readonly toolAuth = inject(ToolAuthService);
  readonly i18n = inject(ToolI18nService);

  readonly dialogCard = viewChild<ElementRef<HTMLElement>>('dialogCard');
  readonly stepTextInput = viewChild<ElementRef<HTMLElement>>('stepTextInput');
  readonly successCloseBtn = viewChild<ElementRef<HTMLButtonElement>>('successCloseBtn');

  readonly maxMessageLength = FEEDBACK_LIMITS.maxMessageLength;
  readonly privacyNoticeText = FEEDBACK_PRIVACY_COPY.noticeText;
  readonly starValues = [1, 2, 3, 4, 5] as const;
  readonly wrongOptions = WRONG_CHOICE_OPTIONS;
  readonly likedOptions = LIKED_CHOICE_OPTIONS;
  readonly envPresets = ENV_PRESET_OPTIONS;
  readonly evidenceAccept = FEEDBACK_EVIDENCE_LIMITS.acceptAttr;

  readonly draft = signal<FeedbackJourneyDraft>(createEmptyFeedbackDraft('tool', null));
  readonly hoveredStar = signal<number | null>(null);
  readonly pendingEvidenceFile = signal<File | null>(null);
  readonly uploadingEvidence = signal<boolean>(false);
  readonly resumedFromDraft = signal<boolean>(false);
  readonly microMessage = signal<string | null>(null);
  readonly validationError = signal<string | null>(null);
  readonly submitError = signal<string | null>(null);
  readonly submitRequiresAuth = signal<boolean>(false);
  readonly submitting = signal<boolean>(false);
  readonly submittedSummary = signal<SubmittedSummary | null>(null);

  readonly variantConfig = computed(() =>
    this.feedbackCtx.dialogScope() === 'tool' ? FEEDBACK_VARIANTS.tool : FEEDBACK_VARIANTS.app
  );

  readonly toolDisplayName = computed(() => {
    const id = this.feedbackCtx.toolId();
    if (id === 'temp-email') {
      return this.i18n.t('tempEmail.manifest.name');
    }
    return this.feedbackCtx.toolName() || this.variantConfig().headerTitleFallback;
  });

  readonly steps = computed<readonly FeedbackStepId[]>(() =>
    resolveFeedbackJourneySteps(this.draft(), this.feedbackCtx.dialogScope())
  );

  readonly activeStepId = computed<FeedbackStepId>(() => {
    const all = this.steps();
    const cur = this.draft().currentStepId;
    return all.includes(cur) ? cur : all[0];
  });

  readonly activeStepIndex = computed(() =>
    Math.max(0, this.steps().indexOf(this.activeStepId()))
  );

  readonly totalQuestionCount = computed(() => Math.max(1, this.steps().length - 1));

  readonly isReviewStep = computed(() => this.activeStepId() === 'q_review');

  readonly canGoBack = computed(() => this.activeStepIndex() > 0);

  readonly canSkipCurrentStep = computed(() => !this.isReviewStep());

  readonly progressLabel = computed(() => {
    if (this.isReviewStep()) {
      return this.i18n.t('shell.feedback.reviewProgress');
    }
    return this.i18n.t('shell.feedback.stepProgress', {
      current: Math.min(this.activeStepIndex() + 1, this.totalQuestionCount()),
      total: this.totalQuestionCount(),
    });
  });

  readonly progressPercent = computed(() => {
    const total = this.steps().length;
    if (total <= 1) return 100;
    return Math.round(((this.activeStepIndex() + 1) / total) * 100);
  });

  readonly detailsPlaceholder = computed(() =>
    this.feedbackCtx.dialogScope() === 'tool'
      ? this.i18n.t('shell.feedback.q_detailsPlaceholderTool')
      : this.i18n.t('shell.feedback.q_detailsPlaceholderApp')
  );

  readonly reviewRows = computed<Array<{ stepId: FeedbackStepId; label: string; value: string }>>(() => {
    const d = this.draft();
    const rows: Array<{ stepId: FeedbackStepId; label: string; value: string }> = [];
    if (d.rating !== null) {
      rows.push({
        stepId: 'q_rating',
        label: this.i18n.t('shell.feedback.q_rating'),
        value: this.i18n.t('shell.feedback.starsLabel', { count: d.rating }),
      });
    }
    if (d.wrongOption) {
      rows.push({
        stepId: 'q_wrong',
        label: this.i18n.t('shell.feedback.q_wrong'),
        value: this.translateWrongLabel(d.wrongOption),
      });
    }
    if (d.likedOption) {
      rows.push({
        stepId: 'q_liked',
        label: this.i18n.t('shell.feedback.q_liked'),
        value: this.translateLikedLabel(d.likedOption),
      });
    }
    if (d.selectedType && !d.wrongOption && !d.likedOption) {
      rows.push({
        stepId: 'q_topic',
        label: this.i18n.t('shell.feedback.q_topic'),
        value: this.translateTopicLabel(d.selectedType),
      });
    }
    if (d.bugAction.trim()) {
      rows.push({
        stepId: 'q_bug_action',
        label: this.i18n.t('shell.feedback.q_bug_action'),
        value: d.bugAction.trim(),
      });
    }
    if (d.bugEnv.trim()) {
      rows.push({
        stepId: 'q_bug_env',
        label: this.i18n.t('shell.feedback.q_bug_env'),
        value: d.bugEnv.trim(),
      });
    }
    if (d.featureIdea.trim()) {
      rows.push({
        stepId: 'q_feature_idea',
        label: this.i18n.t('shell.feedback.q_feature_idea'),
        value: d.featureIdea.trim(),
      });
    }
    if (d.details.trim()) {
      rows.push({
        stepId: 'q_details',
        label: this.i18n.t('shell.feedback.q_details'),
        value: d.details.trim(),
      });
    }
    if (d.evidenceId && d.evidenceName) {
      rows.push({
        stepId: 'q_evidence',
        label: this.i18n.t('shell.feedback.summaryEvidence'),
        value: d.evidenceName,
      });
    }
    if (d.email.trim()) {
      rows.push({
        stepId: 'q_email',
        label: this.i18n.t('shell.feedback.emailLabel'),
        value: d.email.trim(),
      });
    }
    return rows;
  });

  constructor() {
    effect(() => {
      const open = this.feedbackCtx.dialogOpen();
      const scope = this.feedbackCtx.dialogScope();
      const toolId = this.feedbackCtx.toolId();
      const preselected = this.feedbackCtx.preselectedType();
      const errorCode = this.feedbackCtx.attachedErrorCode();
      if (open) {
        const saved =
          !errorCode ? this.feedbackCtx.loadJourneyDraft(scope, toolId) : null;
        if (saved && this.hasMeaningfulDraftProgress(saved)) {
          this.draft.set(saved);
          this.resumedFromDraft.set(true);
        } else {
          this.draft.set(createEmptyFeedbackDraft(scope, toolId, preselected, errorCode));
          this.resumedFromDraft.set(false);
        }
        this.pendingEvidenceFile.set(null);
        this.hoveredStar.set(null);
        this.microMessage.set(null);
        this.validationError.set(null);
        this.submitError.set(null);
        this.submittedSummary.set(null);
        this.focusCurrentControl();
      }
    });
  }

  translateTopicLabel(opt: string): string {
    const key = TOPIC_KEY_BY_OPTION[opt];
    return key ? this.i18n.t(key) : opt;
  }

  private translateWrongLabel(val: FeedbackWrongChoice): string {
    const match = WRONG_CHOICE_OPTIONS.find((o) => o.value === val);
    return match ? this.i18n.t(match.labelKey) : val;
  }

  private translateLikedLabel(val: FeedbackLikedChoice): string {
    const match = LIKED_CHOICE_OPTIONS.find((o) => o.value === val);
    return match ? this.i18n.t(match.labelKey) : val;
  }

  selectRating(stars: number): void {
    const next: FeedbackJourneyDraft = {
      ...this.draft(),
      rating: stars,
      wrongOption: stars <= 2 ? this.draft().wrongOption : null,
      likedOption: stars >= 4 ? this.draft().likedOption : null,
      updatedAt: Date.now(),
    };
    this.commitDraft(next);
    if (stars >= 4) {
      this.microMessage.set(this.i18n.t('shell.feedback.microRatingHigh'));
    } else if (stars <= 2) {
      this.microMessage.set(this.i18n.t('shell.feedback.microRatingLow'));
    } else {
      this.microMessage.set(this.i18n.t('shell.feedback.microRatingMid'));
    }
    this.advanceStep();
  }

  selectWrongOption(opt: FeedbackWrongChoice): void {
    this.commitDraft({ ...this.draft(), wrongOption: opt });
    this.microMessage.set(this.i18n.t('shell.feedback.microWrong'));
    this.advanceStep();
  }

  selectLikedOption(opt: FeedbackLikedChoice): void {
    this.commitDraft({ ...this.draft(), likedOption: opt });
    this.microMessage.set(this.i18n.t('shell.feedback.microLiked'));
    this.advanceStep();
  }

  selectTopicOption(opt: string): void {
    this.commitDraft({ ...this.draft(), selectedType: opt });
    this.microMessage.set(this.i18n.t('shell.feedback.microSaved'));
    this.advanceStep();
  }

  selectBugEnv(env: string): void {
    this.commitDraft({ ...this.draft(), bugEnv: env });
    this.microMessage.set(this.i18n.t('shell.feedback.microSaved'));
    this.advanceStep();
  }

  updateDraftField(
    field: 'bugAction' | 'featureIdea' | 'details' | 'email',
    raw: string
  ): void {
    const clipped =
      field === 'email' ? (raw || '').slice(0, 160) : (raw || '').slice(0, this.maxMessageLength);
    this.commitDraft({ ...this.draft(), [field]: clipped });
    this.validationError.set(null);
  }

  onEvidenceFilePicked(event: Event): void {
    const input = event.target as HTMLInputElement | null;
    const files = input?.files ? Array.from(input.files) : [];
    if (input) input.value = '';
    if (!files.length) return;

    const result = validateDropZoneFiles(files, {
      acceptedExtensions: [...FEEDBACK_EVIDENCE_LIMITS.acceptedExtensions],
      acceptedMimeTypes: [...FEEDBACK_EVIDENCE_LIMITS.acceptedMimeTypes],
      maxFileSizeBytes: FEEDBACK_EVIDENCE_LIMITS.maxBytes,
      maxFiles: 1,
    });

    if (result.rejected.length > 0 || result.accepted.length === 0) {
      const reason = result.rejected[0]?.reason;
      this.validationError.set(
        reason === 'file-too-large'
          ? this.i18n.t('shell.feedback.evidenceTooLarge')
          : this.i18n.t('shell.feedback.evidenceInvalidType')
      );
      this.pendingEvidenceFile.set(null);
      return;
    }

    this.validationError.set(null);
    this.pendingEvidenceFile.set(result.accepted[0]);
  }

  async uploadSelectedEvidence(): Promise<void> {
    const file = this.pendingEvidenceFile();
    if (!file || this.uploadingEvidence()) return;
    this.uploadingEvidence.set(true);
    this.validationError.set(null);

    try {
      const res = await this.feedbackCtx.uploadEvidenceFile(file);
      if (res.ok && res.evidenceId) {
        this.pendingEvidenceFile.set(null);
        this.commitDraft({
          ...this.draft(),
          evidenceId: res.evidenceId,
          evidenceName: res.filename || file.name,
          evidenceSizeBytes: res.sizeBytes ?? file.size,
        });
        this.microMessage.set(this.i18n.t('shell.feedback.microSaved'));
      } else {
        this.validationError.set(
          res.message || this.i18n.t('shell.feedback.evidenceUploadFailed')
        );
      }
    } finally {
      this.uploadingEvidence.set(false);
    }
  }

  clearEvidence(): void {
    this.pendingEvidenceFile.set(null);
    this.validationError.set(null);
    this.commitDraft({
      ...this.draft(),
      evidenceId: null,
      evidenceName: null,
      evidenceSizeBytes: null,
    });
  }

  formatFileSize(bytes: number): string {
    return formatBytes(bytes);
  }

  onPrimaryStepAction(): void {
    if (this.isReviewStep()) {
      void this.onSubmit();
      return;
    }

    const step = this.activeStepId();
    const d = this.draft();

    if (step === 'q_rating' && d.rating === null) {
      this.validationError.set(this.i18n.t('shell.feedback.validationRatingOrSkip'));
      return;
    }
    if (step === 'q_wrong' && !d.wrongOption) {
      this.validationError.set(this.i18n.t('shell.feedback.validationChoice'));
      return;
    }
    if (step === 'q_liked' && !d.likedOption) {
      this.validationError.set(this.i18n.t('shell.feedback.validationChoice'));
      return;
    }
    if (step === 'q_topic' && !d.selectedType) {
      this.validationError.set(this.i18n.t('shell.feedback.validationChoice'));
      return;
    }
    if (step === 'q_email') {
      const email = d.email.trim();
      if (email && !EMAIL_CHECK_REGEX.test(email)) {
        this.validationError.set(this.i18n.t('shell.feedback.validationEmail'));
        return;
      }
    }

    this.validationError.set(null);
    this.advanceStep();
  }

  skipCurrentStep(): void {
    if (!this.canSkipCurrentStep()) return;
    this.validationError.set(null);
    this.pendingEvidenceFile.set(null);
    this.advanceStep();
  }

  goBack(): void {
    const all = this.steps();
    const idx = this.activeStepIndex();
    if (idx <= 0) return;
    this.validationError.set(null);
    this.submitError.set(null);
    this.commitDraft({ ...this.draft(), currentStepId: all[idx - 1] });
    this.focusCurrentControl();
  }

  jumpToStep(stepId: FeedbackStepId): void {
    const all = this.steps();
    if (!all.includes(stepId)) return;
    this.validationError.set(null);
    this.commitDraft({ ...this.draft(), currentStepId: stepId });
    this.focusCurrentControl();
  }

  resetDraft(): void {
    const scope = this.feedbackCtx.dialogScope();
    const toolId = this.feedbackCtx.toolId();
    this.feedbackCtx.clearJourneyDraft(scope, toolId);
    this.draft.set(createEmptyFeedbackDraft(scope, toolId));
    this.pendingEvidenceFile.set(null);
    this.resumedFromDraft.set(false);
    this.validationError.set(null);
    this.submitError.set(null);
    this.submitRequiresAuth.set(false);
    this.microMessage.set(null);
  }

  async onSubmit(): Promise<void> {
    if (this.submitting()) return;
    const d = this.draft();
    const scope = this.feedbackCtx.dialogScope();
    const email = d.email.trim();
    if (email && !EMAIL_CHECK_REGEX.test(email)) {
      this.validationError.set(this.i18n.t('shell.feedback.validationEmail'));
      this.jumpToStep('q_email');
      return;
    }

    const derived = deriveFeedbackSubmissionPayload(d, scope);
    this.validationError.set(null);
    this.submitError.set(null);
    this.submitRequiresAuth.set(false);
    this.submitting.set(true);

    try {
      const result = await this.feedbackCtx.submitDialogFeedback({
        type: derived.type,
        message: derived.message,
        email: email || undefined,
        rating: derived.rating,
        stepAnswers: derived.stepAnswers,
        evidenceId: derived.evidenceId,
      });

      if (result.ok) {
        const answeredCount = this.reviewRows().length;
        this.feedbackCtx.clearJourneyDraft(scope, this.feedbackCtx.toolId());
        this.resumedFromDraft.set(false);
        this.submittedSummary.set({
          rating: derived.rating,
          topic: derived.type,
          answeredCount,
          hasEvidence: Boolean(derived.evidenceId),
        });
        setTimeout(() => this.successCloseBtn()?.nativeElement?.focus(), 0);
      } else {
        this.submitRequiresAuth.set(Boolean(result.requiresAuth));
        this.submitError.set(result.message || this.i18n.t('shell.feedback.submitFailed'));
      }
    } finally {
      this.submitting.set(false);
    }
  }

  onCancel(): void {
    this.submittedSummary.set(null);
    this.feedbackCtx.closeDialog();
  }

  onDialogKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.onCancel();
      return;
    }

    if (
      event.key === 'Enter' &&
      event.target instanceof HTMLTextAreaElement &&
      (event.ctrlKey || event.metaKey)
    ) {
      event.preventDefault();
      this.onPrimaryStepAction();
      return;
    }

    if (event.key === 'Tab') {
      const container = this.dialogCard()?.nativeElement;
      if (!container) return;
      const focusables = Array.from(
        container.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]):not(.ts-fb-sr-input), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
        )
      );
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  }

  @HostListener('document:keydown.escape', ['$event'])
  onDocumentEscape(event: Event): void {
    if (!this.feedbackCtx.dialogOpen()) return;
    event.preventDefault();
    this.onCancel();
  }

  private advanceStep(): void {
    const all = this.steps();
    const idx = this.activeStepIndex();
    if (idx < all.length - 1) {
      this.commitDraft({ ...this.draft(), currentStepId: all[idx + 1] });
      this.focusCurrentControl();
    }
  }

  private commitDraft(next: FeedbackJourneyDraft): void {
    const stamped: FeedbackJourneyDraft = { ...next, updatedAt: Date.now() };
    this.draft.set(stamped);
    this.feedbackCtx.saveJourneyDraft(stamped);
  }

  private hasMeaningfulDraftProgress(saved: FeedbackJourneyDraft): boolean {
    return Boolean(
      saved.rating !== null ||
        saved.wrongOption ||
        saved.likedOption ||
        saved.selectedType ||
        saved.bugAction.trim() ||
        saved.bugEnv.trim() ||
        saved.featureIdea.trim() ||
        saved.details.trim() ||
        saved.evidenceId ||
        saved.email.trim() ||
        saved.currentStepId !== 'q_rating'
    );
  }

  private focusCurrentControl(): void {
    setTimeout(() => {
      const inputEl = this.stepTextInput()?.nativeElement;
      if (inputEl && typeof inputEl.focus === 'function') {
        inputEl.focus();
      } else {
        this.dialogCard()?.nativeElement?.focus();
      }
    }, 0);
  }
}
