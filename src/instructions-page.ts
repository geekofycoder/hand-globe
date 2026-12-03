import './style.css';
import { bookmarkletHref } from './bookmarklet.ts';
import { STEPS } from './globe/guidance.ts';

const REPO = 'https://github.com/geekofycoder/hand-globe';

/**
 * What the page shows when it is opened on its own, not embedded: how to put the bookmark in your browser and how to
 * use the globe, in writing. The globe itself is not loaded here.
 */
export function renderInstructions(root: HTMLElement): void {
  // The bookmark is made from this page's own address, so it points at wherever the page is served from.
  const here = new URL(location.href);
  here.search = '';
  here.hash = '';
  const overlayUrl = here.href;
  const href = bookmarkletHref(overlayUrl);

  root.innerHTML = `
    <main class="shell">
      <header class="top">
        <h1>Hand globe</h1>
        <p>Open a 3D globe over any web page and move it with your hands. The camera and the hand tracking run in your browser, and the video is not sent anywhere.</p>
      </header>

      <section class="block">
        <h2>Add it to your bookmarks</h2>
        <p>Drag this button to your bookmarks bar.</p>
        <p><a id="bookmarklet" class="btn primary" href="#">Hand globe</a></p>
        <p class="muted">If you cannot drag it, copy the code and paste it as the address of a new bookmark.</p>
        <div class="row">
          <button type="button" class="btn" id="copy">Copy the bookmarklet code</button>
          <button type="button" class="btn" id="try">Try it on this page</button>
          <span class="muted" id="copied" role="status"></span>
        </div>
        <p class="muted">The bookmark opens <code id="where"></code> over the page you are on.</p>
      </section>

      <section class="block">
        <h2>Use it</h2>
        <ol>
          <li>Go to any page and click the bookmark.</li>
          <li>Allow the camera when the browser asks. It asks the first time you use it on a site, and remembers your answer for that site.</li>
          <li>Make the gestures below. A card on the page shows them too, and the How to use button brings it back.</li>
          <li>Click Close globe, press Escape, or click the bookmark again to put it away. Clicks on the page still work while the globe is open.</li>
        </ol>
      </section>

      <section class="block">
        <h2>Gestures</h2>
        <dl id="gestures"></dl>
      </section>

      <section class="block">
        <h2>Good to know</h2>
        <ul>
          <li>It was built and checked in Chrome. Other Chromium browsers, such as Edge and Brave, should work too. The first start loads about 22 MB of hand-tracking files.</li>
          <li>Some sites do not allow embedded pages, and some do not allow them to use the camera. There the bookmark says so, and the globe cannot run.</li>
          <li>The gesture settings have not been tried with real hands yet, so they may need adjusting.</li>
          <li>The map is drawn from Natural Earth data. The source code, the libraries and their licences are at <a href="${REPO}">github.com/geekofycoder/hand-globe</a>.</li>
        </ul>
      </section>
    </main>`;

  const link = root.querySelector<HTMLAnchorElement>('#bookmarklet')!;
  link.href = href;
  link.addEventListener('click', (e) => {
    // Clicking it here is "try it": the same as clicking the bookmark on any other page.
    e.preventDefault();
    location.href = href;
  });
  root.querySelector('#where')!.textContent = overlayUrl;

  const copied = root.querySelector<HTMLElement>('#copied')!;
  root.querySelector('#copy')!.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(href);
      copied.textContent = 'Copied. Paste it as the address of a new bookmark.';
    } catch {
      copied.textContent = 'Could not copy. Right-click the Hand globe button and choose "Copy link address".';
    }
  });
  root.querySelector('#try')!.addEventListener('click', () => {
    location.href = href;
  });

  const list = root.querySelector('#gestures')!;
  for (const step of STEPS) {
    const dt = document.createElement('dt');
    dt.textContent = step.title;
    const dd = document.createElement('dd');
    dd.textContent = step.text;
    list.append(dt, dd);
  }
}
