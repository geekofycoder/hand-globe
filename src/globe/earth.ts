import { geoEquirectangular, geoGraticule10, geoPath } from 'd3-geo';
import type { Atlas } from './geo.ts';
import { getAtlas, getBorders, getLand } from './world.ts';

// The Earth, drawn onto one flat picture (longitude across, latitude down) that the globe is then wrapped in. It comes
// from Natural Earth's countries, packaged as TopoJSON by the world-atlas package, so there is no image to download and
// nothing to licence beyond the data and the two small libraries that read and draw it.

const OCEAN_TOP = '#0a2a52';
const OCEAN_MID = '#1668b4';

/** A fixed pseudo-random sequence, so the texture is the same on every load. */
function sequence(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** A square of faint light and dark speckles that repeats without a visible seam. */
function noiseTile(size: number, count: number, seed: number, scale: number): HTMLCanvasElement {
  const tile = document.createElement('canvas');
  tile.width = size;
  tile.height = size;
  const t = tile.getContext('2d');
  if (!t) return tile;
  const rnd = sequence(seed);
  for (let i = 0; i < count; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const w = (2 + rnd() * 5) * scale;
    t.fillStyle = rnd() < 0.5 ? `rgba(255,255,235,${0.05 + rnd() * 0.07})` : `rgba(20,50,25,${0.06 + rnd() * 0.08})`;
    // Drawn again one tile over each way, so speckles on an edge wrap round.
    for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) t.fillRect(x + dx, y + dy, w, w);
  }
  return tile;
}

/** Soft earth tones, one laid faintly over each country so that neighbours can be told apart. */
const TINTS = ['#e3b25c', '#d98b63', '#8fb85f', '#4fb59a', '#6f9bd1', '#a58fd0', '#d4809f'];

/** A tint for each country such that no two that share a border share a tint (a greedy colouring, which seven always suffice for here). */
export function tintsFor(atlas: Atlas): number[] {
  const tint: number[] = new Array(atlas.countries.length).fill(-1);
  // Biggest first, so the large countries get the first tints and the small ones fit round them.
  for (const c of [...atlas.countries].sort((a, b) => b.areaKm2 - a.areaKm2)) {
    const taken = new Set(c.neighbours.map((n) => tint[n]));
    let t = 0;
    while (taken.has(t) && t < TINTS.length - 1) t++;
    tint[c.index] = t;
  }
  return tint;
}

/** The map's lines projected once into a path that can be drawn again and again, at this width of picture. d3 does this slowly, so it is not done for every stroke. */
function projected(width: number): { land: Path2D; borders: Path2D } {
  const projection = geoEquirectangular().fitExtent([[0, 0], [width, width / 2]], { type: 'Sphere' }).precision(0);
  const land = new Path2D();
  geoPath(projection, land as unknown as CanvasRenderingContext2D)(getLand());
  const borders = new Path2D();
  geoPath(projection, borders as unknown as CanvasRenderingContext2D)(getBorders());
  return { land, borders };
}

/**
 * The Earth's picture, and beside it the map of which parts shine (the sea is smooth and catches the light as a soft glint,
 * the land is rough and does not; it is read as a roughness map, so it is dark over the sea). Both come from the same
 * projected outline, which is the slow part.
 */
export function makeEarthTextures(width = 4096): { earth: HTMLCanvasElement; gloss: HTMLCanvasElement } {
  const W = width;
  const H = width / 2;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('A 2D canvas is not available.');
  const scale = W / 4096;

  performance.mark('hg:earth-start');
  const projection = geoEquirectangular().fitExtent([[0, 0], [W, H]], { type: 'Sphere' }).precision(0);
  const path = geoPath(projection, ctx);
  const atlas = getAtlas();
  performance.mark('hg:atlas');
  const { land, borders } = projected(W);
  performance.mark('hg:paths');

  // The sea: deep at the poles, lighter toward the equator.
  const sea = ctx.createLinearGradient(0, 0, 0, H);
  sea.addColorStop(0, OCEAN_TOP);
  sea.addColorStop(0.5, OCEAN_MID);
  sea.addColorStop(1, OCEAN_TOP);
  ctx.fillStyle = sea;
  ctx.fillRect(0, 0, W, H);

  // A faint grid of latitude and longitude lines.
  ctx.beginPath();
  path(geoGraticule10());
  ctx.lineWidth = 1 * scale;
  ctx.strokeStyle = 'rgba(160,210,240,0.12)';
  ctx.stroke();
  performance.mark('hg:sea');

  // Shallow water round the coasts: a soft band under the land.
  ctx.lineJoin = 'round';
  ctx.lineWidth = 14 * scale;
  ctx.strokeStyle = 'rgba(90,190,210,0.24)';
  ctx.stroke(land);
  performance.mark('hg:bands');

  // Land, coloured by latitude: ice at the poles, pale scrub, then greens toward the tropics.
  const ground = ctx.createLinearGradient(0, 0, 0, H);
  const stops: [number, string][] = [
    [0.0, '#f4f7f7'], [0.09, '#e9eeea'], [0.17, '#bccb9c'], [0.27, '#8fc66b'], [0.38, '#6fbd62'],
    [0.46, '#46a85c'], [0.5, '#3a9f58'], [0.54, '#46a85c'], [0.62, '#7fb55a'], [0.72, '#b2b865'],
    [0.82, '#d2cdaa'], [0.88, '#f0f3f1'], [1.0, '#ffffff'],
  ];
  for (const [at, colour] of stops) ground.addColorStop(at, colour);
  ctx.fillStyle = ground;
  ctx.fill(land);
  performance.mark('hg:land');

  // A tint over each country. Antarctica is left as ice.
  const tint = tintsFor(atlas);
  ctx.save();
  ctx.globalAlpha = 0.17;
  for (const c of atlas.countries) {
    if (c.name === 'Antarctica') continue;
    ctx.beginPath();
    path(c.feature);
    ctx.fillStyle = TINTS[tint[c.index]];
    ctx.fill();
  }
  ctx.restore();
  performance.mark('hg:tints');

  // Texture on the land: speckles lighter and darker, from two small tiles of different sizes so no repeat shows, laid on
  // the land only so the sea stays smooth. A tile is cheap; drawing every speckle one at a time is not.
  for (const [tileSize, count, seed] of [[521, 2600, 5], [757, 3400, 9]] as const) {
    const pattern = ctx.createPattern(noiseTile(tileSize, count, seed, scale), 'repeat');
    if (!pattern) continue;
    ctx.fillStyle = pattern;
    ctx.fill(land);
  }
  performance.mark('hg:noise');

  // Coastline and country borders.
  ctx.lineWidth = 1.6 * scale;
  ctx.strokeStyle = 'rgba(8,28,30,0.55)';
  ctx.stroke(land);
  ctx.lineWidth = 1.1 * scale;
  ctx.strokeStyle = 'rgba(255,255,255,0.34)';
  ctx.stroke(borders);
  performance.mark('hg:borders');

  // Which parts shine. Small, because a glint needs no detail: the same outline, drawn a quarter the size.
  const glossW = Math.min(1024, W);
  const gloss = document.createElement('canvas');
  gloss.width = glossW;
  gloss.height = glossW / 2;
  const g = gloss.getContext('2d');
  if (!g) throw new Error('A 2D canvas is not available.');
  g.fillStyle = 'rgb(104,104,104)';
  g.fillRect(0, 0, glossW, glossW / 2);
  g.scale(glossW / W, glossW / W);
  g.fillStyle = 'rgb(236,236,236)';
  g.fill(land);
  performance.mark('hg:gloss');
  return { earth: canvas, gloss };
}
