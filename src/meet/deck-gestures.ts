// What the hands do to the dashboard card in Meet. No camera, drawing or DOM in here: it is fed the same hand frames as the
// globe's gestures (from a HandRig) and the card as it is now, and says what to do to the card. Erasable TypeScript only, so
// the offline checks run it under plain `node`.
//
//   card hidden:   pinch with both hands and bring them together -> armed;  pull them apart -> the card opens between them,
//                  at the size it had last. Two hands do nothing else.
//   card showing:  two fingers (index and middle) up on one hand, the other hand not pinching -> move: the card follows that
//                  hand, as far as the hand goes
//                  one hand with the middle, ring and little fingers curled -> resize: spreading the thumb and index finger
//                  apart makes it bigger, bringing them together smaller; it stays where it is
//                  anything else -> it stays as it was left
//
// Changing sheet is the panel's job for now (‹ ›). Positions are the gestures' own: picture heights, x mirrored like the
// person's own preview, so the card sits between the hands in what the person sees.

import type { Vec2 } from '../common/geometry.ts';
import { clamp } from '../common/geometry.ts';
import type { GestureFrame } from '../globe/gestures.ts';
import { TUNING } from '../globe/gestures.ts';

/** First guesses, not tried on real hands. */
export const DECK_TUNING = {
  /** The card's height, as a share of the picture's height. */
  sizeMin: 0.3,
  sizeMax: 0.96,
  /** The card moves this far for each unit the two-finger hand moves. */
  moveGain: 1,
  /** Resizing: the card's height changes by this share of the picture for each palm length the thumb and index move apart. */
  sizePerGap: 0.6,
  /** A change of gap smaller than this (palm lengths) is the tracker's jitter, not a resize. */
  gapDeadband: 0.04,
  /** The resize shape has to hold this long to count, and may flicker this long without ending (seconds). */
  foldDwellS: 0.2,
  foldGraceS: 0.25,
  /** How quickly the measured gap follows the hand, as a time constant in seconds (it is noisy). */
  gapTau: 0.08,
};

export type DeckMode = 'off' | 'idle' | 'armed' | 'still' | 'move' | 'resize';

/** The card as it is now. `ready` is false while no file is open: then the hands do nothing to it. */
export interface DeckCard {
  ready: boolean;
  visible: boolean;
  center: Vec2;
  size: number;
}

export interface DeckHands {
  mode: DeckMode;
  /** Open the card here, this tall. */
  open?: { center: Vec2; size: number };
  /** Move the card's middle here. */
  center?: Vec2;
  /** Make the card this tall. */
  size?: number;
  /** The hand that is moving or resizing the card. */
  hand?: 'a' | 'b';
  events: string[];
}

type SideKey = 'a' | 'b';

export class DeckGestures {
  private mode: DeckMode = 'idle';
  private lastT: number | null = null;
  private armLost = 0;
  private lastPalm = TUNING.palmDefault;
  private twoFor = { a: 0, b: 0 };
  private twoGap = { a: 0, b: 0 };
  private foldFor = { a: 0, b: 0 };
  private foldGap = { a: 0, b: 0 };
  /** The thumb-to-index gap, smoothed, per hand. */
  private gapS = { a: 0, b: 0 };
  /** Moving: which hand, where it was when it took hold, and where the card was then. */
  private grab: { hand: SideKey; from: Vec2; center: Vec2 } | null = null;
  /** Resizing: which hand, its gap when it took hold, and the card's size then. */
  private squeeze: { hand: SideKey; gap: number; size: number } | null = null;

  reset(): void {
    this.mode = 'idle';
    this.armLost = 0;
    this.twoFor = { a: 0, b: 0 };
    this.twoGap = { a: 0, b: 0 };
    this.foldFor = { a: 0, b: 0 };
    this.foldGap = { a: 0, b: 0 };
    this.grab = null;
    this.squeeze = null;
  }

  private twoOk(side: SideKey): boolean {
    return this.twoFor[side] >= TUNING.twoFingerDwellS && this.twoGap[side] <= TUNING.twoFingerGraceS;
  }

  private foldOk(side: SideKey): boolean {
    return this.foldFor[side] >= DECK_TUNING.foldDwellS && this.foldGap[side] <= DECK_TUNING.foldGraceS;
  }

  update(f: GestureFrame, card: DeckCard): DeckHands {
    const events: string[] = [];
    const dt = this.lastT === null ? 0 : clamp((f.t - this.lastT) / 1000, 0, 0.25);
    this.lastT = f.t;
    if (!card.ready) {
      if (this.mode !== 'off') this.reset();
      this.mode = 'off';
      return { mode: 'off', events };
    }
    if (this.mode === 'off') this.mode = 'idle';

    const palms = [f.a, f.b].filter((h) => h.tracked && h.palm > 0.02).map((h) => h.palm);
    if (palms.length) this.lastPalm = palms.reduce((x, y) => x + y, 0) / palms.length;
    const palm = this.lastPalm;

    const k = 1 - Math.exp(-dt / DECK_TUNING.gapTau);
    for (const side of ['a', 'b'] as const) {
      const h = f[side];
      if (h.tracked && h.two && !h.held) {
        this.twoFor[side] += dt;
        this.twoGap[side] = 0;
      } else {
        this.twoGap[side] += dt;
        if (this.twoGap[side] > TUNING.twoFingerGraceS) this.twoFor[side] = 0;
      }
      if (h.tracked && h.folded) {
        const first = this.foldFor[side] === 0;
        this.foldFor[side] += dt;
        this.foldGap[side] = 0;
        const g = h.gap ?? 0;
        this.gapS[side] = first ? g : this.gapS[side] + (g - this.gapS[side]) * k;
      } else {
        this.foldGap[side] += dt;
        if (this.foldGap[side] > DECK_TUNING.foldGraceS) this.foldFor[side] = 0;
      }
    }

    const both = f.a.held && f.b.held;
    const grabbing = both && f.a.pinched && f.b.pinched;
    const xs = f.xScale ?? 1;
    const reach = Math.hypot((f.a.pos.x - f.b.pos.x) * xs, f.a.pos.y - f.b.pos.y);
    const between: Vec2 = { x: (f.a.pos.x + f.b.pos.x) / 2, y: (f.a.pos.y + f.b.pos.y) / 2 };

    // ---- the card is hidden: the opening gesture, as for the globe
    if (!card.visible) {
      if (this.mode !== 'idle' && this.mode !== 'armed') {
        // it was put away (from the panel): start again
        this.grab = null;
        this.squeeze = null;
        this.mode = 'idle';
      }
      if (this.mode === 'idle') {
        if (both && reach < TUNING.armPalms * palm) {
          this.mode = 'armed';
          this.armLost = 0;
          events.push('armed');
        }
      } else if (!both) {
        this.armLost += dt;
        if (this.armLost > TUNING.armGraceS) {
          this.mode = 'idle';
          events.push('disarmed');
        }
      } else {
        this.armLost = 0;
        if (grabbing && reach > TUNING.openPalms * palm) {
          this.mode = 'still';
          events.push('open');
          return { mode: this.mode, open: { center: between, size: card.size }, events };
        }
      }
      return { mode: this.mode, events };
    }

    // ---- the card is showing. Both hands pinched does nothing (two hands only open it).
    if (both) {
      if (this.mode === 'move' || this.mode === 'resize') events.push('still');
      this.mode = 'still';
      this.grab = null;
      this.squeeze = null;
      return { mode: this.mode, events };
    }
    const mover: SideKey | null = this.twoOk('a') && !f.b.pinched ? 'a' : this.twoOk('b') && !f.a.pinched ? 'b' : null;
    // the resize hand: one hand only in the folded shape (with both folded, it is not clear which one means it)
    const foldA = this.foldOk('a');
    const foldB = this.foldOk('b');
    const sizer: SideKey | null = foldA && !foldB ? 'a' : foldB && !foldA ? 'b' : null;

    // carry on with what is under way, else start what the hands show; a move wins over a resize when both are shown
    let next: 'move' | 'resize' | null = null;
    if (this.mode === 'resize' && this.squeeze && sizer === this.squeeze.hand) next = 'resize';
    else if (this.mode === 'move' && this.grab && mover === this.grab.hand) next = 'move';
    else if (mover) next = 'move';
    else if (sizer) next = 'resize';

    if (next === 'move' && mover && f[mover].tracked) {
      if (this.mode !== 'move' || !this.grab || this.grab.hand !== mover) {
        this.grab = { hand: mover, from: { ...f[mover].pos }, center: { ...card.center } };
        events.push('move');
      }
      this.mode = 'move';
      this.squeeze = null;
      if (!f[mover].two) {
        // The pose is not showing on this frame: a flicker of the tracker, or the fingers coming down. Hold still but keep the
        // grab: if the fingers come back within the grace time, the card carries on from the same grab (no travel is lost);
        // if they do not, the grace runs out and it lets go, so a hand moving away as the fingers drop does not drag it.
        return { mode: this.mode, hand: mover, events };
      }
      const p = f[mover].pos;
      const center = { x: this.grab.center.x + (p.x - this.grab.from.x) * DECK_TUNING.moveGain, y: this.grab.center.y + (p.y - this.grab.from.y) * DECK_TUNING.moveGain };
      return { mode: this.mode, center, hand: mover, events };
    }

    if (next === 'resize' && sizer && f[sizer].tracked) {
      if (this.mode !== 'resize' || !this.squeeze || this.squeeze.hand !== sizer) {
        this.squeeze = { hand: sizer, gap: this.gapS[sizer], size: card.size };
        events.push('resize');
      }
      this.mode = 'resize';
      this.grab = null;
      if (!f[sizer].folded) return { mode: this.mode, hand: sizer, events }; // a flicker: hold, keep the grip (as for the move)
      const change = this.gapS[sizer] - this.squeeze.gap;
      if (Math.abs(change) < DECK_TUNING.gapDeadband) return { mode: this.mode, hand: sizer, events };
      const size = clamp(this.squeeze.size + (change - Math.sign(change) * DECK_TUNING.gapDeadband) * DECK_TUNING.sizePerGap, DECK_TUNING.sizeMin, DECK_TUNING.sizeMax);
      return { mode: this.mode, size, hand: sizer, events };
    }

    if (this.mode === 'move' || this.mode === 'resize') events.push('still');
    this.mode = 'still';
    this.grab = null;
    this.squeeze = null;
    return { mode: this.mode, events };
  }
}
