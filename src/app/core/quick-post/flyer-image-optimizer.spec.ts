import { describe, it, expect } from 'vitest';
import {
  classifyFlyerOrientation,
  computeDetailDimensions,
  computeSquareContainLayout,
  sampleEdgeGradientColors,
  analyzeEdgeBackdropStyle,
  QUICK_POST_MAX_DIMENSION,
  QUICK_POST_CARD_THUMB_SIZE,
} from './flyer-image-optimizer';

describe('Quick Post deterministic flyer image optimizer', () => {
  it('classifies portrait, landscape, and square uploads using VAMO 15% aspect tolerance', () => {
    // Portrait flyers (9:16 story, 4:5 Instagram, A4 poster)
    expect(classifyFlyerOrientation(1080, 1920)).toBe('portrait');
    expect(classifyFlyerOrientation(960, 1200)).toBe('portrait');
    expect(classifyFlyerOrientation(720, 1074)).toBe('portrait');

    // Landscape flyers (16:9, 3:2, 4:3, banner)
    expect(classifyFlyerOrientation(1920, 1080)).toBe('landscape');
    expect(classifyFlyerOrientation(1200, 800)).toBe('landscape');
    expect(classifyFlyerOrientation(1200, 900)).toBe('landscape');

    // Square and near-square (within 15% tolerance)
    expect(classifyFlyerOrientation(1200, 1200)).toBe('square');
    expect(classifyFlyerOrientation(1000, 1080)).toBe('square');
    expect(classifyFlyerOrientation(1080, 1000)).toBe('square');
  });

  it('computes detail hero dimensions preserving native aspect ratio without upscaling or stretching', () => {
    // Large portrait scales down cleanly to 1200px longest edge
    expect(computeDetailDimensions(1500, 2400)).toEqual({ width: 750, height: 1200 });
    // Large landscape scales down cleanly to 1200px longest edge
    expect(computeDetailDimensions(2400, 1600)).toEqual({ width: 1200, height: 800 });
    // Small flyer is never upscaled
    expect(computeDetailDimensions(600, 900)).toEqual({ width: 600, height: 900 });
    // Square capped at 1200x1200
    expect(computeDetailDimensions(2000, 2000)).toEqual({ width: 1200, height: 1200 });
  });

  it('fits portrait flyers into 1:1 square cards with centered contain layout, ambient backdrop, and zero cutoff', () => {
    const layout = computeSquareContainLayout(1080, 1920, QUICK_POST_MAX_DIMENSION);
    expect(layout.canvasSize).toBe(1200);
    expect(layout.drawHeight).toBe(1200);
    expect(layout.drawWidth).toBe(675);
    expect(layout.drawX).toBe(262);
    expect(layout.drawY).toBe(0);
    expect(layout.needsBackdrop).toBe(true);
    // Aspect ratio preserved (no stretching)
    expect(Math.abs(layout.drawWidth / layout.drawHeight - 1080 / 1920)).toBeLessThan(0.002);
    // Entire image fits inside canvas (no cutoff)
    expect(layout.drawX).toBeGreaterThanOrEqual(0);
    expect(layout.drawX + layout.drawWidth).toBeLessThanOrEqual(layout.canvasSize);
  });

  it('fits landscape flyers into 1:1 square cards without stretching, cropping, or upscaling', () => {
    const layout = computeSquareContainLayout(1200, 800, QUICK_POST_MAX_DIMENSION);
    expect(layout.canvasSize).toBe(1200);
    expect(layout.drawWidth).toBe(1200);
    expect(layout.drawHeight).toBe(800);
    expect(layout.drawX).toBe(0);
    expect(layout.drawY).toBe(200);
    expect(layout.needsBackdrop).toBe(true);

    // Small landscape flyer (720x540) never upscales above 720
    const small = computeSquareContainLayout(720, 540, QUICK_POST_MAX_DIMENSION);
    expect(small.canvasSize).toBe(720);
    expect(small.drawWidth).toBe(720);
    expect(small.drawHeight).toBe(540);
    expect(small.drawY).toBe(90);

    // Thumbnail target matches VAMO web 480w card size
    const thumb = computeSquareContainLayout(1200, 800, QUICK_POST_CARD_THUMB_SIZE);
    expect(thumb.canvasSize).toBe(480);
    expect(thumb.drawWidth).toBe(480);
    expect(thumb.drawHeight).toBe(320);
  });

  it('renders square and nearly-square flyers edge-to-edge without adding unnecessary backdrop bars', () => {
    const exact = computeSquareContainLayout(1500, 1500, QUICK_POST_MAX_DIMENSION);
    expect(exact).toEqual({
      canvasSize: 1200,
      drawX: 0,
      drawY: 0,
      drawWidth: 1200,
      drawHeight: 1200,
      needsBackdrop: false,
      coverCropFraction: 0,
    });

    const nearlySquare = computeSquareContainLayout(1000, 990, QUICK_POST_MAX_DIMENSION);
    expect(nearlySquare.needsBackdrop).toBe(false);
    expect(nearlySquare.canvasSize).toBe(1000);
  });

  it('samples deterministic darkened edge colors for ambient backdrop fallback', () => {
    // 4x4 red-tinted image
    const pixels = new Uint8ClampedArray(4 * 4 * 4);
    for (let i = 0; i < 16; i++) {
      pixels[i * 4] = 200;
      pixels[i * 4 + 1] = 100;
      pixels[i * 4 + 2] = 50;
      pixels[i * 4 + 3] = 255;
    }
    const colors = sampleEdgeGradientColors(pixels, 4, 4);
    expect(colors.start).toBe('rgb(136, 68, 34)');
    expect(colors.end).toBe('rgb(136, 68, 34)');
  });

  it('selects seamless edge_bleed for uniform/gradient flyer edges and mirrored_soft for photographic edges', () => {
    // 16x24 solid navy flyer -> edge_bleed
    const solid = new Uint8ClampedArray(16 * 24 * 4);
    for (let i = 0; i < 16 * 24; i++) {
      solid[i * 4] = 18;
      solid[i * 4 + 1] = 28;
      solid[i * 4 + 2] = 56;
      solid[i * 4 + 3] = 255;
    }
    expect(analyzeEdgeBackdropStyle(solid, 16, 24).style).toBe('edge_bleed');

    // 16x24 high-contrast checkerboard photo edge -> mirrored_soft
    const noisy = new Uint8ClampedArray(16 * 24 * 4);
    for (let y = 0; y < 24; y++) {
      for (let x = 0; x < 16; x++) {
        const idx = (y * 16 + x) * 4;
        const bright = (x + y) % 2 === 0 ? 240 : 15;
        noisy[idx] = bright;
        noisy[idx + 1] = bright;
        noisy[idx + 2] = bright;
        noisy[idx + 3] = 255;
      }
    }
    expect(analyzeEdgeBackdropStyle(noisy, 16, 24).style).toBe('mirrored_soft');
  });

  it('supports forcing exact 1200x1200 square target for VAMO cards', () => {
    const forced = computeSquareContainLayout(720, 900, QUICK_POST_MAX_DIMENSION, true);
    expect(forced.canvasSize).toBe(1200);
    expect(forced.drawHeight).toBe(1200);
    expect(forced.drawWidth).toBe(960);
    expect(forced.drawX).toBe(120);
  });
});
