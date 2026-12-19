/**
 * Housing Conformity Report
 *
 * Reads output/portsmouth_properties_full.json (no API calls) and the State
 * GIS parcel CSV, then writes to output/housing/:
 *   - Housing_Conformity.md          summary tables with method and limits
 *   - housing_conformity.json        totals, district table, exclusions
 *   - housing_conformity_parcels.csv one row per evaluated home
 */

import { mkdir, readFile, writeFile } from 'fs/promises';
import type { EnrichedParcel } from './types/index.js';
import { analyzeHousingConformity, type HousingConformityAnalysis } from './analysis/housing-conformity.js';
import { loadGisLotAreas } from './parsers/gis-lot-area.js';
import { DISTRICT_HOUSING_RULES } from './zoning/ordinance.js';

const INPUT_FILE = 'output/portsmouth_properties_full.json';
const CSV_FILE = 'Portsmouth_Parcels.csv';
const OUT_DIR = 'output/housing';

const fmt = (n: number | null) => (n === null ? 'NR' : Math.round(n).toLocaleString('en-US'));

function csvCell(v: unknown): string {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(a: HousingConformityAnalysis): string {
  const cols = [
    'parcel_id', 'address', 'district', 'land_use_code', 'housing_type', 'units_min', 'units_max',
    'lot_area_sqft', 'use_row', 'use_permission', 'min_lot_area_sqft', 'lot_area_per_unit_sqft',
    'required_lot_area_sqft', 'area_shortfall_pct', 'use_ok', 'lot_area_ok', 'density_ok',
    'buildable_by_right', 'units_allowed_by_density',
  ] as const;
  const lines = [cols.join(',')];
  for (const p of a.parcels) lines.push(cols.map(c => csvCell(p[c])).join(','));
  return lines.join('\n') + '\n';
}

export function toMarkdown(
  a: HousingConformityAnalysis,
  meta: { generated: string; sourceDate: string; mapGeoCheck: HousingConformityAnalysis['totals'] }
): string {
  const t = a.totals;
  const L: string[] = [];
  L.push('# Portsmouth housing conformity');
  L.push('');
  L.push(`Generated ${meta.generated} from parcel data collected ${meta.sourceDate}.`);
  L.push('Ordinance: Portsmouth Zoning Ordinance as amended through May 5, 2025.');
  L.push('');
  L.push('## Citywide');
  L.push('');
  L.push('| Measure | Homes | Share |');
  L.push('|---|---:|---:|');
  const pct = (n: number) => `${((n / t.homes) * 100).toFixed(1)}%`;
  L.push(`| Homes evaluated (lots with a house, 2-family, 3-family or apartment building) | ${fmt(t.homes)} | |`);
  L.push(`| Dwelling units on those lots (lower bound) | ${fmt(t.units_min)} | |`);
  L.push(`| Not buildable by right today (fails at least one check) | ${fmt(t.not_buildable_by_right)} | ${pct(t.not_buildable_by_right)} |`);
  L.push(`| Lot smaller than district minimum lot area | ${fmt(t.fails_lot_area)} | ${pct(t.fails_lot_area)} |`);
  L.push(`| Lot smaller than units x lot area per dwelling unit | ${fmt(t.fails_density)} | ${pct(t.fails_density)} |`);
  L.push(`| Unit count prohibited in district (Table 10.440 "N") | ${fmt(t.use_prohibited)} | ${pct(t.use_prohibited)} |`);
  L.push(`| Unit count needs special exception or CUP | ${fmt(t.use_needs_relief)} | ${pct(t.use_needs_relief)} |`);
  L.push(`| Fails on area only, by less than 10% (most sensitive to measurement) | ${fmt(t.marginal_area_only)} | ${pct(t.marginal_area_only)} |`);
  L.push('');
  L.push(
    `Cross-check using Map Geo lot areas (rounded to 0.01 acre) instead of State GIS polygons: ` +
      `${fmt(meta.mapGeoCheck.not_buildable_by_right)} of ${fmt(meta.mapGeoCheck.homes)} not buildable by right ` +
      `(${meta.mapGeoCheck.pct_not_buildable_by_right}%).`
  );
  L.push('');
  L.push('## By district');
  L.push('');
  L.push('| District | Homes | Units (min) | Acres | Units/acre | Median lot (sf) | Min lot (sf) | Lot area/unit (sf) | Fails lot area | Fails density | Fails use | Not buildable by right | Source |');
  L.push('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|');
  for (const d of a.districts) {
    L.push(
      `| ${d.district} | ${fmt(d.homes)} | ${fmt(d.units_min)} | ${d.acres} | ${d.units_per_acre} | ${fmt(d.median_lot_sqft)} | ` +
        `${fmt(d.min_lot_area_sqft)} | ${fmt(d.lot_area_per_unit_sqft)} | ${fmt(d.fails_lot_area)} | ${fmt(d.fails_density)} | ` +
        `${fmt(d.fails_use)} | ${fmt(d.not_buildable_by_right)} (${d.pct_not_buildable_by_right}%) | ${d.source} |`
    );
  }
  L.push('');
  const noted = a.districts.filter(d => d.notes);
  if (noted.length) {
    L.push('District notes:');
    L.push('');
    for (const d of noted) L.push(`- ${d.district}: ${d.notes}`);
    L.push('');
  }
  L.push('## Residential uses by district (Table 10.440)');
  L.push('');
  L.push('| District | 1 unit | 2 units | 3-4 | 5-8 | 9+ |');
  L.push('|---|---|---|---|---|---|');
  for (const r of Object.values(DISTRICT_HOUSING_RULES)) {
    const u = r.uses;
    L.push(`| ${r.district} | ${u.single_family} | ${u.two_family} | ${u.mf_3_4} | ${u.mf_5_8} | ${u.mf_9_plus} |`);
  }
  L.push('');
  L.push('P = permitted, S = special exception, CU = conditional use permit, N = prohibited.');
  L.push('');
  L.push('## Method');
  L.push('');
  L.push('A home is "buildable by right" when all three hold:');
  L.push('');
  L.push('1. Use: its unit count is "P" for the district in Table 10.440.');
  L.push('2. Lot area: the lot meets the district minimum (10.521, 10.531, Article 5A figures).');
  L.push('3. Density: the lot is at least units x minimum lot area per dwelling unit (same tables; Gateway G1/G2 use 16 units/acre from 10.5B71.10).');
  L.push('');
  L.push('Lot area comes from State GIS parcel polygons (Portsmouth_Parcels.csv, SHAPE__Area). Unit counts come from the assessor land use code and are lower bounds: 4-7 unit apartments count as 4, "over 8" as 9, multiple houses on a lot as 2.');
  L.push('');
  L.push('## Limits');
  L.push('');
  L.push('- Nonconforming is not illegal. Most of these homes predate the rules and are lawful nonconforming structures (Article 3).');
  L.push('- Not checked: frontage, depth, setbacks, height, building coverage, open space, parking, overlay districts, or relief already granted. Each would only add nonconformities, and unit counts are lower bounds, so the counts above are floors.');
  L.push('- Variances already granted are not in this data. A home that got relief to be built still counts as not buildable by right, which is the question being asked.');
  L.push(`- Excluded: ${fmt(a.excluded.condo_unit_no_lot)} condo units (no lot of their own in this data), ${fmt(a.excluded.not_residential)} nonresidential or vacant parcels, ${fmt(a.excluded.no_zoning)} with no zoning, ${fmt(a.excluded.district_not_modeled)} in districts without residential rules here, ${fmt(a.excluded.no_lot_area)} with no lot area.`);
  L.push('- Most condominium buildings are not in this data at all: the State GIS layer has one row per land parcel, and Map Geo returned only 264 condo unit records. Citywide unit totals here undercount housing.');
  L.push('');
  return L.join('\n');
}

async function main() {
  const raw = JSON.parse(await readFile(INPUT_FILE, 'utf-8'));
  const parcels: EnrichedParcel[] = Array.isArray(raw) ? raw : raw.parcels;
  const sourceDate: string = (raw.metadata?.generated_at ?? 'unknown').slice(0, 10);

  const gis = loadGisLotAreas(CSV_FILE);
  const analysis = analyzeHousingConformity(parcels, p => gis.get(p.parcel_id) ?? p.parcel_area_sqft);
  const mapGeo = analyzeHousingConformity(parcels);

  await mkdir(OUT_DIR, { recursive: true });
  const { parcels: rows, ...summary } = analysis;
  await writeFile(
    `${OUT_DIR}/housing_conformity.json`,
    JSON.stringify({ source_data_date: sourceDate, ...summary, mapgeo_area_cross_check: mapGeo.totals }, null, 2)
  );
  await writeFile(`${OUT_DIR}/housing_conformity_parcels.csv`, toCsv(analysis));
  await writeFile(
    `${OUT_DIR}/Housing_Conformity.md`,
    toMarkdown(analysis, { generated: new Date().toISOString().slice(0, 10), sourceDate, mapGeoCheck: mapGeo.totals })
  );

  const t = analysis.totals;
  console.log(`Homes evaluated: ${t.homes}`);
  console.log(`Not buildable by right today: ${t.not_buildable_by_right} (${t.pct_not_buildable_by_right}%)`);
  console.log(`Written to ${OUT_DIR}/`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch(err => {
    console.error(err);
    process.exit(1);
  });
}
