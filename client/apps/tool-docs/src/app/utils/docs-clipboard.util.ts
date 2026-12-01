// client/apps/tool-docs/src/app/utils/docs-clipboard.util.ts

import { DocBlock } from '../models/doc.model';
import { ToolDocSection } from '../models/tool-doc.model';

export function execCommandCopyFallback(text: string): boolean {
  if (typeof document === 'undefined' || !document.body || typeof document.createElement !== 'function') {
    return false;
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    ta.style.left = '-9999px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    const activeEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    ta.focus();
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = typeof document.execCommand === 'function' ? document.execCommand('copy') : false;
    document.body.removeChild(ta);
    activeEl?.focus({ preventScroll: true });
    return ok;
  } catch {
    return false;
  }
}

/**
 * Copies plain text reliably using the Async Clipboard API when allowed,
 * falling back to synchronous execCommand('copy') when unavailable or rejected.
 */
export function writeTextToClipboard(text: string): Promise<boolean> {
  if (!text) return Promise.resolve(false);

  const isInsecureOrigin = typeof window !== 'undefined' && window.isSecureContext === false;
  const hasClipboardApi = typeof navigator !== 'undefined' && typeof navigator.clipboard?.writeText === 'function';

  if (isInsecureOrigin || !hasClipboardApi) {
    return Promise.resolve(execCommandCopyFallback(text));
  }

  return navigator.clipboard.writeText(text).then(
    () => true,
    () => execCommandCopyFallback(text)
  );
}

function serializeToolSectionToText(section?: ToolDocSection): string {
  if (!section) return '';
  const parts: string[] = [];
  if (section.title?.trim()) parts.push(section.title.trim());
  if (section.subtitle?.trim()) parts.push(section.subtitle.trim());
  if (section.body?.trim()) parts.push(section.body.trim());
  if (section.bullets?.length) parts.push(...section.bullets.filter(Boolean).map(b => `- ${b.trim()}`));
  if (section.pros?.length) parts.push(...section.pros.filter(Boolean).map(p => `+ ${p.trim()}`));
  if (section.cons?.length) parts.push(...section.cons.filter(Boolean).map(c => `- ${c.trim()}`));
  if (section.features?.length) parts.push(...section.features.map(f => [f.title, f.description].filter(Boolean).join(': ')).filter(Boolean));
  if (section.steps?.length) parts.push(...section.steps.map((s, i) => `${i + 1}. ${[s.title, s.description].filter(Boolean).join(' — ')}`).filter(Boolean));
  if (section.limitations?.length) parts.push(...section.limitations.map(l => [l.title, l.explanation].filter(Boolean).join(': ')).filter(Boolean));
  if (section.alternatives?.length) parts.push(...section.alternatives.map(a => [a.name, a.pricingLabel, a.description, a.url].filter(Boolean).join(' — ')).filter(Boolean));
  if (section.faqs?.length) parts.push(...section.faqs.map(q => [q.question, q.answer].filter(Boolean).join('\n')).filter(Boolean));
  return parts.join('\n').trim();
}

/**
 * Produces human-readable clipboard text for any DocBlock type so copying blocks
 * transfers actual content rather than raw type names.
 */
export function serializeDocBlockToText(block: DocBlock): string {
  switch (block.type) {
    case 'bullet_list':
      return (block.items || []).filter(i => i?.trim()).map(i => `- ${i}`).join('\n');
    case 'numbered_list':
      return (block.items || []).filter(i => i?.trim()).map((i, idx) => `${idx + 1}. ${i}`).join('\n');
    case 'checklist':
      return (block.checklistItems || [])
        .filter(c => c.text?.trim())
        .map(c => `- [${c.checked ? 'x' : ' '}] ${c.text}`)
        .join('\n');
    case 'table':
      return (block.tableData?.rows || [])
        .map(row => row.join('\t'))
        .filter(line => line.trim().length > 0)
        .join('\n');
    case 'divider':
      return '---';
    case 'tool_section':
      return serializeToolSectionToText(block.toolSection);
    case 'toggle':
      return [block.toggleTitle, block.text, ...(block.toggleBlocks || []).map(serializeDocBlockToText)]
        .filter(v => v?.trim())
        .join('\n');
    case 'image':
      return [
        block.caption,
        block.alt,
        block.url,
        ...(block.images || []).map(img => [img.caption, img.alt, img.url].filter(Boolean).join(' — '))
      ].filter(v => v?.trim()).join('\n');
    case 'video':
    case 'diagram':
      return [block.caption, block.alt, block.url, block.text].filter(v => v?.trim()).join(' — ');
    case 'file':
      return [block.fileName || block.caption, block.fileUrl || block.url].filter(v => v?.trim()).join(' — ');
    case 'embed':
    case 'link_card':
    case 'button_cta':
    case 'presentation':
      return [block.linkTitle, block.linkDescription, block.text, block.caption, block.url].filter(v => v?.trim()).join(' — ');
    default:
      return (block.text || block.caption || block.url || '').trim();
  }
}

export function serializeDocBlocksToText(blocks: DocBlock[]): string {
  return blocks
    .map(serializeDocBlockToText)
    .filter(text => text.length > 0)
    .join('\n\n');
}
