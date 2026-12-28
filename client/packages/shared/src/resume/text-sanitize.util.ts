// apps/tool-resume-builder/src/utils/text-sanitize.util.ts

/**
 * Characters safely supported by pdf-lib standard WinAnsi fonts (plus common punctuation we normalize).
 */
const SYMBOL_REPLACEMENTS: Array<[RegExp, string]> = [
  [/[\u2018\u2019\u201A\u2032]/g, "'"],
  [/[\u201C\u201D\u201E\u2033]/g, '"'],
  [/[\u2013\u2014\u2212]/g, '\u2013'],
  [/\u2026/g, '...'],
  [/\u00A0/g, ' '],
  [/[\u200B-\u200D\uFEFF]/g, ''],
  [/[\u25AA\u25AB\u25B8\u25BA\u25CF\u25CB\u25E6\u2023\u2043]/g, '\u2022'],
  [/\u2192|\u2794|\u279C/g, '->'],
  [/\u2190/g, '<-'],
  [/\u00D7/g, 'x'],
];

const WINANSI_SAFE_RE = /^[\x09\x0A\x0D\x20-\x7E\xA0-\xFF\u2013\u2014\u2018\u2019\u201C\u201D\u2022\u2026\u20AC]$/;

/**
 * Normalizes a string so pdf-lib standard fonts (WinAnsi) can render selectable text without throwing.
 */
export function sanitizeForPdf(input: string): string {
  if (!input) return '';
  let out = input;
  for (const [pattern, replacement] of SYMBOL_REPLACEMENTS) {
    out = out.replace(pattern, replacement);
  }
  let result = '';
  for (const ch of out) {
    if (WINANSI_SAFE_RE.test(ch)) {
      result += ch;
    } else if (ch.trim().length > 0) {
      result += ' ';
    }
  }
  return result.replace(/[ \t]{2,}/g, ' ').trim();
}

/**
 * Finds unusual non-ATS characters (emojis, decorative bullets, arrows, zero-width spaces, non-standard glyphs).
 */
export function findUnusualCharacters(text: string): string[] {
  const found = new Set<string>();
  const decorativeRe = /[\u200B-\u200D\uFEFF\u25A0-\u27BF\u2B00-\u2BFF\u{1F000}-\u{1FAFF}]/gu;
  let match: RegExpExecArray | null;
  while ((match = decorativeRe.exec(text)) !== null) {
    const ch = match[0];
    if (ch === '\u200B' || ch === '\u200C' || ch === '\u200D' || ch === '\uFEFF') {
      found.add('Zero-width space');
    } else {
      found.add(ch);
    }
  }
  return [...found].slice(0, 12);
}

/**
 * Strips leading bullet glyphs a user may have pasted into a bullet textarea line.
 */
export function stripLeadingBullet(line: string): string {
  return line.replace(/^\s*(?:[\u2022\u25AA\u25B8\u25CF\u25E6\-\*\+]\s*)+/, '').trim();
}
