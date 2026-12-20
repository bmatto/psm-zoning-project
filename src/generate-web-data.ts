/**
 * Copies the housing conformity results into web/src/data/ for the dashboard.
 * Run after `npm run report:housing`. The output is committed so the web app
 * builds on Vercel without this repo's raw inputs.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'csv-parse/sync';

const ROOT = process.cwd();
const IN = join(ROOT, 'output', 'housing');
const OUT = join(ROOT, 'web', 'src', 'data');

type Row = Record<string, string>;

const summary = JSON.parse(readFileSync(join(IN, 'housing_conformity.json'), 'utf8'));
const rows: Row[] = parse(readFileSync(join(IN, 'housing_conformity_parcels.csv'), 'utf8'), {
  columns: true,
  skip_empty_lines: true,
});

const num = (v: string | undefined): number | null =>
  v === undefined || v === '' ? null : Number(v);

// Columnar arrays keep the bundle small (about 4,800 rows).
const parcels = {
  id: [] as string[],
  address: [] as string[],
  district: [] as string[],
  type: [] as string[],
  units: [] as number[],
  lot: [] as (number | null)[],
  required: [] as (number | null)[],
  shortfall: [] as (number | null)[],
  use: [] as string[],
  lotOk: [] as boolean[],
  densityOk: [] as boolean[],
  buildable: [] as boolean[],
  allowedUnits: [] as (number | null)[],
};

for (const r of rows) {
  parcels.id.push(r['parcel_id'] ?? '');
  parcels.address.push(r['address'] ?? '');
  parcels.district.push(r['district'] ?? '');
  parcels.type.push(r['housing_type'] ?? '');
  parcels.units.push(num(r['units_min']) ?? 0);
  parcels.lot.push(num(r['lot_area_sqft']));
  parcels.required.push(num(r['required_lot_area_sqft']));
  parcels.shortfall.push(num(r['area_shortfall_pct']));
  parcels.use.push(r['use_permission'] ?? '');
  parcels.lotOk.push(r['lot_area_ok'] === 'true');
  parcels.densityOk.push(r['density_ok'] === 'true');
  parcels.buildable.push(r['buildable_by_right'] === 'true');
  parcels.allowedUnits.push(num(r['units_allowed_by_density']));
}

mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, 'summary.json'), JSON.stringify(summary, null, 2) + '\n');
writeFileSync(join(OUT, 'parcels.json'), JSON.stringify(parcels));
console.log(`Wrote ${rows.length} parcels to ${OUT}`);
