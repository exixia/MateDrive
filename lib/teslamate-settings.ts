import { getResolvedDbConfig } from './app-config'
import { pool } from './database'
import { CACHE_TTL, serverCaches } from './server-cache'

export interface TeslaMateNativeUnits {
  unitOfLength: 'km' | 'mi'
  unitOfTemperature: 'C' | 'F'
  unitOfPressure: 'bar' | 'psi' | null
}

const DEFAULT_UNITS: TeslaMateNativeUnits = {
  unitOfLength: 'km',
  unitOfTemperature: 'C',
  unitOfPressure: null,
}

function normalizeLength(val: unknown): 'km' | 'mi' {
  const s = String(val ?? '').trim().toLowerCase()
  return s === 'mi' ? 'mi' : 'km'
}

function normalizeTemp(val: unknown): 'C' | 'F' {
  const s = String(val ?? '').trim().toUpperCase()
  return s === 'F' ? 'F' : 'C'
}

function normalizePressure(val: unknown): 'bar' | 'psi' | null {
  const s = String(val ?? '').trim().toLowerCase()
  if (s === 'psi') return 'psi'
  if (s === 'bar') return 'bar'
  return null
}

/**
 * 只读查询 TeslaMate 原库 settings 表中的原生单位配置。
 * 对旧版本 TeslaMate（无 unit_of_pressure 列）或未连库场景安全降级。
 */
export async function getTeslaMateNativeUnits(
  forceRefresh = false
): Promise<TeslaMateNativeUnits> {
  if (process.env.SKIP_DB_CONNECTION === 'true' || !getResolvedDbConfig()) {
    return DEFAULT_UNITS
  }

  try {
    const { value } = await serverCaches.vehicles.getOrLoad(
      'teslamate-native-units',
      CACHE_TTL.VEHICLES_MS,
      async () => {
        try {
          const res = await pool.query(
            'SELECT unit_of_length, unit_of_temperature, unit_of_pressure FROM settings LIMIT 1'
          )
          const row = res.rows[0]
          if (!row) return DEFAULT_UNITS
          return {
            unitOfLength: normalizeLength(row.unit_of_length),
            unitOfTemperature: normalizeTemp(row.unit_of_temperature),
            unitOfPressure: normalizePressure(row.unit_of_pressure),
          } satisfies TeslaMateNativeUnits
        } catch {
          // 兼容早期 TeslaMate 版本无 unit_of_pressure 列
          const res = await pool.query(
            'SELECT unit_of_length, unit_of_temperature FROM settings LIMIT 1'
          )
          const row = res.rows[0]
          if (!row) return DEFAULT_UNITS
          return {
            unitOfLength: normalizeLength(row.unit_of_length),
            unitOfTemperature: normalizeTemp(row.unit_of_temperature),
            unitOfPressure: null,
          } satisfies TeslaMateNativeUnits
        }
      },
      { forceRefresh }
    )
    return value as TeslaMateNativeUnits
  } catch {
    return DEFAULT_UNITS
  }
}
