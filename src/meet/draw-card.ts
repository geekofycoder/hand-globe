import { drawCardOnCanvas, measureCardOnCanvas } from '../globe/card.ts';
import type { FactCard } from '../globe/facts.ts';

/**
 * Draws the card about a country beside the globe, on the side with more room, clear of the globe and inside the picture.
 * Every number is in pixels of the video frame.
 */
export function prepareCardCanvas(ctx: OffscreenCanvasRenderingContext2D, card: FactCard, cx: number, cy: number, r: number, width: number, height: number): void {
  const scale = height / 720;
  const size = measureCardOnCanvas(ctx, card, scale);
  const gap = 18 * scale;
  const right = width - (cx + r) - gap;
  const left = cx - r - gap;
  let x = right >= size.w || right >= left ? cx + r + gap : cx - r - gap - size.w;
  x = Math.max(16 * scale, Math.min(width - size.w - 16 * scale, x));
  const y = Math.max(16 * scale, Math.min(height - size.h - 16 * scale, cy - size.h / 2));
  drawCardOnCanvas(ctx, card, x, y, scale);
}
