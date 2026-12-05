// What the hands are doing to the globe. No camera, drawing or DOM in here: it is fed hands and returns a state, so
// scripted hands can drive it in tests. Erasable TypeScript only, so it also runs under plain `node file.ts`.
//
// The gestures, with the globe not yet open:
//   pinch with both hands and bring them together -> armed;  pull them apart -> the globe opens between them.
// With the globe open:
//   both hands pinched          -> move and resize it (also "catches" it if it is spinning)
//   one hand pinched, the other showing two fingers -> spin; a sideways swipe of the two fingers sets speed and direction
//   let go                      -> it coasts to a stop
// The mouse (and the page's buttons) act through the methods below the constructor: show, hide, turn, fling, resizeBy, moveBy,
// moveTo and faceTo. They change the same state the hands do, so there is one globe and one truth about where it is.

import type { Vec2 } from '../common/geometry.ts';
import { clamp, dist } from '../common/geometry.ts';
import { facing } from './view.ts';

/**
 * Every threshold in one place. These are first guesses, informed by a description of another project's behaviour, and
 * they have NOT been tried on real hands. Distances that depend on the camera are in palm lengths.
 */
export const TUNING = {
  /** Pinch points closer than this many palm lengths arm the gesture. Kept clear of where two hands start to overlap, which is where the tracker loses one. */
  armPalms: 1.8,
  /** Spreading past this opens the globe. */
  openPalms: 2.6,
  /** The globe's diameter is this share of the distance between the two pinches, kept between these limits (in picture heights). */
  diameterPerSpread: 0.85,
  diameterMin: 0.2,
  diameterMax: 0.95,
  /** How quickly the globe follows the hands, as a time constant in seconds. */
  followTau: 0.09,
  /** Both pinches may flicker or drop out this long while armed without disarming. */
  armGraceS: 0.7,
  /** The two-finger pose has to hold this long to count, and may flicker this long without ending. */
  twoFingerDwellS: 0.15,
  twoFingerGraceS: 0.25,
  /** The spin when the pose is made, in radians per second, with positive meaning the surface moves to the right (eastward). */
  spinDefault: 0.9,
  spinMax: 9,
  /** A sideways fingertip speed below this (picture heights per second) is not a swipe. */
  swipeMin: 0.3,
  /** Radians per second of spin for each picture height per second of swipe. */
  swipeGain: 4,
  /** A pause longer than this ends a swipe, so the next one is a new swipe. */
  swipeGapS: 0.15,
  /**
   * For this long after a swipe, one the other way has to be at least this share as fast as it was, so the hand coming
   * back (slower) does not reverse the spin, while a deliberate swipe back does.
   */
  swipeLockS: 1.2,
  swipeReverseShare: 0.6,
  /** How quickly the spin follows the swipe, as a time constant in seconds. */
  spinTau: 0.15,
  /** Coasting: the spin falls off exponentially with this drag, and by this much more per second at a steady rate. */
  coastDrag: 0.45,
  coastFriction: 0.18,
  /** The palm length assumed until a hand has been seen. */
  palmDefault: 0.13,
  /** Turning to face a country: how quickly it settles, as a time constant in seconds. */
  aimTau: 0.16,
  /** The most the globe can be tipped, in radians, so the poles never pass the middle. */
  tiltLimit: 1.3,
};

/** One hand, as the gestures need it. Positions are in picture heights, with x mirrored like a mirror. */
export interface HandIn {
  tracked: boolean;
  /** The fingers are closed, debounced: a flicker or a short loss does not let go. Use it for "still holding". */
  held: boolean;
  /** The fingers are closed right now, not debounced. Use it when the hands are moving, so a pinch just let go of does not carry on moving the globe. */
  pinched: boolean;
  /** The two-finger pose is showing right now. */
  two: boolean;
  /** Where the thumb and index fingertips meet. */
  pos: Vec2;
  /** Horizontal speed of the index fingertip, in picture heights per second, from several timestamped readings. */
  vx: number;
  palm: number;
  /** Thumb tip to index tip, in palm lengths, right now (the Meet dashboard's resize). The globe does not use it. */
  gap?: number;
  /** Middle, ring and little fingers curled with the index finger free, right now (see pose.ts isFolded). */
  folded?: boolean;
  /** A flat open hand, right now (see pose.ts isOpenHand): the Meet dashboard's swipe. */
  open?: boolean;
}

export interface GestureFrame {
  /** Milliseconds. */
  t: number;
  /**
   * How much wider the drawing is stretched than the camera's own picture, turned round: the camera's width over its
   * height, divided by the drawing's. Palm lengths are measured on the camera's picture, so to compare a spread with them
   * its sideways part is scaled by this. 1 when the two have the same shape.
   */
  xScale?: number;
  /** The hand on the left of the picture, and the one on the right. Either can take either part. */
  a: HandIn;
  b: HandIn;
}

export type Mode = 'idle' | 'armed' | 'move' | 'spin' | 'coast';

export interface GlobeState {
  mode: Mode;
  visible: boolean;
  center: Vec2;
  diameter: number;
  /** Radians per second, positive eastward. */
  spin: number;
  /** Turned this far about its axis, and tipped this far toward the viewer (always the same), in radians. */
  yaw: number;
  tilt: number;
  /** Turning to face a country on its own. */
  aiming: boolean;
  /** Anything that is drawn changed since the last update, so a globe that is still need not be drawn again. */
  changed: boolean;
  /** What happened on this update, for logging and tests. */
  events: string[];
}

export const TILT_DEFAULT = 0.4;

const sign = (n: number): number => (n < 0 ? -1 : 1);

export class GestureMachine {
  private mode: Mode = 'idle';
  private visible = false;
  private center: Vec2;
  private diameter = 0.5;
  private omega = 0;
  private spinTarget = 0;
  private yaw = 0;
  private tilt = TILT_DEFAULT;
  /** A slow turn while the globe is open and nothing is touching it, in radians per second. Zero leaves it still. */
  private idleSpin = 0;
  /** Holds the slow turn, for instance while a country is picked out. */
  private paused = false;
  /** Where it is turning to face. */
  private aim: { yaw: number; tilt: number } | null = null;
  private shown = '';
  private lastT: number | null = null;
  private armLost = 0;
  private lastPalm = TUNING.palmDefault;
  private twoFor = { a: 0, b: 0 };
  private twoGap = { a: 0, b: 0 };
  /** The swipe in progress: its direction, its peak speed so far, and when the hand was last moving fast. */
  private swipeSign = 0;
  private swipePeak = 0;
  private swipeFastAt = -Infinity;
  /** The peak speed of the last swipe, which a swipe the other way is measured against. */
  private lockSpeed = 0;
  private aspect: number;

  constructor(aspect: number) {
    this.aspect = aspect;
    this.center = { x: aspect / 2, y: 0.5 };
  }

  /** The drawing's shape changed (the window was resized): the globe opens in the middle of the new shape. */
  setAspect(aspect: number): void {
    this.aspect = aspect;
    if (!this.visible) this.center = { x: aspect / 2, y: 0.5 };
  }

  reset(): void {
    this.mode = 'idle';
    this.visible = false;
    this.center = { x: this.aspect / 2, y: 0.5 };
    this.diameter = 0.5;
    this.omega = 0;
    this.spinTarget = 0;
    this.yaw = 0;
    this.tilt = TILT_DEFAULT;
    this.aim = null;
    this.lastT = null;
    this.armLost = 0;
    this.resetHands();
  }

  /** The hands have changed (the camera restarted): forget what was being read from them, and leave the globe as it is. */
  resetHands(): void {
    this.twoFor = { a: 0, b: 0 };
    this.twoGap = { a: 0, b: 0 };
    this.swipeSign = 0;
    this.swipePeak = 0;
    this.swipeFastAt = -Infinity;
    this.lockSpeed = 0;
  }

  // ---------------------------------------------------------------- the mouse and the page's buttons

  /** Opens the globe where it is, or where it is told, with the hands still free to take hold of it. */
  show(center?: Vec2, diameter?: number): void {
    this.visible = true;
    this.mode = 'idle';
    this.armLost = 0;
    if (center) this.center = { x: center.x, y: center.y };
    if (diameter !== undefined) this.diameter = clamp(diameter, TUNING.diameterMin, TUNING.diameterMax);
  }

  hide(): void {
    this.visible = false;
    this.mode = 'idle';
    this.omega = 0;
    this.spinTarget = 0;
    this.aim = null;
  }

  /** Turns it by hand, as with a drag: no coasting, and any turn toward a country stops. */
  turn(dYaw: number, dTilt: number): void {
    this.aim = null;
    this.yaw += dYaw;
    this.tilt = clamp(this.tilt + dTilt, -TUNING.tiltLimit, TUNING.tiltLimit);
    this.omega = 0;
    this.spinTarget = 0;
  }

  /** Lets go of a drag with this spin, in radians per second, and it coasts to a stop. */
  fling(omega: number): void {
    this.aim = null;
    this.omega = clamp(omega, -TUNING.spinMax, TUNING.spinMax);
    this.spinTarget = 0;
    if (this.visible) this.mode = 'coast';
  }

  resizeBy(factor: number): void {
    this.resizeTo(this.diameter * factor);
  }

  resizeTo(diameter: number): void {
    this.diameter = clamp(diameter, TUNING.diameterMin, TUNING.diameterMax);
  }

  moveBy(dx: number, dy: number): void {
    this.moveTo(this.center.x + dx, this.center.y + dy);
  }

  /** Keeps the middle of the globe inside the picture. */
  moveTo(x: number, y: number): void {
    this.center = { x: clamp(x, 0, this.aspect), y: clamp(y, 0, 1) };
  }

  /** Turns it, smoothly, until this place is in the middle of the face of the globe. */
  faceTo(lon: number, lat: number): void {
    const f = facing(lon, lat);
    const wrapped = ((((f.yaw - this.yaw + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI; // the short way round
    this.aim = { yaw: this.yaw + wrapped, tilt: clamp(f.tilt, -TUNING.tiltLimit, TUNING.tiltLimit) };
    this.omega = 0;
    this.spinTarget = 0;
  }

  /** A slow turn while it is open and untouched (radians per second; 0 for none). */
  setIdleSpin(omega: number): void {
    this.idleSpin = omega;
  }

  /** Holds that slow turn still, for instance while a country is picked out. */
  setPaused(paused: boolean): void {
    this.paused = paused;
  }

  private poseOk(side: 'a' | 'b'): boolean {
    return this.twoFor[side] >= TUNING.twoFingerDwellS && this.twoGap[side] <= TUNING.twoFingerGraceS;
  }

  update(f: GestureFrame): GlobeState {
    const events: string[] = [];
    const dt = this.lastT === null ? 0 : clamp((f.t - this.lastT) / 1000, 0, 0.25);
    this.lastT = f.t;

    const palms = [f.a, f.b].filter((h) => h.tracked && h.palm > 0.02).map((h) => h.palm);
    if (palms.length) this.lastPalm = palms.reduce((x, y) => x + y, 0) / palms.length;
    const palm = this.lastPalm;

    for (const side of ['a', 'b'] as const) {
      const h = f[side];
      if (h.tracked && h.two && !h.held) {
        this.twoFor[side] += dt;
        this.twoGap[side] = 0;
      } else {
        this.twoGap[side] += dt;
        if (this.twoGap[side] > TUNING.twoFingerGraceS) this.twoFor[side] = 0;
      }
    }

    const both = f.a.held && f.b.held;
    // Opening and following need the pinch to be real right now: the debounced one lasts 0.3 s after letting go.
    const grabbing = both && f.a.pinched && f.b.pinched;
    // The size of the globe is in the drawing's own units. The distances that arm and open it are compared with palm
    // lengths, so they are worked out in the camera's geometry: a 4:3 camera in a 16:9 window would otherwise stretch
    // every sideways spread by a third, which brings "armed" into the range where two hands overlap.
    const spread = dist(f.a.pos, f.b.pos);
    const xs = f.xScale ?? 1;
    const reach = Math.hypot((f.a.pos.x - f.b.pos.x) * xs, f.a.pos.y - f.b.pos.y);
    const between: Vec2 = { x: (f.a.pos.x + f.b.pos.x) / 2, y: (f.a.pos.y + f.b.pos.y) / 2 };
    const targetDiameter = clamp(TUNING.diameterPerSpread * spread, TUNING.diameterMin, TUNING.diameterMax);
    const follow = 1 - Math.exp(-dt / TUNING.followTau);
    const spinHand: 'a' | 'b' | null = f.a.held && this.poseOk('b') ? 'b' : f.b.held && this.poseOk('a') ? 'a' : null;

    if (this.mode === 'idle') {
      if (both && reach < TUNING.armPalms * palm) {
        this.mode = 'armed';
        this.armLost = 0;
        events.push('armed');
      }
    } else if (this.mode === 'armed') {
      if (!both) {
        this.armLost += dt;
        if (this.armLost > TUNING.armGraceS) {
          this.mode = 'idle';
          events.push('disarmed');
        }
      } else {
        this.armLost = 0;
        if (grabbing && reach > TUNING.openPalms * palm) {
          this.visible = true;
          this.mode = 'move';
          this.center = between;
          this.diameter = targetDiameter;
          events.push('open');
        }
      }
    } else if (both) {
      if (this.mode === 'spin' || this.mode === 'coast') {
        if (Math.abs(this.omega) > 0.05) events.push('catch');
        this.omega = 0;
        this.spinTarget = 0;
      }
      if (this.mode !== 'move') events.push('move');
      this.mode = 'move';
    } else if (spinHand) {
      if (this.mode !== 'spin') {
        this.mode = 'spin';
        this.spinTarget = Math.abs(this.omega) > 0.3 ? this.omega : TUNING.spinDefault;
        this.swipeSign = 0;
        this.swipePeak = 0;
        this.swipeFastAt = -Infinity;
        this.lockSpeed = 0;
        events.push('spin');
      }
    } else if (this.mode === 'move' || this.mode === 'spin') {
      this.mode = 'coast';
      events.push('coast');
    }

    if (this.visible) {
      if (this.mode === 'move' && grabbing) {
        this.center = { x: this.center.x + (between.x - this.center.x) * follow, y: this.center.y + (between.y - this.center.y) * follow };
        this.diameter += (targetDiameter - this.diameter) * follow;
      }
      if (this.mode === 'spin' && spinHand) {
        const v = f[spinHand].vx;
        if (Math.abs(v) >= TUNING.swipeMin) {
          const s = sign(v);
          const sameSwipe = s === this.swipeSign && f.t - this.swipeFastAt <= TUNING.swipeGapS * 1000;
          if (sameSwipe) {
            // Still the same stroke: it speeds up and slows down, and what counts is its peak.
            if (Math.abs(v) > this.swipePeak) {
              this.swipePeak = Math.abs(v);
              this.lockSpeed = this.swipePeak;
              this.spinTarget = clamp(TUNING.swipeGain * v, -TUNING.spinMax, TUNING.spinMax);
            }
            this.swipeFastAt = f.t;
          } else {
            const locked =
              this.swipeSign !== 0 &&
              s !== this.swipeSign &&
              f.t - this.swipeFastAt < TUNING.swipeLockS * 1000 &&
              Math.abs(v) < TUNING.swipeReverseShare * this.lockSpeed;
            if (!locked) {
              this.swipeSign = s;
              this.swipePeak = Math.abs(v);
              this.lockSpeed = this.swipePeak;
              this.swipeFastAt = f.t;
              this.spinTarget = clamp(TUNING.swipeGain * v, -TUNING.spinMax, TUNING.spinMax);
            }
          }
        }
        this.omega += (this.spinTarget - this.omega) * (1 - Math.exp(-dt / TUNING.spinTau));
      } else if (this.mode === 'coast') {
        let w = this.omega * Math.exp(-TUNING.coastDrag * dt);
        const slower = Math.max(0, Math.abs(w) - TUNING.coastFriction * dt);
        w = Math.abs(w) < 0.02 ? 0 : sign(w) * slower;
        this.omega = w;
      }
      if (this.mode === 'move' || this.mode === 'spin') this.aim = null;
      let w = this.omega;
      if (this.aim) {
        const k = 1 - Math.exp(-dt / TUNING.aimTau);
        this.yaw += (this.aim.yaw - this.yaw) * k;
        this.tilt += (this.aim.tilt - this.tilt) * k;
        this.omega = 0;
        this.spinTarget = 0;
        w = 0;
        if (Math.abs(this.aim.yaw - this.yaw) < 0.002 && Math.abs(this.aim.tilt - this.tilt) < 0.002) {
          this.yaw = this.aim.yaw;
          this.tilt = this.aim.tilt;
          this.aim = null;
        }
      } else if (!this.paused && this.idleSpin !== 0 && (this.mode === 'idle' || this.mode === 'coast') && Math.abs(this.omega) < 0.05) {
        w += this.idleSpin;
      }
      this.yaw += w * dt;
    }

    const signature = [this.visible, this.center.x, this.center.y, this.diameter, this.yaw, this.tilt].map((v) => (typeof v === 'number' ? v.toFixed(5) : v)).join('|');
    const changed = signature !== this.shown;
    this.shown = signature;

    return {
      mode: this.mode,
      visible: this.visible,
      center: { ...this.center },
      diameter: this.diameter,
      spin: this.omega,
      yaw: this.yaw,
      tilt: this.tilt,
      aiming: this.aim !== null,
      changed,
      events,
    };
  }
}
