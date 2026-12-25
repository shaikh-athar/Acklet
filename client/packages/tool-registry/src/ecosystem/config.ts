// packages/tool-registry/src/ecosystem/config.ts

/**
 * Product-editable static popularity priors (`0.00` to `1.00`) per canonical tool slug.
 *
 * How Product should set these values:
 * - `0.85 - 1.00`: Flagship high-demand utility endpoints that fit most multi-step workflows
 *   (for example: `image-compressor`, `pdf-compress`, `background-remover`, `clipboard`).
 * - `0.60 - 0.84`: Strong specialist transformations (`gif-maker`, `video-trimmer`, `qr-generator`).
 * - `0.30 - 0.59`: Focused utilities & diagnostic destinations (`photo-metadata`, `barcode-generator`).
 * - Keep values in sync when launching new tools; components must NEVER hardcode priors.
 */
export const TOOL_POPULARITY_PRIORS: Readonly<Record<string, number>> = {
  'image-compressor': 0.96,
  'pdf-compress': 0.95,
  'background-remover': 0.92,
  'clipboard': 0.90,
  'image-converter': 0.88,
  'pdf-merge': 0.87,
  'pdf-split': 0.85,
  'file-converter': 0.84,
  'gif-maker': 0.83,
  'video-trimmer': 0.82,
  'qr-generator': 0.81,
  'translate-files': 0.80,
  'audio-converter': 0.78,
  'audio-trimmer': 0.76,
  'watermark-remover': 0.75,
  'passport-photo': 0.74,
  'photo-metadata': 0.72,
  'pdf-organize': 0.70,
  'pdf-crop': 0.68,
  'url-shortener': 0.67,
  'datalens': 0.65,
  'barcode-generator': 0.60,
  'color-studio': 0.58,
  'timezone-converter': 0.52,
  'temp-email': 0.50,
  'device-studio': 0.45,
};

export interface PopularWorkflowStep {
  readonly slug: string;
  readonly label: string;
}

export interface PopularWorkflowChain {
  readonly id: string;
  readonly title: string;
  readonly steps: readonly PopularWorkflowStep[];
}

/**
 * Static, product-editable curated workflows shown in the "Popular workflows" strip on Tools Hub.
 */
export const POPULAR_WORKFLOWS: readonly PopularWorkflowChain[] = [
  {
    id: 'video-to-compressed-gif',
    title: 'Social Clip & GIF',
    steps: [
      { slug: 'video-trimmer', label: 'Trim Video' },
      { slug: 'gif-maker', label: 'Make GIF' },
      { slug: 'image-compressor', label: 'Compress' },
    ],
  },
  {
    id: 'photo-cleanup-id',
    title: 'Clean & Print Photo',
    steps: [
      { slug: 'watermark-remover', label: 'Remove Marks' },
      { slug: 'background-remover', label: 'Remove BG' },
      { slug: 'passport-photo', label: 'Passport Size' },
    ],
  },
  {
    id: 'pdf-pack-share',
    title: 'Document Ready',
    steps: [
      { slug: 'pdf-merge', label: 'Merge PDF' },
      { slug: 'pdf-compress', label: 'Compress PDF' },
      { slug: 'clipboard', label: 'Share Code' },
    ],
  },
  {
    id: 'link-to-qr',
    title: 'Shorten & Scan',
    steps: [
      { slug: 'url-shortener', label: 'Shorten URL' },
      { slug: 'qr-generator', label: 'QR Code' },
      { slug: 'clipboard', label: 'Clipboard' },
    ],
  },
  {
    id: 'audio-podcast-prep',
    title: 'Audio Polish',
    steps: [
      { slug: 'audio-trimmer', label: 'Trim Audio' },
      { slug: 'audio-converter', label: 'Convert Format' },
      { slug: 'clipboard', label: 'Send File' },
    ],
  },
];

/**
 * Explicit weight configuration in descending priority order for `rankSuggestions`.
 * Do not duplicate weights in UI components or services.
 */
export const ECOSYSTEM_RANKING_WEIGHTS = {
  /** Rule 1 (required): exact type match vs subtype/generic compatibility. */
  typeFitExact: 100,
  typeFitSubtype: 85,
  typeFitGeneric: 45,

  /** Rule 2: workflow graph direct edge vs depth-2 continuation & role flow. */
  workflowDirectEdge: 40,
  workflowChainDepth2: 18,
  workflowRoleProgressionBonus: 8,

  /** Rule 3: session transition frequency from `(currentTool, currentOperation) -> candidate`. */
  sessionFrequencyPerHit: 12,
  sessionFrequencyCap: 36,

  /** Rule 4: product-configured static popularity prior multiplier (`0..1`). */
  popularityPriorMultiplier: 15,

  /** Penalty applied if a diverse alternative category is still needed, handled greedily in row selection. */
  maxSuggestionsPerRow: 2,
} as const;
