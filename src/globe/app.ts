import '../overlay.css';
import { CameraError, closeCamera, openCamera } from '../capture/camera.ts';
import { Tracker } from '../capture/tracker.ts';
import type { RawResult, TrackerEvent, TrackerSettings } from '../capture/tracker.ts';
import { prepare } from '../common/draw.ts';
import type { RawHandLike } from '../common/hand-input.ts';
import { GestureMachine } from './gestures.ts';
import type { GlobeState } from './gestures.ts';
import { STEPS, stepFor } from './guidance.ts';
import { HandRig } from './hand-rig.ts';
import { drawHud } from './hud.ts';
import { GlobeScene } from './scene.ts';

const TRACKER: TrackerSettings = { confidence: 0.6, frameWidth: 640, delegate: 'CPU' };

/**
 * The globe, drawn over the page that embeds this one: a transparent layer, with the camera used only to find the hands.
 * The page that embeds it sends two commands (see bookmarklet.ts): show or hide the instructions card, which is all it can do.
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
      <ol></ol>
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
  const items = STEPS.map((step) => {
    const li = document.createElement('li');
    const title = document.createElement('strong');
    title.textContent = step.title;
    const text = document.createElement('span');
    text.textContent = step.text;
    li.append(title, text);
    return li;
  });
  card.querySelector('ol')!.append(...items);

  /** Scripted hands can be fed in by the browser checks, but only when the frame's own address says `?test=1`. The bookmark never does. */
  const testMode = new URLSearchParams(location.search).get('test') === '1';

  const setError = (text: string | null): void => {
    errorLine.textContent = text ?? '';
    errorLine.hidden = !text;
  };

  let viewAspect = 16 / 9;
  let cameraOn = false;
  let rig = new HandRig(viewAspect, viewAspect);
  const machine = new GestureMachine(viewAspect);
  let state: GlobeState = machine.update(rig.frame(0));
  let status = '';
  let lastChip = '';
  let pinnedHelp = false;
  let shadowAmount = 0;
  let lastFrame = performance.now();
  let trackerReady = false;
  let tracker: Tracker | null = null;

  let scene: GlobeScene | null = null;
  try {
    scene = new GlobeScene(glCanvas);
  } catch {
    setError('This browser could not start WebGL, so the globe cannot be drawn.');
  }

  /** Hands from the tracker: the gestures see every result as it arrives, whatever the frame rate is. */
  const feed = (hands: RawHandLike[]): void => {
    const now = performance.now();
    rig.push(now, hands);
    state = machine.update(rig.frame(now));
  };

  const resize = (): void => {
    const w = root.clientWidth;
    const h = root.clientHeight;
    if (!w || !h) return;
    viewAspect = w / h;
    scene?.resize(w, h, window.devicePixelRatio || 1);
    rig.setViewAspect(viewAspect);
    machine.setAspect(viewAspect);
  };
  new ResizeObserver(resize).observe(root);
  resize();

  // ---------------------------------------------------------------- the camera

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
      setError('This site does not allow embedded pages to use the camera, so the globe cannot run here.');
      return;
    }
    status = 'Starting the camera…';
    try {
      const info = await openCamera(video);
      cameraOn = true;
      rig = new HandRig(info.width / info.height, viewAspect);
      machine.reset();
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
      setError(error instanceof CameraError ? error.message : `The camera could not start: ${String(error)}`);
    }
  }

  window.addEventListener('beforeunload', () => {
    if (cameraOn) closeCamera(video);
  });

  // ---------------------------------------------------------------- messages

  window.addEventListener('message', (e: MessageEvent) => {
    const data = e.data as { source?: string; cmd?: string; hands?: RawHandLike[] } | null;
    if (!data) return;
    if (e.source === window.parent && data.source === 'hand-globe-host' && data.cmd === 'help') {
      pinnedHelp = !pinnedHelp;
    } else if (testMode && data.source === 'hand-globe-test' && Array.isArray(data.hands)) {
      feed(data.hands);
    }
  });

  // ---------------------------------------------------------------- every drawn frame

  const frame = (now: number): void => {
    const dt = Math.min(0.1, Math.max(0.001, (now - lastFrame) / 1000));
    lastFrame = now;
    rig.tick(now);
    state = machine.update(rig.frame(now));
    scene?.render({ visible: state.visible, center: state.center, diameter: state.diameter, yaw: state.yaw, tilt: state.tilt }, now);
    drawHud(hudCanvas, { hands: rig.seen, frame: rig.frame(now), state, viewAspect });

    // A soft shadow under the globe, so it stands out on a white page. It fades with the globe.
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const target = state.visible ? 1 : 0;
    shadowAmount = reduce ? target : shadowAmount + (target - shadowAmount) * (1 - Math.exp(-dt / 0.11));
    const sc = prepare(shadowCanvas);
    if (sc && shadowAmount > 0.01) {
      const r = state.diameter / 2;
      const x = state.center.x * sc.k;
      const y = (state.center.y + r * 0.07) * sc.k;
      const g = sc.ctx.createRadialGradient(x, y, r * sc.k * 0.9, x, y, r * sc.k * 1.2);
      g.addColorStop(0, `rgba(0,0,0,${0.3 * shadowAmount})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      sc.ctx.fillStyle = g;
      sc.ctx.fillRect(0, 0, sc.w, sc.h);
    }

    // The card shows the steps until the globe is open, and again whenever the page's "How to use" button asks.
    const showCard = (pinnedHelp || !state.visible) && errorLine.hidden;
    card.dataset.show = String(showCard);
    // On its own the card shows every step by its title and the step you are on in full. Asked for, it shows everything.
    card.dataset.expanded = String(pinnedHelp);
    const current = STEPS.indexOf(stepFor(state.mode));
    items.forEach((li, i) => (i === current ? li.setAttribute('aria-current', 'step') : li.removeAttribute('aria-current')));

    // The line under the globe: what is happening, or, once the card is out of the way, the next thing to do.
    let text = status;
    if (!text && cameraOn && trackerReady && !rig.seen.L && !rig.seen.R && state.mode === 'idle') text = 'Show both hands to the camera.';
    else if (!text && cameraOn && !showCard) text = stepFor(state.mode).hint;
    if (text !== lastChip) {
      lastChip = text;
      chip.textContent = text;
    }
    root.dataset.globe = state.visible ? state.mode : 'hidden';
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  void startCamera();
  window.parent?.postMessage({ source: 'hand-globe', type: 'ready' }, '*');
}
