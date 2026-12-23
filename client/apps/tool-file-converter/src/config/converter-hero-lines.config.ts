// apps/tool-file-converter/src/config/converter-hero-lines.config.ts

export interface HeroLine {
  text: string;
  highlight?: string;
  tone?: 'accent' | 'plain';
}

/**
 * Image Converter landing hero rotating headlines.
 * Engaging, rotating value-driven lines matching the user's specification.
 */
export const IMAGE_CONVERTER_HERO_LINES: HeroLine[] = [
  {
    text: 'file-converter.converterHeroLines.hiThereWhatDoYouWant',
    highlight: 'file-converter.converterHeroLines.convertToday'
  },
  {
    text: 'file-converter.converterHeroLines.yourImagesConvertedInSeconds',
    highlight: 'file-converter.converterHeroLines.inSeconds'
  },
  {
    text: 'file-converter.converterHeroLines.anyFormatSameCrystalClarity',
    highlight: 'file-converter.converterHeroLines.crystalClarity'
  },
  {
    text: 'file-converter.converterHeroLines.readyToSwitchYourImageFormat',
    highlight: 'file-converter.converterHeroLines.imageFormat'
  },
  {
    text: 'file-converter.converterHeroLines.convertPngJpgWebpInOne',
    highlight: 'file-converter.converterHeroLines.inOneClick'
  },
  {
    text: 'file-converter.converterHeroLines.fasterPagesStartWithModernFormats',
    highlight: 'file-converter.converterHeroLines.modernFormats'
  },
  {
    text: 'file-converter.converterHeroLines.convertItKeepItSharpShare',
    highlight: 'file-converter.converterHeroLines.keepItSharp'
  }
];

/**
 * File Converter landing hero rotating headlines.
 * Engaging, rotating value-driven lines matching the user's specification.
 */
export const FILE_CONVERTER_HERO_LINES: HeroLine[] = [
  {
    text: 'file-converter.converterHeroLines.convertWordToPdfInOne',
    highlight: 'file-converter.converterHeroLines.pdfInOneClick'
  },
  {
    text: 'file-converter.converterHeroLines.turnExcelSheetsIntoCsv',
    highlight: 'file-converter.converterHeroLines.csv'
  },
  {
    text: 'file-converter.converterHeroLines.makePdfsEditableInWord',
    highlight: 'file-converter.converterHeroLines.word'
  },
  {
    text: 'file-converter.converterHeroLines.turnSlidesIntoPdf',
    highlight: 'file-converter.converterHeroLines.pdf'
  },
  {
    text: 'file-converter.converterHeroLines.convertImagesToPdf',
    highlight: 'file-converter.converterHeroLines.pdf'
  }
];
