// apps/tool-photo-metadata/src/config/hero-lines.config.ts
import { RemovalMode } from '../engine/metadata.models';
import { ReviewTab } from '../components/metadata-review/metadata-review.component';

export interface MetadataHeroLine {
  text: string;
  highlight?: string;
}

export interface PopularMetadataTaskChip {
  id: string;
  label: string;
  mode: RemovalMode;
  keepColorProfileAndOrientation: boolean;
  preferredTab?: ReviewTab;
}

/**
 * Rotating hero headlines for Photo Metadata Viewer & Remover.
 */
export const PHOTO_METADATA_HERO_LINES: MetadataHeroLine[] = [
  {
    text: 'Remove hidden photo data in seconds.',
    highlight: 'hidden photo data',
  },
  {
    text: 'Strip GPS location before you share.',
    highlight: 'GPS location',
  },
  {
    text: 'Inspect camera & device tags privately.',
    highlight: 'camera & device',
  },
  {
    text: 'Clean EXIF, XMP & IPTC losslessly.',
    highlight: 'losslessly.',
  },
  {
    text: 'Keep your pixels unchanged, always.',
    highlight: 'pixels unchanged,',
  },
];

/**
 * Two alternating 6-chip groups for the Popular Tasks crossfade stage.
 */
export const POPULAR_METADATA_TASK_GROUPS: PopularMetadataTaskChip[][] = [
  [
    {
      id: 'remove-all',
      label: 'Remove all metadata',
      mode: 'all',
      keepColorProfileAndOrientation: true,
    },
    {
      id: 'remove-gps',
      label: 'Remove GPS location only',
      mode: 'location-only',
      keepColorProfileAndOrientation: true,
      preferredTab: 'overview',
    },
    {
      id: 'inspect-camera',
      label: 'Inspect camera & date',
      mode: 'all',
      keepColorProfileAndOrientation: true,
      preferredTab: 'overview',
    },
    {
      id: 'search-raw-tags',
      label: 'Search all EXIF tags',
      mode: 'all',
      keepColorProfileAndOrientation: true,
      preferredTab: 'raw',
    },
    {
      id: 'keep-icc',
      label: 'Clean & keep color profile',
      mode: 'all',
      keepColorProfileAndOrientation: true,
    },
    {
      id: 'batch-zip',
      label: 'Clean batch as ZIP',
      mode: 'all',
      keepColorProfileAndOrientation: true,
    },
  ],
  [
    {
      id: 'strip-jpeg',
      label: 'Strip JPEG EXIF & IPTC',
      mode: 'all',
      keepColorProfileAndOrientation: true,
    },
    {
      id: 'strip-png',
      label: 'Clean PNG metadata chunks',
      mode: 'all',
      keepColorProfileAndOrientation: true,
    },
    {
      id: 'strip-webp',
      label: 'Clean WebP EXIF & XMP',
      mode: 'all',
      keepColorProfileAndOrientation: true,
    },
    {
      id: 'check-osm',
      label: 'Check photo GPS on map',
      mode: 'location-only',
      keepColorProfileAndOrientation: true,
      preferredTab: 'overview',
    },
    {
      id: 'strip-serial',
      label: 'Remove device serial number',
      mode: 'all',
      keepColorProfileAndOrientation: true,
    },
    {
      id: 'strip-everything',
      label: 'Strip all & color profile',
      mode: 'all',
      keepColorProfileAndOrientation: false,
    },
  ],
];
