import { getAddressWithCache } from './address-cache'
import { pool } from './database'
import { coalesceColsExpr, colOrNull, getTableColumns } from './db-schema'
import { TimeRange, appendTimeRange } from './periods'
import { CACHE_TTL, serverCaches } from './server-cache'
import {
  computeBatchTariffCosts,
  getManualChargeCosts,
  getTariffRules,
  resolveChargeCostBreakdown,
  type ChargeCostBreakdown,
} from './tariff'
import { simplifyAddress } from './utils'

/**
 * 极轻量数据水位版本号（约 2ms），用于感知车辆是否产生新行程、新充电或充电中电量变化。
 * 当水位未变时，历史列表/统计/足迹直接命中服务端内存缓存，避免重复扫描大表。
 */
export async function getCarDataVersion(
  carId: number | null,
  forceRefresh = false
): Promise<string> {
  if (process.env.SKIP_DB_CONNECTION === 'true') return 'skip'
  const key = carId == null ? 'all' : String(carId)
  const { value } = await serverCaches.version.getOrLoad(
    key,
    CACHE_TTL.VERSION_MS,
    async () => {
      const basePromise =
        carId == null
          ? pool.query(`
              SELECT
                (SELECT COALESCE(MAX(id), 0) FROM drives WHERE end_date IS NOT NULL) AS last_drive_id,
                (SELECT COUNT(*)::int FROM drives WHERE end_date IS NOT NULL) AS drive_count,
                (SELECT COALESCE(MAX(id), 0) FROM charging_processes) AS last_charge_id,
                (SELECT COALESCE(EXTRACT(EPOCH FROM MAX(end_date))::bigint, 0) FROM charging_processes) AS last_charge_end,
                (SELECT COALESCE(SUM(charge_energy_added), 0)::text FROM charging_processes WHERE end_date IS NULL) AS active_charge_kwh
            `)
          : pool.query(
              `
                SELECT
                  (SELECT COALESCE(MAX(id), 0) FROM drives WHERE car_id = $1 AND end_date IS NOT NULL) AS last_drive_id,
                  (SELECT COUNT(*)::int FROM drives WHERE car_id = $1 AND end_date IS NOT NULL) AS drive_count,
                  (SELECT COALESCE(MAX(id), 0) FROM charging_processes WHERE car_id = $1) AS last_charge_id,
                  (SELECT COALESCE(EXTRACT(EPOCH FROM MAX(end_date))::bigint, 0) FROM charging_processes WHERE car_id = $1) AS last_charge_end,
                  (SELECT COALESCE(SUM(charge_energy_added), 0)::text FROM charging_processes WHERE car_id = $1 AND end_date IS NULL) AS active_charge_kwh
              `,
              [carId]
            )

      const scorePromise = (
        carId == null
          ? pool.query(`
              SELECT COUNT(*)::int AS cnt, COALESCE(EXTRACT(EPOCH FROM MAX(updated_at))::bigint, 0) AS max_ts
              FROM trip_driving_scores
            `)
          : pool.query(
              `
                SELECT COUNT(*)::int AS cnt, COALESCE(EXTRACT(EPOCH FROM MAX(s.updated_at))::bigint, 0) AS max_ts
                FROM trip_driving_scores s
                JOIN drives d ON d.id = s.trip_id
                WHERE d.car_id = $1
              `,
              [carId]
            )
      ).catch(() => ({ rows: [{ cnt: 0, max_ts: 0 }] }))

      const [result, scoreRes] = await Promise.all([basePromise, scorePromise])
      const row = result.rows[0]
      const sRow = scoreRes.rows[0]
      return `${row?.last_drive_id ?? 0}:${row?.drive_count ?? 0}:${row?.last_charge_id ?? 0}:${row?.last_charge_end ?? 0}:${row?.active_charge_kwh ?? '0'}:${sRow?.cnt ?? 0}:${sRow?.max_ts ?? 0}`
    },
    { forceRefresh }
  )
  return value
}

export interface VehicleStatus {
  date: string | null
  batteryLevel: number | null
  rangeKm: number | null
  outsideTemp: number | null
  insideTemp: number | null
  isClimateOn: boolean | null
  state: string | null
  place: string | null
  odometerKm: number | null
  softwareVersion: string | null
  chargerPowerKw: number | null
  parkedSince: string | null
  parkedMinutes: number | null
  parkedDrainPct: number | null
  parkedDrainKwh: number | null
  batteryHealthPct: number | null
  tires: {
    fl: number | null
    fr: number | null
    rl: number | null
    rr: number | null
  }
}

export interface BatteryHealthPoint {
  date: string
  odometerKm: number | null
  fullRangeKm: number
  healthPct: number
  endBattery: number
}

export interface BatteryHealthSummary {
  healthPct: number | null
  currentFullRangeKm: number | null
  baselineFullRangeKm: number | null
  degradationPct: number | null
  currentOdometerKm: number | null
  sampleCount: number
  points: BatteryHealthPoint[]
  recentSamples: BatteryHealthPoint[]
}

export interface ChargeSample {
  time: string
  powerKw: number | null
  battery: number | null
}

export interface ChargeRecord {
  id: number
  carId?: number
  startDate: string
  endDate: string | null
  durationMin: number | null
  startBattery: number | null
  endBattery: number | null
  energyKwh: number | null
  energyUsedKwh: number | null
  cost: number | null
  costSource: 'teslamate' | 'manual' | 'geofence' | null
  powerKw: number | null
  chargeType: 'AC' | 'DC'
  geofenceId: number | null
  place: string | null
  address: string | null
  latitude?: number | null
  longitude?: number | null
  outsideTemp: number | null
  startRangeKm: number | null
  endRangeKm: number | null
  costBreakdown?: ChargeCostBreakdown
}

export interface ChargeChartBucket {
  key: string
  label: string
  acKwh: number
  dcKwh: number
  totalKwh: number
  count: number
}

export interface ChargesResponse {
  records: ChargeRecord[]
  totalKwh: number
  sessionCount: number
  totalDurationMin: number
  acKwh: number
  dcKwh: number
  pricedCost: number
  pricedEnergyKwh: number
  pricedCount: number
  avgCostPerKwh: number | null
  unpricedCount: number
  unpricedEnergyKwh: number
  chartGranularity: 'day' | 'month'
  chartBuckets: ChargeChartBucket[]
}

const STATE_SQL = `
  SELECT state
  FROM states
  WHERE car_id = $1
  ORDER BY start_date DESC
  LIMIT 1
`

const ACTIVE_DRIVE_SHIFT_STATES = new Set(['D', 'R', 'N'])
const RECENT_SHIFT_WINDOW_MS = 2 * 60 * 1000
const ACTIVE_OPEN_PROCESS_WINDOW_MS = 5 * 60 * 1000

function text(value: string | null | undefined): string | null {
  const trimmed = value?.trim()
  return trimmed ? trimmed : null
}

function formatOsmAddress(value: string | null | undefined): string | null {
  const source = text(value)
  if (!source) return null
  const parts = source.split(/[,，]/).map((part) => part.trim()).filter((part) => {
    if (!part || part === '中国' || part === '中华人民共和国') return false
    if (/^\d{5,6}$/.test(part)) return false
    return true
  })
  return parts.length ? parts.reverse().join('') : null
}

function chargeLocation(row: {
  geofence_name: string | null
  address_name: string | null
  display_name: string | null
  road: string | null
  neighbourhood: string | null
  city: string | null
  state: string | null
}) {
  const address = formatOsmAddress(row.display_name)
    || [row.state, row.city, row.neighbourhood, row.road].map(text).filter(Boolean).join('')
    || null
  const place = text(row.geofence_name) || text(row.address_name) || text(row.road) || text(row.city) || address
  return {
    place,
    address: address && address !== place ? address : null,
  }
}

function numberOrNull(value: unknown): number | null {
  if (value == null || value === '') return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

async function nearestPlace(latitude: number, longitude: number): Promise<string | null> {
  const result = await pool.query(
    `
      SELECT name
      FROM geofences
      WHERE 6371000 * 2 * asin(sqrt(LEAST(1.0,
        power(sin(radians(latitude - $1) / 2), 2) +
        cos(radians($1)) * cos(radians(latitude)) * power(sin(radians(longitude - $2) / 2), 2)
      ))) <= radius
      ORDER BY 6371000 * 2 * asin(sqrt(LEAST(1.0,
        power(sin(radians(latitude - $1) / 2), 2) +
        cos(radians($1)) * cos(radians(latitude)) * power(sin(radians(longitude - $2) / 2), 2)
      )))
      LIMIT 1
    `,
    [latitude, longitude]
  )
  return result.rows[0]?.name ?? null
}

async function nearestKnownAddress(
  latitude: number,
  longitude: number,
  maxMeters = 600
): Promise<string | null> {
  const result = await pool
    .query(
      `
        SELECT COALESCE(
          NULLIF(BTRIM(name), ''),
          NULLIF(BTRIM(road), ''),
          NULLIF(BTRIM(neighbourhood), ''),
          NULLIF(BTRIM(city), '')
        ) AS place
        FROM addresses
        WHERE latitude IS NOT NULL
          AND longitude IS NOT NULL
          AND 6371000 * 2 * asin(sqrt(LEAST(1.0,
            power(sin(radians(latitude - $1) / 2), 2) +
            cos(radians($1)) * cos(radians(latitude)) * power(sin(radians(longitude - $2) / 2), 2)
          ))) <= $3
        ORDER BY 6371000 * 2 * asin(sqrt(LEAST(1.0,
          power(sin(radians(latitude - $1) / 2), 2) +
          cos(radians($1)) * cos(radians(latitude)) * power(sin(radians(longitude - $2) / 2), 2)
        )))
        LIMIT 1
      `,
      [latitude, longitude, maxMeters]
    )
    .catch(() => ({ rows: [] as Array<{ place: string | null }> }))
  return text(result.rows[0]?.place)
}

async function resolveRealtimePlace(
  carId: number,
  latitude: number | null,
  longitude: number | null,
  state: string | null
): Promise<string | null> {
  if (latitude != null && longitude != null) {
    // 1. 优先命中自定义地理围栏（家、公司等）
    const geofence = await nearestPlace(latitude, longitude).catch(() => null)
    if (geofence) return geofence

    // 2. 不在围栏内时，优先用当前实时坐标做带缓存的高德逆地理编码（1.8s 超时保护，不阻塞车况接口）
    const amapRaw = await Promise.race<string | null>([
      getAddressWithCache(longitude, latitude).catch(() => null),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 1_800)),
    ])
    const amapClean = amapRaw && amapRaw !== '未知位置' ? text(simplifyAddress(amapRaw)) : null
    if (amapClean) return amapClean

    // 3. 回退匹配 TeslaMate addresses 表中 600 米内的已知路名/地名
    const known = await nearestKnownAddress(latitude, longitude, 600)
    if (known) return known
  }

  // 4. 行驶中绝不回退到上一段已完成行程的终点（否则开车离开家后仍会一直显示家里名称）
  if (state === 'driving') {
    return null
  }
  return lastDrivePlace(carId).catch(() => null)
}

async function lastDrivePlace(carId: number): Promise<string | null> {
  const result = await pool.query(
    `
      SELECT COALESCE(g.name, a.name, a.city) AS place
      FROM drives d
      LEFT JOIN geofences g ON d.end_geofence_id = g.id
      LEFT JOIN addresses a ON d.end_address_id = a.id
      WHERE d.car_id = $1 AND d.end_date IS NOT NULL
      ORDER BY d.end_date DESC
      LIMIT 1
    `,
    [carId]
  )
  return result.rows[0]?.place ?? null
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

export async function getBatteryHealthSummary(
  carId: number,
  forceRefresh = false
): Promise<BatteryHealthSummary> {
  if (process.env.SKIP_DB_CONNECTION === 'true') {
    return {
      healthPct: null,
      currentFullRangeKm: null,
      baselineFullRangeKm: null,
      degradationPct: null,
      currentOdometerKm: null,
      sampleCount: 0,
      points: [],
      recentSamples: [],
    }
  }

  const version = await getCarDataVersion(carId, forceRefresh)
  const cacheKey = `battery-health-v2:${carId}:${version}`
  const { value } = await serverCaches.query.getOrLoad(
    cacheKey,
    CACHE_TTL.HISTORICAL_QUERY_MS,
    async () => {
      const [cpCols, chargeCols, posCols] = await Promise.all([
        getTableColumns('charging_processes'),
        getTableColumns('charges'),
        getTableColumns('positions'),
      ])
      const cpEndRangeExpr = coalesceColsExpr(cpCols, 'cp', [
        'end_rated_range_km',
        'end_ideal_range_km',
      ])
      const cpEndBatExpr = colOrNull(cpCols, 'cp', 'end_battery_level', 'integer')
      const cEndRangeExpr = coalesceColsExpr(chargeCols, 'c', [
        'rated_battery_range_km',
        'ideal_battery_range_km',
      ])
      const cEndBatExpr = coalesceColsExpr(
        chargeCols,
        'c',
        ['usable_battery_level', 'battery_level'],
        'integer'
      )

      const result = await pool.query(
        `
          SELECT
            cp.end_date,
            COALESCE(${cpEndBatExpr}, c_last.end_battery_level) AS end_battery_level,
            COALESCE(NULLIF(${cpEndRangeExpr}, 0), NULLIF(c_last.end_rated_range_km, 0)) AS end_rated_range_km,
            ${colOrNull(posCols, 'p', 'odometer', 'double precision')}
          FROM charging_processes cp
          LEFT JOIN positions p ON p.id = cp.position_id
          LEFT JOIN LATERAL (
            SELECT
              ${cEndBatExpr} AS end_battery_level,
              ${cEndRangeExpr} AS end_rated_range_km
            FROM charges c
            WHERE c.charging_process_id = cp.id
              AND (${cpEndBatExpr} IS NULL OR ${cpEndRangeExpr} IS NULL OR ${cpEndRangeExpr} <= 0)
            ORDER BY c.date DESC
            LIMIT 1
          ) c_last ON true
          WHERE cp.car_id = $1
            AND cp.end_date IS NOT NULL
            AND COALESCE(${cpEndBatExpr}, c_last.end_battery_level) >= 65
            AND COALESCE(NULLIF(${cpEndRangeExpr}, 0), NULLIF(c_last.end_rated_range_km, 0)) > 0
          ORDER BY cp.end_date ASC
        `,
        [carId]
      )

      const raw = result.rows
        .map((row) => {
          const endBattery = numberOrNull(row.end_battery_level)
          const endRange = numberOrNull(row.end_rated_range_km)
          const odo = numberOrNull(row.odometer)
          if (endBattery == null || endBattery < 65 || endRange == null || endRange <= 0) return null
          const fullRangeKm = endRange / (endBattery / 100)
          if (!Number.isFinite(fullRangeKm) || fullRangeKm < 150 || fullRangeKm > 1000) return null
          return {
            date: new Date(row.end_date).toISOString(),
            odometerKm: odo != null && odo > 0 ? Math.round(odo) : null,
            fullRangeKm: Number(fullRangeKm.toFixed(1)),
            endBattery: Math.round(endBattery),
          }
        })
        .filter((item): item is NonNullable<typeof item> => item !== null)

      if (raw.length === 0) {
        return {
          healthPct: null,
          currentFullRangeKm: null,
          baselineFullRangeKm: null,
          degradationPct: null,
          currentOdometerKm: null,
          sampleCount: 0,
          points: [],
          recentSamples: [],
        } satisfies BatteryHealthSummary
      }

      // 取历史有效满电样本的 95 分位作为该车历史最高有效满电基准（抗单次极端毛刺）
      const allFullRanges = raw.map((item) => item.fullRangeKm).sort((a, b) => a - b)
      const baselineFullRangeKm = Number(
        allFullRanges[Math.min(allFullRanges.length - 1, Math.floor(allFullRanges.length * 0.95))].toFixed(1)
      )

      // 取近期最多 7 条有效样本的中位数作为当前满电续航基准，消除单次气温波动
      const recentWindow = raw.slice(-Math.min(7, raw.length)).map((item) => item.fullRangeKm)
      const currentFullRangeKm = Number(median(recentWindow).toFixed(1))
      const safeBaseline = baselineFullRangeKm > 0 ? baselineFullRangeKm : currentFullRangeKm || 1
      const healthPct = Number(
        Math.min(100, Math.max(50, (currentFullRangeKm / safeBaseline) * 100)).toFixed(1)
      )
      const degradationPct = Number(Math.max(0, 100 - healthPct).toFixed(1))

      const allPoints: BatteryHealthPoint[] = raw.map((item) => ({
        ...item,
        healthPct: Number(
          Math.min(100, Math.max(50, (item.fullRangeKm / safeBaseline) * 100)).toFixed(1)
        ),
      }))

      // 按时间均匀采样最多 18 个折线节点（保留首尾），让趋势图平滑清晰
      const maxChartPoints = 18
      let points: BatteryHealthPoint[] = allPoints
      if (allPoints.length > maxChartPoints) {
        const picked: BatteryHealthPoint[] = []
        const step = (allPoints.length - 1) / (maxChartPoints - 1)
        for (let i = 0; i < maxChartPoints; i += 1) {
          picked.push(allPoints[Math.round(i * step)])
        }
        points = picked
      }

      const recentSamples = [...allPoints].reverse().slice(0, 8)
      const currentOdometerKm =
        [...allPoints].reverse().find((item) => item.odometerKm != null)?.odometerKm ?? null

      return {
        healthPct,
        currentFullRangeKm,
        baselineFullRangeKm,
        degradationPct,
        currentOdometerKm,
        sampleCount: raw.length,
        points,
        recentSamples,
      } satisfies BatteryHealthSummary
    },
    { forceRefresh }
  )

  return value as BatteryHealthSummary
}

export async function getVehicleStatus(
  carId: number,
  forceRefresh = false
): Promise<VehicleStatus | null> {
  if (process.env.SKIP_DB_CONNECTION === 'true') return null
  const [posCols, chargeCols, driveCols, cpCols, carCols] = await Promise.all([
    getTableColumns('positions'),
    getTableColumns('charges'),
    getTableColumns('drives'),
    getTableColumns('charging_processes'),
    getTableColumns('cars'),
  ])
  // 与 Tesla App 及 TeslaMate 主电量数字对齐：优先 usable_battery_level（表显可用电量），
  // 仅当其为 NULL 时回退至 battery_level（总电量）
  const posBatteryExpr = coalesceColsExpr(posCols, null, ['usable_battery_level', 'battery_level'], 'integer')
  const posRangeExpr = coalesceColsExpr(posCols, null, [
    'rated_battery_range_km',
    'ideal_battery_range_km',
    'est_battery_range_km',
  ])
  const posIndexFilter = posCols.has('ideal_battery_range_km')
    ? ' AND ideal_battery_range_km IS NOT NULL'
    : ''
  const positionSql = `
    SELECT
      date,
      ${posBatteryExpr} AS battery_level,
      ${posRangeExpr} AS rated_battery_range_km,
      ${colOrNull(posCols, null, 'outside_temp', 'double precision')},
      ${colOrNull(posCols, null, 'inside_temp', 'double precision')},
      ${colOrNull(posCols, null, 'is_climate_on', 'boolean')},
      ${colOrNull(posCols, null, 'shift_state', 'text')},
      latitude,
      longitude,
      ${colOrNull(posCols, null, 'odometer', 'double precision')},
      ${colOrNull(posCols, null, 'tpms_pressure_fl', 'double precision')},
      ${colOrNull(posCols, null, 'tpms_pressure_fr', 'double precision')},
      ${colOrNull(posCols, null, 'tpms_pressure_rl', 'double precision')},
      ${colOrNull(posCols, null, 'tpms_pressure_rr', 'double precision')}
    FROM positions
    WHERE car_id = $1${posIndexFilter}
    ORDER BY date DESC
    LIMIT 1
  `

  const chargeBatteryExpr = coalesceColsExpr(
    chargeCols,
    'c',
    ['usable_battery_level', 'battery_level'],
    'integer'
  )
  const chargeRangeExpr = coalesceColsExpr(chargeCols, 'c', [
    'rated_battery_range_km',
    'ideal_battery_range_km',
    'est_battery_range_km',
  ])
  const latestChargePointSql = `
    SELECT
      c.date,
      c.charging_process_id,
      ${chargeBatteryExpr} AS battery_level,
      ${chargeRangeExpr} AS rated_battery_range_km,
      ${colOrNull(chargeCols, 'c', 'outside_temp', 'double precision')},
      ${colOrNull(chargeCols, 'c', 'charger_power', 'double precision')}
    FROM charges c
    JOIN charging_processes cp ON cp.id = c.charging_process_id
    WHERE cp.car_id = $1
    ORDER BY c.date DESC
    LIMIT 1
  `

  const driveEndRangeExpr = coalesceColsExpr(driveCols, 'd', ['end_rated_range_km', 'end_ideal_range_km'])
  const cpEndRangeExpr = coalesceColsExpr(cpCols, null, ['end_rated_range_km', 'end_ideal_range_km'])

  const [
    positionResult,
    latestChargePointResult,
    activeDriveResult,
    activeChargeProcessResult,
    stateResult,
    versionResult,
    carEffResult,
    lastDriveResult,
    lastChargeResult,
    healthSummary,
  ] = await Promise.all([
    pool.query(positionSql, [carId]),
    pool.query(latestChargePointSql, [carId]).catch(() => ({ rows: [] as Array<Record<string, unknown>> })),
    pool
      .query(
        `SELECT id, start_date FROM drives WHERE car_id = $1 AND end_date IS NULL ORDER BY start_date DESC LIMIT 1`,
        [carId]
      )
      .catch(() => ({ rows: [] as Array<{ id: number; start_date: Date }> })),
    pool
      .query(
        `SELECT id, start_date FROM charging_processes WHERE car_id = $1 AND end_date IS NULL ORDER BY start_date DESC LIMIT 1`,
        [carId]
      )
      .catch(() => ({ rows: [] as Array<{ id: number; start_date: Date }> })),
    pool.query(STATE_SQL, [carId]).catch(() => ({ rows: [] as { state: string | null }[] })),
    pool.query(
      `SELECT version FROM updates WHERE car_id = $1 ORDER BY start_date DESC LIMIT 1`,
      [carId]
    ).catch(() => ({ rows: [] as { version: string | null }[] })),
    pool.query(
      `SELECT ${colOrNull(carCols, null, 'efficiency', 'double precision')} FROM cars WHERE id = $1 LIMIT 1`,
      [carId]
    ).catch(() => ({ rows: [] as { efficiency: number | null }[] })),
    pool.query(
      `
        SELECT d.end_date, ${driveEndRangeExpr} AS end_rated_range_km, ${colOrNull(posCols, 'p', 'battery_level', 'integer', 'end_battery_level')}
        FROM drives d
        LEFT JOIN positions p ON p.id = d.end_position_id
        WHERE d.car_id = $1 AND d.end_date IS NOT NULL
        ORDER BY d.end_date DESC
        LIMIT 1
      `,
      [carId]
    ).catch(() => ({ rows: [] as Array<{ end_date: Date; end_rated_range_km: number | null; end_battery_level: number | null }> })),
    pool.query(
      `
        SELECT end_date, ${cpEndRangeExpr} AS end_rated_range_km, ${colOrNull(cpCols, null, 'end_battery_level', 'integer')}
        FROM charging_processes
        WHERE car_id = $1 AND end_date IS NOT NULL
        ORDER BY end_date DESC
        LIMIT 1
      `,
      [carId]
    ).catch(() => ({ rows: [] as Array<{ end_date: Date; end_rated_range_km: number | null; end_battery_level: number | null }> })),
    getBatteryHealthSummary(carId, forceRefresh).catch(() => null),
  ])

  const posRow = positionResult.rows[0] ?? null
  const chargeRow = latestChargePointResult.rows[0] ?? null
  if (!posRow && !chargeRow) return null

  const posTime = posRow?.date ? new Date(posRow.date).getTime() : 0
  const chargeTime = chargeRow?.date ? new Date(chargeRow.date as string | Date).getTime() : 0
  const useChargeTelemetry = Boolean(chargeRow && chargeTime > posTime)

  // 对齐 TeslaMate 原生状态机，同时防御异常断网/重启残留的孤儿未关闭 drives / charging_processes 记录：
  // 1. driving：最新状态非 asleep/offline，且存在近 2 分钟内 D/R/N 档位，或未结束行程的启动/最新点位在近 5 分钟内；
  // 2. charging：states 表本身为 charging，或存在未结束充电过程且 states 非 asleep/offline、最新充电点位在近 5 分钟内且功率 > 0；
  // 3. 其余状态：直接信任 states 表最新状态（online / asleep / offline / updating）。
  const latestDbState: string | null = stateResult.rows[0]?.state ?? null
  const isParkedOrInactiveState = latestDbState === 'asleep' || latestDbState === 'offline'
  const nowMs = Date.now()

  const activeDriveRow = activeDriveResult.rows[0] ?? null
  const activeDriveStartMs = activeDriveRow?.start_date
    ? new Date(activeDriveRow.start_date).getTime()
    : 0
  const rawShiftState =
    typeof posRow?.shift_state === 'string' ? posRow.shift_state.trim().toUpperCase() : ''
  const isRecentDrivingShift =
    ACTIVE_DRIVE_SHIFT_STATES.has(rawShiftState) &&
    posTime > 0 &&
    nowMs - posTime <= RECENT_SHIFT_WINDOW_MS
  const isFreshActiveDrive =
    activeDriveRow != null &&
    !isParkedOrInactiveState &&
    (isRecentDrivingShift ||
      (posTime > 0 && nowMs - posTime <= ACTIVE_OPEN_PROCESS_WINDOW_MS) ||
      (activeDriveStartMs > 0 && nowMs - activeDriveStartMs <= ACTIVE_OPEN_PROCESS_WINDOW_MS))

  const activeChargeRow = activeChargeProcessResult.rows[0] ?? null
  const activeChargeProcessId = activeChargeRow?.id ?? null
  const activeChargeStartMs = activeChargeRow?.start_date
    ? new Date(activeChargeRow.start_date).getTime()
    : 0
  const chargeRowMatchesActiveProcess =
    chargeRow != null &&
    activeChargeProcessId != null &&
    Number(chargeRow.charging_process_id) === Number(activeChargeProcessId)
  const latestChargePower = chargeRowMatchesActiveProcess
    ? numberOrNull(chargeRow.charger_power)
    : null
  const isFreshActiveCharge =
    activeChargeProcessId != null &&
    !isParkedOrInactiveState &&
    ((chargeRowMatchesActiveProcess &&
      chargeTime > 0 &&
      nowMs - chargeTime <= ACTIVE_OPEN_PROCESS_WINDOW_MS &&
      (latestChargePower == null || latestChargePower > 0)) ||
      (activeChargeStartMs > 0 && nowMs - activeChargeStartMs <= RECENT_SHIFT_WINDOW_MS))

  let state: string | null
  if (isFreshActiveDrive || isRecentDrivingShift) {
    state = 'driving'
  } else if (latestDbState === 'charging' || isFreshActiveCharge) {
    state = 'charging'
  } else {
    state = latestDbState
  }

  let chargerPowerKw: number | null = null
  if (state === 'charging') {
    if (
      chargeRow &&
      activeChargeProcessId != null &&
      Number(chargeRow.charging_process_id) === Number(activeChargeProcessId)
    ) {
      chargerPowerKw = numberOrNull(chargeRow.charger_power)
    } else {
      const activePower = await pool
        .query(
          `
            SELECT c.charger_power
            FROM charging_processes cp
            JOIN charges c ON c.charging_process_id = cp.id
            WHERE cp.car_id = $1 AND cp.end_date IS NULL
            ORDER BY c.date DESC
            LIMIT 1
          `,
          [carId]
        )
        .catch(() => ({ rows: [] as { charger_power: number | null }[] }))
      chargerPowerKw = numberOrNull(activePower.rows[0]?.charger_power)
    }
  }

  const latitude = numberOrNull(posRow?.latitude)
  const longitude = numberOrNull(posRow?.longitude)
  const place = await resolveRealtimePlace(carId, latitude, longitude, state)

  const latestDateRaw = useChargeTelemetry ? chargeRow?.date : (posRow?.date ?? chargeRow?.date)
  const latestTime = Math.max(posTime, chargeTime)
  const batteryLevel = useChargeTelemetry
    ? (numberOrNull(chargeRow?.battery_level) ?? numberOrNull(posRow?.battery_level))
    : (numberOrNull(posRow?.battery_level) ?? numberOrNull(chargeRow?.battery_level))
  const rangeKm = useChargeTelemetry
    ? (numberOrNull(chargeRow?.rated_battery_range_km) ?? numberOrNull(posRow?.rated_battery_range_km))
    : (numberOrNull(posRow?.rated_battery_range_km) ?? numberOrNull(chargeRow?.rated_battery_range_km))
  const outsideTemp = useChargeTelemetry
    ? (numberOrNull(chargeRow?.outside_temp) ?? numberOrNull(posRow?.outside_temp))
    : (numberOrNull(posRow?.outside_temp) ?? numberOrNull(chargeRow?.outside_temp))
  const efficiency = numberOrNull(carEffResult.rows[0]?.efficiency)

  // 计算当前驻车起点（最近一次 drives.end_date 与 charging_processes.end_date 中较晚者）与掉电感知
  let parkedSince: string | null = null
  let parkedMinutes: number | null = null
  let parkedDrainPct: number | null = null
  let parkedDrainKwh: number | null = null

  if (state !== 'driving' && state !== 'charging') {
    const lastDrive = lastDriveResult.rows[0]
    const lastCharge = lastChargeResult.rows[0]
    const driveTime = lastDrive?.end_date ? new Date(lastDrive.end_date).getTime() : 0
    const chargeEndTime = lastCharge?.end_date ? new Date(lastCharge.end_date).getTime() : 0
    const anchor = driveTime >= chargeEndTime ? lastDrive : lastCharge
    const anchorTime = Math.max(driveTime, chargeEndTime)

    if (anchor && anchorTime > 0) {
      parkedSince = new Date(anchorTime).toISOString()
      const refNow = Math.max(Date.now(), latestTime)
      parkedMinutes = Math.max(0, Math.round((refNow - anchorTime) / 60000))

      const startBat = numberOrNull(anchor.end_battery_level)
      const startRange = numberOrNull(anchor.end_rated_range_km)
      if (startBat != null && batteryLevel != null) {
        parkedDrainPct = Math.max(0, Math.round(startBat - batteryLevel))
      }
      if (startRange != null && rangeKm != null && efficiency != null && efficiency > 0) {
        const rawKwh = Math.max(0, (startRange - rangeKm) * efficiency)
        parkedDrainKwh = rawKwh < 0.05 ? 0 : Number(rawKwh.toFixed(1))
      } else if (parkedDrainPct === 0) {
        parkedDrainKwh = 0
      }
    }
  }

  return {
    date: latestDateRaw ? new Date(latestDateRaw as string | Date).toISOString() : null,
    batteryLevel,
    rangeKm,
    outsideTemp,
    insideTemp: numberOrNull(posRow?.inside_temp),
    isClimateOn: typeof posRow?.is_climate_on === 'boolean' ? posRow.is_climate_on : null,
    state,
    place,
    odometerKm: numberOrNull(posRow?.odometer),
    softwareVersion: versionResult.rows[0]?.version ?? null,
    chargerPowerKw,
    parkedSince,
    parkedMinutes,
    parkedDrainPct,
    parkedDrainKwh,
    batteryHealthPct: healthSummary?.healthPct ?? null,
    tires: {
      fl: numberOrNull(posRow?.tpms_pressure_fl),
      fr: numberOrNull(posRow?.tpms_pressure_fr),
      rl: numberOrNull(posRow?.tpms_pressure_rl),
      rr: numberOrNull(posRow?.tpms_pressure_rr),
    },
  }
}

export async function getCharges(carId: number, range: TimeRange): Promise<ChargesResponse> {
  if (process.env.SKIP_DB_CONNECTION === 'true') {
    return {
      records: [],
      totalKwh: 0,
      sessionCount: 0,
      totalDurationMin: 0,
      acKwh: 0,
      dcKwh: 0,
      pricedCost: 0,
      pricedEnergyKwh: 0,
      pricedCount: 0,
      avgCostPerKwh: null,
      unpricedCount: 0,
      unpricedEnergyKwh: 0,
      chartGranularity: 'day',
      chartBuckets: [],
    }
  }

  const spanDays =
    range.start && range.end
      ? (range.end.getTime() - range.start.getTime()) / (24 * 60 * 60 * 1000)
      : Infinity
  const chartGranularity: 'day' | 'month' = spanDays <= 35 ? 'day' : 'month'

  const [cpCols, chargeCols] = await Promise.all([
    getTableColumns('charging_processes'),
    getTableColumns('charges'),
  ])
  const startRangeExpr = coalesceColsExpr(cpCols, 'cp', ['start_rated_range_km', 'start_ideal_range_km'])
  const endRangeExpr = coalesceColsExpr(cpCols, 'cp', ['end_rated_range_km', 'end_ideal_range_km'])
  const powerSubquery = chargeCols.has('charger_power')
    ? `(SELECT MAX(c.charger_power) FROM charges c WHERE c.charging_process_id = cp.id)`
    : 'NULL::double precision'
  const isDcSubquery = chargeCols.has('fast_charger_present')
    ? `EXISTS (SELECT 1 FROM charges c WHERE c.charging_process_id = cp.id AND c.fast_charger_present = true)`
    : 'false'

  const listParams: unknown[] = [carId]
  let listSql = `
    SELECT
      cp.id,
      cp.start_date,
      cp.end_date,
      ${colOrNull(cpCols, 'cp', 'duration_min', 'integer')},
      ${colOrNull(cpCols, 'cp', 'start_battery_level', 'integer')},
      ${colOrNull(cpCols, 'cp', 'end_battery_level', 'integer')},
      ${colOrNull(cpCols, 'cp', 'charge_energy_added', 'double precision')},
      ${colOrNull(cpCols, 'cp', 'charge_energy_used', 'double precision')},
      ${colOrNull(cpCols, 'cp', 'cost', 'double precision')},
      ${colOrNull(cpCols, 'cp', 'outside_temp_avg', 'double precision')},
      ${startRangeExpr} AS start_rated_range_km,
      ${endRangeExpr} AS end_rated_range_km,
      ${colOrNull(cpCols, 'cp', 'geofence_id', 'integer')},
      g.name AS geofence_name,
      a.name AS address_name,
      a.display_name,
      a.road,
      a.neighbourhood,
      a.city,
      a.state,
      p.latitude,
      p.longitude,
      ${powerSubquery} AS power_kw,
      ${isDcSubquery} AS is_dc
    FROM charging_processes cp
    LEFT JOIN geofences g ON cp.geofence_id = g.id
    LEFT JOIN addresses a ON cp.address_id = a.id
    LEFT JOIN positions p ON cp.position_id = p.id
    WHERE cp.car_id = $1
  `
  listSql = appendTimeRange(listSql, listParams, range, 'cp.start_date')
  listSql += ' ORDER BY cp.start_date DESC LIMIT 2000'

  const bucketParams: unknown[] = [carId]
  let bucketFilterSql = ''
  bucketFilterSql = appendTimeRange(bucketFilterSql, bucketParams, range, 'cp.start_date')
  const bucketExpr =
    chartGranularity === 'day'
      ? `to_char((cp.start_date AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Shanghai', 'YYYY-MM-DD')`
      : `to_char((cp.start_date AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Shanghai', 'YYYY-MM')`
  const bucketSql = `
    WITH base AS (
      SELECT
        ${bucketExpr} AS bucket_key,
        COALESCE(cp.charge_energy_added, 0) AS energy_kwh,
        COALESCE(cp.duration_min, 0) AS duration_min,
        ${isDcSubquery} AS is_dc
      FROM charging_processes cp
      WHERE cp.car_id = $1${bucketFilterSql}
    )
    SELECT
      bucket_key,
      COUNT(*)::int AS session_count,
      COALESCE(SUM(duration_min), 0)::int AS total_duration_min,
      COALESCE(SUM(CASE WHEN is_dc THEN energy_kwh ELSE 0 END), 0) AS dc_kwh,
      COALESCE(SUM(CASE WHEN NOT is_dc THEN energy_kwh ELSE 0 END), 0) AS ac_kwh
    FROM base
    GROUP BY bucket_key
    ORDER BY bucket_key ASC
  `

  const [listResult, bucketResult, tariffRules, manualCosts] = await Promise.all([
    pool.query(listSql, listParams),
    pool.query(bucketSql, bucketParams),
    getTariffRules(),
    getManualChargeCosts(),
  ])

  const needTariffItems = listResult.rows
    .filter((row) => {
      const manual = manualCosts[String(row.id)]
      return manual == null && row.geofence_id != null
    })
    .map((row) => {
      const used = numberOrNull(row.charge_energy_used)
      const added = numberOrNull(row.charge_energy_added)
      return {
        id: Number(row.id),
        geofenceId: numberOrNull(row.geofence_id),
        energyKwh: used != null && used > 0 ? used : added,
        startDate: new Date(row.start_date),
      }
    })

  const tariffCosts = await computeBatchTariffCosts(needTariffItems, tariffRules)

  let pricedCostRaw = 0
  let pricedEnergyRaw = 0
  let pricedCount = 0
  let unpricedCount = 0
  let unpricedEnergyRaw = 0

  const records: ChargeRecord[] = listResult.rows.map((row) => {
    const id = Number(row.id)
    const dbCost = numberOrNull(row.cost)
    const manualCost = manualCosts[String(id)] ?? null
    const ruleCost = tariffCosts.get(id) ?? null
    const addedKwh = numberOrNull(row.charge_energy_added)

    // 诚实计价口径：
    // 1. 用户手动补录费用（manualCost != null && manualCost >= 0，且手动设为 > 0 或已显式录入）
    // 2. 命中 MateDrive 地理围栏峰谷/单价规则（ruleCost != null）
    // 3. TeslaMate charging_processes.cost IS NOT NULL AND cost > 0
    // 其余均视为未计价，不计入均价分母，不误显示为 ¥0.00
    let cost: number | null = null
    let costSource: ChargeRecord['costSource'] = null
    if (manualCost != null) {
      cost = Number(manualCost.toFixed(2))
      costSource = 'manual'
    } else if (ruleCost != null) {
      cost = Number(ruleCost.toFixed(2))
      costSource = 'geofence'
    } else if (dbCost != null && dbCost > 0) {
      cost = Number(dbCost.toFixed(2))
      costSource = 'teslamate'
    }

    const energyForStats = addedKwh != null && addedKwh > 0 ? addedKwh : 0
    if (cost != null && costSource != null) {
      pricedCount += 1
      pricedCostRaw += cost
      pricedEnergyRaw += energyForStats
    } else {
      unpricedCount += 1
      unpricedEnergyRaw += energyForStats
    }

    return {
      id,
      startDate: new Date(row.start_date).toISOString(),
      endDate: row.end_date ? new Date(row.end_date).toISOString() : null,
      durationMin: numberOrNull(row.duration_min),
      startBattery: numberOrNull(row.start_battery_level),
      endBattery: numberOrNull(row.end_battery_level),
      energyKwh: addedKwh,
      energyUsedKwh: numberOrNull(row.charge_energy_used),
      cost,
      costSource,
      powerKw: numberOrNull(row.power_kw),
      chargeType: row.is_dc ? 'DC' : 'AC',
      geofenceId: numberOrNull(row.geofence_id),
      ...chargeLocation(row),
      latitude: numberOrNull(row.latitude),
      longitude: numberOrNull(row.longitude),
      outsideTemp: numberOrNull(row.outside_temp_avg),
      startRangeKm: numberOrNull(row.start_rated_range_km),
      endRangeKm: numberOrNull(row.end_rated_range_km),
    }
  })

  let sessionCount = 0
  let totalDurationMin = 0
  let sumAcKwh = 0
  let sumDcKwh = 0

  const rawBuckets: ChargeChartBucket[] = bucketResult.rows.map((row) => {
    const key = String(row.bucket_key)
    const rawAc = Number(row.ac_kwh || 0)
    const rawDc = Number(row.dc_kwh || 0)
    const count = Number(row.session_count || 0)
    sessionCount += count
    totalDurationMin += Number(row.total_duration_min || 0)
    sumAcKwh += rawAc
    sumDcKwh += rawDc

    const acKwh = Number(rawAc.toFixed(1))
    const dcKwh = Number(rawDc.toFixed(1))
    const label =
      chartGranularity === 'day'
        ? key.slice(5).replace('-', '/')
        : `${key.slice(2, 4)}/${key.slice(5, 7)}`
    return {
      key,
      label,
      acKwh,
      dcKwh,
      totalKwh: Number((rawAc + rawDc).toFixed(1)),
      count,
    }
  })

  // 柱状图最多展示最近 14 个桶，保持移动端单屏清晰可点击
  const chartBuckets = rawBuckets.slice(-14)

  const pricedCost = Number(pricedCostRaw.toFixed(2))
  const pricedEnergyKwh = Number(pricedEnergyRaw.toFixed(1))
  const unpricedEnergyKwh = Number(unpricedEnergyRaw.toFixed(1))
  const avgCostPerKwh =
    pricedCount > 0 && pricedEnergyRaw > 0
      ? Number((pricedCostRaw / pricedEnergyRaw).toFixed(3))
      : null

  return {
    records,
    totalKwh: Number((sumAcKwh + sumDcKwh).toFixed(1)),
    sessionCount,
    totalDurationMin,
    acKwh: Number(sumAcKwh.toFixed(1)),
    dcKwh: Number(sumDcKwh.toFixed(1)),
    pricedCost,
    pricedEnergyKwh,
    pricedCount,
    avgCostPerKwh,
    unpricedCount,
    unpricedEnergyKwh,
    chartGranularity,
    chartBuckets,
  }
}

export async function getChargeById(id: number): Promise<ChargeRecord | null> {
  if (process.env.SKIP_DB_CONNECTION === 'true') return null
  const cacheKey = `charge-v3:${id}`
  const { value } = await serverCaches.detail.getOrLoad(
    cacheKey,
    CACHE_TTL.IMMUTABLE_DETAIL_MS,
    async () => {
      const [cpCols, chargeCols] = await Promise.all([
        getTableColumns('charging_processes'),
        getTableColumns('charges'),
      ])
      const startRangeExpr = coalesceColsExpr(cpCols, 'cp', ['start_rated_range_km', 'start_ideal_range_km'])
      const endRangeExpr = coalesceColsExpr(cpCols, 'cp', ['end_rated_range_km', 'end_ideal_range_km'])
      const powerSubquery = chargeCols.has('charger_power')
        ? `(SELECT MAX(c.charger_power) FROM charges c WHERE c.charging_process_id = cp.id)`
        : 'NULL::double precision'
      const isDcSubquery = chargeCols.has('fast_charger_present')
        ? `EXISTS (SELECT 1 FROM charges c WHERE c.charging_process_id = cp.id AND c.fast_charger_present = true)`
        : 'false'

      const result = await pool.query(
        `
          SELECT
            cp.id,
            cp.car_id,
            cp.start_date,
            cp.end_date,
            ${colOrNull(cpCols, 'cp', 'duration_min', 'integer')},
            ${colOrNull(cpCols, 'cp', 'start_battery_level', 'integer')},
            ${colOrNull(cpCols, 'cp', 'end_battery_level', 'integer')},
            ${colOrNull(cpCols, 'cp', 'charge_energy_added', 'double precision')},
            ${colOrNull(cpCols, 'cp', 'charge_energy_used', 'double precision')},
            ${colOrNull(cpCols, 'cp', 'cost', 'double precision')},
            ${colOrNull(cpCols, 'cp', 'outside_temp_avg', 'double precision')},
            ${startRangeExpr} AS start_rated_range_km,
            ${endRangeExpr} AS end_rated_range_km,
            ${colOrNull(cpCols, 'cp', 'geofence_id', 'integer')},
            g.name AS geofence_name,
            a.name AS address_name,
            a.display_name,
            a.road,
            a.neighbourhood,
            a.city,
            a.state,
            p.latitude,
            p.longitude,
            ${powerSubquery} AS power_kw,
            ${isDcSubquery} AS is_dc
          FROM charging_processes cp
          LEFT JOIN geofences g ON cp.geofence_id = g.id
          LEFT JOIN addresses a ON cp.address_id = a.id
          LEFT JOIN positions p ON cp.position_id = p.id
          WHERE cp.id = $1
        `,
        [id]
      )
      const row = result.rows[0]
      if (!row) return null
      const location = chargeLocation(row)
      const latitude = numberOrNull(row.latitude)
      const longitude = numberOrNull(row.longitude)
      if (latitude != null && longitude != null) {
        try {
          const { getFormattedAddress } = await import('./amap')
          const detailed = await getFormattedAddress(longitude, latitude)
          if (detailed) location.address = detailed
        } catch {
          // 高德不可用时保留 TeslaMate 里的地址
        }
      }
      const dbCost = numberOrNull(row.cost)
      return {
        id: Number(row.id),
        carId: numberOrNull(row.car_id) ?? undefined,
        startDate: new Date(row.start_date).toISOString(),
        endDate: row.end_date ? new Date(row.end_date).toISOString() : null,
        durationMin: numberOrNull(row.duration_min),
        startBattery: numberOrNull(row.start_battery_level),
        endBattery: numberOrNull(row.end_battery_level),
        energyKwh: numberOrNull(row.charge_energy_added),
        energyUsedKwh: numberOrNull(row.charge_energy_used),
        cost: dbCost,
        costSource: dbCost != null ? 'teslamate' : null,
        powerKw: numberOrNull(row.power_kw),
        chargeType: row.is_dc ? 'DC' : 'AC',
        geofenceId: numberOrNull(row.geofence_id),
        ...location,
        latitude,
        longitude,
        outsideTemp: numberOrNull(row.outside_temp_avg),
        startRangeKm: numberOrNull(row.start_rated_range_km),
        endRangeKm: numberOrNull(row.end_rated_range_km),
      } satisfies ChargeRecord
    },
    { shouldCache: (record) => Boolean((record as ChargeRecord | null)?.endDate) }
  )

  const base = value as ChargeRecord | null
  if (!base) return null

  // 费用明细按当前最新峰谷规则与手动补录动态计算（优先按电表消耗 charge_energy_used 计费）
  const billableKwh =
    base.energyUsedKwh != null && base.energyUsedKwh > 0 ? base.energyUsedKwh : base.energyKwh
  const costBreakdown = await resolveChargeCostBreakdown({
    id: base.id,
    dbCost: base.costSource === 'teslamate' ? base.cost : null,
    geofenceId: base.geofenceId,
    energyKwh: billableKwh,
    startDate: new Date(base.startDate),
  })

  return {
    ...base,
    cost: costBreakdown.total,
    costSource: costBreakdown.source,
    costBreakdown,
  }
}

const CHARGE_SAMPLES_SQL_MAX_ROWS = 1000

export async function getChargeSamples(id: number, immutable = false): Promise<ChargeSample[]> {
  if (process.env.SKIP_DB_CONNECTION === 'true') return []
  const cacheKey = `charge-samples-v2:${id}`
  const { value } = await serverCaches.detail.getOrLoad(
    cacheKey,
    CACHE_TTL.IMMUTABLE_DETAIL_MS,
    async () => {
      const chargeCols = await getTableColumns('charges')
      const batteryExpr = coalesceColsExpr(chargeCols, null, ['usable_battery_level', 'battery_level'], 'integer')
      const result = await pool.query(
        `
          WITH ordered AS (
            SELECT
              date,
              ${colOrNull(chargeCols, null, 'charger_power', 'double precision')},
              ${batteryExpr} AS battery_level,
              ROW_NUMBER() OVER (ORDER BY date ASC) AS rn,
              COUNT(*) OVER () AS total_rows
            FROM charges
            WHERE charging_process_id = $1
          )
          SELECT
            date,
            charger_power,
            battery_level
          FROM ordered
          WHERE total_rows <= $2
             OR rn = 1
             OR rn = total_rows
             OR ((rn - 1) % GREATEST(1, CEIL((total_rows - 1)::numeric / ($2 - 1))::bigint)) = 0
          ORDER BY rn ASC
        `,
        [id, CHARGE_SAMPLES_SQL_MAX_ROWS]
      )
      const samples: ChargeSample[] = result.rows.map((row) => ({
        time: new Date(row.date).toISOString(),
        powerKw: numberOrNull(row.charger_power),
        battery: numberOrNull(row.battery_level),
      }))
      return thinSamples(samples, 360)
    },
    { shouldCache: (samples) => immutable && Array.isArray(samples) && samples.length > 0 }
  )
  return value as ChargeSample[]
}

function thinSamples(samples: ChargeSample[], max: number): ChargeSample[] {
  if (samples.length <= max) return samples
  const picked: ChargeSample[] = []
  const step = (samples.length - 1) / (max - 1)
  for (let index = 0; index < max; index += 1) {
    picked.push(samples[Math.round(index * step)])
  }
  return picked
}
