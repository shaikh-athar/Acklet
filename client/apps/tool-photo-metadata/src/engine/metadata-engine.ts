// apps/tool-photo-metadata/src/engine/metadata-engine.ts
import {
  CleaningResult,
  MetadataTag,
  ParsedMetadataResult,
  RemovalOptions,
  SupportedImageFormat,
} from './metadata.models';
import {
  buildCleanFileName,
  detectImageFormat,
  getMimeType,
} from './binary-reader.util';
import { cleanJpegBytes, parseJpegMetadata } from './jpeg-metadata.handler';
import { cleanPngBytes, parsePngMetadata } from './png-metadata.handler';
import { cleanWebpBytes, parseWebpMetadata } from './webp-metadata.handler';
import { verifyCleanedOutput } from './metadata-verifier';

export async function inspectPhotoBytes(
  bytes: Uint8Array,
  expectedFormat?: SupportedImageFormat
): Promise<ParsedMetadataResult> {
  const format = expectedFormat ?? detectImageFormat(bytes);
  if (!format) {
    throw new Error('Unsupported or corrupted image file. Only JPEG, PNG, and WebP are supported.');
  }

  switch (format) {
    case 'jpeg':
      return parseJpegMetadata(bytes);
    case 'png':
      return parsePngMetadata(bytes);
    case 'webp':
      return parseWebpMetadata(bytes);
  }
}

export async function cleanAndVerifyPhoto(
  originalBytes: Uint8Array,
  originalName: string,
  options: RemovalOptions
): Promise<CleaningResult> {
  const before = await inspectPhotoBytes(originalBytes);

  let cleanedBytes: Uint8Array;
  switch (before.format) {
    case 'jpeg':
      cleanedBytes = cleanJpegBytes(originalBytes, options);
      break;
    case 'png':
      cleanedBytes = await cleanPngBytes(originalBytes, options);
      break;
    case 'webp':
      cleanedBytes = cleanWebpBytes(originalBytes, options);
      break;
  }

  // Independent second-reader verification
  const verification = await verifyCleanedOutput(cleanedBytes, before.format, options);

  // Also parse the cleaned output to compute exact removed vs retained field lists
  const after = await inspectPhotoBytes(cleanedBytes, before.format);
  const afterCounts = new Map<string, number>();
  for (const t of after.tags) {
    afterCounts.set(t.id, (afterCounts.get(t.id) ?? 0) + 1);
  }

  const removedTags: MetadataTag[] = [];
  const retainedTags: MetadataTag[] = [];

  for (const tag of before.tags) {
    if (!tag.isHiddenMetadata && tag.source !== 'ICC Profile') {
      retainedTags.push(tag);
      continue;
    }
    const remaining = afterCounts.get(tag.id) ?? 0;
    if (remaining > 0) {
      afterCounts.set(tag.id, remaining - 1);
      retainedTags.push(tag);
    } else {
      removedTags.push(tag);
    }
  }

  const summaryText = buildRemovalSummary(removedTags, before, options);
  const outputFileName = buildCleanFileName(originalName, before.format);
  const safeCopy = new Uint8Array(cleanedBytes);
  const cleanedBlob = new Blob([safeCopy], { type: getMimeType(before.format) });

  return {
    cleanedBytes,
    cleanedBlob,
    outputFileName,
    originalSize: originalBytes.byteLength,
    cleanedSize: cleanedBytes.byteLength,
    removedTags,
    retainedTags,
    summaryText,
    verification,
  };
}

function buildRemovalSummary(
  removedTags: MetadataTag[],
  before: ParsedMetadataResult,
  options: RemovalOptions
): string {
  const count = removedTags.length;
  if (count === 0) {
    return options.mode === 'location-only'
      ? 'No location fields were found to remove.'
      : 'No hidden metadata fields were found to remove.';
  }

  const highlights: string[] = [];
  const hadLocation = Boolean(before.gps) || removedTags.some((t) => t.isLocation);
  const hadSerial = before.hasDeviceSerial || removedTags.some((t) => t.isDeviceSerial);
  const hadCamera = removedTags.some((t) => t.group === 'Camera & Device' && !t.isDeviceSerial);
  const hadDate = removedTags.some((t) => t.group === 'Date & Time');
  const hadThumbnail = before.hasThumbnail && options.mode === 'all';

  if (hadLocation) highlights.push('location');
  if (hadSerial) highlights.push('device serial number');
  if (highlights.length < 2 && hadThumbnail) highlights.push('embedded thumbnail');
  if (highlights.length < 2 && hadCamera) highlights.push('camera info');
  if (highlights.length < 2 && hadDate) highlights.push('date taken');

  const fieldWord = count === 1 ? 'field' : 'fields';
  if (highlights.length === 0) {
    return `Removed ${count} ${fieldWord}.`;
  }
  if (highlights.length === 1) {
    return `Removed ${count} ${fieldWord}, including ${highlights[0]}.`;
  }
  const last = highlights[highlights.length - 1];
  const rest = highlights.slice(0, -1).join(', ');
  return `Removed ${count} ${fieldWord}, including ${rest} and ${last}.`;
}
