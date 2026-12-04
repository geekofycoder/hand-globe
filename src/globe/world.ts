// The one map the globe uses for what it draws, what it picks and what it says: Natural Earth's countries at 1:50 million,
// packaged as TopoJSON by the world-atlas package. Built once, when first asked for.

import type { GeoPermissibleObjects } from 'd3-geo';
import { feature, mesh } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import countries50 from 'world-atlas/countries-50m.json';
import { buildAtlas } from './geo.ts';
import type { Atlas } from './geo.ts';

export type MapTopology = Topology<{ countries: GeometryCollection<{ name: string }>; land: GeometryCollection }>;

export const mapTopology = countries50 as unknown as MapTopology;

let atlas: Atlas | null = null;

export function getAtlas(): Atlas {
  atlas ??= buildAtlas(mapTopology);
  return atlas;
}

let land: GeoPermissibleObjects | null = null;
let borders: GeoPermissibleObjects | null = null;

/** The outline of all the land, decoded once: both the Earth picture and the gloss map use it. */
export function getLand(): GeoPermissibleObjects {
  land ??= feature(mapTopology, mapTopology.objects.land) as unknown as GeoPermissibleObjects;
  return land;
}

/** The lines where two countries meet. */
export function getBorders(): GeoPermissibleObjects {
  borders ??= mesh(mapTopology, mapTopology.objects.countries, (a, b) => a !== b) as GeoPermissibleObjects;
  return borders;
}
