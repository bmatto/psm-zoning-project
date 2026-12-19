/**
 * Classify Portsmouth assessor land use codes (the `land_use_code` field from
 * Map Geo, e.g. "1010", "111C") into categories and dwelling unit counts.
 *
 * Classification is by code, not by the free-text description, because the
 * descriptions contain typos ("MUNICPAL") and model suffixes ("MDL-94") that
 * broke the earlier substring matcher.
 *
 * Unit counts are lower bounds. "APT 4-7 UN" counts as 4, "APT OVER 8" as 9,
 * "MULTI HSES" (more than one house on a lot) as 2. Using the lower bound
 * means any density nonconformity reported is a floor, not an estimate.
 */

export type AssessorCategory =
  | 'residential'
  | 'condo_unit'
  | 'condo_common'
  | 'residential_land'
  | 'mixed_use'
  | 'commercial'
  | 'industrial'
  | 'utility'
  | 'exempt_public'
  | 'exempt_other'
  | 'open_land'
  | 'unknown';

export interface AssessorClass {
  category: AssessorCategory;
  /** Minimum dwelling units on the parcel, if residential with a known count */
  units_min?: number;
  /** Upper bound if the code states a range */
  units_max?: number;
  label: string;
}

const RESIDENTIAL: Record<string, AssessorClass> = {
  '1010': { category: 'residential', units_min: 1, units_max: 1, label: 'Single family' },
  '1012': { category: 'residential', units_min: 1, units_max: 1, label: 'Single family (water influence)' },
  '1013': { category: 'residential', units_min: 1, units_max: 1, label: 'Single family (waterfront)' },
  '1040': { category: 'residential', units_min: 2, units_max: 2, label: 'Two family' },
  '1050': { category: 'residential', units_min: 3, units_max: 3, label: 'Three family' },
  '1090': { category: 'residential', units_min: 2, label: 'Multiple houses on one lot' },
  '111C': { category: 'residential', units_min: 4, units_max: 7, label: 'Apartments, 4-7 units' },
  '1120': { category: 'residential', units_min: 9, label: 'Apartments, more than 8 units' },
  '1020': { category: 'condo_unit', units_min: 1, units_max: 1, label: 'Residential condo unit' },
  '102V': { category: 'condo_common', label: 'Condo site' },
  '995': { category: 'condo_common', label: 'Condo main (common land)' },
  '995V': { category: 'condo_common', label: 'Condo main (common land)' },
  '1060': { category: 'residential_land', label: 'Residential acreage, improved' },
  '1300': { category: 'residential_land', label: 'Residential land, developable' },
  '1310': { category: 'residential_land', label: 'Residential land, potentially developable' },
  '1320': { category: 'residential_land', label: 'Residential land, undevelopable' },
  '0130': { category: 'mixed_use', label: 'Mixed use, primarily residential' },
  '0310': { category: 'mixed_use', label: 'Mixed use, primarily commercial' },
  '121C': { category: 'commercial', label: 'Boarding house' },
};

/**
 * Classify an assessor land use code.
 * @param code - e.g. "1010", "903C"; trailing letter is a model/variant suffix
 */
export function classifyAssessorCode(code: string | null | undefined): AssessorClass {
  if (!code) return { category: 'unknown', label: 'No code' };
  const c = code.trim().toUpperCase();

  const exact = RESIDENTIAL[c];
  if (exact) return exact;

  const head = c.slice(0, 3);
  const first = c[0];

  if (first === '1') return { category: 'unknown', label: `Unmapped residential code ${c}` };
  if (head === '306') return { category: 'residential', units_min: 2, label: 'Manufactured housing park' };
  if (first === '3') return { category: 'commercial', label: 'Commercial' };
  if (head === '420' || head === '422' || head === '423' || head === '425' || head === '426' || head === '427' || head === '430') {
    return { category: 'utility', label: 'Utility' };
  }
  if (first === '4') return { category: 'industrial', label: 'Industrial' };
  if (head === '900' || head === '901' || head === '903') return { category: 'exempt_public', label: 'Government (federal, state, municipal)' };
  if (head === '908') return { category: 'exempt_public', label: 'Housing authority' };
  if (first === '9') return { category: 'exempt_other', label: 'Exempt (religious, charitable, school, other)' };
  if (head === '038') return { category: 'commercial', label: 'Marina' };
  if (head === '091') return { category: 'exempt_other', label: 'Charitable' };
  if (first === '0' || first === '5' || first === '6' || first === '8') {
    return { category: 'open_land', label: 'Current use, forest, farmland, wetland or unassessed' };
  }
  return { category: 'unknown', label: `Unmapped code ${c}` };
}
