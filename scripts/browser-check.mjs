// Browser checks, with Chrome and its test camera: the instructions page, the bookmarklet over four kinds of page, and the
// globe driven by scripted hands. It serves the built site (npm run build first) and some host pages by itself.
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
const HOST = `http://localhost:${hostPort}`;

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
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
    check('instructions: the page explains the five steps in writing', (await p.locator('#gestures dt').count()) === 5 && /Hand globe/.test(await p.textContent('h1')));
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
    check(`[${route}] the page gets two buttons: How to use, and Close globe`, geo.buttons.includes('How to use') && geo.buttons.includes('Close globe') && !geo.buttons.includes('Show me how'));
    const frame = await frameOf(p);
    check(`[${route}] the camera starts inside the frame`, await waitIn(frame, () => document.getElementById('app')?.dataset.source === 'camera'));
    const px = await pixel(p, 1000, 40);
    check(`[${route}] the page shows through the frame`, px.slice(0, 3).join() === '192,57,43', px.join());
    const card = await frame.evaluate(() => ({ shown: document.querySelector('.gl-card').dataset.show, current: document.querySelector('.gl-card li[aria-current="step"] strong')?.textContent, steps: document.querySelectorAll('.gl-card li').length }));
    check(`[${route}] before the globe is open, a written card shows the five steps and points at the first`, card.shown === 'true' && card.steps === 5 && card.current === 'Bring your hands together', JSON.stringify(card));
    const texts = () => frame.evaluate(() => [...document.querySelectorAll('.gl-card li span')].filter((s) => getComputedStyle(s).display !== 'none').length);
    check(`[${route}] on its own the card is compact: only the step you are on shows its full text`, (await texts()) === 1, String(await texts()));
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
    await p.click('#count');
    check(`[${route}] a click on the page under the globe still works`, (await p.textContent('#count')) === 'Clicked 1');

    await p.click('text=How to use');
    check(`[${route}] the How to use button brings the card back over an open globe`, await waitIn(frame, () => document.querySelector('.gl-card')?.dataset.show === 'true'));
    check(`[${route}] and that card shows every step in full`, (await texts()) === 5, String(await texts()));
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

    await p.keyboard.press('Escape');
    await p.waitForTimeout(300);
    check(`[${route}] Escape closes it and removes its buttons`, await p.evaluate(() => !document.getElementById('hand-globe-frame') && ![...document.querySelectorAll('button')].some((b) => b.textContent === 'Close globe')));
    await p.evaluate(testCode);
    await p.waitForSelector('#hand-globe-frame');
    await p.evaluate(testCode);
    await p.waitForTimeout(200);
    check(`[${route}] clicking the bookmark again closes it`, await p.evaluate(() => !document.getElementById('hand-globe-frame')));
    await ctx.close();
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
      const b = [...document.querySelectorAll('button')].filter((x) => /How to use|Close globe/.test(x.textContent)).map((x) => x.getBoundingClientRect());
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
