import type { CompressorStatus } from './compressorTypes'

export type OperatingStatus = CompressorStatus | 'Unknown'

export type StatusReading = {
  status: OperatingStatus
  reason?: string
}

type Sample = {
  tags: string[]
  values: (number | null)[]
  qualities?: (string | null)[]
}

// Tag status resmi (0 = Standby/Trip, 1 atau -1 = Running, Bad Data = Isolate)
// berdasarkan konfirmasi mentor & file breaker status centac.xls (12 unit).
// SAC#15 belum dipetakan karena belum ada pada file mentor maupun PIMS Directory.
export const STATUS_TAG_BY_UNIT: Partial<Record<number, string>> = {
  1: 'U-SAC-CENTAC1-BREAKER-CLOSE',
  2: 'U-SAC-CENTAC2-BREAKER-CLOSE',
  3: 'U-SAC-CENTAC3-BREAKER-CLOSE',
  4: 'U-SAC-CENTAC4-BREAKER-CLOSE',
  7: 'U-SAC-CENTAC7-BREAKER-CLOSE',
  8: 'U-SAC-CENTAC8-BREAKER-CLOSE',
  9: 'U-SAC-CENTAC9-BREAKER-CLOSE',
  10: 'U-SAC-CENTAC10-BREAKER-CLOSE',
  11: 'U-SAC-CENTAC11-BREAKER-CLOSE',
  12: 'U-SAC-CENTAC12-BREAKER-CLOSE',
  13: 'U-SAC-CENTAC13-BREAKER-CLOSE',
  14: 'U-SAC-CENTAC14-BREAKER-CLOSE',
}

const TRIP_SUFFIXES = [
  'ANY-COMPRESSOR-TRIP-DI-MS',
  'ANY-COMP-TRIP-DI',
] as const

// Normalisasi -1 -> 1 pada salinan nilai tag diskret status/Trip (aturan historian mentor).
function normalizeDiscreteFlag(tag: string, value: number | null): number | null {
  const normalized = tag.trim()
  const isDiscreteStatusOrTrip =
    /^U-SAC\d+-(?:ANY-COMPRESSOR-TRIP-DI-MS|ANY-COMP-TRIP-DI)$/i.test(normalized) ||
    /^U-SAC-CENTAC\d+-BREAKER-CLOSE$/i.test(normalized)
  return isDiscreteStatusOrTrip && value === -1 ? 1 : value
}

function readTag(sample: Sample, tag: string) {
  const matches = sample.tags.flatMap((entry, index) =>
    entry.trim().toUpperCase() === tag.toUpperCase()
      ? [{
          value: normalizeDiscreteFlag(tag, sample.values[index] ?? null),
          quality: sample.qualities?.[index]?.trim().toLowerCase() ?? null,
        }]
      : [],
  )
  if (matches.length === 0) return null
  const first = matches[0]
  return {
    ...first,
    conflict: matches.some((other) =>
      other.value !== first.value || other.quality !== first.quality,
    ),
  }
}

function readTripOnly(unit: number, sample: Sample): StatusReading | null {
  const readings = TRIP_SUFFIXES.map((suffix) =>
    readTag(sample, `U-SAC${unit}-${suffix}`),
  ).filter((reading) => reading !== null)
  const first = readings[0]
  if (
    first &&
    readings.every(
      (reading) =>
        !reading.conflict &&
        reading.value === 1 &&
        (!reading.quality || reading.quality === 'good'),
    )
  ) {
    return {
      status: 'Trip',
      reason: 'ANY-COMPRESSOR-TRIP aktif (nilai sumber 1 atau -1) pada waktu pilihan.',
    }
  }
  return null
}

export function evaluateCompressorStatus(
  unit: number,
  sample: Sample,
): StatusReading {
  const statusTag = STATUS_TAG_BY_UNIT[unit]
  if (!statusTag) {
    const tripOnly = readTripOnly(unit, sample)
    if (tripOnly) return tripOnly
    return {
      status: 'Unknown',
      reason: 'Tag status utama 0/1/Bad Data belum dipetakan; tag Trip saja tidak menentukan Running atau Standby.',
    }
  }

  const state = readTag(sample, statusTag)
  if (!state) {
    // Jika file breaker belum tersedia pada tanggal ini, sinyal Trip aktif tetap ditampilkan sebagai Trip.
    const tripOnly = readTripOnly(unit, sample)
    if (tripOnly) return tripOnly
    return { status: 'Unknown', reason: 'Tag status breaker belum tersedia pada tanggal/sampel pilihan.' }
  }

  if (state.conflict) {
    return { status: 'Unknown', reason: 'Nilai status berbeda antarimpor pada waktu yang sama.' }
  }

  if (state.quality === 'bad data' || state.quality === 'bad') {
    return { status: 'Isolate' }
  }
  if (state.quality && state.quality !== 'good') {
    return { status: 'Unknown', reason: `Kualitas status: ${state.quality}.` }
  }
  if (state.value !== 0 && state.value !== 1) {
    return { status: 'Unknown', reason: 'Nilai status tidak valid/tersedia (termasuk pecahan interpolasi).' }
  }

  const prefix = `U-SAC${unit}-`
  const tripReadings = TRIP_SUFFIXES.map((suffix) => readTag(sample, prefix + suffix))
    .filter((reading) => reading !== null)
  const trip = tripReadings[0]

  if (
    tripReadings.some(
      (reading) =>
        reading.conflict || reading.value !== trip.value || reading.quality !== trip.quality,
    )
  ) {
    return { status: 'Unknown', reason: 'Nilai trip berbeda antarimpor pada waktu yang sama.' }
  }

  if (state.value === 1) {
    if (trip?.value === 1) {
      return { status: 'Unknown', reason: 'Sinyal Running dan Trip aktif bersamaan.' }
    }
    return { status: 'Running' }
  }

  if (!trip || (trip.quality && trip.quality !== 'good')) {
    return { status: 'Unknown', reason: 'Kualitas/tag trip belum tersedia untuk membedakan Standby atau Trip.' }
  }
  if (trip.value === 1) return { status: 'Trip' }
  if (trip.value === 0) return { status: 'Standby' }
  return { status: 'Unknown', reason: 'Nilai tag trip tidak valid/tersedia.' }
}
