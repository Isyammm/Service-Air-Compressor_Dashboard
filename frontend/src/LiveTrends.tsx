import { useState } from 'react'
import InteractiveTrendChart from './InteractiveTrendChart'
import { ACTIVE_UNIT_NUMBERS } from './fleetConfig'
import { parameterKey } from './liveHistory'
import type { LiveHistory } from './liveHistory'
import type { DynamicParameter, FleetUnit } from './useHistoricalFleet'

type Props = {
  history: LiveHistory
  units: FleetUnit[]
  unitId: string
  initialTag: string
  onUnitChange: (id: string) => void
  message: string
}

const MAX_SELECTED = 6

const SERIES_STYLES = [
  { color: '#38bdf8', dashed: false },
  { color: '#a78bfa', dashed: true },
  { color: '#34d399', dashed: false },
  { color: '#fbbf24', dashed: true },
  { color: '#fb7185', dashed: false },
  { color: '#f97316', dashed: true },
] as const

export default function LiveTrends(props: Props) {
  return <LiveTrendContent key={`${props.unitId}:${props.initialTag}`} {...props} />
}

function LiveTrendContent({ history, units, unitId, initialTag, onUnitChange, message }: Props) {
  const [selectedTags, setSelectedTags] = useState<string[]>(() => (initialTag ? [initialTag] : []))
  const [search, setSearch] = useState('')
  const [frozen, setFrozen] = useState<{ history: LiveHistory; units: FleetUnit[] } | null>(null)

  const activeUnits = frozen?.units ?? units
  const parameters = activeUnits.find((unit) => unit.id === unitId)?.customParameters ?? []
  const points = (frozen?.history ?? history)[unitId] ?? []
  const lastTime = points.at(-1)?.time ?? 0

  // Resolusi parameter terpilih terhadap daftar parameter unit aktif; fallback ke parameter pertama jika kosong
  const resolvedSelected: DynamicParameter[] = selectedTags
    .map((key) => parameters.find((p) => p.tag === key || p.suffix === key))
    .filter((p): p is DynamicParameter => Boolean(p))

  const activeParams =
    resolvedSelected.length > 0
      ? resolvedSelected
      : parameters.length > 0
        ? [parameters[0]]
        : []

  const activeTagSet = new Set(activeParams.map((p) => p.tag))

  const query = search.trim().toLowerCase()
  const filteredParams = query
    ? parameters.filter(
        (p) =>
          p.label.toLowerCase().includes(query) ||
          p.tag.toLowerCase().includes(query) ||
          p.unit.toLowerCase().includes(query),
      )
    : parameters

  function toggleTag(tag: string) {
    setSelectedTags((prev) => {
      const current = prev.length > 0 ? prev : activeParams.map((p) => p.tag)
      if (current.includes(tag)) {
        const next = current.filter((item) => item !== tag)
        return next.length > 0 ? next : current
      }
      if (current.length >= MAX_SELECTED) return current
      return [...current, tag]
    })
  }

  // Kelompokkan seri berdasarkan satuan agar parameter beda satuan tidak tercampur dalam 1 sumbu Y
  const styleByTag = new Map(
    activeParams.map((p, index) => [p.tag, SERIES_STYLES[index % SERIES_STYLES.length]] as const),
  )

  const groupsByUnit = new Map<string, DynamicParameter[]>()
  for (const param of activeParams) {
    const unitKey = param.unit.trim() || 'Tanpa satuan'
    const list = groupsByUnit.get(unitKey) ?? []
    list.push(param)
    groupsByUnit.set(unitKey, list)
  }

  const chartGroups = [...groupsByUnit.entries()].map(([unitLabel, groupParams]) => {
    const series = groupParams.map((p) => {
      const style = styleByTag.get(p.tag) ?? SERIES_STYLES[0]
      return {
        tag: parameterKey(p.tag, p.unit),
        label: p.label,
        unit: p.unit,
        color: style.color,
        dashed: style.dashed,
      }
    })
    const hasValidPoint =
      lastTime > 0 &&
      series.some((s) => points.some((point) => point.values[s.tag] != null))

    return { unitLabel, series, hasValidPoint }
  })

  const startTime = Math.min(points[0]?.time ?? lastTime - 60_000, lastTime - 60_000)

  return (
    <section className="panel sac-trends">
      <div className="panel-header">
        <div>
          <h2>Process &amp; Trends · {unitId}</h2>
          <p>
            {message} · {activeParams.length}/{MAX_SELECTED} parameter
          </p>
        </div>

        <button
          type="button"
          className="secondary-button"
          disabled={!activeParams.length}
          onClick={() => setFrozen(frozen ? null : { history, units })}
        >
          {frozen ? 'Lanjutkan grafik' : 'Jeda grafik untuk zoom'}
        </button>
      </div>

      <div className="history-toolbar">
        <label>
          Kompresor
          <select
            className="history-select"
            value={unitId}
            onChange={(e) => onUnitChange(e.target.value)}
          >
            {ACTIVE_UNIT_NUMBERS.map((n) => (
              <option key={n} value={`SAC#${n}`}>
                SAC#{n}
              </option>
            ))}
          </select>
        </label>
      </div>

      <p className="muted">
        Waktu grafik: WITA (UTC+08:00) · Maksimal 600 titik / 10 menit selama sesi aktif.
        {frozen ? ' Grafik dijeda; pembacaan kartu tetap berjalan.' : ''}
      </p>

      <details className="trend-picker">
        <summary>
          Parameter grafik · {activeParams.length} dipilih
        </summary>

        <input
          className="history-select"
          type="search"
          placeholder="Cari nama parameter atau tag…"
          aria-label="Cari parameter"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />

        <div className="trend-parameter-grid">
          {filteredParams.map((p) => {
            const checked = activeTagSet.has(p.tag)
            return (
              <label
                key={p.tag}
                title={p.tag}
                style={{
                  display: 'flex',
                  cursor: 'pointer',
                  border: '1px solid #304357',
                }}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={!checked && activeParams.length >= MAX_SELECTED}
                  onChange={() => toggleTag(p.tag)}
                />
                <span style={{ overflowWrap: 'anywhere' }}>
                  {p.label}
                  <small style={{ display: 'block' }}>
                    {p.unit || '—'}
                  </small>
                </span>
              </label>
            )
          })}
        </div>

        {filteredParams.length === 0 && (
          <p className="muted">Tidak ada parameter yang cocok.</p>
        )}
      </details>

      {activeParams.length > 0 && (
        <div className="trend-legend">
          {activeParams.map((p) => {
            const style = styleByTag.get(p.tag) ?? SERIES_STYLES[0]
            return (
              <button
                key={p.tag}
                type="button"
                title={
                  activeParams.length > 1
                    ? `Klik untuk sembunyikan ${p.label}`
                    : p.label
                }
                style={{ color: style.color }}
                onClick={() => toggleTag(p.tag)}
              >
                {style.dashed ? '---' : '—'} {p.label}
                {p.unit ? ` (${p.unit})` : ''}
              </button>
            )
          })}
        </div>
      )}

      {chartGroups.length > 0 ? (
        chartGroups.map((group) =>
          group.hasValidPoint ? (
            <InteractiveTrendChart
              key={group.unitLabel}
              timeZone="Asia/Makassar"
              points={points}
              series={group.series}
              start={startTime}
              end={lastTime}
              title={group.unitLabel}
            />
          ) : (
            <div className="empty-state" key={group.unitLabel}>
              Menunggu sampel valid untuk parameter ({group.unitLabel}).
            </div>
          ),
        )
      ) : (
        <div className="empty-state">
          Menunggu konfigurasi parameter dari sumber data.
        </div>
      )}
    </section>
  )
}
