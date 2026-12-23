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
    text: 'photo-metadata.heroLines.removeHiddenPhotoDataInSeconds',
    highlight: 'photo-metadata.heroLines.hiddenPhotoData',
  },
  {
    text: 'photo-metadata.heroLines.stripGpsLocationBeforeYouShare',
    highlight: 'photo-metadata.heroLines.gpsLocation',
  },
  {
    text: 'photo-metadata.heroLines.inspectCameraDeviceTagsPrivately',
    highlight: 'photo-metadata.heroLines.cameraDevice',
  },
  {
    text: 'photo-metadata.heroLines.cleanExifXmpIptcLosslessly',
    highlight: 'photo-metadata.heroLines.losslessly',
  },
  {
    text: 'photo-metadata.heroLines.keepYourPixelsUnchangedAlways',
    highlight: 'photo-metadata.heroLines.pixelsUnchanged',
  },
];

/**
 * Two alternating 6-chip groups for the Popular Tasks crossfade stage.
 */
export const POPULAR_METADATA_TASK_GROUPS: PopularMetadataTaskChip[][] = [
  [
    {
      id: 'remove-all',
      label: 'photo-metadata.removalPanel.removeAllMetadata',
      mode: 'all',
      keepColorProfileAndOrientation: true,
    },
    {
      id: 'remove-gps',
      label: 'photo-metadata.heroLines.removeGpsLocationOnly',
      mode: 'location-only',
      keepColorProfileAndOrientation: true,
      preferredTab: 'overview',
    },
    {
      id: 'inspect-camera',
      label: 'photo-metadata.heroLines.inspectCameraDate',
      mode: 'all',
      keepColorProfileAndOrientation: true,
      preferredTab: 'overview',
    },
    {
      id: 'search-raw-tags',
      label: 'photo-metadata.heroLines.searchAllExifTags',
      mode: 'all',
      keepColorProfileAndOrientation: true,
      preferredTab: 'raw',
    },
    {
      id: 'keep-icc',
      label: 'photo-metadata.heroLines.cleanKeepColorProfile',
      mode: 'all',
      keepColorProfileAndOrientation: true,
    },
    {
      id: 'batch-zip',
      label: 'photo-metadata.heroLines.cleanBatchAsZip',
      mode: 'all',
      keepColorProfileAndOrientation: true,
    },
  ],
  [
    {
      id: 'strip-jpeg',
      label: 'photo-metadata.heroLines.stripJpegExifIptc',
      mode: 'all',
      keepColorProfileAndOrientation: true,
    },
    {
      id: 'strip-png',
      label: 'photo-metadata.heroLines.cleanPngMetadataChunks',
      mode: 'all',
      keepColorProfileAndOrientation: true,
    },
    {
      id: 'strip-webp',
      label: 'photo-metadata.heroLines.cleanWebpExifXmp',
      mode: 'all',
      keepColorProfileAndOrientation: true,
    },
    {
      id: 'check-osm',
      label: 'photo-metadata.heroLines.checkPhotoGpsOnMap',
      mode: 'location-only',
      keepColorProfileAndOrientation: true,
      preferredTab: 'overview',
    },
    {
      id: 'strip-serial',
      label: 'photo-metadata.heroLines.removeDeviceSerialNumber',
      mode: 'all',
      keepColorProfileAndOrientation: true,
    },
    {
      id: 'strip-everything',
      label: 'photo-metadata.heroLines.stripAllColorProfile',
      mode: 'all',
      keepColorProfileAndOrientation: false,
    },
  ],
];
