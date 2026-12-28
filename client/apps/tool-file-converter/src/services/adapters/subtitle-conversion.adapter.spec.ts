// apps/tool-file-converter/src/services/adapters/subtitle-conversion.adapter.spec.ts
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { SubtitleConversionAdapter } from './subtitle-conversion.adapter';
import { traceInputFile } from '../../utils/file-trace.util';

const SUBTITLE_FIXTURE_DIR = resolve(process.cwd(), '../server/acklet/src/test/resources/fixtures/subtitles');

function createTextFile(text: string, name: string): File {
  return new File([text], name, { type: 'text/plain' });
}

describe('SubtitleConversionAdapter', () => {
  let adapter: SubtitleConversionAdapter;

  beforeEach(() => {
    adapter = new SubtitleConversionAdapter();
  });

  it('should declare support for srt -> vtt, srt -> txt, vtt -> srt, and vtt -> txt', () => {
    expect(adapter.canConvert('srt', 'vtt')).toBe(true);
    expect(adapter.canConvert('srt', 'txt')).toBe(true);
    expect(adapter.canConvert('vtt', 'srt')).toBe(true);
    expect(adapter.canConvert('vtt', 'txt')).toBe(true);
    expect(adapter.canConvert('srt', 'mp3')).toBe(false);
  });

  describe('SRT to VTT Conversion', () => {
    it('should convert SRT timestamps with commas to VTT timestamps with periods', async () => {
      const srt = `1\n00:01:23,456 --> 00:01:25,789\nHello from Acklet!\n\n2\n00:01:26,000 --> 00:01:30,123\nSecond subtitle line.`;
      const file = createTextFile(srt, 'sample.srt');

      const result = await adapter.convert(file, 'srt', 'vtt');

      expect(result.success).toBe(true);
      expect(result.outputExtension).toBe('vtt');
      expect(result.outputFileName).toBe('sample.vtt');

      const text = await result.blob!.text();
      expect(text.startsWith('WEBVTT\n\n')).toBe(true);
      expect(text).toContain('00:01:23.456 --> 00:01:25.789');
      expect(text).toContain('Hello from Acklet!');
      expect(text).toContain('00:01:26.000 --> 00:01:30.123');
      expect(text).toContain('Second subtitle line.');
    });

    it('should fail if WEBVTT header followed by blank line is missing before cues while keeping formatting & order rules', async () => {
      const srt =
        `2\n00:00:05,000 --> 00:00:07,500\n{\\an8}<font color="red">Alert</font> <b>bold</b> <i>italic</i> & 1 < 2 > 0\n\n` +
        `1\n00:00:01,000 --> 00:00:03,000\nSecond cue in file order.\n`;
      const result = await adapter.convert(createTextFile(srt, 'order.srt'), 'srt', 'vtt');
      const vtt = await result.blob!.text();
      const lines = vtt.split('\n');

      expect(lines[0]).toBe('WEBVTT');
      expect(lines[1]).toBe('');
      expect(lines[2]).toBe('00:00:05.000 --> 00:00:07.500 line:0%');
      expect(lines[3]).toBe('Alert <b>bold</b> <i>italic</i> &amp; 1 &lt; 2 &gt; 0');
      expect(lines[4]).toBe('');
      expect(lines[5]).toBe('00:00:01.000 --> 00:00:03.000');
      expect(lines[6]).toBe('Second cue in file order.');
    });

    it('should preserve multi-line dialogue and formatting tags', async () => {
      const srt = `1\n00:00:01,000 --> 00:00:04,000\n<b>Speaker 1:</b> Welcome!\n<i>Speaker 2:</i> Thanks.`;
      const file = createTextFile(srt, 'formatted.srt');

      const result = await adapter.convert(file, 'srt', 'vtt');
      const text = await result.blob!.text();

      expect(text).toContain('<b>Speaker 1:</b> Welcome!');
      expect(text).toContain('<i>Speaker 2:</i> Thanks.');
    });

    it('should strip BOM, map {\\an8} to line:0%, strip <font>, escape &, <, >, and handle malformed SRTs', async () => {
      const srt =
        '\uFEFF00:00:01.5 --> 00:00:03.25\r\n{\\an8}<font color="red">Alert:</font> 5 < 10 & 2 > 1\r\n' +
        '99\r\n00:00:04,000 --> 00:00:04,000\r\n\r\n' +
        '99\r\n00:00:02,000 --> 00:00:05,000\r\nनमस्ते 🙏 & 你好\r\n';
      const file = createTextFile(srt, 'tricky.srt');

      const vttRes = await adapter.convert(file, 'srt', 'vtt');
      const vttText = await vttRes.blob!.text();
      expect(vttText.startsWith('WEBVTT\n\n')).toBe(true);
      expect(vttText).toContain('00:00:01.500 --> 00:00:03.250 line:0%\nAlert: 5 &lt; 10 &amp; 2 &gt; 1');
      expect(vttText).toContain('00:00:02.000 --> 00:00:05.000\nनमस्ते 🙏 &amp; 你好');
      expect(vttText).not.toContain('99\n');

      const txtRes = await adapter.convert(file, 'srt', 'txt');
      const txtText = await txtRes.blob!.text();
      expect(txtText).toBe('Alert: 5 < 10 & 2 > 1\n\nनमस्ते 🙏 & 你好\n');
    });
  });

  describe('VTT to SRT Conversion', () => {
    it('should strip WEBVTT header and normalize timestamps to comma syntax with sequential cue numbers', async () => {
      const vtt = `WEBVTT - Video Title\n\n00:02:10.500 --> 00:02:15.200\nFirst line in WebVTT.\n\n00:02:16.100 --> 00:02:20.900\nSecond line in WebVTT.`;
      const file = createTextFile(vtt, 'movie.vtt');

      const result = await adapter.convert(file, 'vtt', 'srt');

      expect(result.success).toBe(true);
      expect(result.outputExtension).toBe('srt');
      expect(result.outputFileName).toBe('movie.srt');

      const text = await result.blob!.text();
      expect(text).not.toContain('WEBVTT');
      expect(text).toContain('1\n00:02:10,500 --> 00:02:15,200\nFirst line in WebVTT.');
      expect(text).toContain('2\n00:02:16,100 --> 00:02:20,900\nSecond line in WebVTT.');
    });

    it('should pad short MM:SS.mmm VTT timestamps with 00: hours prefix', async () => {
      const vtt = `WEBVTT\n\n01:20.300 --> 01:25.800\nShort timestamp cue.`;
      const file = createTextFile(vtt, 'short.vtt');

      const result = await adapter.convert(file, 'vtt', 'srt');
      const text = await result.blob!.text();

      expect(text).toContain('00:01:20,300 --> 00:01:25,800');
    });

    it('should convert subtitles_all_scenarios.vtt to expected SRT and log every dropped block, setting, and empty cue warning', async () => {
      const rawVttBytes = readFileSync(resolve(SUBTITLE_FIXTURE_DIR, 'subtitles_all_scenarios.vtt'));
      const expectedSrt = readFileSync(resolve(SUBTITLE_FIXTURE_DIR, 'subtitles_all_scenarios_vtt.expected.srt'), 'utf-8');
      const file = new File([rawVttBytes], 'subtitles_all_scenarios.vtt', { type: 'text/vtt' });

      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      try {
        const result = await adapter.convert(file, 'vtt', 'srt');
        expect(result.success).toBe(true);
        const actualSrt = await result.blob!.text();
        expect(actualSrt).toBe(expectedSrt);
        expect(actualSrt).not.toContain('WEBVTT');
        expect(actualSrt).not.toContain('<v ');
        expect(actualSrt).not.toContain('<c.');
        expect(actualSrt).not.toContain('NOTE');
        expect(actualSrt).not.toContain('STYLE');
        expect(actualSrt).not.toContain('REGION');
        expect(actualSrt).not.toContain('speaker-alice');
        expect(actualSrt).not.toContain('intro-cue');
        expect(actualSrt).not.toContain('overlap-a');
        expect(actualSrt).not.toContain('flash-cue-0');
        expect(actualSrt).toContain('00:00:01,500 --> 00:00:04,250');
        expect(actualSrt).toContain('2\n00:00:05,000 --> 00:00:08,500\n{\\an8}Top position: 5 < 10 & 20 > 15');
        expect(actualSrt).toContain('{\\an8}Warning: check tags & highlighted settings.');
        expect(actualSrt).toContain('5\n00:00:20,000 --> 00:00:26,000\nOverlapping speaker A starts at 00:20.');
        expect(actualSrt).toContain('7\n00:00:28,000 --> 00:00:28,000\nInstant zero-duration WebVTT cue.');
        expect(actualSrt).toContain('<i>Welcome</i> to <b>Acklet</b> <u>Subtitles</u>!');

        const warnings = warnSpy.mock.calls.map(c => String(c[0]));
        expect(warnings.length).toBe(9);
        expect(warnings.some(w => w.includes('Dropped WebVTT REGION block'))).toBe(true);
        expect(warnings.some(w => w.includes('Dropped WebVTT STYLE block'))).toBe(true);
        expect(warnings.filter(w => w.includes('Dropped WebVTT NOTE block')).length).toBe(2);
        expect(warnings.some(w => w.includes("'align:start'"))).toBe(true);
        expect(warnings.some(w => w.includes("'position:50%'"))).toBe(true);
        expect(warnings.some(w => w.includes("'size:80%'"))).toBe(true);
        expect(warnings.some(w => w.includes("'vertical:rl'"))).toBe(true);
        expect(warnings.some(w => w.includes('empty cue text'))).toBe(true);
      } finally {
        warnSpy.mockRestore();
      }
    });

    it('should fail clearly naming the file when VTT input is missing the required WEBVTT header', async () => {
      const fakeVtt = createTextFile('1\n00:00:01,000 --> 00:00:03,000\nNot VTT', 'invalid.vtt');
      await expect(adapter.convert(fakeVtt, 'vtt', 'srt')).rejects.toThrow(/invalid\.vtt.*WEBVTT/);
      await expect(adapter.convert(fakeVtt, 'vtt', 'txt')).rejects.toThrow(/invalid\.vtt.*WEBVTT/);
    });
  });

  describe('VTT to TXT Conversion', () => {
    it('should convert subtitles_all_scenarios.vtt to expected TXT and produce output distinct from SRT conversions', async () => {
      const rawSrtBytes = readFileSync(resolve(SUBTITLE_FIXTURE_DIR, 'subtitles_all_scenarios.srt'));
      const rawVttBytes = readFileSync(resolve(SUBTITLE_FIXTURE_DIR, 'subtitles_all_scenarios.vtt'));
      const expectedTxt = readFileSync(resolve(SUBTITLE_FIXTURE_DIR, 'subtitles_all_scenarios_vtt.expected.txt'), 'utf-8');

      const srtToVttOut = await (await adapter.convert(new File([rawSrtBytes], 'subtitles_all_scenarios.srt'), 'srt', 'vtt')).blob!.text();
      const srtToTxtOut = await (await adapter.convert(new File([rawSrtBytes], 'subtitles_all_scenarios.srt'), 'srt', 'txt')).blob!.text();
      const vttToSrtOut = await (await adapter.convert(new File([rawVttBytes], 'subtitles_all_scenarios.vtt'), 'vtt', 'srt')).blob!.text();

      const result = await adapter.convert(new File([rawVttBytes], 'subtitles_all_scenarios.vtt', { type: 'text/vtt' }), 'vtt', 'txt');
      expect(result.success).toBe(true);
      expect(result.outputExtension).toBe('txt');
      expect(result.outputFileName).toBe('subtitles_all_scenarios.txt');

      const actualTxt = await result.blob!.text();
      expect(actualTxt).toBe(expectedTxt);
      expect(vttToSrtOut).not.toBe(srtToVttOut);
      expect(vttToSrtOut).not.toBe(srtToTxtOut);
      expect(actualTxt).not.toBe(srtToTxtOut);
      expect(actualTxt).not.toContain('WEBVTT');
      expect(actualTxt).not.toContain('<v ');
      expect(actualTxt).not.toContain('<c.');
      expect(actualTxt).not.toContain('NOTE');
      expect(actualTxt).not.toContain('STYLE');
      expect(actualTxt).not.toContain('REGION');
      expect(actualTxt).not.toContain('speaker-alice');
      expect(actualTxt).not.toContain('overlap-a');
      expect(actualTxt).not.toContain('flash-cue-0');
      expect(actualTxt).toContain('Top position: 5 < 10 & 20 > 15');
      expect(actualTxt).toContain('Warning: check tags & highlighted settings.');
    });

    it('verifies input hash of subtitles_all_scenarios.vtt, rejects .srt containing WEBVTT, and passes Step 4 regression checks', async () => {
      const rawVttBytes = readFileSync(resolve(SUBTITLE_FIXTURE_DIR, 'subtitles_all_scenarios.vtt'));
      const rawSrtBytes = readFileSync(resolve(SUBTITLE_FIXTURE_DIR, 'subtitles_all_scenarios.srt'));
      const vttFile = new File([rawVttBytes], 'subtitles_all_scenarios.vtt', { type: 'text/vtt' });
      const trace = await traceInputFile(vttFile);
      expect(trace.sha256).toBe('00307a16f4daf7cc409f024eb719350f8dabb793f28fd5ff962e93125a667940');

      const fakeSrt = createTextFile('WEBVTT\n\n00:00:01.000 --> 00:00:03.000\nWrong extension', 'fake.srt');
      await expect(adapter.convert(fakeSrt, 'srt', 'txt')).rejects.toThrow(/fake\.srt.*WEBVTT/);
      await expect(adapter.convert(fakeSrt, 'srt', 'vtt')).rejects.toThrow(/fake\.srt.*WEBVTT/);

      const srtTxt = await (await adapter.convert(new File([rawSrtBytes], 'subtitles_all_scenarios.srt'), 'srt', 'txt')).blob!.text();
      const vttOnly = createTextFile(
        '\uFEFFWEBVTT\r\n\r\nREGION\r\nid:r\r\n\r\nSTYLE\r\n::cue { color: yellow; }\r\n\r\nNOTE block\r\n\r\n00:01.500 --> 00:04.000\r\n<v Alice>Hi Bob, how are you?</v>\r\n\r\n00:05.000 --> 00:07.000\r\n<c.highlight>Thanks</c>!\r\n',
        'regression.vtt'
      );
      const regTxt = await (await adapter.convert(vttOnly, 'vtt', 'txt')).blob!.text();
      const regSrt = await (await adapter.convert(vttOnly, 'vtt', 'srt')).blob!.text();

      for (const out of [regTxt, regSrt]) {
        expect(out).toContain('Hi Bob, how are you?');
        expect(out).not.toContain('CRLF line endings file');
        expect(out).not.toContain('WEBVTT');
        expect(out).not.toContain('<v ');
        expect(out).not.toContain('<c.');
        expect(out).not.toContain('NOTE');
        expect(out).not.toContain('STYLE');
        expect(out).not.toContain('REGION');
        expect(out).not.toBe(srtTxt);
      }
    });
  });
});

