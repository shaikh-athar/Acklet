import { BlockTextFormat } from '../models/doc.model';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function sanitizeHref(url?: string): string {
  const trimmed = (url || '').trim();
  if (/^(https:\/\/|http:\/\/|mailto:)/i.test(trimmed)) {
    return escapeHtml(trimmed);
  }
  return '#';
}

function wrapSegment(escapedText: string, active: BlockTextFormat[]): string {
  let out = escapedText;
  for (const fmt of active) {
    switch (fmt.type) {
      case 'bold':
        out = `<strong>${out}</strong>`;
        break;
      case 'italic':
        out = `<em>${out}</em>`;
        break;
      case 'underline':
        out = `<u>${out}</u>`;
        break;
      case 'strikethrough':
        out = `<s>${out}</s>`;
        break;
      case 'code':
        out = `<code class="docs-inline-code">${out}</code>`;
        break;
      case 'highlight':
        out = `<mark class="docs-highlight">${out}</mark>`;
        break;
      case 'link':
        out = `<a href="${sanitizeHref(fmt.url)}" target="_blank" rel="noopener noreferrer" class="docs-story-link">${out}</a>`;
        break;
    }
  }
  return out;
}

/**
 * Renders plain text + BlockTextFormat spans cleanly without mutating character offsets
 * when formats overlap or sit side-by-side. Falls back to inline markdown syntax when
 * no explicit format spans are present.
 */
export function renderInlineHtml(text: string, formats?: BlockTextFormat[]): string {
  if (!text) return '';

  if (formats && formats.length > 0) {
    const validFormats = formats.filter(
      f => f.start >= 0 && f.end <= text.length && f.start < f.end
    );
    if (validFormats.length > 0) {
      const pointSet = new Set<number>([0, text.length]);
      for (const f of validFormats) {
        pointSet.add(f.start);
        pointSet.add(f.end);
      }
      const points = Array.from(pointSet).sort((a, b) => a - b);
      let html = '';

      for (let i = 0; i < points.length - 1; i++) {
        const segStart = points[i];
        const segEnd = points[i + 1];
        if (segStart >= segEnd) continue;
        const rawSlice = text.slice(segStart, segEnd);
        const covering = validFormats.filter(f => f.start <= segStart && f.end >= segEnd);
        html += wrapSegment(escapeHtml(rawSlice), covering);
      }
      return html;
    }
  }

  let escaped = escapeHtml(text);
  escaped = escaped.replace(/`([^`]+)`/g, '<code class="docs-inline-code">$1</code>');
  escaped = escaped.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  escaped = escaped.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  escaped = escaped.replace(/\b_([^_]+)_\b/g, '<em>$1</em>');
  escaped = escaped.replace(/~~([^~]+)~~/g, '<s>$1</s>');
  escaped = escaped.replace(/==([^=]+)==/g, '<mark class="docs-highlight">$1</mark>');
  escaped = escaped.replace(
    /\[([^\]]+)\]\((https:\/\/[^)\s]+|mailto:[^)\s]+)\)/gi,
    '<a href="$2" target="_blank" rel="noopener noreferrer" class="docs-story-link">$1</a>'
  );
  return escaped;
}
