import type { HeroLine } from '@acklet/tool-shell';

export const TRANSLATE_FILES_CONTENT = {
  toolTitle: 'Translate Files — Acklet',
  landing: {
    heroHeadlines: [
      {
        text: 'Hi there, what do you want to translate today?',
        highlight: 'translate today?',
      },
      {
        text: 'Translate PDFs, slides, and docs cleanly.',
        highlight: 'docs cleanly.',
      },
      {
        text: 'Auto-detect source. Pick your target.',
        highlight: 'Pick your target.',
      },
      {
        text: 'Keep layouts, tables & code intact.',
        highlight: 'tables & code intact.',
      },
      {
        text: 'Translate slide decks without breaking slides.',
        highlight: 'breaking slides.',
      },
      {
        text: 'Global languages, one consistent workflow.',
        highlight: 'consistent workflow.',
      },
      {
        text: 'Preserve Markdown, frontmatter & links verbatim.',
        highlight: 'links verbatim.',
      },
      {
        text: 'Bilingual previews in a single click.',
        highlight: 'single click.',
      },
    ] as HeroLine[],
    subtext:
      'Supports PDF, DOCX, PPTX, XLSX, MD, TXT, RTF, ODT, HTML, EPUB, SRT, VTT & CSV.',
    selectButtonLabel: 'Select Files',
    selectButtonAriaLabel: 'Select files to translate',
    popularLabel: 'POPULAR TRANSLATIONS',
    popularAriaLabel: 'Popular target languages',
  },
};
