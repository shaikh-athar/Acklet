// client/apps/tool-docs/src/app/models/tool-doc.model.ts

import { DocBlock } from './doc.model';

export type ToolDocSectionType =
  | 'overview'
  | 'features'
  | 'use_cases'
  | 'screenshots'
  | 'video_demo'
  | 'getting_started'
  | 'advantages'
  | 'limitations'
  | 'pricing'
  | 'pros_cons'
  | 'alternatives'
  | 'comparison_table'
  | 'faq'
  | 'cta'
  | 'custom';

export type ToolTemplateCategory =
  | 'all'
  | 'essentials'
  | 'media'
  | 'evaluation'
  | 'guides'
  | 'conversion'
  | 'content';

export interface ToolFeatureItem {
  id: string;
  title: string;
  description: string;
  icon?: string;
}

export interface ToolUseCaseItem {
  id: string;
  title: string;
  audience?: string;
  description: string;
  imageUrl?: string;
  resourceUrl?: string;
  resourceLabel?: string;
}

export interface ToolScreenshotItem {
  id: string;
  url: string;
  alt: string;
  caption?: string;
  previewUrl?: string;
  sourceKind?: 'image' | 'webpage';
  siteTitle?: string;
}

export interface ToolStepItem {
  id: string;
  title: string;
  description: string;
  code?: string;
  codeLanguage?: string;
  imageUrl?: string;
  imageAlt?: string;
}

export interface ToolLimitationItem {
  id: string;
  title: string;
  category?: string;
  explanation: string;
}

export interface ToolPricingPlan {
  id: string;
  name: string;
  pricingMode: 'free' | 'amount' | 'contact' | 'unspecified';
  priceLabel?: string;
  billingPeriod?: string;
  description?: string;
  features: string[];
  recommended?: boolean;
}

export interface ToolAlternativeItem {
  id: string;
  name: string;
  description: string;
  url?: string;
  pricingLabel?: string;
}

export interface ToolComparisonRow {
  id: string;
  attribute: string;
  values: string[];
}

export interface ToolFaqItem {
  id: string;
  question: string;
  answer: string;
}

export interface ToolDocSection {
  id: string;
  type: ToolDocSectionType;
  title: string;
  subtitle?: string;
  collapsed?: boolean;

  // Overview / Advantages prose
  body?: string;
  audience?: string;
  overviewMediaUrl?: string;
  overviewMediaType?: 'image' | 'video';
  overviewMediaAlt?: string;
  overviewMediaCaption?: string;
  bullets?: string[];

  // Features
  featureLayout?: 'grid' | 'list';
  features?: ToolFeatureItem[];

  // Use cases
  useCases?: ToolUseCaseItem[];

  // Screenshots & Gallery
  galleryLayout?: 'grid' | 'strip' | 'stack';
  screenshots?: ToolScreenshotItem[];

  // Video Demo
  videoUrl?: string;
  videoPosterUrl?: string;
  videoTitle?: string;
  videoDescription?: string;

  // Getting Started
  steps?: ToolStepItem[];

  // Limitations
  limitations?: ToolLimitationItem[];

  // Pricing
  plans?: ToolPricingPlan[];

  // Pros & Cons
  pros?: string[];
  cons?: string[];

  // Alternatives
  alternatives?: ToolAlternativeItem[];

  // Comparison Table
  comparisonColumns?: string[];
  comparisonRows?: ToolComparisonRow[];

  // FAQ
  faqs?: ToolFaqItem[];

  // Call to Action
  ctaHeadline?: string;
  ctaDescription?: string;
  ctaPrimaryLabel?: string;
  ctaPrimaryUrl?: string;
  ctaPrimaryStyle?: 'primary' | 'secondary' | 'outline';
  ctaSecondaryLabel?: string;
  ctaSecondaryUrl?: string;

  // Rich Content Blocks (for custom blocks or supplemental embeds/code/diagrams/presentations)
  blocks?: DocBlock[];
}

export interface ToolTemplateDefinition {
  id: string;
  sectionType: ToolDocSectionType;
  category: Exclude<ToolTemplateCategory, 'all'>;
  name: string;
  shortLabel: string;
  description: string;
  guidance: string;
  previewStyle:
    | 'prose'
    | 'grid'
    | 'list'
    | 'gallery'
    | 'video'
    | 'steps'
    | 'pricing'
    | 'split'
    | 'table'
    | 'accordion'
    | 'banner'
    | 'blocks';
  build: (uid: () => string) => ToolDocSection;
}

export interface ToolQualityCheckItem {
  id: string;
  label: string;
  status: 'pass' | 'warning' | 'error';
  message: string;
  sectionId?: string;
  area?: 'info' | 'sections' | 'seo';
}

export type PreviewViewportMode = 'desktop' | 'tablet' | 'mobile' | 'full';
