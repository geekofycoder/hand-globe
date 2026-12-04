import { BONES, SIDE_COLOUR, prepare } from '../common/draw.ts';
import type { Sides } from '../common/identity.ts';
import type { GestureFrame, GlobeState } from './gestures.ts';

const ACCENT = '#46c2b4';

export interface HudView {
  hands: Sides;
  frame: GestureFrame;
  state: GlobeState;
  viewAspect: number;
}

/**
 * What is drawn over the globe: the outlines of the hands, a ring where each pinch is, and a line between the two
 * pinches while the gesture is armed. It sits above the globe, so the globe never hides the hands. Every line has a dark
 * edge under it, so it reads on a white page as well as a dark one. `under` draws first, beneath all of that.
 */
export function drawHud(canvas: HTMLCanvasElement, v: HudView, under?: (ctx: CanvasRenderingContext2D, k: number) => void): void {
  const c = prepare(canvas);
  if (!c) return;
  const { ctx, k } = c;
  // Whatever goes under the hands (the picked country) is drawn first.
  under?.(ctx, k);
  ctx.lineCap = 'round';
  for (const side of ['L', 'R'] as const) {
    const hand = v.hands[side];
    if (!hand) continue;
    const at = (i: number): [number, number] => [(1 - hand.lm[i * 3]) * v.viewAspect * k, hand.lm[i * 3 + 1] * k];
    ctx.beginPath();
    for (const [from, to] of BONES) {
      const [fx, fy] = at(from);
      const [tx, ty] = at(to);
      ctx.moveTo(fx, fy);
      ctx.lineTo(tx, ty);
    }
    ctx.lineWidth = Math.max(4, 0.0075 * k);
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.stroke();
    ctx.lineWidth = Math.max(2, 0.0035 * k);
    ctx.strokeStyle = SIDE_COLOUR[side];
    ctx.stroke();
  }
  for (const hand of [v.frame.a, v.frame.b]) {
    if (!hand.tracked || !hand.pinched) continue;
    ctx.beginPath();
    ctx.arc(hand.pos.x * k, hand.pos.y * k, 0.026 * k, 0, Math.PI * 2);
    ctx.lineWidth = Math.max(4, 0.0065 * k);
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.stroke();
    ctx.lineWidth = Math.max(2, 0.0032 * k);
    ctx.strokeStyle = hand.held ? ACCENT : '#ffffff';
    ctx.stroke();
  }
  if (v.state.mode === 'armed') {
    const { a, b } = v.frame;
    ctx.beginPath();
    ctx.moveTo(a.pos.x * k, a.pos.y * k);
    ctx.lineTo(b.pos.x * k, b.pos.y * k);
    ctx.setLineDash([0.012 * k, 0.012 * k]);
    ctx.lineWidth = Math.max(4, 0.0065 * k);
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.stroke();
    ctx.lineWidth = Math.max(2, 0.0035 * k);
    ctx.strokeStyle = ACCENT;
    ctx.stroke();
    ctx.setLineDash([]);
  }
}
