// Fonts for drawing a sheet. Excel's fonts (Calibri, Aptos) are often not installed where the browser runs: on a Mac they come
// with Office but are private to it. When a font is missing, a common one is used instead and its letters are narrowed so its
// digits are as wide as the real font's. Excel sizes columns by digit width, so numbers then fit their cells as they do in Excel.

export type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

const FALLBACK = '"Helvetica Neue", Arial, "Segoe UI", system-ui, sans-serif';

/** Digit width as a share of the font size in pixels, for fonts whose metrics are known. */
const DIGIT_RATIO: Record<string, number> = { calibri: 0.507, 'calibri light': 0.507, aptos: 0.53, 'aptos narrow': 0.48, arial: 0.556, 'segoe ui': 0.552, verdana: 0.636, tahoma: 0.546, 'times new roman': 0.5, cambria: 0.556, georgia: 0.62 };

const available = new Map<string, boolean>();
const squeeze = new Map<string, number>();
let probe: OffscreenCanvasRenderingContext2D | null = null;

function probeCtx(): OffscreenCanvasRenderingContext2D {
  if (!probe) probe = new OffscreenCanvas(8, 8).getContext('2d')!;
  return probe;
}

/** Whether the browser has this font, by comparing a test string's width against two different generic fonts. */
export function hasFont(name: string): boolean {
  const k = name.toLowerCase();
  const known = available.get(k);
  if (known !== undefined) return known;
  const ctx = probeCtx();
  const sample = 'mmmmmmmmmmlli1WQ0123456789';
  let found = false;
  for (const generic of ['monospace', 'serif']) {
    ctx.font = `40px ${generic}`;
    const base = ctx.measureText(sample).width;
    ctx.font = `40px "${name.replace(/"/g, '')}", ${generic}`;
    if (Math.abs(ctx.measureText(sample).width - base) > 0.5) found = true;
  }
  available.set(k, found);
  return found;
}

/**
 * The CSS font for a cell or label, and how much to narrow the text (1 when the real font is there).
 * `px` is the size in drawing pixels.
 */
export function fontFor(name: string, px: number, bold: boolean, italic: boolean): { font: string; scaleX: number } {
  const clean = name.replace(/"/g, '');
  const real = hasFont(clean);
  const font = `${italic ? 'italic ' : ''}${bold ? 'bold ' : ''}${px.toFixed(2)}px ${real ? `"${clean}", ` : ''}${FALLBACK}`;
  if (real) return { font, scaleX: 1 };
  const k = clean.toLowerCase();
  let s = squeeze.get(k);
  if (s === undefined) {
    const ctx = probeCtx();
    ctx.font = `100px ${FALLBACK}`;
    const digit = ctx.measureText('0123456789').width / 10;
    const want = (DIGIT_RATIO[k] ?? 0.53) * 100;
    s = Math.max(0.78, Math.min(1.05, want / digit));
    squeeze.set(k, s);
  }
  return { font, scaleX: s };
}

/** Draws text narrowed by scaleX, anchored at x by the current textAlign. */
export function fillTextScaled(ctx: Ctx, text: string, x: number, y: number, scaleX: number): void {
  if (scaleX === 1) {
    ctx.fillText(text, x, y);
    return;
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scaleX, 1);
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

export function measureScaled(ctx: Ctx, text: string, scaleX: number): number {
  return ctx.measureText(text).width * scaleX;
}
