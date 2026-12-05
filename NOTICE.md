# Third-party material

What this project uses, and under what terms. The text of each licence is in the `LICENSES/` folder next to this file, which is
published with the site as well as being in the repository.

- **three.js** (https://threejs.org), MIT licence, text in `LICENSES/three-MIT.txt`. Draws the globe.
- **d3-geo** and **topojson-client** by Mike Bostock, ISC licence, text in `LICENSES/d3-geo-ISC.txt` and
  `LICENSES/topojson-client-ISC.txt`. They read the map data and draw it onto the flat picture the globe is wrapped in.
- **world-atlas** by Mike Bostock, ISC licence, text in `LICENSES/world-atlas-ISC.txt`, which redistributes **Natural Earth** (https://www.naturalearthdata.com/)
  version 4.1.0 as TopoJSON. Natural Earth says its data is in the public domain. The land outlines and country borders on the
  globe come from it, and no image is used.
- **Natural Earth** table of countries (https://www.naturalearthdata.com/), public domain: the names, regions, capitals and
  population estimates on the country card are in `src/globe/country-data.ts`, generated from the GitHub copy of Natural Earth's 1:50 million countries
  and 1:10 million populated places by `scripts/build-country-data.mjs`. Where Natural Earth is ambiguous (several capitals, a
  disputed status) a short list of choices in that script says which was made.
- **spatial-mirror** by Sujal Raj Pradhan (https://github.com/SujalPradhan/spatial-mirror), MIT licence, text in
  `LICENSES/spatial-mirror-MIT.txt`. `hand-worker.js` is adapted from that repository's hand worker, and the vendored
  MediaPipe files below were taken from its `public/` folder.
- **MediaPipe Tasks Vision** 1.1.1 (Google), Apache-2.0, text in `public/vendor/mediapipe/LICENSE.txt`.
  Files: `public/vendor/mediapipe/vision_bundle.js` and `public/vendor/mediapipe/wasm/vision_wasm_internal.{js,wasm}`.
  Only the SIMD runtime is kept; the tracker picks it by default in any current browser.
- **MediaPipe Tasks Vision** 1.2.3 (Google), Apache-2.0, text in `public/vendor/mediapipe/LICENSE.txt`. Files used only on Google
  Meet, where the hand model runs on the page's own thread: `public/vendor/mediapipe-module/vision_bundle.mjs` and
  `vision_wasm_module_internal.{js,wasm}`, unmodified copies of the files from the same package that the Gesture Reactions for Meet
  project ships.
- **fflate** by Arjun Barrett (https://github.com/101arrowz/fflate) 0.8.3, MIT licence, text in `LICENSES/fflate-MIT.txt`.
  Unzips an Excel file in the browser for the Meet dashboard (only its synchronous `unzipSync` is used, which starts no worker).
- **ssf** by SheetJS (https://github.com/SheetJS/ssf) 0.11.2, Apache-2.0, text in `LICENSES/ssf-Apache-2.0.txt`. Formats numbers
  and dates with Excel's number formats on the dashboard's slides. Unmodified; `src/sheet/numfmt.ts` adds the format colours and
  quotes bare symbols before handing a format to it.
- **The sample dashboard** (`sample-dashboard.xlsx`) is made by this project's `scripts/build-sample-dashboard.py`. Its company,
  products and numbers are invented.
- **Hand landmarker model** (Google, Apache-2.0): `public/models/hand_landmarker.task`.
  Source: https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task
  SHA-256 `fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1` (as recorded by spatial-mirror, and checked in
  the project this was copied from).

## Where the idea came from

The idea of a globe you open and spin with your hands came from a short video by chrisoh.zip, whose caption points to a
Python project called `3d-globe` with no licence file. Only a description of what that project does was read, and no code,
texture or other file from it was copied. This version is written from scratch for the browser, with different code,
a different way of drawing the globe, and gestures that are tuned separately.
