// client/apps/tool-docs/src/app/models/doc.model.ts

import type { ToolDocSection } from './tool-doc.model';

export type DocStatus = 'DRAFT' | 'PUBLISHED';

export type DocBlockType =
  | 'paragraph'
  | 'heading1'
  | 'heading2'
  | 'heading3'
  | 'quote'
  | 'bullet_list'
  | 'numbered_list'
  | 'checklist'
  | 'code'
  | 'divider'
  | 'callout'
  | 'toggle'
  | 'table'
  | 'file'
  | 'image'
  | 'video'
  | 'embed'
  | 'link_card'
  | 'button_cta'
  | 'diagram'
  | 'presentation'
  | 'tool_section';

export type MediaLayout = 'inset' | 'wide' | 'full' | 'two_up' | 'three_up' | 'gallery';
export type MediaRadius = 'sharp' | 'soft' | 'rounded' | 'pill';
export type MediaFitMode = 'cover' | 'contain';
export type CropAspectPreset = 'free' | '16:9' | '4:3' | '1:1' | '3:4';

export interface MediaCropRect {
  x: number;
  y: number;
  width: number;
  height: number;
  naturalRatio?: number;
  aspect?: CropAspectPreset;
}

export interface GalleryImageItem {
  url: string;
  alt: string;
  caption?: string;
}

export interface TableData {
  headerRow?: boolean;
  rows: string[][];
  alignments?: Array<'left' | 'center' | 'right'>;
}

export interface ChecklistItem {
  id: string;
  text: string;
  checked: boolean;
  level?: number;
}

export interface BlockTextFormat {
  start: number;
  end: number;
  type: 'bold' | 'italic' | 'underline' | 'strikethrough' | 'code' | 'highlight' | 'link';
  url?: string;
}

export type DocBlockFontFamily =
  | 'default'
  | 'sans'
  | 'serif'
  | 'geist'
  | 'instrument'
  | 'classic-serif'
  | 'mono'
  | 'geist-mono';

export interface DocBlockFontOption {
  value: DocBlockFontFamily;
  label: string;
  hint: string;
  sampleCss: string;
}

export const DOC_BLOCK_FONT_OPTIONS: DocBlockFontOption[] = [
  { value: 'default', label: 'Default', hint: 'Story typography', sampleCss: 'inherit' },
  { value: 'sans', label: 'Host Grotesk', hint: 'Clean editorial sans', sampleCss: 'var(--docs-font-ui)' },
  { value: 'serif', label: 'Newsreader', hint: 'Editorial serif', sampleCss: 'var(--docs-font-reading)' },
  { value: 'geist', label: 'Geist', hint: 'Modern geometric', sampleCss: "'Geist', -apple-system, BlinkMacSystemFont, sans-serif" },
  { value: 'instrument', label: 'Instrument Sans', hint: 'Crisp display sans', sampleCss: "'Instrument Sans', -apple-system, BlinkMacSystemFont, sans-serif" },
  { value: 'classic-serif', label: 'Georgia', hint: 'Classic book serif', sampleCss: "Georgia, Cambria, 'Times New Roman', Times, serif" },
  { value: 'mono', label: 'JetBrains Mono', hint: 'Technical mono', sampleCss: 'var(--docs-font-mono)' },
  { value: 'geist-mono', label: 'Geist Mono', hint: 'Compact monospace', sampleCss: "'Geist Mono', ui-monospace, SFMono-Regular, monospace" }
];

export interface DocBlock {
  id: string;
  type: DocBlockType;
  text?: string;
  fontFamily?: DocBlockFontFamily;
  formats?: BlockTextFormat[];
  items?: string[];
  itemLevels?: number[];
  checklistItems?: ChecklistItem[];
  tableData?: TableData;
  codeLanguage?: string;
  codeLanguageManual?: boolean;
  codeWrap?: boolean;
  codeSyntaxCheck?: boolean;
  codeLineNumbers?: boolean;
  calloutType?: 'info' | 'warning' | 'tip' | 'danger';
  toggleTitle?: string;
  toggleOpen?: boolean;
  toggleBlocks?: DocBlock[];
  fileName?: string;
  fileSize?: number;
  fileUrl?: string;
  url?: string;
  alt?: string;
  caption?: string;
  layout?: MediaLayout;
  radius?: MediaRadius;
  widthPx?: number;
  heightPx?: number;
  mediaFit?: MediaFitMode;
  flipH?: boolean;
  rotation?: number;
  cropAspectRatio?: string;
  cropRect?: MediaCropRect;
  images?: GalleryImageItem[];
  embedType?: 'youtube' | 'vimeo' | 'upload';
  embedId?: string;
  linkTitle?: string;
  linkDescription?: string;
  buttonStyle?: 'primary' | 'secondary' | 'outline';
  toolSection?: ToolDocSection;
  align?: 'left' | 'center' | 'right';
  posterUrl?: string;
}

export interface SaveBlocksPayload {
  title?: string;
  blocks: DocBlock[];
  version?: number;
}

export interface MediaUploadResult {
  id: string;
  url: string;
  filename: string;
  originalFilename: string;
  mediaType: string;
  sizeBytes: number;
}

export interface DocTool {
  id: string;
  name: string;
  slug: string;
  description: string;
  icon?: string;
}

export interface DocSection {
  id: string;
  documentId: string;
  heading: string;
  body: string;
  position: number;
  createdAt: string;
  updatedAt: string;
}

export interface DocDocument {
  id: string;
  toolId?: string;
  toolName?: string;
  title: string;
  slug?: string;
  summary?: string;
  status: DocStatus;
  ownerId: string;
  authorName?: string;
  sectionCount: number;
  publishedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DocDocumentDetail {
  id: string;
  toolId?: string;
  toolName?: string;
  title: string;
  slug?: string;
  summary?: string;
  status: DocStatus;
  ownerId: string;
  authorName?: string;
  sections: DocSection[];
  blocks?: DocBlock[];
  version?: number;
  publishedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateDocumentPayload {
  toolId?: string;
  title: string;
}

export interface UpdateDocumentPayload {
  title?: string;
  status?: DocStatus;
}

export interface PublishDocumentPayload {
  title: string;
  summary?: string;
}

export interface PublicSection {
  heading: string;
  body: string;
  position: number;
}

export interface PublicDocument {
  title: string;
  summary?: string;
  toolName?: string;
  toolSlug?: string;
  slug: string;
  publishedAt?: string;
  updatedAt?: string;
  sections: PublicSection[];
  blocks?: DocBlock[];
}

export interface CreateSectionPayload {
  heading?: string;
  body?: string;
  position?: number;
}

export interface UpdateSectionPayload {
  heading?: string;
  body?: string;
}

export type AutosaveStatus = 'idle' | 'saving' | 'saved' | 'error';

export interface DocPage<T> {
  content: T[];
  totalElements: number;
  totalPages: number;
  size: number;
  number: number;
  first: boolean;
  last: boolean;
  empty: boolean;
}

export type DocSort = 'last_modified' | 'title_asc' | 'published_at';
export type DocStatusFilter = 'ALL' | 'DRAFT' | 'PUBLISHED';

export interface DocumentQueryParams {
  toolId?: string;
  q?: string;
  status?: DocStatusFilter;
  sort?: DocSort;
  page?: number;
  size?: number;
}

export interface FollowStatus {
  authorId: string;
  isFollowing: boolean;
  followerCount: number;
}

export interface AuthorProfile {
  id: string;
  displayName: string;
  username?: string;
  avatarUrl?: string;
  bio?: string;
  joinedAt: string;
  followerCount: number;
  followingCount: number;
  isFollowing: boolean;
  publishedStories: DocDocument[];
}

export interface BookmarkItem {
  id: string;
  documentId: string;
  title: string;
  slug: string;
  summary?: string;
  authorName?: string;
  bookmarkedAt: string;
}

export interface ReadingHistoryItem {
  id: string;
  documentId: string;
  title: string;
  slug: string;
  summary?: string;
  authorName?: string;
  lastReadAt: string;
}

export interface DocNotificationItem {
  id: string;
  type: string;
  title: string;
  message: string;
  link?: string;
  read: boolean;
  createdAt: string;
}
