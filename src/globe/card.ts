import type { FactCard } from './facts.ts';

// The card that says what is known about the picked country. It is made twice from the same text: as a panel on the page
// (readable, selectable, announced to screen readers) and, for the video that other people see, drawn onto a canvas.

const SVG_NS = 'http://www.w3.org/2000/svg';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export interface CardPanel {
  element: HTMLElement;
  show(card: FactCard): void;
  hide(): void;
  readonly shown: boolean;
  /** Puts the panel beside a globe of this middle and radius (pixels) inside a window of this size, on the side with more room. */
  place(globe: { x: number; y: number; r: number }, window: { w: number; h: number }): void;
}

/** Built with the DOM's own calls and no HTML strings, so it is safe on pages that require Trusted Types. */
export function createCardPanel(onClose: () => void): CardPanel {
  const root = el('aside', 'gl-fact');
  root.setAttribute('aria-label', 'About this country');
  root.hidden = true;
  const title = el('h2');
  const place = el('p', 'gl-fact-place');
  const close = el('button', 'gl-fact-close');
  close.type = 'button';
  close.setAttribute('aria-label', 'Close');
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('width', '14');
  svg.setAttribute('height', '14');
  svg.setAttribute('aria-hidden', 'true');
  const stroke = document.createElementNS(SVG_NS, 'path');
  stroke.setAttribute('d', 'M3.5 3.5l9 9m0-9l-9 9');
  stroke.setAttribute('fill', 'none');
  stroke.setAttribute('stroke', 'currentColor');
  stroke.setAttribute('stroke-width', '1.8');
  stroke.setAttribute('stroke-linecap', 'round');
  svg.append(stroke);
  close.append(svg);
  close.addEventListener('click', onClose);
  const list = el('dl');
  const text = el('p', 'gl-fact-text');
  const source = el('p', 'gl-fact-source');
  root.append(title, place, close, list, text, source);

  let shown = false;
  let side: 'right' | 'left' = 'right';

  return {
    element: root,
    get shown() {
      return shown;
    },
    show(card) {
      title.textContent = card.title;
      place.textContent = card.place;
      list.replaceChildren(...card.stats.flatMap((s) => [el('dt', undefined, s.label), el('dd', undefined, s.value)]));
      text.textContent = card.text;
      source.textContent = card.source;
      root.hidden = false;
      shown = true;
      // The entrance starts one frame after the card is on the page, so it has somewhere to come from.
      root.dataset.open = 'false';
      requestAnimationFrame(() => (root.dataset.open = 'true'));
    },
    hide() {
      shown = false;
      root.hidden = true;
      root.dataset.open = 'false';
    },
    place(globe, win) {
      if (!shown) return;
      const gap = 18;
      const w = root.offsetWidth || 300;
      const h = root.offsetHeight || 260;
      const roomRight = win.w - (globe.x + globe.r) - gap;
      const roomLeft = globe.x - globe.r - gap;
      side = roomRight >= w || roomRight >= roomLeft ? 'right' : 'left';
      let x = side === 'right' ? globe.x + globe.r + gap : globe.x - globe.r - gap - w;
      // With no room beside the globe, the card overlaps its edge rather than leaving the window.
      x = Math.max(16, Math.min(win.w - w - 16, x));
      const y = Math.max(16, Math.min(win.h - h - 16, globe.y - h / 2));
      root.style.left = `${Math.round(x)}px`;
      root.style.top = `${Math.round(y)}px`;
      root.dataset.side = side;
    },
  };
}

// ------------------------------------------------------------------ the card in the video

type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

function wrap(ctx: Ctx2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

function roundRect(ctx: Ctx2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** The size the card takes when drawn at this scale (1 is 300 px wide), without drawing it. */
export function measureCardOnCanvas(ctx: Ctx2D, card: FactCard, scale: number): { w: number; h: number } {
  return layout(ctx, card, scale).size;
}

interface Laid {
  size: { w: number; h: number };
  textLines: string[];
  sourceLines: string[];
  pad: number;
  w: number;
}

function layout(ctx: Ctx2D, card: FactCard, scale: number): Laid {
  const w = 300 * scale;
  const pad = 16 * scale;
  ctx.font = `400 ${13 * scale}px ${FONT}`;
  const textLines = wrap(ctx, card.text, w - 2 * pad);
  ctx.font = `400 ${11 * scale}px ${FONT}`;
  const sourceLines = wrap(ctx, card.source, w - 2 * pad);
  const h = pad + 23 * scale + 17 * scale + 14 * scale + card.stats.length * 22 * scale + 12 * scale + textLines.length * 19.5 * scale + 10 * scale + sourceLines.length * 14 * scale + pad - 4 * scale;
  return { size: { w, h }, textLines, sourceLines, pad, w };
}

/** Draws the card with its top-left corner at (x, y). `scale` is 1 for a 300 px wide card. */
export function drawCardOnCanvas(ctx: Ctx2D, card: FactCard, x: number, y: number, scale: number): void {
  const L = layout(ctx, card, scale);
  const { w, h } = L.size;
  const pad = L.pad;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.34)';
  ctx.shadowBlur = 28 * scale;
  ctx.shadowOffsetY = 8 * scale;
  roundRect(ctx, x, y, w, h, 12 * scale);
  ctx.fillStyle = 'rgba(14,18,22,0.96)';
  ctx.fill();
  ctx.restore();
  roundRect(ctx, x + 0.5, y + 0.5, w - 1, h - 1, 12 * scale);
  ctx.lineWidth = Math.max(1, scale);
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.stroke();

  ctx.textBaseline = 'alphabetic';
  let cy = y + pad + 17 * scale;
  ctx.font = `650 ${19 * scale}px ${FONT}`;
  ctx.fillStyle = '#ffffff';
  ctx.fillText(card.title, x + pad, cy, w - 2 * pad);
  cy += 19 * scale;
  ctx.font = `400 ${12.5 * scale}px ${FONT}`;
  ctx.fillStyle = 'rgba(255,255,255,0.74)';
  ctx.fillText(card.place, x + pad, cy, w - 2 * pad);
  cy += 14 * scale;
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(x + pad, cy, w - 2 * pad, Math.max(1, scale));
  cy += 8 * scale;
  for (const s of card.stats) {
    cy += 22 * scale;
    ctx.font = `400 ${12.5 * scale}px ${FONT}`;
    ctx.fillStyle = 'rgba(255,255,255,0.74)';
    ctx.textAlign = 'left';
    ctx.fillText(s.label, x + pad, cy - 6 * scale);
    ctx.font = `600 ${13 * scale}px ${FONT}`;
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'right';
    ctx.fillText(s.value, x + w - pad, cy - 6 * scale);
  }
  ctx.textAlign = 'left';
  cy += 4 * scale;
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(x + pad, cy, w - 2 * pad, Math.max(1, scale));
  cy += 8 * scale;
  ctx.font = `400 ${13 * scale}px ${FONT}`;
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  for (const line of L.textLines) {
    cy += 19.5 * scale;
    ctx.fillText(line, x + pad, cy - 5 * scale);
  }
  cy += 6 * scale;
  ctx.font = `400 ${11 * scale}px ${FONT}`;
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  for (const line of L.sourceLines) {
    cy += 14 * scale;
    ctx.fillText(line, x + pad, cy - 3 * scale);
  }
}
