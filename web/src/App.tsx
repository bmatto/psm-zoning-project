import { useMemo, useRef, useState } from 'react'
import { parcels, summary, type Parcel } from './data'

const REPO = 'https://github.com/bmatto/psm-zoning-project'
const REPORT = `${REPO}/blob/main/output/housing/Housing_Conformity.md`
const CSV = `${REPO}/blob/main/output/housing/housing_conformity_parcels.csv`

const fmt = (n: number | null | undefined) => (n == null ? 'NR' : Math.round(n).toLocaleString('en-US'))
const pct = (n: number, d: number) => `${((n / d) * 100).toFixed(1)}%`

const dataDate = new Date(`${summary.source_data_date}T12:00:00`).toLocaleDateString('en-US', {
  year: 'numeric',
  month: 'long',
  day: 'numeric',
})

type Status = 'all' | 'not' | 'ok' | 'lot' | 'density' | 'useN' | 'useS' | 'marginal'

const STATUS_LABELS: Record<Status, string> = {
  all: 'All homes',
  not: 'Not buildable by right',
  ok: 'Buildable by right',
  lot: 'Lot below district minimum',
  density: 'Too many units for lot area',
  useN: 'Unit count not permitted',
  useS: 'Unit count needs special exception / CUP',
  marginal: 'Short on area by under 10%, area only',
}

const isMarginal = (p: Parcel) =>
  !p.buildable && p.use === 'P' && p.shortfall != null && p.shortfall > 0 && p.shortfall < 10

const matches: Record<Status, (p: Parcel) => boolean> = {
  all: () => true,
  not: (p) => !p.buildable,
  ok: (p) => p.buildable,
  lot: (p) => !p.lotOk,
  density: (p) => !p.densityOk,
  useN: (p) => p.use === 'N',
  useS: (p) => p.use === 'S',
  marginal: isMarginal,
}

function reasons(p: Parcel): string {
  if (p.buildable) return 'By right'
  const r: string[] = []
  if (!p.lotOk) r.push('Lot size')
  if (!p.densityOk) r.push('Density')
  if (p.use === 'N') r.push('Use not permitted')
  if (p.use === 'S') r.push('Use needs SE/CUP')
  return r.join(' · ')
}

const PAGE = 100

export default function App() {
  const t = summary.totals
  const x = summary.excluded
  const [query, setQuery] = useState('')
  const [district, setDistrict] = useState('')
  const [status, setStatus] = useState<Status>('all')
  const [limit, setLimit] = useState(PAGE)
  const lookupRef = useRef<HTMLElement>(null)

  const districts = useMemo(
    () => [...summary.districts].sort((a, b) => b.homes - a.homes),
    [],
  )

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return parcels.filter(
      (p) =>
        (!district || p.district === district) &&
        matches[status](p) &&
        (!q || p.search.includes(q)),
    )
  }, [query, district, status])

  const pickDistrict = (d: string) => {
    setDistrict(d)
    setLimit(PAGE)
    lookupRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const stats: { label: string; value: number; ref: string }[] = [
    { label: 'Lot smaller than the district minimum lot area', value: t.fails_lot_area, ref: '10.521, 10.531, Art. 5A' },
    { label: 'More units than the lot area per dwelling unit allows', value: t.fails_density, ref: '10.521, Art. 5A, 10.5B71.10' },
    { label: 'Unit count not permitted in the district', value: t.use_prohibited, ref: 'Table 10.440 "N"' },
    { label: 'Unit count needs a special exception or CUP', value: t.use_needs_relief, ref: 'Table 10.440 "S"' },
    { label: 'Short on area by less than 10%, and passes use', value: t.marginal_area_only, ref: 'most sensitive to measurement' },
  ]

  return (
    <>
      <header className="band">
        <div className="wrap">
          <a className="back" href="/analysis/">← City Analysis</a>
          <a className="home" href="/">portsmouth.byronmatto.com</a>
        </div>
      </header>

      <main className="wrap">
        <p className="kicker">Mayor's Blue Ribbon Housing Committee</p>
        <h1>Portsmouth Zoning Analysis</h1>
        <p className="meta">
          Parcel data collected {dataDate} · Portsmouth Zoning Ordinance as amended through May 5, 2025
        </p>
        <div className="slot">[Byron writes: what this shows and why it matters]</div>

        <section aria-labelledby="h-citywide">
          <h2 id="h-citywide">Citywide</h2>
          <div className="hero">
            <div className="hero-num">{t.pct_not_buildable_by_right.toFixed(1)}%</div>
            <div className="hero-text">
              of residential lots fail at least one zoning check for the home already on them:{' '}
              <b>{fmt(t.not_buildable_by_right)}</b> of <b>{fmt(t.homes)}</b> homes.
            </div>
          </div>
          <ul className="stats">
            {stats.map((s) => (
              <li key={s.label}>
                <span className="stat-num">{fmt(s.value)}</span>
                <span className="stat-pct">{pct(s.value, t.homes)}</span>
                <span className="stat-label">{s.label}</span>
                <span className="stat-ref">{s.ref}</span>
              </li>
            ))}
          </ul>
          <p className="note">
            A lot can fail more than one check, so the rows above overlap. Using Map Geo lot areas
            instead of State GIS parcel polygons gives{' '}
            {fmt(summary.mapgeo_area_cross_check.not_buildable_by_right)} of{' '}
            {fmt(summary.mapgeo_area_cross_check.homes)} (
            {summary.mapgeo_area_cross_check.pct_not_buildable_by_right}%).
          </p>
        </section>

        <section aria-labelledby="h-district">
          <h2 id="h-district">By zoning district</h2>
          <div className="scroll">
            <table className="districts">
              <thead>
                <tr>
                  <th>District</th>
                  <th className="n">Homes</th>
                  <th className="n">Median lot (sf)</th>
                  <th className="n">Min lot (sf)</th>
                  <th className="n">Lot area / unit (sf)</th>
                  <th className="bar-col">Not buildable by right</th>
                  <th>Source</th>
                </tr>
              </thead>
              <tbody>
                {districts.map((d) => (
                  <tr key={d.district}>
                    <td>
                      <button
                        className="linkish"
                        onClick={() => pickDistrict(d.district)}
                        title={`Show ${d.district} homes in the lookup`}
                      >
                        {d.district}
                      </button>
                    </td>
                    <td className="n">{fmt(d.homes)}</td>
                    <td className="n">{fmt(d.median_lot_sqft)}</td>
                    <td className="n">{fmt(d.min_lot_area_sqft)}</td>
                    <td className="n">{fmt(d.lot_area_per_unit_sqft)}</td>
                    <td
                      className="bar-col"
                      title={`${d.district}: ${fmt(d.not_buildable_by_right)} of ${fmt(d.homes)} not buildable by right (lot size ${fmt(d.fails_lot_area)}, density ${fmt(d.fails_density)}, use ${fmt(d.fails_use)})`}
                    >
                      <span className="bar-track">
                        <span className="bar" style={{ width: `${d.pct_not_buildable_by_right}%` }} />
                      </span>
                      <span className="bar-val">
                        {d.pct_not_buildable_by_right.toFixed(1)}%{' '}
                        <span className="muted">({fmt(d.not_buildable_by_right)})</span>
                      </span>
                    </td>
                    <td className="src">{d.source}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="note">NR = no requirement in the ordinance. Select a district to list its homes.</p>
        </section>

        <section aria-labelledby="h-lookup" ref={lookupRef}>
          <h2 id="h-lookup">Look up a property</h2>
          <div className="filters">
            <label>
              <span>Address or parcel</span>
              <input
                type="search"
                value={query}
                placeholder="e.g. Winchester St"
                onChange={(e) => {
                  setQuery(e.target.value)
                  setLimit(PAGE)
                }}
              />
            </label>
            <label>
              <span>District</span>
              <select
                value={district}
                onChange={(e) => {
                  setDistrict(e.target.value)
                  setLimit(PAGE)
                }}
              >
                <option value="">All districts</option>
                {districts.map((d) => (
                  <option key={d.district} value={d.district}>
                    {d.district}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Result</span>
              <select
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value as Status)
                  setLimit(PAGE)
                }}
              >
                {(Object.keys(STATUS_LABELS) as Status[]).map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p className="count" aria-live="polite">
            {fmt(filtered.length)} {filtered.length === 1 ? 'home' : 'homes'}
            {filtered.length > 0 && ` · ${fmt(filtered.filter((p) => !p.buildable).length)} not buildable by right`}
          </p>
          <div className="scroll">
            <table className="parcels">
              <thead>
                <tr>
                  <th>Address</th>
                  <th>Parcel</th>
                  <th>District</th>
                  <th>Type</th>
                  <th className="n">Units</th>
                  <th className="n">Lot (sf)</th>
                  <th className="n">Required (sf)</th>
                  <th className="n">Short by</th>
                  <th>Result</th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={9} className="empty">No homes match these filters.</td>
                  </tr>
                )}
                {filtered.slice(0, limit).map((p) => (
                  <tr key={p.id} className={p.buildable ? '' : 'fail'}>
                    <td>{p.address}</td>
                    <td className="mono">{p.id}</td>
                    <td>{p.district}</td>
                    <td>{p.type}</td>
                    <td className="n">{p.units}</td>
                    <td className="n">{fmt(p.lot)}</td>
                    <td className="n">{p.required == null ? '—' : fmt(p.required)}</td>
                    <td className="n">{p.shortfall != null && p.shortfall > 0 ? `${p.shortfall}%` : '—'}</td>
                    <td>{reasons(p)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {filtered.length > limit && (
            <button className="more" onClick={() => setLimit(limit + PAGE * 5)}>
              Show more ({fmt(filtered.length - limit)} remaining)
            </button>
          )}
        </section>

        <section aria-labelledby="h-method">
          <h2 id="h-method">Method</h2>
          <ul className="method">
            <li>
              Each lot with a house, two-family, three-family or apartment building is checked for the
              home already on it: the unit count's use permission (Table 10.440), the district minimum
              lot area, and the lot area per dwelling unit (10.521, 10.531, Article 5A, 10.5B71.10).
              Frontage, setbacks, height, coverage and parking are not checked.
            </li>
            <li>
              Lot area comes from State GIS parcel polygons. Unit counts come from assessor land-use
              codes and are lower bounds, so the counts here are floors.
            </li>
            <li>
              Not evaluated: {fmt(x['not_residential'] ?? 0)} nonresidential lots,{' '}
              {fmt(x['condo_unit_no_lot'] ?? 0)} condominium units without their own lot,{' '}
              {fmt((x['no_zoning'] ?? 0) + (x['district_not_modeled'] ?? 0))} lots with no or unmodeled
              zoning.
            </li>
            <li>
              Not buildable by right means a variance, special exception or conditional use permit would
              be needed to build the same home on the same lot today. It does not mean the existing home
              is illegal.
            </li>
          </ul>
          <p className="links">
            <a href={REPORT}>Full report</a> · <a href={CSV}>Parcel data (CSV)</a> ·{' '}
            <a href={REPO}>Source code</a>
          </p>
        </section>
      </main>

      <footer>
        <div className="wrap">
          <div className="slot">[Byron writes: disclaimer (personal analysis, not an official City of Portsmouth publication)]</div>
        </div>
      </footer>
    </>
  )
}
