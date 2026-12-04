// A "tap" with a hand: pinch and let go quickly, with one hand, without moving it. It picks what is under the pinch. No
// camera, drawing or DOM, so scripted hands can drive it in tests. Erasable TypeScript only.
//
// A tap is not any short pinch: if the other hand pinches or shows two fingers at any point of it, the pinch was part of
// moving or spinning the globe, and no tap is made.

import type { Vec2 } from '../common/geometry.ts';
import { dist } from '../common/geometry.ts';
import type { GestureFrame, HandIn } from './gestures.ts';

/** First guesses, not tried on real hands. */
export const TAP = {
  /** The pinch has to be let go of within this long. */
  maxS: 0.45,
  /** And the pinch point may not move more than this (picture heights) once it has settled. */
  maxMove: 0.045,
  /** The pinch point is taken to have settled this long after the fingers close. */
  settleS: 0.1,
};

interface Down {
  at: number;
  /** Where the pinch settled, 0.1 s in: the position just after the fingers close still follows the open hand a little. */
  ref: Vec2 | null;
  last: Vec2;
  spoiled: boolean;
}

export class TapDetector {
  private down: { a: Down | null; b: Down | null } = { a: null, b: null };

  reset(): void {
    this.down = { a: null, b: null };
  }

  /** Call with every frame of the gestures' hands. Returns where a tap was made, or null. */
  update(f: GestureFrame): Vec2 | null {
    let tap: Vec2 | null = null;
    const hands: ['a' | 'b', HandIn, HandIn][] = [['a', f.a, f.b], ['b', f.b, f.a]];
    for (const [side, hand, other] of hands) {
      const d = this.down[side];
      if (hand.tracked && hand.pinched) {
        if (!d) {
          this.down[side] = { at: f.t, ref: null, last: { ...hand.pos }, spoiled: other.pinched || other.two };
        } else {
          if (other.pinched || other.two) d.spoiled = true;
          if (!d.ref && f.t - d.at >= TAP.settleS * 1000) d.ref = { ...hand.pos };
          if (d.ref && dist(hand.pos, d.ref) > TAP.maxMove) d.spoiled = true;
          if (f.t - d.at > TAP.maxS * 1000) d.spoiled = true;
          d.last = { ...hand.pos };
        }
      } else if (d) {
        this.down[side] = null;
        // Let go. A hand that was lost rather than opened is not a tap either, so it has to still be tracked.
        if (hand.tracked && !d.spoiled && f.t - d.at <= TAP.maxS * 1000 && !other.pinched && !other.two) tap = d.last;
      }
    }
    return tap;
  }
}
