import { pool } from './database'
import { colOrNull, getTableColumns } from './db-schema'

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

async function buildCarSelectSql(): Promise<string> {
  const cols = await getTableColumns('cars')
  return `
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
}

// 获取所有车辆信息
export async function getAllCars(): Promise<Car[]> {
  // 构建时返回空数组
  if (process.env.SKIP_DB_CONNECTION === 'true') {
    return []
  }

  const selectSql = await buildCarSelectSql()
  const result = await pool.query(`${selectSql} ORDER BY id`)
  return result.rows
}

// 根据ID获取车辆信息
export async function getCarById(id: number): Promise<Car | null> {
  // 构建时返回null
  if (process.env.SKIP_DB_CONNECTION === 'true') {
    return null
  }

  const selectSql = await buildCarSelectSql()
  const result = await pool.query(`${selectSql} WHERE id = $1`, [id])
  return result.rows[0] || null
}