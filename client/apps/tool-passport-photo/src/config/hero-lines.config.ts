// apps/tool-passport-photo/src/config/hero-lines.config.ts
import { PresetId } from '../models/passport-photo.models';

export interface PassportHeroLine {
  text: string;
  highlight?: string;
}

export interface PopularResizerChip {
  presetId: PresetId;
  label: string;
}

/**
 * Rotating hero headlines for the Passport Photo landing page.
 */
export const PASSPORT_HERO_LINES: PassportHeroLine[] = [
  {
    text: 'Need a compliant passport photo?',
    highlight: 'passport photo?'
  },
  {
    text: 'Your ID photo, sized in seconds.',
    highlight: 'sized in seconds.'
  },
  {
    text: 'Perfect fit for every visa & form.',
    highlight: 'every visa & form.'
  },
  {
    text: 'Ready for India, US, UK & EU?',
    highlight: 'India, US, UK & EU?'
  },
  {
    text: 'Hit strict portal KB limits easily.',
    highlight: 'portal KB limits'
  },
  {
    text: 'Crop it. Size it. Download sharp.',
    highlight: 'Download sharp.'
  }
];

/**
 * Two alternating 6-chip groups for the Popular Resizers crossfade stage.
 */
export const POPULAR_RESIZER_GROUPS: PopularResizerChip[][] = [
  [
    { presetId: 'india-passport', label: 'India Passport' },
    { presetId: 'us-passport', label: 'US Passport / Visa' },
    { presetId: 'uk-passport', label: 'UK Passport' },
    { presetId: 'schengen-visa', label: 'Schengen Visa' },
    { presetId: 'canada-passport', label: 'Canada Passport' },
    { presetId: 'india-upsc-ssc', label: 'UPSC / NEET / SSC' }
  ],
  [
    { presetId: 'us-dv-lottery', label: 'US Green Card (DV)' },
    { presetId: 'india-pan-form', label: 'India PAN Photo' },
    { presetId: 'india-stamp', label: 'Stamp Size (2×2.5cm)' },
    { presetId: 'india-signature', label: 'Form Signature' },
    { presetId: 'uae-visa', label: 'UAE / Dubai Visa' },
    { presetId: 'custom', label: 'Custom Size' }
  ]
];
