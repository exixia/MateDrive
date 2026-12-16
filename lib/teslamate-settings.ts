import { getResolvedDbConfig } from './app-config'
import { pool } from './database'
import { colOrNull, getTableColumns } from './db-schema'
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
        const cols = await getTableColumns('settings')
        const res = await pool.query(
          `SELECT
            ${colOrNull(cols, null, 'unit_of_length', 'text')},
            ${colOrNull(cols, null, 'unit_of_temperature', 'text')},
            ${colOrNull(cols, null, 'unit_of_pressure', 'text')}
          FROM settings LIMIT 1`
        )
        const row = res.rows[0]
        if (!row) return DEFAULT_UNITS
        return {
          unitOfLength: normalizeLength(row.unit_of_length),
          unitOfTemperature: normalizeTemp(row.unit_of_temperature),
          unitOfPressure: normalizePressure(row.unit_of_pressure),
        } satisfies TeslaMateNativeUnits
      },
      { forceRefresh }
    )
    return value as TeslaMateNativeUnits
  } catch {
    return DEFAULT_UNITS
  }
}

const HK_MO_LAT_MIN = 22.12
const HK_MO_LAT_MAX = 22.58
const HK_MO_LON_MIN = 113.5
const HK_MO_LON_MAX = 114.45

function isHKCurrencyValue(val: unknown): boolean {
  const s = String(val ?? '').trim().toUpperCase()
  return s === 'HK$' || s === 'HKD'
}

/**
 * 只读检测 TeslaMate 数据中是否存在港澳地区信号：
 * 1. settings 表货币字段是否为 HK$ / HKD；
 * 2. 车辆最新一条有效定位（positions）是否落在港澳经纬度范围内（22.12–22.58, 113.50–114.45）。
 */
export async function detectTeslaMateHKRegion(forceRefresh = false): Promise<boolean> {
  if (process.env.SKIP_DB_CONNECTION === 'true' || !getResolvedDbConfig()) {
    return false
  }

  try {
    const { value } = await serverCaches.vehicles.getOrLoad(
      'teslamate-hk-region',
      CACHE_TTL.VEHICLES_MS,
      async () => {
        try {
          const settingsCols = await getTableColumns('settings')
          const currencyCols = ['currency', 'preferred_currency', 'currency_symbol'].filter((col) =>
            settingsCols.has(col)
          )
          if (currencyCols.length > 0) {
            const settingsRes = await pool.query(
              `SELECT ${currencyCols.join(', ')} FROM settings LIMIT 1`
            )
            const row = settingsRes.rows[0] as Record<string, unknown> | undefined
            if (
              row &&
              (isHKCurrencyValue(row.currency) ||
                isHKCurrencyValue(row.preferred_currency) ||
                isHKCurrencyValue(row.currency_symbol))
            ) {
              return true
            }
          }
        } catch {
          // 忽略 settings 查询异常，继续检查位置信号
        }

        try {
          const posRes = await pool.query(
            `SELECT p.latitude, p.longitude
             FROM cars c
             JOIN LATERAL (
               SELECT latitude, longitude, date
               FROM positions
               WHERE car_id = c.id
                 AND latitude IS NOT NULL
                 AND longitude IS NOT NULL
               ORDER BY date DESC
               LIMIT 1
             ) p ON true
             ORDER BY p.date DESC
             LIMIT 1`
          )
          const pos = posRes.rows[0]
          if (pos) {
            const lat = Number(pos.latitude)
            const lon = Number(pos.longitude)
            if (
              Number.isFinite(lat) &&
              Number.isFinite(lon) &&
              lat >= HK_MO_LAT_MIN &&
              lat <= HK_MO_LAT_MAX &&
              lon >= HK_MO_LON_MIN &&
              lon <= HK_MO_LON_MAX
            ) {
              return true
            }
          }
        } catch {
          // 忽略位置查询异常
        }

        return false
      },
      { forceRefresh }
    )
    return Boolean(value)
  } catch {
    return false
  }
}
