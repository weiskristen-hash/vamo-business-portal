import { describe, it, expect } from 'vitest';
import { detectScreenshotCropFromRgba } from './flyer-screenshot-cropper';

function makeRgbaBuffer(w: number, h: number, r: number, g: number, b: number): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    buf[i * 4] = r;
    buf[i * 4 + 1] = g;
    buf[i * 4 + 2] = b;
    buf[i * 4 + 3] = 255;
  }
  return buf;
}

function fillRect(
  buf: Uint8ClampedArray,
  w: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  r: number,
  g: number,
  b: number,
): void {
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const idx = (y * w + x) * 4;
      buf[idx] = r;
      buf[idx + 1] = g;
      buf[idx + 2] = b;
      buf[idx + 3] = 255;
    }
  }
}

describe('detectScreenshotCropFromRgba (deterministic screenshot auto-cropper)', () => {
  it('isolates an Instagram Story flyer from a 1080x2400 Android phone screenshot', () => {
    const sw = 108;
    const sh = 240;
    // Black phone chrome background (#08080a)
    const buf = makeRgbaBuffer(sw, sh, 8, 8, 10);
    // Phone status bar icons (small white clock & battery at top)
    fillRect(buf, sw, 6, 4, 16, 8, 240, 240, 240);
    fillRect(buf, sw, 90, 4, 102, 8, 240, 240, 240);
    // IG story progress bar + @username
    fillRect(buf, sw, 4, 12, 104, 13, 210, 210, 210);
    fillRect(buf, sw, 10, 16, 45, 22, 235, 235, 235);
    // Actual warm-colored flyer in the middle (y: 36..204)
    fillRect(buf, sw, 0, 36, sw, 204, 230, 145, 55);
    fillRect(buf, sw, 12, 60, 96, 170, 25, 48, 92);
    // Bottom "Send message" pill outline + heart icon
    fillRect(buf, sw, 8, 218, 78, 226, 80, 80, 85);
    fillRect(buf, sw, 84, 219, 92, 225, 240, 60, 100);

    const res = detectScreenshotCropFromRgba(buf, sw, sh, 1080, 2400);
    expect(res.cropped).toBe(true);
    expect(res.sourceKind).toBe('story_screenshot');
    expect(res.confidence).toBe('high');
    expect(res.cropRect.y).toBeGreaterThanOrEqual(350);
    expect(res.cropRect.y).toBeLessThanOrEqual(390);
    expect(res.cropRect.y + res.cropRect.height).toBeGreaterThanOrEqual(2010);
    expect(res.cropRect.y + res.cropRect.height).toBeLessThanOrEqual(2050);
    expect(res.croppedWidth).toBe(1080);
  });

  it('isolates an embedded Facebook Feed flyer from a white-mode iPhone screenshot', () => {
    const sw = 117;
    const sh = 253;
    // White Facebook app chrome (#ffffff)
    const buf = makeRgbaBuffer(sw, sh, 255, 255, 255);
    // Top blue header text + username + caption lines
    fillRect(buf, sw, 8, 12, 40, 18, 24, 119, 242);
    fillRect(buf, sw, 12, 32, 65, 38, 30, 30, 30);
    fillRect(buf, sw, 12, 44, 88, 48, 60, 60, 60);
    // Embedded colorful square/portrait flyer (y: 62..192)
    fillRect(buf, sw, 0, 62, sw, 192, 22, 95, 115);
    fillRect(buf, sw, 16, 84, 100, 168, 245, 200, 75);
    // Bottom like/comment/share bar & tab bar
    fillRect(buf, sw, 12, 202, 34, 206, 110, 110, 110);
    fillRect(buf, sw, 48, 202, 74, 206, 110, 110, 110);

    const res = detectScreenshotCropFromRgba(buf, sw, sh, 1170, 2530);
    expect(res.cropped).toBe(true);
    expect(res.sourceKind).toBe('feed_screenshot');
    expect(res.confidence).toBe('high');
    expect(res.cropRect.y).toBeGreaterThanOrEqual(610);
    expect(res.cropRect.y).toBeLessThanOrEqual(640);
    expect(res.cropRect.y + res.cropRect.height).toBeGreaterThanOrEqual(1900);
    expect(res.cropRect.y + res.cropRect.height).toBeLessThanOrEqual(1930);
  });

  it('leaves clean original 4:5 flyers completely untouched (zero false-positive cropping)', () => {
    const sw = 108;
    const sh = 135;
    // Clean dark nightclub flyer (black background with centered title and footer text)
    const buf = makeRgbaBuffer(sw, sh, 12, 12, 16);
    fillRect(buf, sw, 20, 14, 88, 26, 250, 60, 160); // top headline
    fillRect(buf, sw, 15, 35, 93, 102, 40, 120, 210); // center artwork
    fillRect(buf, sw, 24, 116, 84, 124, 240, 240, 240); // bottom venue text

    const res = detectScreenshotCropFromRgba(buf, sw, sh, 1080, 1350);
    expect(res.cropped).toBe(false);
    expect(res.sourceKind).toBe('original');
    expect(res.cropRect).toEqual({ x: 0, y: 0, width: 1080, height: 1350 });
  });

  it('removes uniform letterbox margins around a framed flyer without clipping content', () => {
    const sw = 120;
    const sh = 120;
    // Pure white outer margins around a dark-teal flyer
    const buf = makeRgbaBuffer(sw, sh, 255, 255, 255);
    fillRect(buf, sw, 18, 12, 102, 108, 18, 65, 82);

    const res = detectScreenshotCropFromRgba(buf, sw, sh, 1200, 1200);
    expect(res.cropped).toBe(true);
    expect(res.sourceKind).toBe('letterboxed');
    expect(res.cropRect.x).toBeGreaterThanOrEqual(170);
    expect(res.cropRect.x).toBeLessThanOrEqual(190);
    expect(res.cropRect.y).toBeGreaterThanOrEqual(110);
    expect(res.cropRect.y).toBeLessThanOrEqual(130);
  });
});
