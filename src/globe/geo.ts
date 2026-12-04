// The countries on the map as something to ask questions of: which one is at this longitude and latitude, how big is it,
// who are its neighbours. No DOM and no three.js, so it runs under plain `node file.ts` and the tests can check it without
// a browser. Erasable TypeScript only. (The maths between the screen and the globe is in view.ts.)
//
// The map is Natural Earth's countries at 1:50 million, packaged as TopoJSON by the world-atlas package.

import { geoArea, geoBounds, geoCentroid, geoContains } from 'd3-geo';
import type { ExtendedFeature, GeoGeometryObjects } from 'd3-geo';
import { feature, neighbors } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';

export type CountryGeometry = GeoGeometryObjects;
export type CountryFeature = ExtendedFeature<CountryGeometry, { name: string }>;

const EARTH_RADIUS_KM = 6371.0088;

export interface Country {
  /** Position in `Atlas.countries`. */
  index: number;
  /** The name the map uses. It is unique, which the map's numeric ids are not. */
  name: string;
  feature: CountryFeature;
  /** West, south, east, north in degrees. West is greater than east when the country crosses the 180th meridian. */
  bounds: [[number, number], [number, number]];
  /** A point in the country's largest piece, where a marker goes. Worked out the first time it is asked for. */
  readonly centre: [number, number];
  areaKm2: number;
  /** The countries that share a border with it on the map, by index. */
  neighbours: number[];
}

export interface Atlas {
  countries: Country[];
  byName: Map<string, Country>;
  /** The country at this point, or null over the sea. */
  at(lon: number, lat: number): Country | null;
}

function inBounds(lon: number, lat: number, [[w, s], [e, n]]: Country['bounds']): boolean {
  if (lat < s || lat > n) return false;
  return w <= e ? lon >= w && lon <= e : lon >= w || lon <= e;
}

/** A point inside the country's biggest piece, so a country with distant islands (France, Chile) is marked on its main land. */
function mainCentre(f: CountryFeature): [number, number] {
  const g = f.geometry;
  if (g.type !== 'MultiPolygon') return geoCentroid(f) as [number, number];
  let best: number[][][] | null = null;
  let bestArea = -1;
  for (const rings of g.coordinates) {
    const a = geoArea({ type: 'Polygon', coordinates: rings });
    if (a > bestArea) {
      bestArea = a;
      best = rings;
    }
  }
  return geoCentroid({ type: 'Polygon', coordinates: best! }) as [number, number];
}

export function buildAtlas(topology: Topology<{ countries: GeometryCollection<{ name: string }> }>): Atlas {
  const collection = feature(topology, topology.objects.countries) as unknown as { features: CountryFeature[] };
  const near = neighbors(topology.objects.countries.geometries);
  const countries: Country[] = collection.features.map((f, index) => {
    let centre: [number, number] | null = null;
    return {
      index,
      name: f.properties.name,
      feature: f,
      bounds: geoBounds(f) as Country['bounds'],
      get centre(): [number, number] {
        centre ??= mainCentre(f);
        return centre;
      },
      areaKm2: geoArea(f) * EARTH_RADIUS_KM * EARTH_RADIUS_KM,
      neighbours: near[index] ?? [],
    };
  });
  const byName = new Map(countries.map((c) => [c.name, c]));
  if (byName.size !== countries.length) throw new Error('Two countries on the map share a name.');
  return {
    countries,
    byName,
    at(lon, lat) {
      let hit: Country | null = null;
      for (const c of countries) {
        if (!inBounds(lon, lat, c.bounds) || !geoContains(c.feature, [lon, lat])) continue;
        // Where two outlines overlap (a disputed area), the smaller, more specific one is the answer.
        if (!hit || c.areaKm2 < hit.areaKm2) hit = c;
      }
      return hit;
    },
  };
}
