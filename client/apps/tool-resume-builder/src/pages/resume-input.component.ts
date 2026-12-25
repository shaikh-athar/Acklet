// apps/tool-resume-builder/src/pages/resume-input.component.ts
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import {
  AdaptiveDropdownComponent,
  HlmAlertImports,
  HlmBadgeImports,
  HlmButtonImports,
  HlmInputImports,
  ToastService,
  ToolChipComponent,
  TsIconComponent,
} from '@acklet/tool-shell';
import { ResumeReviewStepComponent } from '../components/resume-review-step.component';
import { ResumeUploadImportComponent } from '../components/resume-upload-import.component';
import { COUNTRY_OPTIONS } from '../config/country-rules.config';
import {
  CAREER_STAGE_OPTIONS,
  WIZARD_STEP_META,
  getSuggestedSkillsForRole,
  getSummaryExampleForStage,
  isEducationRequired,
} from '../config/wizard-steps.config';
import type {
  BulletSuggestion,
  CareerStage,
  CountryCode,
  ResumeData,
  WizardStepId,
} from '../models/resume.models';
import { ResumeStateService } from '../services/resume-state.service';
import { RESUME_SHARED_STYLES } from '../config/resume-shared.styles';
import { isDateRangeInverted } from '../utils/date-format.util';
import { formatRelativeSavedTime } from '../utils/date-format.util';
import { PAGE_DIMENSIONS_PT, wrapLayoutLines } from '../utils/resume-layout.util';
import {
  looksLikePromptOrInstructions,
  sanitizePhoneInput,
  sanitizeSkillsList,
} from '../utils/validation.util';

@Component({
  selector: 'app-resume-input',
  standalone: true,
  imports: [
    CommonModule,
    AdaptiveDropdownComponent,
    HlmAlertImports,
    HlmBadgeImports,
    HlmButtonImports,
    HlmInputImports,
    ToolChipComponent,
    TsIconComponent,
    ResumeReviewStepComponent,
    ResumeUploadImportComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="rb-wizard-shell">
      <!-- TOP PAGE HEADER -->
      <header class="rb-header">
        <div class="rb-header-left">
          <button type="button" hlmBtn variant="ghost" size="sm" (click)="goLanding()">
            <ts-icon name="arrow-left" [size]="15" tone="inherit" />
            Home
          </button>
          <div class="rb-title-stack">
            <h1 id="resume-input-heading" tabindex="-1" class="rb-page-title">
              Resume Details
            </h1>
            <span class="rb-save-status" role="status" aria-live="polite">
              @if (state.lastSavedAt()) {
                Saved · {{ formatSavedTime(state.lastSavedAt()!) }}
              } @else {
                Saved locally
              }
            </span>
          </div>
        </div>

        <div class="rb-header-actions">
          <button
            type="button"
            hlmBtn
            variant="outline"
            size="sm"
            (click)="showImportPanel.set(!showImportPanel())"
          >
            <ts-icon name="upload-cloud" [size]="14" tone="inherit" />
            Import PDF / DOCX
          </button>
          <button type="button" hlmBtn variant="outline" size="sm" (click)="loadSample()">
            Load sample
          </button>
          <button type="button" hlmBtn size="sm" (click)="goOutputDirect()">
            <ts-icon name="scan-eye" [size]="15" tone="inherit" />
            Preview resume
          </button>
        </div>
      </header>

      @if (state.storageConflictNotice(); as conflictMsg) {
        <div hlmAlert variant="destructive" role="alert">
          <ts-icon name="alert-triangle" [size]="16" />
          <div class="rb-alert-body">
            <div hlmAlertTitle>Updated in another tab</div>
            <div hlmAlertDescription>{{ conflictMsg }}</div>
          </div>
          <div class="rb-linked-cl-actions">
            <button type="button" hlmBtn variant="outline" size="sm" (click)="state.reloadFromExternalStorage()">
              Reload from storage
            </button>
            <button type="button" hlmBtn size="sm" (click)="state.keepLocalEditsAndOverwriteStorage()">
              Keep my edits
            </button>
          </div>
        </div>
      }

      @if (showImportPanel()) {
        <app-resume-upload-import
          (imported)="onResumeImported($event)"
          (closed)="showImportPanel.set(false)"
        />
      }

      <!-- UNIFIED WORKBENCH CARD: VERSION BAR + ATTACHED STEP TREE + ACTIVE STEP FORM -->
      <div class="rb-workbench-card">
        <!-- ATTACHED COMPACT VERSION TOOLBAR -->
        <section class="rb-toolbar" aria-label="Resume versions">
          <div class="rb-toolbar-left">
            <span class="rb-toolbar-label">Version</span>

            <ts-adaptive-dropdown
              [(isOpen)]="versionMenuOpen"
              [closeOnSelect]="false"
              [triggerLabel]="state.activeVersion().name"
              ariaLabel="Switch or rename resume version"
              align="left"
              menuWidth="270px"
            >
            <div class="rb-menu-list">
              @for (ver of state.versions(); track ver.id) {
                <button
                  type="button"
                  role="menuitem"
                  class="rb-menu-option"
                  [class.is-active]="ver.id === state.activeVersionId()"
                  (click)="onSelectVersion(ver.id)"
                >
                  <span>{{ ver.name }}</span>
                  <span class="rb-menu-meta">
                    {{ ver.status }}
                    @if (ver.id === state.activeVersionId()) {
                      · Active
                    }
                  </span>
                </button>
              }
            </div>

            <div class="rb-menu-divider"></div>

            <div class="rb-menu-rename" (click)="$event.stopPropagation()">
              <label for="rb-rename-version" class="rb-sr-only">Rename active version</label>
              <input
                id="rb-rename-version"
                type="text"
                hlmInput
                maxlength="60"
                class="rb-input rb-menu-search"
                placeholder="Rename active version"
                [value]="versionRenameDraft()"
                (input)="versionRenameDraft.set($any($event.target).value)"
                (keydown.enter)="saveActiveVersionName()"
              />
              <button
                type="button"
                hlmBtn
                variant="outline"
                size="sm"
                (click)="saveActiveVersionName()"
              >
                Save
              </button>
            </div>
          </ts-adaptive-dropdown>

          @if (isDuplicatingVersion()) {
            <div class="rb-duplicate-inline">
              <label for="rb-duplicate-name" class="rb-sr-only">Name for duplicated role copy</label>
              <input
                id="rb-duplicate-name"
                type="text"
                hlmInput
                maxlength="60"
                class="rb-input rb-toolbar-input"
                placeholder="Enter role copy name"
                [value]="duplicateNameDraft()"
                (input)="duplicateNameDraft.set($any($event.target).value)"
                (keydown.enter)="confirmDuplicateVersion()"
                (keydown.escape)="cancelDuplicateVersion()"
              />
              <button type="button" hlmBtn size="sm" (click)="confirmDuplicateVersion()">
                Create
              </button>
              <button
                type="button"
                hlmBtn
                variant="ghost"
                size="sm"
                (click)="cancelDuplicateVersion()"
              >
                Cancel
              </button>
            </div>
          } @else {
            <button
              type="button"
              hlmBtn
              variant="outline"
              size="sm"
              (click)="startDuplicateVersion()"
            >
              <ts-icon name="copy-plus" [size]="14" tone="inherit" />
              Duplicate for new role
            </button>
          }

          @if (state.versions().length > 1) {
            <button
              type="button"
              hlmBtn
              variant="ghost"
              size="sm"
              class="rb-danger-hover"
              (click)="deleteActiveVersion()"
              aria-label="Delete current resume version"
            >
              <ts-icon name="trash-2" [size]="14" tone="inherit" />
              Delete
            </button>
          }
        </div>

        <button
          type="button"
          hlmBtn
          variant="ghost"
          size="sm"
          class="rb-clear-btn rb-danger-hover"
          (click)="clearDraft()"
        >
          Clear fields
        </button>
        </section>

        <!-- ATTACHED 2-PANE BODY: LEFT STEP TREE + RIGHT STEP FORM (separated cleanly by 1px line) -->
        <div class="rb-workspace-grid">
          <!-- LEFT VERTICAL ANIMATED CHAIN STEPPER -->
          <aside class="rb-chain-panel" aria-label="Guided resume steps">
          <div class="rb-chain-top">
            <span class="rb-chain-count">
              Step {{ state.currentStepIndex() + 1 }} of {{ state.flowSteps().length }}
            </span>
            <span class="rb-chain-pct">{{ progressPercent() }}%</span>
          </div>

          <ol class="rb-chain-list">
            <div class="rb-chain-track" aria-hidden="true">
              <div class="rb-chain-fill" [style.height.%]="chainFillPercent()"></div>
            </div>

            @for (stepId of visibleNavSteps(); track stepId; let idx = $index) {
              @let active = state.currentStepId() === stepId;
              @let done = state.isStepCompleted(stepId);
              @let skipped = state.isStepSkipped(stepId);
              <li class="rb-chain-row">
                <button
                  type="button"
                  class="rb-chain-btn rb-interactive"
                  [class.is-active]="active"
                  [class.is-done]="done && !active"
                  [class.is-skipped]="skipped && !active"
                  [disabled]="!canJumpTo(stepId)"
                  [attr.aria-current]="active ? 'step' : null"
                  (click)="jumpToStep(stepId)"
                >
                  <span class="rb-chain-node" aria-hidden="true">
                    <span>{{ idx + 1 }}</span>
                  </span>

                  <span class="rb-chain-text">
                    <span class="rb-chain-title">{{ stepMeta(stepId).title }}</span>
                    @if (skipped && !active) {
                      <span class="rb-chain-tag">Skipped</span>
                    }
                  </span>
                </button>
              </li>
            }
          </ol>
        </aside>

        <!-- RIGHT ACTIVE STEP PANE (WITH COMBINED BACK / SKIP / NEXT FOOTER) -->
        <main class="rb-step-card">
          <div class="rb-card-body" [class.has-open-popover]="countryMenuOpen()">
            @if (state.isSampleDataActive()) {
              <div hlmAlert variant="destructive" class="rb-sample-alert">
                <ts-icon name="alert-triangle" [size]="16" />
                <div hlmAlertTitle>Sample resume active</div>
                <div hlmAlertDescription class="rb-sample-alert-body">
                  <span>Please replace these sample details with your own original information before continuing or exporting.</span>
                  <button type="button" hlmBtn variant="outline" size="sm" (click)="clearDraft()">
                    Clear &amp; enter mine
                  </button>
                </div>
              </div>
            }

            @switch (state.currentStepId()) {
              <!-- STEP 1: ABOUT YOU -->
              @case ('about') {
                <section class="rb-section-stack" aria-labelledby="step-about-heading">
                  <div class="rb-card-head">
                    <h2 id="step-about-heading" class="rb-card-title">About you</h2>
                  </div>

                  <div class="rb-field">
                    <span class="rb-field-label">
                      Career stage <span class="rb-req" aria-hidden="true">*</span>
                    </span>
                    <div class="rb-choice-grid">
                      @for (stage of careerStages; track stage.id) {
                        <button
                          type="button"
                          class="rb-choice-card rb-interactive"
                          [class.is-selected]="state.careerStage() === stage.id"
                          (click)="selectCareerStage(stage.id)"
                        >
                          <strong>{{ stage.label }}</strong>
                        </button>
                      }
                    </div>
                  </div>

                  @if (state.careerStage() === 'experienced') {
                    <div class="rb-field">
                      <span class="rb-field-label">Total experience</span>
                      <div class="rb-inline-chips">
                        <app-tool-chip
                          [label]="'Under 10 years (' + state.countryRule().lengthGuidance.standardMaxPages + (state.countryRule().lengthGuidance.standardMaxPages === 1 ? ' page)' : ' pages)')"
                          [active]="state.experienceTenure() === 'under-10'"
                          (clicked)="state.setExperienceTenure('under-10')"
                        />
                        <app-tool-chip
                          [label]="'10+ years (up to ' + state.countryRule().lengthGuidance.seniorMaxPages + (state.countryRule().lengthGuidance.seniorMaxPages === 1 ? ' page)' : ' pages)')"
                          [active]="state.experienceTenure() === '10-plus'"
                          (clicked)="state.setExperienceTenure('10-plus')"
                        />
                      </div>
                    </div>
                  }

                  <div class="rb-grid-2">
                    <div class="rb-field">
                      <span class="rb-field-label">
                        Target country <span class="rb-req" aria-hidden="true">*</span>
                      </span>
                      <ts-adaptive-dropdown
                        class="rb-full-dropdown"
                        [(isOpen)]="countryMenuOpen"
                        [closeOnSelect]="false"
                        placement="top"
                        ariaLabel="Target country"
                        align="left"
                      >
                        <button
                          trigger
                          type="button"
                          class="rb-dropdown-trigger rb-interactive"
                          aria-haspopup="menu"
                          [attr.aria-expanded]="countryMenuOpen()"
                        >
                          <span class="rb-dropdown-val">
                            <strong>{{ state.countryRule().name }}</strong>
                            <span class="rb-country-fmt">
                              {{ state.countryRule().defaultPageSize === 'a4' ? 'A4' : 'US Letter' }}
                            </span>
                          </span>
                          <ts-icon
                            name="chevron-down"
                            [size]="14"
                            class="rb-chevron"
                            [class.is-open]="countryMenuOpen()"
                          />
                        </button>

                        <div class="rb-menu-search-wrap" (click)="$event.stopPropagation()">
                          <label for="rb-country-search" class="rb-sr-only">Filter countries</label>
                          <input
                            id="rb-country-search"
                            type="text"
                            hlmInput
                            class="rb-input rb-menu-search"
                            placeholder="Search country..."
                            [value]="countrySearch()"
                            (input)="countrySearch.set($any($event.target).value)"
                          />
                        </div>

                        <div class="rb-menu-list">
                          @for (c of filteredCountries(); track c.code) {
                            <button
                              type="button"
                              role="menuitem"
                              class="rb-menu-option"
                              [class.is-active]="state.country() === c.code"
                              (click)="selectCountry(c.code)"
                            >
                              <span>{{ c.name }}</span>
                              <span class="rb-menu-meta">
                                {{ c.defaultPageSize === 'a4' ? 'A4' : 'Letter' }}
                              </span>
                            </button>
                          }
                        </div>
                      </ts-adaptive-dropdown>
                      <span class="rb-field-hint">{{ state.countryRule().conventionNote }}</span>
                    </div>

                    <div class="rb-field">
                      <label for="rb-targetRole" class="rb-field-label">
                        Target role <span class="rb-req" aria-hidden="true">*</span>
                      </label>
                      <input
                        id="rb-targetRole"
                        type="text"
                        hlmInput
                        required
                        minlength="2"
                        maxlength="90"
                        class="rb-input"
                        placeholder="Enter your target job title"
                        [value]="data().personal.targetRole"
                        [class.is-invalid]="!!stepError('targetRole')"
                        [attr.aria-invalid]="!!stepError('targetRole')"
                        (input)="onTargetRoleInput($any($event.target).value)"
                        (blur)="validateSingleField('about', 'targetRole')"
                      />
                      @if (stepError('targetRole'); as err) {
                        <span class="rb-error">{{ err }}</span>
                      }
                    </div>
                  </div>
                </section>
              }

              <!-- STEP 2: PERSONAL DETAILS (country-driven) -->
              @case ('personal') {
                <section class="rb-section-stack" aria-labelledby="step-personal-heading">
                  <div class="rb-card-head">
                    <h2 id="step-personal-heading" class="rb-card-title">Personal details</h2>
                  </div>

                  @if (state.countryRule().isGenericFallback) {
                    <div hlmAlert variant="info">
                      <ts-icon name="info" [size]="16" />
                      <div hlmAlertTitle>Generic international defaults</div>
                      <div hlmAlertDescription>{{ state.countryRule().conventionNote }}</div>
                    </div>
                  }

                  <div class="rb-grid-2">
                    @if (personalRule('fullName'); as rFull) {
                      @if (rFull.visibility !== 'hidden') {
                        <div class="rb-field">
                          <label for="rb-fullName" class="rb-field-label">
                            {{ rFull.label }}
                            @if (rFull.visibility === 'required') {
                              <span class="rb-req" aria-hidden="true">*</span>
                            }
                          </label>
                          <input
                            id="rb-fullName"
                            type="text"
                            hlmInput
                            required
                            minlength="2"
                            autocomplete="name"
                            class="rb-input"
                            [placeholder]="rFull.placeholder"
                            [value]="data().personal.fullName"
                            [class.is-invalid]="!!stepError('fullName')"
                            [attr.aria-invalid]="!!stepError('fullName')"
                            (input)="updatePersonalField('fullName', $any($event.target).value)"
                            (blur)="validateSingleField('personal', 'fullName')"
                          />
                          @if (stepError('fullName'); as err) {
                            <span class="rb-error">{{ err }}</span>
                          }
                        </div>
                      }
                    }

                    @if (personalRule('email'); as rEmail) {
                      @if (rEmail.visibility !== 'hidden') {
                        <div class="rb-field">
                          <label for="rb-email" class="rb-field-label">
                            {{ rEmail.label }}
                            @if (rEmail.visibility === 'required') {
                              <span class="rb-req" aria-hidden="true">*</span>
                            }
                          </label>
                          <input
                            id="rb-email"
                            type="email"
                            hlmInput
                            required
                            inputmode="email"
                            autocomplete="email"
                            autocapitalize="none"
                            spellcheck="false"
                            class="rb-input"
                            [placeholder]="rEmail.placeholder"
                            [value]="data().personal.email"
                            [class.is-invalid]="!!stepError('email')"
                            [attr.aria-invalid]="!!stepError('email')"
                            (input)="updatePersonalField('email', $any($event.target).value)"
                            (blur)="validateSingleField('personal', 'email')"
                          />
                          @if (stepError('email'); as err) {
                            <span class="rb-error">{{ err }}</span>
                          }
                        </div>
                      }
                    }

                    @if (personalRule('phone'); as rPhone) {
                      @if (rPhone.visibility !== 'hidden') {
                        <div class="rb-field">
                          <label for="rb-phone" class="rb-field-label">
                            {{ rPhone.label }}
                            @if (rPhone.visibility === 'required') {
                              <span class="rb-req" aria-hidden="true">*</span>
                            }
                          </label>
                          <input
                            id="rb-phone"
                            type="tel"
                            hlmInput
                            inputmode="tel"
                            autocomplete="tel"
                            maxlength="24"
                            class="rb-input"
                            [placeholder]="rPhone.placeholder"
                            [value]="data().personal.phone"
                            [class.is-invalid]="!!stepError('phone')"
                            [attr.aria-invalid]="!!stepError('phone')"
                            (input)="onPhoneInput($any($event.target))"
                            (blur)="validateSingleField('personal', 'phone')"
                          />
                          @if (stepError('phone'); as err) {
                            <span class="rb-error">{{ err }}</span>
                          } @else if (rPhone.hint) {
                            <span class="rb-field-hint">{{ rPhone.hint }}</span>
                          }
                        </div>
                      }
                    }

                    @if (personalRule('city'); as rCity) {
                      @if (rCity.visibility !== 'hidden') {
                        <div class="rb-field">
                          <label for="rb-city" class="rb-field-label">
                            {{ rCity.label }}
                            @if (rCity.visibility === 'required') {
                              <span class="rb-req" aria-hidden="true">*</span>
                            }
                          </label>
                          <input
                            id="rb-city"
                            type="text"
                            hlmInput
                            autocomplete="address-level2"
                            class="rb-input"
                            [placeholder]="rCity.placeholder"
                            [value]="data().personal.city"
                            [class.is-invalid]="!!stepError('city')"
                            [attr.aria-invalid]="!!stepError('city')"
                            (input)="updatePersonalField('city', $any($event.target).value)"
                            (blur)="validateSingleField('personal', 'city')"
                          />
                          @if (stepError('city'); as err) {
                            <span class="rb-error">{{ err }}</span>
                          } @else if (rCity.hint) {
                            <span class="rb-field-hint">{{ rCity.hint }}</span>
                          }
                        </div>
                      }
                    }

                    @if (personalRule('linkedin'); as rLi) {
                      @if (rLi.visibility !== 'hidden') {
                        <div class="rb-field">
                          <label for="rb-linkedin" class="rb-field-label">{{ rLi.label }}</label>
                          <input
                            id="rb-linkedin"
                            type="url"
                            hlmInput
                            inputmode="url"
                            autocapitalize="none"
                            spellcheck="false"
                            class="rb-input"
                            [placeholder]="rLi.placeholder"
                            [value]="data().personal.linkedin"
                            [class.is-invalid]="!!stepError('linkedin')"
                            [attr.aria-invalid]="!!stepError('linkedin')"
                            (input)="updatePersonalField('linkedin', $any($event.target).value)"
                            (blur)="validateSingleField('personal', 'linkedin')"
                          />
                          @if (stepError('linkedin'); as err) {
                            <span class="rb-error">{{ err }}</span>
                          }
                        </div>
                      }
                    }

                    @if (personalRule('portfolio'); as rPort) {
                      @if (rPort.visibility !== 'hidden') {
                        <div class="rb-field">
                          <label for="rb-portfolio" class="rb-field-label">{{ rPort.label }}</label>
                          <input
                            id="rb-portfolio"
                            type="url"
                            hlmInput
                            inputmode="url"
                            autocapitalize="none"
                            spellcheck="false"
                            class="rb-input"
                            [placeholder]="rPort.placeholder"
                            [value]="data().personal.portfolio"
                            [class.is-invalid]="!!stepError('portfolio')"
                            [attr.aria-invalid]="!!stepError('portfolio')"
                            (input)="updatePersonalField('portfolio', $any($event.target).value)"
                            (blur)="validateSingleField('personal', 'portfolio')"
                          />
                          @if (stepError('portfolio'); as err) {
                            <span class="rb-error">{{ err }}</span>
                          }
                        </div>
                      }
                    }
                  </div>

                  <p class="rb-field-hint">
                    @if (
                      state.countryRule().personalFields.dateOfBirth.visibility === 'hidden' &&
                      state.countryRule().personalFields.maritalStatus.visibility === 'hidden'
                    ) {
                      Date of birth and marital status are hidden by default.
                    }
                    @if (state.countryRule().photo.visibility === 'hidden') {
                      {{ state.countryRule().photo.note }}
                    }
                  </p>

                  @if (state.countryRule().rirekishoEnabled) {
                    <div class="rb-jp-box">
                      <div class="rb-jp-title">Japan Rirekisho fields (optional)</div>
                      <div class="rb-grid-2">
                        <div class="rb-field">
                          <label for="rb-jp-furigana" class="rb-field-label">Furigana name</label>
                          <input
                            id="rb-jp-furigana"
                            type="text"
                            hlmInput
                            class="rb-input"
                            placeholder="Katakana / Hiragana reading (optional)"
                            [value]="data().rirekisho?.furiganaName ?? ''"
                            (input)="state.updateRirekisho({ furiganaName: $any($event.target).value })"
                          />
                        </div>
                        <div class="rb-field">
                          <label for="rb-jp-station" class="rb-field-label">Nearest station</label>
                          <input
                            id="rb-jp-station"
                            type="text"
                            hlmInput
                            class="rb-input"
                            placeholder="Nearest train station (optional)"
                            [value]="data().rirekisho?.nearestStation ?? ''"
                            (input)="state.updateRirekisho({ nearestStation: $any($event.target).value })"
                          />
                        </div>
                        <div class="rb-field">
                          <label for="rb-jp-commute" class="rb-field-label">Commute time (legacy JIS only)</label>
                          <input
                            id="rb-jp-commute"
                            type="text"
                            hlmInput
                            class="rb-input"
                            placeholder="Optional — removed in MHLW 2021 standard"
                            [value]="data().rirekisho?.commuteTime ?? ''"
                            (input)="state.updateRirekisho({ commuteTime: $any($event.target).value })"
                          />
                        </div>
                        <div class="rb-field">
                          <label for="rb-jp-motivation" class="rb-field-label">Motivation note</label>
                          <input
                            id="rb-jp-motivation"
                            type="text"
                            hlmInput
                            class="rb-input"
                            placeholder="Brief motivation for role (optional)"
                            [value]="data().rirekisho?.motivation ?? ''"
                            (input)="state.updateRirekisho({ motivation: $any($event.target).value })"
                          />
                        </div>
                      </div>
                    </div>
                  }
                </section>
              }

              <!-- STEP 3: PROFILE PHOTO (optional countries only) -->
              @case ('photo') {
                <section class="rb-section-stack" aria-labelledby="step-photo-heading">
                  <div class="rb-card-head">
                    <h2 id="step-photo-heading" class="rb-card-title">Profile photo</h2>
                    <span class="rb-muted-count">Optional</span>
                  </div>

                  <div hlmAlert variant="info">
                    <ts-icon name="info" [size]="16" />
                    <div hlmAlertTitle>{{ state.countryRule().name }} guidance</div>
                    <div hlmAlertDescription>{{ state.countryRule().photo.note }}</div>
                  </div>

                  <div class="rb-photo-card">
                    @if (state.photoDataUrl()) {
                      <img [src]="state.photoDataUrl()" alt="Uploaded profile preview" class="rb-photo-preview" />
                    } @else {
                      <div class="rb-photo-placeholder" aria-hidden="true">
                        <ts-icon name="image" [size]="24" />
                      </div>
                    }

                    <div class="rb-photo-body">
                      <div class="rb-photo-text">
                        <strong>{{ state.photoDataUrl() ? 'Headshot ready' : 'Add a professional headshot' }}</strong>
                        <span>JPG, PNG, or WebP · Max 2 MB</span>
                      </div>

                      <input
                        #photoFileInput
                        id="rb-photo-file"
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        class="rb-sr-only"
                        (change)="onPhotoSelected($event)"
                      />

                      <div class="rb-photo-actions">
                        <button
                          type="button"
                          hlmBtn
                          variant="outline"
                          size="sm"
                          (click)="photoFileInput.click()"
                        >
                          <ts-icon name="upload-cloud" [size]="14" tone="inherit" />
                          {{ state.photoDataUrl() ? 'Change photo' : 'Upload photo' }}
                        </button>

                        @if (state.photoDataUrl()) {
                          <button
                            type="button"
                            hlmBtn
                            variant="ghost"
                            size="sm"
                            class="rb-danger-hover"
                            (click)="state.setPhotoDataUrl('')"
                          >
                            <ts-icon name="trash-2" [size]="14" tone="inherit" />
                            Remove
                          </button>
                        }
                      </div>
                    </div>
                  </div>
                </section>
              }

              <!-- STEP 4: SUMMARY -->
              @case ('summary') {
                <section class="rb-section-stack" aria-labelledby="step-summary-heading">
                  <div class="rb-card-head">
                    <h2 id="step-summary-heading" class="rb-card-title">Summary</h2>
                    <span class="rb-muted-count">{{ data().summary.length }} / 520</span>
                  </div>

                  <div class="rb-example-bar">
                    <span class="rb-field-hint">Insert a concise starter and customize it.</span>
                    <button type="button" hlmBtn variant="outline" size="sm" (click)="insertSummaryExample()">
                      Insert example
                    </button>
                  </div>

                  <div class="rb-field">
                    <label for="rb-summary" class="rb-sr-only">Professional summary</label>
                    <textarea
                      id="rb-summary"
                      rows="5"
                      maxlength="520"
                      class="rb-textarea"
                      placeholder="Write 2–3 sentences covering your role, experience, and impact"
                      [value]="data().summary"
                      [class.is-invalid]="!!stepError('summary')"
                      [attr.aria-invalid]="!!stepError('summary')"
                      (paste)="blockPromptPaste($event, 'Summary')"
                      (input)="onSummaryInput($any($event.target).value)"
                      (blur)="validateSingleField('summary', 'summary')"
                    ></textarea>
                    @if (stepError('summary'); as err) {
                      <span class="rb-error">{{ err }}</span>
                    }
                  </div>
                </section>
              }

              <!-- EXPERIENCE -->
              @case ('experience') {
                <section class="rb-section-stack" aria-labelledby="step-exp-heading">
                  <div class="rb-card-head">
                    <div>
                      <h2 id="step-exp-heading" class="rb-card-title">
                        {{ state.countryRule().experienceHeadingLabel }}
                      </h2>
                      <p class="rb-field-hint">Add one role at a time, most recent first.</p>
                    </div>
                    <button type="button" hlmBtn variant="outline" size="sm" (click)="skipNoExperience()">
                      I have no work experience yet
                    </button>
                  </div>

                  @if (data().experience.length > 0) {
                    <div class="rb-entry-tabs">
                      <div class="rb-entry-chips">
                        @for (exp of data().experience; track exp.id; let i = $index) {
                          <app-tool-chip
                            [label]="exp.role.trim() || 'Role ' + (i + 1)"
                            [active]="activeExpIndex() === i"
                            (clicked)="activeExpIndex.set(i)"
                          />
                        }
                      </div>
                      <button
                        type="button"
                        hlmBtn
                        variant="outline"
                        size="sm"
                        class="rb-add-right-btn"
                        (click)="addNewExperience()"
                      >
                        + Add another role
                      </button>
                    </div>

                    @if (currentExperience(); as exp) {
                      <article class="rb-entry-card">
                        <div class="rb-entry-head">
                          <span class="rb-entry-num">Role #{{ activeExpIndex() + 1 }}</span>
                          <div class="rb-entry-actions">
                            <button
                              type="button"
                              hlmBtn
                              variant="ghost"
                              size="icon-sm"
                              [disabled]="activeExpIndex() === 0"
                              aria-label="Move role up"
                              (click)="moveExp(-1)"
                            >
                              <ts-icon name="arrow-up" [size]="14" tone="inherit" />
                            </button>
                            <button
                              type="button"
                              hlmBtn
                              variant="ghost"
                              size="icon-sm"
                              [disabled]="activeExpIndex() >= data().experience.length - 1"
                              aria-label="Move role down"
                              (click)="moveExp(1)"
                            >
                              <ts-icon name="arrow-down" [size]="14" tone="inherit" />
                            </button>
                            <button
                              type="button"
                              hlmBtn
                              variant="ghost"
                              size="icon-sm"
                              class="rb-danger-hover"
                              aria-label="Remove role"
                              (click)="removeCurrentExperience(exp.id)"
                            >
                              <ts-icon name="trash-2" [size]="14" tone="inherit" />
                            </button>
                          </div>
                        </div>

                        <div class="rb-grid-2">
                          <div class="rb-field">
                            <label [attr.for]="'exp-role-' + exp.id" class="rb-field-label">
                              Role / Job title <span class="rb-req" aria-hidden="true">*</span>
                            </label>
                            <input
                              [id]="'exp-role-' + exp.id"
                              type="text"
                              hlmInput
                              required
                              class="rb-input"
                              placeholder="Enter job title"
                              [value]="exp.role"
                              [class.is-invalid]="!!stepError('exp-' + exp.id + '-role')"
                              [attr.aria-invalid]="!!stepError('exp-' + exp.id + '-role')"
                              (input)="updateExp(exp.id, { role: $any($event.target).value }, 'exp-' + exp.id + '-role')"
                              (blur)="validateSingleField('experience', 'exp-' + exp.id + '-role')"
                            />
                            @if (stepError('exp-' + exp.id + '-role'); as err) {
                              <span class="rb-error">{{ err }}</span>
                            }
                          </div>

                          <div class="rb-field">
                            <label [attr.for]="'exp-company-' + exp.id" class="rb-field-label">
                              Company <span class="rb-req" aria-hidden="true">*</span>
                            </label>
                            <input
                              [id]="'exp-company-' + exp.id"
                              type="text"
                              hlmInput
                              required
                              class="rb-input"
                              placeholder="Enter company name"
                              [value]="exp.company"
                              [class.is-invalid]="!!stepError('exp-' + exp.id + '-company')"
                              [attr.aria-invalid]="!!stepError('exp-' + exp.id + '-company')"
                              (input)="updateExp(exp.id, { company: $any($event.target).value }, 'exp-' + exp.id + '-company')"
                              (blur)="validateSingleField('experience', 'exp-' + exp.id + '-company')"
                            />
                            @if (stepError('exp-' + exp.id + '-company'); as err) {
                              <span class="rb-error">{{ err }}</span>
                            }
                          </div>

                          <div class="rb-field">
                            <label [attr.for]="'exp-loc-' + exp.id" class="rb-field-label">Location</label>
                            <input
                              [id]="'exp-loc-' + exp.id"
                              type="text"
                              hlmInput
                              class="rb-input"
                              placeholder="Enter city or remote"
                              [value]="exp.location"
                              (input)="updateExp(exp.id, { location: $any($event.target).value })"
                            />
                          </div>
                        </div>

                        <label class="rb-check-row">
                          <input
                            type="checkbox"
                            [checked]="exp.isCurrent"
                            (change)="updateExp(exp.id, { isCurrent: $any($event.target).checked, endDate: '' }, 'exp-' + exp.id + '-dates')"
                          />
                          <span>I currently work here</span>
                        </label>

                        <div class="rb-dates-row" [class.is-single]="exp.isCurrent">
                          <div class="rb-field">
                            <label [attr.for]="'exp-start-' + exp.id" class="rb-field-label">Start</label>
                            <input
                              [id]="'exp-start-' + exp.id"
                              type="month"
                              hlmInput
                              class="rb-input"
                              [value]="exp.startDate"
                              [class.is-invalid]="isInverted(exp.startDate, exp.endDate, exp.isCurrent) || !!stepError('exp-' + exp.id + '-dates')"
                              [attr.aria-invalid]="isInverted(exp.startDate, exp.endDate, exp.isCurrent) || !!stepError('exp-' + exp.id + '-dates')"
                              (input)="updateExp(exp.id, { startDate: $any($event.target).value }, 'exp-' + exp.id + '-dates')"
                            />
                          </div>
                          @if (!exp.isCurrent) {
                            <div class="rb-field">
                              <label [attr.for]="'exp-end-' + exp.id" class="rb-field-label">End</label>
                              <input
                                [id]="'exp-end-' + exp.id"
                                type="month"
                                hlmInput
                                class="rb-input"
                                [value]="exp.endDate"
                                [class.is-invalid]="isInverted(exp.startDate, exp.endDate, exp.isCurrent) || !!stepError('exp-' + exp.id + '-dates')"
                                [attr.aria-invalid]="isInverted(exp.startDate, exp.endDate, exp.isCurrent) || !!stepError('exp-' + exp.id + '-dates')"
                                (input)="updateExp(exp.id, { endDate: $any($event.target).value }, 'exp-' + exp.id + '-dates')"
                              />
                            </div>
                          }
                        </div>

                        @if (isInverted(exp.startDate, exp.endDate, exp.isCurrent) || stepError('exp-' + exp.id + '-dates')) {
                          <span class="rb-error">End date cannot be earlier than start date.</span>
                        }

                        <div class="rb-field">
                          <label [attr.for]="'exp-bullets-' + exp.id" class="rb-field-label">
                            Key achievements (one bullet per line)
                          </label>
                          <textarea
                            [id]="'exp-bullets-' + exp.id"
                            rows="3"
                            class="rb-textarea"
                            placeholder="Describe one measurable achievement per line"
                            [value]="exp.bullets.join('\n')"
                            [class.is-invalid]="!!stepError('exp-' + exp.id + '-bullets')"
                            [attr.aria-invalid]="!!stepError('exp-' + exp.id + '-bullets')"
                            (paste)="blockPromptPaste($event, 'Experience bullets')"
                            (input)="onBulletsInput('experience', exp.id, $any($event.target).value)"
                            (blur)="validateSingleField('experience', 'exp-' + exp.id + '-bullets')"
                          ></textarea>
                          @if (stepError('exp-' + exp.id + '-bullets'); as err) {
                            <span class="rb-error">{{ err }}</span>
                          } @else if (longBulletWarning(exp.bullets); as warnMsg) {
                            <span class="rb-warn-hint">{{ warnMsg }}</span>
                          }

                          @if (bulletCoachForEntry(exp.id).length > 0) {
                            <div class="rb-coach-box">
                              <div class="rb-coach-head">
                                <strong>Bullet coach</strong>
                                <span>Runs locally in your browser · Never modifies without accept</span>
                              </div>
                              @for (sug of bulletCoachForEntry(exp.id); track sug.id) {
                                <div class="rb-coach-item">
                                  <small>{{ sug.issues.join(' · ') }}</small>
                                  <div class="rb-coach-new">{{ sug.suggested }}</div>
                                  <div class="rb-coach-btns">
                                    <button type="button" hlmBtn size="xs" (click)="acceptCoachSuggestion(sug)">
                                      Accept
                                    </button>
                                    <button type="button" hlmBtn variant="ghost" size="xs" (click)="dismissCoachSuggestion(sug.id)">
                                      Reject
                                    </button>
                                  </div>
                                </div>
                              }
                            </div>
                          }
                        </div>
                      </article>
                    }
                  } @else {
                    <div class="rb-empty-box">
                      <p class="rb-field-hint">No roles added yet.</p>
                      <button type="button" hlmBtn variant="outline" size="sm" (click)="addNewExperience()">
                        + Add a role
                      </button>
                    </div>
                  }
                </section>
              }

              <!-- EDUCATION -->
              @case ('education') {
                <section class="rb-section-stack" aria-labelledby="step-edu-heading">
                  <div class="rb-card-head">
                    <div>
                      <h2 id="step-edu-heading" class="rb-card-title">
                        {{ state.countryRule().educationHeadingLabel }}
                        @if (educationRequired()) {
                          <span class="rb-req" aria-hidden="true">*</span>
                        }
                      </h2>
                      <p class="rb-field-hint">
                        {{ educationRequired() ? 'Required for students and freshers.' : 'Optional — add your highest degree or skip.' }}
                      </p>
                    </div>
                  </div>

                  @if (stepError('educationEmpty'); as err) {
                    <span class="rb-error">{{ err }}</span>
                  }

                  @if (data().education.length > 0) {
                    <div class="rb-entry-tabs">
                      <div class="rb-entry-chips">
                        @for (edu of data().education; track edu.id; let i = $index) {
                          <app-tool-chip
                            [label]="edu.degree.trim() || 'Education ' + (i + 1)"
                            [active]="activeEduIndex() === i"
                            (clicked)="activeEduIndex.set(i)"
                          />
                        }
                      </div>
                      <button
                        type="button"
                        hlmBtn
                        variant="outline"
                        size="sm"
                        class="rb-add-right-btn"
                        (click)="addNewEducation()"
                      >
                        + Add another education
                      </button>
                    </div>

                    @if (currentEducation(); as edu) {
                      <article class="rb-entry-card">
                        <div class="rb-entry-head">
                          <span class="rb-entry-num">Education #{{ activeEduIndex() + 1 }}</span>
                          <button
                            type="button"
                            hlmBtn
                            variant="ghost"
                            size="icon-sm"
                            class="rb-danger-hover"
                            aria-label="Remove education"
                            (click)="removeCurrentEducation(edu.id)"
                          >
                            <ts-icon name="trash-2" [size]="14" tone="inherit" />
                          </button>
                        </div>

                        <div class="rb-grid-2">
                          <div class="rb-field">
                            <label [attr.for]="'edu-degree-' + edu.id" class="rb-field-label">
                              Degree <span class="rb-req" aria-hidden="true">*</span>
                            </label>
                            <input
                              [id]="'edu-degree-' + edu.id"
                              type="text"
                              hlmInput
                              required
                              class="rb-input"
                              placeholder="Enter degree or program"
                              [value]="edu.degree"
                              [class.is-invalid]="!!stepError('edu-' + edu.id + '-degree')"
                              [attr.aria-invalid]="!!stepError('edu-' + edu.id + '-degree')"
                              (input)="updateEdu(edu.id, { degree: $any($event.target).value }, 'edu-' + edu.id + '-degree')"
                              (blur)="validateSingleField('education', 'edu-' + edu.id + '-degree')"
                            />
                            @if (stepError('edu-' + edu.id + '-degree'); as err) {
                              <span class="rb-error">{{ err }}</span>
                            }
                          </div>

                          <div class="rb-field">
                            <label [attr.for]="'edu-school-' + edu.id" class="rb-field-label">
                              School / University <span class="rb-req" aria-hidden="true">*</span>
                            </label>
                            <input
                              [id]="'edu-school-' + edu.id"
                              type="text"
                              hlmInput
                              required
                              class="rb-input"
                              placeholder="Enter school or university"
                              [value]="edu.school"
                              [class.is-invalid]="!!stepError('edu-' + edu.id + '-school')"
                              [attr.aria-invalid]="!!stepError('edu-' + edu.id + '-school')"
                              (input)="updateEdu(edu.id, { school: $any($event.target).value }, 'edu-' + edu.id + '-school')"
                              (blur)="validateSingleField('education', 'edu-' + edu.id + '-school')"
                            />
                            @if (stepError('edu-' + edu.id + '-school'); as err) {
                              <span class="rb-error">{{ err }}</span>
                            }
                          </div>

                          <div class="rb-field">
                            <label [attr.for]="'edu-loc-' + edu.id" class="rb-field-label">Location</label>
                            <input
                              [id]="'edu-loc-' + edu.id"
                              type="text"
                              hlmInput
                              class="rb-input"
                              placeholder="Enter city"
                              [value]="edu.location"
                              (input)="updateEdu(edu.id, { location: $any($event.target).value })"
                            />
                          </div>
                        </div>

                        <label class="rb-check-row">
                          <input
                            type="checkbox"
                            [checked]="edu.isCurrent"
                            (change)="updateEdu(edu.id, { isCurrent: $any($event.target).checked, endDate: '' }, 'edu-' + edu.id + '-dates')"
                          />
                          <span>Currently enrolled</span>
                        </label>

                        <div class="rb-dates-row" [class.is-single]="edu.isCurrent">
                          <div class="rb-field">
                            <label [attr.for]="'edu-start-' + edu.id" class="rb-field-label">Start</label>
                            <input
                              [id]="'edu-start-' + edu.id"
                              type="month"
                              hlmInput
                              class="rb-input"
                              [value]="edu.startDate"
                              [class.is-invalid]="isInverted(edu.startDate, edu.endDate, edu.isCurrent) || !!stepError('edu-' + edu.id + '-dates')"
                              [attr.aria-invalid]="isInverted(edu.startDate, edu.endDate, edu.isCurrent) || !!stepError('edu-' + edu.id + '-dates')"
                              (input)="updateEdu(edu.id, { startDate: $any($event.target).value }, 'edu-' + edu.id + '-dates')"
                            />
                          </div>
                          @if (!edu.isCurrent) {
                            <div class="rb-field">
                              <label [attr.for]="'edu-end-' + edu.id" class="rb-field-label">End</label>
                              <input
                                [id]="'edu-end-' + edu.id"
                                type="month"
                                hlmInput
                                class="rb-input"
                                [value]="edu.endDate"
                                [class.is-invalid]="isInverted(edu.startDate, edu.endDate, edu.isCurrent) || !!stepError('edu-' + edu.id + '-dates')"
                                [attr.aria-invalid]="isInverted(edu.startDate, edu.endDate, edu.isCurrent) || !!stepError('edu-' + edu.id + '-dates')"
                                (input)="updateEdu(edu.id, { endDate: $any($event.target).value }, 'edu-' + edu.id + '-dates')"
                              />
                            </div>
                          }
                        </div>

                        @if (isInverted(edu.startDate, edu.endDate, edu.isCurrent) || stepError('edu-' + edu.id + '-dates')) {
                          <span class="rb-error">End date cannot be earlier than start date.</span>
                        }

                        <div class="rb-grid-2">
                          <div class="rb-field">
                            <label [attr.for]="'edu-gpa-' + edu.id" class="rb-field-label">GPA / CGPA (optional)</label>
                            <input
                              [id]="'edu-gpa-' + edu.id"
                              type="text"
                              hlmInput
                              class="rb-input"
                              placeholder="Enter GPA or CGPA (optional)"
                              [value]="edu.gpa ?? ''"
                              (input)="onEduGpaInput(edu.id, $any($event.target).value)"
                            />
                          </div>

                          <div class="rb-field">
                            <label [attr.for]="'edu-outof-' + edu.id" class="rb-field-label">
                              Out of (scale)
                              @if ((edu.gpa ?? '').trim()) {
                                <span class="rb-req" aria-hidden="true">*</span>
                              } @else {
                                <span> (optional)</span>
                              }
                            </label>
                            <input
                              [id]="'edu-outof-' + edu.id"
                              type="text"
                              hlmInput
                              class="rb-input"
                              placeholder="Enter scale, e.g. 4.0 or 10"
                              [value]="edu.gpaOutOf ?? ''"
                              [class.is-invalid]="!!stepError('edu-' + edu.id + '-outof')"
                              [attr.aria-invalid]="!!stepError('edu-' + edu.id + '-outof')"
                              (input)="updateEdu(edu.id, { gpaOutOf: $any($event.target).value }, 'edu-' + edu.id + '-outof')"
                              (blur)="validateSingleField('education', 'edu-' + edu.id + '-outof')"
                            />
                            @if (stepError('edu-' + edu.id + '-outof'); as err) {
                              <span class="rb-error">{{ err }}</span>
                            }
                          </div>
                        </div>

                        <div class="rb-field">
                          <label [attr.for]="'edu-details-' + edu.id" class="rb-field-label">Coursework / honors (optional)</label>
                          <input
                            [id]="'edu-details-' + edu.id"
                            type="text"
                            hlmInput
                            class="rb-input"
                            placeholder="Enter relevant coursework or honors (optional)"
                            [value]="edu.details"
                            (input)="updateEdu(edu.id, { details: $any($event.target).value })"
                          />
                        </div>
                      </article>
                    }
                  } @else {
                    <div class="rb-empty-box" [class.is-invalid]="!!stepError('educationEmpty')">
                      <p class="rb-field-hint">No education entries added yet.</p>
                      <button type="button" hlmBtn variant="outline" size="sm" (click)="addNewEducation()">
                        + Add education
                      </button>
                    </div>
                  }
                </section>
              }

              <!-- SKILLS -->
              @case ('skills') {
                <section class="rb-section-stack" aria-labelledby="step-skills-heading">
                  <div class="rb-card-head">
                    <div>
                      <h2 id="step-skills-heading" class="rb-card-title">
                        {{ state.countryRule().skillsHeadingLabel }}
                      </h2>
                      <p class="rb-field-hint">Type comma-separated skills or tap suggestions.</p>
                    </div>
                    <span class="rb-muted-count">{{ data().skills.length }} added</span>
                  </div>

                  <div class="rb-skill-input-row">
                    <label for="rb-skill-input" class="rb-sr-only">Add skills</label>
                    <input
                      id="rb-skill-input"
                      type="text"
                      hlmInput
                      class="rb-input"
                      placeholder="Add skills separated by commas"
                      [value]="skillDraft()"
                      (input)="skillDraft.set($any($event.target).value)"
                      (keydown.enter)="onSkillEnter($event)"
                    />
                    <button type="button" hlmBtn variant="outline" (click)="commitSkills()">
                      Add
                    </button>
                  </div>

                  @if (suggestedSkills().length > 0) {
                    <div class="rb-field">
                      <span class="rb-field-label">Suggested for {{ data().personal.targetRole || 'your role' }}</span>
                      <div class="rb-inline-chips">
                        @for (sug of suggestedSkills(); track sug) {
                          <app-tool-chip
                            [label]="'+ ' + sug"
                            [active]="false"
                            (clicked)="addSuggestedSkill(sug)"
                          />
                        }
                      </div>
                    </div>
                  }

                  @if (data().skills.length > 0) {
                    <div class="rb-skill-tags" role="list" aria-label="Added skills">
                      @for (skill of data().skills; track skill) {
                        <span role="listitem" hlmBadge variant="secondary" class="rb-skill-badge">
                          <span>{{ skill }}</span>
                          <button
                            type="button"
                            class="rb-tag-remove rb-danger-hover"
                            [attr.aria-label]="'Remove skill ' + skill"
                            (click)="state.removeSkill(skill)"
                          >
                            ×
                          </button>
                        </span>
                      }
                    </div>
                  }
                  @if (unknownSkillsNotice(); as skillWarn) {
                    <span class="rb-warn-hint">{{ skillWarn }}</span>
                  }
                </section>
              }

              <!-- PROJECTS -->
              @case ('projects') {
                <section class="rb-section-stack" aria-labelledby="step-projects-heading">
                  <div class="rb-card-head">
                    <div>
                      <h2 id="step-projects-heading" class="rb-card-title">
                        {{ state.countryRule().projectsHeadingLabel }}
                      </h2>
                      <p class="rb-field-hint">Optional — highlight relevant hands-on builds.</p>
                    </div>
                  </div>

                  @if (!state.includeProjects() && data().projects.length === 0) {
                    <div class="rb-empty-box">
                      <p class="rb-field-hint">
                        Projects are optional for experienced candidates. Want to include any?
                      </p>
                      <button type="button" hlmBtn variant="outline" size="sm" (click)="optInProjects()">
                        Include projects
                      </button>
                    </div>
                  } @else if (data().projects.length > 0) {
                    <div class="rb-entry-tabs">
                      <div class="rb-entry-chips">
                        @for (proj of data().projects; track proj.id; let i = $index) {
                          <app-tool-chip
                            [label]="proj.name.trim() || 'Project ' + (i + 1)"
                            [active]="activeProjIndex() === i"
                            (clicked)="activeProjIndex.set(i)"
                          />
                        }
                      </div>
                      <button
                        type="button"
                        hlmBtn
                        variant="outline"
                        size="sm"
                        class="rb-add-right-btn"
                        (click)="addNewProject()"
                      >
                        + Add another project
                      </button>
                    </div>

                    @if (currentProject(); as proj) {
                      <article class="rb-entry-card">
                        <div class="rb-entry-head">
                          <span class="rb-entry-num">Project #{{ activeProjIndex() + 1 }}</span>
                          <button
                            type="button"
                            hlmBtn
                            variant="ghost"
                            size="icon-sm"
                            class="rb-danger-hover"
                            aria-label="Remove project"
                            (click)="removeCurrentProject(proj.id)"
                          >
                            <ts-icon name="trash-2" [size]="14" tone="inherit" />
                          </button>
                        </div>

                        <div class="rb-grid-2">
                          <div class="rb-field">
                            <label [attr.for]="'proj-name-' + proj.id" class="rb-field-label">
                              Project name <span class="rb-req" aria-hidden="true">*</span>
                            </label>
                            <input
                              [id]="'proj-name-' + proj.id"
                              type="text"
                              hlmInput
                              required
                              class="rb-input"
                              placeholder="Enter project name"
                              [value]="proj.name"
                              [class.is-invalid]="!!stepError('proj-' + proj.id + '-name')"
                              [attr.aria-invalid]="!!stepError('proj-' + proj.id + '-name')"
                              (input)="updateProj(proj.id, { name: $any($event.target).value }, 'proj-' + proj.id + '-name')"
                              (blur)="validateSingleField('projects', 'proj-' + proj.id + '-name')"
                            />
                            @if (stepError('proj-' + proj.id + '-name'); as err) {
                              <span class="rb-error">{{ err }}</span>
                            }
                          </div>

                          <div class="rb-field">
                            <label [attr.for]="'proj-stack-' + proj.id" class="rb-field-label">Tech / tools</label>
                            <input
                              [id]="'proj-stack-' + proj.id"
                              type="text"
                              hlmInput
                              class="rb-input"
                              placeholder="Enter technologies used"
                              [value]="proj.techStack"
                              (input)="updateProj(proj.id, { techStack: $any($event.target).value })"
                            />
                          </div>
                        </div>

                        <div class="rb-field">
                          <label [attr.for]="'proj-link-' + proj.id" class="rb-field-label">URL</label>
                          <input
                            [id]="'proj-link-' + proj.id"
                            type="url"
                            hlmInput
                            inputmode="url"
                            autocapitalize="none"
                            spellcheck="false"
                            class="rb-input"
                            placeholder="Enter project URL"
                            [value]="proj.link"
                            [class.is-invalid]="!!stepError('proj-' + proj.id + '-link')"
                            [attr.aria-invalid]="!!stepError('proj-' + proj.id + '-link')"
                            (input)="updateProj(proj.id, { link: $any($event.target).value }, 'proj-' + proj.id + '-link')"
                            (blur)="validateSingleField('projects', 'proj-' + proj.id + '-link')"
                          />
                          @if (stepError('proj-' + proj.id + '-link'); as err) {
                            <span class="rb-error">{{ err }}</span>
                          }
                        </div>

                        <label class="rb-check-row">
                          <input
                            type="checkbox"
                            [checked]="proj.isCurrent"
                            (change)="updateProj(proj.id, { isCurrent: $any($event.target).checked, endDate: '' }, 'proj-' + proj.id + '-dates')"
                          />
                          <span>Currently in progress</span>
                        </label>

                        <div class="rb-dates-row" [class.is-single]="proj.isCurrent">
                          <div class="rb-field">
                            <label [attr.for]="'proj-start-' + proj.id" class="rb-field-label">Start</label>
                            <input
                              [id]="'proj-start-' + proj.id"
                              type="month"
                              hlmInput
                              class="rb-input"
                              [value]="proj.startDate"
                              [class.is-invalid]="isInverted(proj.startDate, proj.endDate, proj.isCurrent) || !!stepError('proj-' + proj.id + '-dates')"
                              [attr.aria-invalid]="isInverted(proj.startDate, proj.endDate, proj.isCurrent) || !!stepError('proj-' + proj.id + '-dates')"
                              (input)="updateProj(proj.id, { startDate: $any($event.target).value }, 'proj-' + proj.id + '-dates')"
                            />
                          </div>
                          @if (!proj.isCurrent) {
                            <div class="rb-field">
                              <label [attr.for]="'proj-end-' + proj.id" class="rb-field-label">End</label>
                              <input
                                [id]="'proj-end-' + proj.id"
                                type="month"
                                hlmInput
                                class="rb-input"
                                [value]="proj.endDate"
                                [class.is-invalid]="isInverted(proj.startDate, proj.endDate, proj.isCurrent) || !!stepError('proj-' + proj.id + '-dates')"
                                [attr.aria-invalid]="isInverted(proj.startDate, proj.endDate, proj.isCurrent) || !!stepError('proj-' + proj.id + '-dates')"
                                (input)="updateProj(proj.id, { endDate: $any($event.target).value }, 'proj-' + proj.id + '-dates')"
                              />
                            </div>
                          }
                        </div>

                        @if (isInverted(proj.startDate, proj.endDate, proj.isCurrent) || stepError('proj-' + proj.id + '-dates')) {
                          <span class="rb-error">End date cannot be earlier than start date.</span>
                        }

                        <div class="rb-field">
                          <label [attr.for]="'proj-bullets-' + proj.id" class="rb-field-label">Bullets (one per line)</label>
                          <textarea
                            [id]="'proj-bullets-' + proj.id"
                            rows="3"
                            class="rb-textarea"
                            placeholder="Describe one key outcome per line"
                            [value]="proj.bullets.join('\n')"
                            [class.is-invalid]="!!stepError('proj-' + proj.id + '-bullets')"
                            [attr.aria-invalid]="!!stepError('proj-' + proj.id + '-bullets')"
                            (paste)="blockPromptPaste($event, 'Project bullets')"
                            (input)="onBulletsInput('projects', proj.id, $any($event.target).value)"
                            (blur)="validateSingleField('projects', 'proj-' + proj.id + '-bullets')"
                          ></textarea>
                          @if (stepError('proj-' + proj.id + '-bullets'); as err) {
                            <span class="rb-error">{{ err }}</span>
                          } @else if (longBulletWarning(proj.bullets); as warnMsg) {
                            <span class="rb-warn-hint">{{ warnMsg }}</span>
                          }
                        </div>
                      </article>
                    }
                  } @else {
                    <div class="rb-empty-box">
                      <p class="rb-field-hint">No projects added yet.</p>
                      <button type="button" hlmBtn variant="outline" size="sm" (click)="addNewProject()">
                        + Add project
                      </button>
                    </div>
                  }
                </section>
              }

              <!-- CERTIFICATIONS -->
              @case ('certifications') {
                <section class="rb-section-stack" aria-labelledby="step-certs-heading">
                  <div class="rb-card-head">
                    <div>
                      <h2 id="step-certs-heading" class="rb-card-title">
                        {{ state.countryRule().certificationsHeadingLabel }}
                      </h2>
                      <p class="rb-field-hint">Optional — add relevant licenses or certifications.</p>
                    </div>
                  </div>

                  @if (data().certifications.length > 0) {
                    <div class="rb-entry-tabs">
                      <div class="rb-entry-chips">
                        @for (cert of data().certifications; track cert.id; let i = $index) {
                          <app-tool-chip
                            [label]="cert.name.trim() || 'Certification ' + (i + 1)"
                            [active]="activeCertIndex() === i"
                            (clicked)="activeCertIndex.set(i)"
                          />
                        }
                      </div>
                      <button
                        type="button"
                        hlmBtn
                        variant="outline"
                        size="sm"
                        class="rb-add-right-btn"
                        (click)="addNewCertification()"
                      >
                        + Add another certification
                      </button>
                    </div>

                    @if (currentCertification(); as cert) {
                      <article class="rb-entry-card">
                        <div class="rb-entry-head">
                          <span class="rb-entry-num">Certification #{{ activeCertIndex() + 1 }}</span>
                          <button
                            type="button"
                            hlmBtn
                            variant="ghost"
                            size="icon-sm"
                            class="rb-danger-hover"
                            aria-label="Remove certification"
                            (click)="removeCurrentCertification(cert.id)"
                          >
                            <ts-icon name="trash-2" [size]="14" tone="inherit" />
                          </button>
                        </div>

                        <div class="rb-grid-2">
                          <div class="rb-field">
                            <label [attr.for]="'cert-name-' + cert.id" class="rb-field-label">
                              Name <span class="rb-req" aria-hidden="true">*</span>
                            </label>
                            <input
                              [id]="'cert-name-' + cert.id"
                              type="text"
                              hlmInput
                              required
                              class="rb-input"
                              placeholder="Enter certification name"
                              [value]="cert.name"
                              [class.is-invalid]="!!stepError('cert-' + cert.id + '-name')"
                              [attr.aria-invalid]="!!stepError('cert-' + cert.id + '-name')"
                              (input)="updateCert(cert.id, { name: $any($event.target).value }, 'cert-' + cert.id + '-name')"
                              (blur)="validateSingleField('certifications', 'cert-' + cert.id + '-name')"
                            />
                            @if (stepError('cert-' + cert.id + '-name'); as err) {
                              <span class="rb-error">{{ err }}</span>
                            }
                          </div>

                          <div class="rb-field">
                            <label [attr.for]="'cert-issuer-' + cert.id" class="rb-field-label">Issuer</label>
                            <input
                              [id]="'cert-issuer-' + cert.id"
                              type="text"
                              hlmInput
                              class="rb-input"
                              placeholder="Enter issuing organization"
                              [value]="cert.issuer"
                              (input)="updateCert(cert.id, { issuer: $any($event.target).value })"
                            />
                          </div>

                          <div class="rb-field">
                            <label [attr.for]="'cert-date-' + cert.id" class="rb-field-label">Issued</label>
                            <input
                              [id]="'cert-date-' + cert.id"
                              type="month"
                              hlmInput
                              class="rb-input"
                              [value]="cert.issueDate"
                              (input)="updateCert(cert.id, { issueDate: $any($event.target).value })"
                            />
                          </div>

                          <div class="rb-field">
                            <label [attr.for]="'cert-id-' + cert.id" class="rb-field-label">Credential ID</label>
                            <input
                              [id]="'cert-id-' + cert.id"
                              type="text"
                              hlmInput
                              class="rb-input"
                              placeholder="Enter credential ID (optional)"
                              [value]="cert.credentialId"
                              (input)="updateCert(cert.id, { credentialId: $any($event.target).value })"
                            />
                          </div>
                        </div>

                        <div class="rb-field">
                          <label [attr.for]="'cert-url-' + cert.id" class="rb-field-label">Credential URL (optional)</label>
                          <input
                            [id]="'cert-url-' + cert.id"
                            type="url"
                            hlmInput
                            inputmode="url"
                            autocapitalize="none"
                            spellcheck="false"
                            class="rb-input"
                            placeholder="Enter verification URL (optional)"
                            [value]="cert.credentialUrl ?? ''"
                            [class.is-invalid]="!!stepError('cert-' + cert.id + '-url')"
                            [attr.aria-invalid]="!!stepError('cert-' + cert.id + '-url')"
                            (input)="updateCert(cert.id, { credentialUrl: $any($event.target).value }, 'cert-' + cert.id + '-url')"
                            (blur)="validateSingleField('certifications', 'cert-' + cert.id + '-url')"
                          />
                          @if (stepError('cert-' + cert.id + '-url'); as err) {
                            <span class="rb-error">{{ err }}</span>
                          }
                        </div>
                      </article>
                    }
                  } @else {
                    <div class="rb-empty-box">
                      <p class="rb-field-hint">No certifications added yet.</p>
                      <button type="button" hlmBtn variant="outline" size="sm" (click)="addNewCertification()">
                        + Add certification
                      </button>
                    </div>
                  }
                </section>
              }

              <!-- REVIEW & TEMPLATE -->
              @case ('review') {
                <app-resume-review-step (jumpToStep)="jumpToStep($event)" />
              }
            }
          </div>

          <!-- COMBINED BACK / SKIP / NEXT FOOTER INSIDE STEP CARD -->
          <footer class="rb-card-footer">
            <button
              type="button"
              hlmBtn
              variant="outline"
              [disabled]="state.currentStepIndex() === 0"
              (click)="goBack()"
            >
              <ts-icon name="arrow-left" [size]="15" tone="inherit" />
              Back
            </button>

            <div class="rb-footer-right">
              @if (canSkipCurrentStep()) {
                <button type="button" hlmBtn variant="ghost" (click)="skipCurrentStep()">
                  Skip for now
                </button>
              }
              <button type="button" hlmBtn (click)="goNext()">
                {{ state.currentStepId() === 'review' ? 'Finish & Preview' : 'Next' }}
                <ts-icon name="arrow-right" [size]="15" tone="inherit" />
              </button>
            </div>
          </footer>
        </main>
        </div>
      </div>
    </div>
  `,
  styles: [RESUME_SHARED_STYLES, `
    :host {
      display: block;
      width: 100%;
    }

    /* Fit entire layout cleanly inside 100dvh with bottom breathing margin */
    .rb-wizard-shell {
      max-width: 1060px;
      margin: 0 auto;
      padding: 4px 4px 12px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      height: calc(100dvh - 124px);
      min-height: 520px;
      overflow: visible;
    }

    .rb-header {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-shrink: 0;
    }

    .rb-header-left {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .rb-title-stack {
      display: flex;
      align-items: baseline;
      gap: 10px;
      flex-wrap: wrap;
    }

    .rb-page-title {
      margin: 0;
      font-size: 20px;
      font-weight: 700;
      letter-spacing: -0.02em;
      color: var(--text);
      outline: none;
    }

    .rb-save-status {
      font-size: 12px;
      color: var(--text-3);
    }

    .rb-header-actions {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    /* Single unified workbench frame holding toolbar, step tree, and active form */
    .rb-workbench-card {
      flex: 1 1 0%;
      min-height: 0;
      display: flex;
      flex-direction: column;
      border-radius: var(--ts-radius-inner, 16px);
      border: 1px solid var(--border);
      background: var(--shell-card, var(--surface));
      overflow: visible;
    }

    /* Compact single-row attached toolbar */
    .rb-toolbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 8px 16px;
      border-bottom: 1px solid var(--border);
      background: transparent;
      flex-shrink: 0;
      flex-wrap: wrap;
    }

    .rb-toolbar-left {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .rb-toolbar-label {
      font-size: 12px;
      font-weight: 600;
      color: var(--text-2);
    }

    .rb-clear-btn {
      margin-left: auto;
      color: var(--text-2);
    }

    .rb-duplicate-inline {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      flex-wrap: nowrap;
    }

    .rb-toolbar-input,
    input.spartan-input.rb-input.rb-toolbar-input {
      width: 210px !important;
      flex: 0 0 210px !important;
      height: 34px !important;
      min-height: 34px !important;
      padding: 6px 10px !important;
      font-size: 13px !important;
      border-radius: 9px !important;
    }

    .rb-menu-divider {
      height: 1px;
      margin: 6px 0;
      background: var(--border);
    }

    .rb-menu-rename {
      display: flex;
      align-items: center;
      gap: 6px;
      padding-top: 2px;
    }

    .rb-sample-alert {
      margin-bottom: 14px;
    }

    .rb-sample-alert-body {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    /* Attached 2-column workspace separated by crisp hairline border */
    .rb-workspace-grid {
      flex: 1 1 0%;
      min-height: 0;
      display: grid;
      grid-template-columns: 236px minmax(0, 1fr);
      gap: 0;
      align-items: stretch;
      overflow: visible;
    }

    /* LEFT VERTICAL ANIMATED CHAIN STEPPER (attached inside workbench card) */
    .rb-chain-panel {
      padding: 14px 12px;
      border-right: 1px solid var(--border);
      background: var(--ts-surface-inset, rgba(15, 23, 42, 0.018));
      border-bottom-left-radius: var(--ts-radius-inner, 16px);
      display: flex;
      flex-direction: column;
      gap: 12px;
      min-height: 0;
      overflow-y: auto;
      --rb-node-solid-bg: #ffffff;
      --rb-node-done-bg: #e8f0fe;
    }

    :host-context([data-theme="dark"]) .rb-chain-panel {
      background: rgba(255, 255, 255, 0.02);
      --rb-node-solid-bg: #18181b;
      --rb-node-done-bg: #172554;
    }

    .rb-chain-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0 4px;
    }

    .rb-chain-count {
      font-size: 12px;
      font-weight: 700;
      color: var(--accent-strong, var(--accent));
    }

    .rb-chain-pct {
      font-size: 12px;
      font-weight: 600;
      color: var(--text-3);
    }

    .rb-chain-list {
      position: relative;
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    /* Vertical animated connector line (strictly behind opaque circle nodes) */
    .rb-chain-track {
      position: absolute;
      left: 19px;
      top: 18px;
      bottom: 18px;
      width: 2px;
      z-index: 1;
      background: var(--border);
      border-radius: 999px;
      overflow: hidden;
      pointer-events: none;
    }

    .rb-chain-fill {
      width: 100%;
      background: var(--accent);
      border-radius: 999px;
      transition: height 360ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    .rb-chain-row {
      position: relative;
      z-index: 2;
    }

    .rb-chain-btn {
      width: 100%;
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 6px 8px;
      border-radius: 10px;
      border: 0;
      background: transparent;
      color: var(--text-2);
      text-align: left;
      cursor: pointer;
      transition: background-color 180ms ease, color 180ms ease;
    }

    .rb-chain-btn:hover:not(:disabled) {
      background: var(--surface-hover, rgba(15, 23, 42, 0.04));
    }

    .rb-chain-btn:disabled {
      opacity: 0.48;
      cursor: not-allowed;
    }

    .rb-chain-node {
      position: relative;
      z-index: 3;
      box-sizing: border-box;
      width: 24px;
      height: 24px;
      border-radius: 999px;
      border: 2px solid var(--border-strong, var(--border));
      background: var(--rb-node-solid-bg, #ffffff);
      color: var(--text-2);
      font-size: 11px;
      font-weight: 700;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      transition: transform 240ms cubic-bezier(0.22, 1, 0.36, 1),
                  background-color 220ms ease,
                  border-color 220ms ease,
                  box-shadow 240ms ease,
                  color 220ms ease;
    }

    .rb-chain-btn.is-active {
      background: var(--accent-soft);
      color: var(--text);
    }

    .rb-chain-btn.is-active .rb-chain-node {
      background: var(--accent);
      border-color: var(--accent);
      color: var(--accent-ink, #ffffff);
      transform: scale(1.06);
      box-shadow: 0 0 0 4px var(--accent-soft);
      animation: rbNodePulse 2s ease-in-out infinite;
    }

    .rb-chain-btn.is-done .rb-chain-node {
      background: var(--rb-node-done-bg, #e8f0fe);
      border-color: var(--accent);
      color: var(--accent-strong, var(--accent));
      animation: rbNodePop 260ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    .rb-chain-btn.is-done .rb-chain-title {
      color: var(--text);
    }

    .rb-skip-dot {
      width: 6px;
      height: 6px;
      border-radius: 999px;
      background: var(--text-3);
    }

    .rb-chain-text {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      flex: 1;
      min-width: 0;
    }

    .rb-chain-title {
      font-size: 13px;
      font-weight: 600;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .rb-chain-tag {
      font-size: 10px;
      font-weight: 600;
      color: var(--text-3);
    }

    @keyframes rbNodePulse {
      0%, 100% { box-shadow: 0 0 0 3px var(--accent-soft); }
      50% { box-shadow: 0 0 0 6px var(--accent-soft); }
    }

    @keyframes rbNodePop {
      0% { transform: scale(0.8); }
      60% { transform: scale(1.12); }
      100% { transform: scale(1); }
    }

    /* RIGHT ATTACHED STEP PANE */
    .rb-step-card {
      display: flex;
      flex-direction: column;
      min-height: 0;
      overflow: visible;
    }

    .rb-card-body {
      flex: 1 1 0%;
      min-height: 0;
      overflow-y: auto;
      padding: 18px 22px;
    }

    .rb-card-body.has-open-popover {
      overflow: visible;
    }

    .rb-section-stack {
      display: flex;
      flex-direction: column;
      gap: 14px;
      animation: rbStepFade 220ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    @keyframes rbStepFade {
      from {
        opacity: 0;
        transform: translateY(4px);
      }
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }

    .rb-card-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }

    .rb-card-title {
      margin: 0;
      font-size: 17px;
      font-weight: 700;
      color: var(--text);
    }

    .rb-required-legend {
      font-size: 12px;
      color: var(--text-2);
    }

    .rb-req {
      color: var(--danger, #dc2626);
      font-weight: 700;
    }

    .rb-muted-count,
    .rb-field-hint {
      margin: 0;
      font-size: 12px;
      color: var(--text-2);
      line-height: 1.4;
    }

    .rb-choice-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
    }

    .rb-choice-card {
      text-align: left;
      padding: 11px 14px;
      border-radius: var(--ts-radius-control, 12px);
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--surface-2));
      color: var(--text);
      display: flex;
      align-items: center;
      cursor: pointer;
      transition: border-color 150ms ease, background-color 150ms ease;
    }

    .rb-choice-card strong {
      font-size: 13px;
      font-weight: 600;
    }

    .rb-choice-card.is-selected {
      border-color: var(--accent);
      background: var(--accent-soft);
      color: var(--accent-strong, var(--accent));
    }

    .rb-dropdown-trigger {
      width: 100%;
      min-height: 42px;
      padding: 8px 14px;
      border-radius: var(--ts-radius-control, 12px);
      border: 1px solid rgba(15, 23, 42, 0.22);
      background: var(--ts-surface-raised, #ffffff);
      color: var(--text);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      cursor: pointer;
      font-size: 14px;
    }

    :host-context([data-theme="dark"]) .rb-dropdown-trigger {
      background: #141416;
      border-color: rgba(255, 255, 255, 0.2);
    }

    .rb-dropdown-val {
      display: inline-flex;
      align-items: center;
      gap: 8px;
    }

    .rb-country-fmt {
      font-size: 11px;
      font-weight: 600;
      padding: 2px 7px;
      border-radius: 999px;
      background: var(--accent-soft);
      color: var(--accent-strong, var(--accent));
    }

    .rb-chevron {
      transition: transform 180ms ease;
    }

    .rb-chevron.is-open {
      transform: rotate(180deg);
    }

    .rb-menu-search {
      height: 36px !important;
      min-height: 36px !important;
    }

    .rb-grid-2 {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
    }

    .rb-dates-row {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
    }

    .rb-dates-row.is-single {
      grid-template-columns: minmax(0, 260px);
    }

    .rb-field {
      display: flex;
      flex-direction: column;
      gap: 5px;
    }

    .rb-field-label {
      font-size: 13px;
      font-weight: 600;
      color: var(--text);
    }

    .rb-error {
      font-size: 12px;
      font-weight: 500;
      color: #dc2626;
    }

    :host-context([data-theme="dark"]) .rb-error {
      color: #f87171;
    }

    .rb-warn-hint {
      font-size: 12px;
      font-weight: 500;
      color: #b45309;
    }

    :host-context([data-theme="dark"]) .rb-warn-hint {
      color: #fbbf24;
    }

    .rb-jp-box, .rb-coach-box {
      padding: 12px 14px;
      border-radius: 12px;
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--surface-2));
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .rb-jp-title {
      font-size: 12.5px;
      font-weight: 700;
      color: var(--text);
    }

    .rb-coach-head {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: 6px;
      font-size: 12px;
    }

    .rb-coach-head span {
      font-size: 11px;
      color: var(--text-3);
    }

    .rb-coach-item {
      padding-top: 6px;
      border-top: 1px solid var(--border);
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .rb-coach-item small {
      font-size: 11px;
      color: var(--text-2);
    }

    .rb-coach-new {
      font-size: 12px;
      font-weight: 600;
      color: var(--text);
    }

    .rb-coach-btns {
      display: flex;
      gap: 6px;
    }

    .rb-example-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }

    .rb-entry-tabs {
      display: flex;
      flex-wrap: nowrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }

    .rb-entry-chips,
    .rb-inline-chips {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      min-width: 0;
    }

    .rb-entry-chips {
      flex: 1;
    }

    .rb-add-right-btn {
      flex-shrink: 0;
      margin-left: auto;
    }

    .rb-entry-card {
      padding: 12px 14px;
      border-radius: var(--ts-radius-control, 12px);
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--surface-2));
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .rb-entry-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    .rb-entry-num {
      font-size: 12px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--text-2);
    }

    .rb-entry-actions {
      display: flex;
      align-items: center;
      gap: 2px;
    }

    .rb-check-row {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      font-size: 13px;
      color: var(--text-2);
      cursor: pointer;
    }

    .rb-empty-box {
      padding: 14px 16px;
      border-radius: var(--ts-radius-control, 12px);
      border: 1px dashed var(--border);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }

    .rb-empty-box.is-invalid {
      border-color: #dc2626;
      background: rgba(220, 38, 38, 0.05);
    }

    .rb-skill-input-row {
      display: flex;
      gap: 8px;
      align-items: center;
    }

    .rb-skill-tags {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }

    .rb-skill-badge {
      gap: 6px;
      padding: 4px 10px;
      font-size: 13px;
    }

    .rb-tag-remove {
      background: transparent;
      border: 0;
      color: inherit;
      font-size: 15px;
      line-height: 1;
      padding: 0 2px;
      cursor: pointer;
    }

    .rb-photo-card {
      padding: 16px;
      border-radius: var(--ts-radius-control, 12px);
      border: 1px dashed var(--border-strong, var(--border));
      background: var(--ts-surface-inset, var(--surface-2));
      display: flex;
      align-items: center;
      gap: 16px;
      flex-wrap: wrap;
    }

    .rb-photo-preview,
    .rb-photo-placeholder {
      width: 76px;
      height: 76px;
      border-radius: var(--ts-radius-control, 12px);
      border: 1px solid var(--border);
      object-fit: cover;
      display: flex;
      align-items: center;
      justify-content: center;
      background: var(--shell-card, var(--surface));
      color: var(--text-3);
      flex-shrink: 0;
    }

    .rb-photo-body {
      flex: 1 1 220px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      align-items: flex-start;
    }

    .rb-photo-text {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .rb-photo-text strong {
      font-size: 13px;
      font-weight: 600;
      color: var(--text);
    }

    .rb-photo-text span {
      font-size: 12px;
      color: var(--text-2);
    }

    .rb-photo-actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }

    /* COMBINED STEP CARD FOOTER */
    .rb-card-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 12px 22px;
      border-top: 1px solid var(--border);
      border-bottom-right-radius: var(--ts-radius-inner, 16px);
      background: transparent;
      flex-shrink: 0;
    }

    .rb-footer-right {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    @media (max-width: 860px) {
      .rb-wizard-shell {
        height: auto;
        min-height: 0;
        overflow: visible;
      }

      .rb-workspace-grid {
        grid-template-columns: 1fr;
      }

      .rb-chain-panel {
        padding: 10px 12px;
        border-right: 0;
        border-bottom: 1px solid var(--border);
        border-bottom-left-radius: 0;
      }

      .rb-chain-track {
        display: none;
      }

      .rb-chain-list {
        flex-direction: row;
        overflow-x: auto;
        gap: 6px;
      }

      .rb-chain-btn {
        padding: 5px 10px;
      }
    }

    @media (max-width: 640px) {
      .rb-grid-2,
      .rb-choice-grid,
      .rb-dates-row,
      .rb-dates-row.is-single {
        grid-template-columns: 1fr;
      }

      .rb-duplicate-inline,
      .rb-entry-tabs {
        flex-wrap: wrap;
      }

      .rb-clear-btn {
        margin-left: 0;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .rb-chain-fill,
      .rb-chain-node,
      .rb-section-stack {
        animation: none !important;
        transition: none !important;
      }
    }
  `],
})
export class ResumeInputComponent {
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService, { optional: true });
  private readonly destroyRef = inject(DestroyRef);
  readonly state = inject(ResumeStateService);

  private readonly nowMs = signal(Date.now());
  readonly data = this.state.resumeData;
  readonly careerStages = CAREER_STAGE_OPTIONS;

  constructor() {
    const timer = setInterval(() => this.nowMs.set(Date.now()), 15000);
    this.destroyRef.onDestroy(() => clearInterval(timer));
    effect(() => {
      if (this.state.importPanelRequested()) {
        this.state.consumeImportPanelRequest();
        this.showImportPanel.set(true);
      }
    });
  }

  readonly skillDraft = signal('');
  readonly countrySearch = signal('');
  readonly countryMenuOpen = signal(false);
  readonly versionMenuOpen = signal(false);
  readonly versionRenameDraft = signal(this.state.activeVersion().name);
  readonly isDuplicatingVersion = signal(false);
  readonly duplicateNameDraft = signal('');
  readonly showImportPanel = signal(false);
  readonly stepErrors = signal<Record<string, string>>({});

  readonly activeExpIndex = signal(0);
  readonly activeEduIndex = signal(0);
  readonly activeProjIndex = signal(0);
  readonly activeCertIndex = signal(0);

  readonly visibleNavSteps = computed<WizardStepId[]>(() =>
    this.state.flowSteps().filter((id) => id !== 'preview')
  );

  readonly progressPercent = computed(() => {
    const total = this.state.flowSteps().length;
    if (total <= 1) return 100;
    return Math.round(((this.state.currentStepIndex() + 1) / total) * 100);
  });

  readonly chainFillPercent = computed(() => {
    const steps = this.visibleNavSteps();
    if (steps.length <= 1) return 100;
    const idx = Math.max(0, steps.indexOf(this.state.currentStepId()));
    return Math.round((idx / (steps.length - 1)) * 100);
  });

  readonly filteredCountries = computed(() => {
    const q = this.countrySearch().trim().toLowerCase();
    if (!q) return COUNTRY_OPTIONS;
    return COUNTRY_OPTIONS.filter((c) => c.name.toLowerCase().includes(q));
  });

  readonly educationRequired = computed(() => isEducationRequired(this.state.careerStage()));

  readonly currentExperience = computed(() => {
    const list = this.data().experience;
    if (list.length === 0) return null;
    return list[Math.min(this.activeExpIndex(), list.length - 1)];
  });

  readonly currentEducation = computed(() => {
    const list = this.data().education;
    if (list.length === 0) return null;
    return list[Math.min(this.activeEduIndex(), list.length - 1)];
  });

  readonly currentProject = computed(() => {
    const list = this.data().projects;
    if (list.length === 0) return null;
    return list[Math.min(this.activeProjIndex(), list.length - 1)];
  });

  readonly currentCertification = computed(() => {
    const list = this.data().certifications;
    if (list.length === 0) return null;
    return list[Math.min(this.activeCertIndex(), list.length - 1)];
  });

  readonly suggestedSkills = computed(() => {
    const existing = new Set(this.data().skills.map((s) => s.toLowerCase()));
    return getSuggestedSkillsForRole(this.data().personal.targetRole)
      .filter((s) => !existing.has(s.toLowerCase()))
      .slice(0, 8);
  });

  stepMeta(id: WizardStepId) {
    return WIZARD_STEP_META[id];
  }

  personalRule(field: keyof ReturnType<typeof this.state.countryRule>['personalFields']) {
    return this.state.countryRule().personalFields[field];
  }

  stepError(key: string): string | null {
    return this.stepErrors()[key] ?? null;
  }

  validateSingleField(step: WizardStepId, key: string): void {
    const allErrors = this.state.validateStep(step);
    this.stepErrors.update((prev) => {
      const next = { ...prev };
      if (allErrors[key]) {
        next[key] = allErrors[key];
      } else {
        delete next[key];
      }
      return next;
    });
  }

  clearErrorKey(key?: string): void {
    if (!key) return;
    this.stepErrors.update((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  canSkipCurrentStep(): boolean {
    const step = this.state.currentStepId();
    if (step === 'about' || step === 'personal' || step === 'review' || step === 'preview') {
      return false;
    }
    if (step === 'education' && this.educationRequired()) {
      return false;
    }
    return true;
  }

  canJumpTo(stepId: WizardStepId): boolean {
    const steps = this.state.flowSteps();
    const targetIdx = steps.indexOf(stepId);
    const curIdx = this.state.currentStepIndex();
    if (targetIdx <= curIdx) return true;
    return this.state.isStepCompleted(stepId) || this.state.isStepSkipped(stepId);
  }

  jumpToStep(stepId: WizardStepId): void {
    if (stepId === 'preview') {
      if (this.state.isSampleDataActive()) {
        this.toast?.warning('Please replace the sample details with your own information before previewing.');
        return;
      }
      void this.router.navigateByUrl(this.state.buildScreenUrl(this.router, 'output'));
      return;
    }
    this.stepErrors.set({});
    this.state.setCurrentStep(stepId);
  }

  goBack(): void {
    const steps = this.state.flowSteps();
    const idx = this.state.currentStepIndex();
    if (idx > 0) {
      this.stepErrors.set({});
      this.state.setCurrentStep(steps[idx - 1]);
    }
  }

  goNext(): void {
    const step = this.state.currentStepId();
    if ((step === 'personal' || step === 'review') && this.state.isSampleDataActive()) {
      this.toast?.warning('Please enter your own details instead of sample data before continuing.');
      return;
    }
    const errors = this.state.validateStep(step);
    if (Object.keys(errors).length > 0) {
      this.stepErrors.set(errors);
      return;
    }
    this.stepErrors.set({});
    this.state.markStepSkipped(step, false);

    const steps = this.state.flowSteps();
    const idx = this.state.currentStepIndex();
    const nextStep = steps[idx + 1];
    if (!nextStep || nextStep === 'preview') {
      void this.router.navigateByUrl(this.state.buildScreenUrl(this.router, 'output'));
      return;
    }
    this.state.setCurrentStep(nextStep);
  }

  skipCurrentStep(): void {
    const step = this.state.currentStepId();
    if (!this.canSkipCurrentStep()) return;
    this.stepErrors.set({});
    this.state.markStepSkipped(step, true);
    const steps = this.state.flowSteps();
    const idx = this.state.currentStepIndex();
    const nextStep = steps[idx + 1];
    if (!nextStep || nextStep === 'preview') {
      void this.router.navigateByUrl(this.state.buildScreenUrl(this.router, 'output'));
      return;
    }
    this.state.setCurrentStep(nextStep);
  }

  selectCareerStage(stage: CareerStage): void {
    this.state.setCareerStage(stage);
  }

  selectCountry(code: CountryCode): void {
    this.state.setCountry(code);
    this.countryMenuOpen.set(false);
    this.countrySearch.set('');
    this.stepErrors.set({});
  }

  onTargetRoleInput(val: string): void {
    if (looksLikePromptOrInstructions(val)) {
      this.stepErrors.update((prev) => ({
        ...prev,
        targetRole: 'Enter a job title, not prompt instructions.',
      }));
      return;
    }
    this.state.updatePersonal('targetRole', val);
    if (this.stepError('targetRole')) {
      this.validateSingleField('about', 'targetRole');
    }
  }

  onSummaryInput(val: string): void {
    this.state.updateSummary(val);
    if (looksLikePromptOrInstructions(val) || this.stepError('summary')) {
      this.validateSingleField('summary', 'summary');
    }
  }

  blockPromptPaste(event: ClipboardEvent, areaLabel: string): void {
    const pasted = event.clipboardData?.getData('text') ?? '';
    if (looksLikePromptOrInstructions(pasted)) {
      event.preventDefault();
      this.toast?.warning(`${areaLabel}: pasted prompt/instruction text was blocked.`);
    }
  }

  onBulletsInput(section: 'experience' | 'projects', id: string, raw: string): void {
    const bullets = this.splitBullets(raw);
    const errorKey = section === 'experience' ? `exp-${id}-bullets` : `proj-${id}-bullets`;
    if (section === 'experience') {
      this.updateExp(id, { bullets }, errorKey);
    } else {
      this.updateProj(id, { bullets }, errorKey);
    }
    if (looksLikePromptOrInstructions(raw)) {
      this.validateSingleField(section, errorKey);
    }
  }

  longBulletWarning(bullets: string[]): string | null {
    const dims = PAGE_DIMENSIONS_PT[this.state.pageSize()] ?? PAGE_DIMENSIONS_PT.a4;
    const tpl = this.state.templateSpec();
    const bulletMaxW = dims.width - 96 - 16;
    const count = bullets.filter(
      (b) => b.trim().length > 0 && wrapLayoutLines(b, bulletMaxW, tpl.pdfFontStyle, tpl.bodySizePt).length > 2
    ).length;
    if (count === 0) return null;
    return `${count} bullet${count === 1 ? ' wraps' : 's wrap'} past 2 lines — shorten for better ATS scannability.`;
  }

  onEduGpaInput(id: string, gpa: string): void {
    this.state.updateEducation(id, { gpa });
    this.validateSingleField('education', `edu-${id}-outof`);
  }

  unknownSkillsNotice(): string | null {
    const { unknownSkills } = sanitizeSkillsList(this.data().skills);
    if (unknownSkills.length === 0) return null;
    return `Unrecognized skill term${unknownSkills.length === 1 ? '' : 's'} (may lower ATS score): ${unknownSkills.slice(0, 4).join(', ')}`;
  }

  onPhoneInput(inputEl: HTMLInputElement): void {
    const raw = inputEl.value;
    const cleaned = sanitizePhoneInput(raw);
    const strippedChars = cleaned !== raw;
    if (strippedChars) {
      inputEl.value = cleaned;
    }
    this.state.updatePersonal('phone', cleaned);
    if (strippedChars) {
      this.stepErrors.update((prev) => ({
        ...prev,
        phone: 'Only digits (7–15), +, spaces, dashes, and parentheses are allowed.',
      }));
      return;
    }
    if (this.stepError('phone') || cleaned.replace(/\D/g, '').length > 15) {
      this.validateSingleField('personal', 'phone');
    }
  }

  updatePersonalField(
    field: 'fullName' | 'email' | 'phone' | 'city' | 'linkedin' | 'portfolio',
    value: string
  ): void {
    this.state.updatePersonal(field, value);
    if (this.stepError(field)) {
      this.validateSingleField('personal', field);
    }
  }

  onPhotoSelected(event: Event): void {
    const input = event.target as HTMLInputElement | null;
    const file = input?.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      this.toast?.warning('Please choose a photo smaller than 2 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        this.state.setPhotoDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  }

  insertSummaryExample(): void {
    const example = getSummaryExampleForStage(
      this.state.careerStage(),
      this.data().personal.targetRole
    );
    this.state.updateSummary(example);
  }

  skipNoExperience(): void {
    this.stepErrors.set({});
    this.state.markStepSkipped('experience', true);
    const steps = this.state.flowSteps();
    const idx = this.state.currentStepIndex();
    const nextStep = steps[idx + 1];
    if (nextStep && nextStep !== 'preview') {
      this.state.setCurrentStep(nextStep);
    }
  }

  addNewExperience(): void {
    this.state.addExperience();
    this.activeExpIndex.set(Math.max(0, this.data().experience.length - 1));
  }

  updateExp(id: string, patch: Record<string, unknown>, errorKey?: string): void {
    this.state.updateExperience(id, patch);
    if (errorKey && this.stepError(errorKey)) {
      this.validateSingleField('experience', errorKey);
    }
  }

  moveExp(dir: -1 | 1): void {
    const idx = this.activeExpIndex();
    const next = idx + dir;
    if (next < 0 || next >= this.data().experience.length) return;
    this.state.moveExperience(idx, dir);
    this.activeExpIndex.set(next);
  }

  removeCurrentExperience(id: string): void {
    this.state.removeExperience(id);
    this.activeExpIndex.set(Math.max(0, this.activeExpIndex() - 1));
  }

  addNewEducation(): void {
    this.state.addEducation();
    this.activeEduIndex.set(Math.max(0, this.data().education.length - 1));
    this.clearErrorKey('educationEmpty');
  }

  updateEdu(id: string, patch: Record<string, unknown>, errorKey?: string): void {
    this.state.updateEducation(id, patch);
    if (errorKey && this.stepError(errorKey)) {
      this.validateSingleField('education', errorKey);
    }
  }

  removeCurrentEducation(id: string): void {
    this.state.removeEducation(id);
    this.activeEduIndex.set(Math.max(0, this.activeEduIndex() - 1));
  }

  onSkillEnter(event: Event): void {
    const ke = event as KeyboardEvent;
    if (ke.isComposing) return;
    ke.preventDefault();
    this.commitSkills();
  }

  commitSkills(): void {
    const raw = this.skillDraft();
    if (looksLikePromptOrInstructions(raw)) {
      this.skillDraft.set('');
      this.toast?.warning('Prompt instructions cannot be added as skills.');
      return;
    }
    const result = this.state.addSkillsValidated(raw);
    this.skillDraft.set('');
    if (result.removedStray.length > 0) {
      this.toast?.warning(`Skipped stray word(s): ${result.removedStray.join(', ')}.`);
    }
    if (result.unknownSkills.length > 0) {
      this.toast?.info(`Added custom skill(s): ${result.unknownSkills.join(', ')}.`);
    } else if (result.added > 0) {
      this.toast?.success(`Added ${result.added} skill${result.added === 1 ? '' : 's'}.`);
    }
  }

  addSuggestedSkill(skill: string): void {
    this.state.addSkillsFromText(skill);
  }

  optInProjects(): void {
    this.state.setIncludeProjects(true);
    this.addNewProject();
  }

  addNewProject(): void {
    this.state.addProject();
    this.activeProjIndex.set(Math.max(0, this.data().projects.length - 1));
  }

  updateProj(id: string, patch: Record<string, unknown>, errorKey?: string): void {
    this.state.updateProject(id, patch);
    if (errorKey && this.stepError(errorKey)) {
      this.validateSingleField('projects', errorKey);
    }
  }

  removeCurrentProject(id: string): void {
    this.state.removeProject(id);
    this.activeProjIndex.set(Math.max(0, this.activeProjIndex() - 1));
  }

  addNewCertification(): void {
    this.state.addCertification();
    this.activeCertIndex.set(Math.max(0, this.data().certifications.length - 1));
  }

  updateCert(id: string, patch: Record<string, unknown>, errorKey?: string): void {
    this.state.updateCertification(id, patch);
    if (errorKey && this.stepError(errorKey)) {
      this.validateSingleField('certifications', errorKey);
    }
  }

  removeCurrentCertification(id: string): void {
    this.state.removeCertification(id);
    this.activeCertIndex.set(Math.max(0, this.activeCertIndex() - 1));
  }

  isInverted(start: string, end: string, isCurrent: boolean): boolean {
    return isDateRangeInverted(start, end, isCurrent);
  }

  splitBullets(raw: string): string[] {
    return raw.split('\n');
  }

  onSelectVersion(id: string): void {
    this.state.selectVersion(id);
    this.versionMenuOpen.set(false);
    this.versionRenameDraft.set(this.state.activeVersion().name);
    this.stepErrors.set({});
    this.activeExpIndex.set(0);
    this.activeEduIndex.set(0);
    this.activeProjIndex.set(0);
    this.activeCertIndex.set(0);
  }

  saveActiveVersionName(): void {
    const trimmed = this.versionRenameDraft().trim();
    if (!trimmed) {
      this.toast?.warning('Please enter a version name.');
      return;
    }
    this.state.renameActiveVersion(trimmed);
    this.versionMenuOpen.set(false);
    this.toast?.success(`Renamed version to "${trimmed}".`);
  }

  startDuplicateVersion(): void {
    const nextNum = this.state.versions().length + 1;
    const role = this.data().personal.targetRole.trim();
    this.duplicateNameDraft.set(role ? `${role} v${nextNum}` : `Role version ${nextNum}`);
    this.isDuplicatingVersion.set(true);
  }

  cancelDuplicateVersion(): void {
    this.isDuplicatingVersion.set(false);
    this.duplicateNameDraft.set('');
  }

  confirmDuplicateVersion(): void {
    const nextNum = this.state.versions().length + 1;
    const fallback = `Role version ${nextNum}`;
    const label = this.duplicateNameDraft().trim() || fallback;
    this.state.duplicateActiveVersion(label);
    this.versionRenameDraft.set(label);
    this.isDuplicatingVersion.set(false);
    this.duplicateNameDraft.set('');
    this.toast?.success(`Created "${label}".`);
  }

  deleteActiveVersion(): void {
    const name = this.state.activeVersion().name;
    this.state.deleteVersion(this.state.activeVersionId());
    this.versionRenameDraft.set(this.state.activeVersion().name);
    this.toast?.info(`Removed "${name}".`);
  }

  loadSample(): void {
    this.state.loadSampleResume();
    this.stepErrors.set({});
    this.toast?.info('Sample loaded for preview only — replace with your own original details.');
  }

  clearDraft(): void {
    this.state.resetActiveDraft();
    this.stepErrors.set({});
    this.activeExpIndex.set(0);
    this.activeEduIndex.set(0);
    this.activeProjIndex.set(0);
    this.activeCertIndex.set(0);
    this.toast?.info('Draft cleared.');
  }

  formatSavedTime(iso: string): string {
    return formatRelativeSavedTime(iso, this.nowMs());
  }

  goLanding(): void {
    void this.router.navigateByUrl(this.state.buildScreenUrl(this.router, ''));
  }

  goOutputDirect(): void {
    if (this.state.isSampleDataActive()) {
      this.toast?.warning('Please replace the sample details with your own original information before previewing.');
      return;
    }
    void this.router.navigateByUrl(this.state.buildScreenUrl(this.router, 'output'));
  }

  onResumeImported(data: ResumeData): void {
    this.state.importParsedResume(data);
    this.showImportPanel.set(false);
    this.stepErrors.set({});
    this.activeExpIndex.set(0);
    this.activeEduIndex.set(0);
    this.activeProjIndex.set(0);
    this.activeCertIndex.set(0);
  }

  bulletCoachForEntry(entryId: string): BulletSuggestion[] {
    return this.state
      .atsReport()
      .bulletSuggestions.filter((s) => s.entryId === entryId);
  }

  acceptCoachSuggestion(sug: BulletSuggestion): void {
    this.state.acceptBulletSuggestion(sug);
    this.toast?.success('Updated bullet wording.');
  }

  dismissCoachSuggestion(id: string): void {
    this.state.dismissBulletSuggestion(id);
  }
}
