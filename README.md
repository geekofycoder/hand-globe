# Hand globe

A 3D globe you open, move, resize and spin with your hands, in the browser, with a webcam. It is a **bookmarklet**: a
bookmark that puts the globe over whatever page you are on. The camera and the hand tracking run in your browser, and the video
is not sent anywhere.

This is a working first version. The gesture settings have **not been tried on real hands**: everything here was checked with
scripted hands and a test camera, so expect to adjust them.

## Use it

Open the site's one page, `overlay.html`, on its own. It explains everything in writing and gives out the bookmark: drag the
**Hand globe** button to your bookmarks bar, then go to any page and click it.

1. Allow the camera when the browser asks. It asks the first time you use it on a site and remembers your answer for that site.
2. Make the gestures below. A card on the page lists them, shows the step you are on, and steps aside once the globe is open. The
   **How to use** button brings it back, with every step in full.
3. Click **Close globe**, press Escape, or click the bookmark again to put it away.

Clicks on the page underneath still work while the globe is open.

## Gestures

| To do this | Do this |
| --- | --- |
| Open | Pinch with both hands, bring them together, then pull them apart |
| Move and resize | Keep both hands pinched. Move to move the globe. Spread or close your hands to resize it |
| Spin | Pinch with one hand and show two fingers (index and middle) with the other. Swipe the two fingers sideways to set the speed and direction |
| Coast | Let go and it slows to a stop |
| Catch | Pinch with both hands again |

Either hand can take either part. A swipe the other way soon after the first is ignored unless it is nearly as fast, so the hand
coming back does not reverse the spin. All the numbers are in one place, `TUNING` in `src/globe/gestures.ts` and `POSE_TUNING` in
`src/globe/pose.ts`. The wording of the instructions is in one place too, `src/globe/guidance.ts`, and the card, the line under the
globe and the instructions page all read from it.

## One page, two jobs

`overlay.html` is the only page. Opened on its own it is the instructions and the bookmark, and loads about 7 KB of code. Embedded
in another page, which is what the bookmark does, it is the globe, and only then does it load the globe code (about 1.2 MB, 370 KB
compressed), the hand model and the map. Because there is no separate front page, the site's root address shows nothing; use
`.../overlay.html`. Renaming the file to `index.html` would give a clean address.

## How it works, and where it can fail

The bookmarklet is small. It adds a transparent, full-window frame of the globe page over the current page, plus two buttons
(How to use, Close globe). The camera, the hand tracking and the globe all run inside that frame, on the globe page's own
address, so the site you are on cannot stop them with its own script rules. The frame lets every click through to the page below.

- **Sites that forbid embedded pages** (their own `frame-src`, `child-src` or `default-src` rule) stop the frame. The bookmark
  then says so and removes it. The globe cannot run there.
- **Sites that forbid the camera to embedded pages** (a `Permissions-Policy: camera=()` header) block it even though the frame
  asks. The globe says so plainly.
- **Camera access** is asked about per site, because a frame's permission is tied to the page it sits in.
- **Page colour schemes.** The frame is set to a light colour scheme explicitly, because a page that declares a dark one would
  otherwise make the browser paint the frame opaque.
- **Local testing.** A secure (https) page embedding a frame from `http://localhost` may be blocked or prompted by the browser's
  local-network rules. Serving it over https, as GitHub Pages does, avoids that.
- It was built and checked in Chrome. Other Chromium browsers, such as Edge and Brave, should work. The first start loads about
  22 MB of hand-tracking files.

## Run it yourself

```
npm install        # first time only
npm run dev        # then open http://localhost:5173/overlay.html
```

`npm run build` makes the site in `dist/`; `npm run check` type-checks; `npm test` runs the offline checks; `npm run test:browser`
runs the browser checks (it needs Chrome, and `SHOTS=folder` also saves screenshots); `npm run test:live` runs the same browser
checks against the published site. To publish it, make this folder a git
repository with an `origin` on GitHub, enable GitHub Pages for the `gh-pages` branch, and run `npm run deploy`. The bookmark is
made from wherever the page is served, so nothing else needs setting.

## What was tested

`npm test` runs two sets of checks with no browser or camera:

- **Gestures and instructions** (`scripts/check-gestures.mts`), with scripted hands at the rates a camera gives (tracker results at
  15 Hz, frames at 60 Hz): opening, arming, moving and resizing, spinning with either hand in either role, both swipe directions,
  the swipe speed limit, the hand coming back after a swipe, a hand lost for a moment, tracker noise, poses that must not spin it
  (a flat hand, a fist, a pinching hand, two fingers on both hands), coasting, catching, and moving between all of these without the
  globe ever closing. The two-finger pose is recognised at any angle. Camera and window shapes that differ (for example a 4:3 camera
  in a 16:9 window) are checked, because the arm distance is measured in the camera's geometry.
- **The bookmarklet's text** (`scripts/check-bookmarklet.mts`): valid JavaScript, small enough for a bookmark, and the properties
  that make it work over other pages.

`npm run test:browser` runs Chrome with a test camera, and drives the real page by sending it scripted hands (a hook that listens
only when the frame's own address says `?test=1`, which the bookmark never adds, and which is itself checked to be inert without
it). It checks:

- **The instructions page:** it explains the steps and never loads the globe, the model or the map; the bookmark is made from its
  own address; no sideways scroll on a phone.
- **The bookmark over a plain page and a page declaring a dark colour scheme:**
  - the page shows through the frame, checked on a real pixel;
  - clicks go through;
  - the card appears, is compact and opaque, steps aside when the globe opens, and returns in full from the button;
  - hands open the globe, spin it and let it coast;
  - Escape and a second click close it.
- **A page forbidding frames and a page forbidding the camera:** each says so in plain words.
- **Smaller windows (1024×640, 800×600):** the card, the line under the globe, the self-view and the buttons do not overlap.

**Not tested:** real hands in front of a real webcam, the pose thresholds on real hands, the real camera prompt (the test camera
accepts automatically, so whether the browser asks once or once per site is unconfirmed), a rendered check that a swipe to the
right turns the globe to the right (only the sign of the speed is checked), other browsers, the GPU option, and anything on a
phone. The thresholds are first guesses informed by a description of another project, not measurements.

## Layout

- `overlay.html`, `src/overlay-main.ts`: the one page, which picks its job by whether it is embedded
- `src/instructions-page.ts`: the instructions and the bookmark, shown when the page is opened on its own
- `src/bookmarklet.ts`: the bookmarklet
- `src/globe/`: `gestures.ts` (what the hands do to the globe, no camera or drawing), `hand-rig.ts` (tracker hands to gesture
  inputs), `pose.ts` (which fingers are out), `guidance.ts` (the instructions, written once), `synthetic.ts` (scripted hands for the
  checks), `earth.ts` (the map), `scene.ts` (the globe in three.js), `hud.ts` (hand outlines), `app.ts` (ties it together)
- `src/capture/`, `src/common/`: the camera, the tracker client, and shared hand input (from the sibling `knot_trainer` project)
- `public/`: the hand worker, the hand model and the tracker runtime
- `scripts/`: the checks and the deploy script
- `public/NOTICE.md`, `public/LICENSES/`: third-party material and the text of each licence (published with the site)
