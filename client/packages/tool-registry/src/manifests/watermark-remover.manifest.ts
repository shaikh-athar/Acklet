// packages/tool-registry/src/manifests/watermark-remover.manifest.ts
import type { ToolRegistryItem } from '../models';
import { BLUE_ACCENT } from '../accent-presets';

export const WATERMARK_REMOVER_MANIFEST: ToolRegistryItem = {
  id: 'watermark-remover',
  name: 'Watermark Remover',
  sidebarLabel: 'Watermark Remover',
  breadcrumbLabel: 'Watermark Remover',
  slug: 'watermark-remover',
  category: 'Images',
  categorySlug: 'images',
  shortDescription: 'Remove watermarks, logos, stamps, and unwanted overlays from images using AI inpainting.',
  about: 'Watermark Remover is an AI-powered utility that detects and removes watermarks, copyright stamps, text, and unwanted overlays from photos with zero quality loss.\n\nUsing advanced exemplar inpainting and multi-resolution background reconstruction, it fills the selected areas naturally using surrounding textures and colors without altering unaffected regions.',
  description: 'Clean watermarked images with AI-powered automatic detection or precise manual brush and rectangle selection. Watermark Remover analyzes surrounding image patterns and reconstructs the underlying background naturally.\n\nInspect your results with an interactive before-and-after comparison slider, and download the cleaned image in original dimensions in PNG, JPG, or WebP format. Everything runs securely with zero persistent image retention.',
  icon: 'wand-2',
  version: '1.0.0',
  status: 'live',
  badge: 'new',
  featured: true,
  order: 8,
  subdomain: 'watermark-remover',
  executionMode: 'cloud',
  requiresBackend: true,
  layout: 'fullBleed',
  addedAt: '2026-11-13',
  updatedAt: '2026-12-18',
  accent: 'blue',
  accentHue: 221,
  supports: ['shield-check', 'zap', 'download'],
  theme: {
    accent: BLUE_ACCENT,
    font: {
      family: 'Scoutie Sans',
      fontFamily: "'Scoutie Sans', sans-serif",
      fallback: 'sans-serif',
      source: 'google'
    },
    radius: '16px',
    density: 'default',
    surfaceStyle: 'solid'
  },
  facts: [
    { label: 'Models', value: 'LaMa + PaddleOCR' },
    { label: 'Max Resolution', value: '8000 px / 25 MB' },
    { label: 'Retention', value: 'Purged immediately after processing' }
  ],
  highlights: [
    { label: 'OCR + Edge Detect', value: 'Auto-Detect', tooltip: 'Detects text watermarks via OCR and logo overlays automatically' },
    { label: 'Crop-Only LaMa', value: 'Full-Res Crisp', tooltip: 'Only the masked crop is inpainted so unmasked areas stay bit-exact' },
    { label: 'Semi-Transparent', value: 'Batch Inversion', tooltip: 'Estimates and inverts shared translucent watermark layers across batches' },
    { label: 'Zoom Inspection', value: '1× – 6× Sync', tooltip: 'Compare original vs cleaned pixels side-by-side before downloading' }
  ],
  tabs: [
    { id: 'editor', label: 'Remover Workspace', icon: 'wand-2' }
  ],
  navLinks: [
    { id: 'editor', label: 'Editor' }
  ],
  features: [
    'Crop-based LaMa ONNX inpainting that never downscales the full image',
    'Automatic watermark detection using PaddleOCR text detection and OpenCV edge/template analysis',
    'Manual brush, rectangle, and eraser tools to adjust or refine the mask',
    'Semi-transparent batch mode that estimates and inverts shared translucent watermark overlays',
    'Split slider and synchronized zoomed side-by-side comparison (1×–6×)',
    'Download cleaned images in their original format (JPG, PNG, WebP) or as a batch ZIP',
    'Privacy-first: temporary job files are deleted immediately once downloaded to your browser IndexedDB storage'
  ],
  howTo: [
    'Upload your watermarked JPG, PNG, or WebP images on the landing page.',
    'Review the auto-detected OCR/edge regions and refine the mask with Brush, Rectangle, or Eraser.',
    'Choose Crop Inpaint or Semi-Transparent mode, then click Remove Watermark.',
    'Inspect the result with the split slider or zoomed side-by-side comparison and download.'
  ],
  howItWorks: [
    'Reads the image, normalizes EXIF orientation, and preserves the color profile.',
    'Detects text and overlay watermarks via PaddleOCR ONNX and OpenCV, or uses your manual mask.',
    'Dilates the mask, crops a padded region around it, and runs LaMa ONNX at 512×512 on the crop only.',
    'Resizes the inpainted crop back to original crop resolution and pastes it with feathered edges.',
    'For batches with shared semi-transparent marks, estimates the watermark layer and inverts the alpha blend.'
  ],
  faqs: [
    {
      id: 'privacy',
      question: 'Are my uploaded images stored on the server?',
      answer: 'No. Cleaned outputs are fetched into your browser (saved locally in IndexedDB) and temporary server job files are purged immediately upon completion.'
    },
    {
      id: 'formats',
      question: 'What image formats can I upload and download?',
      answer: 'You can upload JPG, PNG, and WebP images up to 8000 px and 25 MB. By default, cleaned images download in their original format.'
    },
    {
      id: 'quality',
      question: 'Does watermark removal blur the rest of the image?',
      answer: 'No. Only a padded crop around the watermark mask is sent through LaMa ONNX, then resized back and pasted with feathered borders so unmasked pixels remain bit-exact.'
    },
    {
      id: 'selection',
      question: 'Can I fix missed or wrong watermark detections?',
      answer: 'Yes. You can edit the auto-detected mask with Brush, Rectangle, or Eraser before running, and use Adjust Mask & Re-run on the result page.'
    }
  ],
  related: ['image-converter', 'colorstudio', 'file-converter', 'datalens'],
  suggestedTools: ['image-converter', 'colorstudio', 'file-converter'],
  seo: {
    title: 'AI Watermark Remover — Clean Images Online Free | Acklet',
    description: 'Remove watermarks, logos, stamps, and text from photos with AI inpainting. 100% private, free, in-browser image watermark remover with before-and-after comparison.',
    keywords: ['watermark remover', 'ai watermark remover', 'remove watermark from photo', 'image inpainting', 'remove logo from image', 'clean image online']
  }
};

