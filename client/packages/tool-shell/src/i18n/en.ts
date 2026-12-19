// packages/tool-shell/src/i18n/en.ts
// Single source of truth: re-exports runtime public/assets/i18n/en.json so bundled fallback
// and runtime JSON can never drift. Translators edit only JSON files under client/public/assets/i18n/.
import enJson from '../../../../public/assets/i18n/en.json';

export const EN_TRANSLATIONS = enJson;
