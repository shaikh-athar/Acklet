/**
 * Canonical Format Aliases Map
 * Maps file extension variants to their single canonical output format name.
 * Canonical name for JPEG is strictly "jpg".
 */
export const FORMAT_ALIASES: Record<string, string> = {
  jpeg: 'jpg',
  jpe: 'jpg',
  jif: 'jpg',
  jfif: 'jpg',
  htm: 'html',
  markdown: 'md',
  yml: 'yaml',
  tif: 'tiff',
  text: 'txt'
};

/**
 * Normalizes any format string or extension variant to its canonical format name.
 */
export function normalizeTargetFormat(ext: string): string {
  if (!ext) return '';
  const clean = ext.trim().toLowerCase().replace(/^\./, '');
  return FORMAT_ALIASES[clean] || clean;
}
