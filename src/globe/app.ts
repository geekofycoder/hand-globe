import '../overlay.css';
import { CameraError, closeCamera, openCamera } from '../capture/camera.ts';
import { Tracker } from '../capture/tracker.ts';
import type { RawResult, TrackerEvent, TrackerSettings } from '../capture/tracker.ts';
import { prepare } from '../common/draw.ts';
import type { RawHandLike } from '../common/hand-input.ts';
import { createCardPanel } from './card.ts';
import { factCard, titleOf } from './facts.ts';
import type { Country } from './geo.ts';
import { GestureMachine } from './gestures.ts';
import type { GlobeState } from './gestures.ts';
import { MOUSE_STEP, STEPS, TAP_STEP, stepFor } from './guidance.ts';
import { HandRig } from './hand-rig.ts';
import { drawHighlight } from './highlight.ts';
import { drawHud } from './hud.ts';
import { GlobeScene, textureWidthFor } from './scene.ts';
import { TapDetector } from './tap.ts';
import { lonLatAt } from './view.ts';
import type { Pose } from './view.ts';
import { getAtlas } from './world.ts';

const TRACKER: TrackerSettings = { confidence: 0.6, frameWidth: 640, delegate: 'CPU' };
/** The slow turn of an open globe nobody is touching, in radians per second: about a minute for a full turn. */
const IDLE_SPIN = 0.1;
/** How big the globe is when it is opened with the button, in picture heights. */
const OPEN_DIAMETER = 0.62;

type Zone = { x: number; y: number; r: number } | { l: number; t: number; rt: number; b: number };

/**
 * The globe, drawn over the page that embeds this one: a transparent layer. The camera is used to find the hands, and
 * the mouse works on the globe itself. The page that embeds it sends a few commands (see bookmarklet.ts) and is told
 * which parts of the window are the globe, so it can pass the mouse to this frame there and nowhere else.
 */
export function startApp(root: HTMLElement): void {
  root.classList.add('gl-root');
  root.innerHTML = `
    <video class="gl-video" playsinline muted></video>
    <canvas class="gl-shadow" aria-hidden="true"></canvas>
    <canvas class="gl-canvas" aria-hidden="true"></canvas>
    <canvas class="gl-hud" aria-hidden="true"></canvas>
    <aside class="gl-card" aria-label="How to use the hand globe" data-show="true" data-expanded="false">
      <h2>How to use</h2>
      <h3>With the mouse</h3>
      <ul class="gl-mouse"></ul>
      <h3>With your hands</h3>
      <ol class="gl-hands"></ol>
    </aside>
    <p class="gl-chip" role="status" aria-live="polite"></p>
    <p class="gl-error" role="alert" hidden></p>`;
  const video = root.querySelector<HTMLVideoElement>('.gl-video')!;
  const shadowCanvas = root.querySelector<HTMLCanvasElement>('.gl-shadow')!;
  const glCanvas = root.querySelector<HTMLCanvasElement>('.gl-canvas')!;
  const hudCanvas = root.querySelector<HTMLCanvasElement>('.gl-hud')!;
  const card = root.querySelector<HTMLElement>('.gl-card')!;
  const chip = root.querySelector<HTMLParagraphElement>('.gl-chip')!;
  const errorLine = root.querySelector<HTMLParagraphElement>('.gl-error')!;

  // The instructions card: the same steps as the instructions page, with the one you are on picked out.
  const item = (step: { title: string; text: string }): HTMLLIElement => {
    const li = document.createElement('li');
    const title = document.createElement('strong');
    title.textContent = step.title;
    const text = document.createElement('span');
    text.textContent = step.text;
    li.append(title, text);
    return li;
  };
  const mouseItem = item(MOUSE_STEP);
  mouseItem.classList.add('gl-always');
  card.querySelector('.gl-mouse')!.append(mouseItem);
  const items = [...STEPS, TAP_STEP].map((step) => item(step));
  card.querySelector('.gl-hands')!.append(...items);

  /** Scripted hands can be fed in by the browser checks, but only when the frame's own address says `?test=1`. The bookmark never does. */
  const testMode = new URLSearchParams(location.search).get('test') === '1';

  const setError = (text: string | null): void => {
    errorLine.textContent = text ?? '';
    errorLine.hidden = !text;
  };

  const reduceQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let reduce = reduceQuery.matches;

  let viewAspect = 16 / 9;
  let cameraOn = false;
  let rig = new HandRig(viewAspect, viewAspect);
  const machine = new GestureMachine(viewAspect);
  const taps = new TapDetector();
  machine.setIdleSpin(reduce ? 0 : IDLE_SPIN);
  reduceQuery.addEventListener('change', () => {
    reduce = reduceQuery.matches;
    machine.setIdleSpin(reduce ? 0 : IDLE_SPIN);
  });
  let state: GlobeState = machine.update(rig.frame(0));
  let status = '';
  let lastChip = '';
  let pinnedHelp = false;
  let shadowAmount = 0;
  let shadowKey = '';
  let lastFrame = performance.now();
  let trackerReady = false;
  let tracker: Tracker | null = null;
  let hudWasOn = false;

  // ---------------------------------------------------------------- the globe, and the country that is picked

  // The globe is built after the first paint, so the instruction card is on screen at once. Building the Earth's picture takes
  // a good fraction of a second, and this page does nothing else until it is done.
  let scene: GlobeScene | null = null;
  const buildScene = (): void => {
    try {
      const maxDiameterPx = 0.95 * window.innerHeight * Math.min(2, window.devicePixelRatio || 1);
      scene = new GlobeScene(glCanvas, { textureWidth: textureWidthFor(maxDiameterPx) });
      resize();
    } catch {
      setError('This browser could not start WebGL, so the globe cannot be drawn.');
    }
  };
  requestAnimationFrame(() => setTimeout(buildScene, 0));

  let selected: Country | null = null;
  let hover: Country | null = null;
  const panel = createCardPanel(() => select(null));
  root.append(panel.element);

  const H = (): number => root.clientHeight || 1;
  const poseNow = (): Pose => ({ cx: state.center.x, cy: state.center.y, radius: state.diameter / 2, yaw: state.yaw, tilt: state.tilt });
  const discPx = (): { x: number; y: number; r: number } => ({ x: state.center.x * H(), y: state.center.y * H(), r: (state.diameter / 2) * H() });
  const countryAt = (xPicture: number, yPicture: number): Country | null => {
    const at = lonLatAt(poseNow(), xPicture, yPicture);
    return at ? getAtlas().at(at[0], at[1]) : null;
  };

  function select(c: Country | null): void {
    selected = c;
    if (c) {
      machine.faceTo(c.centre[0], c.centre[1]);
      panel.show(factCard(getAtlas(), c));
      panel.place(discPx(), { w: root.clientWidth, h: H() });
    } else {
      panel.hide();
    }
    root.dataset.country = c ? titleOf(c) : '';
    chipSoon = true;
  }
  let chipSoon = false;

  // ---------------------------------------------------------------- what the page is told

  const post = (message: Record<string, unknown>): void => window.parent?.postMessage({ source: 'hand-globe', ...message }, '*');
  let lastZones = '';
  let lastReport = '';
  /** Where in the window the mouse belongs to this frame: the globe, the card about a country, or all of it in camera view. */
  const zones = (): Zone[] => {
    if (root.dataset.view === 'camera') return [{ l: 0, t: 0, rt: root.clientWidth, b: H() }];
    const out: Zone[] = [];
    if (state.visible) out.push(discPx());
    if (panel.shown) {
      const b = panel.element.getBoundingClientRect();
      out.push({ l: b.left, t: b.top, rt: b.right, b: b.bottom });
    }
    return out;
  };
  const inside = (x: number, y: number, shapes: Zone[] = zones()): boolean =>
    shapes.some((s) => ('r' in s ? Math.hypot(x - s.x, y - s.y) <= s.r : x >= s.l && x <= s.rt && y >= s.t && y <= s.b));
  const report = (): void => {
    const shapes = zones();
    const key = JSON.stringify(shapes.map((s) => Object.values(s).map((n) => Math.round(n))));
    if (key !== lastZones) {
      lastZones = key;
      post({ type: 'zone', shapes });
    }
    const info = JSON.stringify({ open: state.visible, camera: root.dataset.view === 'camera', hasCamera: cameraOn });
    if (info !== lastReport) {
      lastReport = info;
      post({ type: 'state', ...JSON.parse(info) });
    }
  };

  // ---------------------------------------------------------------- the mouse

  let drag: { id: number; sx: number; sy: number; x: number; y: number; moved: boolean; moves: boolean; samples: { t: number; x: number }[] } | null = null;
  let pointer: { x: number; y: number } | null = null;
  let pointerDirty = false;

  const release = (): void => {
    pointer = null;
    hover = null;
    document.documentElement.style.cursor = '';
    post({ type: 'release' });
  };

  window.addEventListener('pointerdown', (e: PointerEvent) => {
    if (panel.element.contains(e.target as Node) || (e.button !== 0 && e.button !== 1)) return;
    if (!state.visible) return;
    const d = discPx();
    if (root.dataset.view !== 'camera' && Math.hypot(e.clientX - d.x, e.clientY - d.y) > d.r) return;
    e.preventDefault();
    drag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY, moved: false, moves: e.shiftKey || e.button === 1, samples: [{ t: performance.now(), x: e.clientX }] };
    root.setPointerCapture(e.pointerId);
    document.documentElement.style.cursor = 'grabbing';
    machine.turn(0, 0); // taking hold of it stops it
  });

  window.addEventListener('pointermove', (e: PointerEvent) => {
    if (drag && e.pointerId === drag.id) {
      if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 4) return; // still a click
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      drag.moved = true;
      drag.x = e.clientX;
      drag.y = e.clientY;
      if (drag.moves) machine.moveBy(dx / H(), dy / H());
      else {
        // At the middle of the globe the surface follows the pointer one for one: an arc of one radius is one radian.
        const r = discPx().r;
        machine.turn(dx / r, dy / r);
        const now = performance.now();
        drag.samples.push({ t: now, x: e.clientX });
        while (drag.samples.length > 2 && now - drag.samples[0].t > 120) drag.samples.shift();
      }
      return;
    }
    if (!inside(e.clientX, e.clientY)) {
      release(); // the frame only has the mouse while it is over the globe or the card
      return;
    }
    pointer = { x: e.clientX, y: e.clientY };
    pointerDirty = true;
  });

  const endDrag = (e: PointerEvent): void => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    try {
      root.releasePointerCapture(e.pointerId);
    } catch {
      // already released
    }
    if (!d.moved) {
      const hit = countryAt(e.clientX / H(), e.clientY / H());
      select(hit && hit !== selected ? hit : null);
    } else if (!d.moves) {
      // A drag let go while still moving carries on turning, and slows to a stop.
      const recent = d.samples.filter((s) => performance.now() - s.t <= 90);
      if (recent.length >= 2) {
        const first = recent[0];
        const last = recent[recent.length - 1];
        const v = ((last.x - first.x) / Math.max(1, last.t - first.t)) * 1000; // pixels per second
        if (Math.abs(v) / discPx().r > 0.4) machine.fling(v / discPx().r);
      }
    }
    if (!inside(e.clientX, e.clientY)) release();
    else {
      pointer = { x: e.clientX, y: e.clientY };
      pointerDirty = true;
    }
  };
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);
  document.documentElement.addEventListener('pointerleave', () => {
    if (!drag) release();
  });
  window.addEventListener('contextmenu', (e) => e.preventDefault());

  window.addEventListener(
    'wheel',
    (e: WheelEvent) => {
      if (!state.visible) return;
      e.preventDefault();
      const pixels = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
      // A pinch on a trackpad arrives as a wheel with the control key down, in smaller steps.
      machine.resizeBy(Math.exp(-pixels * (e.ctrlKey ? 0.01 : 0.0015)));
    },
    { passive: false },
  );

  /** Escape puts the card away; with none out, it closes the globe. The page sends it here as a command, and it also arrives directly when this frame has the focus. */
  const escape = (): void => {
    if (selected) select(null);
    else post({ type: 'close' });
  };
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') escape();
  });

  // ---------------------------------------------------------------- sizing

  const resize = (): void => {
    const w = root.clientWidth;
    const h = root.clientHeight;
    if (!w || !h) return;
    viewAspect = w / h;
    scene?.resize(w, h, window.devicePixelRatio || 1);
    rig.setViewAspect(viewAspect);
    machine.setAspect(viewAspect);
    shadowKey = '';
    if (selected) panel.place(discPx(), { w, h });
  };
  new ResizeObserver(resize).observe(root);
  resize();

  // ---------------------------------------------------------------- the camera

  /** Hands from the tracker: the gestures see every result as it arrives, whatever the frame rate is. */
  const feed = (hands: RawHandLike[]): void => {
    const now = performance.now();
    rig.push(now, hands);
    state = machine.update(rig.frame(now));
  };

  const onResult = (result: RawResult): void => {
    // With scripted hands in a test, the camera's own (empty) results would wipe them out again.
    if (!cameraOn || testMode) return;
    feed(result.hands.map((h) => ({ label: h.label, score: h.score, lm: h.lm })));
  };

  const onTrackerEvent = (event: TrackerEvent): void => {
    if (event.type === 'ready') {
      trackerReady = true;
      status = '';
    } else {
      trackerReady = false;
      setError(event.message);
    }
  };

  /** Some sites forbid the camera to any page embedded in them, whatever the frame asks for. */
  const cameraForbiddenHere = (): boolean => {
    const doc = document as unknown as { permissionsPolicy?: { allowsFeature?: (f: string) => boolean }; featurePolicy?: { allowsFeature?: (f: string) => boolean } };
    return (doc.permissionsPolicy ?? doc.featurePolicy)?.allowsFeature?.('camera') === false;
  };

  const startLoop = (): void => {
    const tick = (): void => {
      if (!cameraOn || !tracker) return;
      void tracker.submit(video, TRACKER);
      if ('requestVideoFrameCallback' in video) video.requestVideoFrameCallback(tick);
      else requestAnimationFrame(tick);
    };
    if ('requestVideoFrameCallback' in video) video.requestVideoFrameCallback(tick);
    else requestAnimationFrame(tick);
  };

  async function startCamera(): Promise<void> {
    if (cameraForbiddenHere()) {
      setError('This site does not allow embedded pages to use the camera, so the globe cannot run here. The mouse still works.');
      return;
    }
    status = 'Starting the camera…';
    try {
      const info = await openCamera(video);
      cameraOn = true;
      rig = new HandRig(info.width / info.height, viewAspect);
      machine.resetHands();
      taps.reset();
      root.dataset.source = 'camera';
      if (!tracker) {
        tracker = new Tracker(onResult, onTrackerEvent);
        tracker.configure(TRACKER);
        status = 'Loading the hand model (about 22 MB the first time)…';
      } else {
        status = trackerReady ? '' : 'Loading the hand model…';
      }
      startLoop();
    } catch (error) {
      cameraOn = false;
      status = '';
      setError((error instanceof CameraError ? error.message : `The camera could not start: ${String(error)}`) + ' The mouse still works.');
    }
  }

  window.addEventListener('beforeunload', () => {
    if (cameraOn) closeCamera(video);
  });

  // ---------------------------------------------------------------- messages from the page

  /** Set when the page that embedded this one answers: a bookmark from before the mouse was added never does. */
  let hello = false;

  const toggleOpen = (): void => {
    if (state.visible) {
      select(null);
      machine.hide();
    } else {
      machine.show(undefined, OPEN_DIAMETER);
    }
  };

  window.addEventListener('message', (e: MessageEvent) => {
    const data = e.data as { source?: string; cmd?: string; hands?: RawHandLike[] } | null;
    if (!data) return;
    if (e.source === window.parent && data.source === 'hand-globe-host') {
      if (data.cmd === 'help') pinnedHelp = !pinnedHelp;
      else if (data.cmd === 'toggle') toggleOpen();
      else if (data.cmd === 'camera') {
        if (cameraOn) root.dataset.view = root.dataset.view === 'camera' ? 'page' : 'camera';
      } else if (data.cmd === 'escape') escape();
      else if (data.cmd === 'hello') hello = true;
    } else if (testMode && data.source === 'hand-globe-test' && Array.isArray(data.hands)) {
      feed(data.hands);
    }
  });

  // ---------------------------------------------------------------- every drawn frame

  const frame = (now: number): void => {
    const dt = Math.min(0.1, Math.max(0.001, (now - lastFrame) / 1000));
    lastFrame = now;
    rig.tick(now);
    const fr = rig.frame(now);
    state = machine.update(fr);
    machine.setPaused(selected !== null || pointer !== null || drag !== null);

    // A quick pinch with one hand picks the country under it.
    const tap = taps.update(fr);
    if (tap && testMode) root.dataset.lastTap = `${tap.x.toFixed(4)},${tap.y.toFixed(4)}`;
    if (tap && state.visible && Math.hypot(tap.x - state.center.x, tap.y - state.center.y) <= state.diameter / 2) {
      const hit = countryAt(tap.x, tap.y);
      select(hit && hit !== selected ? hit : null);
    }

    // Which country the pointer is over, worked out once a frame however many moves came in.
    if (pointerDirty) {
      pointerDirty = false;
      hover = pointer && !drag && state.visible ? countryAt(pointer.x / H(), pointer.y / H()) : null;
      if (pointer && !drag) {
        const over = state.visible && Math.hypot(pointer.x - discPx().x, pointer.y - discPx().y) <= discPx().r;
        document.documentElement.style.cursor = over ? (hover ? 'pointer' : 'grab') : '';
      }
    }

    const pose = poseNow();
    // The globe is drawn while it is open (it is never quite still: a light travels round it), while it fades, and once to wipe it away. A hidden globe costs nothing.
    if (scene && (scene.needsFrame(state.visible) || scene.isFading(state.visible))) {
      scene.render({ visible: state.visible, center: state.center, diameter: state.diameter, yaw: state.yaw, tilt: state.tilt }, now);
    }

    // The hand outlines and the picked country share one layer. It is drawn only while there is something on it.
    const handsOn = !!(rig.seen.L || rig.seen.R);
    const hudOn = handsOn || ((selected !== null || hover !== null) && state.visible);
    if (hudOn || hudWasOn) {
      drawHud(
        hudCanvas,
        { hands: handsOn ? rig.seen : {}, frame: fr, state, viewAspect },
        (ctx, k) => {
          if (!state.visible || (!selected && !hover)) return;
          const marker = drawHighlight(ctx, pose, k, { selected, hover }, now, reduce);
          // A line from the place picked out to the card about it.
          if (marker && selected && panel.shown) {
            const b = panel.element.getBoundingClientRect();
            const toX = b.left + b.width / 2 < marker.x ? b.right : b.left;
            const toY = Math.max(b.top + 14, Math.min(b.bottom - 14, marker.y));
            ctx.save();
            ctx.beginPath();
            ctx.moveTo(marker.x, marker.y);
            ctx.lineTo(toX, toY);
            ctx.lineWidth = 3;
            ctx.strokeStyle = 'rgba(2,10,24,0.45)';
            ctx.stroke();
            ctx.lineWidth = 1.4;
            ctx.strokeStyle = 'rgba(214,252,246,0.85)';
            ctx.stroke();
            ctx.restore();
          }
        },
      );
      hudWasOn = hudOn;
    }

    // A soft shadow under the globe, so it stands out on a white page. It fades with the globe, and is drawn only while it changes.
    const target = state.visible ? 1 : 0;
    shadowAmount = reduce ? target : shadowAmount + (target - shadowAmount) * (1 - Math.exp(-dt / 0.11));
    const key = `${shadowAmount.toFixed(3)}|${state.center.x.toFixed(4)}|${state.center.y.toFixed(4)}|${state.diameter.toFixed(4)}`;
    if (key !== shadowKey) {
      shadowKey = key;
      const sc = prepare(shadowCanvas);
      if (sc && shadowAmount > 0.01) {
        const r = state.diameter / 2;
        const x = state.center.x * sc.k;
        const y = (state.center.y + r * 0.07) * sc.k;
        const g = sc.ctx.createRadialGradient(x, y, r * sc.k * 0.92, x, y, r * sc.k * 1.14);
        g.addColorStop(0, `rgba(0,0,0,${0.12 * shadowAmount})`);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        sc.ctx.fillStyle = g;
        sc.ctx.fillRect(x - r * sc.k * 1.3, y - r * sc.k * 1.3, r * sc.k * 2.6, r * sc.k * 2.6);
      }
    }

    if (selected && state.changed) panel.place(discPx(), { w: root.clientWidth, h: H() });

    // The card shows the steps until the globe is open, and again whenever the page's "How to use" button asks.
    const showCard = (pinnedHelp || !state.visible) && errorLine.hidden;
    card.dataset.show = String(showCard);
    // On its own the card shows every step by its title and the step you are on in full. Asked for, it shows everything.
    card.dataset.expanded = String(pinnedHelp);
    const current = state.mode === 'idle' ? (state.visible ? -1 : 0) : STEPS.findIndex((s) => s.mode === state.mode);
    items.forEach((li, i) => (i === current ? li.setAttribute('aria-current', 'step') : li.removeAttribute('aria-current')));

    // The line under the globe: what is happening, or, once the card is out of the way, the next thing to do.
    let text = status;
    const hands = handsOn;
    if (!text && cameraOn && trackerReady && !hands && !state.visible) text = 'Press Open globe, or show both hands to the camera.';
    else if (!text && state.visible && !selected && !showCard) text = hands || state.mode !== 'idle' ? stepFor(state.mode).hint : MOUSE_STEP.hint;
    if (text !== lastChip || chipSoon) {
      chipSoon = false;
      lastChip = text;
      chip.textContent = text;
    }
    root.dataset.globe = state.visible ? state.mode : 'hidden';
    if (testMode) {
      root.dataset.yaw = state.yaw.toFixed(4);
      root.dataset.tilt = state.tilt.toFixed(4);
      root.dataset.diameter = state.diameter.toFixed(4);
      root.dataset.renders = String(scene?.renders ?? 0);
      root.dataset.hover = hover ? titleOf(hover) : '';
      root.dataset.aiming = String(state.aiming);
      root.dataset.spin = state.spin.toFixed(4);
      root.dataset.cx = state.center.x.toFixed(4);
      root.dataset.cy = state.center.y.toFixed(4);
    }
    report();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  void startCamera();
  post({ type: 'ready' });
  window.setTimeout(() => {
    if (hello) return;
    // The old bookmark cannot pass the mouse to this frame and has none of the new buttons, so the card would tell people to press a button that is not there.
    setError(`This bookmark is from an older version, so the mouse and the new buttons cannot work. Open ${location.origin}${location.pathname} and drag the new Hand globe button to your bookmarks bar.`);
  }, 1500);
}
