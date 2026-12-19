/**
 * Lot areas from the State GIS parcel layer (Portsmouth_Parcels.csv).
 *
 * SHAPE__Area is the polygon area in sq ft. Map Geo's parcelArea is in acres
 * rounded to 0.01 (+/- 218 sq ft), which is too coarse for checks against
 * minimums like 3,500 or 5,000 sq ft. Some parcels have several polygons
 * (several rows with the same displayid); their areas are summed.
 */

import { parse } from 'csv-parse/sync';
import { readFileSync } from 'fs';

export function loadGisLotAreas(csvPath: string): Map<string, number> {
  const rows: Record<string, string>[] = parse(readFileSync(csvPath, 'utf-8'), {
    columns: true,
    skip_empty_lines: true,
    trim: true,
    bom: true,
  });
  const areas = new Map<string, number>();
  for (const row of rows) {
    const id = row['displayid'];
    const area = parseFloat(row['SHAPE__Area'] ?? '');
    if (!id || !(area > 0)) continue;
    areas.set(id, (areas.get(id) ?? 0) + area);
  }
  return areas;
}
