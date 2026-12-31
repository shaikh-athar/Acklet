// apps/tool-resume-builder/src/utils/photo-processor.util.ts
// Client-side profile photo validator, 400x400 center-crop resizer, and EXIF/GPS stripper.
// Never uploads user images anywhere; returns a clean local JPEG data URL.

export const MAX_PROFILE_PHOTO_BYTES = 2 * 1024 * 1024;
export const PROFILE_PHOTO_DIMENSION_PX = 400;

const ALLOWED_IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const ALLOWED_EXTENSION_RE = /\.(jpe?g|png|webp)$/i;

export function validateProfilePhotoFile(file: File): string | null {
  const mime = (file.type || '').toLowerCase();
  const name = (file.name || '').trim();
  const mimeOk = mime ? ALLOWED_IMAGE_MIME_TYPES.has(mime) : false;
  const extOk = ALLOWED_EXTENSION_RE.test(name);

  if (!mimeOk && !(mime === '' && extOk)) {
    return 'Unsupported file type. Please upload a JPG, PNG, or WebP photo.';
  }
  if (file.size <= 0) {
    return 'Selected photo file is empty.';
  }
  if (file.size > MAX_PROFILE_PHOTO_BYTES) {
    return 'Photo exceeds the 2 MB limit. Please choose a smaller image.';
  }
  return null;
}

/**
 * Decodes JPG/PNG/WebP in the browser, center-crops and resizes to 400x400 px
 * on canvas (stripping all EXIF/GPS metadata), and compresses to JPEG.
 */
export async function processProfilePhotoFile(file: File): Promise<string> {
  const validationError = validateProfilePhotoFile(file);
  if (validationError) {
    throw new Error(validationError);
  }
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    throw new Error('Browser canvas image processing is unavailable.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read the selected image file.'));
      el.src = objectUrl;
    });

    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) {
      throw new Error('Image dimensions could not be determined.');
    }

    const canvas = document.createElement('canvas');
    canvas.width = PROFILE_PHOTO_DIMENSION_PX;
    canvas.height = PROFILE_PHOTO_DIMENSION_PX;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context is unavailable.');
    }

    // Center-crop square region so subject stays balanced without distortion
    const cropSize = Math.min(srcW, srcH);
    const sx = Math.max(0, Math.round((srcW - cropSize) / 2));
    const sy = Math.max(0, Math.round((srcH - cropSize) / 2));

    // White base ensures transparent PNG/WebP areas export cleanly to JPEG
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, PROFILE_PHOTO_DIMENSION_PX, PROFILE_PHOTO_DIMENSION_PX);
    ctx.drawImage(
      img,
      sx,
      sy,
      cropSize,
      cropSize,
      0,
      0,
      PROFILE_PHOTO_DIMENSION_PX,
      PROFILE_PHOTO_DIMENSION_PX
    );

    // Canvas re-encoding strips EXIF/GPS/IPTC chunks cleanly
    return canvas.toDataURL('image/jpeg', 0.86);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
