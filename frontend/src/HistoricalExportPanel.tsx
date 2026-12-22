import { useCallback, useEffect, useState } from 'react'

const API = (
  import.meta.env.VITE_API_BASE_URL ||
  'http://127.0.0.1:4000'
).replace(/\/$/, '')

type ExportItem = {
  id: number
  fileName: string
  assetName: string
  rowCount: number
  tagCount: number
  firstTime: string | null
  lastTime: string | null
}

function dateOnly(value: string | null): string {
  return value && value.length >= 10 ? value.slice(0, 10) : ''
}

function extractFilename(disposition: string | null, fallback: string): string {
  if (!disposition) return fallback
  const match = /filename="?([^";]+)"?/i.exec(disposition)
  return match?.[1] || fallback
}

export default function HistoricalExportPanel() {
  const [items, setItems] = useState<ExportItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selectedId, setSelectedId] = useState<number | ''>('')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [downloading, setDownloading] = useState(false)
  const [statusMessage, setStatusMessage] = useState('')

  const loadList = useCallback(async () => {
    setLoading(true)
    setError('')
    setStatusMessage('')
    try {
      const response = await fetch(`${API}/api/history/export-list`, {
        cache: 'no-store',
      })
      const body = await response.json().catch(() => ({}))
      if (!response.ok || !Array.isArray(body.data)) {
        throw new Error(body.message || 'Daftar data historis gagal dimuat.')
      }
      const list = body.data as ExportItem[]
      setItems(list)
      if (list.length > 0) {
        const current = list.find((item) => item.id === selectedId) ?? list[0]
        setSelectedId(current.id)
        setFromDate(dateOnly(current.firstTime))
        setToDate(dateOnly(current.lastTime))
      } else {
        setSelectedId('')
        setFromDate('')
        setToDate('')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Backend tidak dapat dihubungi.')
    } finally {
      setLoading(false)
    }
  }, [selectedId])

  useEffect(() => {
    void loadList()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const selected = items.find((item) => item.id === selectedId) ?? null

  function handleSelectChange(idValue: string) {
    const id = Number(idValue)
    const found = items.find((item) => item.id === id)
    if (!found) return
    setSelectedId(found.id)
    setFromDate(dateOnly(found.firstTime))
    setToDate(dateOnly(found.lastTime))
    setError('')
    setStatusMessage('')
  }

  async function handleExport() {
    if (!selected) return
    setError('')
    setStatusMessage('')

    if (fromDate && toDate && toDate < fromDate) {
      setError('Tanggal akhir tidak boleh lebih awal dari tanggal awal.')
      return
    }

    setDownloading(true)
    try {
      const params = new URLSearchParams()
      if (fromDate && toDate) {
        params.set('from', fromDate)
        params.set('to', toDate)
      }
      const query = params.toString() ? `?${params.toString()}` : ''
      const response = await fetch(`${API}/api/history/${selected.id}/export${query}`, {
        cache: 'no-store',
      })

      if (!response.ok) {
        const body = await response.json().catch(() => ({}))
        throw new Error(body.message || 'Gagal mengekspor data historis.')
      }

      const blob = await response.blob()
      const fallbackName = `${selected.assetName.replace(/[^A-Za-z0-9_-]+/g, '_')}_${fromDate || selected.id}.csv`
      const fileName = extractFilename(response.headers.get('content-disposition'), fallbackName)

      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = fileName
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      URL.revokeObjectURL(url)

      setStatusMessage(`Berhasil mengunduh ${fileName}.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ekspor data gagal diproses.')
    } finally {
      setDownloading(false)
    }
  }

  return (
    <section className="hd-card">
      <div className="hd-card-header">
        <div>
          <span className="hd-eyebrow">EKSPOR DATA HISTORIS</span>
          <h3>Unduh data kompresor dari MySQL</h3>
          <p>
            Pilih dataset yang sudah tersimpan di database, tentukan rentang tanggal (maksimal 31 hari / 50.000 baris), lalu unduh sebagai CSV siap buka di Excel.
          </p>
        </div>
        <span className="hd-badge hd-badge-green">CSV · UTF-8</span>
      </div>

      <div className="hd-card-body">
        {error && (
          <div className="hd-notice hd-notice-error" role="alert">
            {error}
          </div>
        )}

        {statusMessage && (
          <div className="hd-notice hd-notice-success" role="status">
            {statusMessage}
          </div>
        )}

        {loading ? (
          <div className="hd-notice hd-notice-info" role="status">
            Memuat daftar dataset historis dari database…
          </div>
        ) : items.length === 0 ? (
          <div className="hd-notice hd-notice-info">
            Belum ada data historis di database. Silakan impor file CSV/XLS terlebih dahulu pada tab <strong>Impor Data</strong>.
          </div>
        ) : (
          <>
            <div className="hd-export-grid">
              <label className="hd-export-field hd-export-field-wide">
                <span>Dataset tersimpan di MySQL</span>
                <select
                  value={selectedId}
                  disabled={downloading}
                  onChange={(e) => handleSelectChange(e.target.value)}
                >
                  {items.map((item) => (
                    <option key={item.id} value={item.id}>
                      #{item.id} · {item.assetName} · {item.fileName} ({item.rowCount.toLocaleString('id-ID')} baris)
                    </option>
                  ))}
                </select>
              </label>

              <label className="hd-export-field">
                <span>Dari tanggal</span>
                <input
                  type="date"
                  value={fromDate}
                  min={dateOnly(selected?.firstTime ?? null) || undefined}
                  max={dateOnly(selected?.lastTime ?? null) || undefined}
                  disabled={downloading}
                  onChange={(e) => setFromDate(e.target.value)}
                />
              </label>

              <label className="hd-export-field">
                <span>Sampai tanggal</span>
                <input
                  type="date"
                  value={toDate}
                  min={fromDate || dateOnly(selected?.firstTime ?? null) || undefined}
                  max={dateOnly(selected?.lastTime ?? null) || undefined}
                  disabled={downloading}
                  onChange={(e) => setToDate(e.target.value)}
                />
              </label>
            </div>

            {selected && (
              <div className="hd-export-meta">
                <div>
                  <span>Unit / Aset</span>
                  <strong>{selected.assetName}</strong>
                </div>
                <div>
                  <span>Rentang Tersedia</span>
                  <strong>
                    {selected.firstTime && selected.lastTime
                      ? `${selected.firstTime.slice(0, 10)} s/d ${selected.lastTime.slice(0, 10)}`
                      : '—'}
                  </strong>
                </div>
                <div>
                  <span>Total Baris Tersimpan</span>
                  <strong>{selected.rowCount.toLocaleString('id-ID')} baris</strong>
                </div>
                <div>
                  <span>Jumlah Tag Sensor</span>
                  <strong>{selected.tagCount} tag</strong>
                </div>
              </div>
            )}

            <div className="hd-actions">
              <button
                type="button"
                className="hd-button hd-secondary"
                disabled={downloading}
                onClick={() => void loadList()}
              >
                Muat ulang daftar
              </button>

              {selected?.firstTime && selected?.lastTime && (
                <button
                  type="button"
                  className="hd-button hd-secondary"
                  disabled={downloading}
                  onClick={() => {
                    setFromDate(dateOnly(selected.firstTime))
                    setToDate(dateOnly(selected.lastTime))
                  }}
                >
                  Pilih seluruh rentang
                </button>
              )}

              <button
                type="button"
                className="hd-button hd-primary"
                disabled={!selected || downloading}
                onClick={() => void handleExport()}
              >
                {downloading ? 'Menyiapkan CSV…' : 'Unduh CSV'}
              </button>
            </div>
          </>
        )}
      </div>
    </section>
  )
}
