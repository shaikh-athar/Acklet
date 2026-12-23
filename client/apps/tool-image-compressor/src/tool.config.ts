// apps/tool-image-compressor/src/tool.config.ts
import { ToolConfig } from '@acklet/tool-shell';

export const IMAGE_COMPRESSOR_TOOL_CONFIG: ToolConfig = {
  name: 'tools.image-compressor.name',
  slug: 'image-compressor',
  noun: {
    singular: 'image-compressor.settings.summary.imageCount_one',
    plural: 'image-compressor.settings.summary.imageCount_other'
  },
  ctaVerb: 'image-compressor.hero.selectImages',
  limit: 50,
  accent: {
    primary: '#2563EB',
    soft: 'rgba(37, 99, 235, 0.08)',
    contrast: '#FFFFFF'
  },
  bgPreset: 'radial-gradient(circle at 50% 0%, rgba(37, 99, 235, 0.05) 0%, transparent 70%)',
  headlines: [
    'image-compressor.hero.lines.0.text',
    'image-compressor.hero.lines.1.text',
    'image-compressor.hero.lines.2.text',
    'image-compressor.hero.lines.3.text'
  ],
  popular: [
    { label: 'image-compressor.hero.popularChips.website', target: '200kb', presetKey: 'web-standard' },
    { label: 'image-compressor.hero.popularChips.under100kb', target: '100kb', presetKey: 'email' },
    { label: 'image-compressor.hero.popularChips.webpLossy', target: 'webp', presetKey: 'avatar' },
    { label: 'image-compressor.settings.quality.tierPanelSmallest', target: 'smallest', presetKey: 'thumbnail' }
  ],
  formats: {
    acceptedInputs: 'image/*,.jpg,.jpeg,.png,.webp,.gif,.bmp,.avif,.svg,.svgz,.heic,.heif,.jxl,.tiff,.tif',
    availableOutputs: [
      { value: 'original', label: 'common.formats.original', badge: 'common.formats.original' },
      { value: 'webp', label: 'common.formats.webp', badge: 'image-compressor.settings.formats.webpTitle' },
      { value: 'jpg', label: 'common.formats.jpg' },
      { value: 'png', label: 'common.formats.png' },
      { value: 'avif', label: 'common.formats.avif' }
    ]
  },
  settingsSections: ['TARGET', 'QUALITY', 'RESIZE', 'OPTIONS']
};
