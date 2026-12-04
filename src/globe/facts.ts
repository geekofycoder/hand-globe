// What to say about a country. Every number and every sentence is worked out from two sources, and nothing is written by
// hand for a particular country: the map (area, neighbours) and Natural Earth's table (name, region, capital, population,
// in country-data.ts). So a fact can be wrong only if the data is. No DOM, so it runs under plain `node file.ts`.

import { geoContains } from 'd3-geo';
import { COUNTRY_DATA } from './country-data.ts';
import type { CountryRow } from './country-data.ts';
import type { Atlas, Country } from './geo.ts';

export interface Stat {
  label: string;
  value: string;
}

export interface FactCard {
  title: string;
  /** Under the title: where in the world it is. */
  place: string;
  stats: Stat[];
  /** A few sentences, built from the data. */
  text: string;
  /** Small print: where the numbers come from. */
  source: string;
}

export function rowOf(c: Country, data: Record<string, CountryRow> = COUNTRY_DATA): CountryRow {
  const row = data[c.name];
  if (!row) throw new Error(`There is no data row for "${c.name}".`);
  return row;
}

export function titleOf(c: Country, data: Record<string, CountryRow> = COUNTRY_DATA): string {
  return rowOf(c, data).title;
}

// ------------------------------------------------------------------ words for numbers

export function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th'}`;
}

/** Rounds to this many significant figures. */
function sig(n: number, figures: number): number {
  if (n === 0) return 0;
  const k = Math.pow(10, figures - 1 - Math.floor(Math.log10(Math.abs(n))));
  return Math.round(n * k) / k;
}

const group = (n: number): string => Math.round(n).toLocaleString('en-US');

export function peopleText(n: number): string {
  if (n >= 1e9) return `${sig(n / 1e9, 3)} billion`;
  if (n >= 1e7) return `${Math.round(n / 1e6)} million`;
  if (n >= 1e6) return `${sig(n / 1e6, 2)} million`;
  if (n >= 1e4) return group(sig(n, 2));
  return group(n);
}

export function areaText(km2: number): string {
  if (km2 >= 1e6) return `${sig(km2 / 1e6, 2)} million km²`;
  if (km2 >= 1e3) return `${group(sig(km2, 3))} km²`;
  if (km2 >= 10) return `about ${group(sig(km2, 2))} km²`;
  return 'under 10 km²';
}

/** A sovereign's name as it reads in a sentence. */
const THE: Record<string, string> = { 'United States of America': 'the United States', 'United Kingdom': 'the United Kingdom', Netherlands: 'the Netherlands' };
const inSentence = (name: string): string => THE[name] ?? name;

const join = (names: string[]): string => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

// ------------------------------------------------------------------ rankings

interface Ranks {
  /** Rank by area and by population among the countries (not territories or disputed places), 1 is the biggest. */
  area: Map<number, number>;
  pop: Map<number, number>;
  /** The area of the second biggest country, to tell a clear first place from a close one. */
  secondArea: number;
  total: number;
  /** The most land neighbours any country has, and how many countries have that many. */
  mostNeighbours: number;
  mostNeighboursCount: number;
}

const cache = new WeakMap<Atlas, Ranks>();

/** The land neighbours worth naming: other countries and disputed places, not the territories of one, and not a glacier. */
export function landNeighbours(atlas: Atlas, c: Country, data: Record<string, CountryRow> = COUNTRY_DATA): Country[] {
  return c.neighbours
    .map((i) => atlas.countries[i])
    .filter((n) => ['country', 'disputed'].includes(rowOf(n, data).kind))
    .sort((a, b) => b.areaKm2 - a.areaKm2);
}

function ranksFor(atlas: Atlas, data: Record<string, CountryRow>): Ranks {
  const hit = cache.get(atlas);
  if (hit) return hit;
  const countries = atlas.countries.filter((c) => rowOf(c, data).kind === 'country');
  const rank = (by: (c: Country) => number): Map<number, number> => new Map([...countries].sort((a, b) => by(b) - by(a)).map((c, i) => [c.index, i + 1]));
  const counts = countries.map((c) => landNeighbours(atlas, c, data).length);
  const most = Math.max(...counts);
  const ranks: Ranks = {
    area: rank((c) => c.areaKm2),
    pop: rank((c) => rowOf(c, data).pop ?? 0),
    secondArea: [...countries].sort((a, b) => b.areaKm2 - a.areaKm2)[1].areaKm2,
    total: countries.length,
    mostNeighbours: most,
    mostNeighboursCount: counts.filter((n) => n === most).length,
  };
  cache.set(atlas, ranks);
  return ranks;
}

// ------------------------------------------------------------------ the card

/** Ranks are said as "one of the N", never an exact place: the population figures are a few years old, and two countries a hair apart could swap. */
const TIERS = [3, 5, 10];
const tier = (rank: number): number | null => TIERS.find((t) => rank <= t) ?? null;

function sizeSentences(c: Country, r: Ranks): string[] {
  const out: string[] = [];
  const a = r.area.get(c.index);
  const p = r.pop.get(c.index);
  if (a !== undefined) {
    if (a === 1 && c.areaKm2 > 1.4 * r.secondArea) out.push('The largest country in the world by area.');
    else if (tier(a)) out.push(`One of the ${tier(a)} largest countries in the world by area.`);
    else if (a === r.total) out.push('The smallest country on the map by area.');
    else if (r.total - a < 5) out.push('One of the 5 smallest countries on the map by area.');
  }
  if (p !== undefined) {
    if (p <= 2) out.push('One of the two most populous countries in the world.');
    else if (tier(p)) out.push(`One of the ${tier(p)} most populous countries in the world.`);
    else if (p === r.total) out.push('The least populous country on the map.');
    else if (r.total - p < 5) out.push('One of the 5 least populous countries on the map.');
  }
  return out;
}

/** True if the line of latitude `lat` passes over the country's land. It samples the line, so a sliver narrower than a sample can be missed, but it never says yes wrongly. */
export function crossesLatitude(c: Country, lat: number): boolean {
  const [[w, s], [e, n]] = c.bounds;
  if (lat < s || lat > n) return false;
  const west = w;
  const east = w <= e ? e : e + 360;
  const steps = Math.min(240, Math.max(12, Math.ceil((east - west) / 0.5)));
  for (let i = 0; i <= steps; i++) {
    let lon = west + ((east - west) * i) / steps;
    if (lon > 180) lon -= 360;
    if (geoContains(c.feature, [lon, lat])) return true;
  }
  return false;
}

const ARCTIC_CIRCLE = 66.5634;

function placeSentences(c: Country): string[] {
  const out: string[] = [];
  if (crossesLatitude(c, 0)) out.push('The equator runs through it.');
  if (crossesLatitude(c, ARCTIC_CIRCLE)) out.push('Part of it lies inside the Arctic Circle.');
  return out;
}

function densityText(c: Country, row: CountryRow): string | null {
  if (!row.pop || c.areaKm2 < 100) return null;
  const d = row.pop / c.areaKm2;
  if (d >= 1000) return `Very densely settled: about ${group(sig(d, 2))} people for every km².`;
  if (d < 1) return `Very thinly settled: about 1 person for every ${group(sig(1 / d, 2))} km².`;
  if (d <= 3) return `Very thinly settled: about ${sig(d, 1)} ${sig(d, 1) === 1 ? 'person' : 'people'} for every km².`;
  return null;
}

function neighbourText(atlas: Atlas, c: Country, row: CountryRow, r: Ranks): string {
  const near = landNeighbours(atlas, c);
  const names = near.map((n) => titleOf(n));
  if (!names.length) return row.kind === 'territory' ? 'It has no land border with another country.' : 'It has no land borders on the map.';
  if (names.length === 1) return `Its one land neighbour is ${names[0]}.`;
  const most = row.kind === 'country' && names.length === r.mostNeighbours ? (r.mostNeighboursCount > 1 ? ', the most any country has on the map' : ', the most of any country on the map') : '';
  if (names.length <= 6) return `It shares land borders with ${names.length} countries${most}: ${join(names)}.`;
  return `It shares land borders with ${names.length} countries${most}, among them ${join(names.slice(0, 4))}.`;
}

export function factCard(atlas: Atlas, c: Country, data: Record<string, CountryRow> = COUNTRY_DATA): FactCard {
  const row = rowOf(c, data);
  const r = ranksFor(atlas, data);

  const stats: Stat[] = [];
  if (row.capital) stats.push({ label: row.capital.includes(' and ') ? 'Capitals' : 'Capital', value: row.capital });
  const showPop = row.pop && row.kind !== 'special';
  if (showPop) stats.push({ label: `Population · ${row.popYear}`, value: peopleText(row.pop!) });
  stats.push({ label: 'Area', value: areaText(c.areaKm2) });

  const sentences: string[] = [];
  if (row.kind === 'territory') sentences.push(row.of ? `A territory of ${inSentence(row.of)}.` : 'A territory.');
  else if (row.kind === 'disputed') sentences.push('Its status is disputed. The map shows it as Natural Earth draws it.');
  else if (row.kind === 'special') sentences.push(row.continent === 'Antarctica' ? 'It is not part of any country on this map.' : 'A disputed region, shown as Natural Earth draws it.');
  else sentences.push(...sizeSentences(c, r));
  if (row.kind !== 'special') sentences.push(...placeSentences(c));
  const dense = row.kind === 'special' ? null : densityText(c, row);
  if (dense) sentences.push(dense);
  if (row.kind !== 'special') sentences.push(neighbourText(atlas, c, row, r));

  const place = row.subregion.startsWith('Seven seas') ? 'Open ocean' : row.subregion;
  const source = showPop ? `Natural Earth. Population is a ${row.popYear} estimate; area is measured from the map.` : 'Natural Earth. Area is measured from the map.';
  return { title: row.title, place, stats, text: sentences.join(' '), source };
}

// ------------------------------------------------------------------ finding a country by name

const plain = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Every country's display name, sorted, for a list to pick from. */
export function allTitles(atlas: Atlas, data: Record<string, CountryRow> = COUNTRY_DATA): { title: string; country: Country }[] {
  return atlas.countries.map((country) => ({ title: titleOf(country, data), country })).sort((a, b) => a.title.localeCompare(b.title, 'en'));
}

/** The country whose name is this text (ignoring case and accents), or the only one that starts with it. */
export function findCountry(atlas: Atlas, text: string, data: Record<string, CountryRow> = COUNTRY_DATA): Country | null {
  const q = plain(text.trim());
  if (!q) return null;
  const all = allTitles(atlas, data);
  const exact = all.find((x) => plain(x.title) === q || plain(x.country.name) === q);
  if (exact) return exact.country;
  const starts = all.filter((x) => plain(x.title).startsWith(q));
  return starts.length === 1 ? starts[0].country : null;
}
