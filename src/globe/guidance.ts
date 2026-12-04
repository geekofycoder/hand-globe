// What to tell the person, written once. The instructions page, the card over the globe and the short hint under it all
// read from here, so they cannot drift apart. Erasable TypeScript only, so it also runs under plain `node file.ts`.

import type { Mode } from './gestures.ts';

export interface Step {
  /** The state of the gestures this step is shown for. */
  mode: Mode;
  title: string;
  /** The full instruction. */
  text: string;
  /** The short form, for the line under the globe. */
  hint: string;
}

export const STEPS: Step[] = [
  {
    mode: 'idle',
    title: 'Bring your hands together',
    text: 'Pinch your thumb and index finger together on both hands, and bring your hands close together.',
    hint: 'Pinch with both hands and bring them together.',
  },
  {
    mode: 'armed',
    title: 'Pull them apart',
    text: 'Pull your hands apart. The globe opens between them.',
    hint: 'Now pull your hands apart.',
  },
  {
    mode: 'move',
    title: 'Move and resize',
    text: 'Keep both hands pinched. Move your hands to move the globe, and spread or close them to resize it.',
    hint: 'Move your hands to move the globe. Spread or close them to resize it.',
  },
  {
    mode: 'spin',
    title: 'Spin',
    text: 'Pinch with one hand and show two fingers, index and middle, with the other. Swipe the two fingers sideways to set the speed and direction.',
    hint: 'Swipe the two fingers sideways to set the spin.',
  },
  {
    mode: 'coast',
    title: 'Let it coast, or catch it',
    text: 'Let go and the globe slows to a stop. Pinch with both hands to catch it.',
    hint: 'Pinch with both hands to catch it, or spin it again.',
  },
];

/** The mouse, which is not a state of the gestures: it has no step to point at, so it is listed on its own. */
export const MOUSE_STEP: Omit<Step, 'mode'> = {
  title: 'Use the mouse',
  text: 'Press Open globe. Drag the globe to turn it, and scroll over it to resize it. Click a country to read about it; click the sea or press Escape to put the card away. Hold Shift and drag to move the globe.',
  hint: 'Drag to turn the globe, scroll to resize it, click a country.',
};

/** Picking a country with a hand: also not a state of the gestures, because it is over in a moment. */
export const TAP_STEP: Omit<Step, 'mode'> = {
  title: 'Pick a country',
  text: 'With the globe open, pinch and let go quickly with one hand over a country. Pinching with both hands, or holding the pinch, moves the globe instead.',
  hint: 'Pinch and let go over a country to pick it.',
};

/** Which step to point at for a state of the gestures. */
export function stepFor(mode: Mode): Step {
  return STEPS.find((s) => s.mode === mode) ?? STEPS[0];
}
