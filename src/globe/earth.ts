import { geoEquirectangular, geoGraticule10, geoPath } from 'd3-geo';
import type { GeoPermissibleObjects } from 'd3-geo';
import { feature, mesh } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import countries110 from 'world-atlas/countries-110m.json';
import land50 from 'world-atlas/land-50m.json';

// The Earth, drawn onto one flat picture (longitude across, latitude down) that the globe is then wrapped in. It comes
// from Natural Earth's land and borders, packaged as TopoJSON by the world-atlas package, so there is no image to download
// and nothing to licence beyond the data and the two small libraries that read and draw it.

const OCEAN_TOP = '#0d3158';
const OCEAN_MID = '#1a62a0';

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

export function makeEarthCanvas(width = 4096): HTMLCanvasElement {
  const W = width;
  const H = width / 2;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('A 2D canvas is not available.');
  const scale = W / 4096;

  const projection = geoEquirectangular().fitExtent([[0, 0], [W, H]], { type: 'Sphere' });
  const path = geoPath(projection, ctx);

  const landTopology = land50 as unknown as Topology<{ land: GeometryCollection }>;
  const land = feature(landTopology, landTopology.objects.land) as GeoPermissibleObjects;
  const borderTopology = countries110 as unknown as Topology<{ countries: GeometryCollection }>;
  const borders = mesh(borderTopology, borderTopology.objects.countries, (a, b) => a !== b) as GeoPermissibleObjects;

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
  ctx.strokeStyle = 'rgba(160,210,240,0.10)';
  ctx.stroke();

  // Shallow water round the coasts: two soft bands under the land.
  ctx.beginPath();
  path(land);
  ctx.lineJoin = 'round';
  ctx.lineWidth = 16 * scale;
  ctx.strokeStyle = 'rgba(70,160,190,0.16)';
  ctx.stroke();
  ctx.lineWidth = 7 * scale;
  ctx.strokeStyle = 'rgba(90,185,205,0.22)';
  ctx.stroke();

  // Land, coloured by latitude: ice at the poles, pale scrub, then greens toward the tropics.
  const ground = ctx.createLinearGradient(0, 0, 0, H);
  const stops: [number, string][] = [
    [0.0, '#f1f4f4'], [0.09, '#e6ebe7'], [0.17, '#b7c59a'], [0.27, '#9cc274'], [0.38, '#84b866'],
    [0.46, '#62a468'], [0.5, '#54a060'], [0.54, '#62a468'], [0.62, '#8aa863'], [0.72, '#a9b46c'],
    [0.82, '#c9c9ab'], [0.88, '#eef1ef'], [1.0, '#ffffff'],
  ];
  for (const [at, colour] of stops) ground.addColorStop(at, colour);
  ctx.beginPath();
  path(land);
  ctx.fillStyle = ground;
  ctx.fill();

  // Texture on the land: speckles lighter and darker, from two small tiles of different sizes so no repeat shows, and
  // clipped to the land so the sea stays smooth. A tile is cheap; drawing every speckle one at a time is not.
  ctx.save();
  ctx.beginPath();
  path(land);
  ctx.clip();
  for (const [tileSize, count, seed] of [[521, 2600, 5], [757, 3400, 9]] as const) {
    const tile = noiseTile(tileSize, count, seed, scale);
    const pattern = ctx.createPattern(tile, 'repeat');
    if (!pattern) continue;
    ctx.fillStyle = pattern;
    ctx.fillRect(0, 0, W, H);
  }
  ctx.restore();

  // Coastline and country borders.
  ctx.beginPath();
  path(land);
  ctx.lineWidth = 1.6 * scale;
  ctx.strokeStyle = 'rgba(8,28,30,0.55)';
  ctx.stroke();
  ctx.beginPath();
  path(borders);
  ctx.lineWidth = 1 * scale;
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.stroke();
  return canvas;
}
