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
    text: 'passport-photo.heroLines.needACompliantPassportPhoto',
    highlight: 'passport-photo.heroLines.passportPhoto'
  },
  {
    text: 'passport-photo.heroLines.yourIdPhotoSizedInSeconds',
    highlight: 'passport-photo.heroLines.sizedInSeconds'
  },
  {
    text: 'passport-photo.heroLines.perfectFitForEveryVisaForm',
    highlight: 'passport-photo.heroLines.everyVisaForm'
  },
  {
    text: 'passport-photo.heroLines.readyForIndiaUsUkEu',
    highlight: 'passport-photo.heroLines.indiaUsUkEu'
  },
  {
    text: 'passport-photo.heroLines.hitStrictPortalKbLimitsEasily',
    highlight: 'passport-photo.heroLines.portalKbLimits'
  },
  {
    text: 'passport-photo.heroLines.cropItSizeItDownloadSharp',
    highlight: 'passport-photo.heroLines.downloadSharp'
  }
];

/**
 * Two alternating 6-chip groups for the Popular Resizers crossfade stage.
 */
export const POPULAR_RESIZER_GROUPS: PopularResizerChip[][] = [
  [
    { presetId: 'india-passport', label: 'passport-photo.heroLines.indiaPassport' },
    { presetId: 'us-passport', label: 'passport-photo.heroLines.usPassportVisa' },
    { presetId: 'uk-passport', label: 'passport-photo.heroLines.ukPassport' },
    { presetId: 'schengen-visa', label: 'passport-photo.heroLines.schengenVisa' },
    { presetId: 'canada-passport', label: 'passport-photo.heroLines.canadaPassport' },
    { presetId: 'india-upsc-ssc', label: 'passport-photo.heroLines.upscNeetSsc' }
  ],
  [
    { presetId: 'us-dv-lottery', label: 'passport-photo.heroLines.usGreenCardDv' },
    { presetId: 'india-pan-form', label: 'passport-photo.heroLines.indiaPanPhoto' },
    { presetId: 'india-stamp', label: 'passport-photo.heroLines.stampSize225cm' },
    { presetId: 'india-signature', label: 'passport-photo.heroLines.formSignature' },
    { presetId: 'uae-visa', label: 'passport-photo.heroLines.uaeDubaiVisa' },
    { presetId: 'custom', label: 'passport-photo.heroLines.customSize' }
  ]
];
