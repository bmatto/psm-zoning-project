/**
 * Housing Conformity Analysis
 *
 * For each existing home, asks: could this building, with this many units, be
 * built by right on this lot under today's ordinance?
 *
 * Three checks, each traceable to the ordinance (see src/zoning/ordinance.ts):
 *   1. Use: is the unit count a permitted (P) use in the district? (Table 10.440)
 *   2. Lot area: is the lot at least the district minimum? (10.521 / 10.531 / 5A)
 *   3. Density: is the lot at least units x lot area per dwelling unit?
 *
 * What this does NOT check: frontage, depth, setbacks, height, building
 * coverage, open space, parking, overlay districts, variances already granted.
 * Each unchecked rule can only add nonconformities, and unit counts are lower
 * bounds, so every "nonconforming" count here is a floor.
 *
 * "Nonconforming" is not "illegal". Most of these homes predate the current
 * rules and are lawful nonconforming structures (Article 3). The point is
 * that the same home could not be built today without relief.
 */

import type { EnrichedParcel } from '../types/index.js';
import { classifyAssessorCode } from '../zoning/assessor-codes.js';
import {
  DISTRICT_HOUSING_RULES,
  residentialUseForUnits,
  type ResidentialUse,
  type UsePermission,
} from '../zoning/ordinance.js';

export type ExclusionReason =
  | 'not_residential'
  | 'condo_unit_no_lot'
  | 'no_zoning'
  | 'district_not_modeled'
  | 'no_lot_area';

export interface ParcelHousingResult {
  parcel_id: string;
  address: string;
  district: string;
  land_use_code: string | null;
  housing_type: string;
  units_min: number;
  units_max: number | null;
  lot_area_sqft: number;
  use_row: ResidentialUse;
  use_permission: UsePermission;
  min_lot_area_sqft: number | null;
  lot_area_per_unit_sqft: number | null;
  required_lot_area_sqft: number;
  lot_area_ok: boolean;
  density_ok: boolean;
  use_ok: boolean;
  buildable_by_right: boolean;
  /** Units the lot area alone would allow (density rule), null if no density rule */
  units_allowed_by_density: number | null;
  /** How far the lot falls short of the area it needs, as % of required (0 if it meets it) */
  area_shortfall_pct: number;
}

export interface DistrictSummary {
  district: string;
  homes: number;
  units_min: number;
  acres: number;
  units_per_acre: number;
  fails_use: number;
  fails_lot_area: number;
  fails_density: number;
  not_buildable_by_right: number;
  pct_not_buildable_by_right: number;
  /** Median lot size of homes, sq ft */
  median_lot_sqft: number;
  min_lot_area_sqft: number | null;
  lot_area_per_unit_sqft: number | null;
  source: string;
  notes?: string;
}

export interface HousingConformityAnalysis {
  parcels: ParcelHousingResult[];
  districts: DistrictSummary[];
  totals: {
    homes: number;
    units_min: number;
    not_buildable_by_right: number;
    pct_not_buildable_by_right: number;
    fails_use: number;
    fails_lot_area: number;
    fails_density: number;
    /** Homes whose units are prohibited (N) in their district */
    use_prohibited: number;
    /** Homes whose units need a special exception or CUP */
    use_needs_relief: number;
    /**
     * Homes that fail only on lot area or density, and by less than 10%.
     * These are the results most sensitive to measurement error.
     */
    marginal_area_only: number;
  };
  excluded: Record<ExclusionReason, number>;
  condo_units_seen: number;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

/**
 * Evaluate one parcel. Returns an exclusion reason if it can't be evaluated.
 *
 * @param lotAreaSqft - lot area to use (caller decides GIS vs Map Geo)
 */
export function evaluateParcel(
  parcel: EnrichedParcel,
  lotAreaSqft: number
): ParcelHousingResult | ExclusionReason {
  const cls = classifyAssessorCode(parcel.land_use_code);
  if (cls.category === 'condo_unit') return 'condo_unit_no_lot';
  if (cls.category !== 'residential' || cls.units_min === undefined) return 'not_residential';
  if (!parcel.zoning) return 'no_zoning';
  const rules = DISTRICT_HOUSING_RULES[parcel.zoning];
  if (!rules) return 'district_not_modeled';
  if (!(lotAreaSqft > 0)) return 'no_lot_area';

  const units = cls.units_min;
  const useRow = residentialUseForUnits(units);
  const permission = rules.uses[useRow];
  const perUnit = rules.lot_area_per_unit_sqft;
  const required = Math.max(rules.min_lot_area_sqft ?? 0, perUnit !== null ? perUnit * units : 0);

  const lotOk = rules.min_lot_area_sqft === null || lotAreaSqft >= rules.min_lot_area_sqft;
  const densityOk = perUnit === null || lotAreaSqft >= perUnit * units;
  const useOk = permission === 'P';

  return {
    parcel_id: parcel.parcel_id,
    address: parcel.address,
    district: parcel.zoning,
    land_use_code: parcel.land_use_code,
    housing_type: cls.label,
    units_min: units,
    units_max: cls.units_max ?? null,
    lot_area_sqft: Math.round(lotAreaSqft),
    use_row: useRow,
    use_permission: permission,
    min_lot_area_sqft: rules.min_lot_area_sqft,
    lot_area_per_unit_sqft: perUnit,
    required_lot_area_sqft: Math.round(required),
    lot_area_ok: lotOk,
    density_ok: densityOk,
    use_ok: useOk,
    buildable_by_right: lotOk && densityOk && useOk,
    units_allowed_by_density: perUnit !== null ? Math.floor(lotAreaSqft / perUnit) : null,
    area_shortfall_pct:
      required > lotAreaSqft ? Math.round(((required - lotAreaSqft) / required) * 1000) / 10 : 0,
  };
}

/**
 * Run the analysis over all parcels.
 *
 * @param lotArea - returns the lot area to use for a parcel (sq ft)
 */
export function analyzeHousingConformity(
  parcels: EnrichedParcel[],
  lotArea: (p: EnrichedParcel) => number = p => p.parcel_area_sqft
): HousingConformityAnalysis {
  const results: ParcelHousingResult[] = [];
  const excluded: Record<ExclusionReason, number> = {
    not_residential: 0,
    condo_unit_no_lot: 0,
    no_zoning: 0,
    district_not_modeled: 0,
    no_lot_area: 0,
  };

  for (const p of parcels) {
    const r = evaluateParcel(p, lotArea(p));
    if (typeof r === 'string') excluded[r]++;
    else results.push(r);
  }

  const byDistrict = new Map<string, ParcelHousingResult[]>();
  for (const r of results) {
    const list = byDistrict.get(r.district) ?? [];
    list.push(r);
    byDistrict.set(r.district, list);
  }

  const districts: DistrictSummary[] = [...byDistrict.entries()]
    .map(([district, list]) => {
      const rules = DISTRICT_HOUSING_RULES[district]!;
      const acres = list.reduce((s, r) => s + r.lot_area_sqft, 0) / 43560;
      const units = list.reduce((s, r) => s + r.units_min, 0);
      const notBuildable = list.filter(r => !r.buildable_by_right).length;
      return {
        district,
        homes: list.length,
        units_min: units,
        acres: Math.round(acres * 10) / 10,
        units_per_acre: acres > 0 ? Math.round((units / acres) * 10) / 10 : 0,
        fails_use: list.filter(r => !r.use_ok).length,
        fails_lot_area: list.filter(r => !r.lot_area_ok).length,
        fails_density: list.filter(r => !r.density_ok).length,
        not_buildable_by_right: notBuildable,
        pct_not_buildable_by_right: Math.round((notBuildable / list.length) * 1000) / 10,
        median_lot_sqft: Math.round(median(list.map(r => r.lot_area_sqft))),
        min_lot_area_sqft: rules.min_lot_area_sqft,
        lot_area_per_unit_sqft: rules.lot_area_per_unit_sqft,
        source: rules.dimensional_source,
        ...(rules.notes ? { notes: rules.notes } : {}),
      };
    })
    .sort((a, b) => b.homes - a.homes);

  const notBuildable = results.filter(r => !r.buildable_by_right).length;
  return {
    parcels: results,
    districts,
    totals: {
      homes: results.length,
      units_min: results.reduce((s, r) => s + r.units_min, 0),
      not_buildable_by_right: notBuildable,
      pct_not_buildable_by_right: results.length ? Math.round((notBuildable / results.length) * 1000) / 10 : 0,
      fails_use: results.filter(r => !r.use_ok).length,
      fails_lot_area: results.filter(r => !r.lot_area_ok).length,
      fails_density: results.filter(r => !r.density_ok).length,
      use_prohibited: results.filter(r => r.use_permission === 'N').length,
      use_needs_relief: results.filter(r => r.use_permission === 'S' || r.use_permission === 'CU').length,
      marginal_area_only: results.filter(
        r => !r.buildable_by_right && r.use_ok && r.area_shortfall_pct > 0 && r.area_shortfall_pct < 10
      ).length,
    },
    excluded,
    condo_units_seen: excluded.condo_unit_no_lot,
  };
}
