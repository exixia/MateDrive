import { createHash } from 'crypto'
import { Pool, defaults, types } from 'pg'
import { getAddressesWithCache } from './address-cache'
import { clearAmapMemoryCaches } from './amap'
import { getResolvedDbConfig } from './app-config'
import { clearDbSchemaCache, colOrNull, getTableColumns } from './db-schema'
import { isEnvDemoMode } from './demo-mode'
import { CACHE_TTL, serverCaches } from './server-cache'
import { simplifyAddress } from './utils'

// TeslaMate 把 UTC 存在 timestamp without time zone 里。按本地时区解析会少 8 小时。
defaults.parseInputDatesAsUTC = true
types.setTypeParser(1114, (value: string) => new Date(value.replace(' ', 'T') + 'Z'))

interface PoolState {
  pool: Pool
  signature: string
}

const globalForPg = globalThis as typeof globalThis & {
  __matedrivePgPoolState?: PoolState | null
}

function configSignature(cfg: {
  host: string
  port: number
  database: string
  user: string
  password: string
}): string {
  const pwHash = createHash('sha256').update(cfg.password).digest('hex').slice(0, 12)
  return `${cfg.host}:${cfg.port}/${cfg.database}@${cfg.user}:${pwHash}`
}

export function getPool(): Pool {
  if (isEnvDemoMode()) {
    const err = new Error('当前处于公开演示模式（DEMO_MODE=true），已物理禁用外部数据库连接') as Error & {
      code?: string
    }
    err.code = 'DEMO_MODE_DB_DISABLED'
    throw err
  }

  if (process.env.SKIP_DB_CONNECTION === 'true') {
    return {} as Pool
  }

  const cfg = getResolvedDbConfig()
  if (!cfg) {
    const err = new Error('尚未配置 TeslaMate 数据库连接') as Error & { code?: string }
    err.code = 'DB_NOT_CONFIGURED'
    throw err
  }

  const signature = configSignature(cfg)
  const existing = globalForPg.__matedrivePgPoolState
  if (existing && existing.signature === signature) {
    return existing.pool
  }

  if (existing?.pool) {
    existing.pool.end().catch(() => undefined)
  }

  const createdPool = new Pool({
    user: cfg.user,
    host: cfg.host,
    database: cfg.database,
    password: cfg.password,
    port: cfg.port,
    max: 12,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    statement_timeout: 12_000,
    query_timeout: 15_000,
    application_name: 'matedrive',
  })
  createdPool.on('error', (err) => {
    console.error(
      `[MateDrive DB] 连接池异常 (${cfg.host}:${cfg.port}/${cfg.database}): ${translatePgConnectionError(err)}`
    )
  })
  globalForPg.__matedrivePgPoolState = { pool: createdPool, signature }
  return createdPool
}

// 动态代理：所有 import { pool } 的模块自动指向当前活跃连接池，支持网页保存后热重载
const pool: Pool = new Proxy({} as Pool, {
  get(_target, prop) {
    const active = getPool() as unknown as Record<PropertyKey, unknown>
    const value = active[prop]
    return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(active) : value
  },
})

export { pool }

export async function resetPool(): Promise<void> {
  mateDriveTablesPromise = null
  clearDbSchemaCache()
  serverCaches.version.clear()
  serverCaches.status.clear()
  serverCaches.query.clear()
  serverCaches.detail.clear()
  serverCaches.vehicles.clear()
  clearAmapMemoryCaches()

  const existing = globalForPg.__matedrivePgPoolState
  globalForPg.__matedrivePgPoolState = null
  if (existing?.pool) {
    await existing.pool.end().catch(() => undefined)
  }
}

export function isPgTimeoutError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const err = error as { code?: unknown; message?: unknown }
  const code = String(err.code || '')
  const message = String(err.message || '').toLowerCase()
  return (
    code === 'ETIMEDOUT' ||
    code === '57014' ||
    message.includes('timeout') ||
    message.includes('statement timeout') ||
    message.includes('query read timeout')
  )
}

export function translatePgConnectionError(error: any): string {
  const code = String(error?.code || '')
  const message = String(error?.message || '')

  if (code === 'ECONNREFUSED') {
    return '无法连接到数据库主机与端口（连接被拒绝），请检查主机地址、端口、网络可达性或 Docker 网络'
  }
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') {
    return '找不到该数据库主机名；请检查连接串/主机格式，若与 TeslaMate 不在同一 Docker Compose，请填写宿主机/NAS 局域网 IP'
  }
  if (code === 'ENETUNREACH' || code === 'EHOSTUNREACH') {
    return '数据库网络不可达，请检查容器网络、宿主机防火墙或 Tailscale/VPN 路由连通性'
  }
  if (code === 'ETIMEDOUT' || message.includes('timeout')) {
    return '数据库连接超时，请检查主机 IP、网络可达性或 5432 端口是否已放行'
  }
  if (code === '28P01' || code === '28000') {
    return '数据库用户名或密码不正确，请核对账号密码或 DATABASE_URL 连接串格式'
  }
  if (code === '3D000') {
    return '指定的数据库名不存在（TeslaMate 默认数据库名为 teslamate）'
  }
  if (code === '42P01') {
    return '已连上 PostgreSQL，但未找到 cars 表，请确认所填数据库为 TeslaMate 库'
  }
  if (code === '42501') {
    return '数据库账号权限不足，请确认该 PostgreSQL 账号至少对 TeslaMate 表拥有只读（SELECT）权限'
  }
  if (code === '53300') {
    return '数据库连接数已达上限，请稍后重试或调大 PostgreSQL max_connections'
  }
  if (/ssl|tls/i.test(message)) {
    return '数据库 SSL/TLS 握手失败，请检查 PostgreSQL 的 SSL 配置与连接串参数'
  }
  return '数据库连接失败，请检查只读 PostgreSQL 权限、连接串/地址端口格式与网络可达性'
}

export async function testDbConnection(input: {
  host: string
  port: number
  database: string
  user: string
  password: string
}): Promise<{ ok: true; carCount: number } | { ok: false; error: string }> {
  if (isEnvDemoMode()) {
    return {
      ok: false,
      error: '当前处于公开演示模式（DEMO_MODE=true），已禁止连接外部数据库',
    }
  }
  const testPool = new Pool({
    host: input.host.trim(),
    port: Number(input.port) || 5432,
    database: input.database.trim(),
    user: input.user.trim(),
    password: input.password,
    max: 1,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 2000,
    statement_timeout: 5000,
    query_timeout: 6000,
    application_name: 'matedrive-test',
  })
  try {
    const res = await testPool.query('SELECT COUNT(*)::int AS car_count FROM cars')
    return { ok: true, carCount: Number(res.rows[0]?.car_count ?? 0) }
  } catch (error) {
    return { ok: false, error: translatePgConnectionError(error) }
  } finally {
    await testPool.end().catch(() => undefined)
  }
}

/**
 * 统一的城市归属提取 SQL（供足迹聚合与行程按城市筛选共用）：
 * - 剔除邮编（5-6位数字）、国家名（中国/中华人民共和国）、省级单位（*省/*自治区）与普通市辖区（*区）
 * - 中文地址优先归并到地级市 / 自治州 / 盟 / 地区 / 特别行政区；仅当无地级市（如海南省直辖县）时兜底到自治县 / 县 / 旗
 * - 严格过滤乡镇/街道/村/社区与无行政后缀的点位名，不再用自定义地理围栏名兜底；非中文地址保留原始城市名
 */
export function normalizedCitySql(addrAlias: string, _geoAlias?: string): string {
  void _geoAlias
  const a = addrAlias
  const subCountyPattern = '(乡镇|镇|乡|街道|村|社区|居委会|工业园|开发区|高新区|新区)$'
  const cjkAdminPattern = '(市|州|盟|地区|自治县|县|旗|特别行政区)$'
  return `COALESCE(
    (
      SELECT part
      FROM (
        SELECT BTRIM(val) AS part, ord
        FROM unnest(string_to_array(COALESCE(${a}.display_name, ''), ',')) WITH ORDINALITY AS t(val, ord)
      ) parts
      WHERE part <> ''
        AND part NOT IN ('中国', '中华人民共和国')
        AND part !~ '^\\d{5,6}$'
        AND part !~ '(省|自治区)$'
        AND part !~ '${subCountyPattern}'
        AND part ~ '${cjkAdminPattern}'
      ORDER BY CASE
        WHEN part ~ '(市|州|盟|地区|特别行政区)$' THEN 0
        ELSE 1
      END ASC, ord DESC
      LIMIT 1
    ),
    CASE
      WHEN NULLIF(BTRIM(${a}.city), '') IS NOT NULL
        AND BTRIM(${a}.city) !~ '(省|自治区)$'
        AND BTRIM(${a}.city) !~ '^\\d{5,6}$'
        AND BTRIM(${a}.city) !~ '${subCountyPattern}'
        AND BTRIM(${a}.city) NOT IN ('中国', '中华人民共和国')
        AND (BTRIM(${a}.city) !~ '[\\u4e00-\\u9fa5]' OR BTRIM(${a}.city) ~ '${cjkAdminPattern}')
      THEN BTRIM(${a}.city)
      ELSE NULL
    END,
    CASE
      WHEN NULLIF(BTRIM(${a}.county), '') IS NOT NULL
        AND BTRIM(${a}.county) !~ '(省|自治区)$'
        AND BTRIM(${a}.county) !~ '^\\d{5,6}$'
        AND BTRIM(${a}.county) !~ '${subCountyPattern}'
        AND (BTRIM(${a}.county) !~ '[\\u4e00-\\u9fa5]' OR BTRIM(${a}.county) ~ '${cjkAdminPattern}')
      THEN BTRIM(${a}.county)
      ELSE NULL
    END,
    CASE
      WHEN NULLIF(BTRIM(${a}.state), '') IS NOT NULL
        AND BTRIM(${a}.state) !~ '(省|自治区)$'
        AND BTRIM(${a}.state) NOT IN ('中国', '中华人民共和国')
        AND (BTRIM(${a}.state) !~ '[\\u4e00-\\u9fa5]' OR BTRIM(${a}.state) ~ '(市|特别行政区)$')
      THEN BTRIM(${a}.state)
      ELSE NULL
    END
  )`
}

export function addressDisplaySql(addrAlias: string, geoAlias: string): string {
  return `COALESCE(
    NULLIF(BTRIM(${geoAlias}.name), ''),
    NULLIF(CONCAT_WS(', ',
      COALESCE(
        NULLIF(BTRIM(${addrAlias}.name), ''),
        NULLIF(BTRIM(CONCAT_WS(' ', ${addrAlias}.road, ${addrAlias}.house_number)), '')
      ),
      COALESCE(NULLIF(BTRIM(${addrAlias}.city), ''), NULLIF(BTRIM(${addrAlias}.county), ''))
    ), ''),
    NULLIF(BTRIM(${addrAlias}.display_name), '')
  )`
}

// 时区配置
export const TIMEZONE = process.env.TZ || process.env.TIMEZONE || 'Asia/Shanghai'

// 行程数据类型定义 (基于TeslaMate的drives表)
export interface Trip {
  id: number
  start_date: Date
  end_date: Date | null
  start_address_id: number | null
  end_address_id: number | null
  start_geofence_id: number | null
  end_geofence_id: number | null
  start_km: number | null
  end_km: number | null
  start_address: string | null
  end_address: string | null
  start_city?: string | null
  end_city?: string | null
  distance: number | null
  duration_min: number | null
  outside_temp_avg: number | null
  inside_temp_avg: number | null
  speed_max: number | null
  power_max: number | null
  power_min: number | null
  start_ideal_range_km: number | null
  end_ideal_range_km: number | null
  start_rated_range_km: number | null
  end_rated_range_km: number | null
  car_id: number
  // 新增坐标字段
  start_latitude: number | null
  start_longitude: number | null
  end_latitude: number | null
  end_longitude: number | null
  start_battery_level?: number | null
  end_battery_level?: number | null
  ascent?: number | null
  descent?: number | null
  car_efficiency?: number | null
  /** 估算实际行驶耗电（kWh）：基于表显/理想续航消耗 × 车辆标定能耗系数 */
  energy_kwh?: number | null
  overall_score?: number | null
  // 新增详细地址字段（从高德地图API批量获取）
  start_detailed_address?: string | null
  end_detailed_address?: string | null
  trip_title?: string | null
}

// 位置数据类型定义
export interface Position {
  id: number
  date: Date
  latitude: number | string
  longitude: number | string
  speed: number | null
  power: number | null
  odometer: number | null
  ideal_battery_range_km: number | null
  battery_level: number | null
  outside_temp: number | null
  inside_temp: number | null
  elevation?: number | null
  drive_id: number
}

// 分页查询结果类型
export interface PaginatedTrips {
  trips: Trip[]
  hasMore: boolean
  total: number
}

// 坐标地址缓存数据类型
export interface CoordinateAddress {
  id: number
  longitude: number
  latitude: number
  address: string
  created_at: Date
  updated_at: Date
}

// 驾驶评分缓存数据类型
export interface TripDrivingScore {
  id: number
  trip_id: number
  overall_score: number
  acceleration_score: number
  braking_score: number
  smoothness_score: number
  efficiency_score: number
  hard_accelerations: number
  hard_brakings: number
  rapid_speed_changes: number
  avg_speed_variation: number
  power_efficiency: number
  data_points: number
  created_at: Date
  updated_at: Date
}

// 创建坐标地址缓存表
export async function createCoordinateAddressesTable(): Promise<void> {
  if (process.env.SKIP_DB_CONNECTION === 'true') {
    return;
  }

  const client = await pool.connect()
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS coordinate_addresses (
        id SERIAL PRIMARY KEY,
        longitude DECIMAL(10, 7) NOT NULL,
        latitude DECIMAL(10, 7) NOT NULL,
        address VARCHAR(500) NOT NULL,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        UNIQUE(longitude, latitude)
      )
    `);

    // 添加联合索引以提高查询效率
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_coordinate_addresses_coords 
      ON coordinate_addresses (longitude, latitude)
    `);

    console.log('坐标地址缓存表创建成功');
  } catch (error) {
    console.error('创建坐标地址缓存表失败:', error);
    throw error;
  } finally {
    client.release()
  }
}

// 创建驾驶评分缓存表
export async function createTripScoresTable(): Promise<void> {
  if (process.env.SKIP_DB_CONNECTION === 'true') {
    return;
  }

  const client = await pool.connect()
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS trip_driving_scores (
        id SERIAL PRIMARY KEY,
        trip_id INTEGER NOT NULL,
        overall_score DECIMAL(5, 2) NOT NULL,
        acceleration_score DECIMAL(5, 2) NOT NULL,
        braking_score DECIMAL(5, 2) NOT NULL,
        smoothness_score DECIMAL(5, 2) NOT NULL,
        efficiency_score DECIMAL(5, 2) NOT NULL,
        hard_accelerations INTEGER NOT NULL DEFAULT 0,
        hard_brakings INTEGER NOT NULL DEFAULT 0,
        rapid_speed_changes INTEGER NOT NULL DEFAULT 0,
        avg_speed_variation DECIMAL(8, 2) NOT NULL DEFAULT 0,
        power_efficiency DECIMAL(8, 2) NOT NULL DEFAULT 0,
        data_points INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        UNIQUE(trip_id)
      )
    `);

    // 添加trip_id索引以提高查询效率
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_trip_driving_scores_trip_id 
      ON trip_driving_scores (trip_id)
    `);

    console.log('驾驶评分缓存表创建成功');
  } catch (error) {
    console.error('创建驾驶评分缓存表失败:', error);
    throw error;
  } finally {
    client.release()
  }
}

let mateDriveTablesPromise: Promise<void> | null = null

// 幂等初始化 MateDrive 扩展缓存表（不触碰 TeslaMate 原表）
export async function ensureMateDriveTables(): Promise<void> {
  if (process.env.SKIP_DB_CONNECTION === 'true') {
    return
  }
  if (mateDriveTablesPromise) {
    return mateDriveTablesPromise
  }
  mateDriveTablesPromise = (async () => {
    try {
      await createCoordinateAddressesTable()
      await createTripScoresTable()
    } catch (error) {
      mateDriveTablesPromise = null
      throw error
    }
  })()
  return mateDriveTablesPromise
}

// 批量查询缓存地址（单次 UNNEST 查询避免 N+1 连接耗尽）
export async function getCachedAddressesBatch(
  coords: Array<{ longitude: number; latitude: number }>
): Promise<Map<string, string>> {
  const map = new Map<string, string>()
  if (process.env.SKIP_DB_CONNECTION === 'true' || coords.length === 0) {
    return map
  }
  await ensureMateDriveTables().catch(() => {})
  const lngs = coords.map((c) => c.longitude)
  const lats = coords.map((c) => c.latitude)
  try {
    const result = await pool.query(
      `
        SELECT ca.longitude::float8 AS longitude, ca.latitude::float8 AS latitude, ca.address
        FROM coordinate_addresses ca
        JOIN UNNEST($1::numeric[], $2::numeric[]) AS q(lng, lat)
          ON ca.longitude = q.lng AND ca.latitude = q.lat
      `,
      [lngs, lats]
    )
    for (const row of result.rows) {
      const key = `${Number(row.longitude).toFixed(3)},${Number(row.latitude).toFixed(3)}`
      if (row.address) {
        map.set(key, String(row.address))
      }
    }
  } catch (error) {
    console.error('批量查询缓存地址失败:', error)
  }
  return map
}

// 批量写入地址缓存
export async function cacheAddressesBatch(
  entries: Array<{ longitude: number; latitude: number; address: string }>
): Promise<void> {
  if (process.env.SKIP_DB_CONNECTION === 'true' || entries.length === 0) {
    return
  }
  await ensureMateDriveTables().catch(() => {})
  const lngs = entries.map((e) => e.longitude)
  const lats = entries.map((e) => e.latitude)
  const addrs = entries.map((e) => e.address.slice(0, 500))
  try {
    await pool.query(
      `
        INSERT INTO coordinate_addresses (longitude, latitude, address, updated_at)
        SELECT lng, lat, addr, NOW()
        FROM UNNEST($1::numeric[], $2::numeric[], $3::text[]) AS t(lng, lat, addr)
        ON CONFLICT (longitude, latitude)
        DO UPDATE SET address = EXCLUDED.address, updated_at = NOW()
      `,
      [lngs, lats, addrs]
    )
  } catch (error) {
    console.error('批量缓存地址失败:', error)
  }
}

// 获取缓存的地址信息
export async function getCachedAddress(longitude: number, latitude: number): Promise<string | null> {
  if (process.env.SKIP_DB_CONNECTION === 'true') {
    return null;
  }

  const client = await pool.connect()
  try {
    const result = await client.query(
      'SELECT address FROM coordinate_addresses WHERE longitude = $1 AND latitude = $2',
      [longitude, latitude]
    );
    return result.rows[0]?.address || null;
  } catch (error) {
    console.error('查询缓存地址失败:', error);
    return null;
  } finally {
    client.release()
  }
}

// 缓存地址信息
export async function cacheAddress(longitude: number, latitude: number, address: string): Promise<void> {
  if (process.env.SKIP_DB_CONNECTION === 'true') {
    return;
  }

  const client = await pool.connect()
  try {
    await client.query(`
      INSERT INTO coordinate_addresses (longitude, latitude, address, updated_at)
      VALUES ($1, $2, $3, NOW())
      ON CONFLICT (longitude, latitude)
      DO UPDATE SET address = EXCLUDED.address, updated_at = NOW()
    `, [longitude, latitude, address]);
  } catch (error) {
    console.error('缓存地址失败:', error);
    // 不抛出错误，因为缓存失败不应该影响主功能
  } finally {
    client.release()
  }
}

// 获取缓存的驾驶评分
export async function getCachedTripScore(tripId: number): Promise<TripDrivingScore | null> {
  if (process.env.SKIP_DB_CONNECTION === 'true') {
    return null;
  }

  await ensureMateDriveTables().catch(() => {})
  const client = await pool.connect()
  try {
    const result = await client.query(
      `SELECT
        id,
        trip_id,
        overall_score,
        acceleration_score,
        braking_score,
        smoothness_score,
        efficiency_score,
        hard_accelerations,
        hard_brakings,
        rapid_speed_changes,
        avg_speed_variation,
        power_efficiency,
        data_points,
        created_at,
        updated_at
      FROM trip_driving_scores
      WHERE trip_id = $1`,
      [tripId]
    );
    return result.rows[0] || null;
  } catch (error) {
    console.error('查询缓存评分失败:', error);
    return null;
  } finally {
    client.release()
  }
}

// 缓存驾驶评分信息
export async function cacheTripScore(tripId: number, score: any, dataPoints: number): Promise<void> {
  if (process.env.SKIP_DB_CONNECTION === 'true') {
    return;
  }

  await ensureMateDriveTables().catch(() => {})
  const client = await pool.connect()
  try {
    await client.query(`
      INSERT INTO trip_driving_scores (
        trip_id, overall_score, acceleration_score, braking_score, 
        smoothness_score, efficiency_score, hard_accelerations, 
        hard_brakings, rapid_speed_changes, avg_speed_variation, 
        power_efficiency, data_points, updated_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, NOW())
      ON CONFLICT (trip_id)
      DO UPDATE SET
        overall_score = EXCLUDED.overall_score,
        acceleration_score = EXCLUDED.acceleration_score,
        braking_score = EXCLUDED.braking_score,
        smoothness_score = EXCLUDED.smoothness_score,
        efficiency_score = EXCLUDED.efficiency_score,
        hard_accelerations = EXCLUDED.hard_accelerations,
        hard_brakings = EXCLUDED.hard_brakings,
        rapid_speed_changes = EXCLUDED.rapid_speed_changes,
        avg_speed_variation = EXCLUDED.avg_speed_variation,
        power_efficiency = EXCLUDED.power_efficiency,
        data_points = EXCLUDED.data_points,
        updated_at = NOW()
    `, [
      tripId,
      score.overall,
      score.acceleration,
      score.braking,
      score.smoothness,
      score.efficiency,
      score.details.hardAccelerations,
      score.details.hardBrakings,
      score.details.rapidSpeedChanges,
      score.details.avgSpeedVariation,
      score.details.powerEfficiency,
      dataPoints
    ]);
  } catch (error) {
    console.error('缓存评分失败:', error);
    // 不抛出错误，因为缓存失败不应该影响主功能
  } finally {
    client.release()
  }
}

// 获取行程列表 (使用TeslaMate的drives表) - 保持原有功能
export async function getTrips(carId?: number): Promise<Trip[]> {
  // 构建时返回空数组
  if (process.env.SKIP_DB_CONNECTION === 'true') {
    return [];
  }

  const params: any[] = [];
  let filterSql = '';

  // 如果指定了车辆ID，则添加过滤条件
  if (carId !== undefined) {
    filterSql = ` AND d.car_id = $1`;
    params.push(carId);
  }

  const driveCols = await getTableColumns('drives')

  const query = `
    WITH paged_drives AS (
      SELECT
        d.id,
        d.start_date,
        d.end_date,
        d.start_address_id,
        d.end_address_id,
        ${colOrNull(driveCols, 'd', 'start_geofence_id', 'integer')},
        ${colOrNull(driveCols, 'd', 'end_geofence_id', 'integer')},
        d.start_position_id,
        d.end_position_id,
        d.start_km,
        d.end_km,
        d.distance,
        d.duration_min,
        ${colOrNull(driveCols, 'd', 'outside_temp_avg', 'double precision')},
        ${colOrNull(driveCols, 'd', 'inside_temp_avg', 'double precision')},
        ${colOrNull(driveCols, 'd', 'speed_max', 'double precision')},
        ${colOrNull(driveCols, 'd', 'power_max', 'double precision')},
        ${colOrNull(driveCols, 'd', 'power_min', 'double precision')},
        ${colOrNull(driveCols, 'd', 'start_ideal_range_km', 'double precision')},
        ${colOrNull(driveCols, 'd', 'end_ideal_range_km', 'double precision')},
        ${colOrNull(driveCols, 'd', 'start_rated_range_km', 'double precision')},
        ${colOrNull(driveCols, 'd', 'end_rated_range_km', 'double precision')},
        d.car_id
      FROM drives d
      WHERE d.end_date IS NOT NULL${filterSql}
      ORDER BY d.start_date DESC
      LIMIT 50
    )
    SELECT 
      d.id,
      d.start_date,
      d.end_date,
      d.start_address_id,
      d.end_address_id,
      d.start_geofence_id,
      d.end_geofence_id,
      d.start_km,
      d.end_km,
      d.distance,
      d.duration_min,
      d.outside_temp_avg,
      d.inside_temp_avg,
      d.speed_max,
      d.power_max,
      d.power_min,
      d.start_ideal_range_km,
      d.end_ideal_range_km,
      d.start_rated_range_km,
      d.end_rated_range_km,
      d.car_id,
      ${addressDisplaySql('start_address', 'start_geofence')} AS start_address,
      ${addressDisplaySql('end_address', 'end_geofence')} AS end_address,
      start_pos.latitude AS start_latitude,
      start_pos.longitude AS start_longitude,
      end_pos.latitude AS end_latitude,
      end_pos.longitude AS end_longitude
    FROM paged_drives d
    LEFT JOIN addresses start_address ON d.start_address_id = start_address.id
    LEFT JOIN addresses end_address ON d.end_address_id = end_address.id
    LEFT JOIN geofences start_geofence ON d.start_geofence_id = start_geofence.id
    LEFT JOIN geofences end_geofence ON d.end_geofence_id = end_geofence.id
    LEFT JOIN positions start_pos ON start_pos.id = d.start_position_id
    LEFT JOIN positions end_pos ON end_pos.id = d.end_position_id
    ORDER BY d.start_date DESC
  `;

  const result = await pool.query(query, params);
  return result.rows
}

export type TripSortOrder = 'newest' | 'longest' | 'oldest'

// 分页获取行程列表
export async function getTripsPaginated(
  page: number = 1,
  limit: number = 10,
  carId?: number,
  range?: { start: Date | null; end: Date | null },
  city?: string,
  sort: TripSortOrder = 'newest'
): Promise<PaginatedTrips> {
  // 构建时返回空数据
  if (process.env.SKIP_DB_CONNECTION === 'true') {
    return {
      trips: [],
      hasMore: false,
      total: 0
    };
  }

  await ensureMateDriveTables().catch(() => {})

  const offset = (page - 1) * limit
  const normalizedCity = city?.trim() || ''
  const orderBySql =
    sort === 'longest'
      ? 'd.distance DESC NULLS LAST, d.start_date DESC, d.id DESC'
      : sort === 'oldest'
        ? 'd.start_date ASC, d.id ASC'
        : 'd.start_date DESC, d.id DESC'

  // 组装公共筛选条件，先分页 drives 再按主键关联 addresses/geofences/positions
  let filterSql = ''
  const filterParams: any[] = []

  if (carId !== undefined) {
    filterParams.push(carId)
    filterSql += ` AND d.car_id = $${filterParams.length}`
  }
  if (range?.start) {
    filterParams.push(range.start)
    filterSql += ` AND d.start_date >= $${filterParams.length}`
  }
  if (range?.end) {
    filterParams.push(range.end)
    filterSql += ` AND d.start_date < $${filterParams.length}`
  }

  let cityJoinSql = ''
  if (normalizedCity) {
    filterParams.push(normalizedCity)
    const cityParam = `$${filterParams.length}`
    cityJoinSql = `
      LEFT JOIN addresses ca ON d.start_address_id = ca.id
      LEFT JOIN geofences cg ON d.start_geofence_id = cg.id
    `
    filterSql += ` AND ${normalizedCitySql('ca', 'cg')} = ${cityParam}`
  }

  const countQuery = `
    SELECT COUNT(*) as total
    FROM drives d${cityJoinSql}
    WHERE d.end_date IS NOT NULL${filterSql}
  `

  const [driveCols, carCols, posCols] = await Promise.all([
    getTableColumns('drives'),
    getTableColumns('cars'),
    getTableColumns('positions'),
  ])

  const dataParams = [...filterParams, limit, offset]
  const limitIndex = filterParams.length + 1
  const offsetIndex = filterParams.length + 2
  const dataQuery = `
    WITH paged_drives AS (
      SELECT
        d.id,
        d.start_date,
        d.end_date,
        d.start_address_id,
        d.end_address_id,
        ${colOrNull(driveCols, 'd', 'start_geofence_id', 'integer')},
        ${colOrNull(driveCols, 'd', 'end_geofence_id', 'integer')},
        d.start_position_id,
        d.end_position_id,
        d.start_km,
        d.end_km,
        d.distance,
        d.duration_min,
        ${colOrNull(driveCols, 'd', 'outside_temp_avg', 'double precision')},
        ${colOrNull(driveCols, 'd', 'inside_temp_avg', 'double precision')},
        ${colOrNull(driveCols, 'd', 'speed_max', 'double precision')},
        ${colOrNull(driveCols, 'd', 'power_max', 'double precision')},
        ${colOrNull(driveCols, 'd', 'power_min', 'double precision')},
        ${colOrNull(driveCols, 'd', 'start_ideal_range_km', 'double precision')},
        ${colOrNull(driveCols, 'd', 'end_ideal_range_km', 'double precision')},
        ${colOrNull(driveCols, 'd', 'start_rated_range_km', 'double precision')},
        ${colOrNull(driveCols, 'd', 'end_rated_range_km', 'double precision')},
        d.car_id,
        ${colOrNull(driveCols, 'd', 'ascent', 'double precision')},
        ${colOrNull(driveCols, 'd', 'descent', 'double precision')}
      FROM drives d${cityJoinSql}
      WHERE d.end_date IS NOT NULL${filterSql}
      ORDER BY ${orderBySql}
      LIMIT $${limitIndex} OFFSET $${offsetIndex}
    )
    SELECT 
      d.id,
      d.start_date,
      d.end_date,
      d.start_address_id,
      d.end_address_id,
      d.start_geofence_id,
      d.end_geofence_id,
      d.start_km,
      d.end_km,
      d.distance,
      d.duration_min,
      d.outside_temp_avg,
      d.inside_temp_avg,
      d.speed_max,
      d.power_max,
      d.power_min,
      d.start_ideal_range_km,
      d.end_ideal_range_km,
      d.start_rated_range_km,
      d.end_rated_range_km,
      d.car_id,
      d.ascent,
      d.descent,
      ${colOrNull(carCols, 'c', 'efficiency', 'double precision', 'car_efficiency')},
      s.overall_score,
      ${addressDisplaySql('start_address', 'start_geofence')} AS start_address,
      ${addressDisplaySql('end_address', 'end_geofence')} AS end_address,
      start_pos.latitude AS start_latitude,
      start_pos.longitude AS start_longitude,
      ${colOrNull(posCols, 'start_pos', 'battery_level', 'integer', 'start_battery_level')},
      end_pos.latitude AS end_latitude,
      end_pos.longitude AS end_longitude,
      ${colOrNull(posCols, 'end_pos', 'battery_level', 'integer', 'end_battery_level')}
    FROM paged_drives d
    LEFT JOIN cars c ON c.id = d.car_id
    LEFT JOIN trip_driving_scores s ON s.trip_id = d.id
    LEFT JOIN addresses start_address ON d.start_address_id = start_address.id
    LEFT JOIN addresses end_address ON d.end_address_id = end_address.id
    LEFT JOIN geofences start_geofence ON d.start_geofence_id = start_geofence.id
    LEFT JOIN geofences end_geofence ON d.end_geofence_id = end_geofence.id
    LEFT JOIN positions start_pos ON start_pos.id = d.start_position_id
    LEFT JOIN positions end_pos ON end_pos.id = d.end_position_id
    ORDER BY ${orderBySql}
  `

  const [countResult, result] = await Promise.all([
    pool.query(countQuery, filterParams),
    pool.query(dataQuery, dataParams),
  ])

  const total = parseInt(countResult.rows[0].total, 10)
  const trips: Trip[] = result.rows.map((row) => ({
    ...row,
    energy_kwh: computeTripEnergyKwh(row),
  }))
  
  // 批量获取详细地址
  if (trips.length > 0) {
    try {
      // 准备坐标数据（起始和结束坐标）
      const coordinates: Array<{ longitude: number | string; latitude: number | string }> = []
      const coordinateMap: Array<{ tripIndex: number; type: 'start' | 'end' }> = []
      
      trips.forEach((trip, index) => {
        // 添加起始坐标
        if (trip.start_longitude !== null && trip.start_latitude !== null) {
          // 直接使用原始WGS84坐标，getAddressesByCoordinatesBatch函数会处理坐标转换
          coordinates.push({
            longitude: trip.start_longitude,
            latitude: trip.start_latitude
          })
          coordinateMap.push({ tripIndex: index, type: 'start' })
        }
        
        // 添加结束坐标
        if (trip.end_longitude !== null && trip.end_latitude !== null) {
          // 直接使用原始WGS84坐标，getAddressesByCoordinatesBatch函数会处理坐标转换
          coordinates.push({
            longitude: trip.end_longitude,
            latitude: trip.end_latitude
          })
          coordinateMap.push({ tripIndex: index, type: 'end' })
        }
      })
  
      // 批量获取地址
      if (coordinates.length > 0) {
        const addresses = await getAddressesWithCache(coordinates)
        
        // 将有效的高德地址分配回对应的行程（不让 '未知位置' 覆盖库内已有地址）
        addresses.forEach((address, index) => {
          const mapping = coordinateMap[index]
          const clean = address?.trim()
          if (mapping && clean && clean !== '未知位置') {
            const trip = trips[mapping.tripIndex]
            if (mapping.type === 'start') {
              trip.start_detailed_address = clean
            } else {
              trip.end_detailed_address = clean
            }
          }
        })
      }

      // 生成行程标题（优先高德有效地址，否则回退数据库地址）
      const isUsableAddress = (val?: string | null): val is string =>
        Boolean(val && val.trim() && val.trim() !== '未知位置')

      trips.forEach((trip) => {
        const startAddr = isUsableAddress(trip.start_detailed_address)
          ? trip.start_detailed_address.trim()
          : simplifyAddress(trip.start_address)
        const endAddr = isUsableAddress(trip.end_detailed_address)
          ? trip.end_detailed_address.trim()
          : simplifyAddress(trip.end_address)

        if (startAddr === '未知位置' && endAddr === '未知位置') {
          trip.trip_title = '未知行程'
        } else {
          trip.trip_title = `${startAddr} → ${endAddr}`
        }
      })
      
    } catch (error) {
      console.error('批量获取地址失败:', error)
      // 如果获取详细地址失败，使用数据库地址生成标题
      trips.forEach(trip => {
        const startAddr = simplifyAddress(trip.start_address)
        const endAddr = simplifyAddress(trip.end_address)
        trip.trip_title = `${startAddr} → ${endAddr}`
      })
    }
  }
  
  const hasMore = offset + limit < total
  
  return {
    trips,
    hasMore,
    total
  }
}

export function computeTripEnergyKwh(trip: {
  start_rated_range_km?: number | string | null
  end_rated_range_km?: number | string | null
  start_ideal_range_km?: number | string | null
  end_ideal_range_km?: number | string | null
  car_efficiency?: number | string | null
}): number | null {
  const eff = trip.car_efficiency != null ? Number(trip.car_efficiency) : NaN
  if (!Number.isFinite(eff) || eff <= 0) return null

  const startRated = trip.start_rated_range_km != null ? Number(trip.start_rated_range_km) : NaN
  const endRated = trip.end_rated_range_km != null ? Number(trip.end_rated_range_km) : NaN
  let deltaKm: number | null = null

  if (Number.isFinite(startRated) && Number.isFinite(endRated)) {
    deltaKm = startRated - endRated
  } else {
    const startIdeal = trip.start_ideal_range_km != null ? Number(trip.start_ideal_range_km) : NaN
    const endIdeal = trip.end_ideal_range_km != null ? Number(trip.end_ideal_range_km) : NaN
    if (Number.isFinite(startIdeal) && Number.isFinite(endIdeal)) {
      deltaKm = startIdeal - endIdeal
    }
  }

  if (deltaKm == null || !Number.isFinite(deltaKm)) return null
  const kwh = Math.max(0, deltaKm * eff)
  return Number(kwh.toFixed(2))
}

// 根据ID获取行程详情（已完成行程写入 24h 内存 LRU 缓存）
export async function getTripById(id: number): Promise<Trip | null> {
  // 构建时返回null
  if (process.env.SKIP_DB_CONNECTION === 'true') {
    return null;
  }

  const cacheKey = `trip-v3:${id}`
  const { value } = await serverCaches.detail.getOrLoad(
    cacheKey,
    CACHE_TTL.IMMUTABLE_DETAIL_MS,
    async () => {
      const [driveCols, carCols, posCols, addrCols] = await Promise.all([
        getTableColumns('drives'),
        getTableColumns('cars'),
        getTableColumns('positions'),
        getTableColumns('addresses'),
      ])
      const cityExpr = (alias: string) => {
        const candidates = ['city', 'county', 'state']
          .filter((c) => addrCols.has(c))
          .map((c) => `NULLIF(BTRIM(${alias}.${c}), '')`)
        return candidates.length > 0 ? `COALESCE(${candidates.join(', ')})` : 'NULL::text'
      }
      const result = await pool.query(`
      SELECT 
        d.id,
        d.start_date,
        d.end_date,
        d.start_address_id,
        d.end_address_id,
        ${colOrNull(driveCols, 'd', 'start_geofence_id', 'integer')},
        ${colOrNull(driveCols, 'd', 'end_geofence_id', 'integer')},
        d.start_km,
        d.end_km,
        d.distance,
        d.duration_min,
        ${colOrNull(driveCols, 'd', 'outside_temp_avg', 'double precision')},
        ${colOrNull(driveCols, 'd', 'inside_temp_avg', 'double precision')},
        ${colOrNull(driveCols, 'd', 'speed_max', 'double precision')},
        ${colOrNull(driveCols, 'd', 'power_max', 'double precision')},
        ${colOrNull(driveCols, 'd', 'power_min', 'double precision')},
        ${colOrNull(driveCols, 'd', 'start_ideal_range_km', 'double precision')},
        ${colOrNull(driveCols, 'd', 'end_ideal_range_km', 'double precision')},
        ${colOrNull(driveCols, 'd', 'start_rated_range_km', 'double precision')},
        ${colOrNull(driveCols, 'd', 'end_rated_range_km', 'double precision')},
        d.car_id,
        ${colOrNull(driveCols, 'd', 'ascent', 'double precision')},
        ${colOrNull(driveCols, 'd', 'descent', 'double precision')},
        ${colOrNull(carCols, 'c', 'efficiency', 'double precision', 'car_efficiency')},
        ${addressDisplaySql('start_address', 'start_geofence')} AS start_address,
        ${addressDisplaySql('end_address', 'end_geofence')} AS end_address,
        ${cityExpr('start_address')} AS start_city,
        ${cityExpr('end_address')} AS end_city,
        -- 获取起始坐标与电量
        start_pos.latitude AS start_latitude,
        start_pos.longitude AS start_longitude,
        ${colOrNull(posCols, 'start_pos', 'battery_level', 'integer', 'start_battery_level')},
        -- 获取结束坐标与电量
        end_pos.latitude AS end_latitude,
        end_pos.longitude AS end_longitude,
        ${colOrNull(posCols, 'end_pos', 'battery_level', 'integer', 'end_battery_level')}
      FROM drives d
      LEFT JOIN cars c ON c.id = d.car_id
      LEFT JOIN addresses start_address ON d.start_address_id = start_address.id
      LEFT JOIN addresses end_address ON d.end_address_id = end_address.id
      LEFT JOIN geofences start_geofence ON d.start_geofence_id = start_geofence.id
      LEFT JOIN geofences end_geofence ON d.end_geofence_id = end_geofence.id
      LEFT JOIN positions start_pos ON start_pos.id = d.start_position_id
      LEFT JOIN positions end_pos ON end_pos.id = d.end_position_id
      WHERE d.id = $1
    `, [id])
      const row = (result.rows[0] as Trip | undefined) || null
      if (!row) return null
      return {
        ...row,
        energy_kwh: computeTripEnergyKwh(row),
      }
    },
    { shouldCache: (trip) => Boolean((trip as Trip | null)?.end_date) }
  )
  return value as Trip | null
}

const TRIP_POSITIONS_SQL_MAX_ROWS = 1000

// 获取行程的位置数据（超过 1000 行时在 SQL 层等步长降采样并严格保留首尾点；已完成行程命中 24h 内存 LRU 缓存）
export async function getTripPositions(
  tripId: number,
  immutable = false,
  options?: { maxRows?: number; carId?: number | null }
): Promise<Position[]> {
  // 构建时返回空数组
  if (process.env.SKIP_DB_CONNECTION === 'true') {
    return [];
  }

  const maxRows = Math.max(2, Math.floor(options?.maxRows ?? TRIP_POSITIONS_SQL_MAX_ROWS))
  const carId = options?.carId ?? null
  const cacheKey = `trip-pos-v2:${tripId}:${carId ?? 'any'}:${maxRows}`
  const { value } = await serverCaches.detail.getOrLoad(
    cacheKey,
    CACHE_TTL.IMMUTABLE_DETAIL_MS,
    async () => {
      const posCols = await getTableColumns('positions')
      const params: unknown[] = [tripId, maxRows]
      let carFilterSql = ''
      if (carId != null) {
        params.push(carId)
        carFilterSql = ` AND car_id = $${params.length}`
      }
      const result = await pool.query(`
      WITH ordered AS (
        SELECT
          id,
          date,
          latitude,
          longitude,
          ${colOrNull(posCols, null, 'speed', 'double precision')},
          ${colOrNull(posCols, null, 'power', 'double precision')},
          ${colOrNull(posCols, null, 'odometer', 'double precision')},
          ${colOrNull(posCols, null, 'ideal_battery_range_km', 'double precision')},
          ${colOrNull(posCols, null, 'battery_level', 'integer')},
          ${colOrNull(posCols, null, 'outside_temp', 'double precision')},
          ${colOrNull(posCols, null, 'inside_temp', 'double precision')},
          ${colOrNull(posCols, null, 'elevation', 'double precision')},
          drive_id,
          ROW_NUMBER() OVER (ORDER BY date ASC, id ASC) AS rn,
          COUNT(*) OVER () AS total_rows
        FROM positions
        WHERE drive_id = $1${carFilterSql}
      )
      SELECT
        id,
        date,
        latitude,
        longitude,
        speed,
        power,
        odometer,
        ideal_battery_range_km,
        battery_level,
        outside_temp,
        inside_temp,
        elevation,
        drive_id
      FROM ordered
      WHERE total_rows <= $2
         OR rn = 1
         OR rn = total_rows
         OR ((rn - 1) % GREATEST(1, CEIL((total_rows - 1)::numeric / ($2 - 1))::bigint)) = 0
      ORDER BY rn ASC
    `, params)

      // 直接返回原始数据，保持字符串格式以维持精度
      return result.rows as Position[]
    },
    { shouldCache: (rows) => immutable && Array.isArray(rows) && rows.length > 0 }
  )
  return value as Position[]
}