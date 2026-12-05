// apps/tool-file-converter/src/services/converter-settings-hash.util.ts

export interface ConverterV2Settings {
  outputFormat: string;
  quality?: number;
  targetBytes?: number;
  targetPercentage?: number;
  resizeMode?: 'percentage' | 'dimensions' | 'none';
  resizeWidth?: number;
  resizeHeight?: number;
  resizePercentage?: number;
  tool?: string;
}

/**
 * Encodes converter settings into the shared Acklet hash format.
 * Format: #s=tool:conv;fmt:webp;q:85;...
 * Zero personal data, zero filenames, zero raw image buffers.
 */
export function encodeConverterSettingsToHash(settings: ConverterV2Settings): string {
  const parts: string[] = ['tool:conv'];

  if (settings.outputFormat && settings.outputFormat !== 'original') {
    const fmt = settings.outputFormat.toLowerCase() === 'jpeg' ? 'jpg' : settings.outputFormat.toLowerCase();
    parts.push(`fmt:${fmt}`);
  }

  if (settings.quality && settings.quality > 0 && settings.quality <= 100) {
    parts.push(`q:${Math.round(settings.quality)}`);
  }

  if (settings.targetBytes && settings.targetBytes > 0) {
    const bytes = settings.targetBytes;
    if (bytes >= 1024 * 1024 && bytes % (1024 * 1024) === 0) {
      parts.push(`t:${(bytes / (1024 * 1024)).toFixed(0)}mb`);
    } else if (bytes >= 1024 * 1024) {
      parts.push(`t:${(bytes / (1024 * 1024)).toFixed(1)}mb`);
    } else if (bytes >= 1024 && bytes % 1024 === 0) {
      parts.push(`t:${(bytes / 1024).toFixed(0)}kb`);
    } else if (bytes >= 1024) {
      parts.push(`t:${(bytes / 1024).toFixed(1)}kb`);
    } else {
      parts.push(`t:${bytes}b`);
    }
  } else if (settings.targetPercentage && settings.targetPercentage > 0) {
    parts.push(`t:${Math.round(settings.targetPercentage)}p`);
  }

  if (settings.resizeMode === 'dimensions' && settings.resizeWidth && settings.resizeHeight) {
    parts.push(`r:${settings.resizeWidth}x${settings.resizeHeight}`);
  } else if (settings.resizeMode === 'percentage' && settings.resizePercentage && settings.resizePercentage !== 100) {
    parts.push(`r:${settings.resizePercentage}p`);
  } else {
    parts.push('r:none');
  }

  return `#s=${parts.join(';')}`;
}

/**
 * Decodes converter settings from a URL hash string.
 * Supports #s=...;... format with optional tool identifier.
 * Safe fallback on malformed input, zero thrown errors.
 */
export function decodeConverterSettingsFromHash(hash: string): Partial<ConverterV2Settings> | null {
  if (!hash || typeof hash !== 'string' || !hash.includes('#s=')) {
    return null;
  }

  try {
    const sIndex = hash.indexOf('#s=');
    const raw = hash.substring(sIndex + 3).split('&')[0];
    if (!raw || !raw.trim()) return null;

    const tokens = raw.split(';');
    const result: Partial<ConverterV2Settings> = {};
    let validTokenFound = false;

    for (const token of tokens) {
      const trimmed = token.trim();
      if (!trimmed) continue;
      const colonIdx = trimmed.indexOf(':');
      if (colonIdx <= 0) continue;

      const key = trimmed.substring(0, colonIdx).trim().toLowerCase();
      const val = trimmed.substring(colonIdx + 1).trim();
      if (!val) continue;

      if (key === 'tool') {
        result.tool = val.toLowerCase();
        validTokenFound = true;
      } else if (key === 'fmt') {
        const fmt = val.toLowerCase();
        result.outputFormat = fmt === 'jpeg' ? 'jpg' : fmt;
        validTokenFound = true;
      } else if (key === 'q') {
        const lowerVal = val.toLowerCase();
        if (lowerVal === 'better') {
          result.quality = 90;
          validTokenFound = true;
        } else if (lowerVal === 'balanced') {
          result.quality = 80;
          validTokenFound = true;
        } else if (lowerVal === 'smallest') {
          result.quality = 60;
          validTokenFound = true;
        } else {
          const q = parseInt(val, 10);
          if (!isNaN(q)) {
            result.quality = Math.max(1, Math.min(100, q));
            validTokenFound = true;
          }
        }
      } else if (key === 't') {
        const lowerVal = val.toLowerCase();
        const byteMatch = lowerVal.match(/^(\d+(?:\.\d+)?)(b|kb|mb)$/);
        const pctMatch = lowerVal.match(/^(\d+(?:\.\d+)?)(?:p|%)$/);

        if (byteMatch) {
          const num = parseFloat(byteMatch[1]);
          const unit = byteMatch[2];
          let bytes = num;
          if (unit === 'kb') bytes = num * 1024;
          if (unit === 'mb') bytes = num * 1024 * 1024;
          result.targetBytes = Math.max(10, Math.min(100 * 1024 * 1024, Math.round(bytes)));
          validTokenFound = true;
        } else if (pctMatch) {
          const num = parseFloat(pctMatch[1]);
          result.targetPercentage = Math.max(1, Math.min(99, Math.round(num)));
          validTokenFound = true;
        }
      } else if (key === 'r') {
        const lowerVal = val.toLowerCase();
        if (lowerVal === 'none') {
          result.resizeMode = 'none';
          validTokenFound = true;
        } else if (lowerVal.endsWith('p')) {
          const pct = parseInt(lowerVal.replace('p', ''), 10);
          if (!isNaN(pct)) {
            result.resizeMode = 'percentage';
            result.resizePercentage = Math.max(1, Math.min(100, pct));
            validTokenFound = true;
          }
        } else if (lowerVal.includes('x')) {
          const [wStr, hStr] = lowerVal.split('x');
          const w = parseInt(wStr, 10);
          const h = parseInt(hStr, 10);
          if (!isNaN(w) && !isNaN(h)) {
            result.resizeMode = 'dimensions';
            result.resizeWidth = Math.max(1, Math.min(16384, w));
            result.resizeHeight = Math.max(1, Math.min(16384, h));
            validTokenFound = true;
          }
        }
      }
    }

    return validTokenFound && Object.keys(result).length > 0 ? result : null;
  } catch {
    return null;
  }
}
