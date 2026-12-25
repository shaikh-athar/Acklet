// apps/tool-resume-builder/src/config/landing-config.util.ts
import type { HeroLine, PresetChipItem } from '@acklet/tool-shell';
import rawLandingConfig from '../landing-config.json';
import type {
  LandingConfig,
  LandingOptionConfig,
  ResumeAccentId,
  ResumeTemplateId,
} from '../models/resume.models';

export const LANDING_CONFIG: LandingConfig = rawLandingConfig as LandingConfig;

export interface ResumePresetPayload {
  templateId: ResumeTemplateId;
  accentId?: ResumeAccentId;
  suggestedRole?: string;
}

export function getLandingHeadlines(
  config: LandingConfig = LANDING_CONFIG
): HeroLine[] {
  return config.hero.headlines.map((h) => ({
    text: h.text,
    highlight: h.highlight,
  }));
}

export function getVisibleLandingOptions(
  config: LandingConfig = LANDING_CONFIG
): LandingOptionConfig[] {
  if (!config.popularSection.visible) return [];
  return [...config.popularSection.options]
    .filter((option) => option.visible)
    .sort((a, b) => a.order - b.order);
}

export function buildLandingPresetChipGroups(
  config: LandingConfig = LANDING_CONFIG,
  perGroup = 6
): PresetChipItem[][] {
  const options = getVisibleLandingOptions(config);
  if (options.length === 0) return [];

  const toChip = (opt: LandingOptionConfig): PresetChipItem => ({
    id: opt.id,
    label: opt.name,
    title: opt.description,
    ariaLabel: `${opt.name} — ${opt.description}`,
    presetValue: opt.templateId,
    payload: {
      templateId: opt.templateId,
      accentId: opt.accentId,
      suggestedRole: opt.suggestedRole,
    } satisfies ResumePresetPayload,
  });

  if (options.length <= perGroup) {
    return [options.map(toChip)];
  }

  const groups: PresetChipItem[][] = [];
  for (let i = 0; i < options.length; i += perGroup) {
    const slice = options.slice(i, i + perGroup).map(toChip);
    let pad = 0;
    while (slice.length < perGroup && options.length > 0) {
      slice.push(toChip(options[pad % options.length]));
      pad++;
    }
    groups.push(slice);
  }
  return groups;
}

export function resolveTemplateIdForOption(
  option: LandingOptionConfig | PresetChipItem
): ResumeTemplateId {
  const candidate =
    'templateId' in option ? option.templateId : (option.presetValue as ResumeTemplateId | undefined);
  if (
    candidate === 'classic' ||
    candidate === 'modern' ||
    candidate === 'tech' ||
    candidate === 'fresher'
  ) {
    return candidate;
  }
  return 'classic';
}
