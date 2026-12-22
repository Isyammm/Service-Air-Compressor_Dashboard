import { test } from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import {
  buildExportFileName,
  createExportRouter,
  escapeCsvCell,
  isValidIsoDate,
} from '../src/exportRoutes.js'

async function withServer(app, fn) {
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s))
  })
  const baseUrl = `http://127.0.0.1:${server.address().port}`
  try {
    await fn(baseUrl)
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
}

test('escapeCsvCell: RFC-4180, angka negatif aman, dan proteksi CSV formula injection', () => {
  assert.equal(escapeCsvCell(null), '')
  assert.equal(escapeCsvCell(-1), '-1')
  assert.equal(escapeCsvCell(98.45), '98.45')
  assert.equal(escapeCsvCell('=CMD()'), "'=CMD()")
  assert.equal(escapeCsvCell('+1+1'), "'+1+1")
  assert.equal(escapeCsvCell('a,b'), '"a,b"')
  assert.equal(isValidIsoDate('2026-01-31'), true)
  assert.equal(isValidIsoDate('2026-02-30'), false)
  assert.equal(buildExportFileName('SAC#14', 22, '2026-01-01', '2026-01-07'), 'SAC_14_2026-01-01_sd_2026-01-07.csv')
})

test('GET /api/history/:id/export menghasilkan CSV UTF-8 BOM valid dan menolak rentang invalid', async () => {
  const fakePool = {
    async query() {
      return [[
        {
          id: 22,
          fileName: 'centac14.csv',
          assetName: 'SAC#14',
          rowCount: 2,
          tags: JSON.stringify(['U-SAC14-AIR-TEMP-STG1-AI-MS', 'U-SAC14-ANY-COMPRESSOR-TRIP-DI-MS']),
          firstTime: '2026-01-01 00:00:00',
          lastTime: '2026-01-01 00:01:00',
        },
      ]]
    },
    async execute(sql) {
      if (sql.includes('FROM historical_imports')) {
        return [[
          {
            id: 22,
            fileName: 'centac14.csv',
            assetName: 'SAC#14',
            tags: JSON.stringify(['U-SAC14-AIR-TEMP-STG1-AI-MS', 'U-SAC14-ANY-COMPRESSOR-TRIP-DI-MS']),
          },
        ]]
      }
      return [[
        { sourceTime: '2026-01-01 00:00:00', rawValues: JSON.stringify([98.5, -1]) },
        { sourceTime: '2026-01-01 00:01:00', rawValues: JSON.stringify([null, 0]) },
      ]]
    },
  }

  const app = express()
  app.use('/api/history', createExportRouter(fakePool))

  await withServer(app, async (baseUrl) => {
    // 1. Export list
    const listRes = await fetch(`${baseUrl}/api/history/export-list`)
    assert.equal(listRes.status, 200)
    const listBody = await listRes.json()
    assert.equal(listBody.data.length, 1)
    assert.equal(listBody.data[0].tagCount, 2)

    // 2. Validasi tanggal to < from -> 400
    const badRange = await fetch(`${baseUrl}/api/history/22/export?from=2026-01-10&to=2026-01-01`)
    assert.equal(badRange.status, 400)

    // 3. Validasi rentang > 31 hari -> 400
    const tooLong = await fetch(`${baseUrl}/api/history/22/export?from=2026-01-01&to=2026-03-01`)
    assert.equal(tooLong.status, 400)

    // 4. Ekspor valid -> 200 text/csv dengan UTF-8 BOM & angka negatif -1 utuh
    const okRes = await fetch(`${baseUrl}/api/history/22/export?from=2026-01-01&to=2026-01-01`)
    assert.equal(okRes.status, 200)
    assert.ok(okRes.headers.get('content-type')?.includes('text/csv'))
    assert.ok(okRes.headers.get('content-disposition')?.includes('SAC_14_2026-01-01.csv'))
    const rawBuf = Buffer.from(await okRes.arrayBuffer())
    assert.deepEqual([...rawBuf.subarray(0, 3)], [0xEF, 0xBB, 0xBF])
    const text = rawBuf.subarray(3).toString('utf8')
    assert.ok(text.includes('TimeStamp,U-SAC14-AIR-TEMP-STG1-AI-MS,U-SAC14-ANY-COMPRESSOR-TRIP-DI-MS'))
    assert.ok(text.includes('2026-01-01 00:00:00,98.5,-1'))
    assert.ok(text.includes('2026-01-01 00:01:00,,0'))
  })
})
