import summaryJson from './data/summary.json'
import parcelsJson from './data/parcels.json'

export interface District {
  district: string
  homes: number
  units_min: number
  acres: number
  units_per_acre: number
  fails_use: number
  fails_lot_area: number
  fails_density: number
  not_buildable_by_right: number
  pct_not_buildable_by_right: number
  median_lot_sqft: number
  min_lot_area_sqft: number | null
  lot_area_per_unit_sqft: number | null
  source: string
}

export interface Totals {
  homes: number
  units_min: number
  not_buildable_by_right: number
  pct_not_buildable_by_right: number
  fails_use: number
  fails_lot_area: number
  fails_density: number
  use_prohibited: number
  use_needs_relief: number
  marginal_area_only: number
}

export interface Summary {
  source_data_date: string
  districts: District[]
  totals: Totals
  excluded: Record<string, number>
  mapgeo_area_cross_check: Totals
}

export const summary = summaryJson as unknown as Summary

interface Columns {
  id: string[]
  address: string[]
  district: string[]
  type: string[]
  units: number[]
  lot: (number | null)[]
  required: (number | null)[]
  shortfall: (number | null)[]
  use: string[]
  lotOk: boolean[]
  densityOk: boolean[]
  buildable: boolean[]
  allowedUnits: (number | null)[]
}

export interface Parcel {
  id: string
  address: string
  district: string
  type: string
  units: number
  lot: number | null
  required: number | null
  shortfall: number | null
  use: string
  lotOk: boolean
  densityOk: boolean
  buildable: boolean
  allowedUnits: number | null
  search: string
}

const c = parcelsJson as unknown as Columns
export const parcels: Parcel[] = c.id.map((id, i) => ({
  id,
  address: c.address[i]!,
  district: c.district[i]!,
  type: c.type[i]!,
  units: c.units[i]!,
  lot: c.lot[i]!,
  required: c.required[i]!,
  shortfall: c.shortfall[i]!,
  use: c.use[i]!,
  lotOk: c.lotOk[i]!,
  densityOk: c.densityOk[i]!,
  buildable: c.buildable[i]!,
  allowedUnits: c.allowedUnits[i]!,
  search: `${c.address[i]} ${id}`.toLowerCase(),
}))
