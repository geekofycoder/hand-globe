import './style.css';
import { bookmarkletHref } from './bookmarklet.ts';
import { MOUSE_STEP, STEPS, TAP_STEP } from './globe/guidance.ts';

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
        <p>Open a 3D globe over any web page. Turn it with the mouse or your hands, and click a country to read about it. The camera and the hand tracking run in your browser, and the video is not sent anywhere.</p>
      </header>

      <section class="block">
        <h2>Add it to your bookmarks</h2>
        <p>Drag this button to your bookmarks bar.</p>
        <p><a id="bookmarklet" class="btn primary" href="#">Hand globe</a></p>
        <p class="muted">If you cannot drag it, copy the code and paste it as the address of a new bookmark.</p>
        <p class="note">Added a Hand globe bookmark before 3 December 2026 (the day the mouse, the country cards and Google Meet were added)? Delete it and drag this button again. The old one cannot pass the mouse to the globe, and the page will say so.</p>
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
          <li>Go to any page and click the bookmark. Buttons appear at the bottom left of the page.</li>
          <li>Press Open globe. The globe appears in the middle of the page, turning slowly.</li>
          <li>Use the mouse, or allow the camera when the browser asks and use your hands. The camera is optional, and the mouse works without it. The browser asks the first time you use it on a site, and remembers your answer for that site.</li>
          <li>The How to use button brings the instructions back. Click Close globe, press Escape, or click the bookmark again to put it away. Clicks on the page still work everywhere except on the globe.</li>
        </ol>
      </section>

      <section class="block">
        <h2>With the mouse</h2>
        <dl id="mouse"></dl>
      </section>

      <section class="block">
        <h2>With your hands</h2>
        <dl id="gestures"></dl>
      </section>

      <section class="block">
        <h2>The card about a country</h2>
        <p>Click a country and the globe turns to face it. The country is picked out and a card beside it gives its capital, population and area, and a few sentences about its size and neighbours.</p>
        <p class="muted">Everything on the card is worked out from two sources: the map itself (area and neighbours) and Natural Earth's table (names, regions, capitals and population). Nothing is written by hand for a particular country. The population is Natural Earth's estimate for the year shown, usually 2019, so a ranking is said as "one of the 5 largest" and never as an exact place. Areas are measured from a map at 1:50 million, so small islands and small states are rough. Where a country's status is disputed, the card says so and shows it as Natural Earth draws it.</p>
      </section>

      <section class="block">
        <h2>Camera view</h2>
        <p>Press Camera view to see yourself full window, with the globe in your hands, as in the video that started this project. Press it again to go back to the page.</p>
      </section>

      <section class="block">
        <h2>In Google Meet</h2>
        <p>On meet.google.com the bookmark does something different: it puts the globe into your own camera video, so everyone in the call sees it, not only you.</p>
        <ol>
          <li>Join your call and click the bookmark. A small panel appears at the top left of Meet. Drag its title bar to put it wherever suits (the arrow keys move it too), and click the title bar to fold it up. It remembers where you left it.</li>
          <li>Turn your camera off and on once with Meet's camera button. The bookmark can only see a camera that Meet starts after the bookmark ran, and the panel reminds you until it can see one.</li>
          <li>Press Show globe in my video, or open it with your hands as above. Type a country in the panel, or pick one with a quick pinch, and a card about it is drawn into your video beside the globe.</li>
        </ol>
        <p class="muted">Your own preview in Meet is a mirror of the video that is sent, so writing in it looks backwards to you and reads correctly to everyone else. The panel shows the same facts for you to read. The hand tracking runs on Meet's page and downloads about 25 MB the first time. Click the bookmark again after a reload or a new meeting.</p>
        <h3>Present an Excel dashboard in your video</h3>
        <p>The panel's Dashboard tab puts an Excel file beside you in your video, one sheet at a time, so the call sees you and the numbers together.</p>
        <ol>
          <li>Open the Dashboard tab and drop an .xlsx file on the panel (or choose one, or press Try the sample). Each visible sheet becomes a slide. The file is read in your browser and is not uploaded.</li>
          <li>Press Show dashboard in my video, or open it with your hands: pinch with both hands, bring them together, and pull them apart. Use ‹ and › (or the arrow keys) to change sheet.</li>
          <li>Move it by holding up two fingers on one hand and moving the hand; lower the fingers to let go. Resize it with one hand: curl your middle, ring and little fingers, then spread your thumb and index finger apart to make it bigger, or bring them together to make it smaller. Swipe a flat open hand quickly to your left for the next sheet, or to your right for the previous one. While the dashboard is showing, or its tab is open, your hands do not reach the globe.</li>
          <li>A whole sheet is small on video, so zoom in: press a chart's name to fill the card with that chart, drag the box on the small picture of the sheet, or scroll on it. Size and Left, Centre, Right place the card, and you can drag it on the What others see picture with the mouse.</li>
          <li>What others see, under the controls, is your video as the call sees it, the right way round.</li>
        </ol>
        <p class="muted">The numbers are the ones saved in the file; nothing is recalculated. Cells, colours, borders, pictures, text boxes and the usual charts are drawn. Conditional formatting, sparklines and slicers are not yet, and the panel says when a sheet has them. Turn off Meet's background blur or background image while presenting: they may blur the dashboard.</p>
      </section>

      <section class="block">
        <h2>Good to know</h2>
        <ul>
          <li>It was built and checked in Chrome. Other Chromium browsers, such as Edge and Brave, should work too. The first start loads about 22 MB of hand-tracking files.</li>
          <li>Some sites do not allow embedded pages, and some do not allow them to use the camera. There the bookmark says so, and the globe cannot run.</li>
          <li>The gesture settings, including the quick pinch that picks a country, have not been tried with real hands yet, so they may need adjusting.</li>
          <li>The Google Meet part was checked against a stand-in page that sends the same security rules as Meet, not in a live call.</li>
          <li>The map, and the names, capitals and populations on the country card, come from Natural Earth data. The source code, the libraries and their licences are at <a href="${REPO}">github.com/geekofycoder/hand-globe</a>.</li>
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

  const fill = (id: string, steps: { title: string; text: string }[]): void => {
    const list = root.querySelector(id)!;
    for (const step of steps) {
      const dt = document.createElement('dt');
      dt.textContent = step.title;
      const dd = document.createElement('dd');
      dd.textContent = step.text;
      list.append(dt, dd);
    }
  };
  fill('#mouse', [MOUSE_STEP]);
  fill('#gestures', [...STEPS, TAP_STEP]);
}
