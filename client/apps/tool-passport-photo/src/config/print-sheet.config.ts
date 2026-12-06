// apps/tool-passport-photo/src/config/print-sheet.config.ts
import { DimensionUnit } from '../models/passport-photo.models';

export type PaperSizeId = 'a4' | 'a5' | 'letter' | '4x6' | '5x7' | 'custom';
export type SheetOrientation = 'auto' | 'portrait' | 'landscape';
export type SheetExportFormat = 'jpg' | 'png' | 'pdf';

export interface PaperSizeOption {
  id: PaperSizeId;
  label: string;
  widthMm: number;
  heightMm: number;
  displayMm: string;
  displayIn: string;
}

export interface CustomPaperSpec {
  width: number;
  height: number;
  unit: Extract<DimensionUnit, 'mm' | 'cm' | 'in'>;
}

export const DEFAULT_PAPER_SIZE_ID: PaperSizeId = 'a4';
export const DEFAULT_SHEET_MARGIN_MM = 10;
export const DEFAULT_SHEET_GAP_MM = 3;
export const MIN_SHEET_GAP_MM = 0;
export const MAX_SHEET_GAP_MM = 10;
export const MIN_SHEET_MARGIN_MM = 0;
export const MAX_SHEET_MARGIN_MM = 40;

export const PAPER_SIZE_OPTIONS: PaperSizeOption[] = [
  {
    id: 'a4',
    label: 'A4',
    widthMm: 210,
    heightMm: 297,
    displayMm: '210 × 297 mm',
    displayIn: '8.27 × 11.69 in'
  },
  {
    id: 'a5',
    label: 'A5',
    widthMm: 148,
    heightMm: 210,
    displayMm: '148 × 210 mm',
    displayIn: '5.83 × 8.27 in'
  },
  {
    id: 'letter',
    label: 'Letter',
    widthMm: 215.9,
    heightMm: 279.4,
    displayMm: '215.9 × 279.4 mm',
    displayIn: '8.5 × 11 in'
  },
  {
    id: '4x6',
    label: '4 × 6 in',
    widthMm: 101.6,
    heightMm: 152.4,
    displayMm: '101.6 × 152.4 mm',
    displayIn: '4 × 6 in'
  },
  {
    id: '5x7',
    label: '5 × 7 in',
    widthMm: 127,
    heightMm: 177.8,
    displayMm: '127 × 177.8 mm',
    displayIn: '5 × 7 in'
  },
  {
    id: 'custom',
    label: 'Custom',
    widthMm: 210,
    heightMm: 297,
    displayMm: 'Custom mm / cm / in',
    displayIn: 'User defined'
  }
];
