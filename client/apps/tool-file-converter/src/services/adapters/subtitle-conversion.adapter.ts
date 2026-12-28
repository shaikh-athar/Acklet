// apps/tool-file-converter/src/services/adapters/subtitle-conversion.adapter.ts
import { Injectable } from '@angular/core';
import { IConversionAdapter } from '../adapter.interface';
import { ConversionOptions, ConversionResult, ExecutionMode, FileCategory, FormatDescriptor } from '../../models/converter.models';
import { traceInputFile, validateSubtitleInputMismatch } from '../../utils/file-trace.util';

const SUPPORTED_OUTPUTS_MAP: Record<string, FormatDescriptor[]> = {
  srt: [
    { format: 'vtt', label: 'WebVTT (.vtt)', extension: 'vtt', mimeType: 'text/vtt', category: 'subtitle', executionMode: 'browser', description: 'Standard HTML5 and web video subtitle format', lossless: true },
    { format: 'txt', label: 'Plain Text (.txt)', extension: 'txt', mimeType: 'text/plain', category: 'subtitle', executionMode: 'browser', description: 'Clean subtitle dialogue text without timestamps or tags', lossless: false }
  ],
  vtt: [
    { format: 'srt', label: 'SubRip (.srt)', extension: 'srt', mimeType: 'text/plain', category: 'subtitle', executionMode: 'browser', description: 'Universal media player subtitle format', lossless: true },
    { format: 'txt', label: 'Plain Text (.txt)', extension: 'txt', mimeType: 'text/plain', category: 'subtitle', executionMode: 'browser', description: 'Clean subtitle dialogue text without timestamps or tags', lossless: false }
  ]
};

interface SubtitleCue {
  id?: string;
  startTime: string; // HH:MM:SS.mmm or HH:MM:SS,mmm
  endTime: string;
  settings?: string;
  lines: string[];
}

@Injectable({
  providedIn: 'root'
})
export class SubtitleConversionAdapter implements IConversionAdapter {
  readonly id = 'subtitle-adapter';
  readonly name = 'Subtitle Conversion Adapter';
  readonly category: FileCategory = 'subtitle';
  readonly executionMode: ExecutionMode = 'browser';

  canConvert(sourceFormat: string, targetFormat: string): boolean {
    const src = sourceFormat.toLowerCase();
    const tgt = targetFormat.toLowerCase();
    const available = SUPPORTED_OUTPUTS_MAP[src];
    if (!available) return false;
    return available.some(out => out.format === tgt);
  }

  getSupportedOutputs(sourceFormat: string): FormatDescriptor[] {
    const src = sourceFormat.toLowerCase();
    return SUPPORTED_OUTPUTS_MAP[src] || [];
  }

  async convert(
    file: File,
    sourceFormat: string,
    targetFormat: string,
    options?: ConversionOptions,
    onProgress?: (progress: number, stage?: string) => void,
    abortSignal?: AbortSignal
  ): Promise<ConversionResult> {
    const startTime = performance.now();
    const src = sourceFormat.toLowerCase();
    const tgt = targetFormat.toLowerCase();

    if (abortSignal?.aborted) {
      throw new Error('Conversion cancelled by user.');
    }

    onProgress?.(15, 'Reading subtitle text...');
    const trace = await traceInputFile(file);
    console.info(
      `[SubtitleConversionAdapter] Received input file="${trace.fileName}" size=${trace.sizeBytes} sha256=${trace.sha256} first200Bytes="${trace.first200Bytes}"`
    );
    const rawText = await file.text();
    const mismatchError = validateSubtitleInputMismatch(file.name, src, rawText);
    if (mismatchError) {
      throw new Error(mismatchError);
    }

    if (abortSignal?.aborted) {
      throw new Error('Conversion cancelled by user.');
    }

    onProgress?.(45, 'Parsing cues and timestamp synchronization...');

    let convertedText = '';

    if (src === 'srt' && tgt === 'vtt') {
      convertedText = this.convertSrtToVtt(rawText, file.name);
    } else if (src === 'srt' && tgt === 'txt') {
      convertedText = this.convertSrtToTxt(rawText, file.name);
    } else if (src === 'vtt' && tgt === 'srt') {
      convertedText = this.convertVttToSrt(rawText, file.name);
    } else if (src === 'vtt' && tgt === 'txt') {
      convertedText = this.convertVttToTxt(rawText, file.name);
    } else {
      throw new Error(`Unsupported subtitle conversion direction: ${sourceFormat} to ${targetFormat}`);
    }

    if (abortSignal?.aborted) {
      throw new Error('Conversion cancelled by user.');
    }

    onProgress?.(85, 'Validating output formatting...');

    const targetMime = tgt === 'vtt' ? 'text/vtt;charset=utf-8' : 'text/plain;charset=utf-8';
    const outputBlob = new Blob([convertedText], { type: targetMime });

    onProgress?.(100, 'Subtitle conversion complete!');

    const baseName = this.extractBaseName(file.name);
    const outputExtension = tgt;
    const outputFileName = `${baseName}.${outputExtension}`;

    return {
      success: true,
      blob: outputBlob,
      outputFormat: tgt,
      outputExtension,
      outputFileName,
      outputSize: outputBlob.size,
      durationMs: Math.round(performance.now() - startTime)
    };
  }

  private convertSrtToVtt(srtText: string, fileName = 'input.srt'): string {
    const cues = this.parseSrtCues(srtText, fileName);
    const blocks: string[] = [];
    let emptySkipped = 0;

    for (const cue of cues) {
      const formatted = this.formatCueLinesForVtt(cue.lines);
      if (formatted.lines.length === 0) {
        emptySkipped++;
        continue;
      }
      const settings = this.mergeSettings(cue.settings, formatted.assSetting);
      const timing = settings ? `${cue.startTime} --> ${cue.endTime} ${settings}` : `${cue.startTime} --> ${cue.endTime}`;
      blocks.push(`${timing}\n${formatted.lines.join('\n')}`);
    }

    if (blocks.length === 0) {
      const reason = cues.length === 0
        ? 'no valid subtitle timestamp cues were found'
        : `all ${cues.length} cues contained empty or formatting-only text (${emptySkipped} skipped)`;
      throw new Error(`Not enough extractable content: ${reason} (${cues.length} cues found, 0 non-empty cues).`);
    }

    return `WEBVTT\n\n${blocks.join('\n\n')}\n`;
  }

  private convertSrtToTxt(srtText: string, fileName = 'input.srt'): string {
    const cues = this.parseSrtCues(srtText, fileName);
    const blocks: string[] = [];
    let emptySkipped = 0;

    for (const cue of cues) {
      const cleanLines = this.cleanCueLinesForTxt(cue.lines);
      if (cleanLines.length === 0) {
        emptySkipped++;
        continue;
      }
      blocks.push(cleanLines.join('\n'));
    }

    if (blocks.length === 0) {
      const reason = cues.length === 0
        ? 'no valid subtitle timestamp cues were found'
        : `all ${cues.length} cues contained empty or formatting-only text (${emptySkipped} skipped)`;
      throw new Error(`Not enough extractable content: ${reason} (${cues.length} cues found, 0 non-empty cues).`);
    }

    return `${blocks.join('\n\n')}\n`;
  }

  private convertVttToTxt(vttText: string, fileName = 'input.vtt'): string {
    const parsed = this.parseVttCues(vttText, false, fileName);
    const blocks: string[] = [];
    let emptySkipped = 0;

    for (const cue of parsed.cues) {
      const clean = this.cleanCueLinesForTxt(cue.lines);
      if (clean.length === 0) {
        emptySkipped++;
        continue;
      }
      blocks.push(clean.join('\n'));
    }

    if (blocks.length === 0) {
      const total = parsed.cues.length;
      const reason = total === 0
        ? 'no valid WebVTT cues were found'
        : `all ${total} cues contained empty or formatting-only text (${emptySkipped} skipped)`;
      throw new Error(`Not enough extractable content: ${reason} (${total} cues found, 0 non-empty cues).`);
    }

    return `${blocks.join('\n\n')}\n`;
  }

  private parseSrtCues(srtText: string, fileName = 'input.srt'): SubtitleCue[] {
    const normalized = srtText.replace(/^\uFEFF+/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    if (normalized.includes('WEBVTT')) {
      throw new Error(`INVALID_SUBTITLE_FORMAT: Invalid SRT file '${fileName}': contains WEBVTT instead of SRT.`);
    }
    const rawLines = normalized.split('\n');
    const cues: SubtitleCue[] = [];
    let inCue = false;
    let curCue: SubtitleCue | null = null;
    let pendingNumeric: string | null = null;

    for (const line of rawLines) {
      const trimmed = line.trim();
      const timing = this.parseSrtTimestamp(line);
      if (timing) {
        if (inCue && curCue) {
          cues.push(curCue);
        }
        pendingNumeric = null;
        inCue = true;
        curCue = { startTime: timing.startTime, endTime: timing.endTime, settings: timing.settings, lines: [] };
        continue;
      }
      if (trimmed === '') {
        if (inCue && curCue) {
          if (pendingNumeric !== null) {
            curCue.lines.push(pendingNumeric);
            pendingNumeric = null;
          }
          cues.push(curCue);
          inCue = false;
          curCue = null;
        } else {
          pendingNumeric = null;
        }
        continue;
      }
      if (/^\d+$/.test(trimmed)) {
        if (pendingNumeric !== null && inCue && curCue) {
          curCue.lines.push(pendingNumeric);
        }
        pendingNumeric = trimmed;
        continue;
      }
      if (inCue && curCue) {
        if (pendingNumeric !== null) {
          curCue.lines.push(pendingNumeric);
          pendingNumeric = null;
        }
        curCue.lines.push(line);
      } else {
        pendingNumeric = null;
      }
    }
    if (inCue && curCue) {
      if (pendingNumeric !== null) curCue.lines.push(pendingNumeric);
      cues.push(curCue);
    }
    return cues;
  }

  private parseSrtTimestamp(line: string): { startTime: string; endTime: string; settings: string } | null {
    const match = line.match(
      /^\s*(\d{1,4}:[0-5]\d:[0-5]\d|\d{1,2}:[0-5]\d)[,.](\d{1,3})\s*-->\s*(\d{1,4}:[0-5]\d:[0-5]\d|\d{1,2}:[0-5]\d)[,.](\d{1,3})(?:\s+(.*))?\s*$/
    );
    if (!match) return null;
    const padHms = (hms: string): string => {
      const parts = hms.split(':');
      if (parts.length === 2) return `00:${parts[0].padStart(2, '0')}:${parts[1]}`;
      return `${parts[0].length === 1 ? '0' + parts[0] : parts[0]}:${parts[1]}:${parts[2]}`;
    };
    const padMs = (ms: string): string => ms.padEnd(3, '0').slice(0, 3);
    const extraTokens = (match[5] || '').trim().split(/\s+/).filter(t =>
      /^(?:vertical:(?:rl|lr)|line:(?:-?\d+(?:\.\d+)?%|-?\d+)(?:,(?:start|center|end))?|position:\d+(?:\.\d+)?%(?:,(?:line-left|center|line-right))?|size:\d+(?:\.\d+)?%|align:(?:start|center|end|left|right))$/.test(t)
    );
    return {
      startTime: `${padHms(match[1])}.${padMs(match[2])}`,
      endTime: `${padHms(match[3])}.${padMs(match[4])}`,
      settings: extraTokens.join(' ')
    };
  }

  private formatCueLinesForVtt(rawLines: string[]): { lines: string[]; assSetting: string } {
    let assSetting = '';
    const expanded: string[] = [];
    for (const raw of rawLines) {
      if (!assSetting) {
        const alignMatch = raw.match(/\{\\(?:[^}]*\\)?an([1-9])[^}]*\}/);
        if (alignMatch) {
          assSetting = this.mapAssAlign(parseInt(alignMatch[1], 10));
        }
      }
      const noAss = raw.replace(/\{\\[^}]*\}/g, '');
      const brSplit = noAss.replace(/<br\s*\/?>/gi, '\n');
      for (const piece of brSplit.split('\n')) {
        expanded.push(piece);
      }
    }

    const outLines: string[] = [];
    const openTags: string[] = [];
    const tagTokenRegex = /<\/?[a-zA-Z][a-zA-Z0-9-]*(?:\s+[^<>]*)?>/g;
    for (const line of expanded) {
      let sb = '';
      let cursor = 0;
      tagTokenRegex.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = tagTokenRegex.exec(line)) !== null) {
        const tok = m[0];
        const supp = tok.match(/^<(\/?)(b|i|u)(?:\s+[^>]*)?>$/i);
        if (supp) {
          sb += this.escapeVttText(line.slice(cursor, m.index));
          const closing = supp[1] === '/';
          const tag = supp[2].toLowerCase();
          if (!closing) {
            openTags.push(tag);
            sb += `<${tag}>`;
          } else if (openTags.includes(tag)) {
            while (openTags.length > 0) {
              const popped = openTags.pop()!;
              sb += `</${popped}>`;
              if (popped === tag) break;
            }
          }
          cursor = m.index + tok.length;
        } else if (/^<\/?(?:font|span|div|p|strong|em|s|strike|del|ins|sub|sup|small|big|center|a|c|v|ruby|rt|lang|u1|size|color)(?:\s+[^>]*)?>$/i.test(tok)) {
          sb += this.escapeVttText(line.slice(cursor, m.index));
          cursor = m.index + tok.length;
        }
      }
      sb += this.escapeVttText(line.slice(cursor));
      if (sb.trim() !== '') {
        outLines.push(sb);
      }
    }
    if (outLines.length > 0 && openTags.length > 0) {
      let closer = '';
      while (openTags.length > 0) {
        closer += `</${openTags.pop()}>`;
      }
      outLines[outLines.length - 1] += closer;
    }
    return { lines: outLines, assSetting };
  }

  private escapeVttText(raw: string): string {
    const normalized = raw.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#39;/g, "'");
    let out = '';
    for (let i = 0; i < normalized.length; i++) {
      const ch = normalized[i];
      if (ch === '&') {
        const rem = normalized.slice(i);
        if (/^&(?:amp|lt|gt|lrm|rlm|nbsp);/.test(rem)) {
          out += '&';
        } else {
          out += '&amp;';
        }
      } else if (ch === '<') {
        out += '&lt;';
      } else if (ch === '>') {
        out += '&gt;';
      } else {
        out += ch;
      }
    }
    return out;
  }

  private decodeVttEntities(text: string): string {
    if (!text.includes('&')) return text;
    return text.replace(/&(amp|lt|gt|quot|apos|#39|nbsp|lrm|rlm);/g, (_m, name: string) => {
      switch (name) {
        case 'amp': return '&';
        case 'lt': return '<';
        case 'gt': return '>';
        case 'quot': return '"';
        case 'apos':
        case '#39': return "'";
        case 'nbsp': return ' ';
        case 'lrm': return '\u200E';
        case 'rlm': return '\u200F';
        default: return _m;
      }
    });
  }

  private cleanCueLinesForTxt(rawLines: string[]): string[] {
    const out: string[] = [];
    for (const raw of rawLines) {
      const noAss = raw.replace(/\{\\[^}]*\}/g, '');
      const brSplit = noAss.replace(/<br\s*\/?>/gi, '\n');
      for (const piece of brSplit.split('\n')) {
        const stripped = piece
          .replace(/<\/?(?:[a-zA-Z][a-zA-Z0-9._-]*(?:\s+[^<>]*)?|\d{1,4}:\d{2}(?::\d{2})?\.\d{3})>/g, '');
        const cleaned = this.decodeVttEntities(stripped).trim();
        if (cleaned !== '') out.push(cleaned);
      }
    }
    return out;
  }

  private mapAssAlign(an: number): string {
    switch (an) {
      case 7: return 'line:0% align:start';
      case 8: return 'line:0%';
      case 9: return 'line:0% align:end';
      case 4: return 'line:50% align:start';
      case 5: return 'line:50%';
      case 6: return 'line:50% align:end';
      case 1: return 'align:start';
      case 3: return 'align:end';
      default: return '';
    }
  }

  private mergeSettings(a?: string, b?: string): string {
    return [a?.trim(), b?.trim()].filter(Boolean).join(' ');
  }

  private convertVttToSrt(vttText: string, fileName = 'input.vtt'): string {
    const parsed = this.parseVttCues(vttText, true, fileName);
    const srtBlocks: string[] = [];
    let cueIndex = 1;
    let emptySkipped = 0;

    for (let i = 0; i < parsed.cues.length; i++) {
      const cue = parsed.cues[i];
      const rawNum = i + 1;
      const startComma = cue.startTime.replace('.', ',');
      const endComma = cue.endTime.replace('.', ',');
      let topAligned = false;

      if (cue.settings) {
        for (const tok of cue.settings.trim().split(/\s+/)) {
          if (!tok) continue;
          if (tok.toLowerCase() === 'line:0%') {
            topAligned = true;
          } else {
            console.warn(`Cue #${rawNum} (${startComma} --> ${endComma}): dropped unsupported WebVTT cue setting '${tok}'.`);
          }
        }
      }

      const formattedLines = this.formatVttCueLinesForSrt(cue.lines, topAligned);
      if (formattedLines.length === 0) {
        emptySkipped++;
        console.warn(`Cue #${rawNum} (${startComma} --> ${endComma}) skipped: empty cue text.`);
        continue;
      }

      srtBlocks.push(`${cueIndex}\n${startComma} --> ${endComma}\n${formattedLines.join('\n')}`);
      cueIndex++;
    }

    if (srtBlocks.length === 0) {
      const total = parsed.cues.length;
      const reason = total === 0
        ? 'no valid WebVTT cues were found'
        : `all ${total} cues contained empty or formatting-only text (${emptySkipped} skipped)`;
      throw new Error(`Not enough extractable content: ${reason} (${total} cues found, 0 non-empty cues).`);
    }

    return srtBlocks.join('\n\n') + '\n';
  }

  private parseVttCues(vttText: string, warnDroppedBlocks: boolean, fileName = 'input.vtt'): { cues: SubtitleCue[] } {
    const normalized = vttText.replace(/^\uFEFF+/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    const rawLines = normalized.split('\n');
    const firstLine = rawLines[0] ?? '';
    if (!/^WEBVTT(?:[ \t].*)?$/.test(firstLine)) {
      throw new Error(`INVALID_WEBVTT: Invalid WebVTT file '${fileName}': missing required WEBVTT header.`);
    }

    const cues: SubtitleCue[] = [];
    let inHeader = true;
    let skipBlockType: string | null = null;
    let inCue = false;
    let curCue: SubtitleCue | null = null;

    for (let idx = 1; idx < rawLines.length; idx++) {
      const line = rawLines[idx];
      const trimmed = line.trim();
      const lineNum = idx + 1;

      if (inHeader) {
        if (trimmed === '') {
          inHeader = false;
          continue;
        }
        const earlyTiming = this.parseVttTimestampRaw(line);
        if (earlyTiming) {
          inHeader = false;
          inCue = true;
          curCue = { startTime: earlyTiming.startTime, endTime: earlyTiming.endTime, settings: earlyTiming.rawSettings, lines: [] };
        }
        continue;
      }

      if (skipBlockType !== null) {
        if (trimmed === '') skipBlockType = null;
        continue;
      }

      if (!inCue) {
        if (trimmed === '') continue;
        const kw = this.detectVttBlockKeyword(trimmed);
        if (kw) {
          skipBlockType = kw;
          if (warnDroppedBlocks) {
            console.warn(`Dropped WebVTT ${kw} block at line ${lineNum}.`);
          }
          continue;
        }
        const timing = this.parseVttTimestampRaw(line);
        if (timing) {
          inCue = true;
          curCue = { startTime: timing.startTime, endTime: timing.endTime, settings: timing.rawSettings, lines: [] };
        }
        // Else: cue identifier or orphan line before timing
      } else {
        if (trimmed === '') {
          if (curCue) cues.push(curCue);
          inCue = false;
          curCue = null;
        } else {
          const nextTiming = this.parseVttTimestampRaw(line);
          if (nextTiming) {
            if (curCue) cues.push(curCue);
            curCue = { startTime: nextTiming.startTime, endTime: nextTiming.endTime, settings: nextTiming.rawSettings, lines: [] };
          } else if (curCue) {
            curCue.lines.push(line);
          }
        }
      }
    }

    if (inCue && curCue) {
      cues.push(curCue);
    }

    return { cues };
  }

  private detectVttBlockKeyword(trimmed: string): string | null {
    if (trimmed === 'NOTE' || trimmed.startsWith('NOTE ') || trimmed.startsWith('NOTE\t')) return 'NOTE';
    if (trimmed === 'STYLE' || trimmed.startsWith('STYLE ') || trimmed.startsWith('STYLE\t') || trimmed.startsWith('STYLE{')) return 'STYLE';
    if (trimmed === 'REGION' || trimmed.startsWith('REGION ') || trimmed.startsWith('REGION\t')) return 'REGION';
    return null;
  }

  private parseVttTimestampRaw(line: string): { startTime: string; endTime: string; rawSettings: string } | null {
    const match = line.match(
      /^\s*(\d{1,4}:[0-5]\d:[0-5]\d|\d{1,2}:[0-5]\d)[,.](\d{1,3})\s*-->\s*(\d{1,4}:[0-5]\d:[0-5]\d|\d{1,2}:[0-5]\d)[,.](\d{1,3})(?:\s+(.*))?\s*$/
    );
    if (!match) return null;
    const padHms = (hms: string): string => {
      const parts = hms.split(':');
      if (parts.length === 2) return `00:${parts[0].padStart(2, '0')}:${parts[1]}`;
      return `${parts[0].length === 1 ? '0' + parts[0] : parts[0]}:${parts[1]}:${parts[2]}`;
    };
    const padMs = (ms: string): string => ms.padEnd(3, '0').slice(0, 3);
    return {
      startTime: `${padHms(match[1])}.${padMs(match[2])}`,
      endTime: `${padHms(match[3])}.${padMs(match[4])}`,
      rawSettings: (match[5] || '').trim()
    };
  }

  private formatVttCueLinesForSrt(rawLines: string[], topAligned: boolean): string[] {
    const expanded: string[] = [];
    for (const raw of rawLines) {
      for (const piece of raw.replace(/<br\s*\/?>/gi, '\n').split('\n')) {
        expanded.push(piece);
      }
    }

    const outLines: string[] = [];
    const openTags: string[] = [];
    const tagRegex = /<\/?(?:[a-zA-Z][a-zA-Z0-9._-]*(?:\s+[^<>]*)?|\d{1,4}:\d{2}(?::\d{2})?\.\d{3})>/g;

    for (const line of expanded) {
      let sb = '';
      let cursor = 0;
      tagRegex.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = tagRegex.exec(line)) !== null) {
        sb += this.decodeVttEntities(line.slice(cursor, m.index));
        const tok = m[0];
        const supp = tok.match(/^<(\/?)(b|i|u)(?:\.[a-zA-Z0-9_-]+)*(?:\s+[^>]*)?>$/i);
        if (supp) {
          const closing = supp[1] === '/';
          const tag = supp[2].toLowerCase();
          if (!closing) {
            openTags.push(tag);
            sb += `<${tag}>`;
          } else if (openTags.includes(tag)) {
            while (openTags.length > 0) {
              const popped = openTags.pop()!;
              sb += `</${popped}>`;
              if (popped === tag) break;
            }
          }
        }
        cursor = m.index + tok.length;
      }
      sb += this.decodeVttEntities(line.slice(cursor));
      const trimmed = sb.trim();
      if (trimmed !== '') outLines.push(trimmed);
    }

    if (outLines.length > 0 && openTags.length > 0) {
      let closer = '';
      while (openTags.length > 0) {
        closer += `</${openTags.pop()}>`;
      }
      outLines[outLines.length - 1] += closer;
    }

    if (topAligned && outLines.length > 0 && !outLines[0].startsWith('{\\an8}')) {
      outLines[0] = `{\\an8}${outLines[0]}`;
    }

    return outLines;
  }

  private extractBaseName(filename: string): string {
    const lastDot = filename.lastIndexOf('.');
    if (lastDot === -1) return filename;
    return filename.substring(0, lastDot);
  }
}

