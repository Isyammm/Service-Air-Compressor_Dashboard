import { Router } from 'express'
import { pool } from './db.js'

const MAX_EXPORT_ROWS = 50000
const MAX_RANGE_DAYS = 31

function parseJson(value) {
  return typeof value === 'string' ? JSON.parse(value) : value
}

export function isValidIsoDate(value) {
  return (
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
  )
}

/**
 * Escaping CSV sesuai RFC-4180 dengan proteksi CSV Formula Injection untuk nilai teks.
 * Angka (termasuk angka negatif seperti -1) tetap ditulis sebagai angka murni.
 */
export function escapeCsvCell(value) {
  if (value === null || value === undefined) return ''
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : ''
  }

  let text = String(value)
  // Cegah formula injection pada sel teks non-numerik
  if (/^[=+\-@\t\r]/.test(text) && !/^[+-]?\d+(?:\.\d+)?$/.test(text.trim())) {
    text = `'${text}`
  }

  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`
  }
  return text
}

export function buildExportFileName(assetName, id, from, to) {
  const safeAsset = String(assetName || `import_${id}`)
    .replace(/[^A-Za-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
  const rangePart = from && to
    ? (from === to ? from : `${from}_sd_${to}`)
    : `impor_${id}`
  return `${safeAsset}_${rangePart}.csv`
}

export function createExportRouter(dbPool = pool) {
  const router = Router()

  // Daftar file impor beserta rentang waktu tersedia untuk halaman Ekspor Data
  router.get('/export-list', async (_req, res, next) => {
    try {
      const [rows] = await dbPool.query(`
        SELECT
          hi.id,
          hi.file_name AS fileName,
          hi.asset_name AS assetName,
          hi.row_count AS rowCount,
          hi.tags,
          DATE_FORMAT(MIN(hs.source_time), '%Y-%m-%d %H:%i:%s') AS firstTime,
          DATE_FORMAT(MAX(hs.source_time), '%Y-%m-%d %H:%i:%s') AS lastTime
        FROM historical_imports hi
        LEFT JOIN historical_samples hs ON hs.import_id = hi.id
        GROUP BY hi.id, hi.file_name, hi.asset_name, hi.row_count, hi.tags
        ORDER BY hi.id DESC
      `)

      const data = rows.map((row) => {
        const parsedTags = parseJson(row.tags)
        const tags = Array.isArray(parsedTags) ? parsedTags : []
        return {
          id: Number(row.id),
          fileName: row.fileName,
          assetName: row.assetName,
          rowCount: Number(row.rowCount),
          tagCount: tags.length,
          firstTime: row.firstTime ?? null,
          lastTime: row.lastTime ?? null,
        }
      })

      res.setHeader('Cache-Control', 'no-store')
      return res.json({ data })
    } catch (error) {
      return next(error)
    }
  })

  // Ekspor data historis ke CSV UTF-8 (dengan BOM untuk kompatibilitas Excel Windows)
  // Contoh: GET /api/history/22/export?from=2026-01-01&to=2026-01-07
  router.get('/:id/export', async (req, res, next) => {
    try {
      const id = Number(req.params.id)
      const from = typeof req.query.from === 'string' ? req.query.from.trim() : ''
      const to = typeof req.query.to === 'string' ? req.query.to.trim() : ''

      if (!Number.isSafeInteger(id) || id < 1) {
        return res.status(400).json({ message: 'ID impor tidak valid.' })
      }

      if ((from && !isValidIsoDate(from)) || (to && !isValidIsoDate(to))) {
        return res.status(400).json({
          message: 'Parameter tanggal from dan to harus berformat YYYY-MM-DD yang valid.',
        })
      }

      if (Boolean(from) !== Boolean(to)) {
        return res.status(400).json({
          message: 'Isi kedua tanggal (from dan to), atau kosongkan keduanya.',
        })
      }

      if (from && to) {
        const diffDays = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000)
        if (diffDays < 0) {
          return res.status(400).json({
            message: 'Tanggal akhir (to) tidak boleh lebih awal dari tanggal awal (from).',
          })
        }
        if (diffDays > MAX_RANGE_DAYS) {
          return res.status(400).json({
            message: `Rentang ekspor maksimal ${MAX_RANGE_DAYS} hari dalam sekali unduh.`,
          })
        }
      }

      const [imports] = await dbPool.execute(
        `SELECT id, file_name AS fileName, asset_name AS assetName, tags
         FROM historical_imports
         WHERE id = ?`,
        [id],
      )

      if (imports.length === 0) {
        return res.status(404).json({ message: 'File impor tidak ditemukan.' })
      }

      const imported = imports[0]
      const tags = parseJson(imported.tags)
      if (!Array.isArray(tags) || !tags.every((tag) => typeof tag === 'string')) {
        throw new Error('Struktur kolom tags pada database tidak valid.')
      }

      const whereDate = from && to
        ? 'AND source_time >= ? AND source_time < DATE_ADD(?, INTERVAL 1 DAY)'
        : ''
      const params = from && to ? [id, from, to] : [id]

      const [samples] = await dbPool.execute(
        `SELECT
           DATE_FORMAT(source_time, '%Y-%m-%d %H:%i:%s') AS sourceTime,
           raw_values AS rawValues
         FROM historical_samples
         WHERE import_id = ?
           ${whereDate}
         ORDER BY source_time ASC
         LIMIT ${MAX_EXPORT_ROWS + 1}`,
        params,
      )

      if (samples.length === 0) {
        return res.status(404).json({
          message: 'Tidak ada sampel data pada rentang tanggal yang dipilih.',
        })
      }

      if (samples.length > MAX_EXPORT_ROWS) {
        return res.status(422).json({
          message: `Jumlah sampel melebihi batas ekspor (${MAX_EXPORT_ROWS.toLocaleString('id-ID')} baris). Persempit rentang tanggal.`,
        })
      }

      const lines = [
        ['TimeStamp', ...tags].map(escapeCsvCell).join(','),
      ]

      for (const sample of samples) {
        const rawValues = parseJson(sample.rawValues)
        if (!Array.isArray(rawValues) || rawValues.length !== tags.length) {
          throw new Error('Panjang raw_values tidak sesuai dengan jumlah tag.')
        }
        const cells = [
          escapeCsvCell(sample.sourceTime),
          ...rawValues.map((value) => {
            const num =
              typeof value === 'string' && value.trim() !== ''
                ? Number(value)
                : value
            return typeof num === 'number' && Number.isFinite(num)
              ? escapeCsvCell(num)
              : ''
          }),
        ]
        lines.push(cells.join(','))
      }

      const fileName = buildExportFileName(imported.assetName, id, from, to)
      const csvPayload = '\uFEFF' + lines.join('\r\n') + '\r\n'

      res.setHeader('Content-Type', 'text/csv; charset=utf-8')
      res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`)
      res.setHeader('Cache-Control', 'no-store')
      res.setHeader('X-Content-Type-Options', 'nosniff')
      return res.status(200).send(csvPayload)
    } catch (error) {
      return next(error)
    }
  })

  return router
}

export default createExportRouter()
