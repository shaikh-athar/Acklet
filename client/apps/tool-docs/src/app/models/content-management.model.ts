// client/apps/tool-docs/src/app/models/content-management.model.ts

import { ToolDocSection } from './tool-doc.model';

export type ToolStatus = 'DRAFT' | 'PENDING' | 'ACTIVE' | 'ARCHIVED' | 'REJECTED';
export type ToolPricingType = 'FREE' | 'FREEMIUM' | 'PAID' | 'SUBSCRIPTION' | 'OPEN_SOURCE' | 'CUSTOM' | 'CONTACT';

export interface CategoryItem {
  id: string;
  name: string;
  slug: string;
  description?: string;
  icon?: string;
}

export interface ToolItem {
  id: string;
  name: string;
  slug: string;
  tagline?: string;
  description?: string;
  category?: CategoryItem;
  categoryId?: string;
  categorySlug?: string;
  categoryName?: string;
  publisherId?: string;
  developer?: string;
  websiteUrl?: string;
  launchUrl?: string;
  documentationUrl?: string;
  githubUrl?: string;
  logoUrl?: string;
  coverUrl?: string;
  icon?: string;
  url?: string;
  pricingType: ToolPricingType | string;
  isOpenSource: boolean;
  platforms?: string[];
  seoTitle?: string;
  seoDescription?: string;
  docSections?: ToolDocSection[];
  docVersion?: number;
  hasUnpublishedChanges?: boolean;
  publishedAt?: string;
  status: ToolStatus;
  verificationStatus?: string;
  trustScore?: number;
  usageCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateToolPayload {
  name: string;
  slug?: string;
  tagline?: string;
  description?: string;
  categorySlug: string;
  developer?: string;
  websiteUrl?: string;
  launchUrl?: string;
  documentationUrl?: string;
  githubUrl?: string;
  logoUrl?: string;
  coverUrl?: string;
  pricingType?: string;
  isOpenSource?: boolean;
  platforms?: string[];
  seoTitle?: string;
  seoDescription?: string;
  docSections?: ToolDocSection[];
}

export interface UpdateToolPayload {
  name?: string;
  tagline?: string;
  description?: string;
  categorySlug?: string;
  developer?: string;
  websiteUrl?: string;
  launchUrl?: string;
  documentationUrl?: string;
  githubUrl?: string;
  logoUrl?: string;
  coverUrl?: string;
  pricingType?: string;
  isOpenSource?: boolean;
  platforms?: string[];
  seoTitle?: string;
  seoDescription?: string;
  docSections?: ToolDocSection[];
  docVersion?: number;
}

export interface SaveToolDocumentationPayload {
  name?: string;
  tagline?: string;
  description?: string;
  categorySlug?: string;
  developer?: string;
  websiteUrl?: string;
  launchUrl?: string;
  documentationUrl?: string;
  githubUrl?: string;
  logoUrl?: string;
  coverUrl?: string;
  pricingType?: string;
  isOpenSource?: boolean;
  platforms?: string[];
  seoTitle?: string;
  seoDescription?: string;
  docSections: ToolDocSection[];
  docVersion?: number;
}

export type CollectionStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';

export interface CollectionItem {
  id: string;
  userId: string;
  name: string;
  slug: string;
  coverImage?: string;
  description?: string;
  introduction?: string;
  isPublic: boolean;
  status: CollectionStatus;
  publishedAt?: string;
  seoMetadata?: string;
  toolCount: number;
  createdAt: string;
  updatedAt: string;
  tools?: ToolItem[];
}

export interface CreateCollectionPayload {
  name: string;
  slug?: string;
  coverImage?: string;
  description?: string;
  introduction?: string;
  isPublic?: boolean;
  status?: string;
  seoMetadata?: string;
  toolIds?: string[];
}

export interface UpdateCollectionPayload {
  name?: string;
  slug?: string;
  coverImage?: string;
  description?: string;
  introduction?: string;
  isPublic?: boolean;
  status?: string;
  seoMetadata?: string;
  toolIds?: string[];
}
