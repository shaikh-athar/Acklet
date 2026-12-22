import { tKey } from '@acklet/shared';

function toSlug(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

const KNOWN_GRADIENT_PRESETS = new Set([
  'Sunset', 'Ocean Blue', 'Purple Dream', 'Peach Glow', 'Midnight', 'Rose Gold',
  'Aurora', 'Forest', 'Ocean', 'Tropical', 'Desert', 'Northern Lights',
  'Electric Purple', 'Cyber Blue', 'Neon Pink', 'Glass Gradient', 'Soft Pastel',
  'Minimal Gray', 'Sunset Orange', 'Coral Pink', 'Golden Hour', 'Peach Sunset',
  'Arctic Blue', 'Mint Fresh', 'Deep Ocean', 'Lavender Mist', 'Midnight Blue',
  'Dark Purple', 'Charcoal', 'Black Cherry', 'Sunset Glow', 'Neon Cyber',
  'Emerald Aurora', 'Midnight Purple', 'Warm Spectrum', 'Cosmic Radial',
  'Soft Glow', 'Conic Spectrum', 'Pastel Conic', 'Cyberpunk Ray', 'Aurora Borealis',
]);

const KNOWN_THEME_PRESETS = new Set([
  'Analogous Flow', 'Punchy Vibrant', 'Muted Editorial', 'High Contrast',
  'Calm Tint', 'Complement Shift', 'Linear Titanium', 'Alabaster Studio',
  'Stripe Indigo Flow', 'Pulse Health Cloud', 'Obsidian Cyberpunk', 'Nebula Dark Space',
  'Apex FinTech Emerald', 'Sterling Capital Vault', 'Nordic Sage Mist', 'Terra Olive Harvest',
  'Vercel Monochrome', 'Enterprise Cobalt Navy', 'Sunset Prism Creative', 'Neon Atelier Chroma',
  'Noir Velvet Gold', 'Champagne Silk Atelier', 'High Contrast OLED', 'Stark Monolith White',
  'Desert Cashmere', 'Amber Hearth Terracotta',
]);

const KNOWN_PALETTE_NAMES = new Set([
  'Sunset Coast', 'Nordic Aurora', 'Cyber Neon', 'Nordic Forest',
]);

const KNOWN_SWATCH_ROLES = new Set([
  'Primary', 'Primary Hover', 'Primary Active', 'Secondary', 'Secondary Hover',
  'Accent', 'Background', 'Background Secondary', 'Surface', 'Surface Elevated',
  'Surface Muted', 'Text Primary', 'Text Secondary', 'Text Muted', 'Text Inverse',
  'Border', 'Border Subtle', 'Border Strong', 'Focus Ring',
  'Success', 'Warning', 'Error', 'Information',
]);

const KNOWN_CVD_TYPES = new Set([
  'normal', 'protanopia', 'deuteranopia', 'tritanopia', 'achromatopsia',
  'protanomaly', 'deuteranomaly', 'tritanomaly', 'achromatomaly',
]);

export function translateGrade(grade: string): string {
  if (grade === 'Fail') return tKey('color-studio.dynamic.grades.fail');
  if (grade === 'AA' || grade === 'AAA') return grade;
  return grade;
}

export function translateDirectionLabel(label: string): string {
  const key = `color-studio.dynamic.directions.${toSlug(label)}`;
  return tKey(key);
}

export function translateGradientName(name: string): string {
  if (KNOWN_GRADIENT_PRESETS.has(name)) {
    return tKey(`color-studio.dynamic.gradients.${toSlug(name)}`);
  }
  return name;
}

export function translateThemeName(name: string): string {
  if (KNOWN_THEME_PRESETS.has(name)) {
    return tKey(`color-studio.dynamic.themes.${toSlug(name)}`);
  }
  return name;
}

export function translatePaletteName(name: string): string {
  if (KNOWN_PALETTE_NAMES.has(name)) {
    return tKey(`color-studio.dynamic.palettes.${toSlug(name)}`);
  }
  return name;
}

export function translateSwatchRole(role: string): string {
  if (KNOWN_SWATCH_ROLES.has(role)) {
    return tKey(`color-studio.dynamic.roles.${toSlug(role)}`);
  }
  return role;
}

export function translateContrastRating(ratingLabel: string): string {
  switch (ratingLabel) {
    case 'Excellent contrast': return tKey('color-studio.dynamic.ratings.excellent');
    case 'Good contrast': return tKey('color-studio.dynamic.ratings.good');
    case 'Needs improvement': return tKey('color-studio.dynamic.ratings.needsImprovement');
    case 'Insufficient contrast': return tKey('color-studio.dynamic.ratings.insufficient');
    default: return ratingLabel;
  }
}

export function translateSuggestionLabel(label: string): string {
  const m = /^(Darker Foreground|Lighter Foreground|Lighter Background|Darker Background) \((AAA|AA)\)$/.exec(label);
  if (!m) return label;
  const kindSlug = toSlug(m[1]);
  return tKey(`color-studio.dynamic.suggestions.${kindSlug}`, { v0: m[2] });
}

export function translateCvdField(type: string, field: 'title' | 'subtitle' | 'description', fallback: string): string {
  if (KNOWN_CVD_TYPES.has(type)) {
    return tKey(`color-studio.dynamic.cvd.${type}.${field}`);
  }
  return fallback;
}
