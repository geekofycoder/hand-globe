# Hand globe

A 3D globe you open from a **bookmark**, on any web page or in your Google Meet video. Turn it with the mouse or with your hands
(webcam), and click a country to read about it. In Google Meet the same bookmark can also put an **Excel dashboard** beside you in
your video, one sheet at a time, zoomed to the chart you are talking about. The camera, the hand tracking and the Excel file all stay
in your browser; nothing is uploaded.

This is a working version. The gesture settings have **not been tried on real hands**, and the Google Meet part has **not been
tried in a live call**: everything here was checked with scripted hands, a test camera, and (for Meet) a stand-in page that sends
Meet's security rules. Expect to adjust things.

## Use it

Open the site's one page, `overlay.html`, on its own. It explains everything in writing and gives out the bookmark: drag the
**Hand globe** button to your bookmarks bar, then go to any page and click it.

1. Four buttons appear at the bottom left of the page: **Open globe**, **Camera view**, **How to use** and **Close globe**.
2. Press **Open globe**. The globe appears in the middle of the page, turning slowly.
3. Use the mouse, or allow the camera when the browser asks and use your hands. The camera is optional; the mouse works without it.
4. Click **Close globe**, press Escape, or click the bookmark again to put it away.

Clicks on the page underneath still work everywhere except on the globe itself (and the card about a country).

### With the mouse

| To do this | Do this |
| --- | --- |
| Turn | Drag the globe. It follows the pointer, and carries on turning if you let go while moving |
| Resize | Scroll over it (a pinch on a trackpad works too) |
| Move | Hold Shift and drag (or drag with the middle button) |
| Read about a country | Click it. The globe turns to face it, it is picked out, and a card appears beside it |
| Put the card away | Click the sea, click the country again, press its × button, or press Escape (a second Escape closes the globe) |

### With your hands

| To do this | Do this |
| --- | --- |
| Open (or bring it to your hands) | Pinch with both hands, bring them together, then pull them apart |
| Move and resize | Keep both hands pinched. Move to move the globe. Spread or close your hands to resize it |
| Spin | Pinch with one hand and show two fingers (index and middle) with the other. Swipe the two fingers sideways to set the speed and direction |
| Coast | Let go and it slows to a stop |
| Catch | Pinch with both hands again |
| Pick a country | Pinch and let go quickly with one hand over it. Holding the pinch, or pinching with both hands, moves the globe instead |

Either hand can take either part. A swipe the other way soon after the first is ignored unless it is nearly as fast, so the hand
coming back does not reverse the spin. All the numbers are in one place: `TUNING` in `src/globe/gestures.ts`, `POSE_TUNING` in
`src/globe/pose.ts` and `TAP` in `src/globe/tap.ts`. The wording of the instructions is in `src/globe/guidance.ts`, and the card,
the line under the globe and the instructions page all read from it.

### Camera view

**Camera view** shows your camera full window with the globe in your hands, as in the video that started this project. The picture
is stretched to the window's shape, because that is how hands are mapped onto it, so a hand and its place on the globe always line
up. While it is on, the whole window belongs to the globe, so the page underneath cannot be clicked.

### In Google Meet

On `meet.google.com` the same bookmark does something else: it puts the globe into **your own camera video**, so everyone in the
call sees it. This is the technique of the sibling project `meet_gesture_reactions`, which does it for emoji.

1. Join the call and click the bookmark. A panel appears at the top left of Meet. Drag its title bar to move it anywhere, as in
   Gesture Reactions for Meet (arrow keys on the title bar move it too, and a click folds it up); it stays inside the window and
   remembers where you left it.
2. Turn your camera off and on once with Meet's camera button. The bookmark can only see a camera that Meet starts after the
   bookmark ran.
3. Press **Show globe in my video**, or open it with your hands. Type a country in the panel, or pick one with a tap, and a card
   about it is drawn into the video beside the globe. The panel has size, left/centre/right and "turn slowly" controls, and shows
   the same facts in readable form.

#### An Excel dashboard in your video

The panel has two tabs, **Globe** and **Dashboard**. The Dashboard tab shows an `.xlsx` file in your video:

1. Drop an `.xlsx` on the panel, or press **Choose a file**, or **Try the sample** (a made-up sales dashboard, `public/sample-dashboard.xlsx`).
   Each visible sheet becomes a slide, in the order of Excel's tabs. Hidden sheets are left out, and the panel names them.
2. Press **Show dashboard in my video**, or open it with your hands: pinch with both hands, bring them together, then pull them
   apart; the card opens between your hands, at the size it had last. Two hands only open it. The sheet appears on a white card, with its name and number above it. Showing the
   dashboard puts the globe away.
   - **Move it:** hold up two fingers (index and middle) on one hand and move the hand; the card follows it. Lower the fingers to
     let go.
   - **Resize it:** with one hand, curl the middle, ring and little fingers, then spread the thumb and index finger apart (bigger)
     or bring them together (smaller). It stays where it is. An open hand, a fist, or a pinch with the other fingers out does not
     resize it, and neither do both hands at once. Small changes back the other way are ignored, so relaxing the fingers after
     making it big does not shrink it; to shrink it, close the fingers clearly.
   - **Change sheet:** swipe a flat open hand quickly to your left (as you see yourself) for the next sheet, to your right for the
     previous one. A slow movement, a short flick, or the hand coming back after a swipe does not count, and there is a short
     pause after each swipe. The panel says "Next sheet: …" or "Previous sheet: …".
   - **The globe stays out of it:** while the dashboard is showing, or the Dashboard tab is open, the hands go only to the
     dashboard, so they cannot open, move or pick on the globe.
3. **‹ ›** (or the arrow keys, with the panel focused) change sheet, as does a swipe (above).
4. A whole sheet is small in a video, so zoom in. A button for each chart (named by the heading above it on the sheet) fills the card
   with that chart and its heading; the small picture of the sheet has a box round what is in the video, which you drag, and you scroll
   on it to zoom; **Whole sheet** goes back. **Size** and **Left / Centre / Right** place the card (left and right as you see yourself). With the mouse, drag the card on the
   **What others see** preview to put it anywhere, and scroll on it to resize it. Sheets can be changed with the panel or a swipe.
5. **What others see** shows your video as the call sees it, the right way round. It is shown only while something is in the video,
   and folds away.

What a slide shows: the values Excel saved in the file, formatted as Excel formats them (currencies, percentages, dates, coloured
`[Red]`/`[Color10]` sections), fonts, fills, borders, merged cells, column widths and row heights, hidden rows and columns, the
print area when there is one, table styles, pictures (PNG, JPEG, GIF), text boxes and simple shapes (including text linked to a cell),
and charts: columns and bars (side by side, stacked, 100%), lines, areas, pies and doughnuts, combinations of these with a second axis,
titles, legends, gridlines, axis formats and data labels. A sheet that is only a chart is a slide too.

What it does not do yet: recalculate anything (the numbers are the last ones Excel saved); conditional formatting (colour scales,
data bars, icons, highlight rules), sparklines, slicers, form controls, comments, newer chart types (waterfall, funnel, treemap, map),
scatter, radar and stock charts, and EMF pictures. The panel lists what a sheet has that is not drawn. Fonts Excel uses that the
browser does not have (Calibri on a Mac) are drawn in a common font narrowed to the same digit width, so numbers fit their cells as in
Excel. A sheet bigger than 300 rows or 60 columns shows its top-left part and says so. Files over 50 MB are refused. The file is read
on Meet's own page, so open a big workbook before showing the dashboard: reading it may pause your video for a moment (not measured).

The file is read in the browser that dropped it (`src/sheet/`): unzipped with fflate, its XML read by a small reader of its own
(Meet's Trusted Types rules refuse the browser's `DOMParser`), each sheet drawn once into a picture at up to 2.5 times Excel's size
(and halved copies of it), and every camera frame copies the part being shown from the picture nearest the size needed.

How it works: the bookmark downloads `meet.js` as text and runs it from a `blob:` address through a Trusted Types policy, which is
what Meet's security rules (a `script-src` with a nonce and `'strict-dynamic'`, and `require-trusted-types-for 'script'`) allow.
`meet.js` wraps `getUserMedia` so Meet is handed a stand-in track, finds the hands in a small copy of each frame with MediaPipe on the
page's own thread (Meet's rules refuse a worker made from a downloaded script), and, while the globe is open, draws the globe, the
picked country and its card onto the frame before it goes on.

The video that is sent is not mirrored, but your own preview in Meet is. So the globe is drawn at the mirrored place and turned the
other way: a normal globe that turns the way your hand moves, for everyone else and in your own mirror. The one cost is that
**writing in your own preview looks backwards**; it reads correctly to everyone else, and the panel shows the facts for you.

## The card about a country

Everything on it is worked out from two sources, and nothing is written by hand for a particular country:

- **The map** (area, neighbours, where a marker goes): Natural Earth's countries at 1:50 million, as TopoJSON from `world-atlas`.
  Area is measured from the outlines, so small islands and states are rough ("about 480 km²").
- **Natural Earth's table** (display name, region, capital, population and its year): `src/globe/country-data.ts`, generated by
  `scripts/build-country-data.mjs` from Natural Earth's public-domain countries and populated places. Where Natural Earth is
  ambiguous (several capitals, a disputed status) a short list of choices at the top of that script says which was made, and the
  script prints each one when it is used. `npm run data` runs it again (it downloads about 8 MB).

The sentences come from `src/globe/facts.ts`: a ranking is said as "one of the 5 largest", never as an exact place, because the
population figures are from 2019 and two countries a hair apart could swap; the equator and the Arctic Circle are tested against the
real outline (a sliver narrower than the sampling can be missed, but it never says yes wrongly); a territory says whose it is; a
disputed place says so and shows it as Natural Earth draws it. Tiny states and territories can differ a few kilometres from reality
at this map scale.

## How it works, and where it can fail

On an ordinary page the bookmarklet is small. It adds a transparent, full-window frame of the globe page over the current page, plus
the buttons. The camera, the hand tracking and the globe run inside that frame, on the globe page's own address, so the site you are
on cannot stop them with its own script rules.

**The mouse.** The frame is click-through everywhere, so the page keeps working. It tells the bookmark where the globe is (a circle),
and where the country card is (a rectangle). While the mouse is over one of them, the bookmark turns the frame's own mouse handling on;
the frame says when the mouse has left, which turns it off again. Escape goes to the frame first, which puts a card away before it
closes the globe.

- **Sites that forbid embedded pages** (their own `frame-src`, `child-src` or `default-src` rule) stop the frame. The bookmark then
  says so and removes it. The globe cannot run there (Google Meet is handled separately, above).
- **Sites that forbid the camera to embedded pages** (a `Permissions-Policy: camera=()` header) block it even though the frame
  asks. The globe says so plainly, and the mouse still works.
- **Camera access** is asked about per site, because a frame's permission is tied to the page it sits in.
- **Page colour schemes.** The frame is set to a light colour scheme explicitly, because a page that declares a dark one would
  otherwise make the browser paint the frame opaque.
- **Touch screens** are not supported: a touch lands on the page before the frame can take it.
- **Local testing.** A secure (https) page embedding a frame from `http://localhost` may be blocked or prompted by the browser's
  local-network rules. Serving it over https, as GitHub Pages does, avoids that.
- It was built and checked in Chrome. Other Chromium browsers, such as Edge and Brave, should work. The first start loads about 22 MB
  of hand-tracking files (about 25 MB on Meet).

## Speed

Measured in headless Chrome on a laptop (software drawing, so only the main-thread numbers mean something):

| | Before | Now |
| --- | --- | --- |
| Blocking at startup, from the frame loading to the globe built | about 350 ms | about 230 ms |
| Main-thread time per second, globe not opened, camera running | 22 ms | 14 ms |
| Frames drawn while the globe is not open | every frame | none |

What changed: the map is projected once into a reusable path (d3 re-projected the whole outline for each of five strokes), the globe is
built after the instruction card has painted, the earth picture is 2048 or 4096 pixels wide depending on the screen (the widest the
globe can ever need), the pointer's country is found with a bounding-box check before the exact test, and nothing is drawn for a globe
that is hidden. An open globe is drawn every frame, because a light travels round it. `npm run test:browser` checks that a closed
globe draws no frames at all.

## Run it yourself

```
npm install        # first time only
npm run dev        # then open http://localhost:5173/overlay.html
```

`npm run build` makes the site in `dist/` (the page, and `meet.js` for Google Meet); `npm run check` type-checks; `npm test` runs the
offline checks; `npm run test:browser` runs the browser checks and `npm run test:meet` the Google Meet checks (both need Chrome, and
`SHOTS=folder` also saves screenshots); `npm run test:live` runs the browser checks against the published site. To publish it, make this
folder a git repository with an `origin` on GitHub, enable GitHub Pages for the `gh-pages` branch, and run `npm run deploy`. The bookmark
is made from wherever the page is served, so nothing else needs setting. **A bookmark saved before the mouse was added has the old
bookmark code in it**, and that code cannot pass the mouse to the globe or show the new buttons, so everyone who has one must delete
it and drag the new one. The page then says so in the frame (it hears no answer to its `ready`), and the instructions page says so,
and `npm run test:browser` runs the old code, frozen in `scripts/fixtures/`, against the current build to check it.

## What was tested

`npm test` runs four sets of checks with no browser or camera (the fourth, for the dashboard, is described below with the Meet checks):

- **Gestures, the mouse methods and the tap** (`scripts/check-gestures.mts`), with scripted hands at the rates a camera gives
  (tracker results at 15 Hz, frames at 60 Hz): opening, arming, moving and resizing, spinning with either hand in either role, both
  swipe directions, the swipe speed limit, the hand coming back after a swipe, a hand lost for a moment, tracker noise, poses that must
  not spin it, coasting, catching, and moving between all of these without the globe ever closing; turning, flinging, resizing and
  moving by mouse with their limits, turning to face a place by the short way round, the slow idle turn and when it holds still, the
  hands taking over a globe the mouse opened; and a tap with one hand, which two hands, a held pinch, a moving pinch, two fingers on
  the other hand and a lost hand all do not make.
- **The map and the facts** (`scripts/check-geo.mts`): every one of 241 places has data and a card; which country is at known
  points (including across the 180th meridian); areas, neighbours and the equator and Arctic Circle against the real outlines; the
  maths between the screen and the globe (a place turned to face you is in the middle; a point on the globe turns back into the same
  longitude and latitude); what the cards say; finding a country by name.
- **The bookmarklet's text** (`scripts/check-bookmarklet.mts`): valid JavaScript, small enough for a bookmark, the mouse hand-off,
  the Meet loader, and no `eval`, `innerHTML` or inline styles.

`npm run test:browser` runs Chrome with a test camera and drives the real page with scripted hands (a hook that listens only when the
frame's own address says `?test=1`, which the bookmark never adds, and which is itself checked to be inert without it) and with real
mouse events. It checks the instructions page; the bookmark over a plain and a dark page (the page showing through, click-through away
from the globe and not through it, the card, hands opening, spinning and coasting, Escape in two steps); the mouse (opening, the
hand-off of the pointer between page and frame, drag turning by the distance over the radius, tipping, flinging and slowing, scroll
resizing only over the globe, Shift-drag moving, picking a country, a card that says what the facts module says word for word, the
globe turning to face it, the outline drawn, hover, the sea, the same country and the × button putting it away); that a closed globe
costs no frames; the camera view; a hand tap picking a country; reduced motion; the inert test hook; sites forbidding frames or the
camera; and smaller windows.

`npm run test:meet` runs the real bookmark code on a stand-in for Meet that sends Meet's two security policies exactly as fetched
from `https://meet.google.com/` on 3 December 2026. It checks that the script loads under them, the camera is replaced by a stand-in
track, MediaPipe loads and starts (on the GPU) on the page's own thread, the video is untouched while the globe is closed, the globe is
in the sent video when it is open, left in the panel is right in the video, a country typed in the panel is faced, outlined and has its
card drawn into the video, scripted hands open it, the camera is let go of when Meet stops it, and nothing is refused by the security
policies. It also checks the panel: a drag moves it by the distance dragged (even a fast flick, which once lost the grab), a click folds
it, it stays inside the window, the arrow keys move it, and after a reload it is where it was left.

The dashboard (`scripts/check-sheet.mts`, offline, and more of `npm run test:meet`): the XML reader; Excel's number formats and their
colours; theme colours and tints; column widths in Excel's own pixels; the sample workbook read end to end (the slides in tab order and
the hidden sheet left out, KPI cards as Excel shows them, fills from column styles, merged ranges, the combination chart with a second
axis, chart numbers from the chart's saved numbers and, with those removed, from the cells; the doughnut, the bar chart reading a
hidden sheet, the stacked chart, the picture, the text box, the chart sheet); small hand-made workbooks for rich text, inline strings,
booleans, errors, very hidden sheets, hidden rows and columns, print areas, big sheets cut to fit, and table styles; and files that are
not workbooks (text, an old `.xls`, a zip without a workbook, a damaged zip). On the Meet stand-in: the tab, the sample, the slide
names and chart names, the thumbnail, the card in the sent video (its shape, its paper and title band, and the right way round: the
logo at the right end of the title band), the default side, the preview, next and previous with wrap-round, the arrow keys, zooming to a
chart, the zoom slider, dragging and scrolling on the thumbnail, size and place, that the hands' open gesture does not open the globe
over it, a wrong file refused while the open slides stay, a file chosen with the file box and one dropped on the panel, the time it adds
to a frame, and hiding it. With scripted hands: the Dashboard tab takes the hands from the globe; the opening gesture opens the card
between the hands (at the mirrored place in the sent video); two fingers move it as far as the hand moves; both hands pinched do nothing to
it; one hand with the other fingers curled resizes it by the thumb-to-index gap, in place, both ways; an open-hand
swipe to the left and to the right changes to the next and the previous sheet, and a slow drift does not; the globe's opening gesture made over the showing dashboard does not open the globe; and dragging and scrolling on the
preview move and resize it. `scripts/check-gestures.mts` checks the same gestures offline at camera rates, including letting go when
the two fingers come down while the hand is still moving. Checks were run against deliberately broken builds (the hands not kept from the globe, and left and right
swapped) and failed as they should.

**Not tested:** real hands in front of a real webcam (the thresholds, and the quick-pinch tap, are first guesses); a live Google Meet
call (Meet may differ from what its landing page sends, and from the stand-in in ways that matter); that Meet's own self-view and
sending path accept the stand-in track in every case (backgrounds and effects may hide the globe); the real camera prompt (the test
camera accepts automatically); a rendered check that a swipe to the right turns the globe to the right (only the sign of the speed is
checked); touch screens; other browsers; and the CPU cost on a call of a main-thread hand model. For the dashboard: a file saved by
Excel itself (the sample is written by XlsxWriter, which writes the same format, and the automated save through Excel on the build
machine was refused), files from other tools (Google Sheets, LibreOffice, Numbers), a live call (whether the card stays readable after
Meet's compression, and whether background effects blur it), and very large workbooks in a call.

## Layout

- `overlay.html`, `src/overlay-main.ts`: the one page, which picks its job by whether it is embedded
- `src/instructions-page.ts`: the instructions and the bookmark, shown when the page is opened on its own
- `src/bookmarklet.ts`: the bookmarklet (the frame and its mouse hand-off, or, on Meet, the loader)
- `src/globe/`: `gestures.ts` (what the hands and the mouse do to the globe, no camera or drawing), `tap.ts` (a quick pinch),
  `hand-rig.ts` (tracker hands to gesture inputs), `pose.ts` (which fingers are out), `view.ts` (the maths between screen and
  globe), `geo.ts` (the countries as something to ask questions of), `facts.ts` and `country-data.ts` (what the card says),
  `world.ts` (the one map), `guidance.ts` (the instructions, written once), `synthetic.ts` (scripted hands for the checks),
  `earth.ts` (the Earth's picture), `scene.ts` (the globe in three.js), `highlight.ts` (the picked country), `card.ts` (the card, on
  the page and drawn into video), `hud.ts` (hand outlines), `app.ts` (ties it together on a page)
- `src/meet/`: `main.ts` (the globe and the dashboard in a Meet video), `camera.ts` (wrapping the camera), `hand-model.ts` (MediaPipe
  on the page's thread), `panel.ts` (the panel and its tabs), `deck.ts` (the dashboard's slides, zoom and card), `deck-panel.ts` (the
  Dashboard tab), `draw-card.ts`
- `src/sheet/`: reading an `.xlsx` into slides and drawing them: `read.ts` (the workbook, sheets, styles, drawings), `chart.ts` (one
  chart), `xml.ts` (a small XML reader), `numfmt.ts` (Excel's number formats), `color.ts` (theme and palette colours), `types.ts`,
  `draw-sheet.ts` and `draw-chart.ts` (painting), `fonts.ts` (fonts that are missing)
- `dev/slides.html`: development only, not built: every slide of a workbook on one page (`npm run dev`, then `/dev/slides.html`, or
  `?file=/your.xlsx` for a file in `public/`)
- `src/capture/`, `src/common/`: the camera, the tracker client, and shared hand input (from the sibling `knot_trainer` project)
- `public/`: the hand worker, the hand model and the tracker runtime (and, for Meet, the module build of it in `vendor/mediapipe-module/`)
- `scripts/`: the checks, the country data builder, the deploy script, and `build-sample-dashboard.py` (`npm run sample`; needs
  Python with XlsxWriter and Pillow; the built file is committed)
- `public/NOTICE.md`, `public/LICENSES/`: third-party material and the text of each licence (published with the site)
