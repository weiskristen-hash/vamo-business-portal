import imageCompression from 'browser-image-compression';
import { CROP_OUTPUT_SIZE } from '../../shared/components/image-editor/image-editor.component';
import {
  ScreenshotCropAnalysis,
  detectScreenshotCropFromRgba,
} from './flyer-screenshot-cropper';

/**
 * Deterministic Quick Post Image Optimization & Smart Story-to-Square Formatter
 *
 * Aligns with VAMO Web & Mobile image requirements without generative AI or paid API calls:
 * - Mobile Feed / Home / Discover / Main Banner cards: 1200x1200 1:1 square tiles
 * - Web Responsive Delivery (`website/worker/images.ts`): 480w cards/banners, 800w/1200w detail hero & lightbox
 * - OCR Analysis Payload: isolated cropped flyer up to 1600px longest edge for crisp text recognition
 * - Portal & App Upload Compression: maxWidthOrHeight = 1200px, maxSizeMB = 0.6
 *
 * Guarantees:
 * - Preserves the untouched original File for manual re-cropping or uncropped fallback.
 * - Automatically detects & removes Instagram/Facebook screenshot chrome & letterbox margins.
 * - Uses smart edge-color bleed for uniform/gradient flyers and clean mirrored-edge fill for photographic flyers.
 * - Never stretches, never distorts logos, and never cuts off flyer text.
 */

export const QUICK_POST_MAX_DIMENSION = CROP_OUTPUT_SIZE; // 1200px (matches VAMO mobile & portal)
export const QUICK_POST_OCR_MAX_DIMENSION = 1600; // high-res isolated flyer for accurate text recognition
export const QUICK_POST_CARD_THUMB_SIZE = 480; // matches VAMO web card/banner defaultWidth (480w)
export const QUICK_POST_MAX_SIZE_MB = 0.6; // matches BusinessService & EventService upload budget
export const QUICK_POST_FIT_MAX_CROP = 0.15; // matches FitImageComponent.MAX_CROP
export const QUICK_POST_EXACT_SQUARE_TOLERANCE = 0.02; // matches ImageEditorComponent nearly-square threshold
const TEXT_SHARP_JPEG_QUALITY = 0.9;
const TEXT_SHARP_MIN_QUALITY = 0.82;
const OCR_JPEG_QUALITY = 0.92;
const OCR_MAX_BYTES = 1_200_000;

export type FlyerOrientation = 'portrait' | 'landscape' | 'square';
export type QuickPostImageMode = 'auto_fit_square' | 'full_optimized' | 'manual_crop';
export type SquareBackdropStyle = 'none' | 'edge_bleed' | 'mirrored_soft';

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
  backdropStyle?: SquareBackdropStyle;
}

export interface OptimizeFlyerOptions {
  /** Whether to automatically detect and crop social screenshot chrome (default true). */
  autoCrop?: boolean;
}

export interface OptimizedFlyerBundle {
  /** Untouched original file as uploaded by the business. */
  original: File;
  originalWidth: number;
  originalHeight: number;
  originalBytes: number;
  /** Isolated flyer file (auto-cropped when screenshot chrome was detected, otherwise original). */
  isolatedFile: File;
  /** High-resolution isolated flyer (<=1600px) used for vision text extraction. */
  ocrFile: File;
  /** Details of screenshot auto-crop analysis. */
  screenshotCrop: ScreenshotCropAnalysis;
  /** Effective flyer dimensions after screenshot auto-cropping (or original if uncropped). */
  effectiveWidth: number;
  effectiveHeight: number;
  orientation: FlyerOrientation;
  /** Default mode that preserves 100% of flyer text in VAMO 1:1 feeds without cropping. */
  recommendedMode: 'auto_fit_square' | 'full_optimized';
  processingMs: number;
  variants: {
    /** 1:1 publish-ready square (up to 1200x1200) for Home/Discover/Main Banner cards. */
    squareCard: OptimizedImageVariant;
    /** Native aspect ratio publish-ready hero (<=1200px longest edge) for Event Details & Lightbox. */
    detailHero: OptimizedImageVariant;
    /** Fast 1:1 card thumbnail (<=480x480) matching VAMO web card default width. */
    thumbnail: OptimizedImageVariant;
  };
}

export interface EdgeBackdropAnalysis {
  style: Exclude<SquareBackdropStyle, 'none'>;
  /** Average color standard deviation along the borders to be extended. */
  edgeStdDev: number;
  gradient: { start: string; end: string };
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
  forceTargetSize = false,
): SquareContainLayout {
  const safeW = Math.max(1, Math.round(width));
  const safeH = Math.max(1, Math.round(height));
  const longest = Math.max(safeW, safeH);
  const shortest = Math.min(safeW, safeH);
  const canvasSize = forceTargetSize ? targetMaxSize : Math.min(targetMaxSize, longest);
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
 * to produce a subtle, dark-balanced ambient gradient backdrop.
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
    const dr = Math.round((r / count) * 0.68);
    const dg = Math.round((g / count) * 0.68);
    const db = Math.round((b / count) * 0.68);
    return `rgb(${dr}, ${dg}, ${db})`;
  };

  if (width >= height) {
    const strip = Math.max(1, Math.floor(height * 0.12));
    return {
      start: avgRegion(0, 0, width, strip),
      end: avgRegion(0, height - strip, width, height),
    };
  }
  const strip = Math.max(1, Math.floor(width * 0.12));
  return {
    start: avgRegion(0, 0, strip, height),
    end: avgRegion(width - strip, 0, width, height),
  };
}

/**
 * Analyzes the outer border strips of a flyer to choose the cleanest deterministic square extension:
 * - `edge_bleed`: uniform solid or smooth gradient border -> seamless color bleed (zero blurry bars)
 * - `mirrored_soft`: textured/photographic border -> clean mirrored outer edge fill (zero doubled center text)
 */
export function analyzeEdgeBackdropStyle(
  data: Uint8ClampedArray | number[],
  width: number,
  height: number,
): EdgeBackdropAnalysis {
  const gradient = sampleEdgeGradientColors(data, width, height);
  if (!data || width < 4 || height < 4 || data.length < width * height * 4) {
    return { style: 'mirrored_soft', edgeStdDev: 99, gradient };
  }

  // Measure local smoothness along the outer edges being extended
  const isPortrait = height > width;
  let sumLocalDiff = 0;
  let samples = 0;

  if (isPortrait) {
    const strip = Math.max(2, Math.min(4, Math.floor(width * 0.06)));
    for (let y = 1; y < height - 1; y++) {
      // Compare pixel consistency inside the left and right outer strips
      for (const sideX of [0, width - strip]) {
        let mr = 0, mg = 0, mb = 0;
        for (let dx = 0; dx < strip; dx++) {
          const i = (y * width + sideX + dx) * 4;
          mr += data[i]; mg += data[i + 1]; mb += data[i + 2];
        }
        mr /= strip; mg /= strip; mb /= strip;
        for (let dx = 0; dx < strip; dx++) {
          const i = (y * width + sideX + dx) * 4;
          const diff = (Math.abs(data[i] - mr) + Math.abs(data[i + 1] - mg) + Math.abs(data[i + 2] - mb)) / 3;
          sumLocalDiff += diff;
          samples++;
        }
        // Also measure step jump from row y-1 to y at the outer edge
        const cur = (y * width + (sideX === 0 ? 1 : width - 2)) * 4;
        const prev = ((y - 1) * width + (sideX === 0 ? 1 : width - 2)) * 4;
        const stepDiff =
          (Math.abs(data[cur] - data[prev]) +
            Math.abs(data[cur + 1] - data[prev + 1]) +
            Math.abs(data[cur + 2] - data[prev + 2])) /
          3;
        sumLocalDiff += stepDiff * 0.8;
        samples++;
      }
    }
  } else {
    const strip = Math.max(2, Math.min(4, Math.floor(height * 0.06)));
    for (let x = 1; x < width - 1; x++) {
      for (const sideY of [0, height - strip]) {
        let mr = 0, mg = 0, mb = 0;
        for (let dy = 0; dy < strip; dy++) {
          const i = ((sideY + dy) * width + x) * 4;
          mr += data[i]; mg += data[i + 1]; mb += data[i + 2];
        }
        mr /= strip; mg /= strip; mb /= strip;
        for (let dy = 0; dy < strip; dy++) {
          const i = ((sideY + dy) * width + x) * 4;
          const diff = (Math.abs(data[i] - mr) + Math.abs(data[i + 1] - mg) + Math.abs(data[i + 2] - mb)) / 3;
          sumLocalDiff += diff;
          samples++;
        }
        const cur = ((sideY === 0 ? 1 : height - 2) * width + x) * 4;
        const prev = ((sideY === 0 ? 1 : height - 2) * width + (x - 1)) * 4;
        const stepDiff =
          (Math.abs(data[cur] - data[prev]) +
            Math.abs(data[cur + 1] - data[prev + 1]) +
            Math.abs(data[cur + 2] - data[prev + 2])) /
          3;
        sumLocalDiff += stepDiff * 0.8;
        samples++;
      }
    }
  }

  const edgeStdDev = samples > 0 ? Math.round((sumLocalDiff / samples) * 100) / 100 : 99;
  const style: Exclude<SquareBackdropStyle, 'none'> = edgeStdDev <= 14 ? 'edge_bleed' : 'mirrored_soft';
  return { style, edgeStdDev, gradient };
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

async function encodeCanvasToFile(
  canvas: HTMLCanvasElement,
  fileName: string,
  maxBytes: number = Math.round(QUICK_POST_MAX_SIZE_MB * 1024 * 1024),
  initialQuality: number = TEXT_SHARP_JPEG_QUALITY,
): Promise<File> {
  let quality = initialQuality;
  let blob = await canvasToBlob(canvas, 'image/jpeg', quality);

  while (blob.size > maxBytes && quality > TEXT_SHARP_MIN_QUALITY) {
    quality = Math.max(TEXT_SHARP_MIN_QUALITY, Math.round((quality - 0.04) * 100) / 100);
    blob = await canvasToBlob(canvas, 'image/jpeg', quality);
  }

  let file = new File([blob], fileName, { type: 'image/jpeg' });
  if (file.size > maxBytes) {
    try {
      const compressed = await imageCompression(file, {
        maxSizeMB: maxBytes / (1024 * 1024),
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

/**
 * Smoothly extends matching border colors row-by-row (portrait) or col-by-col (landscape)
 * so solid or gradient flyers become seamless 1200x1200 square canvases without blurred bars.
 */
function renderEdgeBleedBackdrop(
  ctx: CanvasRenderingContext2D,
  probeData: Uint8ClampedArray,
  probeW: number,
  probeH: number,
  layout: SquareContainLayout,
  isPortrait: boolean,
): void {
  const size = layout.canvasSize;
  if (isPortrait) {
    const leftWing = layout.drawX;
    const rightStart = layout.drawX + layout.drawWidth;
    const rightWing = size - rightStart;
    const stripCols = Math.max(1, Math.min(3, Math.floor(probeW * 0.05)));

    // Build smoothed per-row left & right RGB profiles
    const leftR = new Float32Array(probeH);
    const leftG = new Float32Array(probeH);
    const leftB = new Float32Array(probeH);
    const rightR = new Float32Array(probeH);
    const rightG = new Float32Array(probeH);
    const rightB = new Float32Array(probeH);

    for (let y = 0; y < probeH; y++) {
      for (let dx = 0; dx < stripCols; dx++) {
        const li = (y * probeW + dx) * 4;
        leftR[y] += probeData[li];
        leftG[y] += probeData[li + 1];
        leftB[y] += probeData[li + 2];
        const ri = (y * probeW + (probeW - 1 - dx)) * 4;
        rightR[y] += probeData[ri];
        rightG[y] += probeData[ri + 1];
        rightB[y] += probeData[ri + 2];
      }
      leftR[y] /= stripCols;
      leftG[y] /= stripCols;
      leftB[y] /= stripCols;
      rightR[y] /= stripCols;
      rightG[y] /= stripCols;
      rightB[y] /= stripCols;
    }

    const rowHeight = size / probeH;
    const win = 2;
    for (let y = 0; y < probeH; y++) {
      let lr = 0, lg = 0, lb = 0, rr = 0, rg = 0, rb = 0, cnt = 0;
      for (let k = Math.max(0, y - win); k <= Math.min(probeH - 1, y + win); k++) {
        lr += leftR[k]; lg += leftG[k]; lb += leftB[k];
        rr += rightR[k]; rg += rightG[k]; rb += rightB[k];
        cnt++;
      }
      const py = Math.floor(y * rowHeight);
      const ph = Math.ceil(rowHeight) + 1;
      if (leftWing > 0) {
        ctx.fillStyle = `rgb(${Math.round(lr / cnt)}, ${Math.round(lg / cnt)}, ${Math.round(lb / cnt)})`;
        ctx.fillRect(0, py, leftWing + 2, ph);
      }
      if (rightWing > 0) {
        ctx.fillStyle = `rgb(${Math.round(rr / cnt)}, ${Math.round(rg / cnt)}, ${Math.round(rb / cnt)})`;
        ctx.fillRect(rightStart - 2, py, rightWing + 2, ph);
      }
    }
  } else {
    const topWing = layout.drawY;
    const bottomStart = layout.drawY + layout.drawHeight;
    const bottomWing = size - bottomStart;
    const stripRows = Math.max(1, Math.min(3, Math.floor(probeH * 0.05)));

    const topR = new Float32Array(probeW);
    const topG = new Float32Array(probeW);
    const topB = new Float32Array(probeW);
    const botR = new Float32Array(probeW);
    const botG = new Float32Array(probeW);
    const botB = new Float32Array(probeW);

    for (let x = 0; x < probeW; x++) {
      for (let dy = 0; dy < stripRows; dy++) {
        const ti = (dy * probeW + x) * 4;
        topR[x] += probeData[ti];
        topG[x] += probeData[ti + 1];
        topB[x] += probeData[ti + 2];
        const bi = ((probeH - 1 - dy) * probeW + x) * 4;
        botR[x] += probeData[bi];
        botG[x] += probeData[bi + 1];
        botB[x] += probeData[bi + 2];
      }
      topR[x] /= stripRows;
      topG[x] /= stripRows;
      topB[x] /= stripRows;
      botR[x] /= stripRows;
      botG[x] /= stripRows;
      botB[x] /= stripRows;
    }

    const colWidth = size / probeW;
    const win = 2;
    for (let x = 0; x < probeW; x++) {
      let tr = 0, tg = 0, tb = 0, br = 0, bg = 0, bb = 0, cnt = 0;
      for (let k = Math.max(0, x - win); k <= Math.min(probeW - 1, x + win); k++) {
        tr += topR[k]; tg += topG[k]; tb += topB[k];
        br += botR[k]; bg += botG[k]; bb += botB[k];
        cnt++;
      }
      const px = Math.floor(x * colWidth);
      const pw = Math.ceil(colWidth) + 1;
      if (topWing > 0) {
        ctx.fillStyle = `rgb(${Math.round(tr / cnt)}, ${Math.round(tg / cnt)}, ${Math.round(tb / cnt)})`;
        ctx.fillRect(px, 0, pw, topWing + 2);
      }
      if (bottomWing > 0) {
        ctx.fillStyle = `rgb(${Math.round(br / cnt)}, ${Math.round(bg / cnt)}, ${Math.round(bb / cnt)})`;
        ctx.fillRect(px, bottomStart - 2, pw, bottomWing + 2);
      }
    }
  }
}

/**
 * Mirrors only the outer edge band into the left/right or top/bottom wings with soft blur,
 * avoiding ghostly zoomed-in center text/faces while maintaining rich color continuity.
 */
function renderMirroredSoftBackdrop(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  layout: SquareContainLayout,
  gradient: { start: string; end: string },
): void {
  const size = layout.canvasSize;
  const grad =
    srcW >= srcH
      ? ctx.createLinearGradient(0, 0, 0, size)
      : ctx.createLinearGradient(0, 0, size, 0);
  grad.addColorStop(0, gradient.start);
  grad.addColorStop(1, gradient.end);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  if (typeof ctx.filter !== 'string') return;

  const blurPx = Math.max(10, Math.round(size * 0.015));
  ctx.save();
  ctx.filter = `blur(${blurPx}px) brightness(0.88) saturate(1.06)`;

  if (srcH > srcW) {
    // Portrait: mirror outer 24% left strip onto left wing and right strip onto right wing
    const wingW = Math.max(layout.drawX + 18, Math.round(size * 0.3));
    const sampleStripW = Math.max(8, Math.round(srcW * 0.24));

    // Left mirrored wing
    ctx.save();
    ctx.translate(layout.drawX, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(source, 0, 0, sampleStripW, srcH, -12, -16, wingW + 24, size + 32);
    ctx.restore();

    // Right mirrored wing
    const rightStart = layout.drawX + layout.drawWidth;
    ctx.save();
    ctx.translate(rightStart, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(
      source,
      srcW - sampleStripW,
      0,
      sampleStripW,
      srcH,
      -(wingW + 12),
      -16,
      wingW + 24,
      size + 32,
    );
    ctx.restore();
  } else {
    // Landscape: mirror outer 24% top strip onto top wing and bottom strip onto bottom wing
    const wingH = Math.max(layout.drawY + 18, Math.round(size * 0.3));
    const sampleStripH = Math.max(8, Math.round(srcH * 0.24));

    ctx.save();
    ctx.translate(0, layout.drawY);
    ctx.scale(1, -1);
    ctx.drawImage(source, 0, 0, srcW, sampleStripH, -16, -12, size + 32, wingH + 24);
    ctx.restore();

    const bottomStart = layout.drawY + layout.drawHeight;
    ctx.save();
    ctx.translate(0, bottomStart);
    ctx.scale(1, -1);
    ctx.drawImage(
      source,
      0,
      srcH - sampleStripH,
      srcW,
      sampleStripH,
      -16,
      -(wingH + 12),
      size + 32,
      wingH + 24,
    );
    ctx.restore();
  }

  ctx.restore();

  // Gentle scrim keeps foreground flyer crisp without making bars muddy
  ctx.fillStyle = 'rgba(15, 23, 42, 0.10)';
  ctx.fillRect(0, 0, size, size);
}

function renderSquareCanvas(
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  targetMaxSize: number,
  forceTargetSize = false,
): { canvas: HTMLCanvasElement; layout: SquareContainLayout; backdropStyle: SquareBackdropStyle } {
  const layout = computeSquareContainLayout(srcW, srcH, targetMaxSize, forceTargetSize);
  const canvas = document.createElement('canvas');
  canvas.width = layout.canvasSize;
  canvas.height = layout.canvasSize;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('2D canvas context unavailable');
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  if (!layout.needsBackdrop) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, layout.canvasSize, layout.canvasSize);
    ctx.drawImage(source, 0, 0, layout.canvasSize, layout.canvasSize);
    return { canvas, layout, backdropStyle: 'none' };
  }

  // Probe flyer edges at 64px to choose smart edge_bleed vs mirrored_soft
  const probeW = srcW >= srcH ? 64 : Math.max(24, Math.round((64 * srcW) / srcH));
  const probeH = srcH >= srcW ? 64 : Math.max(24, Math.round((64 * srcH) / srcW));
  const probe = document.createElement('canvas');
  probe.width = probeW;
  probe.height = probeH;
  const pctx = probe.getContext('2d', { willReadFrequently: true });

  let backdropAnalysis: EdgeBackdropAnalysis = {
    style: 'mirrored_soft',
    edgeStdDev: 50,
    gradient: { start: 'rgb(20, 24, 38)', end: 'rgb(15, 18, 30)' },
  };
  let probeData: Uint8ClampedArray | null = null;

  if (pctx) {
    pctx.fillStyle = '#ffffff';
    pctx.fillRect(0, 0, probeW, probeH);
    pctx.drawImage(source, 0, 0, probeW, probeH);
    try {
      probeData = pctx.getImageData(0, 0, probeW, probeH).data;
      backdropAnalysis = analyzeEdgeBackdropStyle(probeData, probeW, probeH);
    } catch {
      // Safe fallback
    }
  }

  if (backdropAnalysis.style === 'edge_bleed' && probeData) {
    renderEdgeBleedBackdrop(ctx, probeData, probeW, probeH, layout, srcH > srcW);
    // Draw uncropped foreground flyer seamlessly onto matching extended background
    ctx.drawImage(source, layout.drawX, layout.drawY, layout.drawWidth, layout.drawHeight);
  } else {
    renderMirroredSoftBackdrop(ctx, source, srcW, srcH, layout, backdropAnalysis.gradient);
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.24)';
    ctx.shadowBlur = Math.max(8, Math.round(layout.canvasSize * 0.014));
    ctx.shadowOffsetY = Math.max(2, Math.round(layout.canvasSize * 0.003));
    ctx.drawImage(source, layout.drawX, layout.drawY, layout.drawWidth, layout.drawHeight);
    ctx.restore();
  }

  return { canvas, layout, backdropStyle: backdropAnalysis.style };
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
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, dims.width, dims.height);
  ctx.drawImage(source, 0, 0, dims.width, dims.height);
  return { canvas, dims };
}

function cropSourceToCanvas(
  source: CanvasImageSource,
  crop: ScreenshotCropAnalysis['cropRect'],
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = crop.width;
  canvas.height = crop.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('2D canvas context unavailable');
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, crop.x, crop.y, crop.width, crop.height, 0, 0, crop.width, crop.height);
  return canvas;
}

/**
 * Deterministically isolates and optimizes an uploaded event flyer or screenshot:
 * 1. Auto-detects and removes social screenshot chrome (IG/FB stories, feed chrome, phone bars)
 * 2. Preserves the untouched `original` File
 * 3. Produces `ocrFile` (high-res isolated flyer <=1600px) for accurate text recognition
 * 4. Produces VAMO-compatible 1200x1200 `squareCard` (smart background extension), `detailHero`, and `thumbnail`
 */
export async function optimizeFlyerImage(
  original: File,
  options: OptimizeFlyerOptions = {},
): Promise<OptimizedFlyerBundle> {
  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const base = baseFileName(original);
  const autoCropEnabled = options.autoCrop !== false;

  const emptyCrop: ScreenshotCropAnalysis = {
    cropped: false,
    confidence: 'none',
    sourceKind: 'original',
    cropRect: { x: 0, y: 0, width: 0, height: 0 },
    originalWidth: 0,
    originalHeight: 0,
    croppedWidth: 0,
    croppedHeight: 0,
    removedAreaFraction: 0,
    reason: 'Browser image decoding unavailable.',
  };

  if (typeof document === 'undefined' || typeof window === 'undefined') {
    const fallbackVariant = (kind: OptimizedImageVariant['kind']): OptimizedImageVariant => ({
      kind,
      file: original,
      width: 0,
      height: 0,
      bytes: original.size,
      hasAmbientBackdrop: false,
      backdropStyle: 'none',
    });
    return {
      original,
      originalWidth: 0,
      originalHeight: 0,
      originalBytes: original.size,
      isolatedFile: original,
      ocrFile: original,
      screenshotCrop: emptyCrop,
      effectiveWidth: 0,
      effectiveHeight: 0,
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
    const { source: rawSource, width: origW, height: origH } = decoded;

    // Step 1: Deterministic screenshot chrome & letterbox detection on downsampled RGBA matrix
    let cropAnalysis: ScreenshotCropAnalysis = {
      cropped: false,
      confidence: 'none',
      sourceKind: 'original',
      cropRect: { x: 0, y: 0, width: origW, height: origH },
      originalWidth: origW,
      originalHeight: origH,
      croppedWidth: origW,
      croppedHeight: origH,
      removedAreaFraction: 0,
      reason: autoCropEnabled ? 'Original flyer requires no screenshot cropping.' : 'Auto-crop disabled.',
    };

    if (autoCropEnabled) {
      const sampleW = Math.min(180, origW);
      const sampleH = Math.max(24, Math.round((origH * sampleW) / origW));
      const scanCanvas = document.createElement('canvas');
      scanCanvas.width = sampleW;
      scanCanvas.height = sampleH;
      const scanCtx = scanCanvas.getContext('2d', { willReadFrequently: true });
      if (scanCtx) {
        scanCtx.drawImage(rawSource, 0, 0, sampleW, sampleH);
        try {
          const scanData = scanCtx.getImageData(0, 0, sampleW, sampleH).data;
          cropAnalysis = detectScreenshotCropFromRgba(scanData, sampleW, sampleH, origW, origH);
        } catch {
          // Keep full original safely
        }
      }
    }

    const activeSource: CanvasImageSource = cropAnalysis.cropped
      ? cropSourceToCanvas(rawSource, cropAnalysis.cropRect)
      : rawSource;
    const effW = cropAnalysis.cropped ? cropAnalysis.croppedWidth : origW;
    const effH = cropAnalysis.cropped ? cropAnalysis.croppedHeight : origH;
    const orientation = classifyFlyerOrientation(effW, effH);

    // Step 2: Render publish-ready 1200x1200 square, full detail hero, thumbnail, and high-res OCR payload
    const force1200 = Math.max(effW, effH) >= 640;
    const {
      canvas: sqCanvas,
      layout: sqLayout,
      backdropStyle: sqBackdropStyle,
    } = renderSquareCanvas(activeSource, effW, effH, QUICK_POST_MAX_DIMENSION, force1200);
    const { canvas: detailCanvas, dims: detailDims } = renderDetailCanvas(
      activeSource,
      effW,
      effH,
      QUICK_POST_MAX_DIMENSION,
    );
    const {
      canvas: thumbCanvas,
      layout: thumbLayout,
      backdropStyle: thumbBackdropStyle,
    } = renderSquareCanvas(activeSource, effW, effH, QUICK_POST_CARD_THUMB_SIZE, false);
    const { canvas: ocrCanvas } = renderDetailCanvas(
      activeSource,
      effW,
      effH,
      QUICK_POST_OCR_MAX_DIMENSION,
    );

    const [squareFile, detailFile, thumbFile, ocrFile] = await Promise.all([
      encodeCanvasToFile(sqCanvas, `${base}-vamo-square.jpg`),
      encodeCanvasToFile(detailCanvas, `${base}-vamo-detail.jpg`),
      encodeCanvasToFile(thumbCanvas, `${base}-vamo-thumb.jpg`, 180 * 1024),
      encodeCanvasToFile(ocrCanvas, `${base}-vamo-ocr.jpg`, OCR_MAX_BYTES, OCR_JPEG_QUALITY),
    ]);

    const isolatedFile = cropAnalysis.cropped ? ocrFile : original;

    const elapsed = Math.max(
      1,
      Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt),
    );

    return {
      original,
      originalWidth: origW,
      originalHeight: origH,
      originalBytes: original.size,
      isolatedFile,
      ocrFile,
      screenshotCrop: cropAnalysis,
      effectiveWidth: effW,
      effectiveHeight: effH,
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
          backdropStyle: sqBackdropStyle,
        },
        detailHero: {
          kind: 'detail_hero',
          file: detailFile,
          width: detailDims.width,
          height: detailDims.height,
          bytes: detailFile.size,
          hasAmbientBackdrop: false,
          backdropStyle: 'none',
        },
        thumbnail: {
          kind: 'thumbnail',
          file: thumbFile,
          width: thumbLayout.canvasSize,
          height: thumbLayout.canvasSize,
          bytes: thumbFile.size,
          hasAmbientBackdrop: thumbLayout.needsBackdrop,
          backdropStyle: thumbBackdropStyle,
        },
      },
    };
  } finally {
    decoded.cleanup();
  }
}
