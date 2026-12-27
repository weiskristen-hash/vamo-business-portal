/**
 * Deterministic Screenshot Auto-Cropper for VAMO Quick Post
 *
 * Isolates the actual event flyer from Instagram/Facebook Story & Feed screenshots
 * and letterboxed images using pure pixel-buffer analysis (zero generative AI, zero paid API calls).
 *
 * Removes:
 * - Phone OS status bars (clock, signal, battery) & bottom gesture/navigation bars
 * - Instagram/Facebook Story headers (progress bars, avatar, @username, close button)
 * - Story reply boxes ("Send message"), reaction icons, and feed action bars (like/comment/share)
 * - Solid black/white/gray letterbox margins and app chrome backgrounds
 *
 * Preserves:
 * - 100% of original flyer artwork, logos, text, and event details
 * - Clean original flyers (portrait 4:5, square, landscape) without unintended cropping
 */

export type ScreenshotSourceKind =
  | 'story_screenshot'
  | 'feed_screenshot'
  | 'letterboxed'
  | 'original';

export type CropConfidence = 'high' | 'medium' | 'none';

export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ScreenshotCropAnalysis {
  cropped: boolean;
  confidence: CropConfidence;
  sourceKind: ScreenshotSourceKind;
  cropRect: CropRect;
  originalWidth: number;
  originalHeight: number;
  croppedWidth: number;
  croppedHeight: number;
  /** Fraction of total pixels removed by auto-cropping (0..1). */
  removedAreaFraction: number;
  /** Human-readable technical summary (for telemetry/debugging, not cluttered business UI). */
  reason: string;
}

interface Rgb {
  r: number;
  g: number;
  b: number;
}

function rgbDist(r1: number, g1: number, b1: number, r2: number, g2: number, b2: number): number {
  return Math.max(Math.abs(r1 - r2), Math.abs(g1 - g2), Math.abs(b1 - b2));
}

function isNeutralChromeColor(c: Rgb): boolean {
  const maxC = Math.max(c.r, c.g, c.b);
  const minC = Math.min(c.r, c.g, c.b);
  const sat = maxC - minC;
  // Pure/near black, dark app chrome (#000000..#282828), light gray/white app chrome (#eaeaea..#ffffff)
  const isDarkChrome = maxC <= 46 && sat <= 22;
  const isLightChrome = minC >= 224 && sat <= 20;
  return isDarkChrome || isLightChrome;
}

function sampleRowColor(
  data: Uint8ClampedArray | number[],
  width: number,
  y: number,
  x0 = 0,
  x1 = width,
): Rgb {
  let r = 0;
  let g = 0;
  let b = 0;
  let count = 0;
  for (let x = x0; x < x1; x++) {
    const idx = (y * width + x) * 4;
    r += data[idx];
    g += data[idx + 1];
    b += data[idx + 2];
    count++;
  }
  if (!count) return { r: 0, g: 0, b: 0 };
  return { r: r / count, g: g / count, b: b / count };
}

function sampleEdgeBaselineColor(
  data: Uint8ClampedArray | number[],
  width: number,
  height: number,
  fromBottom: boolean,
): Rgb {
  // Sample the outer edge strips (avoiding center icons) to get the true chrome background color
  const y = fromBottom ? Math.max(0, height - 1) : 0;
  const sideW = Math.max(2, Math.floor(width * 0.2));
  const left = sampleRowColor(data, width, y, 0, sideW);
  const right = sampleRowColor(data, width, y, width - sideW, width);
  return {
    r: (left.r + right.r) / 2,
    g: (left.g + right.g) / 2,
    b: (left.b + right.b) / 2,
  };
}

function rowBackgroundMatchFraction(
  data: Uint8ClampedArray | number[],
  width: number,
  y: number,
  bg: Rgb,
  tol: number,
): number {
  let matches = 0;
  for (let x = 0; x < width; x++) {
    const idx = (y * width + x) * 4;
    if (rgbDist(data[idx], data[idx + 1], data[idx + 2], bg.r, bg.g, bg.b) <= tol) {
      matches++;
    }
  }
  return width > 0 ? matches / width : 0;
}

function colBackgroundMatchFraction(
  data: Uint8ClampedArray | number[],
  width: number,
  y0: number,
  y1: number,
  x: number,
  bg: Rgb,
  tol: number,
): number {
  let matches = 0;
  const rows = Math.max(1, y1 - y0);
  for (let y = y0; y < y1; y++) {
    const idx = (y * width + x) * 4;
    if (rgbDist(data[idx], data[idx + 1], data[idx + 2], bg.r, bg.g, bg.b) <= tol) {
      matches++;
    }
  }
  return matches / rows;
}

function rowMeanDiff(
  data: Uint8ClampedArray | number[],
  width: number,
  yA: number,
  yB: number,
): number {
  let sum = 0;
  for (let x = 0; x < width; x++) {
    const a = (yA * width + x) * 4;
    const b = (yB * width + x) * 4;
    sum += rgbDist(data[a], data[a + 1], data[a + 2], data[b], data[b + 1], data[b + 2]);
  }
  return width > 0 ? sum / width : 0;
}

function rowColorStdDev(
  data: Uint8ClampedArray | number[],
  width: number,
  y: number,
): number {
  const mean = sampleRowColor(data, width, y, 0, width);
  let sumSq = 0;
  for (let x = 0; x < width; x++) {
    const idx = (y * width + x) * 4;
    const dr = data[idx] - mean.r;
    const dg = data[idx + 1] - mean.g;
    const db = data[idx + 2] - mean.b;
    sumSq += (dr * dr + dg * dg + db * db) / 3;
  }
  return Math.sqrt(sumSq / Math.max(1, width));
}

/**
 * Pure deterministic pixel-matrix detector. Operates on a downsampled RGBA buffer
 * (e.g. ~180px wide) and maps the detected crop rectangle back to original image coordinates.
 */
export function detectScreenshotCropFromRgba(
  data: Uint8ClampedArray | number[],
  sampleW: number,
  sampleH: number,
  originalWidth: number,
  originalHeight: number,
): ScreenshotCropAnalysis {
  const noCrop: ScreenshotCropAnalysis = {
    cropped: false,
    confidence: 'none',
    sourceKind: 'original',
    cropRect: { x: 0, y: 0, width: originalWidth, height: originalHeight },
    originalWidth,
    originalHeight,
    croppedWidth: originalWidth,
    croppedHeight: originalHeight,
    removedAreaFraction: 0,
    reason: 'Original flyer requires no screenshot cropping.',
  };

  if (
    !data ||
    sampleW < 24 ||
    sampleH < 24 ||
    originalWidth < 64 ||
    originalHeight < 64 ||
    data.length < sampleW * sampleH * 4
  ) {
    return noCrop;
  }

  const aspect = originalHeight / originalWidth;
  const isPhoneTallAspect = aspect >= 1.62;

  const topBg = sampleEdgeBaselineColor(data, sampleW, sampleH, false);
  const bottomBg = sampleEdgeBaselineColor(data, sampleW, sampleH, true);
  const topIsChrome = isNeutralChromeColor(topBg);
  const bottomIsChrome = isNeutralChromeColor(bottomBg);

  // Strategy 1: Phone Screenshot (Instagram/Facebook Feed or Story framed by neutral app chrome)
  if (isPhoneTallAspect && (topIsChrome || bottomIsChrome)) {
    const topMatches: number[] = new Array(sampleH);
    const botMatches: number[] = new Array(sampleH);
    const chromeTol = 26;
    for (let y = 0; y < sampleH; y++) {
      topMatches[y] = topIsChrome ? rowBackgroundMatchFraction(data, sampleW, y, topBg, chromeTol) : 0;
      botMatches[y] = bottomIsChrome ? rowBackgroundMatchFraction(data, sampleW, y, bottomBg, chromeTol) : 0;
    }

    // 1A. Embedded Feed Post / Framed Story Detection:
    // Find the largest contiguous vertical block of "flyer content" rows (rows NOT dominated by chrome).
    // Even if a feed caption or username sits above/below the flyer, those text rows still have >= 62% chrome background,
    // whereas an actual flyer fills the width with artwork/background color different from app chrome.
    const chromeBg = topIsChrome ? topBg : bottomBg;
    const isContentRow = (y: number): boolean => {
      const mTop = topIsChrome ? topMatches[y] : 0;
      const mBot = bottomIsChrome ? botMatches[y] : 0;
      // If a row is < 58% chrome background, it belongs to the flyer canvas
      return Math.max(mTop, mBot) < 0.58;
    };

    // Bridge tiny 1-2px gaps inside a flyer (e.g. a thin white divider line on a light-mode flyer)
    const contentFlags = new Uint8Array(sampleH);
    for (let y = 0; y < sampleH; y++) {
      contentFlags[y] = isContentRow(y) ? 1 : 0;
    }
    const maxGap = Math.max(2, Math.round(sampleH * 0.015));
    for (let y = 1; y < sampleH - 1; y++) {
      if (!contentFlags[y] && contentFlags[y - 1]) {
        let gapEnd = y;
        while (gapEnd < sampleH && !contentFlags[gapEnd] && gapEnd - y <= maxGap) {
          gapEnd++;
        }
        if (gapEnd < sampleH && contentFlags[gapEnd]) {
          for (let g = y; g < gapEnd; g++) contentFlags[g] = 1;
        }
      }
    }

    // Locate largest contiguous content band
    let bestStart = -1;
    let bestEnd = -1;
    let curStart = -1;
    for (let y = 0; y <= sampleH; y++) {
      const active = y < sampleH && contentFlags[y] === 1;
      if (active && curStart === -1) {
        curStart = y;
      } else if (!active && curStart !== -1) {
        if (y - curStart > bestEnd - bestStart) {
          bestStart = curStart;
          bestEnd = y;
        }
        curStart = -1;
      }
    }

    if (bestStart >= 0 && bestEnd - bestStart >= Math.round(sampleH * 0.30)) {
      const topTrimFrac = bestStart / sampleH;
      const botTrimFrac = (sampleH - bestEnd) / sampleH;
      const totalVTrim = topTrimFrac + botTrimFrac;

      // Also check left/right solid chrome margins inside the detected vertical band
      let leftX = 0;
      let rightX = sampleW;
      const leftBg = sampleRowColor(data, sampleW, Math.floor((bestStart + bestEnd) / 2), 0, 2);
      if (isNeutralChromeColor(leftBg)) {
        while (
          leftX < Math.floor(sampleW * 0.2) &&
          colBackgroundMatchFraction(data, sampleW, bestStart, bestEnd, leftX, leftBg, 20) >= 0.94
        ) {
          leftX++;
        }
        while (
          rightX > Math.ceil(sampleW * 0.8) &&
          colBackgroundMatchFraction(data, sampleW, bestStart, bestEnd, rightX - 1, leftBg, 20) >= 0.94
        ) {
          rightX--;
        }
      }

      if (totalVTrim >= 0.04 && rightX - leftX >= sampleW * 0.65) {
        // Verify we have genuine separation at the boundaries (not accidentally clipping a flyer whose own bg matches chrome)
        const hasTopCut = topTrimFrac >= 0.025;
        const hasBotCut = botTrimFrac >= 0.025;
        const topSep = hasTopCut && bestStart > 0 ? rowMeanDiff(data, sampleW, bestStart - 1, bestStart) : 0;
        const botSep = hasBotCut && bestEnd < sampleH ? rowMeanDiff(data, sampleW, bestEnd - 1, bestEnd) : 0;

        // Also check whether a clean top or bottom chrome region existed
        const isFeedLike =
          (chromeBg.r >= 224 && topTrimFrac >= 0.10 && botTrimFrac >= 0.12) ||
          (topTrimFrac >= 0.18 && botTrimFrac >= 0.18 && (bestEnd - bestStart) / sampleH <= 0.64);
        const sourceKind: ScreenshotSourceKind = isFeedLike ? 'feed_screenshot' : 'story_screenshot';

        // Map back to original coordinates, trimming 1px inward only where separation is sharp to eliminate hairline frames
        const insetY = topSep >= 18 ? 1 : 0;
        const insetBot = botSep >= 18 ? 1 : 0;
        const sx = Math.max(0, Math.round((leftX / sampleW) * originalWidth));
        const sy = Math.max(0, Math.round(((bestStart + insetY) / sampleH) * originalHeight));
        const sw = Math.min(originalWidth - sx, Math.round(((rightX - leftX) / sampleW) * originalWidth));
        const sh = Math.min(
          originalHeight - sy,
          Math.round(((bestEnd - bestStart - insetY - insetBot) / sampleH) * originalHeight),
        );

        const areaFrac = 1 - (sw * sh) / (originalWidth * originalHeight);
        if (sw >= originalWidth * 0.6 && sh >= originalHeight * 0.28 && areaFrac >= 0.035 && areaFrac <= 0.72) {
          // High confidence if both cuts or clear chrome separation exist
          const strongBoundary =
            (hasTopCut && topSep >= 16) ||
            (hasBotCut && botSep >= 16) ||
            (hasTopCut && hasBotCut && areaFrac >= 0.10) ||
            (chromeBg.r >= 224 && areaFrac >= 0.08);
          return {
            cropped: true,
            confidence: strongBoundary ? 'high' : 'medium',
            sourceKind,
            cropRect: { x: sx, y: sy, width: sw, height: sh },
            originalWidth,
            originalHeight,
            croppedWidth: sw,
            croppedHeight: sh,
            removedAreaFraction: Math.round(areaFrac * 1000) / 1000,
            reason:
              sourceKind === 'feed_screenshot'
                ? 'Isolated embedded social feed flyer and removed surrounding app chrome.'
                : 'Removed phone status bar, story header/reply controls, and screenshot margins.',
          };
        }
      }
    }

    // 1B. Full-bleed Story Screenshot fallback:
    // Flyer fills the entire phone screen (e.g. dark/photo background), with only thin OS status bar at top
    // and/or dark reply bar at bottom. Scan strictly inward from top (<=14%) and bottom (<=15%) for chrome-dominant rows.
    let topCut = 0;
    const maxTopScan = Math.floor(sampleH * 0.14);
    if (topIsChrome) {
      while (topCut < maxTopScan && topMatches[topCut] >= 0.78) {
        topCut++;
      }
    }
    let botCut = sampleH;
    const minBotScan = Math.ceil(sampleH * 0.85);
    if (bottomIsChrome) {
      while (botCut > minBotScan && botMatches[botCut - 1] >= 0.78) {
        botCut--;
      }
    }

    const trimFrac = (topCut + (sampleH - botCut)) / sampleH;
    if (trimFrac >= 0.04 && botCut - topCut >= sampleH * 0.68) {
      // Ensure we're not trimming a clean dark flyer's own empty black top/bottom padding unless chrome boundary exists
      const topBoundaryOk = topCut === 0 || rowMeanDiff(data, sampleW, Math.max(0, topCut - 1), Math.min(sampleH - 1, topCut)) >= 14;
      const botBoundaryOk = botCut === sampleH || rowMeanDiff(data, sampleW, Math.max(0, botCut - 1), Math.min(sampleH - 1, botCut)) >= 14;
      if (topBoundaryOk || botBoundaryOk) {
        const sy = Math.round((topCut / sampleH) * originalHeight);
        const sh = Math.min(originalHeight - sy, Math.round(((botCut - topCut) / sampleH) * originalHeight));
        const areaFrac = 1 - sh / originalHeight;
        return {
          cropped: true,
          confidence: topBoundaryOk && botBoundaryOk ? 'high' : 'medium',
          sourceKind: 'story_screenshot',
          cropRect: { x: 0, y: sy, width: originalWidth, height: sh },
          originalWidth,
          originalHeight,
          croppedWidth: originalWidth,
          croppedHeight: sh,
          removedAreaFraction: Math.round(areaFrac * 1000) / 1000,
          reason: 'Trimmed phone status bar and bottom story controls.',
        };
      }
    }
  }

  // Strategy 2: Strict Uniform Letterbox Trimming (for ANY orientation: portrait, landscape, or square)
  // Only removes strictly uniform (>98.5% exact color match, stdDev < 3.5) outer letterbox bars
  // that have a sharp color jump into the actual flyer artwork, so clean flyers with solid padding are NEVER damaged.
  const leftBg = sampleRowColor(data, sampleW, Math.floor(sampleH / 2), 0, 1);
  const rightBg = sampleRowColor(data, sampleW, Math.floor(sampleH / 2), sampleW - 1, sampleW);

  let topL = 0;
  let botL = sampleH;
  let leftL = 0;
  let rightL = sampleW;

  const maxTrimV = Math.floor(sampleH * 0.28);
  const maxTrimH = Math.floor(sampleW * 0.28);

  if (isNeutralChromeColor(topBg) && rowColorStdDev(data, sampleW, 0) < 3.5) {
    while (
      topL < maxTrimV &&
      rowBackgroundMatchFraction(data, sampleW, topL, topBg, 8) >= 0.985 &&
      rowColorStdDev(data, sampleW, topL) < 3.5
    ) {
      topL++;
    }
  }
  if (isNeutralChromeColor(bottomBg) && rowColorStdDev(data, sampleW, sampleH - 1) < 3.5) {
    while (
      sampleH - botL < maxTrimV &&
      botL > topL + 10 &&
      rowBackgroundMatchFraction(data, sampleW, botL - 1, bottomBg, 8) >= 0.985 &&
      rowColorStdDev(data, sampleW, botL - 1) < 3.5
    ) {
      botL--;
    }
  }
  if (isNeutralChromeColor(leftBg)) {
    while (
      leftL < maxTrimH &&
      colBackgroundMatchFraction(data, sampleW, topL, botL, leftL, leftBg, 8) >= 0.985
    ) {
      leftL++;
    }
  }
  if (isNeutralChromeColor(rightBg)) {
    while (
      sampleW - rightL < maxTrimH &&
      rightL > leftL + 10 &&
      colBackgroundMatchFraction(data, sampleW, topL, botL, rightL - 1, rightBg, 8) >= 0.985
    ) {
      rightL--;
    }
  }

  // Only apply letterbox trim if the inner edge jumps away from the margin across >= 85% of the span
  // (proving an external framed letterbox rather than centered artwork on a solid-color flyer background).
  // Evaluate horizontal framing first so vertical jump checks use the true flyer width.
  const leftEdgeJumpFrac =
    leftL > 0 && leftL < sampleW
      ? 1 - colBackgroundMatchFraction(data, sampleW, topL, botL, leftL, leftBg, 18)
      : 0;
  const rightEdgeJumpFrac =
    rightL < sampleW && rightL > 0
      ? 1 - colBackgroundMatchFraction(data, sampleW, topL, botL, rightL - 1, rightBg, 18)
      : 0;
  const hTrimOk =
    (leftL >= Math.ceil(sampleW * 0.03) && leftEdgeJumpFrac >= 0.85) ||
    (sampleW - rightL >= Math.ceil(sampleW * 0.03) && rightEdgeJumpFrac >= 0.85);
  if (!hTrimOk) {
    leftL = 0;
    rightL = sampleW;
  }

  const rowSpanJumpFrac = (y: number, bg: Rgb): number => {
    const spanW = Math.max(1, rightL - leftL);
    let diffCnt = 0;
    for (let x = leftL; x < rightL; x++) {
      const idx = (y * sampleW + x) * 4;
      if (rgbDist(data[idx], data[idx + 1], data[idx + 2], bg.r, bg.g, bg.b) > 18) diffCnt++;
    }
    return diffCnt / spanW;
  };
  const topEdgeJumpFrac = topL > 0 && topL < sampleH ? rowSpanJumpFrac(topL, topBg) : 0;
  const botEdgeJumpFrac = botL < sampleH && botL > 0 ? rowSpanJumpFrac(botL - 1, bottomBg) : 0;

  const vTrimOk =
    (topL >= Math.ceil(sampleH * 0.03) && topEdgeJumpFrac >= 0.85 && rowMeanDiff(data, sampleW, topL - 1, topL) >= 24) ||
    (sampleH - botL >= Math.ceil(sampleH * 0.03) && botEdgeJumpFrac >= 0.85 && rowMeanDiff(data, sampleW, botL - 1, botL) >= 24);
  if (!vTrimOk) {
    topL = 0;
    botL = sampleH;
  }

  const sx = Math.round((leftL / sampleW) * originalWidth);
  const sy = Math.round((topL / sampleH) * originalHeight);
  const sw = Math.min(originalWidth - sx, Math.round(((rightL - leftL) / sampleW) * originalWidth));
  const sh = Math.min(originalHeight - sy, Math.round(((botL - topL) / sampleH) * originalHeight));
  const areaFrac = 1 - (sw * sh) / (originalWidth * originalHeight);

  if (areaFrac >= 0.04 && sw >= originalWidth * 0.55 && sh >= originalHeight * 0.45) {
    return {
      cropped: true,
      confidence: 'high',
      sourceKind: 'letterboxed',
      cropRect: { x: sx, y: sy, width: sw, height: sh },
      originalWidth,
      originalHeight,
      croppedWidth: sw,
      croppedHeight: sh,
      removedAreaFraction: Math.round(areaFrac * 1000) / 1000,
      reason: 'Removed empty uniform letterbox margins around the flyer.',
    };
  }

  return noCrop;
}
