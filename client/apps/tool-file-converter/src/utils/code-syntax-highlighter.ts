// apps/tool-file-converter/src/utils/code-syntax-highlighter.ts

export const EDITOR_PREVIEW_FORMATS: ReadonlySet<string> = new Set([
  'txt',
  'csv',
  'tsv',
  'yaml',
  'yml',
  'xml',
  'json',
  'geojson',
  'ics',
  'vcf',
  'srt',
  'vtt'
]);

export function isEditorPreviewFormat(format?: string | null): boolean {
  if (!format) return false;
  return EDITOR_PREVIEW_FORMATS.has(format.trim().toLowerCase());
}

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Splits highlighted HTML into per-line fragments while balancing open `<span>`
 * elements across newlines so every line renders safely inside its own grid row.
 */
function splitHtmlPreservingSpans(html: string): string[] {
  const rawLines = html.split('\n');
  const openTags: string[] = [];
  return rawLines.map(line => {
    const prefix = openTags.join('');
    const tagRegex = /<span\b[^>]*>|<\/span>/g;
    let match: RegExpExecArray | null;
    while ((match = tagRegex.exec(line)) !== null) {
      if (match[0] === '</span>') {
        openTags.pop();
      } else {
        openTags.push(match[0]);
      }
    }
    const suffix = '</span>'.repeat(openTags.length);
    const closedLine = prefix + line + suffix;
    return closedLine.length > 0 ? closedLine : '&nbsp;';
  });
}

function highlightJson(escaped: string): string {
  let bracketDepth = 0;
  return escaped.replace(
    /(&quot;(?:\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\&]|&(?!quot;))*?&quot;(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|[{}\[\]]|:|,)/g,
    match => {
      if (match.startsWith('&quot;')) {
        if (match.endsWith(':')) {
          const colonIdx = match.lastIndexOf(':');
          const keyPart = match.slice(0, colonIdx);
          const wsColon = match.slice(colonIdx);
          return `<span class="hl-key">${keyPart}</span><span class="hl-colon">${wsColon}</span>`;
        }
        return `<span class="hl-string">${match}</span>`;
      }
      if (match === 'true' || match === 'false') {
        return `<span class="hl-boolean">${match}</span>`;
      }
      if (match === 'null') {
        return `<span class="hl-null">${match}</span>`;
      }
      if (/^-?\d/.test(match)) {
        return `<span class="hl-number">${match}</span>`;
      }
      if (match === '{' || match === '[') {
        bracketDepth++;
        const lvl = ((bracketDepth - 1) % 3) + 1;
        return `<span class="hl-bracket lvl-${lvl}">${match}</span>`;
      }
      if (match === '}' || match === ']') {
        const lvl = ((Math.max(1, bracketDepth) - 1) % 3) + 1;
        if (bracketDepth > 0) bracketDepth--;
        return `<span class="hl-bracket lvl-${lvl}">${match}</span>`;
      }
      if (match === ':') return `<span class="hl-colon">:</span>`;
      if (match === ',') return `<span class="hl-comma">,</span>`;
      return match;
    }
  );
}

function highlightYamlScalar(val: string): string {
  const trimmed = val.trim();
  if (!trimmed) return val;
  if (trimmed.startsWith('#')) {
    return `<span class="hl-comment">${val}</span>`;
  }
  const commentMatch = val.match(/^(.+?)(\s+#.*)$/);
  if (commentMatch && !trimmed.startsWith('&quot;') && !trimmed.startsWith('&#39;')) {
    return highlightYamlScalar(commentMatch[1]) + `<span class="hl-comment">${commentMatch[2]}</span>`;
  }
  if (/^(&quot;.*&quot;|&#39;.*&#39;)$/.test(trimmed)) {
    return val.replace(trimmed, `<span class="hl-string">${trimmed}</span>`);
  }
  if (/^(true|false|yes|no|on|off)$/i.test(trimmed)) {
    return val.replace(trimmed, `<span class="hl-boolean">${trimmed}</span>`);
  }
  if (/^(null|~)$/i.test(trimmed)) {
    return val.replace(trimmed, `<span class="hl-null">${trimmed}</span>`);
  }
  if (/^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(trimmed)) {
    return val.replace(trimmed, `<span class="hl-number">${trimmed}</span>`);
  }
  if (/^[\[\]{}|>&*!].*/.test(trimmed)) {
    return val.replace(trimmed, `<span class="hl-punct">${trimmed}</span>`);
  }
  return val.replace(trimmed, `<span class="hl-string">${trimmed}</span>`);
}

function highlightYaml(escaped: string): string {
  return escaped
    .split('\n')
    .map(line => {
      if (/^\s*#/.test(line)) {
        return `<span class="hl-comment">${line}</span>`;
      }
      if (/^\s*(---|\.\.\.)\s*$/.test(line)) {
        return `<span class="hl-keyword">${line}</span>`;
      }
      const keyMatch = line.match(/^(\s*)(-\s+)?([^:\s][^:]*?|&quot;.*?&quot;|&#39;.*?&#39;)(\s*:)(.*)$/);
      if (keyMatch) {
        const [, indent, dash = '', key, colon, rest] = keyMatch;
        const dashHtml = dash ? `<span class="hl-punct">${dash}</span>` : '';
        return `${indent}${dashHtml}<span class="hl-key">${key}</span><span class="hl-colon">${colon}</span>${highlightYamlScalar(rest)}`;
      }
      const listItemMatch = line.match(/^(\s*)(-\s+)(.*)$/);
      if (listItemMatch) {
        const [, indent, dash, rest] = listItemMatch;
        return `${indent}<span class="hl-punct">${dash}</span>${highlightYamlScalar(rest)}`;
      }
      return highlightYamlScalar(line);
    })
    .join('\n');
}

function highlightXmlAttrs(attrChunk: string): string {
  return attrChunk.replace(
    /([A-Za-z_][A-Za-z0-9_.:-]*)(\s*=\s*)(&quot;[^&]*&quot;|&#39;[^&]*&#39;|[^\s]+)/g,
    (_m, name, eq, val) =>
      `<span class="hl-attr">${name}</span><span class="hl-punct">${eq}</span><span class="hl-string">${val}</span>`
  );
}

function highlightXml(escaped: string): string {
  return escaped.replace(
    /(&lt;!--[\s\S]*?--&gt;|&lt;\?[\s\S]*?\?&gt;|&lt;\/?[A-Za-z_][A-Za-z0-9_.:-]*[\s\S]*?\/?&gt;)/g,
    token => {
      if (token.startsWith('&lt;!--')) {
        return `<span class="hl-comment">${token}</span>`;
      }
      if (token.startsWith('&lt;?')) {
        return `<span class="hl-keyword">${token}</span>`;
      }
      const tagMatch = token.match(/^(&lt;\/?)([A-Za-z_][A-Za-z0-9_.:-]*)([\s\S]*?)(\/?&gt;)$/);
      if (!tagMatch) return token;
      const [, open, tagName, attrs, close] = tagMatch;
      return `<span class="hl-punct">${open}</span><span class="hl-key">${tagName}</span>${highlightXmlAttrs(attrs)}<span class="hl-punct">${close}</span>`;
    }
  );
}

function highlightDelimited(escaped: string, delimiter: ',' | '\t'): string {
  const escapedDelim = delimiter === '\t' ? '\t' : ',';
  const cellPattern =
    delimiter === '\t'
      ? /(&quot;(?:&quot;&quot;|[^&]|&(?!quot;))*&quot;|\t|[^\t]+)/g
      : /(&quot;(?:&quot;&quot;|[^&]|&(?!quot;))*&quot;|,|[^,]+)/g;

  return escaped
    .split('\n')
    .map((line, idx) => {
      if (!line.trim()) return line;
      return line.replace(cellPattern, part => {
        if (part === escapedDelim) {
          return `<span class="hl-punct">${part}</span>`;
        }
        if (idx === 0) {
          return `<span class="hl-key">${part}</span>`;
        }
        const t = part.trim();
        if (part.startsWith('&quot;')) {
          return `<span class="hl-string">${part}</span>`;
        }
        if (/^(true|false)$/i.test(t)) {
          return `<span class="hl-boolean">${part}</span>`;
        }
        if (/^-?\d+(?:\.\d+)?$/.test(t)) {
          return `<span class="hl-number">${part}</span>`;
        }
        return part;
      });
    })
    .join('\n');
}

function highlightRecordProperties(escaped: string): string {
  return escaped
    .split('\n')
    .map(line => {
      if (/^(?:BEGIN|END):/i.test(line)) {
        const colonIdx = line.indexOf(':');
        return `<span class="hl-keyword">${line.slice(0, colonIdx)}</span><span class="hl-colon">:</span><span class="hl-type">${line.slice(colonIdx + 1)}</span>`;
      }
      const propMatch = line.match(/^([A-Za-z0-9-]+)((?:;[^:]*)?)(:)(.*)$/);
      if (propMatch) {
        const [, prop, params, colon, value] = propMatch;
        const paramHtml = params
          ? params.replace(/;([^=;]+)=([^;]*)/g, ';<span class="hl-attr">$1</span>=<span class="hl-string">$2</span>')
          : '';
        const valTrim = value.trim();
        const valHtml = /^\d{8}(?:T\d{6}Z?)?$/.test(valTrim)
          ? `<span class="hl-number">${value}</span>`
          : `<span class="hl-string">${value}</span>`;
        return `<span class="hl-key">${prop}</span>${paramHtml}<span class="hl-colon">${colon}</span>${valHtml}`;
      }
      return line;
    })
    .join('\n');
}

function highlightSubtitles(escaped: string): string {
  return escaped
    .split('\n')
    .map(line => {
      const trimmed = line.trim();
      if (/^(WEBVTT|NOTE\b)/.test(trimmed)) {
        return `<span class="hl-keyword">${line}</span>`;
      }
      if (/^\d+$/.test(trimmed)) {
        return `<span class="hl-number">${line}</span>`;
      }
      if (line.includes('--&gt;')) {
        return line.replace(/--&gt;/g, '<span class="hl-punct">--&gt;</span>')
          .replace(/(\d{2}:\d{2}:\d{2}[.,]\d{3})/g, '<span class="hl-type">$1</span>');
      }
      return line;
    })
    .join('\n');
}

/**
 * Produces one sanitized syntax-highlighted HTML fragment per source line
 * for editor-style previewing in Light & Dark themes.
 */
export function buildHighlightedEditorLines(rawText: string, format?: string | null): string[] {
  if (rawText == null || rawText.length === 0) return [];
  const normalized = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const escaped = escapeHtml(normalized);
  const lang = (format || 'txt').trim().toLowerCase();

  let highlighted: string;
  switch (lang) {
    case 'json':
    case 'geojson':
      highlighted = highlightJson(escaped);
      break;
    case 'yaml':
    case 'yml':
      highlighted = highlightYaml(escaped);
      break;
    case 'xml':
      highlighted = highlightXml(escaped);
      break;
    case 'csv':
      highlighted = highlightDelimited(escaped, ',');
      break;
    case 'tsv':
      highlighted = highlightDelimited(escaped, '\t');
      break;
    case 'ics':
    case 'vcf':
      highlighted = highlightRecordProperties(escaped);
      break;
    case 'srt':
    case 'vtt':
      highlighted = highlightSubtitles(escaped);
      break;
    default:
      highlighted = escaped;
      break;
  }

  return splitHtmlPreservingSpans(highlighted);
}
