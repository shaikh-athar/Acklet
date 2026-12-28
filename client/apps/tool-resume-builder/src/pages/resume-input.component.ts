// apps/tool-resume-builder/src/pages/resume-input.component.ts
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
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
import { ResumeAccordionSectionComponent } from '../components/resume-accordion-section.component';
import { ResumePreviewComponent } from '../components/resume-preview.component';
import { ResumePreviewZoomDialogComponent } from '../components/resume-preview-zoom-dialog.component';
import { ResumeTipModalComponent } from '../components/resume-tip-modal.component';
import { ResumeUploadImportComponent } from '../components/resume-upload-import.component';
import { COUNTRY_OPTIONS } from '../config/country-rules.config';
import {
  GUIDED_SECTIONS,
  GUIDED_SECTION_MAP,
  LOCAL_CITIES_BY_COUNTRY,
  LOCAL_DEGREE_SUGGESTIONS,
  LOCAL_ROLE_SUGGESTIONS,
  filterLocalSuggestions,
  type GuidedSectionId,
  type GuidedSectionMeta,
} from '../config/local-suggestions.config';
import { RESUME_SHARED_STYLES } from '../config/resume-shared.styles';
import {
  CAREER_STAGE_OPTIONS,
  getSuggestedSkillsForRole,
  getSummaryExampleForStage,
  isEducationRequired,
} from '../config/wizard-steps.config';
import type {
  BulletSuggestion,
  CareerStage,
  CountryCode,
  ResumeData,
  ResumeTemplateId,
  WizardStepId,
} from '../models/resume.models';
import { ResumeStateService } from '../services/resume-state.service';
import { formatRelativeSavedTime, isDateRangeInverted } from '../utils/date-format.util';
import { PAGE_DIMENSIONS_PT, wrapLayoutLines } from '../utils/resume-layout.util';
import {
  looksLikePromptOrInstructions,
  sanitizePhoneInput,
  sanitizeSkillsList,
} from '../utils/validation.util';
import { processProfilePhotoFile } from '../utils/photo-processor.util';

const DISMISSED_TIPS_STORAGE_KEY = 'acklet.resume-builder.dismissed-tips.v1';
const ACCORDION_STATE_STORAGE_KEY = 'acklet.resume-builder.accordion-state.v1';

const DEFAULT_ACCORDION_STATE: Record<GuidedSectionId, boolean> = {
  personal: true,
  summary: true,
  experience: true,
  education: true,
  skills: true,
  projects: false,
  certifications: false,
  photo: false,
};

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
    ResumeAccordionSectionComponent,
    ResumePreviewComponent,
    ResumePreviewZoomDialogComponent,
    ResumeTipModalComponent,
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

      <!-- VERSION BAR -->
      <section class="rb-workbench-bar" aria-label="Resume versions">
        <div class="rb-version-identity">
          <div class="rb-version-label-pill">
            <ts-icon name="layers" [size]="14" tone="inherit" />
            <span>Version</span>
            <span class="rb-version-count">{{ state.versions().length }}</span>
          </div>

          <ts-adaptive-dropdown
            [(isOpen)]="versionMenuOpen"
            [closeOnSelect]="false"
            ariaLabel="Switch or rename resume version"
            align="left"
            menuWidth="290px"
          >
            <button
              type="button"
              trigger
              class="rb-version-trigger"
              [attr.aria-expanded]="versionMenuOpen()"
              (click)="versionMenuOpen.set(!versionMenuOpen()); $event.stopPropagation()"
            >
              <span class="rb-version-name">{{ state.activeVersion().name }}</span>
              <span hlmBadge variant="secondary" class="rb-version-status">
                {{ state.versionStatus() }}
              </span>
              <ts-icon
                name="chevron-down"
                [size]="14"
                tone="inherit"
                class="rb-version-chevron"
                [class.is-open]="versionMenuOpen()"
              />
            </button>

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
        </div>

        <div class="rb-version-actions">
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

          <span class="rb-toolbar-sep" aria-hidden="true"></span>

          <div class="rb-version-danger-group">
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

            <button
              type="button"
              hlmBtn
              variant="ghost"
              size="sm"
              class="rb-clear-btn rb-danger-hover"
              (click)="clearDraft()"
            >
              <ts-icon name="rotate-ccw" [size]="14" tone="inherit" />
              Clear fields
            </button>
          </div>
        </div>
      </section>

      @if (isDraftEmpty()) {
        <p class="rb-empty-lead" data-testid="empty-draft-lead">
          Start with your details, or import a PDF or DOCX.
        </p>
      }

      <!-- 3-COLUMN GUIDED WORKSPACE: LEFT STEP RAIL | CENTER FORM SECTIONS | RIGHT LIVE PREVIEW -->
      <div class="rb-guided-grid">
        <!-- LEFT STEP RAIL (Desktop vertical; Mobile top horizontal stepper) -->
        <aside class="rb-step-rail" aria-label="Guided resume sections">
          <ol class="rb-rail-list">
            @for (sec of guidedSections; track sec.id) {
              @let active = activeSectionId() === sec.id;
              @let completed = isSectionCompleted(sec.id);
              @let hasErr = sectionHasError(sec.id);
              <li class="rb-rail-item">
                <button
                  type="button"
                  class="rb-rail-btn"
                  [class.is-active]="active"
                  [class.is-done]="completed && !active"
                  [class.has-error]="hasErr"
                  [attr.data-rail-step]="sec.id"
                  [attr.aria-current]="active ? 'step' : null"
                  (click)="navigateToSection(sec.id, true)"
                >
                  <span class="rb-rail-dot" aria-hidden="true">
                    @if (hasErr) {
                      <ts-icon name="alert-triangle" [size]="11" />
                    } @else if (completed) {
                      <ts-icon name="check" [size]="11" />
                    }
                  </span>
                  <span class="rb-rail-label">{{ sec.label }}</span>
                  @if (hasErr) {
                    <span class="rb-rail-warn-badge" title="Section has validation warnings" aria-label="Warning">
                      <ts-icon name="alert-triangle" [size]="12" />
                    </span>
                  }
                </button>
              </li>
            }
          </ol>

          <!-- PROGRESS RING AT BOTTOM OF RAIL -->
          <div class="rb-progress-ring-box" aria-label="Required fields completion">
            <div class="rb-ring-wrap">
              <svg class="rb-ring-svg" viewBox="0 0 44 44" aria-hidden="true">
                <circle class="rb-ring-track" cx="22" cy="22" r="18"></circle>
                <circle
                  class="rb-ring-fill"
                  cx="22"
                  cy="22"
                  r="18"
                  [attr.stroke-dasharray]="ringCircumference"
                  [attr.stroke-dashoffset]="ringDashOffset()"
                ></circle>
              </svg>
              <span class="rb-ring-pct" data-testid="required-progress-pct">
                {{ requiredProgressPercent() }}%
              </span>
            </div>
            <div class="rb-ring-caption">
              <strong>Required fields</strong>
              <span>{{ requiredCompletedCount() }} of {{ requiredTotalCount() }} ready</span>
            </div>
          </div>
        </aside>

        <!-- CENTER: ALL GUIDED COLLAPSIBLE FORM SECTIONS -->
        <main class="rb-sections-col">
          <!-- 1. PERSONAL + TARGET COUNTRY / ROLE -->
          <app-resume-accordion-section
            sectionId="personal"
            title="Personal details"
            [collapsedSummary]="sectionCollapsedSummary('personal')"
            [open]="isAccordionOpen('personal')"
            [completed]="isSectionCompleted('personal')"
            [hasError]="sectionHasError('personal')"
            [requiredMark]="true"
            (toggled)="toggleAccordionSection('personal')"
            (tipClicked)="openTipForSection('personal')"
          >
            <div class="rb-acc-subrow">
              <p class="rb-field-hint">{{ state.countryRule().conventionNote }}</p>
              <span class="rb-required-legend">
                <span class="rb-req" aria-hidden="true">*</span> Required
              </span>
            </div>

            <!-- Target Country & Target Role -->
            <div class="rb-grid-2">
              <div class="rb-field">
                <label class="rb-field-label">Target country</label>
                <ts-adaptive-dropdown
                  [(isOpen)]="countryMenuOpen"
                  [closeOnSelect]="false"
                  ariaLabel="Target country"
                  align="left"
                  menuWidth="300px"
                >
                  <button
                    type="button"
                    trigger
                    class="rb-dropdown-trigger"
                    [attr.aria-expanded]="countryMenuOpen()"
                    (click)="countryMenuOpen.set(!countryMenuOpen()); $event.stopPropagation()"
                  >
                    <span class="rb-dropdown-val">
                      <span>{{ state.countryRule().name }}</span>
                      <span class="rb-country-fmt">
                        {{ state.countryRule().defaultPageSize === 'a4' ? 'A4' : 'US Letter' }}
                      </span>
                    </span>
                    <ts-icon
                      name="chevron-down"
                      [size]="14"
                      tone="inherit"
                      class="rb-version-chevron"
                      [class.is-open]="countryMenuOpen()"
                    />
                  </button>

                  <div (click)="$event.stopPropagation()">
                    <label for="rb-country-search" class="rb-sr-only">Search countries</label>
                    <input
                      id="rb-country-search"
                      type="search"
                      hlmInput
                      class="rb-input rb-menu-search"
                      placeholder="Filter countries..."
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
              </div>

              <!-- Target role with local-only keyboard suggestions -->
              <div class="rb-field rb-suggest-anchor">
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
                  autocomplete="off"
                  role="combobox"
                  aria-autocomplete="list"
                  [attr.aria-expanded]="activeSuggestField() === 'targetRole' && roleSuggestions().length > 0"
                  aria-controls="rb-role-listbox"
                  [attr.aria-activedescendant]="activeSuggestionDomId('targetRole')"
                  class="rb-input"
                  placeholder="Enter your target job title"
                  [value]="data().personal.targetRole"
                  [class.is-invalid]="!!stepError('targetRole')"
                  [attr.aria-invalid]="!!stepError('targetRole')"
                  (focus)="onFieldFocus('personal', 'personal:targetRole', 'targetRole')"
                  (input)="onTargetRoleInput($any($event.target).value)"
                  (keydown)="onSuggestKeydown($event, 'targetRole', roleSuggestions())"
                  (blur)="onSuggestBlur('personal', 'targetRole', 'about')"
                />
                @if (activeSuggestField() === 'targetRole' && roleSuggestions().length > 0) {
                  <ul
                    id="rb-role-listbox"
                    class="rb-suggest-menu"
                    role="listbox"
                    aria-label="Local target role suggestions"
                  >
                    @for (item of roleSuggestions(); track item; let idx = $index) {
                      <li
                        [id]="'rb-sug-targetRole-' + idx"
                        role="option"
                        class="rb-suggest-option"
                        [class.is-highlighted]="suggestHighlightIndex() === idx"
                        [attr.aria-selected]="suggestHighlightIndex() === idx"
                        (mousedown)="$event.preventDefault(); applySuggestion('targetRole', item)"
                      >
                        {{ item }}
                      </li>
                    }
                  </ul>
                }
                @if (stepError('targetRole'); as err) {
                  <span class="rb-error">{{ err }}</span>
                }
              </div>
            </div>

            <!-- Experience level (compact pills) -->
            <div class="rb-field">
              <span class="rb-field-label">Experience level</span>
              <div class="rb-stage-pills" role="radiogroup" aria-label="Experience level">
                @for (stage of careerStages; track stage.id) {
                  <button
                    type="button"
                    role="radio"
                    class="rb-stage-pill"
                    [attr.aria-checked]="state.careerStage() === stage.id"
                    [class.is-selected]="state.careerStage() === stage.id"
                    (click)="selectCareerStage(stage.id)"
                  >
                    {{ stage.label }}
                  </button>
                }
              </div>
            </div>

            <!-- Core personal fields -->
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
                      (focus)="onFieldFocus('personal', 'personal:fullName')"
                      (input)="updatePersonalField('fullName', $any($event.target).value)"
                      (blur)="onPersonalFieldBlur('fullName')"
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
                      (focus)="onFieldFocus('personal', 'personal:email')"
                      (input)="updatePersonalField('email', $any($event.target).value)"
                      (blur)="onPersonalFieldBlur('email')"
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
                      (focus)="onFieldFocus('personal', 'personal:phone')"
                      (input)="onPhoneInput($any($event.target))"
                      (blur)="onPersonalFieldBlur('phone')"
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
                  <div class="rb-field rb-suggest-anchor">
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
                      autocomplete="off"
                      role="combobox"
                      aria-autocomplete="list"
                      [attr.aria-expanded]="activeSuggestField() === 'city' && citySuggestions().length > 0"
                      aria-controls="rb-city-listbox"
                      [attr.aria-activedescendant]="activeSuggestionDomId('city')"
                      class="rb-input"
                      [placeholder]="rCity.placeholder"
                      [value]="data().personal.city"
                      [class.is-invalid]="!!stepError('city')"
                      [attr.aria-invalid]="!!stepError('city')"
                      (focus)="onFieldFocus('personal', 'personal:city', 'city')"
                      (input)="onCityInput($any($event.target).value)"
                      (keydown)="onSuggestKeydown($event, 'city', citySuggestions())"
                      (blur)="onSuggestBlur('personal', 'city', 'personal')"
                    />
                    @if (activeSuggestField() === 'city' && citySuggestions().length > 0) {
                      <ul
                        id="rb-city-listbox"
                        class="rb-suggest-menu"
                        role="listbox"
                        aria-label="Local city suggestions"
                      >
                        @for (item of citySuggestions(); track item; let idx = $index) {
                          <li
                            [id]="'rb-sug-city-' + idx"
                            role="option"
                            class="rb-suggest-option"
                            [class.is-highlighted]="suggestHighlightIndex() === idx"
                            [attr.aria-selected]="suggestHighlightIndex() === idx"
                            (mousedown)="$event.preventDefault(); applySuggestion('city', item)"
                          >
                            {{ item }}
                          </li>
                        }
                      </ul>
                    }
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
                      (focus)="onFieldFocus('personal', 'personal:linkedin')"
                      (input)="updatePersonalField('linkedin', $any($event.target).value)"
                      (blur)="onPersonalFieldBlur('linkedin')"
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
                      (focus)="onFieldFocus('personal', 'personal:portfolio')"
                      (input)="updatePersonalField('portfolio', $any($event.target).value)"
                      (blur)="onPersonalFieldBlur('portfolio')"
                    />
                    @if (stepError('portfolio'); as err) {
                      <span class="rb-error">{{ err }}</span>
                    }
                  </div>
                }
              }
            </div>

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
                      (focus)="onFieldFocus('personal', 'personal:fullName')"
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
                      (focus)="onFieldFocus('personal', 'personal:contact')"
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
                      (focus)="onFieldFocus('personal', 'personal:contact')"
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
                      (focus)="onFieldFocus('personal', 'personal:contact')"
                      (input)="state.updateRirekisho({ motivation: $any($event.target).value })"
                    />
                  </div>
                </div>
              </div>
            }
          </app-resume-accordion-section>

          @if (activeEncouragements()['personal']; as msg) {
            <div class="rb-encouragement-banner" role="status" data-encouragement="personal">
              <span>{{ msg }}</span>
              <button type="button" class="rb-enc-close" aria-label="Dismiss message" (click)="dismissEncouragement('personal')">
                ×
              </button>
            </div>
          }

          <!-- 2. SUMMARY -->
          <app-resume-accordion-section
            sectionId="summary"
            [title]="state.countryRule().summaryHeadingLabel"
            [collapsedSummary]="sectionCollapsedSummary('summary')"
            [open]="isAccordionOpen('summary')"
            [completed]="isSectionCompleted('summary')"
            [hasError]="sectionHasError('summary')"
            (toggled)="toggleAccordionSection('summary')"
            (tipClicked)="openTipForSection('summary')"
          >
            <div class="rb-acc-subrow">
              <p class="rb-field-hint">Optional — 2 to 3 crisp sentences highlighting role & impact.</p>
              <button type="button" hlmBtn variant="outline" size="sm" (click)="insertSummaryExample()">
                See example structure
              </button>
            </div>

            <div class="rb-field">
              <label for="rb-summary" class="rb-field-label">Professional summary</label>
              <textarea
                id="rb-summary"
                rows="3"
                class="rb-textarea"
                placeholder="Write 2–3 sentences covering your role, experience, and impact"
                [value]="data().summary"
                [class.is-invalid]="!!stepError('summary')"
                [attr.aria-invalid]="!!stepError('summary')"
                (focus)="onFieldFocus('summary', 'summary')"
                (paste)="blockPromptPaste($event, 'Summary')"
                (input)="onSummaryInput($any($event.target).value)"
                (blur)="validateSectionOnBlur('summary', 'summary')"
              ></textarea>
              @if (stepError('summary'); as err) {
                <span class="rb-error">{{ err }}</span>
              }
            </div>
          </app-resume-accordion-section>

          @if (activeEncouragements()['summary']; as msg) {
            <div class="rb-encouragement-banner" role="status" data-encouragement="summary">
              <span>{{ msg }}</span>
              <button type="button" class="rb-enc-close" aria-label="Dismiss message" (click)="dismissEncouragement('summary')">
                ×
              </button>
            </div>
          }

          <!-- 3. EXPERIENCE -->
          <app-resume-accordion-section
            sectionId="experience"
            [title]="state.countryRule().experienceHeadingLabel"
            [collapsedSummary]="sectionCollapsedSummary('experience')"
            [open]="isAccordionOpen('experience')"
            [completed]="isSectionCompleted('experience')"
            [hasError]="sectionHasError('experience')"
            (toggled)="toggleAccordionSection('experience')"
            (tipClicked)="openTipForSection('experience')"
          >
            <div class="rb-acc-subrow">
              <p class="rb-field-hint">Add one role at a time, most recent first.</p>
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
                        (focus)="onFieldFocus('experience', expRoleFocusTag(exp))"
                        (input)="updateExp(exp.id, { role: $any($event.target).value }, 'exp-' + exp.id + '-role')"
                        (blur)="validateSectionOnBlur('experience', 'exp-' + exp.id + '-role')"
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
                        (focus)="onFieldFocus('experience', expCompanyFocusTag(exp))"
                        (input)="updateExp(exp.id, { company: $any($event.target).value }, 'exp-' + exp.id + '-company')"
                        (blur)="validateSectionOnBlur('experience', 'exp-' + exp.id + '-company')"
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
                        (focus)="onFieldFocus('experience', expCompanyFocusTag(exp))"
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
                        (focus)="onFieldFocus('experience', expRoleFocusTag(exp))"
                        (input)="updateExp(exp.id, { startDate: $any($event.target).value }, 'exp-' + exp.id + '-dates')"
                        (blur)="validateSectionOnBlur('experience', 'exp-' + exp.id + '-dates')"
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
                          (focus)="onFieldFocus('experience', expRoleFocusTag(exp))"
                          (input)="updateExp(exp.id, { endDate: $any($event.target).value }, 'exp-' + exp.id + '-dates')"
                          (blur)="validateSectionOnBlur('experience', 'exp-' + exp.id + '-dates')"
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
                      (focus)="onFieldFocus('experience', expBulletsFocusTag(exp))"
                      (paste)="blockPromptPaste($event, 'Experience bullets')"
                      (input)="onBulletsInput('experience', exp.id, $any($event.target).value)"
                      (blur)="validateSectionOnBlur('experience', 'exp-' + exp.id + '-bullets')"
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
          </app-resume-accordion-section>

          @if (activeEncouragements()['experience']; as msg) {
            <div class="rb-encouragement-banner" role="status" data-encouragement="experience">
              <span>{{ msg }}</span>
              <button type="button" class="rb-enc-close" aria-label="Dismiss message" (click)="dismissEncouragement('experience')">
                ×
              </button>
            </div>
          }

          <!-- 4. EDUCATION -->
          <app-resume-accordion-section
            sectionId="education"
            [title]="state.countryRule().educationHeadingLabel"
            [collapsedSummary]="sectionCollapsedSummary('education')"
            [open]="isAccordionOpen('education')"
            [completed]="isSectionCompleted('education')"
            [hasError]="sectionHasError('education')"
            [requiredMark]="educationRequired()"
            (toggled)="toggleAccordionSection('education')"
            (tipClicked)="openTipForSection('education')"
          >
            <p class="rb-field-hint">
              {{ educationRequired() ? 'Required for students and freshers.' : 'Optional — add your highest degree or skip.' }}
            </p>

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
                    <div class="rb-field rb-suggest-anchor">
                      <label [attr.for]="'edu-degree-' + edu.id" class="rb-field-label">
                        Degree <span class="rb-req" aria-hidden="true">*</span>
                      </label>
                      <input
                        [id]="'edu-degree-' + edu.id"
                        type="text"
                        hlmInput
                        required
                        autocomplete="off"
                        role="combobox"
                        aria-autocomplete="list"
                        [attr.aria-expanded]="activeSuggestField() === 'degree' && degreeSuggestions().length > 0"
                        [attr.aria-controls]="'rb-degree-listbox-' + edu.id"
                        [attr.aria-activedescendant]="activeSuggestionDomId('degree')"
                        class="rb-input"
                        placeholder="Enter degree or program"
                        [value]="edu.degree"
                        [class.is-invalid]="!!stepError('edu-' + edu.id + '-degree')"
                        [attr.aria-invalid]="!!stepError('edu-' + edu.id + '-degree')"
                        (focus)="onFieldFocus('education', 'education:' + edu.id + ':degree', 'degree')"
                        (input)="onDegreeInput(edu.id, $any($event.target).value)"
                        (keydown)="onSuggestKeydown($event, 'degree', degreeSuggestions(), edu.id)"
                        (blur)="onSuggestBlur('education', 'edu-' + edu.id + '-degree', 'education')"
                      />
                      @if (activeSuggestField() === 'degree' && degreeSuggestions().length > 0) {
                        <ul
                          [id]="'rb-degree-listbox-' + edu.id"
                          class="rb-suggest-menu"
                          role="listbox"
                          aria-label="Local degree suggestions"
                        >
                          @for (item of degreeSuggestions(); track item; let idx = $index) {
                            <li
                              [id]="'rb-sug-degree-' + idx"
                              role="option"
                              class="rb-suggest-option"
                              [class.is-highlighted]="suggestHighlightIndex() === idx"
                              [attr.aria-selected]="suggestHighlightIndex() === idx"
                              (mousedown)="$event.preventDefault(); applySuggestion('degree', item, edu.id)"
                            >
                              {{ item }}
                            </li>
                          }
                        </ul>
                      }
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
                        (focus)="onFieldFocus('education', eduSchoolFocusTag(edu))"
                        (input)="updateEdu(edu.id, { school: $any($event.target).value }, 'edu-' + edu.id + '-school')"
                        (blur)="validateSectionOnBlur('education', 'edu-' + edu.id + '-school')"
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
                        (focus)="onFieldFocus('education', eduSchoolFocusTag(edu))"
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
                        (focus)="onFieldFocus('education', 'education:' + edu.id + ':degree')"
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
                          (focus)="onFieldFocus('education', 'education:' + edu.id + ':degree')"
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
                        (focus)="onFieldFocus('education', eduDetailsFocusTag(edu))"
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
                        (focus)="onFieldFocus('education', eduDetailsFocusTag(edu))"
                        (input)="updateEdu(edu.id, { gpaOutOf: $any($event.target).value }, 'edu-' + edu.id + '-outof')"
                        (blur)="validateSectionOnBlur('education', 'edu-' + edu.id + '-outof')"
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
                      (focus)="onFieldFocus('education', eduDetailsFocusTag(edu))"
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
          </app-resume-accordion-section>

          @if (activeEncouragements()['education']; as msg) {
            <div class="rb-encouragement-banner" role="status" data-encouragement="education">
              <span>{{ msg }}</span>
              <button type="button" class="rb-enc-close" aria-label="Dismiss message" (click)="dismissEncouragement('education')">
                ×
              </button>
            </div>
          }

          <!-- 5. SKILLS -->
          <app-resume-accordion-section
            sectionId="skills"
            [title]="state.countryRule().skillsHeadingLabel"
            [collapsedSummary]="sectionCollapsedSummary('skills')"
            [open]="isAccordionOpen('skills')"
            [completed]="isSectionCompleted('skills')"
            [hasError]="sectionHasError('skills')"
            (toggled)="toggleAccordionSection('skills')"
            (tipClicked)="openTipForSection('skills')"
          >
            <div class="rb-acc-subrow">
              <p class="rb-field-hint">Type comma-separated skills or tap suggestions.</p>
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
                (focus)="onFieldFocus('skills', 'skills')"
                (input)="skillDraft.set($any($event.target).value)"
                (keydown.enter)="onSkillEnter($event)"
                (blur)="maybeTriggerEncouragement('skills')"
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
          </app-resume-accordion-section>

          @if (activeEncouragements()['skills']; as msg) {
            <div class="rb-encouragement-banner" role="status" data-encouragement="skills">
              <span>{{ msg }}</span>
              <button type="button" class="rb-enc-close" aria-label="Dismiss message" (click)="dismissEncouragement('skills')">
                ×
              </button>
            </div>
          }

          <!-- 6. PROJECTS -->
          <app-resume-accordion-section
            sectionId="projects"
            [title]="state.countryRule().projectsHeadingLabel"
            [collapsedSummary]="sectionCollapsedSummary('projects')"
            [open]="isAccordionOpen('projects')"
            [completed]="isSectionCompleted('projects')"
            [hasError]="sectionHasError('projects')"
            (toggled)="toggleAccordionSection('projects')"
            (tipClicked)="openTipForSection('projects')"
          >
            <p class="rb-field-hint">Optional — highlight relevant hands-on builds.</p>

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
                        (focus)="onFieldFocus('projects', 'projects:' + proj.id + ':name')"
                        (input)="updateProj(proj.id, { name: $any($event.target).value }, 'proj-' + proj.id + '-name')"
                        (blur)="validateSectionOnBlur('projects', 'proj-' + proj.id + '-name')"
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
                        (focus)="onFieldFocus('projects', projMetaFocusTag(proj))"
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
                      (focus)="onFieldFocus('projects', projMetaFocusTag(proj))"
                      (input)="updateProj(proj.id, { link: $any($event.target).value }, 'proj-' + proj.id + '-link')"
                      (blur)="validateSectionOnBlur('projects', 'proj-' + proj.id + '-link')"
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
                        (focus)="onFieldFocus('projects', 'projects:' + proj.id + ':name')"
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
                          (focus)="onFieldFocus('projects', 'projects:' + proj.id + ':name')"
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
                      (focus)="onFieldFocus('projects', projBulletsFocusTag(proj))"
                      (paste)="blockPromptPaste($event, 'Project bullets')"
                      (input)="onBulletsInput('projects', proj.id, $any($event.target).value)"
                      (blur)="validateSectionOnBlur('projects', 'proj-' + proj.id + '-bullets')"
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
          </app-resume-accordion-section>

          @if (activeEncouragements()['projects']; as msg) {
            <div class="rb-encouragement-banner" role="status" data-encouragement="projects">
              <span>{{ msg }}</span>
              <button type="button" class="rb-enc-close" aria-label="Dismiss message" (click)="dismissEncouragement('projects')">
                ×
              </button>
            </div>
          }

          <!-- 7. CERTIFICATIONS -->
          <app-resume-accordion-section
            sectionId="certifications"
            [title]="state.countryRule().certificationsHeadingLabel"
            [collapsedSummary]="sectionCollapsedSummary('certifications')"
            [open]="isAccordionOpen('certifications')"
            [completed]="isSectionCompleted('certifications')"
            [hasError]="sectionHasError('certifications')"
            (toggled)="toggleAccordionSection('certifications')"
            (tipClicked)="openTipForSection('certifications')"
          >
            <p class="rb-field-hint">Optional — add relevant licenses or certifications.</p>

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
                        (focus)="onFieldFocus('certifications', 'certifications:' + cert.id)"
                        (input)="updateCert(cert.id, { name: $any($event.target).value }, 'cert-' + cert.id + '-name')"
                        (blur)="validateSectionOnBlur('certifications', 'cert-' + cert.id + '-name')"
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
                        (focus)="onFieldFocus('certifications', 'certifications:' + cert.id)"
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
                        (focus)="onFieldFocus('certifications', 'certifications:' + cert.id)"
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
                        (focus)="onFieldFocus('certifications', 'certifications:' + cert.id)"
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
                      (focus)="onFieldFocus('certifications', 'certifications:' + cert.id)"
                      (input)="updateCert(cert.id, { credentialUrl: $any($event.target).value }, 'cert-' + cert.id + '-url')"
                      (blur)="validateSectionOnBlur('certifications', 'cert-' + cert.id + '-url')"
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
          </app-resume-accordion-section>

          @if (activeEncouragements()['certifications']; as msg) {
            <div class="rb-encouragement-banner" role="status" data-encouragement="certifications">
              <span>{{ msg }}</span>
              <button type="button" class="rb-enc-close" aria-label="Dismiss message" (click)="dismissEncouragement('certifications')">
                ×
              </button>
            </div>
          }

          <!-- 8. PHOTO -->
          <app-resume-accordion-section
            sectionId="photo"
            title="Profile photo"
            [collapsedSummary]="sectionCollapsedSummary('photo')"
            [open]="isAccordionOpen('photo')"
            [completed]="isSectionCompleted('photo')"
            [hasError]="sectionHasError('photo')"
            (toggled)="toggleAccordionSection('photo')"
            (tipClicked)="openTipForSection('photo')"
          >
            @if (state.countryRule().photo.visibility === 'hidden') {
              <div hlmAlert variant="info" role="status" data-testid="photo-country-hidden-note">
                <ts-icon name="info" [size]="16" />
                <div hlmAlertDescription>
                  This country's standard doesn't use photos. Your photo is saved but not shown on this resume.
                </div>
              </div>
            } @else if (state.templateSpec().header.photoSlot === 'none') {
              <div hlmAlert variant="info" role="status" data-testid="photo-template-none-note">
                <ts-icon name="info" [size]="16" />
                <div hlmAlertDescription>
                  This template has no photo area.
                </div>
              </div>
            }

            <div class="rb-photo-card">
              <div
                class="rb-photo-crop-frame"
                [class.is-circle]="state.templateSpec().header.photoShape === 'circle'"
              >
                @if (state.photoDataUrl()) {
                  <img
                    [src]="state.photoDataUrl()"
                    alt="Cropped 400x400 profile headshot preview"
                    class="rb-photo-preview"
                  />
                } @else {
                  <div class="rb-photo-placeholder" aria-hidden="true">
                    <ts-icon name="image" [size]="24" />
                  </div>
                }
              </div>

              <div class="rb-photo-body">
                <div class="rb-photo-text">
                  <strong>{{ state.photoDataUrl() ? 'Headshot ready (400 × 400 px)' : 'Upload a profile photo' }}</strong>
                  <span>JPG, PNG, or WebP · Max 2 MB · Cropped &amp; stripped of EXIF/GPS locally</span>
                </div>

                <input
                  #photoFileInput
                  id="rb-photo-file"
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp,image/png,image/jpeg,image/webp"
                  class="rb-sr-only"
                  (change)="onPhotoSelected($event)"
                />

                <div class="rb-photo-actions">
                  <button
                    type="button"
                    hlmBtn
                    variant="outline"
                    size="sm"
                    [disabled]="processingPhoto()"
                    (click)="photoFileInput.click()"
                  >
                    <ts-icon name="upload-cloud" [size]="14" tone="inherit" />
                    {{ processingPhoto() ? 'Processing…' : state.photoDataUrl() ? 'Change photo' : 'Upload photo' }}
                  </button>
                  @if (state.photoDataUrl()) {
                    <button
                      type="button"
                      hlmBtn
                      variant="ghost"
                      size="sm"
                      class="rb-danger-hover"
                      data-testid="remove-photo-btn"
                      (click)="removePhoto()"
                    >
                      Remove
                    </button>
                  }
                </div>

                @if (stepError('photo'); as photoErr) {
                  <span class="rb-error" data-testid="photo-upload-error">{{ photoErr }}</span>
                }
              </div>
            </div>
          </app-resume-accordion-section>
        </main>

        <!-- RIGHT STICKY LIVE PREVIEW -->
        <aside class="rb-preview-col" aria-label="Live resume preview">
          <div class="rb-preview-panel">
            <div class="rb-preview-top">
              <div class="rb-preview-title-group">
                <span class="rb-preview-kicker">Live preview</span>
                <strong class="rb-preview-tpl-name">{{ state.templateSpec().name }}</strong>
              </div>
              <div class="rb-preview-top-actions">
                <span hlmBadge variant="secondary">
                  ATS {{ state.atsReport().overallScore }}/100
                </span>
                <button
                  type="button"
                  hlmBtn
                  variant="ghost"
                  size="icon-sm"
                  data-testid="preview-zoom-btn"
                  aria-label="Open full-size preview"
                  title="Open full-size preview"
                  (click)="zoomDialogOpen.set(true)"
                >
                  <ts-icon name="maximize-2" [size]="15" tone="inherit" />
                </button>
              </div>
            </div>

            <div class="rb-live-sheet-frame">
              <app-resume-preview
                [data]="data()"
                [template]="state.templateSpec()"
                [accent]="state.accentSpec()"
                [pageSize]="state.pageSize()"
                [country]="state.country()"
                [sectionOrder]="state.effectiveSectionOrder()"
                [photoDataUrl]="state.photoDataUrl()"
                [showFullUrls]="state.showFullUrls()"
                [minWidthPx]="320"
                [hideBanner]="true"
                [highlightTag]="activeHighlightTag()"
                [highlightNonce]="highlightNonce()"
              />
            </div>

            <div class="rb-preview-bottom">
              <button
                type="button"
                class="rb-change-tpl-link"
                data-testid="change-template-link"
                (click)="goChooseTemplate()"
              >
                Change template
              </button>
              <button type="button" hlmBtn size="sm" (click)="goOutputDirect()">
                Preview &amp; export
                <ts-icon name="arrow-right" [size]="14" tone="inherit" />
              </button>
            </div>
          </div>
        </aside>
      </div>

      <!-- FULL-SIZE VIEW-ONLY PREVIEW DIALOG -->
      <app-resume-preview-zoom-dialog
        [open]="zoomDialogOpen()"
        [data]="data()"
        [template]="state.templateSpec()"
        [accent]="state.accentSpec()"
        [pageSize]="state.pageSize()"
        [country]="state.country()"
        [sectionOrder]="state.effectiveSectionOrder()"
        [photoDataUrl]="state.photoDataUrl()"
        [showFullUrls]="state.showFullUrls()"
        (closed)="zoomDialogOpen.set(false)"
      />

      <!-- TRUTH-LOCKED SECTION TIP MODAL -->
      <app-resume-tip-modal
        [open]="activeTipSection() !== null"
        [tip]="activeTipSection()"
        (closed)="handleTipModalClose($event)"
      />
    </div>
  `,
  styles: [RESUME_SHARED_STYLES, `
    :host {
      display: block;
      width: 100%;
    }

    .rb-wizard-shell {
      max-width: 1280px;
      margin: 0 auto;
      padding: 6px 6px 32px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .rb-header {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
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
      flex-wrap: wrap;
    }

    .rb-workbench-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 10px 14px;
      border-radius: var(--ts-radius-inner, 14px);
      border: 1px solid var(--border);
      background: var(--shell-card, var(--surface));
      box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
      flex-wrap: wrap;
    }

    .rb-version-identity {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
      min-width: 0;
    }

    .rb-version-label-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 10px;
      border-radius: 999px;
      background: var(--ts-surface-inset, var(--surface-2));
      border: 1px solid var(--border);
      color: var(--text-2);
      font-size: 12px;
      font-weight: 600;
      flex-shrink: 0;
    }

    .rb-version-count {
      min-width: 18px;
      height: 18px;
      padding: 0 5px;
      border-radius: 999px;
      background: var(--accent-soft);
      color: var(--accent-strong, var(--accent));
      font-size: 11px;
      font-weight: 700;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }

    .rb-version-trigger {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      min-height: 36px;
      max-width: 340px;
      padding: 5px 11px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--surface-2));
      color: var(--text);
      font: inherit;
      font-size: 13.5px;
      font-weight: 600;
      cursor: pointer;
      transition: border-color 150ms ease, background-color 150ms ease;
    }

    .rb-version-trigger:hover {
      border-color: var(--accent);
    }

    .rb-version-name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .rb-version-status {
      font-size: 11px;
      padding: 1px 7px;
      flex-shrink: 0;
    }

    .rb-version-chevron {
      flex-shrink: 0;
      color: var(--text-2);
      transition: transform 180ms ease;
    }

    .rb-version-chevron.is-open {
      transform: rotate(180deg);
    }

    .rb-version-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      margin-left: auto;
    }

    .rb-toolbar-sep {
      width: 1px;
      height: 20px;
      background: var(--border);
      flex-shrink: 0;
    }

    .rb-version-danger-group {
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }

    .rb-clear-btn {
      color: var(--text-2);
    }

    .rb-acc-subrow {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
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
      font: inherit;
      font-size: 14px;
    }

    :host-context([data-theme="dark"]) .rb-dropdown-trigger {
      background: #141416;
      border-color: rgba(255, 255, 255, 0.2);
    }

    .rb-photo-preview.is-circle,
    .rb-photo-placeholder.is-circle {
      border-radius: 999px;
    }

    .rb-duplicate-inline {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }

    .rb-toolbar-input,
    input.spartan-input.rb-input.rb-toolbar-input {
      width: 210px !important;
      height: 34px !important;
      min-height: 34px !important;
      padding: 6px 10px !important;
      font-size: 13px !important;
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
    }

    .rb-empty-lead {
      margin: 0;
      padding: 8px 12px;
      border-radius: 10px;
      border: 1px dashed var(--border);
      background: var(--ts-surface-inset, var(--surface-2));
      font-size: 13px;
      color: var(--text-2);
    }

    /* 3-COLUMN WORKSPACE GRID */
    .rb-guided-grid {
      display: grid;
      grid-template-columns: 204px minmax(0, 1fr) 372px;
      gap: 14px;
      align-items: start;
    }

    /* LEFT STEP RAIL */
    .rb-step-rail {
      position: sticky;
      top: 14px;
      border-radius: var(--ts-radius-card, 16px);
      border: 1px solid var(--border);
      background: var(--shell-card, var(--surface));
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .rb-rail-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .rb-rail-btn {
      width: 100%;
      display: flex;
      align-items: center;
      gap: 9px;
      padding: 7px 9px;
      border-radius: 10px;
      border: 0;
      background: transparent;
      color: var(--text-2);
      font: inherit;
      font-size: 13px;
      font-weight: 600;
      text-align: left;
      cursor: pointer;
      transition: background-color 150ms ease, color 150ms ease;
    }

    .rb-rail-btn:hover {
      background: var(--ts-surface-inset, rgba(15, 23, 42, 0.04));
      color: var(--text);
    }

    .rb-rail-btn.is-active {
      background: var(--accent-soft);
      color: var(--accent-strong, var(--accent));
    }

    .rb-rail-btn.is-done {
      color: var(--text);
    }

    .rb-rail-dot {
      width: 20px;
      height: 20px;
      border-radius: 999px;
      border: 2px solid var(--border-strong, var(--border));
      background: var(--shell-card, #ffffff);
      color: var(--text-2);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      transition: background-color 160ms ease, border-color 160ms ease, color 160ms ease;
    }

    .rb-rail-btn.is-active .rb-rail-dot {
      border-color: var(--accent);
      background: var(--accent);
      color: var(--accent-ink, #ffffff);
    }

    .rb-rail-btn.is-done .rb-rail-dot {
      border-color: var(--success, #059669);
      background: var(--success-soft, rgba(16, 185, 129, 0.14));
      color: var(--success, #047857);
    }

    .rb-rail-btn.has-error .rb-rail-dot {
      border-color: #dc2626;
      background: rgba(220, 38, 38, 0.12);
      color: #dc2626;
    }

    .rb-rail-label {
      flex: 1;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .rb-rail-warn-badge {
      color: #dc2626;
      display: inline-flex;
      align-items: center;
      flex-shrink: 0;
    }

    /* PROGRESS RING */
    .rb-progress-ring-box {
      padding-top: 12px;
      border-top: 1px solid var(--border);
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .rb-ring-wrap {
      position: relative;
      width: 44px;
      height: 44px;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .rb-ring-svg {
      width: 44px;
      height: 44px;
      transform: rotate(-90deg);
    }

    .rb-ring-track {
      fill: none;
      stroke: var(--border);
      stroke-width: 4;
    }

    .rb-ring-fill {
      fill: none;
      stroke: var(--accent);
      stroke-width: 4;
      stroke-linecap: round;
      transition: stroke-dashoffset 200ms ease-out;
    }

    .rb-ring-pct {
      position: absolute;
      font-size: 10.5px;
      font-weight: 700;
      color: var(--text);
    }

    .rb-ring-caption {
      display: flex;
      flex-direction: column;
      gap: 1px;
      font-size: 11px;
      color: var(--text-2);
    }

    .rb-ring-caption strong {
      font-size: 12px;
      color: var(--text);
    }

    /* CENTER FORM SECTIONS */
    .rb-sections-col {
      display: flex;
      flex-direction: column;
      gap: 14px;
      min-width: 0;
    }

    .rb-section-card {
      scroll-margin-top: 64px;
      border-radius: var(--ts-radius-card, 16px);
      border: 1px solid var(--border);
      background: var(--shell-card, var(--surface));
      padding: 18px 20px;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .rb-card-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }

    .rb-head-actions {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .rb-card-title {
      margin: 0;
      font-size: 16.5px;
      font-weight: 700;
      color: var(--text);
    }

    .rb-required-legend,
    .rb-muted-count,
    .rb-field-hint {
      margin: 0;
      font-size: 12px;
      color: var(--text-2);
      line-height: 1.4;
    }

    .rb-req {
      color: var(--danger, #dc2626);
      font-weight: 700;
    }

    .rb-stage-pills {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }

    .rb-stage-pill {
      padding: 6px 11px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--surface-2));
      color: var(--text-2);
      font: inherit;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }

    .rb-stage-pill.is-selected {
      border-color: var(--accent);
      background: var(--accent-soft);
      color: var(--accent-strong, var(--accent));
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

    .rb-suggest-anchor {
      position: relative;
    }

    .rb-suggest-menu {
      position: absolute;
      top: 100%;
      left: 0;
      right: 0;
      z-index: 60;
      margin: 4px 0 0;
      padding: 4px;
      list-style: none;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: var(--shell-card, var(--surface));
      box-shadow: 0 12px 28px rgba(15, 23, 42, 0.16);
      max-height: 210px;
      overflow-y: auto;
    }

    .rb-suggest-option {
      padding: 7px 10px;
      border-radius: 7px;
      font-size: 13px;
      color: var(--text);
      cursor: pointer;
    }

    .rb-suggest-option:hover,
    .rb-suggest-option.is-highlighted {
      background: var(--accent-soft);
      color: var(--accent-strong, var(--accent));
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

    .rb-entry-tabs {
      display: flex;
      flex-wrap: wrap;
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
      padding: 12px 14px;
      border-radius: var(--ts-radius-control, 12px);
      border: 1px dashed var(--border-strong, var(--border));
      background: var(--ts-surface-inset, var(--surface-2));
      display: flex;
      align-items: center;
      gap: 14px;
      flex-wrap: wrap;
    }

    .rb-photo-crop-frame {
      width: 84px;
      height: 84px;
      border-radius: 12px;
      border: 2px solid var(--border);
      overflow: hidden;
      background: var(--shell-card, var(--surface));
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      box-shadow: inset 0 0 0 1px rgba(15, 23, 42, 0.06);
    }

    .rb-photo-crop-frame.is-circle {
      border-radius: 999px;
      border-color: color-mix(in srgb, var(--accent) 45%, var(--border));
    }

    .rb-photo-preview,
    .rb-photo-placeholder {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: flex;
      align-items: center;
      justify-content: center;
      color: var(--text-3);
    }

    .rb-photo-body {
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .rb-photo-text {
      display: flex;
      flex-direction: column;
      gap: 2px;
      font-size: 12.5px;
    }

    .rb-photo-actions {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }

    /* ENCOURAGEMENT BANNER BETWEEN SECTIONS */
    .rb-encouragement-banner {
      padding: 10px 14px;
      border-radius: var(--ts-radius-control, 12px);
      border: 1px solid var(--success-border, rgba(16, 185, 129, 0.35));
      background: var(--success-soft, rgba(16, 185, 129, 0.12));
      color: var(--success, #047857);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      font-size: 13px;
      font-weight: 600;
      animation: rbEncFade 200ms ease-out;
    }

    .rb-enc-close {
      border: 0;
      background: transparent;
      color: inherit;
      font-size: 16px;
      line-height: 1;
      cursor: pointer;
      padding: 0 4px;
    }

    @keyframes rbEncFade {
      from { opacity: 0; transform: translateY(-4px); }
      to { opacity: 1; transform: translateY(0); }
    }

    /* RIGHT LIVE PREVIEW COLUMN */
    .rb-preview-col {
      position: sticky;
      top: 14px;
    }

    .rb-preview-panel {
      border-radius: var(--ts-radius-card, 16px);
      border: 1px solid var(--border);
      background: var(--shell-card, var(--surface));
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      height: min(820px, calc(100dvh - 104px));
      max-height: calc(100dvh - 104px);
    }

    .rb-preview-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    .rb-preview-title-group {
      display: flex;
      flex-direction: column;
      gap: 1px;
    }

    .rb-preview-kicker {
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--text-3);
    }

    .rb-preview-tpl-name {
      font-size: 13.5px;
      color: var(--text);
    }

    .rb-preview-top-actions {
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }

    .rb-live-sheet-frame {
      flex: 1;
      min-height: 0;
      width: 100%;
      padding: 2px 3px 6px;
      overflow-y: auto;
      overflow-x: hidden;
      overscroll-behavior: contain;
      scrollbar-width: none;
      -ms-overflow-style: none;
    }

    .rb-live-sheet-frame::-webkit-scrollbar {
      display: none;
    }

    .rb-preview-bottom {
      padding-top: 8px;
      border-top: 1px solid var(--border);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }

    .rb-change-tpl-link {
      border: 0;
      background: transparent;
      padding: 0;
      color: var(--accent);
      font: inherit;
      font-size: 13px;
      font-weight: 600;
      text-decoration: underline;
      text-underline-offset: 2px;
      cursor: pointer;
    }

    /* TABLET / MOBILE RESPONSIVE (<980px): horizontal rail + stacked preview */
    @media (max-width: 1120px) {
      .rb-guided-grid {
        grid-template-columns: 184px minmax(0, 1fr) 336px;
      }
    }

    @media (max-width: 960px) {
      .rb-guided-grid {
        grid-template-columns: minmax(0, 1fr);
      }

      .rb-step-rail {
        position: sticky;
        top: 6px;
        z-index: 30;
        flex-direction: row;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 8px 10px;
        overflow-x: auto;
      }

      .rb-rail-list {
        flex-direction: row;
        align-items: center;
        gap: 4px;
        overflow-x: auto;
      }

      .rb-rail-btn {
        padding: 6px 9px;
      }

      .rb-progress-ring-box {
        padding-top: 0;
        padding-left: 10px;
        border-top: 0;
        border-left: 1px solid var(--border);
        flex-shrink: 0;
      }

      .rb-ring-caption {
        display: none;
      }

      .rb-preview-col {
        position: static;
      }

      .rb-preview-panel {
        height: min(560px, 75dvh);
      }
    }

    @media (max-width: 640px) {
      .rb-grid-2,
      .rb-dates-row {
        grid-template-columns: minmax(0, 1fr);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .rb-ring-fill,
      .rb-rail-btn,
      .rb-rail-dot,
      .rb-encouragement-banner {
        transition: none !important;
        animation: none !important;
      }
    }
  `],
})
export class ResumeInputComponent implements AfterViewInit {
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService, { optional: true });
  private readonly destroyRef = inject(DestroyRef);
  private readonly hostEl = inject(ElementRef<HTMLElement>);
  readonly state = inject(ResumeStateService);

  private readonly nowMs = signal(Date.now());
  readonly data = this.state.resumeData;
  readonly careerStages = CAREER_STAGE_OPTIONS;
  readonly guidedSections = GUIDED_SECTIONS;
  readonly ringCircumference = 2 * Math.PI * 18;

  private highlightTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly encouragementTimers = new Map<GuidedSectionId, ReturnType<typeof setTimeout>>();

  readonly activeSectionId = signal<GuidedSectionId>('personal');
  readonly activeHighlightTag = signal<string | null>(null);
  readonly highlightNonce = signal(0);
  readonly zoomDialogOpen = signal(false);

  readonly activeTipSection = signal<GuidedSectionMeta | null>(null);
  private readonly seenTipsThisSession = new Set<GuidedSectionId>();
  private readonly dismissedTipIds = signal<Set<GuidedSectionId>>(this.loadDismissedTips());
  readonly accordionOpenState = signal<Record<GuidedSectionId, boolean>>(this.loadAccordionState());

  private readonly shownEncouragementsThisSession = new Set<GuidedSectionId>();
  readonly activeEncouragements = signal<Partial<Record<GuidedSectionId, string>>>({});

  readonly activeSuggestField = signal<'targetRole' | 'city' | 'degree' | null>(null);
  readonly suggestHighlightIndex = signal<number>(-1);

  readonly skillDraft = signal('');
  readonly countrySearch = signal('');
  readonly countryMenuOpen = signal(false);
  readonly versionMenuOpen = signal(false);
  readonly versionRenameDraft = signal(this.state.activeVersion().name);
  readonly isDuplicatingVersion = signal(false);
  readonly duplicateNameDraft = signal('');
  readonly showImportPanel = signal(false);
  readonly processingPhoto = signal(false);
  readonly stepErrors = signal<Record<string, string>>({});

  readonly activeExpIndex = signal(0);
  readonly activeEduIndex = signal(0);
  readonly activeProjIndex = signal(0);
  readonly activeCertIndex = signal(0);

  constructor() {
    const timer = setInterval(() => this.nowMs.set(Date.now()), 15000);
    this.destroyRef.onDestroy(() => {
      clearInterval(timer);
      if (this.highlightTimer) clearTimeout(this.highlightTimer);
      for (const t of this.encouragementTimers.values()) clearTimeout(t);
    });

    effect(() => {
      if (this.state.importPanelRequested()) {
        this.state.consumeImportPanelRequest();
        this.showImportPanel.set(true);
      }
    });
  }

  ngAfterViewInit(): void {
    const step = this.state.currentStepId();
    const mapped: GuidedSectionId | null =
      step === 'summary' ||
      step === 'experience' ||
      step === 'education' ||
      step === 'skills' ||
      step === 'projects' ||
      step === 'certifications'
        ? step
        : null;
    if (mapped) {
      this.activeSectionId.set(mapped);
    }
    if (mapped && typeof window !== 'undefined') {
      setTimeout(() => {
        this.scrollToElementId(`section-${mapped}`);
      }, 60);
    }
  }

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

  readonly citySuggestions = computed<string[]>(() => {
    const candidates = LOCAL_CITIES_BY_COUNTRY[this.state.country()] ?? LOCAL_CITIES_BY_COUNTRY.OTHER;
    return filterLocalSuggestions(this.data().personal.city, candidates, 6);
  });

  readonly roleSuggestions = computed<string[]>(() =>
    filterLocalSuggestions(this.data().personal.targetRole, LOCAL_ROLE_SUGGESTIONS, 6)
  );

  readonly degreeSuggestions = computed<string[]>(() => {
    const edu = this.currentEducation();
    if (!edu) return [];
    return filterLocalSuggestions(edu.degree, LOCAL_DEGREE_SUGGESTIONS, 6);
  });

  readonly requiredFieldBreakdown = computed(() => {
    const rule = this.state.countryRule();
    const d = this.data();
    const checks: boolean[] = [d.personal.targetRole.trim().length >= 2];

    if (rule.personalFields.fullName.visibility === 'required') {
      checks.push(d.personal.fullName.trim().length >= 2);
    }
    if (rule.personalFields.email.visibility === 'required') {
      checks.push(d.personal.email.trim().includes('@'));
    }
    if (rule.personalFields.phone.visibility === 'required') {
      checks.push(d.personal.phone.replace(/\D/g, '').length >= 7);
    }
    if (rule.personalFields.city.visibility === 'required') {
      checks.push(d.personal.city.trim().length >= 2);
    }

    if (this.educationRequired()) {
      const eduReady = d.education.some(
        (e) => e.degree.trim().length >= 2 && e.school.trim().length >= 2
      );
      checks.push(eduReady);
    }

    const done = checks.filter(Boolean).length;
    const total = checks.length;
    return {
      done,
      total,
      percent: total === 0 ? 100 : Math.round((done / total) * 100),
    };
  });

  readonly requiredCompletedCount = computed(() => this.requiredFieldBreakdown().done);
  readonly requiredTotalCount = computed(() => this.requiredFieldBreakdown().total);
  readonly requiredProgressPercent = computed(() => this.requiredFieldBreakdown().percent);

  readonly ringDashOffset = computed(() => {
    const pct = this.requiredProgressPercent();
    return this.ringCircumference * (1 - pct / 100);
  });

  private prefersReducedMotion(): boolean {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  private scrollToElementId(id: string): void {
    if (typeof document === 'undefined') return;
    const el = document.getElementById(id) ?? this.hostEl.nativeElement.querySelector(`#${id}`);
    el?.scrollIntoView({
      behavior: this.prefersReducedMotion() ? 'auto' : 'smooth',
      block: 'start',
    });
  }

  navigateToSection(secId: GuidedSectionId, showTipIfFirst = true): void {
    this.setAccordionOpen(secId, true);
    this.activeSectionId.set(secId);
    if (secId !== 'photo') {
      this.state.setCurrentStep(secId);
    }
    this.scrollToElementId(`section-${secId}`);
    if (showTipIfFirst) {
      this.maybeShowSectionTip(secId);
    }
  }

  isAccordionOpen(secId: GuidedSectionId): boolean {
    return this.accordionOpenState()[secId] ?? true;
  }

  toggleAccordionSection(secId: GuidedSectionId): void {
    this.accordionOpenState.update((prev) => {
      const next = { ...prev, [secId]: !prev[secId] };
      this.persistAccordionState(next);
      return next;
    });
  }

  setAccordionOpen(secId: GuidedSectionId, open: boolean): void {
    if (this.accordionOpenState()[secId] === open) return;
    this.accordionOpenState.update((prev) => {
      const next = { ...prev, [secId]: open };
      this.persistAccordionState(next);
      return next;
    });
  }

  private loadAccordionState(): Record<GuidedSectionId, boolean> {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { ...DEFAULT_ACCORDION_STATE };
    }
    try {
      const raw = window.localStorage.getItem(ACCORDION_STATE_STORAGE_KEY);
      if (!raw) return { ...DEFAULT_ACCORDION_STATE };
      const parsed = JSON.parse(raw) as Partial<Record<GuidedSectionId, boolean>>;
      return { ...DEFAULT_ACCORDION_STATE, ...parsed };
    } catch {
      return { ...DEFAULT_ACCORDION_STATE };
    }
  }

  private persistAccordionState(next: Record<GuidedSectionId, boolean>): void {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
      window.localStorage.setItem(ACCORDION_STATE_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota restrictions
    }
  }

  sectionCollapsedSummary(secId: GuidedSectionId): string {
    const d = this.data();
    switch (secId) {
      case 'personal': {
        const b = this.requiredFieldBreakdown();
        return `${b.done} of ${b.total} required fields`;
      }
      case 'summary': {
        const trimmed = d.summary.trim();
        if (!trimmed) return 'Not added yet';
        const words = trimmed.split(/\s+/).length;
        return `${words} word${words === 1 ? '' : 's'}`;
      }
      case 'experience': {
        const roles = d.experience.length;
        if (roles === 0) return 'No roles added';
        const bullets = d.experience.reduce(
          (sum, e) => sum + e.bullets.filter((b) => b.trim().length > 0).length,
          0
        );
        return `${roles} role${roles === 1 ? '' : 's'} · ${bullets} bullet${bullets === 1 ? '' : 's'}`;
      }
      case 'education': {
        const count = d.education.length;
        if (count === 0) return this.educationRequired() ? 'Required' : 'Optional';
        return `${count} ${count === 1 ? 'entry' : 'entries'}`;
      }
      case 'skills': {
        const count = d.skills.length;
        return count === 0 ? 'None added yet' : `${count} skill${count === 1 ? '' : 's'}`;
      }
      case 'projects': {
        const count = d.projects.length;
        return count === 0 ? 'Optional' : `${count} project${count === 1 ? '' : 's'}`;
      }
      case 'certifications': {
        const count = d.certifications.length;
        return count === 0 ? 'Optional' : `${count} certification${count === 1 ? '' : 's'}`;
      }
      case 'photo': {
        if (this.state.countryRule().photo.visibility === 'hidden') {
          return this.state.photoDataUrl()
            ? `Saved · hidden for ${this.state.countryRule().name}`
            : `Not used in ${this.state.countryRule().name}`;
        }
        if (this.state.templateSpec().header.photoSlot === 'none') {
          return 'No photo area on current template';
        }
        return this.state.photoDataUrl() ? 'Photo saved locally' : 'Optional headshot';
      }
    }
  }

  goChooseTemplate(): void {
    void this.router.navigateByUrl(this.state.buildScreenUrl(this.router, 'templates'));
  }

  isSectionCompleted(secId: GuidedSectionId): boolean {
    const d = this.data();
    switch (secId) {
      case 'personal':
        return (
          this.state.isStepCompleted('about') &&
          this.state.isStepCompleted('personal')
        );
      case 'summary':
        return d.summary.trim().length > 0 && !this.sectionHasError('summary');
      case 'experience':
        return d.experience.some(
          (e) => e.role.trim().length >= 2 && e.company.trim().length >= 2
        ) && !this.sectionHasError('experience');
      case 'education':
        return d.education.some(
          (e) => e.degree.trim().length >= 2 && e.school.trim().length >= 2
        ) && !this.sectionHasError('education');
      case 'skills':
        return d.skills.length > 0;
      case 'projects':
        return d.projects.some((p) => p.name.trim().length >= 2) && !this.sectionHasError('projects');
      case 'certifications':
        return d.certifications.some((c) => c.name.trim().length >= 2) && !this.sectionHasError('certifications');
      case 'photo':
        return Boolean(this.state.photoDataUrl());
    }
  }

  sectionHasError(secId: GuidedSectionId): boolean {
    const errs = this.stepErrors();
    const keys = Object.keys(errs);
    switch (secId) {
      case 'personal':
        return keys.some((k) =>
          ['targetRole', 'fullName', 'email', 'phone', 'city', 'linkedin', 'portfolio'].includes(k)
        );
      case 'summary':
        return 'summary' in errs;
      case 'experience':
        return keys.some((k) => k.startsWith('exp-'));
      case 'education':
        return 'educationEmpty' in errs || keys.some((k) => k.startsWith('edu-'));
      case 'skills':
        return false;
      case 'projects':
        return keys.some((k) => k.startsWith('proj-'));
      case 'certifications':
        return keys.some((k) => k.startsWith('cert-'));
      case 'photo':
        return 'photo' in errs;
    }
  }

  onFieldFocus(
    secId: GuidedSectionId,
    focusTag: string,
    suggestField?: 'targetRole' | 'city' | 'degree'
  ): void {
    this.setAccordionOpen(secId, true);
    this.activeSectionId.set(secId);
    if (secId !== 'photo') {
      this.state.setCurrentStep(secId);
    }
    this.triggerPreviewHighlight(focusTag);
    if (suggestField) {
      this.activeSuggestField.set(suggestField);
      this.suggestHighlightIndex.set(-1);
    } else {
      this.activeSuggestField.set(null);
    }
    this.maybeShowSectionTip(secId);
  }

  expRoleFocusTag(exp: { id: string }): string {
    return `experience:${exp.id}:role`;
  }

  expCompanyFocusTag(exp: { id: string; company: string; location: string }): string {
    return exp.company.trim() || exp.location.trim()
      ? `experience:${exp.id}:company`
      : `experience:${exp.id}:role`;
  }

  expBulletsFocusTag(exp: { id: string; bullets: string[] }): string {
    return exp.bullets.some((b) => b.trim().length > 0)
      ? `experience:${exp.id}:bullets`
      : `experience:${exp.id}:role`;
  }

  eduSchoolFocusTag(edu: { id: string; school: string; location: string }): string {
    return edu.school.trim() || edu.location.trim()
      ? `education:${edu.id}:school`
      : `education:${edu.id}:degree`;
  }

  eduDetailsFocusTag(edu: { id: string; gpa?: string; details: string }): string {
    return (edu.gpa ?? '').trim() || edu.details.trim()
      ? `education:${edu.id}:details`
      : `education:${edu.id}:degree`;
  }

  projMetaFocusTag(proj: { id: string; techStack: string; link: string }): string {
    return proj.techStack.trim() || proj.link.trim()
      ? `projects:${proj.id}:meta`
      : `projects:${proj.id}:name`;
  }

  projBulletsFocusTag(proj: { id: string; bullets: string[] }): string {
    return proj.bullets.some((b) => b.trim().length > 0)
      ? `projects:${proj.id}:bullets`
      : `projects:${proj.id}:name`;
  }

  private triggerPreviewHighlight(focusTag: string): void {
    if (this.highlightTimer) {
      clearTimeout(this.highlightTimer);
    }
    this.activeHighlightTag.set(focusTag);
    this.highlightNonce.update((n) => n + 1);
    this.highlightTimer = setTimeout(() => {
      this.activeHighlightTag.set(null);
      this.highlightTimer = null;
    }, 1500);
  }

  // ── Tip Modal Logic (Phase 4)
  openTipForSection(secId: GuidedSectionId): void {
    this.seenTipsThisSession.add(secId);
    this.activeTipSection.set(GUIDED_SECTION_MAP[secId]);
  }

  private maybeShowSectionTip(secId: GuidedSectionId): void {
    if (this.activeTipSection() !== null) return;
    if (this.seenTipsThisSession.has(secId)) return;
    if (this.dismissedTipIds().has(secId)) return;
    this.seenTipsThisSession.add(secId);
    this.activeTipSection.set(GUIDED_SECTION_MAP[secId]);
  }

  handleTipModalClose(ev: { dontShowAgain: boolean; skipped: boolean }): void {
    const tip = this.activeTipSection();
    this.activeTipSection.set(null);
    if (tip && ev.dontShowAgain) {
      this.dismissedTipIds.update((prev) => {
        const next = new Set(prev);
        next.add(tip.id);
        this.persistDismissedTips(next);
        return next;
      });
    }
  }

  private loadDismissedTips(): Set<GuidedSectionId> {
    if (typeof window === 'undefined' || !window.localStorage) return new Set();
    try {
      const raw = window.localStorage.getItem(DISMISSED_TIPS_STORAGE_KEY);
      if (!raw) return new Set();
      const list = JSON.parse(raw) as GuidedSectionId[];
      return Array.isArray(list) ? new Set(list) : new Set();
    } catch {
      return new Set();
    }
  }

  private persistDismissedTips(set: Set<GuidedSectionId>): void {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
      window.localStorage.setItem(DISMISSED_TIPS_STORAGE_KEY, JSON.stringify([...set]));
    } catch {
      // Ignore storage quota restrictions
    }
  }

  // ── Encouragement Messages Logic (Phase 3)
  maybeTriggerEncouragement(secId: GuidedSectionId): void {
    if (this.shownEncouragementsThisSession.has(secId)) return;
    if (!this.isSectionCompleted(secId)) return;
    const msg = GUIDED_SECTION_MAP[secId].encouragement;
    this.shownEncouragementsThisSession.add(secId);
    this.activeEncouragements.update((prev) => ({ ...prev, [secId]: msg }));
    const existingTimer = this.encouragementTimers.get(secId);
    if (existingTimer) clearTimeout(existingTimer);
    const t = setTimeout(() => {
      this.dismissEncouragement(secId);
    }, 3000);
    this.encouragementTimers.set(secId, t);
  }

  dismissEncouragement(secId: GuidedSectionId): void {
    const existingTimer = this.encouragementTimers.get(secId);
    if (existingTimer) {
      clearTimeout(existingTimer);
      this.encouragementTimers.delete(secId);
    }
    this.activeEncouragements.update((prev) => {
      if (!(secId in prev)) return prev;
      const copy = { ...prev };
      delete copy[secId];
      return copy;
    });
  }

  // ── Local Field Suggestions Keyboard Handling (Phase 5)
  activeSuggestionDomId(field: 'targetRole' | 'city' | 'degree'): string | null {
    if (this.activeSuggestField() !== field) return null;
    const idx = this.suggestHighlightIndex();
    if (idx < 0) return null;
    return `rb-sug-${field}-${idx}`;
  }

  onSuggestKeydown(
    event: KeyboardEvent,
    field: 'targetRole' | 'city' | 'degree',
    list: string[],
    eduId?: string
  ): void {
    if (event.key === 'Escape') {
      this.activeSuggestField.set(null);
      this.suggestHighlightIndex.set(-1);
      return;
    }
    if (this.activeSuggestField() !== field || list.length === 0) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.suggestHighlightIndex.update((i) => (i + 1) % list.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.suggestHighlightIndex.update((i) => (i <= 0 ? list.length - 1 : i - 1));
    } else if (event.key === 'Enter') {
      const idx = this.suggestHighlightIndex();
      if (idx >= 0 && idx < list.length) {
        event.preventDefault();
        this.applySuggestion(field, list[idx], eduId);
      }
    }
  }

  applySuggestion(field: 'targetRole' | 'city' | 'degree', value: string, eduId?: string): void {
    if (field === 'targetRole') {
      this.state.updatePersonal('targetRole', value);
      this.validateSingleField('about', 'targetRole');
      this.maybeTriggerEncouragement('personal');
    } else if (field === 'city') {
      this.state.updatePersonal('city', value);
      this.validateSingleField('personal', 'city');
      this.maybeTriggerEncouragement('personal');
    } else if (field === 'degree' && eduId) {
      this.updateEdu(eduId, { degree: value }, `edu-${eduId}-degree`);
      this.validateSectionOnBlur('education', `edu-${eduId}-degree`);
    }
    this.activeSuggestField.set(null);
    this.suggestHighlightIndex.set(-1);
  }

  onSuggestBlur(
    section: GuidedSectionId,
    errorKey: string,
    validationStep: WizardStepId
  ): void {
    setTimeout(() => {
      if (this.activeSuggestField() !== null) {
        this.activeSuggestField.set(null);
        this.suggestHighlightIndex.set(-1);
      }
    }, 120);
    this.validateSingleField(validationStep, errorKey);
    this.maybeTriggerEncouragement(section);
  }

  onPersonalFieldBlur(key: string): void {
    this.validateSingleField('personal', key);
    this.maybeTriggerEncouragement('personal');
  }

  validateSectionOnBlur(section: GuidedSectionId, key: string): void {
    if (section !== 'photo') {
      this.validateSingleField(section, key);
    }
    this.maybeTriggerEncouragement(section);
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

  selectCareerStage(stage: CareerStage): void {
    this.state.setCareerStage(stage);
  }

  selectCountry(code: CountryCode): void {
    this.state.setCountry(code);
    this.countryMenuOpen.set(false);
    this.countrySearch.set('');
    this.stepErrors.set({});
    this.maybeTriggerEncouragement('personal');
  }

  onTargetRoleInput(val: string): void {
    if (looksLikePromptOrInstructions(val)) {
      this.stepErrors.update((prev) => ({
        ...prev,
        targetRole: 'Enter a job title, not prompt instructions.',
      }));
      return;
    }
    this.activeSuggestField.set('targetRole');
    this.suggestHighlightIndex.set(-1);
    this.state.updatePersonal('targetRole', val);
    if (this.stepError('targetRole')) {
      this.validateSingleField('about', 'targetRole');
    }
  }

  onCityInput(val: string): void {
    this.activeSuggestField.set('city');
    this.suggestHighlightIndex.set(-1);
    this.updatePersonalField('city', val);
  }

  onDegreeInput(eduId: string, val: string): void {
    this.activeSuggestField.set('degree');
    this.suggestHighlightIndex.set(-1);
    this.updateEdu(eduId, { degree: val }, `edu-${eduId}-degree`);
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

  async onPhotoSelected(event: Event): Promise<void> {
    const inputEl = event.target as HTMLInputElement | null;
    const file = inputEl?.files?.[0];
    if (inputEl) {
      inputEl.value = '';
    }
    if (!file) return;

    this.clearErrorKey('photo');
    this.processingPhoto.set(true);
    try {
      const processedDataUrl = await processProfilePhotoFile(file);
      this.state.setPhotoDataUrl(processedDataUrl);
      this.maybeTriggerEncouragement('photo');
      this.toast?.success('Photo cropped (400 × 400 px) and saved locally.');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not process the selected photo.';
      this.stepErrors.update((prev) => ({ ...prev, photo: message }));
      this.toast?.warning(message);
    } finally {
      this.processingPhoto.set(false);
    }
  }

  removePhoto(): void {
    this.clearErrorKey('photo');
    this.state.setPhotoDataUrl('');
    this.toast?.info('Photo removed.');
  }

  insertSummaryExample(): void {
    const example = getSummaryExampleForStage(
      this.state.careerStage(),
      this.data().personal.targetRole
    );
    this.state.updateSummary(example);
    this.triggerPreviewHighlight('summary');
    this.maybeTriggerEncouragement('summary');
  }

  skipNoExperience(): void {
    this.stepErrors.set({});
    this.state.markStepSkipped('experience', true);
    this.navigateToSection('education', false);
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
    this.triggerPreviewHighlight('skills');
    this.maybeTriggerEncouragement('skills');
  }

  addSuggestedSkill(skill: string): void {
    this.state.addSkillsFromText(skill);
    this.triggerPreviewHighlight('skills');
    this.maybeTriggerEncouragement('skills');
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

  clearDraft(): void {
    this.state.resetActiveDraft();
    this.stepErrors.set({});
    this.activeExpIndex.set(0);
    this.activeEduIndex.set(0);
    this.activeProjIndex.set(0);
    this.activeCertIndex.set(0);
    this.toast?.info('Draft cleared.');
  }

  isDraftEmpty(): boolean {
    const d = this.data();
    return !(
      d.personal.fullName.trim() ||
      d.personal.email.trim() ||
      d.summary.trim() ||
      d.experience.length > 0 ||
      d.education.length > 0 ||
      d.skills.length > 0 ||
      d.projects.length > 0 ||
      d.certifications.length > 0
    );
  }

  formatSavedTime(iso: string): string {
    return formatRelativeSavedTime(iso, this.nowMs());
  }

  goLanding(): void {
    void this.router.navigateByUrl(this.state.buildScreenUrl(this.router, ''));
  }

  goOutputDirect(): void {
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
