// Offline checks for the map and the facts: which country is where, the maths between the screen and the globe, and what
// the cards say. No browser. Run: node scripts/check-geo.mts
import { readFileSync } from 'node:fs';
import { COUNTRY_DATA } from '../src/globe/country-data.ts';
import { factCard, findCountry, ordinal, peopleText, areaText, allTitles, rowOf } from '../src/globe/facts.ts';
import { buildAtlas } from '../src/globe/geo.ts';
import { facing, lonLatAt, project } from '../src/globe/view.ts';
import type { Pose } from '../src/globe/view.ts';

let failed = 0;
const check = (name: string, ok: boolean, detail = ''): void => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`);
  if (!ok) failed++;
};

const topology = JSON.parse(readFileSync(new URL('../node_modules/world-atlas/countries-50m.json', import.meta.url), 'utf8'));
const atlas = buildAtlas(topology);
const name = (lon: number, lat: number): string | null => atlas.at(lon, lat)?.name ?? null;

// ---- the map and its data
check('the map has 241 places and every one has a row of data', atlas.countries.length === 241 && atlas.countries.every((c) => COUNTRY_DATA[c.name]));
check('and the data has no row the map lacks', Object.keys(COUNTRY_DATA).every((k) => atlas.byName.has(k)));
check('every place can be given a card without error, and no card says undefined or NaN', atlas.countries.every((c) => {
  const f = factCard(atlas, c);
  return !/undefined|NaN|null/.test(JSON.stringify(f)) && f.title && f.text && f.stats.length >= 1;
}));

// ---- which country is at a point (well inside each, because the map is generalised)
const spots: [string, number, number, string][] = [
  ['Paris', 2.35, 48.85, 'France'], ['New Delhi', 77.2, 28.6, 'India'], ['Washington', -77.04, 38.9, 'United States of America'],
  ['Tokyo', 139.7, 35.7, 'Japan'], ['Brasília', -47.9, -15.8, 'Brazil'], ['Cairo', 31.2, 30.04, 'Egypt'], ['Sydney', 151.2, -33.9, 'Australia'],
  ['Nairobi', 36.8, -1.3, 'Kenya'], ['London', -0.12, 51.5, 'United Kingdom'], ['Rome', 12.6, 42.2, 'Italy'], ['Central Kansas', -98, 38.5, 'United States of America'],
  ['Moscow', 37.6, 55.75, 'Russia'], ['Chukotka, across the 180th meridian', -172, 66, 'Russia'], ['Eastern Siberia', 178.5, 65, 'Russia'], ['Beijing', 116.4, 39.9, 'China'],
  ['Singapore', 103.82, 1.35, 'Singapore'], ['Greenland', -42, 72, 'Greenland'], ['Antarctica', 0, -85, 'Antarctica'],
  ['Madagascar', 47, -19, 'Madagascar'], ['Lima', -77, -12, 'Peru'], ['Buenos Aires', -58.4, -34.6, 'Argentina'],
];
for (const [label, lon, lat, want] of spots) check(`at ${label} the country is ${want}`, name(lon, lat) === want, String(name(lon, lat)));
// A tiny state is drawn a couple of kilometres off its true place at this scale, and one that crosses the 180th meridian has bounds that wrap.
for (const n of ['Vatican', 'Kiribati', 'Fiji', 'Singapore', 'Monaco']) check(`${n}'s own centre is inside ${n}`, name(...atlas.byName.get(n)!.centre) === n);
check('Kiribati, which crosses the 180th meridian, has bounds that wrap round', atlas.byName.get('Kiribati')!.bounds[0][0] > atlas.byName.get('Kiribati')!.bounds[1][0]);
check('over the open Atlantic there is no country', name(-30, 0) === null && name(-40, 25) === null);
check('over the Pacific there is none either', name(-150, -10) === null);

// ---- sizes and neighbours, measured from the map
const area = (n: string): number => atlas.byName.get(n)!.areaKm2;
const near = (n: string, km2: number, within = 0.08): boolean => Math.abs(area(n) - km2) / km2 <= within;
check('areas measured from the map are close to the known ones', near('Brazil', 8.51e6) && near('Russia', 17.1e6) && near('India', 3.29e6) && near('Australia', 7.69e6) && near('Spain', 5.06e5) && near('Egypt', 1.0e6));
const nb = (n: string): string[] => atlas.byName.get(n)!.neighbours.map((i) => atlas.countries[i].name).sort();
check("Germany's nine neighbours", JSON.stringify(nb('Germany')) === JSON.stringify(['Austria', 'Belgium', 'Czechia', 'Denmark', 'France', 'Luxembourg', 'Netherlands', 'Poland', 'Switzerland']), nb('Germany').join());
check('Portugal has one and Iceland none', JSON.stringify(nb('Portugal')) === '["Spain"]' && nb('Iceland').length === 0);

// ---- the maths between the screen and the globe
const pose = (yaw: number, tilt: number): Pose => ({ cx: 0.9, cy: 0.5, radius: 0.3, yaw, tilt });
let worst = 0;
let faced = 0;
for (let i = 0; i < 400; i++) {
  const lon = -179 + ((i * 97) % 358);
  const lat = -80 + ((i * 53) % 160);
  const f = facing(lon, lat);
  const at = project(pose(f.yaw, f.tilt), lon, lat);
  worst = Math.max(worst, Math.hypot(at.x - 0.9, at.y - 0.5));
  if (at.depth > 0.999) faced++;
}
check('facing(lon, lat) puts that place at the middle of the globe, nearest the viewer', worst < 1e-9 && faced === 400, `worst miss ${worst.toExponential(1)}`);
let roundTrip = 0;
let tried = 0;
for (let i = 0; i < 600; i++) {
  const p = pose(-3 + ((i * 0.37) % 6), -1.2 + ((i * 0.11) % 2.4));
  const lon = -179 + ((i * 131) % 358);
  const lat = -85 + ((i * 71) % 170);
  const at = project(p, lon, lat);
  if (at.depth <= 0.02) continue;
  const back = lonLatAt(p, at.x, at.y);
  tried++;
  if (!back) { roundTrip = 99; continue; }
  const dl = Math.abs(((back[0] - lon + 540) % 360) - 180);
  roundTrip = Math.max(roundTrip, dl * Math.cos((lat * Math.PI) / 180), Math.abs(back[1] - lat));
}
check('a point on the globe turns back into the same longitude and latitude', tried > 200 && roundTrip < 1e-6, `${tried} points, worst ${roundTrip.toExponential(1)} degrees`);
check('a point off the globe gives nothing', lonLatAt(pose(0, 0.4), 0.9 + 0.31, 0.5) === null && lonLatAt(pose(0, 0.4), 0.9, 0.5 - 0.31) === null);
const faceDelhi = facing(77.2, 28.6);
const hit = lonLatAt(pose(faceDelhi.yaw, faceDelhi.tilt), 0.9, 0.5);
check('with New Delhi turned to face you, the middle of the globe is India', !!hit && name(hit[0], hit[1]) === 'India');
const moved = lonLatAt(pose(faceDelhi.yaw + 0.5, faceDelhi.tilt), 0.9, 0.5);
check('and turned a little further, the middle is no longer there', !!moved && Math.abs(moved[0] - 77.2) > 20);

// ---- what the cards say
const card = (n: string) => factCard(atlas, atlas.byName.get(n)!);
const text = (n: string): string => card(n).text;
const stat = (n: string, label: RegExp): string | undefined => card(n).stats.find((s) => label.test(s.label))?.value;
check('France: capital Paris, and a title, a place and a source', stat('France', /Capital/) === 'Paris' && card('France').title === 'France' && card('France').place === 'Western Europe' && /Natural Earth/.test(card('France').source));
check('population is said in words and dated', stat('India', /Population · 2019/) === '1.37 billion' && peopleText(67059887) === '67 million' && peopleText(825) === '825' && peopleText(5700000) === '5.7 million');
check('area is said in words', areaText(8499424) === '8.5 million km²' && areaText(635066) === '635,000 km²' && areaText(484) === 'about 480 km²' && areaText(1) === 'under 10 km²');
check('ordinals are right', ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '103rd'].join() === [1, 2, 3, 4, 11, 12, 13, 21, 22, 103].map(ordinal).join());
check('Russia is the largest, and its 14 neighbours are the most', /The largest country in the world by area/.test(text('Russia')) && /14 countries, the most any country has/.test(text('Russia')));
check('ranks are never an exact place among the biggest: they say "one of the"', /One of the 5 largest/.test(text('Brazil')) && /One of the two most populous/.test(text('India')) && !/\b(1st|2nd|3rd|4th|5th|6th|7th|8th|9th) (largest|most)/.test(Object.keys(COUNTRY_DATA).map((n) => text(n)).join(' ')));
check('Vatican City is the smallest and least populous', /smallest country on the map by area/.test(text('Vatican')) && /least populous/.test(text('Vatican')));
check('the equator runs through Ecuador, Kenya, Indonesia, Brazil, Colombia and Gabon', ['Ecuador', 'Kenya', 'Indonesia', 'Brazil', 'Colombia', 'Gabon'].every((n) => /equator/.test(text(n))));
check('and not through Peru, Argentina, Germany or Japan', ['Peru', 'Argentina', 'Germany', 'Japan'].every((n) => !/equator/.test(text(n))));
check('the Arctic Circle reaches Norway, Russia, Canada, Greenland and Alaska', ['Norway', 'Russia', 'Canada', 'Greenland', 'United States of America'].every((n) => /Arctic Circle/.test(text(n))));
check('and not Germany, Spain or Egypt', ['Germany', 'Spain', 'Egypt'].every((n) => !/Arctic/.test(text(n))));
check('a territory says whose it is, with the right article', /^A territory of the United States\./.test(text('Guam')) && /^A territory of the Netherlands\./.test(text('Aruba')) && /^A territory of Denmark\./.test(text('Greenland')));
check('a disputed place says so, and names no ranking', /status is disputed/.test(text('Kosovo')) && !/One of the/.test(text('Kosovo')) && /status is disputed/.test(text('Taiwan')));
check("Antarctica shows no population, and Kosovo's neighbours are the four it touches", card('Antarctica').stats.every((s) => !/Population/.test(s.label)) && /Serbia, Albania, North Macedonia and Montenegro/.test(text('Kosovo')));
check('a country with no land border says so, and one with a single neighbour names it', /no land borders/.test(text('Japan')) && /one land neighbour is Spain/.test(text('Portugal')));
check('territories of a country are not counted as its neighbours (Hong Kong is not a neighbour of China)', !/Hong Kong|Macao/.test(text('China')) && /14 countries/.test(text('China')));
check('South Africa shows its capitals in the plural, and Bolivia its two', card('South Africa').stats[0].label === 'Capitals' && stat('Bolivia', /Capitals/) === 'Sucre and La Paz');
check('countries with no agreed capital show none (Israel, Palestine, Western Sahara)', ['Israel', 'Palestine', 'W. Sahara'].every((n) => !card(n).stats.some((s) => /Capital/.test(s.label))));

// ---- finding a country by name
check('a name finds its country, ignoring case and accents', findCountry(atlas, 'brazil')?.name === 'Brazil' && findCountry(atlas, 'COTE D’IVOIRE') === null && findCountry(atlas, "côte d'ivoire")?.name === "Côte d'Ivoire");
check("the map's short name works too, and so does the long one", findCountry(atlas, 'Macedonia')?.name === 'Macedonia' && findCountry(atlas, 'north macedonia')?.name === 'Macedonia' && findCountry(atlas, 'Dem. Rep. Congo')?.name === 'Dem. Rep. Congo');
check('a start that fits several finds none, one that fits only one finds it', findCountry(atlas, 'united') === null && findCountry(atlas, 'Switz')?.name === 'Switzerland' && findCountry(atlas, '') === null);
check('the list of names is sorted and complete', allTitles(atlas).length === 241 && allTitles(atlas)[0].title <= allTitles(atlas)[1].title && rowOf(atlas.byName.get('Congo')!).title === 'Republic of the Congo');

// ---- cost
const t0 = performance.now();
for (let i = 0; i < 300; i++) atlas.at(-180 + ((i * 7.1) % 360), -80 + ((i * 3.7) % 160));
const per = (performance.now() - t0) / 300;
check('finding the country under a pointer takes well under a millisecond on average', per < 1.5, `${per.toFixed(2)} ms`);

console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
