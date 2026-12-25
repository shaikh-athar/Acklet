// packages/tool-shell/src/config/feedback.config.ts
import { resolveAuthApiBaseUrl } from '@acklet/shared';

export type FeedbackScope = 'tool' | 'app';
export type FeedbackQuickRating = 'up' | 'down';

export type ToolFeedbackTypeOption =
  | 'Works well'
  | 'Bug or error'
  | 'Feature request'
  | 'Unclear instructions';

export type AppFeedbackTypeOption =
  | 'Something works well'
  | 'Something is not working'
  | 'Suggestion for Acklet'
  | 'Other';

export type QuickRatingFeedbackType = 'works well' | 'not working';

export type FeedbackErrorCode =
  | 'CAMERA_DENIED'
  | 'MICROPHONE_DENIED'
  | 'SPEAKER_FAILED'
  | 'SCREEN_SHARE_DENIED'
  | 'CLIPBOARD_PERMISSION_DENIED'
  | 'CLIPBOARD_EMPTY'
  | 'FILE_TOO_LARGE'
  | 'UNSUPPORTED_FORMAT'
  | 'CONVERSION_FAILED'
  | 'COMPRESSION_FAILED'
  | 'VALIDATION_FAILED'
  | 'NETWORK_ERROR'
  | 'RATE_LIMITED'
  | 'PROCESSING_FAILED'
  | 'EXPORT_FAILED'
  | 'IMPORT_FAILED';

export interface FeedbackVariantConfig<TType extends string> {
  readonly scope: FeedbackScope;
  readonly headerTitleFallback: string;
  readonly messagePlaceholder: string;
  readonly typeOptions: readonly TType[];
}

export const FEEDBACK_LIMITS = {
  maxMessageLength: 1000,
  helpfulCooldownHours: 24,
  helpfulCooldownMs: 24 * 60 * 60 * 1000,
  postActionCooldownDays: 7,
  postActionCooldownMs: 7 * 24 * 60 * 60 * 1000,
  postActionDismissDays: 30,
  postActionDismissMs: 30 * 24 * 60 * 60 * 1000,
  postActionMaxPerSession: 1,
  rateLimitPerIpPerHour: 5,
  rateLimitQuickPerIpPerTool24Hours: 1,
} as const;

export const FEEDBACK_STORAGE_KEYS = {
  helpfulTimestampPrefix: 'acklet.feedback.helpful.v1.',
  toastLastShownPrefix: 'acklet.feedback.toast.shown.v1.',
  toastDismissedPrefix: 'acklet.feedback.toast.dismissed.v1.',
  sessionShownKey: 'acklet.feedback.toast.session.v1',
  draftPrefix: 'acklet.feedback.draft.v2.',
} as const;

export const FEEDBACK_EVIDENCE_LIMITS = {
  maxBytes: 5 * 1024 * 1024,
  acceptedExtensions: ['.png', '.jpg', '.jpeg', '.webp', '.pdf'],
  acceptedMimeTypes: ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'],
  acceptAttr: '.png,.jpg,.jpeg,.webp,.pdf,image/png,image/jpeg,image/webp,application/pdf',
} as const;

export const FEEDBACK_PRIVACY_COPY = {
  noticeText: 'We store your message to improve Acklet. Do not include personal information.',
  // TODO: Point this to `${getPortalUrl()}/privacy` once a dedicated '/privacy' route is added in client/src/app/app.routes.ts.
  privacyPolicyUrl: null as string | null,
} as const;

export const FEEDBACK_ENTRY_POINTS = {
  drawer: {
    id: 'drawer',
    supportsToolScope: true,
    supportsAppScope: true,
    toolOptionLabel: 'Feedback on this tool',
    appOptionLabel: 'Feedback on Acklet',
  },
  howToAndFaq: {
    id: 'how-to-and-faq',
    prompt: 'Was this tool helpful?',
    confirmation: 'Thanks for the feedback',
    tellUsMoreLabel: 'Tell us more',
    cooldownMs: FEEDBACK_LIMITS.helpfulCooldownMs,
    toolOnly: true,
  },
  postActionToast: {
    id: 'post-action-toast',
    prompt: 'Did this work well?',
    confirmation: 'Thanks for the feedback',
    cooldownMs: FEEDBACK_LIMITS.postActionCooldownMs,
    dismissMs: FEEDBACK_LIMITS.postActionDismissMs,
    maxPerSession: FEEDBACK_LIMITS.postActionMaxPerSession,
    toolOnly: true,
  },
  errorReport: {
    id: 'error-report',
    label: 'Report a problem',
    preselectedType: 'Bug or error' as ToolFeedbackTypeOption,
    toolOnly: true,
  },
} as const;

export const FEEDBACK_VARIANTS: {
  readonly tool: FeedbackVariantConfig<ToolFeedbackTypeOption>;
  readonly app: FeedbackVariantConfig<AppFeedbackTypeOption>;
} = {
  tool: {
    scope: 'tool',
    headerTitleFallback: 'Tool Feedback',
    messagePlaceholder: 'What were you trying to do?',
    typeOptions: [
      'Works well',
      'Bug or error',
      'Feature request',
      'Unclear instructions',
    ],
  },
  app: {
    scope: 'app',
    headerTitleFallback: 'Feedback on Acklet',
    messagePlaceholder: 'Tell us what you think about Acklet.',
    typeOptions: [
      'Something works well',
      'Something is not working',
      'Suggestion for Acklet',
      'Other',
    ],
  },
};

export const FEEDBACK_QUICK_RATING_TYPES = {
  up: 'works well' as QuickRatingFeedbackType,
  down: 'not working' as QuickRatingFeedbackType,
} as const;

export const FEEDBACK_QUICK_TO_DIALOG_TYPE: Record<QuickRatingFeedbackType, ToolFeedbackTypeOption> = {
  'works well': 'Works well',
  'not working': 'Bug or error',
};

/**
 * Success events eligible to trigger the post-action feedback toast, per canonical tool slug.
 * Never triggered on page load or bare keystrokes — only after a real user-initiated action succeeds.
 */
export const FEEDBACK_SUCCESS_EVENTS_BY_TOOL: Readonly<Record<string, readonly string[]>> = {
  'clipboard': ['clipboard_send_success', 'clipboard_copy_success', 'clipboard_download_success'],
  'qr-generator': ['qr_download_success', 'qr_copy_success'],
  'datalens': ['datalens_format_success', 'datalens_export_success', 'datalens_copy_success'],
  'barcode-generator': ['barcode_download_success', 'barcode_copy_success'],
  'color-studio': ['color_copy_success', 'palette_export_success'],
  'device-studio': ['device_test_complete'],
  'temp-email': ['temp_email_copy_success'],
  'url-shortener': ['short_url_create_success', 'short_url_copy_success'],
  'timezone-converter': ['timezone_share_success'],
  'file-converter': ['file_convert_success', 'file_download_success'],
  'image-converter': ['image_convert_success', 'image_download_success'],
  'image-compressor': ['image_compress_success', 'image_download_success'],
  'background-remover': ['background_download_success'],
  'watermark-remover': ['watermark_download_success'],
  'passport-photo': ['passport_download_success'],
  'photo-metadata': ['metadata_strip_download_success'],
  'pdf-merge': ['pdf_merge_success'],
  'pdf-split': ['pdf_split_success'],
  'pdf-compress': ['pdf_compress_success'],
  'pdf-organize': ['pdf_organize_success'],
  'pdf-crop': ['pdf_crop_success'],
  'audio-trimmer': ['audio_trim_download_success'],
  'audio-converter': ['audio_convert_download_success'],
  'video-trimmer': ['video_trim_download_success'],
  'gif-maker': ['video_gif_download_success'],
};

/**
 * Fixed allowlist of structured error codes allowed per tool (never raw exception text or user data).
 */
export const FEEDBACK_ALLOWED_ERROR_CODES: ReadonlySet<FeedbackErrorCode> = new Set<FeedbackErrorCode>([
  'CAMERA_DENIED',
  'MICROPHONE_DENIED',
  'SPEAKER_FAILED',
  'SCREEN_SHARE_DENIED',
  'CLIPBOARD_PERMISSION_DENIED',
  'CLIPBOARD_EMPTY',
  'FILE_TOO_LARGE',
  'UNSUPPORTED_FORMAT',
  'CONVERSION_FAILED',
  'COMPRESSION_FAILED',
  'VALIDATION_FAILED',
  'NETWORK_ERROR',
  'RATE_LIMITED',
  'PROCESSING_FAILED',
  'EXPORT_FAILED',
  'IMPORT_FAILED',
]);

export const FEEDBACK_ERROR_CODES_BY_TOOL: Readonly<Record<string, readonly FeedbackErrorCode[]>> = {
  'clipboard': ['CLIPBOARD_PERMISSION_DENIED', 'CLIPBOARD_EMPTY', 'FILE_TOO_LARGE', 'UNSUPPORTED_FORMAT', 'NETWORK_ERROR', 'RATE_LIMITED', 'IMPORT_FAILED', 'EXPORT_FAILED'],
  'qr-generator': ['VALIDATION_FAILED', 'FILE_TOO_LARGE', 'UNSUPPORTED_FORMAT', 'NETWORK_ERROR', 'EXPORT_FAILED'],
  'datalens': ['VALIDATION_FAILED', 'FILE_TOO_LARGE', 'UNSUPPORTED_FORMAT', 'PROCESSING_FAILED', 'EXPORT_FAILED'],
  'barcode-generator': ['VALIDATION_FAILED', 'FILE_TOO_LARGE', 'UNSUPPORTED_FORMAT', 'EXPORT_FAILED', 'RATE_LIMITED'],
  'color-studio': ['FILE_TOO_LARGE', 'UNSUPPORTED_FORMAT', 'PROCESSING_FAILED', 'EXPORT_FAILED'],
  'device-studio': ['CAMERA_DENIED', 'MICROPHONE_DENIED', 'SPEAKER_FAILED', 'SCREEN_SHARE_DENIED', 'NETWORK_ERROR'],
  'temp-email': ['CLIPBOARD_PERMISSION_DENIED', 'NETWORK_ERROR', 'RATE_LIMITED'],
  'url-shortener': ['VALIDATION_FAILED', 'NETWORK_ERROR', 'RATE_LIMITED'],
  'timezone-converter': ['VALIDATION_FAILED'],
  'file-converter': ['FILE_TOO_LARGE', 'UNSUPPORTED_FORMAT', 'CONVERSION_FAILED', 'NETWORK_ERROR', 'IMPORT_FAILED', 'EXPORT_FAILED'],
  'image-converter': ['FILE_TOO_LARGE', 'UNSUPPORTED_FORMAT', 'CONVERSION_FAILED', 'NETWORK_ERROR', 'IMPORT_FAILED', 'EXPORT_FAILED'],
  'image-compressor': ['FILE_TOO_LARGE', 'UNSUPPORTED_FORMAT', 'COMPRESSION_FAILED', 'PROCESSING_FAILED'],
  'background-remover': ['FILE_TOO_LARGE', 'UNSUPPORTED_FORMAT', 'PROCESSING_FAILED'],
  'watermark-remover': ['FILE_TOO_LARGE', 'UNSUPPORTED_FORMAT', 'PROCESSING_FAILED'],
  'passport-photo': ['FILE_TOO_LARGE', 'UNSUPPORTED_FORMAT', 'PROCESSING_FAILED'],
  'photo-metadata': ['FILE_TOO_LARGE', 'UNSUPPORTED_FORMAT', 'PROCESSING_FAILED'],
  'pdf-merge': ['FILE_TOO_LARGE', 'UNSUPPORTED_FORMAT', 'PROCESSING_FAILED'],
  'pdf-split': ['FILE_TOO_LARGE', 'UNSUPPORTED_FORMAT', 'PROCESSING_FAILED'],
  'pdf-compress': ['FILE_TOO_LARGE', 'UNSUPPORTED_FORMAT', 'COMPRESSION_FAILED'],
  'pdf-organize': ['FILE_TOO_LARGE', 'UNSUPPORTED_FORMAT', 'PROCESSING_FAILED'],
  'pdf-crop': ['FILE_TOO_LARGE', 'UNSUPPORTED_FORMAT', 'PROCESSING_FAILED'],
  'audio-trimmer': ['FILE_TOO_LARGE', 'UNSUPPORTED_FORMAT', 'PROCESSING_FAILED'],
  'audio-converter': ['FILE_TOO_LARGE', 'UNSUPPORTED_FORMAT', 'CONVERSION_FAILED'],
  'video-trimmer': ['FILE_TOO_LARGE', 'UNSUPPORTED_FORMAT', 'PROCESSING_FAILED'],
  'gif-maker': ['FILE_TOO_LARGE', 'UNSUPPORTED_FORMAT', 'PROCESSING_FAILED'],
};

export function resolveFeedbackEndpoint(): string {
  const apiV1 = resolveAuthApiBaseUrl();
  const root = apiV1.replace(/\/api\/v1\/?$/, '');
  return `${root}/api/feedback`;
}

export function resolveEvidenceEndpoint(): string {
  return `${resolveFeedbackEndpoint()}/evidence`;
}

export type FeedbackStepId =
  | 'q_rating'
  | 'q_wrong'
  | 'q_liked'
  | 'q_topic'
  | 'q_bug_action'
  | 'q_bug_env'
  | 'q_feature_idea'
  | 'q_details'
  | 'q_evidence'
  | 'q_email'
  | 'q_review';

export type FeedbackWrongChoice = 'Slow' | 'Confusing' | 'Bug' | 'Missing feature' | 'Other';
export type FeedbackLikedChoice = 'Fast & simple' | 'Clean design' | 'Accurate results' | 'Privacy-first';

export interface FeedbackJourneyDraft {
  readonly version: 2;
  readonly scope: FeedbackScope;
  readonly toolId: string | null;
  readonly currentStepId: FeedbackStepId;
  readonly rating: number | null;
  readonly wrongOption: FeedbackWrongChoice | null;
  readonly likedOption: FeedbackLikedChoice | null;
  readonly selectedType: string | null;
  readonly bugAction: string;
  readonly bugEnv: string;
  readonly featureIdea: string;
  readonly details: string;
  readonly email: string;
  readonly evidenceId: string | null;
  readonly evidenceName: string | null;
  readonly evidenceSizeBytes: number | null;
  readonly errorCode: FeedbackErrorCode | null;
  readonly updatedAt: number;
}

export function createEmptyFeedbackDraft(
  scope: FeedbackScope,
  toolId: string | null,
  preselectedType: string | null = null,
  errorCode: FeedbackErrorCode | null = null
): FeedbackJourneyDraft {
  let rating: number | null = null;
  let wrongOption: FeedbackWrongChoice | null = null;
  let currentStepId: FeedbackStepId = 'q_rating';

  if (errorCode) {
    rating = 1;
    wrongOption = 'Bug';
    currentStepId = 'q_bug_action';
  } else if (
    preselectedType === 'Bug or error' ||
    preselectedType === 'Something is not working'
  ) {
    currentStepId = 'q_bug_action';
  } else if (
    preselectedType === 'Feature request' ||
    preselectedType === 'Suggestion for Acklet'
  ) {
    currentStepId = 'q_feature_idea';
  }

  return {
    version: 2,
    scope,
    toolId,
    currentStepId,
    rating,
    wrongOption,
    likedOption: null,
    selectedType: preselectedType,
    bugAction: '',
    bugEnv: '',
    featureIdea: '',
    details: '',
    email: '',
    evidenceId: null,
    evidenceName: null,
    evidenceSizeBytes: null,
    errorCode,
    updatedAt: Date.now(),
  };
}

/**
 * Pure adaptive branching resolver: keeps longest path around 5-6 questions and
 * skips irrelevant branches (e.g. high rating skips problem questions).
 */
export function resolveFeedbackJourneySteps(
  draft: Partial<FeedbackJourneyDraft>,
  _scope: FeedbackScope
): readonly FeedbackStepId[] {
  const steps: FeedbackStepId[] = ['q_rating'];
  const rating = draft.rating ?? null;

  if (rating !== null && rating <= 2) {
    steps.push('q_wrong');
    if (draft.wrongOption === 'Bug') {
      steps.push('q_bug_action', 'q_bug_env');
    } else if (draft.wrongOption === 'Missing feature') {
      steps.push('q_feature_idea');
    } else {
      steps.push('q_details');
    }
  } else if (rating !== null && rating >= 4) {
    steps.push('q_liked', 'q_details');
  } else {
    steps.push('q_topic');
    if (
      draft.selectedType === 'Bug or error' ||
      draft.selectedType === 'Something is not working'
    ) {
      steps.push('q_bug_action', 'q_bug_env');
    } else if (
      draft.selectedType === 'Feature request' ||
      draft.selectedType === 'Suggestion for Acklet'
    ) {
      steps.push('q_feature_idea');
    } else {
      steps.push('q_details');
    }
  }

  steps.push('q_evidence', 'q_email', 'q_review');
  return steps;
}

/**
 * Derives canonical legacy `type` + structured `message` + `stepAnswers` for backward-compatible API submission.
 */
export function deriveFeedbackSubmissionPayload(
  draft: FeedbackJourneyDraft,
  scope: FeedbackScope
): {
  type: string;
  message: string;
  rating: number | null;
  stepAnswers: Record<string, string | number | boolean>;
  evidenceId: string | null;
} {
  let type = draft.selectedType || (scope === 'tool' ? 'Works well' : 'Something works well');

  if (draft.errorCode || draft.wrongOption === 'Bug') {
    type = scope === 'tool' ? 'Bug or error' : 'Something is not working';
  } else if (draft.wrongOption === 'Missing feature') {
    type = scope === 'tool' ? 'Feature request' : 'Suggestion for Acklet';
  } else if (draft.wrongOption === 'Confusing') {
    type = scope === 'tool' ? 'Unclear instructions' : 'Something is not working';
  } else if (draft.wrongOption === 'Slow' || draft.wrongOption === 'Other') {
    type = scope === 'tool' ? 'Bug or error' : 'Something is not working';
  } else if (draft.rating !== null && draft.rating >= 4) {
    type = scope === 'tool' ? 'Works well' : 'Something works well';
  }

  const lines: string[] = [];
  if (draft.rating !== null) {
    lines.push(`Rating: ${draft.rating}/5`);
  }
  if (draft.wrongOption) {
    lines.push(`Issue area: ${draft.wrongOption}`);
  }
  if (draft.likedOption) {
    lines.push(`Highlighted strength: ${draft.likedOption}`);
  }
  if (draft.bugAction.trim()) {
    lines.push(`Action when issue occurred: ${draft.bugAction.trim()}`);
  }
  if (draft.bugEnv.trim()) {
    lines.push(`Browser / device: ${draft.bugEnv.trim()}`);
  }
  if (draft.featureIdea.trim()) {
    lines.push(`Requested feature: ${draft.featureIdea.trim()}`);
  }
  if (draft.details.trim()) {
    lines.push(`Details: ${draft.details.trim()}`);
  }
  if (draft.evidenceId) {
    lines.push(`Attachment attached (${draft.evidenceName || 'file'})`);
  }

  let message = lines.join('\n').trim();
  if (!message) {
    message = `${type} feedback submitted.`;
  }
  if (message.length > FEEDBACK_LIMITS.maxMessageLength) {
    message = message.slice(0, FEEDBACK_LIMITS.maxMessageLength);
  }

  const stepAnswers: Record<string, string | number | boolean> = {};
  if (draft.rating !== null) stepAnswers['q_rating'] = draft.rating;
  if (draft.wrongOption) stepAnswers['q_wrong'] = draft.wrongOption;
  if (draft.likedOption) stepAnswers['q_liked'] = draft.likedOption;
  if (draft.selectedType) stepAnswers['q_topic'] = draft.selectedType;
  if (draft.bugAction.trim()) stepAnswers['q_bug_action'] = draft.bugAction.trim();
  if (draft.bugEnv.trim()) stepAnswers['q_bug_env'] = draft.bugEnv.trim();
  if (draft.featureIdea.trim()) stepAnswers['q_feature_idea'] = draft.featureIdea.trim();
  if (draft.details.trim()) stepAnswers['q_details'] = draft.details.trim();
  if (draft.evidenceId) stepAnswers['q_evidence'] = draft.evidenceId;
  if (draft.email.trim()) stepAnswers['q_email_provided'] = true;

  return {
    type,
    message,
    rating: draft.rating,
    stepAnswers,
    evidenceId: draft.evidenceId,
  };
}

export function isFeedbackSuccessEventAllowed(toolId: string, eventName: string): boolean {
  const baseToolId = toolId.split('/')[0];
  const allowed = FEEDBACK_SUCCESS_EVENTS_BY_TOOL[toolId] ?? FEEDBACK_SUCCESS_EVENTS_BY_TOOL[baseToolId];
  return Array.isArray(allowed) && allowed.includes(eventName);
}

export function isFeedbackErrorCodeAllowed(toolId: string | null | undefined, code: string | null | undefined): code is FeedbackErrorCode {
  if (!code) return false;
  const upper = code.trim().toUpperCase() as FeedbackErrorCode;
  if (!FEEDBACK_ALLOWED_ERROR_CODES.has(upper)) return false;
  if (!toolId) return true;
  const baseToolId = toolId.split('/')[0];
  const toolCodes = FEEDBACK_ERROR_CODES_BY_TOOL[toolId] ?? FEEDBACK_ERROR_CODES_BY_TOOL[baseToolId];
  return Array.isArray(toolCodes) ? toolCodes.includes(upper) : true;
}
