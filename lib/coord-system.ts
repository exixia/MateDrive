import { getLocalPreferencesConfig } from './app-config'
import { wgs84ToGcj02 } from './coordinate-transform'
import { resolveEffectiveMapProvider } from './preferences-server'

export type CoordSystem = 'wgs84' | 'gcj02'

function numOrNull(value: unknown): number | null {
  if (value == null || value === '') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

function roundCoord(value: number): number {
  return Number(value.toFixed(6))
}

/**
 * 统一解析接口坐标输出标准：
 * - 显式传入 ?coord=gcj02 / ?coord=wgs84 时按参数覆盖；
 * - 未显式指定时：Demo 模式固定 WGS-84，真实实例跟随当前地图源（高德→GCJ-02，OSM→WGS-84）。
 */
export async function resolveApiCoordSystem(
  rawCoord: string | null | undefined,
  isDemo: boolean
): Promise<CoordSystem> {
  const normalized = rawCoord?.trim().toLowerCase()
  if (normalized === 'gcj02' || normalized === 'gcj-02') return 'gcj02'
  if (normalized === 'wgs84' || normalized === 'wgs-84') return 'wgs84'
  if (isDemo) return 'wgs84'
  try {
    const provider = await resolveEffectiveMapProvider(getLocalPreferencesConfig())
    return provider === 'amap' ? 'gcj02' : 'wgs84'
  } catch {
    return 'wgs84'
  }
}

export function convertCoordPoint(
  lat: unknown,
  lng: unknown,
  coordSystem: CoordSystem
): { latitude: number | null; longitude: number | null } {
  const latNum = numOrNull(lat)
  const lngNum = numOrNull(lng)
  if (latNum == null || lngNum == null) {
    return { latitude: null, longitude: null }
  }
  if (coordSystem === 'gcj02') {
    const [gcjLng, gcjLat] = wgs84ToGcj02(latNum, lngNum)
    return { latitude: roundCoord(gcjLat), longitude: roundCoord(gcjLng) }
  }
  return { latitude: roundCoord(latNum), longitude: roundCoord(lngNum) }
}
