// apps/tool-passport-photo/src/config/feature-flags.config.ts

/**
 * Phase separation feature flags.
 * Phase 1 ships with all Phase 2/3 enhancements disabled until dry test passes.
 */
export interface PassportFeatureFlags {
  autoFaceCrop: boolean;
  backgroundReplacement: boolean;
  multiPhotoSheet: boolean;
  imageAdjustments: boolean;
  complianceChecklist: boolean;
  presetPersistence: boolean;
  batchMode: boolean;
  officialPresetLinks: boolean;
}

export const PASSPORT_FEATURE_FLAGS: Readonly<PassportFeatureFlags> = {
  autoFaceCrop: false,
  backgroundReplacement: false,
  multiPhotoSheet: false,
  imageAdjustments: false,
  complianceChecklist: false,
  presetPersistence: false,
  batchMode: false,
  officialPresetLinks: false
};
