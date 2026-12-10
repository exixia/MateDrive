import { pool } from './database'
import { TimeRange, appendTimeRange } from './periods'

export interface VehicleStatus {
  date: string | null
  batteryLevel: number | null
  rangeKm: number | null
  outsideTemp: number | null
  insideTemp: number | null
  state: string | null
  place: string | null
  odometerKm: number | null
  softwareVersion: string | null
  tires: {
    fl: number | null
    fr: number | null
    rl: number | null
    rr: number | null
  }
}

export interface PeriodStats {
  distanceKm: number
  tripCount: number
  usedKm: number
  chargeKwh: number
}

export interface ChargeSample {
  time: string
  powerKw: number | null
  battery: number | null
}

export interface ChargeRecord {
  id: number
  startDate: string
  endDate: string | null
  durationMin: number | null
  startBattery: number | null
  endBattery: number | null
  energyKwh: number | null
  energyUsedKwh: number | null
  cost: number | null
  powerKw: number | null
  place: string | null
  address: string | null
  outsideTemp: number | null
  startRangeKm: number | null
  endRangeKm: number | null
}

const STATE_SQL = `
  SELECT state
  FROM states
  WHERE car_id = $1 AND end_date IS NULL
  ORDER BY start_date DESC
  LIMIT 1
`

const POSITION_SQL = `
  SELECT
    date,
    battery_level,
    rated_battery_range_km,
    outside_temp,
    inside_temp,
    latitude,
    longitude,
    odometer,
    tpms_pressure_fl,
    tpms_pressure_fr,
    tpms_pressure_rl,
    tpms_pressure_rr
  FROM positions
  WHERE car_id = $1
    AND ideal_battery_range_km IS NOT NULL
  ORDER BY date DESC
  LIMIT 1
`

const POSITION_SQL_WITHOUT_TIRES = `
  SELECT
    date,
    battery_level,
    rated_battery_range_km,
    outside_temp,
    inside_temp,
    latitude,
    longitude,
    odometer
  FROM positions
  WHERE car_id = $1
    AND ideal_battery_range_km IS NOT NULL
  ORDER BY date DESC
  LIMIT 1
`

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
      WHERE 6371000 * 2 * asin(sqrt(
        power(sin(radians(latitude - $1) / 2), 2) +
        cos(radians($1)) * cos(radians(latitude)) * power(sin(radians(longitude - $2) / 2), 2)
      )) <= radius
      ORDER BY 6371000 * 2 * asin(sqrt(
        power(sin(radians(latitude - $1) / 2), 2) +
        cos(radians($1)) * cos(radians(latitude)) * power(sin(radians(longitude - $2) / 2), 2)
      ))
      LIMIT 1
    `,
    [latitude, longitude]
  )
  return result.rows[0]?.name ?? null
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

export async function getVehicleStatus(carId: number): Promise<VehicleStatus | null> {
  if (process.env.SKIP_DB_CONNECTION === 'true') return null
  let position
  try {
    position = await pool.query(POSITION_SQL, [carId])
  } catch (error: any) {
    if (error?.code !== '42703') throw error
    position = await pool.query(POSITION_SQL_WITHOUT_TIRES, [carId])
  }
  const row = position.rows[0]
  if (!row) return null

  const [stateResult, versionResult] = await Promise.all([
    pool.query(STATE_SQL, [carId]),
    pool.query(
      `SELECT version FROM updates WHERE car_id = $1 ORDER BY start_date DESC LIMIT 1`,
      [carId]
    ).catch(() => ({ rows: [] as { version: string | null }[] })),
  ])
  const latitude = numberOrNull(row.latitude)
  const longitude = numberOrNull(row.longitude)
  let place: string | null = null
  if (latitude != null && longitude != null) {
    place = await nearestPlace(latitude, longitude)
  }
  if (!place) place = await lastDrivePlace(carId)

  return {
    date: row.date ? new Date(row.date).toISOString() : null,
    batteryLevel: numberOrNull(row.battery_level),
    rangeKm: numberOrNull(row.rated_battery_range_km),
    outsideTemp: numberOrNull(row.outside_temp),
    insideTemp: numberOrNull(row.inside_temp),
    state: stateResult.rows[0]?.state ?? null,
    place,
    odometerKm: numberOrNull(row.odometer),
    softwareVersion: versionResult.rows[0]?.version ?? null,
    tires: {
      fl: numberOrNull(row.tpms_pressure_fl),
      fr: numberOrNull(row.tpms_pressure_fr),
      rl: numberOrNull(row.tpms_pressure_rl),
      rr: numberOrNull(row.tpms_pressure_rr),
    },
  }
}

export async function getPeriodStats(carId: number, range: TimeRange): Promise<PeriodStats> {
  const driveParams: unknown[] = [carId]
  let driveSql = `
    SELECT
      COALESCE(SUM(distance), 0) AS distance_km,
      COUNT(*)::int AS trip_count,
      COALESCE(SUM(
        CASE
          WHEN start_rated_range_km IS NOT NULL AND end_rated_range_km IS NOT NULL
          THEN start_rated_range_km - end_rated_range_km
          ELSE 0
        END
      ), 0) AS used_km
    FROM drives d
    WHERE d.car_id = $1 AND d.end_date IS NOT NULL
  `
  driveSql = appendTimeRange(driveSql, driveParams, range, 'd.start_date')

  const chargeParams: unknown[] = [carId]
  let chargeSql = `
    SELECT COALESCE(SUM(charge_energy_added), 0) AS charge_kwh
    FROM charging_processes cp
    WHERE cp.car_id = $1
  `
  chargeSql = appendTimeRange(chargeSql, chargeParams, range, 'cp.start_date')

  const [drives, charges] = await Promise.all([
    pool.query(driveSql, driveParams),
    pool.query(chargeSql, chargeParams),
  ])

  return {
    distanceKm: Number(drives.rows[0]?.distance_km || 0),
    tripCount: Number(drives.rows[0]?.trip_count || 0),
    usedKm: Number(drives.rows[0]?.used_km || 0),
    chargeKwh: Number(charges.rows[0]?.charge_kwh || 0),
  }
}

export async function getCharges(carId: number, range: TimeRange): Promise<{ records: ChargeRecord[]; totalKwh: number }> {
  const params: unknown[] = [carId]
  let sql = `
    SELECT
      cp.id,
      cp.start_date,
      cp.end_date,
      cp.duration_min,
      cp.start_battery_level,
      cp.end_battery_level,
      cp.charge_energy_added,
      cp.charge_energy_used,
      cp.cost,
      cp.outside_temp_avg,
      cp.start_rated_range_km,
      cp.end_rated_range_km,
      g.name AS geofence_name,
      a.name AS address_name,
      a.display_name,
      a.road,
      a.neighbourhood,
      a.city,
      a.state,
      (
        SELECT MAX(c.charger_power)
        FROM charges c
        WHERE c.charging_process_id = cp.id
      ) AS power_kw
    FROM charging_processes cp
    LEFT JOIN geofences g ON cp.geofence_id = g.id
    LEFT JOIN addresses a ON cp.address_id = a.id
    WHERE cp.car_id = $1
  `
  sql = appendTimeRange(sql, params, range, 'cp.start_date')
  sql += ' ORDER BY cp.start_date DESC LIMIT 200'

  const result = await pool.query(sql, params)
  const records: ChargeRecord[] = result.rows.map((row) => ({
    id: Number(row.id),
    startDate: new Date(row.start_date).toISOString(),
    endDate: row.end_date ? new Date(row.end_date).toISOString() : null,
    durationMin: numberOrNull(row.duration_min),
    startBattery: numberOrNull(row.start_battery_level),
    endBattery: numberOrNull(row.end_battery_level),
    energyKwh: numberOrNull(row.charge_energy_added),
    energyUsedKwh: numberOrNull(row.charge_energy_used),
    cost: numberOrNull(row.cost),
    powerKw: numberOrNull(row.power_kw),
    ...chargeLocation(row),
    outsideTemp: numberOrNull(row.outside_temp_avg),
    startRangeKm: numberOrNull(row.start_rated_range_km),
    endRangeKm: numberOrNull(row.end_rated_range_km),
  }))
  const totalKwh = records.reduce((sum, record) => sum + (record.energyKwh || 0), 0)
  return { records, totalKwh }
}

export async function getChargeById(id: number): Promise<ChargeRecord | null> {
  if (process.env.SKIP_DB_CONNECTION === 'true') return null
  const result = await pool.query(
    `
      SELECT
        cp.id,
        cp.car_id,
        cp.start_date,
        cp.end_date,
        cp.duration_min,
        cp.start_battery_level,
        cp.end_battery_level,
        cp.charge_energy_added,
        cp.charge_energy_used,
        cp.cost,
        cp.outside_temp_avg,
        cp.start_rated_range_km,
        cp.end_rated_range_km,
        g.name AS geofence_name,
        a.name AS address_name,
        a.display_name,
        a.road,
        a.neighbourhood,
        a.city,
        a.state,
        p.latitude,
        p.longitude,
        (
          SELECT MAX(c.charger_power)
          FROM charges c
          WHERE c.charging_process_id = cp.id
        ) AS power_kw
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
  return {
    id: Number(row.id),
    startDate: new Date(row.start_date).toISOString(),
    endDate: row.end_date ? new Date(row.end_date).toISOString() : null,
    durationMin: numberOrNull(row.duration_min),
    startBattery: numberOrNull(row.start_battery_level),
    endBattery: numberOrNull(row.end_battery_level),
    energyKwh: numberOrNull(row.charge_energy_added),
    energyUsedKwh: numberOrNull(row.charge_energy_used),
    cost: numberOrNull(row.cost),
    powerKw: numberOrNull(row.power_kw),
    ...location,
    outsideTemp: numberOrNull(row.outside_temp_avg),
    startRangeKm: numberOrNull(row.start_rated_range_km),
    endRangeKm: numberOrNull(row.end_rated_range_km),
  }
}

export async function getChargeSamples(id: number): Promise<ChargeSample[]> {
  if (process.env.SKIP_DB_CONNECTION === 'true') return []
  const result = await pool.query(
    `
      SELECT date, charger_power, battery_level
      FROM charges
      WHERE charging_process_id = $1
      ORDER BY date
    `,
    [id]
  )
  const samples: ChargeSample[] = result.rows.map((row) => ({
    time: new Date(row.date).toISOString(),
    powerKw: numberOrNull(row.charger_power),
    battery: numberOrNull(row.battery_level),
  }))
  return thinSamples(samples, 360)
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
