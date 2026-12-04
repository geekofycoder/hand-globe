// Browser checks, with Chrome and its test camera: the instructions page, the bookmarklet over four kinds of page, the globe
// driven by scripted hands and by the mouse, the country cards, and the camera view. It serves the built site (npm run build first) and some host pages by itself.
// Run: npm run test:browser      Set CHROME to the path of Chrome if it is not in the usual place.
// Set SHOTS to a folder to also save screenshots there. Set SITE_URL (for example https://geekofycoder.github.io/hand-globe)
// to run the same checks against a published copy instead of the local build.
import { chromium } from 'playwright-core';
import http from 'node:http';
import zlib from 'node:zlib';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIST = fileURLToPath(new URL('../dist/', import.meta.url));
if (!process.env.SITE_URL && !existsSync(join(DIST, 'overlay.html'))) {
  console.error('There is no build yet. Run `npm run build` first.');
  process.exit(1);
}
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const SHOTS = process.env.SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const { bookmarkletCode } = await import(new URL('../src/bookmarklet.ts', import.meta.url).href);
const { poseHand } = await import(new URL('../src/globe/synthetic.ts', import.meta.url).href);
const { project } = await import(new URL('../src/globe/view.ts', import.meta.url).href);
const { facing } = await import(new URL('../src/globe/view.ts', import.meta.url).href);
const { buildAtlas } = await import(new URL('../src/globe/geo.ts', import.meta.url).href);
const atlas = buildAtlas(JSON.parse(readFileSync(new URL('../node_modules/world-atlas/countries-50m.json', import.meta.url), 'utf8')));

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.json': 'application/json', '.task': 'application/octet-stream' };
const listen = (server) => new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));

// The built site.
const site = http.createServer((req, res) => {
  const path = new URL(req.url, 'http://x').pathname;
  try {
    const body = readFileSync(join(DIST, path.slice(1)));
    res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end('not found');
  }
});
// Pages on another address, standing in for the sites the bookmark is used on.
const page = (title, head, style) => `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title>${head}<style>body{margin:0;font:16px/1.6 Georgia,serif;${style}}header{padding:24px 40px;background:#c0392b;color:#fff;font:700 28px system-ui}main{max-width:720px;margin:24px auto;padding:0 20px}button{font:600 16px system-ui;padding:10px 18px}</style></head><body><header>Example News: ${title}</header><main><h1>The week in review</h1><p>Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.</p><p><button id="count" onclick="this.textContent='Clicked '+(++window.n)">Click me</button></p><p>Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur.</p></main><script>window.n=0</script></body></html>`;
const host = http.createServer((req, res) => {
  const h = { 'content-type': 'text/html; charset=utf-8' };
  if (req.url === '/plain') (res.writeHead(200, h), res.end(page('plain', '', 'background:#fff;color:#222')));
  else if (req.url === '/dark') (res.writeHead(200, h), res.end(page('dark scheme', '<meta name="color-scheme" content="dark">', 'background:#101418;color:#dde;color-scheme:dark')));
  else if (req.url === '/csp') (res.writeHead(200, { ...h, 'content-security-policy': "default-src 'self' 'unsafe-inline'; frame-src 'none'" }), res.end(page('frame-src none', '', 'background:#fff;color:#222')));
  else if (req.url === '/nocam') (res.writeHead(200, { ...h, 'permissions-policy': 'camera=()' }), res.end(page('camera forbidden', '', 'background:#fff;color:#222')));
  else (res.writeHead(404), res.end('not found'));
});
const sitePort = await listen(site);
const hostPort = await listen(host);
const SITE = (process.env.SITE_URL ?? `http://localhost:${sitePort}`).replace(/\/$/, '');
// The page the bookmark is used on is on another SITE from the globe, as on every real page. (Two ports on "localhost" are one site, so
// Chrome would put the frame in the same process, which behaves differently: that hid a difference in how soon the frame receives the
// mouse after the page hands it over, until the checks were run against the published site.)
const HOST = `http://host.test:${hostPort}`;

// host.test is mapped to this machine. It is not a secure origin, and a frame is a secure context only if every page above it is, so it is allowed explicitly.
const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--host-resolver-rules=MAP host.test 127.0.0.1', `--unsafely-treat-insecure-origin-as-secure=${HOST}`],
});
let failed = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`);
  if (!ok) failed++;
};
const errors = [];
const open = async (url, opts = {}) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, permissions: ['camera'], ...opts });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(`${url}: ${e.message}`));
  await p.goto(url);
  return { ctx, p };
};
const shot = async (p, name) => {
  if (SHOTS) await p.screenshot({ path: join(SHOTS, `${name}.png`) });
};
/** The frame the bookmark added. Over a network its address is not set the instant the element exists, so wait for it. */
const frameOf = async (p) => {
  for (let i = 0; i < 150; i++) {
    const f = p.frames().find((x) => x !== p.mainFrame() && x.url().includes('overlay.html'));
    if (f) return f;
    await p.waitForTimeout(100);
  }
  throw new Error('The globe frame never loaded.');
};
const waitIn = (frame, fn, arg, timeout = 30000) => frame.waitForFunction(fn, arg, { timeout, polling: 100 }).then(() => true, () => false);
const globeIs = (frame, modes) => waitIn(frame, (m) => m.includes(document.getElementById('app')?.dataset.globe), modes);

/** The colour of one pixel of the page, as the person sees it. */
async function pixel(p, x, y) {
  const png = await p.screenshot({ clip: { x, y, width: 1, height: 1 }, type: 'png' });
  let off = 8;
  const idat = [];
  let colour = 2;
  while (off < png.length) {
    const len = png.readUInt32BE(off);
    const type = png.toString('ascii', off + 4, off + 8);
    if (type === 'IHDR') colour = png[off + 8 + 9];
    if (type === 'IDAT') idat.push(png.subarray(off + 8, off + 8 + len));
    off += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  return [raw[1], raw[2], raw[3], colour === 6 ? raw[4] : 255];
}

/** How many pixels of the globe's canvas are drawn, read in the frame it is drawn in (the browser clears it afterwards). */
const globePixels = (frame) =>
  frame.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => {
          const c = document.querySelector('.gl-canvas');
          const g = document.createElement('canvas');
          g.width = c.width;
          g.height = c.height;
          const x = g.getContext('2d');
          x.drawImage(c, 0, 0);
          const d = x.getImageData(0, 0, g.width, g.height).data;
          let on = 0;
          for (let i = 3; i < d.length; i += 4) if (d[i] > 40) on++;
          resolve(on);
        }),
      ),
  );

/** Places to look for, with the name the map and the card use for each. */
const CANDIDATES = [
  ['Brazil', -52, -10, 'Brazil'], ['United States of America', -100, 39, 'United States'], ['India', 78, 22, 'India'], ['Russia', 95, 62, 'Russia'],
  ['China', 103, 36, 'China'], ['Australia', 134, -25, 'Australia'], ['Egypt', 30, 27, 'Egypt'], ['South Africa', 25, -29, 'South Africa'],
  ['Mexico', -102, 23, 'Mexico'], ['Canada', -100, 58, 'Canada'],
];
/** Where a longitude and latitude are on the screen now, worked out from the globe's own state with the same maths the scene uses. */
async function screenOf(frame, lon, lat) {
  const st = await frame.evaluate(() => ({ yaw: +app.dataset.yaw, tilt: +app.dataset.tilt, d: +app.dataset.diameter, cx: +app.dataset.cx, cy: +app.dataset.cy, h: innerHeight }));
  const at = project({ cx: st.cx, cy: st.cy, radius: st.d / 2, yaw: st.yaw, tilt: st.tilt }, lon, lat);
  return { x: at.x * st.h, y: at.y * st.h, depth: at.depth };
}
/**
 * Clicks the most face-on of the places above and returns it, or null if no country was picked. The pointer rests on the
 * globe first, which holds its slow turn still. A globe that is still coasting moves between looking and clicking, so a miss is
 * tried again: the click itself takes hold of it and stops it.
 */
async function pickCountry(p, frame, skip) {
  const st = await frame.evaluate(() => ({ cx: +app.dataset.cx, cy: +app.dataset.cy, h: innerHeight }));
  await p.mouse.move(st.cx * st.h, st.cy * st.h);
  await p.waitForTimeout(120); // the frame's hit-testing follows the page's switch a moment later when the frame is on another site
  await p.mouse.move(st.cx * st.h + 2, st.cy * st.h);
  await p.waitForTimeout(120); // the frame's hit-testing follows the page's switch a moment later when the frame is on another site
  await p.waitForTimeout(150);
  for (let attempt = 0; attempt < 4; attempt++) {
    let best = null;
    for (const c of CANDIDATES) {
      if (c[3] === skip) continue;
      const at = await screenOf(frame, c[1], c[2]);
      if (!best || at.depth > best.at.depth) best = { c, at };
    }
    if ((await frame.evaluate(() => document.getElementById('app').dataset.country)) === best.c[3]) return best.c; // already picked: a click would put it away
    await p.mouse.move(best.at.x, best.at.y);
    await p.waitForTimeout(120); // the frame's hit-testing follows the page's switch a moment later when the frame is on another site
    await p.mouse.move(best.at.x + 1, best.at.y);
    await p.waitForTimeout(120); // the frame's hit-testing follows the page's switch a moment later when the frame is on another site
    await p.mouse.click(best.at.x + 1, best.at.y);
    if (await waitIn(frame, (n) => document.getElementById('app').dataset.country === n, best.c[3], 1500)) return best.c;
  }
  return null;
}

/** Waits until the globe has turned to face this country. The page sets its "aiming" flag a frame after the click, so the flag cannot be trusted to mean "done" this early; the orientation can. */
function waitFacing(frame, name) {
  const f = facing(...atlas.byName.get(name).centre);
  return waitIn(
    frame,
    ([yaw, tilt]) => {
      const a = +document.getElementById('app').dataset.yaw;
      const t = +document.getElementById('app').dataset.tilt;
      const d = ((((a - yaw + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
      return Math.abs(d) < 0.01 && Math.abs(t - tilt) < 0.01;
    },
    [f.yaw, Math.max(-1.3, Math.min(1.3, f.tilt))],
    8000,
  );
}

/**
 * Scripted hands, sent into the frame the way the tracker would (only a frame whose address says ?test=1 listens).
 * Each key is { t, pose, x, y }; x is measured from the middle of the camera's picture.
 */
async function play(frame, cameraAspect, left, right, seconds) {
  const M = cameraAspect / 2;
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
  for (let t = 0; t <= seconds; t += 0.066) {
    const hands = [];
    for (const [label, keys] of [['Left', left], ['Right', right]]) {
      const k = at(keys, t);
      if (k) hands.push(poseHand(k.pose, { x: M + k.x, y: k.y }, label, cameraAspect));
    }
    await frame.evaluate((h) => window.postMessage({ source: 'hand-globe-test', hands: h }, '*'), hands);
    await frame.waitForTimeout(55);
  }
}
const K = (t, pose, x, y) => ({ t, pose, x, y });
/** Hands pinch together in the middle, then pull apart: the globe opens. Ends with both still pinched. */
const OPEN_L = [K(0, 'open', -0.6, 0.8), K(0.4, 'open', -0.6, 0.8), K(0.9, 'open', -0.06, 0.5), K(1.0, 'pinch', -0.05, 0.5), K(2.0, 'pinch', -0.05, 0.5), K(2.9, 'pinch', -0.3, 0.5)];
const OPEN_R = [K(0, 'open', 0.6, 0.8), K(0.4, 'open', 0.6, 0.8), K(0.9, 'open', 0.06, 0.5), K(1.0, 'pinch', 0.05, 0.5), K(2.0, 'pinch', 0.05, 0.5), K(2.9, 'pinch', 0.3, 0.5)];
/** One hand pinches, the other shows two fingers and swipes: it spins. */
const SPIN_L = [K(0, 'open', -0.3, 0.5), K(0.4, 'open', -0.55, 0.62), K(0.7, 'two', -0.55, 0.62), K(1.6, 'two', -0.55, 0.62), K(1.9, 'two', -0.05, 0.62), K(2.6, 'two', -0.05, 0.62)];
const SPIN_R = [K(0, 'open', 0.3, 0.5), K(0.4, 'open', 0.55, 0.8), K(0.6, 'pinch', 0.55, 0.8), K(2.6, 'pinch', 0.55, 0.8)];
const cameraAspectOf = (frame) => frame.evaluate(() => document.querySelector('.gl-video').videoWidth / document.querySelector('.gl-video').videoHeight);

try {
  // ---- the instructions page, opened on its own
  {
    const requests = [];
    const ctx = await browser.newContext({ viewport: { width: 1100, height: 900 }, permissions: ['camera'] });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errors.push(`instructions: ${e.message}`));
    p.on('request', (r) => requests.push(r.url()));
    await p.goto(`${SITE}/overlay.html`);
    await p.waitForSelector('#gestures dt');
    await p.waitForTimeout(1500);
    check('instructions: the page explains the mouse, the hand gestures (five steps and a tap) and the country card in writing', (await p.locator('#mouse dt').count()) === 1 && (await p.locator('#gestures dt').count()) === 6 && /Hand globe/.test(await p.textContent('h1')) && /card about a country/i.test(await p.textContent('body')) && /Camera view/.test(await p.textContent('body')));
    const href = await p.getAttribute('#bookmarklet', 'href');
    check("instructions: the bookmark points at this site's own page", href.startsWith('javascript:') && decodeURIComponent(href).includes(`"${SITE}/overlay.html"`));
    const heavy = requests.filter((u) => /hand_landmarker|vision_wasm|vision_bundle|\/app-/.test(u));
    check('instructions: it does not load the globe, the hand model or the map', heavy.length === 0, heavy.join(' '));
    check('instructions: it shows no globe layer and no demo', (await p.locator('.gl-root').count()) === 0 && !/demo|Show me how/i.test(await p.textContent('body')));
    await shot(p, 'instructions-light');
    await p.setViewportSize({ width: 390, height: 844 });
    check('instructions: no sideways scroll on a phone', await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
    await shot(p, 'instructions-phone');
    await p.setViewportSize({ width: 1100, height: 900 });
    await p.click('#try');
    await p.waitForSelector('#hand-globe-frame', { timeout: 5000 });
    check('instructions: "Try it on this page" opens the globe over the page', true);
    await ctx.close();
    const dark = await open(`${SITE}/overlay.html`, { colorScheme: 'dark', viewport: { width: 1100, height: 900 } });
    await dark.p.waitForSelector('#gestures dt');
    await shot(dark.p, 'instructions-dark');
    await dark.ctx.close();
  }

  // ---- the bookmarklet over two kinds of page, driven by scripted hands
  const testCode = bookmarkletCode(`${SITE}/overlay.html?test=1`);
  for (const route of ['plain', 'dark']) {
    const { ctx, p } = await open(`${HOST}/${route}`);
    await p.evaluate(testCode);
    await p.waitForSelector('#hand-globe-frame');
    const geo = await p.evaluate(() => {
      const f = document.getElementById('hand-globe-frame');
      const r = f.getBoundingClientRect();
      return { w: r.width, h: r.height, pe: getComputedStyle(f).pointerEvents, allow: f.allow, buttons: [...document.querySelectorAll('button')].map((b) => b.textContent) };
    });
    check(`[${route}] a full-window frame, camera allowed, clicks passing through`, geo.w === 1280 && geo.h === 720 && geo.pe === 'none' && geo.allow === 'camera');
    check(`[${route}] the page gets four buttons: Open globe, Camera view, How to use and Close globe`, ['Open globe', 'Camera view', 'How to use', 'Close globe'].every((b) => geo.buttons.includes(b)) && !geo.buttons.includes('Show me how'));
    const frame = await frameOf(p);
    check(`[${route}] the camera starts inside the frame`, await waitIn(frame, () => document.getElementById('app')?.dataset.source === 'camera'));
    const px = await pixel(p, 1000, 40);
    check(`[${route}] the page shows through the frame`, px.slice(0, 3).join() === '192,57,43', px.join());
    const card = await frame.evaluate(() => ({ shown: document.querySelector('.gl-card').dataset.show, current: document.querySelector('.gl-card li[aria-current="step"] strong')?.textContent, steps: document.querySelectorAll('.gl-card li').length }));
    check(`[${route}] before the globe is open, a written card shows the mouse step and the hand steps, and points at the first hand step`, card.shown === 'true' && card.steps === 7 && card.current === 'Bring your hands together', JSON.stringify(card));
    const texts = () => frame.evaluate(() => [...document.querySelectorAll('.gl-card li span')].filter((s) => getComputedStyle(s).display !== 'none').length);
    check(`[${route}] on its own the card is compact: only the mouse step and the step you are on show their full text`, (await texts()) === 2, String(await texts()));
    const bg = await frame.evaluate(() => getComputedStyle(document.querySelector('.gl-card')).backgroundColor);
    check(`[${route}] and it is opaque enough that the page does not show through the text`, /,\s*0\.9[4-9]\)|rgb\(/.test(bg), bg);
    await shot(p, `${route}-card`);

    const camAspect = await cameraAspectOf(frame);
    const opening = play(frame, camAspect, OPEN_L, OPEN_R, 3.4);
    await p.waitForTimeout(2300);
    await shot(p, `${route}-hands`);
    await opening;
    check(`[${route}] pinching together and pulling apart opens the globe`, await globeIs(frame, ['move']));
    check(`[${route}] the card steps aside once it is open`, await waitIn(frame, () => document.querySelector('.gl-card')?.dataset.show === 'false'));
    check(`[${route}] the globe is drawn over the page`, (await globePixels(frame)) > 5000);
    await p.waitForTimeout(500);
    await shot(p, `${route}-open`);
    await p.evaluate(() => { window.pageClicks = 0; document.addEventListener('click', () => window.pageClicks++); });
    await p.mouse.click(60, 600);
    check(`[${route}] a click on the page, away from the globe, still reaches the page`, (await p.evaluate(() => window.pageClicks)) === 1);
    const where = await frame.evaluate(() => ({ cx: +app.dataset.cx, cy: +app.dataset.cy, d: +app.dataset.diameter, h: innerHeight }));
    await p.mouse.move(where.cx * where.h, where.cy * where.h);
    await p.waitForTimeout(120); // the frame's hit-testing follows the page's switch a moment later when the frame is on another site
    await p.mouse.move(where.cx * where.h + 2, where.cy * where.h);
    await p.waitForTimeout(120); // the frame's hit-testing follows the page's switch a moment later when the frame is on another site
    await p.mouse.click(where.cx * where.h, where.cy * where.h);
    check(`[${route}] a click on the globe does not reach the page: the globe takes it`, (await p.evaluate(() => window.pageClicks)) === 1);
    await p.mouse.move(60, 600);
    await p.waitForTimeout(150);
    check(`[${route}] and moving away hands the mouse back to the page`, (await p.evaluate(() => getComputedStyle(document.getElementById('hand-globe-frame')).pointerEvents)) === 'none');

    await p.click('text=How to use');
    check(`[${route}] the How to use button brings the card back over an open globe`, await waitIn(frame, () => document.querySelector('.gl-card')?.dataset.show === 'true'));
    check(`[${route}] and that card shows every step in full`, (await texts()) === 7, String(await texts()));
    await shot(p, `${route}-open-help`);
    await p.click('text=How to use');
    check(`[${route}] and clicking it again puts the card away`, await waitIn(frame, () => document.querySelector('.gl-card')?.dataset.show === 'false'));

    await play(frame, camAspect, SPIN_L, SPIN_R, 3);
    check(`[${route}] one pinch and two fingers on the other hand spins it`, await globeIs(frame, ['spin']));
    await p.click('text=How to use');
    await waitIn(frame, () => document.querySelector('.gl-card')?.dataset.show === 'true');
    const spinStep = await frame.evaluate(() => document.querySelector('.gl-card li[aria-current="step"] strong')?.textContent);
    check(`[${route}] and the card points at the Spin step`, spinStep === 'Spin', spinStep);
    await p.click('text=How to use');
    await play(frame, camAspect, [K(0, 'open', -0.55, 0.8)], [K(0, 'open', 0.55, 0.8)], 1.2);
    check(`[${route}] letting go lets it coast`, await globeIs(frame, ['coast']));

    const picked = await pickCountry(p, frame);
    check(`[${route}] clicking a country picks it, and the card names it`, !!picked && (await frame.evaluate(() => document.querySelector('.gl-fact h2')?.textContent)) === picked[3], picked?.[3]);
    await p.keyboard.press('Escape'); // the first Escape puts the card away
    await p.waitForTimeout(300);
    check(`[${route}] Escape puts a picked country away first, and leaves the globe`, !!(await p.evaluate(() => document.getElementById('hand-globe-frame'))));
    await p.keyboard.press('Escape');
    await p.waitForTimeout(300);
    check(`[${route}] and the next Escape closes it and removes its buttons`, await p.evaluate(() => !document.getElementById('hand-globe-frame') && ![...document.querySelectorAll('button')].some((b) => b.textContent === 'Close globe')));
    await p.evaluate(testCode);
    await p.waitForSelector('#hand-globe-frame');
    await p.evaluate(testCode);
    await p.waitForTimeout(200);
    check(`[${route}] clicking the bookmark again closes it`, await p.evaluate(() => !document.getElementById('hand-globe-frame')));
    await ctx.close();
  }

  // ---- the mouse: opening, turning, resizing, moving, picking a country and its card
  {
    const { factCard } = await import(new URL('../src/globe/facts.ts', import.meta.url).href);
    const { ctx, p } = await open(`${HOST}/plain`);
    await p.evaluate(testCode);
    await p.waitForSelector('#hand-globe-frame');
    const frame = await frameOf(p);
    const hold = () => p.evaluate(() => getComputedStyle(document.getElementById('hand-globe-frame')).pointerEvents);
    const st = () => frame.evaluate(() => ({ yaw: +app.dataset.yaw, tilt: +app.dataset.tilt, d: +app.dataset.diameter, cx: +app.dataset.cx, cy: +app.dataset.cy, h: innerHeight, country: app.dataset.country, hover: app.dataset.hover, aiming: app.dataset.aiming }));
    const buttonSays = (text) => p.waitForFunction((t) => [...document.querySelectorAll('button')].some((b) => b.textContent === t), text, { timeout: 5000 }).then(() => true, () => false);

    check('mouse: nothing is shown until Open globe is pressed', await globeIs(frame, ['hidden']));
    await p.mouse.move(640, 360);
    await p.waitForTimeout(120); // the frame's hit-testing follows the page's switch a moment later when the frame is on another site
    await p.mouse.move(642, 360);
    await p.waitForTimeout(120); // the frame's hit-testing follows the page's switch a moment later when the frame is on another site
    check('mouse: with no globe, the mouse over the middle of the page belongs to the page', (await hold()) === 'none');
    await p.click('text=Open globe');
    check('mouse: Open globe opens it, and the button then says Hide globe', (await globeIs(frame, ['idle'])) && (await buttonSays('Hide globe')));
    check('mouse: and it is drawn', (await waitIn(frame, () => +document.getElementById('app').dataset.renders > 3)) && (await globePixels(frame)) > 5000);
    await shot(p, 'mouse-open');

    let a = await st();
    const X = a.cx * a.h;
    const Y = a.cy * a.h;
    await p.mouse.move(X, Y);
    await p.waitForTimeout(120); // the frame's hit-testing follows the page's switch a moment later when the frame is on another site
    await p.mouse.move(X + 1, Y);
    await p.waitForTimeout(120); // the frame's hit-testing follows the page's switch a moment later when the frame is on another site
    check('mouse: over the globe, the frame takes the mouse', (await hold()) === 'auto');
    await p.mouse.move(8, 300);
    await p.waitForTimeout(200);
    check('mouse: away from it, the page has it again', (await hold()) === 'none');

    // Drag to the right: the surface follows the pointer, one radian for each radius of travel, and nothing is picked.
    await p.mouse.move(X, Y);
    await p.waitForTimeout(120); // the frame's hit-testing follows the page's switch a moment later when the frame is on another site
    await p.mouse.move(X + 1, Y);
    await p.waitForTimeout(120); // the frame's hit-testing follows the page's switch a moment later when the frame is on another site
    a = await st();
    await p.mouse.down();
    for (let i = 1; i <= 10; i++) await p.mouse.move(X + 1 + i * 12, Y);
    await p.waitForTimeout(250); // let go after resting, so it does not carry on turning
    await p.mouse.up();
    let b = await st();
    const radius = (a.d / 2) * a.h;
    check('mouse: dragging right turns the globe by the distance over the radius, and picks nothing', Math.abs(b.yaw - a.yaw - 120 / radius) < 0.04 && !b.country, `turned ${(b.yaw - a.yaw).toFixed(3)}, wanted ${(120 / radius).toFixed(3)}`);
    a = b;
    await p.mouse.down();
    for (let i = 1; i <= 10; i++) await p.mouse.move(X + 121, Y + i * 6);
    await p.waitForTimeout(250);
    await p.mouse.up();
    b = await st();
    check('mouse: dragging down tips it toward you, by the same rule', Math.abs(b.tilt - a.tilt - 60 / radius) < 0.04, `tipped ${(b.tilt - a.tilt).toFixed(3)}, wanted ${(60 / radius).toFixed(3)}`);

    // A fast drag let go of while still moving carries on, and slows.
    await p.mouse.move(X - 60, Y);
    await p.waitForTimeout(120); // the frame's hit-testing follows the page's switch a moment later when the frame is on another site
    await p.mouse.down();
    for (let i = 1; i <= 6; i++) await p.mouse.move(X - 60 + i * 25, Y);
    await p.mouse.up();
    const f1 = await st();
    await p.waitForTimeout(600);
    const f2 = await st();
    check('mouse: letting go of a fast drag carries on turning', f2.yaw - f1.yaw > 0.1, `${(f2.yaw - f1.yaw).toFixed(2)} rad in 0.6 s`);
    const spinAt = () => frame.evaluate(() => +document.getElementById('app').dataset.spin);
    const s1 = await spinAt();
    await p.waitForTimeout(1500);
    const s2 = await spinAt();
    check('mouse: and it slows down on its own, the same way round', s1 > 0.5 && s2 > 0 && s2 < 0.75 * s1, `${s1.toFixed(2)} -> ${s2.toFixed(2)} rad/s`);

    // Scroll to resize, and only over the globe.
    a = await st();
    await p.mouse.move(X, Y);
    await p.waitForTimeout(120); // the frame's hit-testing follows the page's switch a moment later when the frame is on another site
    await p.mouse.wheel(0, -300);
    await p.waitForTimeout(150);
    b = await st();
    check('mouse: scrolling up over the globe makes it bigger', b.d > a.d + 0.04, `${a.d.toFixed(2)} -> ${b.d.toFixed(2)}`);
    await p.mouse.wheel(0, 600);
    await p.waitForTimeout(150);
    const c = await st();
    check('mouse: scrolling down makes it smaller', c.d < b.d - 0.1, `${b.d.toFixed(2)} -> ${c.d.toFixed(2)}`);
    await p.mouse.move(8, 300);
    await p.waitForTimeout(150);
    await p.mouse.wheel(0, -600);
    await p.waitForTimeout(150);
    check('mouse: scrolling away from the globe does not resize it (it scrolls the page)', Math.abs((await st()).d - c.d) < 1e-6);

    // Shift and drag moves it. Taking hold stops any coasting, so the turn is measured from there.
    a = await st();
    const A = { x: a.cx * a.h, y: a.cy * a.h };
    await p.mouse.move(A.x, A.y);
    await p.waitForTimeout(120); // the frame's hit-testing follows the page's switch a moment later when the frame is on another site
    await p.mouse.move(A.x + 1, A.y);
    await p.waitForTimeout(120); // the frame's hit-testing follows the page's switch a moment later when the frame is on another site
    await p.keyboard.down('Shift');
    await p.mouse.down();
    a = await st();
    for (let i = 1; i <= 8; i++) await p.mouse.move(A.x + 1 + i * 12, A.y + i * 6);
    await p.waitForTimeout(200);
    await p.mouse.up();
    await p.keyboard.up('Shift');
    b = await st();
    check('mouse: Shift and drag moves the globe without turning it', Math.abs(b.cx - a.cx - 96 / a.h) < 0.02 && Math.abs(b.cy - a.cy - 48 / a.h) < 0.02 && Math.abs(b.yaw - a.yaw) < 0.03, `moved ${((b.cx - a.cx) * a.h).toFixed(0)}, ${((b.cy - a.cy) * a.h).toFixed(0)} px, turned ${(b.yaw - a.yaw).toFixed(3)}`);

    // Picking a country.
    const picked = await pickCountry(p, frame);
    check('mouse: clicking a country picks it', !!picked, picked?.[3]);
    const want = factCard(atlas, atlas.byName.get(picked[0]));
    const shown = await frame.evaluate(() => {
      const f = document.querySelector('.gl-fact');
      const r = f.getBoundingClientRect();
      return { hidden: f.hidden, title: f.querySelector('h2').textContent, place: f.querySelector('.gl-fact-place').textContent, rows: [...f.querySelectorAll('dt')].map((t) => [t.textContent, t.nextElementSibling.textContent]), text: f.querySelector('.gl-fact-text').textContent, source: f.querySelector('.gl-fact-source').textContent, box: { l: r.left, t: r.top, r: r.right, b: r.bottom }, w: innerWidth, h: innerHeight };
    });
    check('mouse: a card opens that says what the facts module says, word for word', !shown.hidden && shown.title === want.title && shown.place === want.place && shown.text === want.text && shown.source === want.source && JSON.stringify(shown.rows) === JSON.stringify(want.stats.map((s) => [s.label, s.value])), JSON.stringify(shown.rows));
    await waitFacing(frame, picked[0]);
    b = await st();
    const face = facing(...atlas.byName.get(picked[0]).centre);
    const turn = ((((b.yaw - face.yaw + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
    check('mouse: and the globe has turned to face it', Math.abs(turn) < 0.01 && Math.abs(b.tilt - Math.max(-1.3, Math.min(1.3, face.tilt))) < 0.01, `yaw off by ${turn.toFixed(3)}`);
    const inWindow = shown.box.l >= 0 && shown.box.t >= 0 && shown.box.r <= shown.w && shown.box.b <= shown.h;
    const globeBox = { l: b.cx * b.h - (b.d / 2) * b.h, r: b.cx * b.h + (b.d / 2) * b.h };
    check('mouse: the card is inside the window and beside the globe, not on its middle', inWindow && (shown.box.l >= globeBox.r - 8 || shown.box.r <= globeBox.l + 8), JSON.stringify(shown.box));
    const ink = await frame.evaluate(() => { const c = document.querySelector('.gl-hud'); const g = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < g.length; i += 4) if (g[i] > 60) n++; return n; });
    check('mouse: the country is picked out on the globe, and the rest dimmed', ink > 20000, `${ink} marked pixels`);
    await shot(p, 'mouse-selected');
    await p.mouse.move(b.cx * b.h, b.cy * b.h);
    await p.waitForTimeout(120); // the frame's hit-testing follows the page's switch a moment later when the frame is on another site
    await p.mouse.move(b.cx * b.h + 1, b.cy * b.h);
    await p.waitForTimeout(120); // the frame's hit-testing follows the page's switch a moment later when the frame is on another site
    await p.waitForTimeout(150);
    check('mouse: with the pointer over it, the country is the one named as hovered', (await st()).hover === want.title);

    // Putting it away: the sea, the same country again, the close button.
    let sea = null;
    for (let lat = -60; lat <= 60 && !sea; lat += 10) for (let lon = -180; lon < 180 && !sea; lon += 10) {
      if (atlas.at(lon, lat)) continue;
      const at = await screenOf(frame, lon, lat);
      if (at.depth > 0.7) sea = at;
    }
    await p.mouse.move(sea.x, sea.y);
    await p.waitForTimeout(120); // the frame's hit-testing follows the page's switch a moment later when the frame is on another site
    await p.mouse.move(sea.x + 1, sea.y);
    await p.waitForTimeout(120); // the frame's hit-testing follows the page's switch a moment later when the frame is on another site
    await p.mouse.click(sea.x + 1, sea.y);
    check('mouse: clicking the sea puts the card away', await waitIn(frame, () => document.getElementById('app').dataset.country === '' && document.querySelector('.gl-fact').hidden));
    const again = await pickCountry(p, frame);
    const here = await screenOf(frame, ...atlas.byName.get(again[0]).centre);
    await waitFacing(frame, again[0]);
    const mid = await st();
    await p.mouse.click(mid.cx * mid.h, mid.cy * mid.h);
    check('mouse: clicking the same country again puts the card away', await waitIn(frame, () => document.getElementById('app').dataset.country === ''), `${here.depth.toFixed(2)}`);
    await pickCountry(p, frame);
    await frame.click('.gl-fact-close');
    check('mouse: the close button on the card puts it away', await waitIn(frame, () => document.getElementById('app').dataset.country === ''));
    await p.click('text=Hide globe');
    check('mouse: Hide globe puts the globe away, and the button says Open globe again', (await globeIs(frame, ['hidden'])) && (await buttonSays('Open globe')));
    await ctx.close();
  }

  // ---- a hidden globe costs nothing: no frames are drawn for it, and an open one is drawn every frame
  {
    const { ctx, p } = await open(`${HOST}/plain`);
    await p.evaluate(testCode);
    await p.waitForSelector('#hand-globe-frame');
    const frame = await frameOf(p);
    const renders = () => frame.evaluate(() => +document.getElementById('app').dataset.renders);
    await waitIn(frame, () => performance.getEntriesByName('hg:gloss').length > 0);
    await p.waitForTimeout(800);
    const r1 = await renders();
    await p.waitForTimeout(1500);
    const r2 = await renders();
    check('cost: a globe that has not been opened is not drawn at all (no frames in 1.5 s)', r2 === r1, `${r1} -> ${r2}`);
    await p.click('text=Open globe');
    await p.waitForTimeout(1000);
    const r3 = await renders();
    check('cost: an open globe is drawn every frame (a light travels round it)', r3 - r2 > 20, `${r3 - r2} frames in 1 s`);
    await p.click('text=Hide globe');
    await p.waitForTimeout(700);
    const r4 = await renders();
    await p.waitForTimeout(1200);
    check('cost: and once it is put away, it stops being drawn again', (await renders()) === r4);
    await ctx.close();
  }

  // ---- the camera view
  {
    const { ctx, p } = await open(`${HOST}/plain`);
    await p.evaluate(testCode);
    await p.waitForSelector('#hand-globe-frame');
    const frame = await frameOf(p);
    await waitIn(frame, () => document.getElementById('app')?.dataset.source === 'camera');
    const enabled = () => p.waitForFunction(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent === 'Camera view'); return !!b && !b.disabled; }, null, { timeout: 8000 }).then(() => true, () => false);
    check('camera view: the Camera view button is ready once the camera is on', await enabled());
    await p.click('text=Open globe');
    await p.click('text=Camera view');
    check('camera view: the camera fills the whole window', await waitIn(frame, () => { const r = document.querySelector('.gl-video').getBoundingClientRect(); return document.getElementById('app').dataset.view === 'camera' && Math.round(r.width) === innerWidth && Math.round(r.height) === innerHeight; }));
    await p.waitForTimeout(500);
    await shot(p, 'camera-view');
    check('camera view: the globe is drawn over it', (await globePixels(frame)) > 5000);
    await p.evaluate(() => { window.pageClicks = 0; document.addEventListener('click', () => window.pageClicks++); });
    await p.mouse.move(100, 120);
    await p.waitForTimeout(120); // the frame's hit-testing follows the page's switch a moment later when the frame is on another site
    await p.mouse.move(103, 120);
    await p.waitForTimeout(120); // the frame's hit-testing follows the page's switch a moment later when the frame is on another site
    await p.mouse.click(103, 120);
    check('camera view: the whole window belongs to it, so a click does not reach the page below', (await p.evaluate(() => window.pageClicks)) === 0);
    check('camera view: and the button now says Hide camera', await p.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => b.textContent === 'Hide camera'), null, { timeout: 5000 }).then(() => true, () => false));
    await p.click('text=Hide camera');
    check('camera view: pressing it again puts the page back, with the camera as a small self-view', await waitIn(frame, () => { const r = document.querySelector('.gl-video').getBoundingClientRect(); return document.getElementById('app').dataset.view !== 'camera' && r.width < 200; }));
    await ctx.close();
  }

  // ---- a tap with one hand picks a country
  {
    const { ctx, p } = await open(`${HOST}/plain`);
    await p.evaluate(testCode);
    await p.waitForSelector('#hand-globe-frame');
    const frame = await frameOf(p);
    await waitIn(frame, () => document.getElementById('app')?.dataset.source === 'camera');
    await p.click('text=Open globe');
    await waitIn(frame, () => +document.getElementById('app').dataset.renders > 3);
    const camAspect = await cameraAspectOf(frame);
    const st = await frame.evaluate(() => ({ cx: +app.dataset.cx, cy: +app.dataset.cy, h: innerHeight, w: innerWidth }));
    await p.mouse.move(st.cx * st.h, st.cy * st.h); // rests on the globe, which holds its slow turn still
    await p.waitForTimeout(120); // the frame's hit-testing follows the page's switch a moment later when the frame is on another site
    await p.mouse.move(st.cx * st.h + 2, st.cy * st.h);
    await p.waitForTimeout(120); // the frame's hit-testing follows the page's switch a moment later when the frame is on another site
    await p.waitForTimeout(150);
    let best = null;
    for (const c of CANDIDATES) {
      const at = await screenOf(frame, c[1], c[2]);
      if (!best || at.depth > best.at.depth) best = { c, at };
    }
    // The scripted hands are placed in the view the person sees (already mirrored), measured in the camera's own shape: a point
    // of the window is the same fraction of the way across the camera's picture.
    const view = { x: best.at.x / st.h, y: best.at.y / st.h };
    const handX = view.x * (camAspect / (st.w / st.h)) - camAspect / 2;
    const tap = [K(0, 'open', handX, view.y), K(0.5, 'pinch', handX, view.y), K(0.75, 'open', handX, view.y)];
    await play(frame, camAspect, tap, [K(0, 'open', 0.7, 0.85)], 1.8);
    check('hand tap: pinching and letting go over a country with one hand picks it', await waitIn(frame, (n) => document.getElementById('app').dataset.country === n, best.c[3], 4000), best.c[3]);
    await ctx.close();
  }

  // ---- a button pressed before the globe's page has loaded is not lost (the published site is slower than a local one, which is how this was found)
  {
    const { ctx, p } = await open(`${HOST}/plain`);
    await ctx.route('**/assets/app-*.js', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 2500)); // the globe's code arrives late
      await route.continue();
    });
    await p.evaluate(testCode);
    await p.waitForSelector('#hand-globe-frame');
    await p.click('text=Open globe'); // at once: the frame cannot hear it yet
    const frame = await frameOf(p);
    check('early press: Open globe pressed before the globe page has loaded opens the globe once it has', await globeIs(frame, ['idle']));
    check('early press: and the button then says Hide globe', await p.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => b.textContent === 'Hide globe'), null, { timeout: 10000 }).then(() => true, () => false));
    await ctx.close();
  }

  // ---- "reduce motion": the slow turn stops, and the card fades in place
  {
    const { ctx, p } = await open(`${HOST}/plain`, { reducedMotion: 'reduce' });
    await p.evaluate(testCode);
    await p.waitForSelector('#hand-globe-frame');
    const frame = await frameOf(p);
    await waitIn(frame, () => document.getElementById('app')?.dataset.source === 'camera');
    await p.click('text=Open globe');
    await waitIn(frame, () => +document.getElementById('app').dataset.renders > 3);
    const y1 = await frame.evaluate(() => +document.getElementById('app').dataset.yaw);
    await p.waitForTimeout(1200);
    const y2 = await frame.evaluate(() => +document.getElementById('app').dataset.yaw);
    check('reduce motion: the open globe does not turn on its own', Math.abs(y2 - y1) < 1e-9, `${(y2 - y1).toFixed(4)}`);
    const picked = await pickCountry(p, frame);
    await p.waitForTimeout(400);
    const transform = await frame.evaluate(() => getComputedStyle(document.querySelector('.gl-fact')).transform);
    check('reduce motion: the card fades in without sliding', !!picked && transform === 'none', transform);
    await ctx.close();
  }

  // ---- a bookmark saved before the mouse was added: it loads this page too, and has to say what is wrong
  {
    const { bookmarkletCode: oldCode } = await import(new URL('./fixtures/bookmarklet-before-mouse.ts', import.meta.url).href);
    const { ctx, p } = await open(`${HOST}/plain`);
    await p.evaluate(oldCode(`${SITE}/overlay.html`));
    await p.waitForSelector('#hand-globe-frame');
    const frame = await frameOf(p);
    check('old bookmark: the frame says plainly that the bookmark is from an older version, and where to get the new one', await waitIn(frame, (url) => { const e = document.querySelector('.gl-error'); return !!e && !e.hidden && /older version/.test(e.textContent) && e.textContent.includes(url); }, `${SITE}/overlay.html`, 8000), await frame.evaluate(() => document.querySelector('.gl-error')?.textContent ?? ''));
    check('old bookmark: and the instructions card, which would send it to a button that is not there, is out of the way', await frame.evaluate(() => document.querySelector('.gl-card').dataset.show) === 'false');
    await p.evaluate(() => { window.pageClicks = 0; document.addEventListener('click', () => window.pageClicks++); });
    await p.mouse.click(640, 360);
    check('old bookmark: it still leaves the page usable: clicks reach it', (await p.evaluate(() => window.pageClicks)) === 1);
    await shot(p, 'old-bookmark');
    await ctx.close();
    const fresh = await open(`${HOST}/plain`);
    await fresh.p.evaluate(testCode);
    await fresh.p.waitForSelector('#hand-globe-frame');
    const freshFrame = await frameOf(fresh.p);
    await fresh.p.waitForTimeout(2500);
    check('old bookmark: a current bookmark is never told it is old (the page answers)', await freshFrame.evaluate(() => !/older version/.test(document.querySelector('.gl-error').textContent)));
    await fresh.ctx.close();
  }

  // ---- the test hook is inert in the real bookmark
  {
    const { ctx, p } = await open(`${HOST}/plain`);
    await p.evaluate(bookmarkletCode(`${SITE}/overlay.html`));
    await p.waitForSelector('#hand-globe-frame');
    const frame = await frameOf(p);
    await waitIn(frame, () => document.getElementById('app')?.dataset.source === 'camera');
    await play(frame, await cameraAspectOf(frame), OPEN_L, OPEN_R, 3.4);
    const g = await frame.evaluate(() => document.getElementById('app').dataset.globe);
    check('hook: without ?test=1 in its own address, the frame ignores scripted hands', g === 'hidden' || g === 'idle', g);
    await ctx.close();
  }

  // ---- a site that forbids frames, and one that forbids the camera to frames
  {
    const { ctx, p } = await open(`${HOST}/csp`);
    await p.evaluate(bookmarkletCode(`${SITE}/overlay.html`));
    await p.waitForTimeout(1500);
    const said = await p.evaluate(() => !document.getElementById('hand-globe-frame') && [...document.querySelectorAll('div')].some((d) => /does not allow embedded pages/.test(d.textContent)));
    check('[csp] a site that forbids frames: the bookmark removes the frame and says so', said);
    await shot(p, 'csp');
    await ctx.close();
  }
  {
    const { ctx, p } = await open(`${HOST}/nocam`);
    await p.evaluate(bookmarkletCode(`${SITE}/overlay.html`));
    await p.waitForSelector('#hand-globe-frame');
    const frame = await frameOf(p);
    check('[nocam] a site that forbids the camera to frames: the globe says so', await waitIn(frame, () => /does not allow embedded pages to use the camera/.test(document.querySelector('.gl-error')?.textContent ?? ''), null, 15000));
    const text = await frame.evaluate(() => document.querySelector('.gl-error').textContent);
    check('[nocam] and does not point at features that no longer exist', !/Show me how|full-page|demo/i.test(text), text);
    await shot(p, 'nocam');
    await ctx.close();
  }

  // ---- smaller windows: the card, the line under the globe, the self-view and the buttons do not collide
  for (const [w, h] of [[1024, 640], [800, 600]]) {
    const { ctx, p } = await open(`${HOST}/plain`, { viewport: { width: w, height: h } });
    await p.evaluate(testCode);
    await p.waitForSelector('#hand-globe-frame');
    const frame = await frameOf(p);
    await waitIn(frame, () => document.getElementById('app')?.dataset.source === 'camera');
    await p.waitForTimeout(1500);
    const boxes = await frame.evaluate(() => {
      const r = (sel) => {
        const e = document.querySelector(sel);
        const b = e.getBoundingClientRect();
        const s = getComputedStyle(e);
        return { l: b.left, t: b.top, r: b.right, b: b.bottom, show: s.display !== 'none' && s.visibility !== 'hidden' };
      };
      return { card: r('.gl-card'), chip: r('.gl-chip'), video: r('.gl-video') };
    });
    const bar = await p.evaluate(() => {
      const b = [...document.querySelectorAll('button')].filter((x) => /Open globe|Hide globe|Camera view|How to use|Close globe/.test(x.textContent)).map((x) => x.getBoundingClientRect());
      return { l: Math.min(...b.map((x) => x.left)), t: Math.min(...b.map((x) => x.top)), r: Math.max(...b.map((x) => x.right)), b: Math.max(...b.map((x) => x.bottom)) };
    });
    const hit = (a, c) => a.l < c.r && a.r > c.l && a.t < c.b && a.b > c.t;
    check(`[${w}x${h}] the card, the line under the globe, the self-view and the buttons do not overlap`, !hit(boxes.card, bar) && !hit(boxes.card, boxes.video) && !(boxes.chip.show && (hit(boxes.chip, bar) || hit(boxes.chip, boxes.video) || hit(boxes.chip, boxes.card))), JSON.stringify({ ...boxes, bar }));
    await shot(p, `size-${w}x${h}`);
    await ctx.close();
  }
} finally {
  check('no uncaught errors on any page', errors.length === 0, errors.join(' | '));
  await browser.close();
  site.close();
  host.close();
}
console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
