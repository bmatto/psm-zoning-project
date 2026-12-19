/**
 * Residential standards transcribed from the Portsmouth Zoning Ordinance
 * (as amended through May 5, 2025), the copy checked in at
 * portsmouth_zoning_ord.pdf.
 *
 * Every value here carries the section it came from so a finding can be
 * traced back to the text. Values not stated in the ordinance are `null`
 * ("NR" = no requirement, "NA" = not applicable).
 *
 * Sources:
 *   - Section 10.440, Table of Uses, rows 1.10 to 1.53 (PDF p. 4-7 to 4-12)
 *   - Section 10.521, Dimensional Standards, Residential and Mixed Residential (p. 5-6)
 *   - Section 10.531, Dimensional Standards, Business and Industrial (p. 5-8)
 *   - Figures 10.5A41.10A-D, Character District development standards (Article 5A)
 *   - Section 10.5B71.10, Gateway density, dwelling units per acre (Article 5B)
 */

/** P = permitted, S = special exception, CU = conditional use permit, N = prohibited */
export type UsePermission = 'P' | 'S' | 'CU' | 'N';

/** Residential use rows of Table 10.440 that map to a unit count */
export type ResidentialUse = 'single_family' | 'two_family' | 'mf_3_4' | 'mf_5_8' | 'mf_9_plus';

export interface DistrictHousingRules {
  district: string;
  /** Minimum lot area in sq ft, null if NR/NA */
  min_lot_area_sqft: number | null;
  /** Minimum lot area per dwelling unit in sq ft, null if NR/NA */
  lot_area_per_unit_sqft: number | null;
  /** Table 10.440 permissions by residential use */
  uses: Record<ResidentialUse, UsePermission>;
  /** Where the dimensional values came from */
  dimensional_source: string;
  /** Caveats a reader needs before citing results for this district */
  notes?: string;
}

/**
 * Table 10.440 columns, left to right, as printed. Several districts share a
 * column (e.g. "SRA / SRB").
 */
const USE_COLUMNS: string[][] = [
  ['R'],
  ['SRA', 'SRB'],
  ['GRA', 'GRB'],
  ['GRC'],
  ['GA/MH'],
  ['MRO', 'CD4-L1'],
  ['CD4-L2'],
  ['MRB'],
  ['CD5', 'CD4'],
  ['GB'],
  ['G1'],
  ['G2'],
  ['B', 'CD4-W'],
  ['WB'],
  ['OR'],
  ['I'],
  ['WI'],
];

/** Table 10.440 rows, one letter per column above, copied from the PDF */
const USE_ROWS: Record<ResidentialUse, string> = {
  single_family: 'P P P P N P P P N N P P N N N N N', // 1.10
  two_family:    'N N P P P P P P P N P P N N N N N', // 1.30
  mf_3_4:        'N N S P P P P P P N P P P N N N N', // 1.51
  mf_5_8:        'N N N S P P P P P N P P P N N N N', // 1.52
  mf_9_plus:     'N N N N P N N N P N P P P N N N N', // 1.53
};

function buildUseTable(): Record<string, Record<ResidentialUse, UsePermission>> {
  const table: Record<string, Record<ResidentialUse, UsePermission>> = {};
  const parsed = Object.fromEntries(
    Object.entries(USE_ROWS).map(([use, row]) => {
      const cells = row.trim().split(/\s+/) as UsePermission[];
      if (cells.length !== USE_COLUMNS.length) {
        throw new Error(`Table 10.440 row ${use} has ${cells.length} cells, expected ${USE_COLUMNS.length}`);
      }
      return [use, cells];
    })
  ) as Record<ResidentialUse, UsePermission[]>;

  USE_COLUMNS.forEach((districts, col) => {
    for (const d of districts) {
      table[d] = {
        single_family: parsed.single_family[col]!,
        two_family: parsed.two_family[col]!,
        mf_3_4: parsed.mf_3_4[col]!,
        mf_5_8: parsed.mf_5_8[col]!,
        mf_9_plus: parsed.mf_9_plus[col]!,
      };
    }
  });
  return table;
}

export const RESIDENTIAL_USE_TABLE = buildUseTable();

const ACRE = 43560;

/** Dimensional values: [min lot area, lot area per unit, source, notes?] */
const DIMENSIONS: Record<string, [number | null, number | null, string, string?]> = {
  R: [5 * ACRE, 5 * ACRE, '10.521'],
  SRA: [ACRE, ACRE, '10.521'],
  SRB: [15000, 15000, '10.521'],
  GRA: [7500, 7500, '10.521'],
  GRB: [5000, 5000, '10.521'],
  GRC: [3500, 3500, '10.521'],
  'GA/MH': [5 * ACRE, 10000, '10.521', 'Manufactured housing parks have separate standards (10.816).'],
  MRO: [7500, 7500, '10.521'],
  MRB: [7500, 7500, '10.521'],
  B: [20000, 2500, '10.531', 'Multifamily in B requires at least 1/3 of floor area to be nonresidential (10.813); not checked.'],
  GB: [ACRE, null, '10.531'],
  WB: [20000, null, '10.531'],
  I: [2 * ACRE, null, '10.531'],
  WI: [2 * ACRE, null, '10.531'],
  OR: [3 * ACRE, null, '10.531'],
  'CD4-L1': [null, 3000, 'Figure 10.5A41.10A'],
  'CD4-L2': [null, 3000, 'Figure 10.5A41.10A'],
  'CD4-W': [5000, 2500, 'Figure 10.5A41.10B'],
  CD4: [null, null, 'Figure 10.5A41.10C'],
  CD5: [null, null, 'Figure 10.5A41.10D'],
  G1: [
    null,
    ACRE / 16,
    '10.5B71.10',
    'Gateway density is 16 units/acre by right (24 by conditional use) for new single-building development; applied here as lot area per unit.',
  ],
  G2: [null, ACRE / 16, '10.5B71.10', 'Same as G1.'],
};

export const DISTRICT_HOUSING_RULES: Record<string, DistrictHousingRules> = Object.fromEntries(
  Object.entries(DIMENSIONS).map(([district, [lot, perUnit, source, notes]]) => {
    const uses = RESIDENTIAL_USE_TABLE[district];
    if (!uses) throw new Error(`No Table 10.440 column for ${district}`);
    return [
      district,
      {
        district,
        min_lot_area_sqft: lot,
        lot_area_per_unit_sqft: perUnit,
        uses,
        dimensional_source: source,
        ...(notes ? { notes } : {}),
      },
    ];
  })
);

/** Map a unit count to the Table 10.440 row that governs it */
export function residentialUseForUnits(units: number): ResidentialUse {
  if (units <= 1) return 'single_family';
  if (units === 2) return 'two_family';
  if (units <= 4) return 'mf_3_4';
  if (units <= 8) return 'mf_5_8';
  return 'mf_9_plus';
}
