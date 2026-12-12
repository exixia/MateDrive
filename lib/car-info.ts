import { pool } from './database'
import { colOrNull, getTableColumns } from './db-schema'
import { CACHE_TTL, parsePositiveInt32, serverCaches } from './server-cache'

// 车辆数据类型定义
export interface Car {
  id: number
  eid: number | null
  vid: number | null
  model: string | null
  efficiency: number | null
  inserted_at: Date
  updated_at: Date
  vin: string | null
  name: string | null
  trim_badging: string | null
  settings_id: number | null
  exterior_color: string | null
  spoiler_type: string | null
  wheel_type: string | null
  display_priority: number | null
  marketing_name: string | null
}

async function buildCarSelectSql(): Promise<{ selectSql: string; orderBySql: string }> {
  const cols = await getTableColumns('cars')
  const orderParts: string[] = []
  if (cols.has('display_priority')) {
    orderParts.push('display_priority ASC NULLS LAST')
  }
  if (cols.has('name')) {
    orderParts.push('name ASC NULLS LAST')
  }
  orderParts.push('id ASC')

  const selectSql = `
    SELECT
      id,
      ${colOrNull(cols, null, 'eid', 'bigint')},
      ${colOrNull(cols, null, 'vid', 'bigint')},
      ${colOrNull(cols, null, 'model', 'text')},
      ${colOrNull(cols, null, 'efficiency', 'double precision')},
      inserted_at,
      updated_at,
      ${colOrNull(cols, null, 'vin', 'text')},
      ${colOrNull(cols, null, 'name', 'text')},
      ${colOrNull(cols, null, 'trim_badging', 'text')},
      ${colOrNull(cols, null, 'settings_id', 'integer')},
      ${colOrNull(cols, null, 'exterior_color', 'text')},
      ${colOrNull(cols, null, 'spoiler_type', 'text')},
      ${colOrNull(cols, null, 'wheel_type', 'text')},
      ${colOrNull(cols, null, 'display_priority', 'integer')},
      ${colOrNull(cols, null, 'marketing_name', 'text')}
    FROM cars
  `
  return { selectSql, orderBySql: orderParts.join(', ') }
}

export function extractVinLast4(vin: string | null | undefined): string | null {
  if (!vin) return null
  const cleaned = vin.trim().toUpperCase()
  if (cleaned.length < 4) return null
  return cleaned.slice(-4)
}

// 获取所有车辆信息（按 TeslaMate 官方优先级排序，兼容无 display_priority 列的老版本）
export async function getAllCars(): Promise<Car[]> {
  // 构建时返回空数组
  if (process.env.SKIP_DB_CONNECTION === 'true') {
    return []
  }

  const { selectSql, orderBySql } = await buildCarSelectSql()
  const result = await pool.query(`${selectSql} ORDER BY ${orderBySql}`)
  return result.rows
}

// 获取排序后的车辆 ID 列表（供 API 默认车辆回退与合法性校验使用）
export async function getOrderedCarIds(forceRefresh = false): Promise<number[]> {
  if (process.env.SKIP_DB_CONNECTION === 'true') {
    return []
  }

  const { value } = await serverCaches.vehicles.getOrLoad(
    'ordered-ids',
    CACHE_TTL.VEHICLES_MS,
    async () => {
      const cols = await getTableColumns('cars')
      const orderParts: string[] = []
      if (cols.has('display_priority')) {
        orderParts.push('display_priority ASC NULLS LAST')
      }
      if (cols.has('name')) {
        orderParts.push('name ASC NULLS LAST')
      }
      orderParts.push('id ASC')

      const result = await pool.query(`SELECT id FROM cars ORDER BY ${orderParts.join(', ')}`)
      return result.rows
        .map((row) => Number(row.id))
        .filter((id) => Number.isInteger(id) && id > 0)
    },
    { forceRefresh }
  )

  return Array.isArray(value) ? (value as number[]) : []
}

/**
 * 解析并校验请求中的 carId：
 * - 若传入合法且存在于 cars 表的 carId，直接返回；
 * - 若未传、非法或不存在，自动回退至 ORDER BY display_priority ASC, name ASC, id ASC LIMIT 1 的默认主车辆；
 * - 若 cars 表为空或处于构建阶段，返回 null。
 */
export async function resolveCarId(
  rawCarId: string | number | null | undefined,
  options?: { forceRefresh?: boolean }
): Promise<number | null> {
  if (process.env.SKIP_DB_CONNECTION === 'true') {
    return null
  }

  const parsed =
    typeof rawCarId === 'number'
      ? Number.isInteger(rawCarId) && rawCarId > 0 && rawCarId <= 2_147_483_647
        ? rawCarId
        : null
      : parsePositiveInt32(rawCarId ?? null)

  const orderedIds = await getOrderedCarIds(options?.forceRefresh)
  if (orderedIds.length === 0) return null
  if (parsed != null && orderedIds.includes(parsed)) {
    return parsed
  }
  return orderedIds[0]
}

// 根据ID获取车辆信息
export async function getCarById(id: number): Promise<Car | null> {
  // 构建时返回null
  if (process.env.SKIP_DB_CONNECTION === 'true') {
    return null
  }

  const { selectSql } = await buildCarSelectSql()
  const result = await pool.query(`${selectSql} WHERE id = $1`, [id])
  return result.rows[0] || null
}