// Offline checks of the gestures, driven by scripted hands at the rates a real camera gives: tracker results at 15 Hz,
// frames at 60 Hz. No browser or camera. Run: npm test
//
// The hands are built by src/globe/synthetic.ts, so a check that a pose is recognised proves the code does what the
// thresholds say, not that the thresholds suit real hands. Those have not been tried yet.
const src = new URL('../src/', import.meta.url).href;
const { HandRig, sidewaysSpeed } = await import(src + 'globe/hand-rig.ts');
const { GestureMachine, TUNING } = await import(src + 'globe/gestures.ts');
const { poseHand } = await import(src + 'globe/synthetic.ts');
const { reach, isTwoFingers } = await import(src + 'globe/pose.ts');
const { pinchRatio } = await import(src + 'common/hand-math.ts');

let failed = 0;
const check = (name: string, ok: boolean, detail = ''): void => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`);
  if (!ok) failed++;
};

const ASPECT = 16 / 9;
type Pose = 'open' | 'pinch' | 'pinch-curled' | 'two' | 'fist';
interface Key {
  t: number;
  pose: Pose;
  at: { x: number; y: number };
  lost?: boolean;
  angle?: number;
}
interface Script {
  left: Key[];
  right: Key[];
  /** Added to every position, as tracker noise, each result. */
  jitter?: number;
  palm?: number;
}

/** The hand at time t: the pose of the last key at or before t, moving in a straight line toward the next key if it has the same pose. */
function at(keys: Key[], t: number): Key | null {
  let i = -1;
  for (let k = 0; k < keys.length; k++) if (keys[k].t <= t) i = k;
  if (i < 0) return null;
  const a = keys[i];
  const b = keys[i + 1];
  if (!b || b.pose !== a.pose || a.lost || b.lost) return a;
  const u = (t - a.t) / (b.t - a.t);
  return { ...a, at: { x: a.at.x + (b.at.x - a.at.x) * u, y: a.at.y + (b.at.y - a.at.y) * u } };
}

interface Frame {
  t: number;
  state: ReturnType<InstanceType<typeof GestureMachine>['update']>;
}

let seed = 11;
const rnd = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;

/** Runs a script through the rig and the gestures, and returns what the gestures said at every drawn frame. */
function run(script: Script, seconds: number, machine = new GestureMachine(ASPECT)): { frames: Frame[]; machine: InstanceType<typeof GestureMachine> } {
  const rig = new HandRig(ASPECT, ASPECT);
  const frames: Frame[] = [];
  const palm = script.palm ?? 0.13;
  let nextResult = 0;
  for (let t = 0; t <= seconds + 1e-9; t += 1 / 60) {
    const ms = 1_000_000 + t * 1000;
    if (t >= nextResult) {
      nextResult += 1 / 15;
      const hands = [];
      for (const [label, keys] of [['Left', script.left], ['Right', script.right]] as const) {
        const k = at(keys, t);
        if (!k || k.lost) continue;
        const j = script.jitter ?? 0;
        hands.push(poseHand(k.pose, { x: k.at.x + rnd() * j, y: k.at.y + rnd() * j }, label, ASPECT, { palm, angle: k.angle }));
      }
      rig.push(ms, hands);
    }
    rig.tick(ms);
    frames.push({ t, state: machine.update(rig.frame(ms)) });
  }
  return { frames, machine };
}

const last = (f: Frame[]): Frame => f[f.length - 1];
const events = (f: Frame[]): string[] => f.flatMap((x) => x.state.events);
const L = (x: number, y = 0.5): { x: number; y: number } => ({ x, y });

// Where the hands are: left and right of the middle of the picture (1.78 wide).
const MID = ASPECT / 2;
const together = 0.1; // pinch points 0.1 apart: under a palm length (0.13)
const apart = 0.52; // ...and 0.52 apart: four palm lengths

/** Both hands pinch together, then spread: the globe opens. Starts at t0, opens by t0 + 1.2. */
function openKeys(t0 = 0.2): { left: Key[]; right: Key[] } {
  return {
    left: [
      { t: 0, pose: 'open', at: L(MID - 0.4, 0.7) },
      { t: t0, pose: 'open', at: L(MID - 0.4, 0.7) },
      { t: t0 + 0.5, pose: 'pinch', at: L(MID - together / 2) },
      { t: t0 + 1.0, pose: 'pinch', at: L(MID - together / 2) },
      { t: t0 + 1.6, pose: 'pinch', at: L(MID - apart / 2) },
    ],
    right: [
      { t: 0, pose: 'open', at: L(MID + 0.4, 0.7) },
      { t: t0, pose: 'open', at: L(MID + 0.4, 0.7) },
      { t: t0 + 0.5, pose: 'pinch', at: L(MID + together / 2) },
      { t: t0 + 1.0, pose: 'pinch', at: L(MID + together / 2) },
      { t: t0 + 1.6, pose: 'pinch', at: L(MID + apart / 2) },
    ],
  };
}

// ---- the readings -------------------------------------------------------------------------------------------------
{
  const reading = (pose: Pose, angle: number): { two: boolean; pinch: number } => {
    const h = poseHand(pose, L(0.9), 'Left', ASPECT, { angle });
    const pr = pinchRatio(h.lm, ASPECT);
    return { two: isTwoFingers(reach(h.lm, ASPECT), pr), pinch: pr };
  };
  const angles = [-Math.PI / 2, -Math.PI / 4, 0, Math.PI / 4, Math.PI / 2, Math.PI];
  check('pose: two fingers is recognised at every angle', angles.every((a) => reading('two', a).two));
  check('pose: a pinching hand is never two fingers (middle, ring, pinky out or curled)', angles.every((a) => !reading('pinch', a).two && !reading('pinch-curled', a).two));
  check('pose: an open flat hand and a fist are never two fingers', angles.every((a) => !reading('open', a).two && !reading('fist', a).two));
  check('pose: a pinch reads as a pinch, and an open hand does not', reading('pinch', -1.5).pinch < 0.35 && reading('open', -1.5).pinch > 0.55);
}

// ---- opening the globe --------------------------------------------------------------------------------------------
{
  const { frames } = run({ ...openKeys() }, 3);
  const s = last(frames).state;
  check('open: pinch together, then pull apart, opens the globe', s.visible && events(frames).includes('open'), `mode ${s.mode}`);
  check('open: it passes through "armed" first', events(frames).indexOf('armed') >= 0 && events(frames).indexOf('armed') < events(frames).indexOf('open'));
  const opened = frames.find((f) => f.state.events.includes('open'))!;
  check('open: it is in the middle of the hands, sized to their spread', Math.abs(opened.state.center.x - MID) < 0.06 && opened.state.diameter > 0.2, `centre ${opened.state.center.x.toFixed(2)}, diameter ${opened.state.diameter.toFixed(2)}`);
  check('open: before that, nothing is shown', frames.filter((f) => f.t < 0.6).every((f) => !f.state.visible));
}
{
  const wide = { left: [{ t: 0, pose: 'pinch' as Pose, at: L(MID - 0.3) }], right: [{ t: 0, pose: 'pinch' as Pose, at: L(MID + 0.3) }] };
  check('open: two pinches that start far apart do not open it', !last(run(wide, 3).frames).state.visible);
  const flap = openKeys();
  const letGo = (keys: Key[], x: number): Key[] => [...keys.slice(0, 4), { t: 2.2, pose: 'open', at: L(x, 0.7) }];
  const { frames } = run({ left: letGo(flap.left, MID - 0.4), right: letGo(flap.right, MID + 0.4) }, 3.5);
  check('open: armed and then let go without spreading disarms, and nothing opens', events(frames).includes('disarmed') && !last(frames).state.visible);
}
{
  const k = openKeys();
  // The right hand is lost for 0.3 s at the closest point, when two hands are nearest to overlapping.
  const withLoss = { left: k.left, right: [...k.right.slice(0, 3), { t: 0.95, pose: 'pinch' as Pose, at: L(MID + together / 2), lost: true }, { t: 1.25, pose: 'pinch' as Pose, at: L(MID + together / 2) }, ...k.right.slice(4)] };
  const { frames } = run(withLoss, 3.5);
  check('open: a hand lost 0.3 s at the closest point still lets it open', last(frames).state.visible, events(frames).join(','));
  const bk = openKeys();
  const wider = (keys: Key[], sign: number): Key[] => keys.map((k) => (k.t >= 1.8 ? { ...k, at: { x: MID + sign * 0.45, y: k.at.y } } : k));
  const bigPalm = run({ left: wider(bk.left, -1), right: wider(bk.right, 1), palm: 0.2 }, 3);
  check('open: with bigger hands (closer camera) the same gesture still works', last(bigPalm.frames).state.visible);
  const farOnly = { left: [{ t: 0, pose: 'pinch' as Pose, at: L(MID - 0.16) }], right: [{ t: 0, pose: 'pinch' as Pose, at: L(MID + 0.16) }], palm: 0.2 };
  check('open: thresholds scale with the hand: 0.32 apart is "together" for big hands', events(run(farOnly, 2).frames).includes('armed'));
}

// ---- a camera and a window of different shapes -------------------------------------------------------------------
// Positions come from the camera's picture, so hands keep their real size and shape; the window then stretches them.
{
  const runShaped = (cameraAspect: number, viewAspect: number, spreadStart: number, spreadEnd: number, seconds = 3.5) => {
    const rig = new HandRig(cameraAspect, viewAspect);
    const machine = new GestureMachine(viewAspect);
    const mid = cameraAspect / 2;
    const frames: Frame[] = [];
    let next = 0;
    for (let t = 0; t <= seconds; t += 1 / 60) {
      const ms = 1_000_000 + t * 1000;
      if (t >= next) {
        next += 1 / 15;
        // Pinch together at `spreadStart` apart from 0.5 s, then pull apart to `spreadEnd` between 1.4 s and 2.2 s.
        const open = t < 0.5;
        const spread = t < 1.4 ? spreadStart : t < 2.2 ? spreadStart + ((spreadEnd - spreadStart) * (t - 1.4)) / 0.8 : spreadEnd;
        const pose: Pose = open ? 'open' : 'pinch';
        rig.push(ms, [poseHand(pose, { x: mid - spread / 2, y: 0.5 }, 'Left', cameraAspect), poseHand(pose, { x: mid + spread / 2, y: 0.5 }, 'Right', cameraAspect)]);
      }
      rig.tick(ms);
      frames.push({ t, state: machine.update(rig.frame(ms)) });
    }
    return frames;
  };
  const shapes: [string, number, number][] = [['a 4:3 camera in a 16:9 window', 4 / 3, 16 / 9], ['a 16:9 camera in a 4:3 window', 16 / 9, 4 / 3], ['a 4:3 camera in a tall window', 4 / 3, 0.6], ['a wide 2:1 camera in a square window', 2, 1]];
  for (const [name, cam, view] of shapes) {
    // 0.2 apart on the camera's own picture is under the arm distance (1.8 palms of 0.13 = 0.234), whatever the window's shape.
    const f = runShaped(cam, view, 0.2, 0.5);
    check(`shape: ${name}: pinching 0.2 apart arms it, and pulling apart opens it`, events(f).includes('armed') && last(f).state.visible, events(f).join(','));
    const wide = runShaped(cam, view, 0.3, 0.5);
    check(`shape: ${name}: pinches 0.3 apart (past the arm distance) are not "together"`, !events(wide).includes('armed'));
  }
}

// ---- moving and resizing ------------------------------------------------------------------------------------------
function opened(extra: { left: Key[]; right: Key[] }, seconds: number, jitter = 0): ReturnType<typeof run> {
  const k = openKeys();
  return run({ left: [...k.left, ...extra.left], right: [...k.right, ...extra.right], jitter }, seconds);
}
{
  const t = 2.2;
  const { frames } = opened(
    {
      left: [{ t, pose: 'pinch', at: L(MID - apart / 2) }, { t: t + 1, pose: 'pinch', at: L(MID - 0.9 - 0.3) }],
      right: [{ t, pose: 'pinch', at: L(MID + apart / 2) }, { t: t + 1, pose: 'pinch', at: L(MID - 0.9 + 0.3) }],
    },
    4,
  );
  const s = last(frames).state;
  check('move: the globe follows both pinches to a new place', Math.abs(s.center.x - (MID - 0.9)) < 0.04, `centre ${s.center.x.toFixed(2)} (want ${(MID - 0.9).toFixed(2)})`);
  check('move: and is resized to their new spread', Math.abs(s.diameter - TUNING.diameterPerSpread * 0.6) < 0.04, `diameter ${s.diameter.toFixed(2)}`);
  const mid = frames.find((f) => f.t > t + 0.4)!.state;
  check('move: it glides there rather than jumping', mid.center.x > MID - 0.9 && mid.center.x < MID);
}
{
  const t = 2.2;
  const big = opened({ left: [{ t, pose: 'pinch', at: L(MID - 0.5) }, { t: t + 0.5, pose: 'pinch', at: L(MID - 1.5) }], right: [{ t, pose: 'pinch', at: L(MID + apart / 2) }, { t: t + 0.5, pose: 'pinch', at: L(MID + 1.5) }] }, 4);
  const small = opened({ left: [{ t, pose: 'pinch', at: L(MID - 0.26) }, { t: t + 0.5, pose: 'pinch', at: L(MID - 0.11) }], right: [{ t, pose: 'pinch', at: L(MID + 0.26) }, { t: t + 0.5, pose: 'pinch', at: L(MID + 0.11) }] }, 4);
  check('move: the size stops at its largest and smallest', Math.abs(last(big.frames).state.diameter - TUNING.diameterMax) < 0.01 && Math.abs(last(small.frames).state.diameter - TUNING.diameterMin) < 0.01, `${last(big.frames).state.diameter.toFixed(2)} / ${last(small.frames).state.diameter.toFixed(2)}`);
}

// ---- spinning -----------------------------------------------------------------------------------------------------
const HOLD = 2.3; // the moment the globe is open and the hands are free to do something else
/** Left hand pinches and stays; the right hand shows two fingers and does `moves`. `swap` gives the hands each other's part. */
function spinScript(moves: Key[], swap = false, angle?: number): { left: Key[]; right: Key[] } {
  const pincher: Key[] = [{ t: HOLD, pose: 'pinch', at: L(MID - 0.35) }, { t: HOLD + 0.2, pose: 'pinch', at: L(MID - 0.5, 0.8) }];
  const raised: Key[] = [{ t: HOLD, pose: 'open', at: L(MID + 0.45, 0.6) }, ...moves.map((m) => ({ ...m, angle }))];
  return swap ? { left: raised.map((k) => ({ ...k, at: { x: 2 * MID - k.at.x, y: k.at.y } })), right: pincher.map((k) => ({ ...k, at: { x: 2 * MID - k.at.x, y: k.at.y } })) } : { left: pincher, right: raised };
}
const swipe = (t: number, from: number, to: number, sec: number, y = 0.6): Key[] => [{ t, pose: 'two', at: L(from, y) }, { t: t + sec, pose: 'two', at: L(to, y) }];
{
  const stillTwo: Key[] = [{ t: HOLD + 0.3, pose: 'two', at: L(MID + 0.45, 0.6) }];
  const { frames } = opened(spinScript(stillTwo), 5);
  const s = last(frames).state;
  check('spin: one pinch and two fingers on the other hand spins it', s.mode === 'spin' && events(frames).includes('spin'), `mode ${s.mode}`);
  check('spin: at the default speed until swiped', Math.abs(s.spin - TUNING.spinDefault) < 0.1, `${s.spin.toFixed(2)} rad/s`);
  check('spin: the globe actually turns', s.yaw > 1.5, `yaw ${s.yaw.toFixed(2)}`);
  check('spin: the globe stayed open the whole way from move to spin', frames.filter((f) => f.t > 1.9).every((f) => f.state.visible));
}
{
  const right = opened(spinScript([...swipe(HOLD + 0.3, MID + 0.2, MID + 0.2, 0.5), ...swipe(HOLD + 1.0, MID + 0.2, MID + 0.6, 0.3)]), 6).frames;
  const left = opened(spinScript([...swipe(HOLD + 0.3, MID + 0.6, MID + 0.6, 0.5), ...swipe(HOLD + 1.0, MID + 0.6, MID + 0.2, 0.3)]), 6).frames;
  check('swipe: a swipe to the right spins it faster to the right', last(right).state.spin > 3, `${last(right).state.spin.toFixed(2)} rad/s`);
  check('swipe: a swipe to the left reverses it', last(left).state.spin < -3, `${last(left).state.spin.toFixed(2)} rad/s`);
  const hard = opened(spinScript([...swipe(HOLD + 0.3, MID, MID, 0.5), ...swipe(HOLD + 1.0, MID, MID + 3, 0.5)]), 6).frames;
  check('swipe: the speed has an upper limit', last(hard).state.spin <= TUNING.spinMax + 1e-6 && last(hard).state.spin > 8, `${last(hard).state.spin.toFixed(2)} rad/s`);
  const speed = sidewaysSpeed([0, 66, 133, 200, 266, 333].map((ms, i) => ({ t: 1000 + ms, x: 1 + (i / 5) * 0.4 })), 1333);
  check('swipe: a 0.3 s swipe is only five readings, and its speed still comes out right', Math.abs(speed - 1.2 * 1.0) < 0.15 || Math.abs(speed - 1.33) < 0.2, `${speed.toFixed(2)} (true 1.2 to 1.33)`);
}
{
  const swapped = opened(spinScript([...swipe(HOLD + 0.3, MID + 0.3, MID + 0.3, 0.5), ...swipe(HOLD + 1.0, MID + 0.3, MID + 0.7, 0.3)], true), 6).frames;
  check('swap: the right hand can pinch and the left show two fingers', events(swapped).includes('spin'), `mode ${last(swapped).state.mode}`);
  const tilted = opened(spinScript([{ t: HOLD + 0.3, pose: 'two', at: L(MID + 0.45, 0.6) }], false, Math.PI / 4), 5).frames;
  const sideways = opened(spinScript([{ t: HOLD + 0.3, pose: 'two', at: L(MID + 0.45, 0.6) }], false, Math.PI / 2), 5).frames;
  check('swap: two fingers held at an angle (45 and 90 degrees) still spins it', last(tilted).state.mode === 'spin' && last(sideways).state.mode === 'spin');
}
{
  // After a swipe right, the hand returns left: slowly, then briskly. Neither should reverse the spin.
  const keys = [...swipe(HOLD + 0.3, MID + 0.2, MID + 0.2, 0.4), ...swipe(HOLD + 0.7, MID + 0.2, MID + 0.6, 0.3), ...swipe(HOLD + 1.0, MID + 0.6, MID + 0.15, 0.7)];
  const { frames } = opened(spinScript(keys), 6);
  const mins = frames.filter((f) => f.t > HOLD + 1.2).map((f) => f.state.spin);
  check('swipe: the hand coming back after a swipe does not reverse the spin', Math.min(...mins) > 0, `lowest ${Math.min(...mins).toFixed(2)} rad/s`);
}
{
  const { frames } = opened(spinScript([{ t: HOLD + 0.3, pose: 'two', at: L(MID + 0.45, 0.6) }], false), 8, 0.005);
  const spins = frames.filter((f) => f.t > HOLD + 1.2).map((f) => f.state.spin);
  check('swipe: tracker noise on a held pose does not read as a swipe', Math.max(...spins.map((x) => Math.abs(x - TUNING.spinDefault))) < 0.25, `range ${Math.min(...spins).toFixed(2)} to ${Math.max(...spins).toFixed(2)}`);
}
{
  const lost: Key[] = [{ t: HOLD + 0.3, pose: 'two', at: L(MID + 0.45, 0.6) }, { t: HOLD + 2.0, pose: 'two', at: L(MID + 0.45, 0.6), lost: true }, { t: HOLD + 2.2, pose: 'two', at: L(MID + 0.45, 0.6) }];
  const { frames } = opened(spinScript(lost), 7);
  const evs = events(frames);
  check('spin: two fingers lost for 0.2 s does not stop the spin', !evs.slice(evs.indexOf('spin') + 1).includes('coast'), evs.join(','));
  const long: Key[] = [{ t: HOLD + 0.3, pose: 'two', at: L(MID + 0.45, 0.6) }, { t: HOLD + 2.0, pose: 'two', at: L(MID + 0.45, 0.6), lost: true }, { t: HOLD + 2.8, pose: 'two', at: L(MID + 0.45, 0.6) }];
  const longer = opened(spinScript(long), 7).frames;
  check('spin: lost for 0.8 s it coasts, and picks the spin up again when the pose is back', events(longer).includes('coast') && last(longer).state.mode === 'spin');
}

// ---- negatives: poses that must not spin it ----------------------------------------------------------------------
for (const [name, pose] of [['an open flat hand', 'open'], ['a fist', 'fist']] as const) {
  const { frames } = opened(spinScript([{ t: HOLD + 0.3, pose, at: L(MID + 0.45, 0.6) }]), 5);
  check(`negative: one pinch and ${name} does not spin it`, !events(frames).includes('spin') && Math.abs(last(frames).state.spin) < 0.01, `mode ${last(frames).state.mode}`);
}
{
  const both: Key[] = [{ t: HOLD + 0.3, pose: 'two', at: L(MID + 0.45, 0.6) }];
  const bothTwo = opened({ left: [{ t: HOLD + 0.3, pose: 'two', at: L(MID - 0.45, 0.6) }], right: both }, 5).frames;
  check('negative: two fingers on both hands, no pinch, does not spin it', !events(bothTwo).includes('spin'));
}

// ---- coasting and catching ----------------------------------------------------------------------------------------
{
  const fast = [...swipe(HOLD + 0.3, MID + 0.2, MID + 0.2, 0.4), ...swipe(HOLD + 0.7, MID + 0.2, MID + 0.6, 0.3), { t: HOLD + 1.2, pose: 'open' as Pose, at: L(MID + 0.6, 0.6) }];
  const { frames } = opened(spinScript(fast), 16);
  const coast = frames.filter((f) => f.state.mode === 'coast' && f.t > HOLD + 1.3);
  const spins = coast.map((f) => Math.abs(f.state.spin));
  check('coast: letting go lets it coast', coast.length > 100 && events(frames).includes('coast'));
  check('coast: the spin only ever falls', spins.every((v, i) => i === 0 || v <= spins[i - 1] + 1e-9));
  check('coast: and comes to a stop', Math.abs(last(frames).state.spin) < 0.01, `${last(frames).state.spin.toFixed(3)} rad/s at the end`);
  check('coast: the globe is still open and where it was', last(frames).state.visible && Math.abs(last(frames).state.center.x - MID) < 0.2);
}
{
  const fast = [...swipe(HOLD + 0.3, MID + 0.2, MID + 0.2, 0.4), ...swipe(HOLD + 0.7, MID + 0.2, MID + 0.6, 0.3), { t: HOLD + 1.2, pose: 'open' as Pose, at: L(MID + 0.6, 0.6) }];
  const base = spinScript(fast);
  const catchAt = HOLD + 2.2;
  const { frames } = opened(
    {
      left: [...base.left, { t: catchAt, pose: 'pinch', at: L(MID - 0.3, 0.5) }],
      right: [...base.right, { t: catchAt, pose: 'pinch', at: L(MID + 0.3, 0.5) }],
    },
    catchAt + 2,
  );
  const before = frames.find((f) => f.t > catchAt - 0.1)!.state;
  const s = last(frames).state;
  check('catch: pinching with both hands stops a spinning globe', before.spin > 1 && Math.abs(s.spin) < 1e-6 && events(frames).includes('catch'), `${before.spin.toFixed(2)} -> ${s.spin.toFixed(2)} rad/s`);
  check('catch: and goes back to moving it, without it ever closing', s.mode === 'move' && frames.filter((f) => f.t > 1.9).every((f) => f.state.visible));
}

// ---- the instructions ---------------------------------------------------------------------------------------------
{
  const { STEPS, stepFor } = await import(src + 'globe/guidance.ts');
  const modes = ['idle', 'armed', 'move', 'spin', 'coast'];
  check('guidance: one step for each state the gestures can be in, in order', STEPS.map((x: { mode: string }) => x.mode).join() === modes.join());
  check('guidance: every state points at its own step', modes.every((m) => stepFor(m).mode === m));
  check('guidance: every step has a title, a full instruction and a short hint', STEPS.every((x: { title: string; text: string; hint: string }) => x.title && x.text.length > x.hint.length && x.hint));
}

console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
