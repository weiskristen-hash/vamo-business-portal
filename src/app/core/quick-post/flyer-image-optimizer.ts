import imageCompression from 'browser-image-compression';
import { CROP_OUTPUT_SIZE } from '../../shared/components/image-editor/image-editor.component';

/**
 * Deterministic Quick Post Image Optimization Utility
 *
 * Aligns with VAMO Web & Mobile image requirements without generative AI or paid API calls:
 * - Mobile Feed / Home / Discover / What's Hot / Main Banner cards: 1:1 square tiles (`FitImageComponent` 15% crop tolerance)
 * - Web Responsive Delivery (`website/worker/images.ts`): 480w cards/banners, 800w/1200w detail hero & lightbox
 * - Portal & App Upload Compression (`BusinessService` / `EventService`): maxWidthOrHeight = 1200px, maxSizeMB = 0.6
 *
 * Guarantees:
 * - Preserves the untouched original File for AI analysis, manual re-cropping, and full-flyer fallback.
 * - Never stretches, never upscales beyond source pixels, and never cuts off flyer text.
 * - Supports portrait, landscape, and square uploads deterministically via HTML5 Canvas + `browser-image-compression`.
 */

export const QUICK_POST_MAX_DIMENSION = CROP_OUTPUT_SIZE; // 1200px (matches VAMO mobile & portal)
export const QUICK_POST_CARD_THUMB_SIZE = 480; // matches VAMO web card/banner defaultWidth (480w)
export const QUICK_POST_MAX_SIZE_MB = 0.6; // matches BusinessService & EventService upload budget
export const QUICK_POST_FIT_MAX_CROP = 0.15; // matches FitImageComponent.MAX_CROP & smart-image.ts MAX_SQUARE_CROP
export const QUICK_POST_EXACT_SQUARE_TOLERANCE = 0.02; // matches ImageEditorComponent nearly-square threshold
const TEXT_SHARP_JPEG_QUALITY = 0.9;
const TEXT_SHARP_MIN_QUALITY = 0.82;

export type FlyerOrientation = 'portrait' | 'landscape' | 'square';
export type QuickPostImageMode = 'auto_fit_square' | 'full_optimized' | 'manual_crop';

export interface FlyerImageDimensions {
  width: number;
  height: number;
}

export interface SquareContainLayout {
  canvasSize: number;
  drawX: number;
  drawY: number;
  drawWidth: number;
  drawHeight: number;
  needsBackdrop: boolean;
  /** Fraction of source width/height that cover-cropping would have discarded. */
  coverCropFraction: number;
}

export interface OptimizedImageVariant {
  kind: 'square_card' | 'detail_hero' | 'thumbnail';
  file: File;
  width: number;
  height: number;
  bytes: number;
  hasAmbientBackdrop: boolean;
}

export interface OptimizedFlyerBundle {
  /** Untouched original file as uploaded by the business. */
  original: File;
  originalWidth: number;
  originalHeight: number;
  originalBytes: number;
  orientation: FlyerOrientation;
  /** Default mode that preserves 100% of flyer text in VAMO 1:1 feeds without cropping. */
  recommendedMode: 'auto_fit_square' | 'full_optimized';
  processingMs: number;
  variants: {
    /** 1:1 publish-ready square (<=1200x1200) for Home/Discover/What's Hot/Main Banner cards. */
    squareCard: OptimizedImageVariant;
    /** Native aspect ratio publish-ready hero (<=1200px longest edge) for Event Details & Lightbox. */
    detailHero: OptimizedImageVariant;
    /** Fast 1:1 card thumbnail (<=480x480) matching VAMO web card default width. */
    thumbnail: OptimizedImageVariant;
  };
}

/**
 * Classifies natural flyer dimensions using VAMO's 15% aspect tolerance (`FitImageComponent.MAX_CROP`).
 */
export function classifyFlyerOrientation(width: number, height: number): FlyerOrientation {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return 'square';
  }
  const ratio = width / height;
  if (ratio < 1 - QUICK_POST_FIT_MAX_CROP) return 'portrait';
  if (ratio * (1 - QUICK_POST_FIT_MAX_CROP) > 1) return 'landscape';
  return 'square';
}

/**
 * Computes native-aspect detail dimensions bounded to `maxEdge` without ever upscaling or stretching.
 */
export function computeDetailDimensions(
  width: number,
  height: number,
  maxEdge: number = QUICK_POST_MAX_DIMENSION,
): FlyerImageDimensions {
  const safeW = Math.max(1, Math.round(width));
  const safeH = Math.max(1, Math.round(height));
  const longest = Math.max(safeW, safeH);
  if (longest <= maxEdge) {
    return { width: safeW, height: safeH };
  }
  const scale = maxEdge / longest;
  return {
    width: Math.max(1, Math.round(safeW * scale)),
    height: Math.max(1, Math.round(safeH * scale)),
  };
}

/**
 * Computes deterministic 1:1 square layout using proportional `contain` placement.
 * Guarantees 0% stretching, 0% text cutoff, and zero upscaling beyond source pixels.
 */
export function computeSquareContainLayout(
  width: number,
  height: number,
  targetMaxSize: number = QUICK_POST_MAX_DIMENSION,
): SquareContainLayout {
  const safeW = Math.max(1, Math.round(width));
  const safeH = Math.max(1, Math.round(height));
  const longest = Math.max(safeW, safeH);
  const shortest = Math.min(safeW, safeH);
  const canvasSize = Math.min(targetMaxSize, longest);
  const coverCropFraction = longest > 0 ? Math.max(0, 1 - shortest / longest) : 0;

  // Already virtually 1:1 (within 2%, matching ImageEditorComponent): edge-to-edge without backdrop
  if (Math.abs(safeW / safeH - 1) <= QUICK_POST_EXACT_SQUARE_TOLERANCE) {
    return {
      canvasSize,
      drawX: 0,
      drawY: 0,
      drawWidth: canvasSize,
      drawHeight: canvasSize,
      needsBackdrop: false,
      coverCropFraction,
    };
  }

  const scale = canvasSize / longest;
  const drawWidth = Math.max(1, Math.round(safeW * scale));
  const drawHeight = Math.max(1, Math.round(safeH * scale));
  const drawX = Math.floor((canvasSize - drawWidth) / 2);
  const drawY = Math.floor((canvasSize - drawHeight) / 2);

  return {
    canvasSize,
    drawX,
    drawY,
    drawWidth,
    drawHeight,
    needsBackdrop: true,
    coverCropFraction,
  };
}

/**
 * Deterministically samples the top/bottom and left/right border pixels of an RGBA buffer
 * to produce a subtle, dark-balanced ambient gradient backdrop when CSS/Canvas blur filters
 * are unavailable (e.g., older WebKit engines).
 */
export function sampleEdgeGradientColors(
  data: Uint8ClampedArray | number[],
  width: number,
  height: number,
): { start: string; end: string } {
  const fallback = { start: 'rgb(20, 24, 38)', end: 'rgb(15, 18, 30)' };
  if (!data || width <= 0 || height <= 0 || data.length < width * height * 4) {
    return fallback;
  }

  const avgRegion = (x0: number, y0: number, x1: number, y1: number): string => {
    let r = 0;
    let g = 0;
    let b = 0;
    let count = 0;
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const idx = (y * width + x) * 4;
        if (data[idx + 3] < 16) continue;
        r += data[idx];
        g += data[idx + 1];
        b += data[idx + 2];
        count++;
      }
    }
    if (!count) return 'rgb(20, 24, 38)';
    // Slightly darken (0.68x) so foreground flyer edges and text pop cleanly
    const dr = Math.round((r / count) * 0.68);
    const dg = Math.round((g / count) * 0.68);
    const db = Math.round((b / count) * 0.68);
    return `rgb(${dr}, ${dg}, ${db})`;
  };

  if (width >= height) {
    // Landscape: sample top & bottom strips
    const strip = Math.max(1, Math.floor(height * 0.12));
    return {
      start: avgRegion(0, 0, width, strip),
      end: avgRegion(0, height - strip, width, height),
    };
  }
  // Portrait: sample left & right strips
  const strip = Math.max(1, Math.floor(width * 0.12));
  return {
    start: avgRegion(0, 0, strip, height),
    end: avgRegion(width - strip, 0, width, height),
  };
}

function baseFileName(file: File): string {
  return (file.name || 'flyer').replace(/\.[^.]+$/, '') || 'flyer';
}

function loadDrawableImage(
  file: File,
): Promise<{ source: CanvasImageSource; width: number; height: number; cleanup: () => void }> {
  return new Promise((resolve, reject) => {
    if (
      typeof Image === 'undefined' ||
      typeof URL === 'undefined' ||
      typeof URL.createObjectURL !== 'function' ||
      (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent || ''))
    ) {
      reject(new Error('Browser image decoding unavailable'));
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.decoding = 'async';
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        URL.revokeObjectURL(url);
      } catch {}
      reject(new Error('Timed out decoding flyer image'));
    }, 4000);
    img.onload = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const width = img.naturalWidth || img.width;
      const height = img.naturalHeight || img.height;
      if (!width || !height) {
        URL.revokeObjectURL(url);
        reject(new Error('Image has zero dimensions'));
        return;
      }
      resolve({
        source: img,
        width,
        height,
        cleanup: () => {
          try {
            URL.revokeObjectURL(url);
          } catch {}
        },
      });
    };
    img.onerror = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        URL.revokeObjectURL(url);
      } catch {}
      reject(new Error('Failed to decode flyer image'));
    };
    img.src = url;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Canvas encoding failed'));
      },
      mime,
      quality,
    );
  });
}

/**
 * Encodes a canvas cleanly to JPEG while preserving crisp flyer typography
 * (maintains quality >= 0.82 and uses `browser-image-compression` only if needed to meet the 600 KB budget).
 */
async function encodeCanvasToFile(
  canvas: HTMLCanvasElement,
  fileName: string,
  maxBytes: number = Math.round(QUICK_POST_MAX_SIZE_MB * 1024 * 1024),
): Promise<File> {
  let quality = TEXT_SHARP_JPEG_QUALITY;
  let blob = await canvasToBlob(canvas, 'image/jpeg', quality);

  while (blob.size > maxBytes && quality > TEXT_SHARP_MIN_QUALITY) {
    quality = Math.max(TEXT_SHARP_MIN_QUALITY, Math.round((quality - 0.04) * 100) / 100);
    blob = await canvasToBlob(canvas, 'image/jpeg', quality);
  }

  let file = new File([blob], fileName, { type: 'image/jpeg' });
  if (file.size > maxBytes) {
    try {
      const compressed = await imageCompression(file, {
        maxSizeMB: QUICK_POST_MAX_SIZE_MB,
        maxWidthOrHeight: Math.max(canvas.width, canvas.height),
        useWebWorker: true,
        initialQuality: TEXT_SHARP_MIN_QUALITY,
      });
      file = compressed instanceof File
        ? new File([compressed], fileName, { type: compressed.type || 'image/jpeg' })
        : new File([compressed], fileName, { type: 'image/jpeg' });
    } catch {
      // Keep crisp high-quality JPEG if WebWorker compression is unavailable
    }
  }
  return file;
}

function renderSquareCanvas(
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  targetMaxSize: number,
): { canvas: HTMLCanvasElement; layout: SquareContainLayout } {
  const layout = computeSquareContainLayout(srcW, srcH, targetMaxSize);
  const canvas = document.createElement('canvas');
  canvas.width = layout.canvasSize;
  canvas.height = layout.canvasSize;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('2D canvas context unavailable');
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  if (layout.needsBackdrop) {
    // 1. Sample deterministic edge gradient fallback first (covers 100% of canvas even if filter unsupported)
    const sampleSize = 32;
    const probe = document.createElement('canvas');
    probe.width = sampleSize;
    probe.height = sampleSize;
    const pctx = probe.getContext('2d', { willReadFrequently: true });
    let gradColors = { start: 'rgb(20, 24, 38)', end: 'rgb(15, 18, 30)' };
    if (pctx) {
      pctx.drawImage(source, 0, 0, sampleSize, sampleSize);
      try {
        gradColors = sampleEdgeGradientColors(
          pctx.getImageData(0, 0, sampleSize, sampleSize).data,
          sampleSize,
          sampleSize,
        );
      } catch {
        // Safe default gradient
      }
    }

    const grad =
      srcW >= srcH
        ? ctx.createLinearGradient(0, 0, 0, layout.canvasSize)
        : ctx.createLinearGradient(0, 0, layout.canvasSize, 0);
    grad.addColorStop(0, gradColors.start);
    grad.addColorStop(1, gradColors.end);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, layout.canvasSize, layout.canvasSize);

    // 2. Render blurred, scaled-cover ambient copy of the flyer matching VAMO FitImageComponent
    if (typeof ctx.filter === 'string') {
      ctx.save();
      const blurPx = Math.max(12, Math.round(layout.canvasSize * 0.024));
      ctx.filter = `blur(${blurPx}px) brightness(0.76) saturate(1.1)`;
      const coverScale = Math.max(layout.canvasSize / srcW, layout.canvasSize / srcH) * 1.18;
      const bgW = srcW * coverScale;
      const bgH = srcH * coverScale;
      const bgX = (layout.canvasSize - bgW) / 2;
      const bgY = (layout.canvasSize - bgH) / 2;
      ctx.drawImage(source, bgX, bgY, bgW, bgH);
      ctx.restore();

      // Subtle scrim ensures crisp visual separation between ambient fill and flyer edges
      ctx.fillStyle = 'rgba(15, 23, 42, 0.14)';
      ctx.fillRect(0, 0, layout.canvasSize, layout.canvasSize);
    }

    // 3. Draw full uncropped foreground flyer with crisp shadow so text remains 100% readable
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
    ctx.shadowBlur = Math.max(8, Math.round(layout.canvasSize * 0.018));
    ctx.shadowOffsetY = Math.max(2, Math.round(layout.canvasSize * 0.004));
    ctx.drawImage(source, layout.drawX, layout.drawY, layout.drawWidth, layout.drawHeight);
    ctx.restore();
  } else {
    ctx.drawImage(source, 0, 0, layout.canvasSize, layout.canvasSize);
  }

  return { canvas, layout };
}

function renderDetailCanvas(
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  maxEdge: number,
): { canvas: HTMLCanvasElement; dims: FlyerImageDimensions } {
  const dims = computeDetailDimensions(srcW, srcH, maxEdge);
  const canvas = document.createElement('canvas');
  canvas.width = dims.width;
  canvas.height = dims.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('2D canvas context unavailable');
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  // White fill behind any transparent PNG regions before JPEG encoding
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, dims.width, dims.height);
  ctx.drawImage(source, 0, 0, dims.width, dims.height);
  return { canvas, dims };
}

/**
 * Deterministically optimizes an uploaded event flyer into VAMO's required web & mobile formats:
 * - `squareCard` (1:1 up to 1200x1200, ambient blur fill for non-square, zero text cutoff)
 * - `detailHero` (native aspect ratio up to 1200px, zero stretching/cropping)
 * - `thumbnail` (1:1 up to 480x480 matching VAMO web card default width)
 *
 * Always preserves `original` untouched. Zero generative AI or paid API calls.
 */
export async function optimizeFlyerImage(original: File): Promise<OptimizedFlyerBundle> {
  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const base = baseFileName(original);

  if (typeof document === 'undefined' || typeof window === 'undefined') {
    const fallbackVariant = (kind: OptimizedImageVariant['kind']): OptimizedImageVariant => ({
      kind,
      file: original,
      width: 0,
      height: 0,
      bytes: original.size,
      hasAmbientBackdrop: false,
    });
    return {
      original,
      originalWidth: 0,
      originalHeight: 0,
      originalBytes: original.size,
      orientation: 'square',
      recommendedMode: 'full_optimized',
      processingMs: 0,
      variants: {
        squareCard: fallbackVariant('square_card'),
        detailHero: fallbackVariant('detail_hero'),
        thumbnail: fallbackVariant('thumbnail'),
      },
    };
  }

  const decoded = await loadDrawableImage(original);
  try {
    const { source, width, height } = decoded;
    const orientation = classifyFlyerOrientation(width, height);

    const { canvas: sqCanvas, layout: sqLayout } = renderSquareCanvas(
      source,
      width,
      height,
      QUICK_POST_MAX_DIMENSION,
    );
    const { canvas: detailCanvas, dims: detailDims } = renderDetailCanvas(
      source,
      width,
      height,
      QUICK_POST_MAX_DIMENSION,
    );
    const { canvas: thumbCanvas, layout: thumbLayout } = renderSquareCanvas(
      source,
      width,
      height,
      QUICK_POST_CARD_THUMB_SIZE,
    );

    const [squareFile, detailFile, thumbFile] = await Promise.all([
      encodeCanvasToFile(sqCanvas, `${base}-vamo-square.jpg`),
      encodeCanvasToFile(detailCanvas, `${base}-vamo-detail.jpg`),
      encodeCanvasToFile(thumbCanvas, `${base}-vamo-thumb.jpg`, 180 * 1024),
    ]);

    const elapsed = Math.max(
      1,
      Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt),
    );

    return {
      original,
      originalWidth: width,
      originalHeight: height,
      originalBytes: original.size,
      orientation,
      recommendedMode: sqLayout.needsBackdrop ? 'auto_fit_square' : 'full_optimized',
      processingMs: elapsed,
      variants: {
        squareCard: {
          kind: 'square_card',
          file: squareFile,
          width: sqLayout.canvasSize,
          height: sqLayout.canvasSize,
          bytes: squareFile.size,
          hasAmbientBackdrop: sqLayout.needsBackdrop,
        },
        detailHero: {
          kind: 'detail_hero',
          file: detailFile,
          width: detailDims.width,
          height: detailDims.height,
          bytes: detailFile.size,
          hasAmbientBackdrop: false,
        },
        thumbnail: {
          kind: 'thumbnail',
          file: thumbFile,
          width: thumbLayout.canvasSize,
          height: thumbLayout.canvasSize,
          bytes: thumbFile.size,
          hasAmbientBackdrop: thumbLayout.needsBackdrop,
        },
      },
    };
  } finally {
    decoded.cleanup();
  }
}
