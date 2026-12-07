# Photo Metadata Viewer & Remover

Documentation for the **Photo Metadata Viewer & Remover** (`photo-metadata`) tool in the Acklet Tools Suite.

- App README: [README.md](../client/apps/tool-photo-metadata/README.md)
- Tool Registry Manifest: [photo-metadata.manifest.ts](../client/packages/tool-registry/src/manifests/photo-metadata.manifest.ts)
- Related Architecture: [standalone-tool-architecture.md](./standalone-tool-architecture.md) · [ui-design-system.md](./ui-design-system.md)

## Overview (Phase 1 — Baseline)

Photo Metadata Viewer & Remover lets users inspect hidden EXIF, XMP, IPTC, and comment metadata across **JPEG**, **PNG**, **APNG**, **WebP**, **GIF**, **BMP**, **SVG**, **TIFF**, **AVIF**, **HEIC/HEIF**, **JPEG XL (JXL)**, **ICO/CUR**, and **Camera RAW (`DNG`, `CR2`, `CR3`, `NEF`, `ARW`, `RAF`, `ORF`, `RW2`, `PEF`, `SRW`)** and remove it losslessly in the browser with zero server uploads.

### Three-Screen Workflow
1. **Landing Screen**: Rotating headline (`MetadataRotatingHeadingComponent`), split `+ Select files | ▾` pill CTA (with `This device`, `Google Drive`, `Dropbox`, and `Clipboard` options), full-page drag-and-drop overlay, and crossfading **Popular Tasks** chips (`hero-lines.config.ts`).
2. **Input / Review Screen**: Multi-photo selector strip, plain-language **Overview** (7 groups + location warning banner & OpenStreetMap link + `"No hidden data found"` state), searchable **All Tags (Raw)** table, and removal controls (`Remove all metadata` vs `Remove location only`, `Keep color profile and orientation`).
3. **Output Screen**: Dedicated results screen (`MetadataOutputComponent`) displaying independent second-reader verification status, removal summary, per-file verification chips (`EXIF`, `XMP`, `IPTC`, `GPS`), expandable details, single or ZIP downloads (`[name]_clean.[ext]`), `"Back to Review"`, and `"Start Over"`.

### Capabilities Implemented
1. **Upload & Validation**: Drag-and-drop and multi-file picker supporting JPEG, PNG, APNG, WebP, GIF, BMP, SVG, TIFF, AVIF, HEIC/HEIF, JXL, ICO/CUR, and Camera RAW up to **100 MB** per file, validated by both extension/MIME and binary magic bytes, with clear error messages and empty/loading states.
2. **Metadata Review**:
   - Plain-language **Overview** tab grouping fields into: **Location**, **Camera & Device**, **Date & Time**, **Exposure**, **Image Info**, **Software**, and **Other**.
   - Prominent **Location** warning banner displaying latitude, longitude, optional altitude, and a direct OpenStreetMap link (`https://www.openstreetmap.org/?mlat=...&mlon=...`).
   - Friendly **"No hidden data found"** state when no EXIF, XMP, IPTC, or comment metadata exists.
   - Secondary **All Tags (Raw)** tab with live search and a responsive table of every parsed tag and container segment/chunk.
3. **Lossless Removal**:
   - **Remove all metadata** (default): strips JPEG `APP1`/`APP13`/`COM`/`APPn`; strips PNG/APNG `eXIf`/`tEXt`/`zTXt`/`iTXt`/`tIME`; strips WebP `EXIF`/`XMP `; strips GIF Comment & XMP extensions; strips SVG `<metadata>`/comments/`<?xpacket?>`/editor attributes; rebuilds TIFF without metadata IFDs/tags; cleans PNG-compressed ICO frames; neutralizes ISOBMFF `Exif`/`XMP` items in AVIF/HEIC/JXL without shifting image `iloc`/`mdat` offsets; wipes GPS/XMP/identifying EXIF in-place across Camera RAW files (with optional clean JPEG preview export).
   - **Remove location only**: surgically rebuilds TIFF/EXIF without the `0x8825` GPS IFD, strips GPS/location elements from XMP, and removes IPTC location datasets while retaining non-location camera/date tags.
   - **Keep color profile and orientation** (on by default): preserves embedded ICC profiles (`APP2 ICC_PROFILE`, PNG `iCCP`/`sRGB`/`gAMA`/`cHRM`, WebP `ICCP`) and EXIF `Orientation` (`0x0112`) via a minimal orientation-only IFD0 with zero camera/GPS/date/serial/thumbnail data; strips both ICC and `Orientation` when toggled off.
4. **Independent Verification & Download**:
   - Re-reads every cleaned file from scratch via [metadata-verifier.ts](../client/apps/tool-photo-metadata/src/engine/metadata-verifier.ts) to confirm EXIF, XMP, IPTC, comments, and/or GPS are absent and container structure/CRCs are valid.
   - Blocks download with an error if verification fails.
   - Single-file download as `[original name]_clean.[ext]` or multi-file batch download as a single ZIP archive (`acklet-clean-photos.zip`).

## Running Locally & Testing

```bash
# Run the Acklet client dev server (serves photo-metadata.localhost:4200 and /tools/photo-metadata)
cd client && npm start

# Build the standalone tool target
cd client && npx ng build tool-photo-metadata

# Run unit & pixel-parity tests (Vitest + @jsquash/jpeg + pngjs + @jsquash/webp)
npm --prefix client/apps/tool-photo-metadata test
```
