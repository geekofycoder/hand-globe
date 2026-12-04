// Checks of the Google Meet part, in Chrome with its test camera, against a stand-in for Meet that sends the same two security
// policies Meet sends (a script-src with a nonce and 'strict-dynamic', and require-trusted-types-for 'script', as fetched from
// https://meet.google.com/ on 3 December 2026). The real bookmark code runs on it. What it shows: the Meet script loads under
// those rules, the camera Meet asks for is replaced, MediaPipe loads on the page's own thread, and the globe, the picked country,
// its card and the hands all reach the video that is sent.
//
// It cannot show that it works on Meet itself, which needs a signed-in call. Run: npm run test:meet (npm run build first).
// SITE_URL runs it against a published copy. SHOTS saves screenshots. CHROME is the path to Chrome.
import { chromium } from 'playwright-core';
import http from 'node:http';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIST = fileURLToPath(new URL('../dist/', import.meta.url));
if (!process.env.SITE_URL && !existsSync(join(DIST, 'meet.js'))) {
  console.error('There is no build yet. Run `npm run build` first.');
  process.exit(1);
}
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const SHOTS = process.env.SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const { bookmarkletCode } = await import(new URL('../src/bookmarklet.ts', import.meta.url).href);
const { poseHand } = await import(new URL('../src/globe/synthetic.ts', import.meta.url).href);
const { buildAtlas } = await import(new URL('../src/globe/geo.ts', import.meta.url).href);
const atlas = buildAtlas(JSON.parse(readFileSync(new URL('../node_modules/world-atlas/countries-50m.json', import.meta.url), 'utf8')));

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.json': 'application/json', '.task': 'application/octet-stream' };
const listen = (server) => new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));

// The site the bookmark loads from. Another address from the "Meet" page, so these are cross-origin downloads, as on Meet.
const site = http.createServer((req, res) => {
  const path = new URL(req.url, 'http://x').pathname;
  try {
    const body = readFileSync(join(DIST, path.slice(1)));
    res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream', 'access-control-allow-origin': '*' });
    res.end(body);
  } catch {
    res.writeHead(404, { 'access-control-allow-origin': '*' });
    res.end('not found');
  }
});
// The stand-in for Meet: Meet's two policies with a fresh nonce, a video element, and a script that asks for the camera when told.
const meet = http.createServer((req, res) => {
  const nonce = 'N' + Math.random().toString(36).slice(2);
  res.setHeader('content-type', 'text/html; charset=utf-8');
  res.setHeader('content-security-policy', [`script-src 'nonce-${nonce}' 'unsafe-inline' 'unsafe-eval' 'strict-dynamic' https: http:;object-src 'none';base-uri 'self'`, `require-trusted-types-for 'script'`]);
  res.end(`<!doctype html><html><head><meta charset="utf-8"><title>Meet stand-in</title></head><body style="margin:0;background:#202124"><video id="v" autoplay muted playsinline style="width:640px;height:480px"></video><script nonce="${nonce}">
    window.cam = async () => { const s = await navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720 } }); window.stream = s; v.srcObject = s; await v.play(); return s.getVideoTracks()[0].constructor.name; };
    window.camOff = () => { window.stream.getTracks().forEach((t) => t.stop()); v.srcObject = null; };
    window.sample = () => { const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; const x = c.getContext('2d'); x.drawImage(v, 0, 0);
      const d = x.getImageData(0, 0, c.width, c.height).data; let blue = 0, sx = 0, dark = 0;
      for (let i = 0; i < d.length; i += 4) { const r = d[i], g = d[i + 1], b = d[i + 2]; if (b > r + 25 && b > g + 10 && b > 60) { blue++; sx += (i / 4) % c.width; } if (r < 32 && g < 36 && b < 42) dark++; }
      return { w: c.width, h: c.height, blue, cx: blue ? sx / blue : null, dark }; };
  </script></body></html>`);
});
const sitePort = await listen(site);
const meetPort = await listen(meet);
const SITE = (process.env.SITE_URL ?? `http://localhost:${sitePort}`).replace(/\/$/, '');
const MEET = `http://meetlike.localhost:${meetPort}/`;

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
let failed = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`);
  if (!ok) failed++;
};
const waitFor = (p, fn, arg, timeout = 30000) => p.waitForFunction(fn, arg, { timeout, polling: 100 }).then(() => true, () => false);

try {
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 760 }, permissions: ['camera'] });
  const p = await ctx.newPage();
  const problems = [];
  p.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  p.on('console', (m) => {
    const t = m.text();
    if (/TrustedScript|TrustedHTML|requires 'Trusted|Refused to|Content Security Policy|\[Hand globe\]/.test(t)) problems.push(`${m.type()}: ${t}`);
  });
  await p.goto(MEET);

  const panelText = () => p.evaluate(() => document.getElementById('hand-globe-panel')?.shadowRoot?.querySelector('.panel')?.textContent ?? '');
  const panelState = () => p.evaluate(() => document.getElementById('hand-globe-panel')?.shadowRoot?.querySelector('.panel')?.dataset.state ?? '');
  const debug = () => p.evaluate(() => window.__handGlobeDebug?.() ?? null);
  const inPanel = (fn, arg) => p.evaluate(fn, arg);
  const shot = async (name) => {
    if (SHOTS) await p.screenshot({ path: join(SHOTS, `${name}.png`) });
  };

  // ---- the bookmark on Meet
  const code = bookmarkletCode(`${SITE}/overlay.html`, { meetHosts: ['meetlike.localhost'], test: true });
  await p.evaluate(code);
  check('meet: the bookmark adds a panel, and no frame over the page', await waitFor(p, () => !!document.getElementById('hand-globe-panel')) && !(await p.evaluate(() => document.getElementById('hand-globe-frame'))));
  check('meet: the script loaded under the two policies Meet sends (a nonce with strict-dynamic, and Trusted Types)', !!(await debug()), JSON.stringify(await debug()));
  check('meet: before the camera, the panel says it is waiting for it and says what to do', (await panelState()) === 'warn' && /off and on once/.test(await panelText()), await panelText());
  await p.evaluate(code);
  check('meet: clicking the bookmark again does not add a second panel', (await p.locator('#hand-globe-panel').count()) === 1);

  // ---- moving the panel, as in Gesture Reactions for Meet: drag the title bar, click it to fold the panel, arrow keys nudge it
  const box = () => p.evaluate(() => { const c = document.getElementById('hand-globe-panel').shadowRoot.querySelector('.panel'); const r = c.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, closed: c.classList.contains('closed') }; });
  const headAt = () => p.evaluate(() => { const r = document.getElementById('hand-globe-panel').shadowRoot.querySelector('.head').getBoundingClientRect(); return { x: r.left + 40, y: r.top + r.height / 2 }; });
  const dragBy = async (dx, dy) => {
    const h = await headAt();
    await p.mouse.move(h.x, h.y);
    await p.mouse.down();
    for (let i = 1; i <= 8; i++) await p.mouse.move(h.x + (dx * i) / 8, h.y + (dy * i) / 8);
    await p.mouse.up();
    await p.waitForTimeout(100);
  };
  const first = await box();
  await dragBy(300, 200);
  const dragged = await box();
  check('panel: dragging the title bar moves the panel by the distance dragged, and does not fold it', Math.abs(dragged.x - first.x - 300) <= 1 && Math.abs(dragged.y - first.y - 200) <= 1 && !dragged.closed, `from ${Math.round(first.x)},${Math.round(first.y)} to ${Math.round(dragged.x)},${Math.round(dragged.y)}`);
  check('panel: and the spot is remembered', (await p.evaluate(() => localStorage.getItem('hand-globe:panel-position'))) === JSON.stringify({ x: Math.round(dragged.x), y: Math.round(dragged.y) }));
  const hd = await headAt();
  await p.mouse.click(hd.x, hd.y);
  check('panel: a click on the title bar (no drag) folds the panel up, and another opens it', (await box()).closed === true && (await (async () => { const h2 = await headAt(); await p.mouse.click(h2.x, h2.y); return (await box()).closed === false; })()));
  await dragBy(3000, 3000);
  const far = await box();
  check('panel: dragged far past the edge, it stays inside the window', far.x + far.w <= 1000 - 8 + 1 && far.y + far.h <= 760 - 8 + 1 && far.x >= 7 && far.y >= 7, `at ${Math.round(far.x)},${Math.round(far.y)}, ${Math.round(far.w)}x${Math.round(far.h)}`);
  await p.evaluate(() => document.getElementById('hand-globe-panel').shadowRoot.querySelector('.head').focus());
  const k0 = await box();
  await p.keyboard.press('ArrowLeft');
  await p.keyboard.press('ArrowLeft');
  await p.keyboard.press('Shift+ArrowUp');
  const k1 = await box();
  check('panel: with the title bar focused, the arrow keys move it by 16 pixels (60 with Shift)', Math.abs(k1.x - (k0.x - 32)) <= 1 && Math.abs(k1.y - (k0.y - 60)) <= 1, `${Math.round(k1.x - k0.x)}, ${Math.round(k1.y - k0.y)}`);
  await dragBy(-3000, -3000);
  const topLeft = await box();
  check('panel: and it can be put back at the top left', topLeft.x <= 9 && topLeft.y <= 9);
  await dragBy(220, 120); // somewhere recognisable, which the reload at the end looks for
  const placed = await box();

  // ---- the camera
  const trackClass = await p.evaluate(() => window.cam());
  check('meet: the camera Meet gets is a stand-in track, which the page cannot tell from a camera by what it does', trackClass === 'MediaStreamTrackGenerator');
  const playing = await waitFor(p, () => document.getElementById('v').videoWidth > 0 && document.getElementById('v').readyState >= 2);
  check('meet: the video plays, through the stand-in', playing);
  check('meet: the panel sees the camera', await waitFor(p, () => (document.getElementById('hand-globe-panel')?.shadowRoot?.querySelector('.panel')?.textContent ?? '').includes('Loading the hand model') || (document.getElementById('hand-globe-panel')?.shadowRoot?.querySelector('.panel')?.textContent ?? '').includes('Watching for hands')));
  check('meet: MediaPipe loads on the page\'s own thread under those rules (no worker, no script tag), and the hand model starts', await waitFor(p, () => window.__handGlobeDebug?.().model === 'ready', null, 90000), JSON.stringify(await debug()));
  check('meet: the panel then says it is watching for hands', await waitFor(p, () => (document.getElementById('hand-globe-panel')?.shadowRoot?.querySelector('.panel')?.textContent ?? '').includes('Watching for hands')) && (await panelState()) === 'live');
  check('meet: frames are going through it', await waitFor(p, () => window.__handGlobeDebug?.().frames > 10));
  await waitFor(p, () => window.__handGlobeDebug?.().scene === true);

  // ---- the globe in the video
  const before = await p.evaluate(() => window.sample());
  check('meet: with the globe closed, the video is just the camera: nothing blue in it', before.blue < 50, `${before.w}x${before.h}, ${before.blue} blue pixels`);
  await shot('meet-closed');
  await p.evaluate(() => document.getElementById('hand-globe-panel').shadowRoot.querySelector('.main').click());
  check('meet: the panel button opens the globe', await waitFor(p, () => window.__handGlobeDebug?.().visible === true));
  await p.waitForTimeout(1500);
  const open = await p.evaluate(() => window.sample());
  check('meet: and the globe is in the video that is sent', open.blue > 20000, `${open.blue} blue pixels of ${open.w}x${open.h}`);
  await shot('meet-open');

  // The video that is sent is not mirrored, and the person sees a mirror of it. A globe placed on the left of the person's own
  // picture is therefore on the right of the video.
  const place = async (where) => {
    await p.evaluate((w) => [...document.getElementById('hand-globe-panel').shadowRoot.querySelectorAll('.row .small')].find((b) => b.textContent === w).click(), where);
    await p.waitForTimeout(600);
    return p.evaluate(() => window.sample());
  };
  const left = await place('Left');
  const right = await place('Right');
  check('meet: "Left" (as the person sees themselves) puts the globe on the right of the video that is sent, and "Right" on the left', left.cx > left.w / 2 + 100 && right.cx < right.w / 2 - 100, `left -> x ${Math.round(left.cx)}, right -> x ${Math.round(right.cx)} of ${left.w}`);
  await place('Centre');

  // ---- a country, from the panel
  await p.evaluate(() => {
    const root = document.getElementById('hand-globe-panel').shadowRoot;
    const i = root.querySelector('input:not([type])');
    i.value = 'Brazil';
    i.dispatchEvent(new Event('change'));
  });
  check('meet: typing a country in the panel picks it, and the panel shows its facts in readable form', await waitFor(p, () => window.__handGlobeDebug?.().selected === 'Brazil') && /Brasília/.test(await panelText()) && /One of the 5 largest countries/.test(await panelText()), (await panelText()).slice(0, 120));
  const want = atlas.byName.get('Brazil').centre;
  check("meet: the globe turns to face the country, in the video: the longitude and latitude at the middle of the globe, as the video shows it, are Brazil's own", await waitFor(p, (w) => { const f = window.__handGlobeDebug?.().facing; return !!f && Math.abs(f[0] - w[0]) < 0.5 && Math.abs(f[1] - w[1]) < 0.5; }, want, 8000), `${(await debug()).facing.map((x) => x.toFixed(1))} against ${want.map((x) => x.toFixed(1))}`);
  await p.waitForTimeout(800);
  const picked = await p.evaluate(() => window.sample());
  check("meet: and its card is drawn in the video, beside the globe (a dark panel that Earth's colours do not make)", picked.dark > open.dark + 15000, `${open.dark} -> ${picked.dark} dark pixels`);
  await shot('meet-selected');
  await p.evaluate(() => [...document.getElementById('hand-globe-panel').shadowRoot.querySelectorAll('button')].find((b) => b.textContent === 'Clear').click());
  check('meet: Clear puts the country away', await waitFor(p, () => window.__handGlobeDebug?.().selected === null));

  // ---- hands: the same gestures as on the page bookmark
  await p.evaluate(() => document.getElementById('hand-globe-panel').shadowRoot.querySelector('.main').click()); // hide it
  await waitFor(p, () => window.__handGlobeDebug?.().visible === false);
  const aspect = await p.evaluate(() => document.getElementById('v').videoWidth / document.getElementById('v').videoHeight);
  const M = aspect / 2;
  const K = (t, pose, x, y) => ({ t, pose, x, y });
  const L = [K(0, 'open', -0.6, 0.8), K(0.4, 'open', -0.6, 0.8), K(0.9, 'open', -0.06, 0.5), K(1.0, 'pinch', -0.05, 0.5), K(2.0, 'pinch', -0.05, 0.5), K(2.9, 'pinch', -0.3, 0.5)];
  const R = [K(0, 'open', 0.6, 0.8), K(0.4, 'open', 0.6, 0.8), K(0.9, 'open', 0.06, 0.5), K(1.0, 'pinch', 0.05, 0.5), K(2.0, 'pinch', 0.05, 0.5), K(2.9, 'pinch', 0.3, 0.5)];
  const at = (keys, t) => {
    let i = -1;
    keys.forEach((k, n) => k.t <= t && (i = n));
    if (i < 0) return null;
    const a = keys[i];
    const b = keys[i + 1];
    if (!b || b.pose !== a.pose) return a;
    const u = (t - a.t) / (b.t - a.t);
    return { ...a, x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u };
  };
  for (let t = 0; t <= 3.4; t += 0.066) {
    const hands = [];
    for (const [label, keys] of [['Left', L], ['Right', R]]) {
      const k = at(keys, t);
      if (k) hands.push(poseHand(k.pose, { x: M + k.x, y: k.y }, label, aspect));
    }
    await p.evaluate((h) => window.postMessage({ source: 'hand-globe-test', hands: h }, '*'), hands);
    await p.waitForTimeout(55);
  }
  check('meet: pinching with both hands together and pulling them apart opens the globe, as on the page bookmark', await waitFor(p, () => window.__handGlobeDebug?.().visible === true), JSON.stringify(await debug()));
  await p.waitForTimeout(800);
  const byHands = await p.evaluate(() => window.sample());
  check('meet: and it is in the video', byHands.blue > 15000, `${byHands.blue} blue pixels`);
  await shot('meet-hands');

  // ---- the camera is let go of when Meet stops it, so the light goes off
  await p.evaluate(() => window.camOff());
  check('meet: when Meet stops the camera, the real camera is let go of, and the panel says it is waiting again', await waitFor(p, () => window.__handGlobeDebug?.().camera === false) && (await waitFor(p, () => (document.getElementById('hand-globe-panel')?.shadowRoot?.querySelector('.panel')?.textContent ?? '').includes('Waiting for your camera'))));

  // ---- the panel comes back where it was put
  await p.goto(MEET);
  await p.evaluate(code);
  check('panel: after a reload, the bookmark brings the panel back where it was left', await waitFor(p, () => !!document.getElementById('hand-globe-panel')) && Math.abs((await box()).x - placed.x) <= 1 && Math.abs((await box()).y - placed.y) <= 1, `${Math.round((await box()).x)},${Math.round((await box()).y)} against ${Math.round(placed.x)},${Math.round(placed.y)}`);

  check('meet: no security-policy or Trusted Types complaints, and no errors, from start to finish', problems.length === 0, problems.slice(0, 4).join(' | '));
} finally {
  await browser.close();
  site.close();
  meet.close();
}
console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
