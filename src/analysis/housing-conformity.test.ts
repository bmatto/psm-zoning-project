import { describe, it, expect } from 'vitest';
import type { EnrichedParcel } from '../types/index.js';
import { analyzeHousingConformity, evaluateParcel } from './housing-conformity.js';
import { DISTRICT_HOUSING_RULES, RESIDENTIAL_USE_TABLE, residentialUseForUnits } from '../zoning/ordinance.js';
import { classifyAssessorCode } from '../zoning/assessor-codes.js';
import { classifyLandUse } from '../zoning/rules.js';

function parcel(over: Partial<EnrichedParcel>): EnrichedParcel {
  return {
    parcel_id: 'X',
    address: '1 Test St',
    zoning: 'GRA',
    land_use_code: '1010',
    land_use_desc: 'SINGLE FAM  MDL-01',
    total_value: 500000,
    land_value: 200000,
    parcel_area_acres: 0.2,
    parcel_area_sqft: 8712,
    building_footprint_sqft: 0,
    lot_coverage_pct: 0,
    owner: null,
    account: null,
    ...over,
  };
}

describe('ordinance tables', () => {
  it('matches Table 10.440 for spot-checked cells', () => {
    expect(RESIDENTIAL_USE_TABLE['SRB']!.two_family).toBe('N');
    expect(RESIDENTIAL_USE_TABLE['GRA']!.two_family).toBe('P');
    expect(RESIDENTIAL_USE_TABLE['GRA']!.mf_3_4).toBe('S');
    expect(RESIDENTIAL_USE_TABLE['GRA']!.mf_5_8).toBe('N');
    expect(RESIDENTIAL_USE_TABLE['GRC']!.mf_5_8).toBe('S');
    expect(RESIDENTIAL_USE_TABLE['GA/MH']!.single_family).toBe('N');
    expect(RESIDENTIAL_USE_TABLE['CD4']!.single_family).toBe('N');
    expect(RESIDENTIAL_USE_TABLE['CD4-W']!.mf_9_plus).toBe('P');
    expect(RESIDENTIAL_USE_TABLE['MRO']!.mf_9_plus).toBe('N');
  });

  it('matches Table 10.521 lot area per dwelling unit', () => {
    expect(DISTRICT_HOUSING_RULES['SRB']!.lot_area_per_unit_sqft).toBe(15000);
    expect(DISTRICT_HOUSING_RULES['GRB']!.lot_area_per_unit_sqft).toBe(5000);
    expect(DISTRICT_HOUSING_RULES['GA/MH']!.lot_area_per_unit_sqft).toBe(10000);
    expect(DISTRICT_HOUSING_RULES['B']!.lot_area_per_unit_sqft).toBe(2500);
  });

  it('maps unit counts to Table 10.440 rows', () => {
    expect(residentialUseForUnits(1)).toBe('single_family');
    expect(residentialUseForUnits(2)).toBe('two_family');
    expect(residentialUseForUnits(4)).toBe('mf_3_4');
    expect(residentialUseForUnits(5)).toBe('mf_5_8');
    expect(residentialUseForUnits(9)).toBe('mf_9_plus');
  });
});

describe('assessor codes', () => {
  it('classifies codes the old matcher missed', () => {
    expect(classifyAssessorCode('1013')).toMatchObject({ category: 'residential', units_min: 1 });
    expect(classifyAssessorCode('1050')).toMatchObject({ category: 'residential', units_min: 3 });
    expect(classifyAssessorCode('111C')).toMatchObject({ units_min: 4, units_max: 7 });
    expect(classifyAssessorCode('903C').category).toBe('exempt_public');
    expect(classifyAssessorCode('0310').category).toBe('mixed_use');
  });

  it('classifyLandUse prefers the code over the description', () => {
    expect(classifyLandUse('MUNICPAL  MDL-00', '9030')).toBe('municipal');
    expect(classifyLandUse('SFR WATERFRONT', '1013')).toBe('single_family');
    expect(classifyLandUse('OFF CONDO  MDL-06', '3401')).toBe('commercial');
    // Falls back to description when there is no usable code
    expect(classifyLandUse('SINGLE FAM', '130')).toBe('single_family');
  });
});

describe('evaluateParcel', () => {
  it('flags a GRB single family on a 3,600 sf lot', () => {
    const r = evaluateParcel(parcel({ zoning: 'GRB' }), 3600);
    if (typeof r === 'string') throw new Error(r);
    expect(r.lot_area_ok).toBe(false);
    expect(r.density_ok).toBe(false);
    expect(r.use_ok).toBe(true);
    expect(r.buildable_by_right).toBe(false);
    expect(r.area_shortfall_pct).toBeCloseTo(28);
  });

  it('requires lot area per unit for a two family', () => {
    // GRA: 2 units need 15,000 sf even though the lot clears the 7,500 minimum
    const r = evaluateParcel(parcel({ land_use_code: '1040' }), 10000);
    if (typeof r === 'string') throw new Error(r);
    expect(r.lot_area_ok).toBe(true);
    expect(r.density_ok).toBe(false);
    expect(r.required_lot_area_sqft).toBe(15000);
  });

  it('treats a two family in SRB as prohibited regardless of lot size', () => {
    const r = evaluateParcel(parcel({ zoning: 'SRB', land_use_code: '1040' }), 100000);
    if (typeof r === 'string') throw new Error(r);
    expect(r.use_permission).toBe('N');
    expect(r.buildable_by_right).toBe(false);
  });

  it('passes a conforming lot', () => {
    const r = evaluateParcel(parcel({}), 8000);
    if (typeof r === 'string') throw new Error(r);
    expect(r.buildable_by_right).toBe(true);
    expect(r.units_allowed_by_density).toBe(1);
  });

  it('excludes condo units, nonresidential and unmodeled districts', () => {
    expect(evaluateParcel(parcel({ land_use_code: '1020' }), 0)).toBe('condo_unit_no_lot');
    expect(evaluateParcel(parcel({ land_use_code: '3400' }), 9000)).toBe('not_residential');
    expect(evaluateParcel(parcel({ zoning: 'M' }), 9000)).toBe('district_not_modeled');
    expect(evaluateParcel(parcel({ zoning: null }), 9000)).toBe('no_zoning');
    expect(evaluateParcel(parcel({}), 0)).toBe('no_lot_area');
  });
});

describe('analyzeHousingConformity', () => {
  it('summarizes by district and totals', () => {
    const a = analyzeHousingConformity(
      [
        parcel({ parcel_id: 'a', parcel_area_sqft: 8000 }),
        parcel({ parcel_id: 'b', parcel_area_sqft: 7000 }),
        parcel({ parcel_id: 'c', land_use_code: '3400' }),
      ]
    );
    expect(a.totals.homes).toBe(2);
    expect(a.totals.not_buildable_by_right).toBe(1);
    expect(a.totals.marginal_area_only).toBe(1); // 7,000 vs 7,500 is a 6.7% shortfall
    expect(a.excluded.not_residential).toBe(1);
    expect(a.districts[0]).toMatchObject({ district: 'GRA', homes: 2, fails_lot_area: 1 });
  });
});
