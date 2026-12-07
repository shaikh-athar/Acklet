# Photo Metadata Viewer & Remover (`tool-photo-metadata`)

Client-side, lossless metadata viewer and cleaner for JPEG, PNG, APNG, WebP, GIF, BMP, SVG, TIFF, AVIF, HEIC/HEIF, JXL, ICO/CUR, and Camera RAW (DNG, CR2, CR3, NEF, ARW, RAF, ORF, RW2, PEF, SRW) files in the Acklet Tools Suite.

- Full Documentation: [docs/photo-metadata.md](../../../docs/photo-metadata.md)
- Tool Manifest: [photo-metadata.manifest.ts](../../packages/tool-registry/src/manifests/photo-metadata.manifest.ts)

## How to Run

1. **Install dependencies** (if not already installed):
   ```bash
   cd client && npm install
   ```
2. **Start the dev server**:
   ```bash
   cd client && npm start
   ```
   Open `http://photo-metadata.localhost:4200` or `http://localhost:4200/tools/photo-metadata` in your browser.

3. **Build the tool**:
   ```bash
   cd client && npx ng build tool-photo-metadata
   ```

4. **Run unit tests** (binary parsing, lossless cleaning, second-reader verification, and decoded byte-level pixel parity):
   ```bash
   npm --prefix client/apps/tool-photo-metadata test
   ```
