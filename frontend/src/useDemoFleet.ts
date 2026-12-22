import { useEffect, useState } from 'react'
import { ACTIVE_UNIT_NUMBERS, TOTAL_UNITS } from './fleetConfig'
import { appendLive } from './liveHistory'
import type { LiveHistory } from './liveHistory'
import type { DynamicParameter, FleetStatus, FleetUnit } from './useHistoricalFleet'

type DemoSystemValues = {
  sourceTime: string
  flow: number
  pressure: number
  dewPoint: number
}

type DemoBlueprint = {
  number: number
  baseStatus: FleetStatus
  tempUnit: '°C' | '°F'
  airTemp1: number
  airTemp2: number
  press1: number
  press2: number
  bearingDe: number
  bearingNde: number
  oilPress: number
  oilTemp: number
  vib1X: number
  ctInput: number
  flow: number
}

// Profil simulasi untuk seluruh 13 unit aktif agar semua status (Running, Standby, Isolate, Trip, Unknown)
// dan semua 5 kategori alarm (Trip, High High, High, Low Low, Low) langsung terlihat saat demo.
const BLUEPRINTS: DemoBlueprint[] = [
  { number: 1, baseStatus: 'Running', tempUnit: '°C', airTemp1: 46.2, airTemp2: 48.5, press1: 35.4, press2: 96.2, bearingDe: 68.4, bearingNde: 66.1, oilPress: 2.1, oilTemp: 44.5, vib1X: 0.48, ctInput: 184.2, flow: 2680 },
  // SAC#2: Air Temp Stage 1 sedikit di atas High Alarm (120 °F) -> memicu kategori "High"
  { number: 2, baseStatus: 'Running', tempUnit: '°F', airTemp1: 121.8, airTemp2: 108.4, press1: 37.6, press2: 98.4, bearingDe: 152.3, bearingNde: 149.8, oilPress: 28.4, oilTemp: 112.0, vib1X: 0.56, ctInput: 196.5, flow: 2810 },
  // SAC#3: Standby (bertransisi periodik ke Running saat demo agar tabel Events terisi)
  { number: 3, baseStatus: 'Standby', tempUnit: '°C', airTemp1: 31.4, airTemp2: 32.0, press1: 0.4, press2: 0.8, bearingDe: 34.2, bearingNde: 33.8, oilPress: 1.9, oilTemp: 38.0, vib1X: 0.08, ctInput: 0.0, flow: 0 },
  { number: 4, baseStatus: 'Running', tempUnit: '°C', airTemp1: 47.1, airTemp2: 49.2, press1: 36.1, press2: 97.0, bearingDe: 71.2, bearingNde: 69.5, oilPress: 2.2, oilTemp: 45.2, vib1X: 0.52, ctInput: 188.6, flow: 2740 },
  { number: 7, baseStatus: 'Running', tempUnit: '°C', airTemp1: 48.0, airTemp2: 50.1, press1: 36.8, press2: 97.5, bearingDe: 70.0, bearingNde: 68.2, oilPress: 26.8, oilTemp: 46.1, vib1X: 0.44, ctInput: 191.0, flow: 2790 },
  // SAC#8: Oil Pressure di bawah Low Alarm (23 psi), di atas Trip Low (21 psi) -> memicu kategori "Low"
  { number: 8, baseStatus: 'Running', tempUnit: '°F', airTemp1: 102.5, airTemp2: 105.1, press1: 36.2, press2: 96.8, bearingDe: 148.0, bearingNde: 145.6, oilPress: 22.1, oilTemp: 109.5, vib1X: 0.51, ctInput: 186.4, flow: 2710 },
  // SAC#9: Oil Pressure di bawah Trip Low (21 psi) -> memicu kategori "Low Low"
  { number: 9, baseStatus: 'Running', tempUnit: '°F', airTemp1: 104.2, airTemp2: 106.8, press1: 35.9, press2: 95.4, bearingDe: 151.4, bearingNde: 149.2, oilPress: 19.6, oilTemp: 111.2, vib1X: 0.62, ctInput: 189.1, flow: 2695 },
  // SAC#10: Status mesin Trip -> memicu kategori "Trip"
  { number: 10, baseStatus: 'Trip', tempUnit: '°F', airTemp1: 96.4, airTemp2: 98.1, press1: 1.2, press2: 2.4, bearingDe: 138.0, bearingNde: 136.5, oilPress: 25.0, oilTemp: 104.0, vib1X: 0.12, ctInput: 0.0, flow: 0 },
  { number: 11, baseStatus: 'Standby', tempUnit: '°F', airTemp1: 88.0, airTemp2: 89.2, press1: 0.5, press2: 0.9, bearingDe: 95.4, bearingNde: 94.1, oilPress: 26.2, oilTemp: 99.0, vib1X: 0.06, ctInput: 0.0, flow: 0 },
  // SAC#12: Status Isolate (Putih)
  { number: 12, baseStatus: 'Isolate', tempUnit: '°F', airTemp1: 82.5, airTemp2: 83.0, press1: 0.0, press2: 0.0, bearingDe: 86.0, bearingNde: 85.4, oilPress: 25.5, oilTemp: 96.5, vib1X: 0.02, ctInput: 0.0, flow: 0 },
  { number: 13, baseStatus: 'Running', tempUnit: '°F', airTemp1: 105.6, airTemp2: 109.2, press1: 38.1, press2: 99.0, bearingDe: 155.2, bearingNde: 152.7, oilPress: 27.9, oilTemp: 113.4, vib1X: 0.58, ctInput: 194.8, flow: 2840 },
  // SAC#14: Oil Temperature melewati Trip High (125 °F) -> memicu kategori "High High"
  { number: 14, baseStatus: 'Running', tempUnit: '°F', airTemp1: 106.8, airTemp2: 110.4, press1: 38.4, press2: 99.6, bearingDe: 158.1, bearingNde: 156.0, oilPress: 28.1, oilTemp: 127.2, vib1X: 0.64, ctInput: 198.2, flow: 2875 },
  // SAC#15: Belum diketahui (Unknown) — konsisten dengan status katalog tag SAC#15 saat ini
  { number: 15, baseStatus: 'Unknown', tempUnit: '°C', airTemp1: 45.4, airTemp2: 47.0, press1: 34.8, press2: 94.2, bearingDe: 66.2, bearingNde: 64.9, oilPress: 2.0, oilTemp: 43.8, vib1X: 0.41, ctInput: 179.5, flow: 2590 },
]

function round2(value: number): number {
  return Math.round(value * 100) / 100
}

function wave(tick: number, seed: number, amplitude: number): number {
  const s = Math.sin((tick + seed * 7) * 0.22) * 0.65 + Math.cos((tick + seed * 3) * 0.11) * 0.35
  return s * amplitude
}

function buildDemoSnapshot(nowMs: number, tick: number): {
  units: FleetUnit[]
  system: DemoSystemValues
} {
  const sourceTime = new Date(nowMs).toISOString()

  const units: FleetUnit[] = ACTIVE_UNIT_NUMBERS.map((unitNumber) => {
    const bp = BLUEPRINTS.find((item) => item.number === unitNumber)!
    // Transisi status periodik pada SAC#3 setiap 15 detik agar Events · perubahan status Live terlihat hidup
    const isTransitionRunning = unitNumber === 3 && Math.floor(tick / 15) % 2 === 1
    const status: FleetStatus = isTransitionRunning ? 'Running' : bp.baseStatus
    const isRunning = status === 'Running'

    const airTempStg1 = round2(
      (isTransitionRunning ? 45.8 : bp.airTemp1) + wave(tick, unitNumber, isRunning ? 0.8 : 0.15),
    )
    const airTempStg2 = round2(
      (isTransitionRunning ? 47.9 : bp.airTemp2) + wave(tick, unitNumber + 11, isRunning ? 0.9 : 0.15),
    )
    const pressureStg1 = round2(
      Math.max(0, (isTransitionRunning ? 35.2 : bp.press1) + wave(tick, unitNumber + 23, isRunning ? 0.45 : 0.05)),
    )
    const pressureStg2 = round2(
      Math.max(0, (isTransitionRunning ? 96.4 : bp.press2) + wave(tick, unitNumber + 31, isRunning ? 0.7 : 0.05)),
    )
    const bearingDeTemp = round2(
      (isTransitionRunning ? 67.5 : bp.bearingDe) + wave(tick, unitNumber + 41, isRunning ? 0.6 : 0.1),
    )
    const bearingNdeTemp = round2(
      (isTransitionRunning ? 65.8 : bp.bearingNde) + wave(tick, unitNumber + 53, isRunning ? 0.55 : 0.1),
    )
    const oilPressure = round2(Math.max(0, bp.oilPress + wave(tick, unitNumber + 61, 0.25)))
    const oilTemp = round2(bp.oilTemp + wave(tick, unitNumber + 71, 0.4))
    const vib1X = round2(Math.max(0, (isTransitionRunning ? 0.46 : bp.vib1X) + wave(tick, unitNumber + 83, isRunning ? 0.04 : 0.01)))
    const ctInput = round2(Math.max(0, (isTransitionRunning ? 182.5 : bp.ctInput) + wave(tick, unitNumber + 97, isRunning ? 1.8 : 0)))
    const flow = round2(Math.max(0, (isTransitionRunning ? 2660 : bp.flow) + wave(tick, unitNumber + 109, isRunning ? 28 : 0)))

    const prefix = `U-SAC${unitNumber}`
    const oilPressUnit = bp.tempUnit === '°F' ? 'psi' : 'bar'
    const customParameters: DynamicParameter[] = [
      {
        tag: `${prefix}-VIB-STG1X-AI-MS`,
        suffix: 'VIB-STG1X-AI-MS',
        label: 'Vibration Stage 1 X',
        shortLabel: 'VIB STG 1',
        unit: 'mils',
        category: 'mechanical',
        value: vib1X,
      },
      {
        tag: `${prefix}-DSCH-PRESSURE-STG1-AI-MS`,
        suffix: 'DSCH-PRESSURE-STG1-AI-MS',
        label: 'Discharge Pressure Stage 1',
        shortLabel: 'PRESS STG 1',
        unit: 'psi',
        category: 'pressure',
        value: pressureStg1,
      },
      {
        tag: `${prefix}-AIR-TEMP-STG1-AI-MS`,
        suffix: 'AIR-TEMP-STG1-AI-MS',
        label: 'Air Temperature Stage 1',
        shortLabel: 'TEMP STG 1',
        unit: bp.tempUnit,
        category: 'temperature',
        value: airTempStg1,
      },
      {
        tag: `${prefix}-AIR-TEMP-STG2-AI-MS`,
        suffix: 'AIR-TEMP-STG2-AI-MS',
        label: 'Air Temperature Stage 2',
        shortLabel: 'AIR TEMP 2',
        unit: bp.tempUnit,
        category: 'temperature',
        value: airTempStg2,
      },
      {
        tag: `${prefix}-DSCH-PRESSURE-STG2-AI-MS`,
        suffix: 'DSCH-PRESSURE-STG2-AI-MS',
        label: 'Discharge Pressure Stage 2',
        shortLabel: 'PRESS STG 2',
        unit: 'psi',
        category: 'pressure',
        value: pressureStg2,
      },
      {
        tag: `${prefix}-BRG-DE-TEMP-AI-MS`,
        suffix: 'BRG-DE-TEMP-AI-MS',
        label: 'Bearing DE Temperature',
        shortLabel: 'BEARING DE',
        unit: bp.tempUnit,
        category: 'mechanical',
        value: bearingDeTemp,
      },
      {
        tag: `${prefix}-BRG-NDE-TEMP-AI-MS`,
        suffix: 'BRG-NDE-TEMP-AI-MS',
        label: 'Bearing NDE Temperature',
        shortLabel: 'BEARING NDE',
        unit: bp.tempUnit,
        category: 'mechanical',
        value: bearingNdeTemp,
      },
      {
        tag: `${prefix}-OIL-PRESSURE-AI-MS`,
        suffix: 'OIL-PRESSURE-AI-MS',
        label: 'Oil Pressure',
        shortLabel: 'OIL PRESS',
        unit: oilPressUnit,
        category: 'pressure',
        value: oilPressure,
      },
      {
        tag: `${prefix}-LUBE-OIL-TEMP-AI-MS`,
        suffix: 'LUBE-OIL-TEMP-AI-MS',
        label: 'Oil Temperature',
        shortLabel: 'OIL TEMP',
        unit: bp.tempUnit,
        category: 'temperature',
        value: oilTemp,
      },
      {
        tag: `${prefix}-CT-INPUT-AI-MS`,
        suffix: 'CT-INPUT-AI-MS',
        label: 'CT Input',
        shortLabel: 'CT INPUT',
        unit: 'A',
        category: 'electrical',
        value: ctInput,
      },
    ]

    return {
      id: `SAC#${unitNumber}`,
      status,
      sourceTime,
      acquisitionActive: true,
      airTempStg1,
      airTempStg2,
      bearingDeTemp,
      bearingNdeTemp,
      pressureStg1,
      pressureStg2,
      ctInput,
      flow,
      issue: 'Mode Demo (Simulasi)',
      customParameters,
      cardHighlights: customParameters.slice(0, 3),
    }
  })

  const totalFlow = round2(units.reduce((sum, u) => sum + (u.flow ?? 0), 0))
  const system: DemoSystemValues = {
    sourceTime,
    flow: totalFlow,
    pressure: round2(96.8 + wave(tick, 5, 0.45)),
    dewPoint: round2(10.4 + wave(tick, 9, 0.25)),
  }

  return { units, system }
}

function createInitialDemoState(): {
  units: FleetUnit[]
  system: DemoSystemValues
  history: LiveHistory
  tick: number
} {
  const now = Date.now()
  let history: LiveHistory = {}
  let latest = buildDemoSnapshot(now - 60_000, 0)

  // Pre-seed 60 detik terakhir (60 titik) agar grafik tren langsung tampil penuh saat mode Demo dibuka
  for (let i = 59; i >= 0; i -= 1) {
    const t = now - i * 1000
    const tick = 60 - i
    latest = buildDemoSnapshot(t, tick)
    history = appendLive(history, latest.units, t)
  }

  return {
    units: latest.units,
    system: latest.system,
    history,
    tick: 60,
  }
}

export function useDemoFleet(enabled: boolean) {
  const [state, setState] = useState(createInitialDemoState)

  useEffect(() => {
    if (!enabled) return
    const timer = window.setInterval(() => {
      setState((prev) => {
        const nextTick = prev.tick + 1
        const now = Date.now()
        const snap = buildDemoSnapshot(now, nextTick)
        return {
          units: snap.units,
          system: snap.system,
          history: appendLive(prev.history, snap.units, now),
          tick: nextTick,
        }
      })
    }, 1000)

    return () => window.clearInterval(timer)
  }, [enabled])

  return {
    connection: 'connected' as const,
    units: state.units,
    system: state.system,
    history: state.history,
    message: `Demo (Simulasi) · ${TOTAL_UNITS}/${TOTAL_UNITS} unit aktif · bukan data realtime aktual`,
  }
}
