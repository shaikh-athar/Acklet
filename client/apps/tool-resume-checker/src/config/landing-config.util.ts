// apps/tool-resume-checker/src/config/landing-config.util.ts
import type { HeroLine, PresetChipItem } from '@acklet/tool-shell';
import type { CountryCode } from '@acklet/shared/resume';
import rawLandingConfig from '../landing-config.json';

export interface CheckerLandingOption {
  id: string;
  country: CountryCode;
  focusJd?: boolean;
  name: string;
  description: string;
  visible: boolean;
  order: number;
}

export interface CheckerLandingConfig {
  hero: {
    headlines: Array<{ text: string; highlight?: string }>;
    headlineIntervalMs?: number;
    subtext: string;
    privacyNote: string;
    primaryButtonLabel: string;
  };
  popularSection: {
    visible: boolean;
    heading: string;
    ariaLabel?: string;
    cycleIntervalMs?: number;
    options: CheckerLandingOption[];
  };
}

export const CHECKER_LANDING_CONFIG: CheckerLandingConfig =
  rawLandingConfig as CheckerLandingConfig;

export interface CheckerPresetPayload {
  country: CountryCode;
  focusJd?: boolean;
}

export function getCheckerLandingHeadlines(
  config: CheckerLandingConfig = CHECKER_LANDING_CONFIG
): HeroLine[] {
  return config.hero.headlines.map((h) => ({
    text: h.text,
    highlight: h.highlight,
  }));
}

export function buildCheckerLandingChipGroups(
  config: CheckerLandingConfig = CHECKER_LANDING_CONFIG,
  perGroup = 6
): PresetChipItem[][] {
  if (!config.popularSection.visible) return [];
  const options = [...config.popularSection.options]
    .filter((o) => o.visible)
    .sort((a, b) => a.order - b.order);
  if (options.length === 0) return [];

  const toChip = (opt: CheckerLandingOption): PresetChipItem => ({
    id: opt.id,
    label: opt.name,
    title: opt.description,
    ariaLabel: `${opt.name} — ${opt.description}`,
    presetValue: opt.country,
    payload: {
      country: opt.country,
      focusJd: opt.focusJd,
    } satisfies CheckerPresetPayload,
  });

  if (options.length <= perGroup) {
    return [options.map(toChip)];
  }

  const groups: PresetChipItem[][] = [];
  for (let i = 0; i < options.length; i += perGroup) {
    const slice = options.slice(i, i + perGroup).map(toChip);
    groups.push(slice);
  }
  return groups;
}
