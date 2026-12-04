// Builds src/globe/country-data.ts: for each country on the map, its display name, region, capital and population, all from
// Natural Earth (public domain, https://www.naturalearthdata.com), joined to the map's own country list. Run it again only
// if the map or Natural Earth changes: node scripts/build-country-data.mjs [countries.geojson places.geojson]
// With no arguments it downloads the two files it needs from Natural Earth's GitHub copy (about 8 MB) into a temp folder.
//
// Nothing here is written from memory except the small tables marked OVERRIDES, where Natural Earth is ambiguous (several
// capitals, a disputed status) and a choice has to be made by a person. Every one of them is printed when it is used.
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const BASE = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/';

async function load(path, file) {
  if (path && existsSync(path)) return JSON.parse(readFileSync(path, 'utf8'));
  const dir = mkdtempSync(join(tmpdir(), 'ne-'));
  const res = await fetch(BASE + file);
  if (!res.ok) throw new Error(`Could not download ${file}: HTTP ${res.status}`);
  const text = await res.text();
  writeFileSync(join(dir, file), text);
  return JSON.parse(text);
}

const countries = (await load(process.argv[2], 'ne_50m_admin_0_countries.geojson')).features.map((f) => f.properties);
const places = (await load(process.argv[3], 'ne_10m_populated_places_simple.geojson')).features.map((f) => f.properties);
const atlas = JSON.parse(readFileSync(join(ROOT, 'node_modules/world-atlas/countries-50m.json'), 'utf8')).objects.countries.geometries;

// OVERRIDES 1: the name to show, where the map's short name is an abbreviation or ambiguous.
const TITLES = {
  'Congo': 'Republic of the Congo',
  'Dem. Rep. Congo': 'Democratic Republic of the Congo',
  'Macedonia': 'North Macedonia',
  'eSwatini': 'Eswatini',
  'Vatican': 'Vatican City',
  'Faeroe Is.': 'Faroe Islands',
  'St-Martin': 'Saint Martin',
  'St-Barthélemy': 'Saint-Barthélemy',
  'Fr. S. Antarctic Lands': 'French Southern and Antarctic Lands',
  'S. Geo. and the Is.': 'South Georgia and the South Sandwich Islands',
  'Br. Indian Ocean Ter.': 'British Indian Ocean Territory',
  'Heard I. and McDonald Is.': 'Heard Island and McDonald Islands',
  'Indian Ocean Ter.': 'Australian Indian Ocean Territories',
  'Ashmore and Cartier Is.': 'Ashmore and Cartier Islands',
  'Siachen Glacier': 'Siachen Glacier',
  'N. Cyprus': 'Northern Cyprus',
  'W. Sahara': 'Western Sahara',
  'Palestine': 'Palestine',
  'Gambia': 'The Gambia',
  'Bahamas': 'The Bahamas',
  'United States of America': 'United States',
  'S. Sudan': 'South Sudan',
};
// OVERRIDES 2: where Natural Earth lists more than one capital, which to show. An empty string shows none.
const CAPITALS = {
  'South Africa': 'Pretoria, Cape Town and Bloemfontein',
  'Bolivia': 'Sucre and La Paz',
  "Côte d'Ivoire": 'Yamoussoukro',
  'Tanzania': 'Dodoma',
  'Myanmar': 'Naypyidaw',
  'S. Sudan': 'Juba',
  'Benin': 'Porto-Novo',
  'Sri Lanka': 'Sri Jayawardenepura Kotte',
  'Palestine': '',
  'W. Sahara': '',
  'Israel': '',
  'Somaliland': '',
  'Siachen Glacier': '',
  'Antarctica': '',
};
// OVERRIDES 3: a status that Natural Earth's own type does not say plainly. 'country' is a state with its own seat in the
// UN; 'territory' belongs to another state; 'disputed' is shown as drawn on the map, with its status contested.
const KINDS = {
  'Israel': 'country',
  'Kosovo': 'disputed', 'Taiwan': 'disputed', 'Somaliland': 'disputed', 'N. Cyprus': 'disputed', 'W. Sahara': 'disputed',
  'Palestine': 'disputed', 'Siachen Glacier': 'special', 'Antarctica': 'special',
};

const byName = new Map(countries.map((p) => [p.NAME, p]));
const byIso = new Map();
for (const p of countries) {
  const k = String(p.ISO_N3_EH).padStart(3, '0');
  if (!byIso.has(k)) byIso.set(k, p);
}

const capitalRows = places.filter((p) => /^Admin-0 capital$/.test(p.featurecla));
const altRows = places.filter((p) => /^Admin-0 capital alt$/.test(p.featurecla));

const rows = {};
const notes = [];
const conflicts = [];
for (const g of atlas) {
  const name = g.properties.name;
  const p = byName.get(name) ?? (g.id ? byIso.get(g.id) : undefined);
  if (!p) throw new Error(`No Natural Earth row for "${name}".`);
  if (!byName.get(name)) notes.push(`${name}: matched by ISO number to "${p.NAME}"`);

  const own = p.SOVEREIGNT !== p.NAME && p.TYPE !== 'Sovereign country' && p.TYPE !== 'Sovereignty';
  let kind = KINDS[name] ?? (p.TYPE === 'Dependency' || own ? 'territory' : p.TYPE === 'Disputed' || p.TYPE === 'Indeterminate' ? 'disputed' : 'country');
  if (name === 'Falkland Is.' || name === 'Br. Indian Ocean Ter.') kind = 'territory';

  let title = TITLES[name] ?? (/\.|^St-/.test(name) ? p.NAME_LONG : name);
  if (title !== name) notes.push(`${name} -> shown as "${title}"`);

  let capital;
  if (name in CAPITALS) {
    capital = CAPITALS[name] || undefined;
    notes.push(`${name}: capital chosen by hand: ${capital ?? '(none shown)'}`);
  } else {
    const main = capitalRows.filter((c) => c.adm0_a3 === p.ADM0_A3).map((c) => c.name);
    const alt = altRows.filter((c) => c.adm0_a3 === p.ADM0_A3).map((c) => c.name);
    if (main.length === 1) capital = main[0];
    else if (main.length === 0 && alt.length === 1) capital = alt[0];
    else if (main.length + alt.length > 1) conflicts.push(`${name}: ${[...main, ...alt].join(', ')}`);
  }

  const tidy = (t) => t.replace(/\s+/g, ' ').trim();
  title = tidy(title);
  const row = { title, continent: p.CONTINENT, subregion: p.SUBREGION, kind };
  if (kind === 'territory' && p.SOVEREIGNT !== p.NAME) row.of = p.SOVEREIGNT;
  if (capital) row.capital = tidy(capital);
  if (p.POP_EST > 0) {
    row.pop = Math.round(p.POP_EST);
    row.popYear = p.POP_YEAR;
  }
  rows[name] = row;
}

if (conflicts.length) throw new Error(`Several capitals in Natural Earth; add each to CAPITALS:\n  ${conflicts.join('\n  ')}`);

const body = Object.keys(rows)
  .sort()
  .map((k) => `  ${JSON.stringify(k)}: ${JSON.stringify(rows[k])},`)
  .join('\n');
writeFileSync(
  join(ROOT, 'src/globe/country-data.ts'),
  `// Generated by scripts/build-country-data.mjs from Natural Earth (public domain). Do not edit by hand: change the script.
// One row for each country on the map, by the name the map uses. Population is Natural Earth's estimate for popYear.

export type CountryKind = 'country' | 'territory' | 'disputed' | 'special';

export interface CountryRow {
  title: string;
  continent: string;
  subregion: string;
  kind: CountryKind;
  /** For a territory, the country it belongs to. */
  of?: string;
  capital?: string;
  pop?: number;
  popYear?: number;
}

export const COUNTRY_DATA: Record<string, CountryRow> = {
${body}
};
`,
);
console.log(notes.join('\n'));
console.log(`\nWrote ${Object.keys(rows).length} rows.`);
