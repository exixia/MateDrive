import { pool } from './database'
import { getJsonSetting, setJsonSetting } from './settings'

export interface TariffSegment {
  id: string
  label: string
  start: string // HH:MM
  end: string   // HH:MM (支持 24:00 及跨午夜如 22:00 - 08:00)
  price: number // 元/kWh
}

export type TariffRulesMap = Record<string, TariffSegment[]>
export type ManualChargeCostsMap = Record<string, number>

export interface TariffCostLine {
  label: string
  range: string
  kwh: number
  price: number
  subtotal: number
}

export interface ChargeCostBreakdown {
  hasCost: boolean
  source: 'teslamate' | 'manual' | 'geofence' | null
  total: number | null
  lines: TariffCostLine[]
}

const SHANGHAI_OFFSET_MS = 8 * 60 * 60 * 1000
const TIME_RE = /^(?:([01]\d|2[0-3]):([0-5]\d)|24:00)$/

export function parseClockMinutes(clock: string): number | null {
  if (!TIME_RE.test(clock)) return null
  if (clock === '24:00') return 1440
  const [h, m] = clock.split(':').map(Number)
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null
  return h * 60 + m
}

function hasSegmentOverlap(segments: TariffSegment[]): boolean {
  if (segments.length <= 1) return false
  const covered = new Uint8Array(1440)
  for (const seg of segments) {
    const start = parseClockMinutes(seg.start)
    const end = parseClockMinutes(seg.end)
    if (start == null || end == null) continue
    if (start === end) {
      for (let m = 0; m < 1440; m++) {
        if (covered[m]) return true
        covered[m] = 1
      }
    } else if (start < end) {
      for (let m = start; m < end; m++) {
        if (covered[m]) return true
        covered[m] = 1
      }
    } else {
      for (let m = start; m < 1440; m++) {
        if (covered[m]) return true
        covered[m] = 1
      }
      for (let m = 0; m < end; m++) {
        if (covered[m]) return true
        covered[m] = 1
      }
    }
  }
  return false
}

export function validateTariffRules(input: unknown): { rules: TariffRulesMap; error?: string } {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { rules: {}, error: '电价规则格式无效' }
  }
  const result: TariffRulesMap = {}
  for (const [geoId, rawList] of Object.entries(input as Record<string, unknown>)) {
    if (!/^\d+$/.test(geoId) || !Array.isArray(rawList)) {
      return { rules: {}, error: '地理围栏规则格式无效' }
    }
    const segments: TariffSegment[] = []
    for (let i = 0; i < rawList.length; i++) {
      const item = rawList[i]
      if (!item || typeof item !== 'object') {
        return { rules: {}, error: `第 ${i + 1} 条时段配置无效` }
      }
      const row = item as Record<string, unknown>
      const start = typeof row.start === 'string' ? row.start.trim() : ''
      const end = typeof row.end === 'string' ? row.end.trim() : ''
      const price = Number(row.price)
      if (parseClockMinutes(start) == null || parseClockMinutes(end) == null) {
        return { rules: {}, error: `时段「${String(row.label || i + 1)}」的起止时间格式应为 HH:MM（00:00–24:00）` }
      }
      if (!Number.isFinite(price) || price < 0 || price > 100) {
        return { rules: {}, error: `时段「${String(row.label || i + 1)}」的单价应在 0–100 元/度之间` }
      }
      const label = typeof row.label === 'string' && row.label.trim() ? row.label.trim().slice(0, 12) : '时段'
      const id = typeof row.id === 'string' && row.id.trim() ? row.id.trim().slice(0, 32) : `r-${segments.length + 1}`
      segments.push({ id, label, start, end, price: Number(price.toFixed(4)) })
    }
    if (hasSegmentOverlap(segments)) {
      return { rules: {}, error: '同一充电地点的电价时段存在重叠，请调整起止时间' }
    }
    if (segments.length > 0) {
      result[geoId] = segments
    }
  }
  return { rules: result }
}

export function sanitizeTariffRules(input: unknown): TariffRulesMap {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return {}
  const result: TariffRulesMap = {}
  for (const [geoId, rawList] of Object.entries(input as Record<string, unknown>)) {
    if (!/^\d+$/.test(geoId) || !Array.isArray(rawList)) continue
    const segments: TariffSegment[] = []
    for (const item of rawList) {
      if (!item || typeof item !== 'object') continue
      const row = item as Record<string, unknown>
      const start = typeof row.start === 'string' ? row.start.trim() : ''
      const end = typeof row.end === 'string' ? row.end.trim() : ''
      const price = Number(row.price)
      if (parseClockMinutes(start) == null || parseClockMinutes(end) == null) continue
      if (!Number.isFinite(price) || price < 0 || price > 100) continue
      const label = typeof row.label === 'string' && row.label.trim() ? row.label.trim().slice(0, 12) : '时段'
      const id = typeof row.id === 'string' && row.id.trim() ? row.id.trim().slice(0, 32) : `r-${segments.length + 1}`
      segments.push({ id, label, start, end, price: Number(price.toFixed(4)) })
    }
    if (segments.length > 0) {
      result[geoId] = segments
    }
  }
  return result
}

export async function getTariffRules(): Promise<TariffRulesMap> {
  const raw = await getJsonSetting<TariffRulesMap>('tariff_rules', {})
  return sanitizeTariffRules(raw)
}

export async function saveTariffRules(rules: TariffRulesMap): Promise<void> {
  await setJsonSetting('tariff_rules', sanitizeTariffRules(rules))
}

export async function getManualChargeCosts(): Promise<ManualChargeCostsMap> {
  const raw = await getJsonSetting<Record<string, unknown>>('manual_charge_costs', {})
  const clean: ManualChargeCostsMap = {}
  if (raw && typeof raw === 'object') {
    for (const [id, val] of Object.entries(raw)) {
      const num = Number(val)
      if (/^\d+$/.test(id) && Number.isFinite(num) && num >= 0) {
        clean[id] = Number(num.toFixed(2))
      }
    }
  }
  return clean
}

export async function setManualChargeCost(chargeId: number, cost: number | null): Promise<void> {
  const current = await getManualChargeCosts()
  if (cost == null) {
    delete current[String(chargeId)]
  } else {
    current[String(chargeId)] = Number(cost.toFixed(2))
  }
  await setJsonSetting('manual_charge_costs', current)
}

function shanghaiMinutesOfDay(date: Date): number {
  const shifted = new Date(date.getTime() + SHANGHAI_OFFSET_MS)
  return shifted.getUTCHours() * 60 + shifted.getUTCMinutes()
}

function matchSegment(minuteOfDay: number, segments: TariffSegment[]): TariffSegment | null {
  for (const seg of segments) {
    const start = parseClockMinutes(seg.start)
    const end = parseClockMinutes(seg.end)
    if (start == null || end == null) continue
    if (start === end) return seg // 全天覆盖（如 00:00 - 00:00）
    if (start < end) {
      if (minuteOfDay >= start && minuteOfDay < end) return seg
    } else {
      // 跨午夜时段（如 22:00 - 08:00）
      if (minuteOfDay >= start || minuteOfDay < end) return seg
    }
  }
  return segments[0] ?? null
}

interface EnergySampleRow {
  date: Date
  charge_energy_added: number | string | null
}

/**
 * 按 charges 表逐条采样增量电量与上海时区所属时段电价，精确切分峰/平/谷电费明细
 */
export function computeTariffFromSamples(
  samples: EnergySampleRow[],
  segments: TariffSegment[],
  fallbackTotalKwh: number | null,
  fallbackDate?: Date | null
): ChargeCostBreakdown {
  if (segments.length === 0) {
    return { hasCost: false, source: null, total: null, lines: [] }
  }

  const bucketKwh = new Map<string, { seg: TariffSegment; kwh: number }>()
  let prevEnergy: number | null = null
  let trackedKwh = 0

  for (const row of samples) {
    const energy = row.charge_energy_added != null ? Number(row.charge_energy_added) : null
    if (energy == null || !Number.isFinite(energy)) continue
    if (prevEnergy == null) {
      prevEnergy = energy
      // 如果首个采样点已经带有起始充入量（少量情况），保留作为起点
      continue
    }
    const delta = Math.max(0, energy - prevEnergy)
    prevEnergy = Math.max(prevEnergy, energy)
    if (delta <= 0) continue

    const minute = shanghaiMinutesOfDay(new Date(row.date))
    const matched = matchSegment(minute, segments)
    if (!matched) continue
    const key = `${matched.id}|${matched.label}|${matched.start}|${matched.end}|${matched.price}`
    const existing = bucketKwh.get(key)
    if (existing) {
      existing.kwh += delta
    } else {
      bucketKwh.set(key, { seg: matched, kwh: delta })
    }
    trackedKwh += delta
  }

  // 若 charges 采样不足（如极短充电仅 1 条采样），用总充入电量归入开始时间所属时段
  if (trackedKwh <= 0 && fallbackTotalKwh != null && fallbackTotalKwh > 0 && fallbackDate) {
    const matched = matchSegment(shanghaiMinutesOfDay(fallbackDate), segments)
    if (matched) {
      const key = `${matched.id}|${matched.label}|${matched.start}|${matched.end}|${matched.price}`
      bucketKwh.set(key, { seg: matched, kwh: fallbackTotalKwh })
      trackedKwh = fallbackTotalKwh
    }
  }

  if (trackedKwh <= 0 || bucketKwh.size === 0) {
    return { hasCost: false, source: null, total: null, lines: [] }
  }

  // 若有总表电量且采样累计略有微差（首尾采样截断），按比例平滑对齐到实际充入电量
  const scale =
    fallbackTotalKwh != null && fallbackTotalKwh > 0 && Math.abs(trackedKwh - fallbackTotalKwh) / fallbackTotalKwh > 0.01
      ? fallbackTotalKwh / trackedKwh
      : 1

  const lines: TariffCostLine[] = []
  let total = 0
  for (const { seg, kwh } of Array.from(bucketKwh.values())) {
    const scaledKwh = Number((kwh * scale).toFixed(2))
    if (scaledKwh <= 0) continue
    const subtotal = Number((scaledKwh * seg.price).toFixed(2))
    total += subtotal
    lines.push({
      label: seg.label,
      range: `${seg.start}–${seg.end}`,
      kwh: scaledKwh,
      price: seg.price,
      subtotal,
    })
  }

  if (lines.length === 0) {
    return { hasCost: false, source: null, total: null, lines: [] }
  }

  return {
    hasCost: true,
    source: 'geofence',
    total: Number(total.toFixed(2)),
    lines,
  }
}

const TARIFF_SINGLE_SQL_MAX_ROWS = 1000
const TARIFF_BATCH_SQL_MAX_ROWS_PER_CHARGE = 360

function isFlatFullDayRule(segments: TariffSegment[]): boolean {
  if (segments.length !== 1) return false
  const seg = segments[0]
  const start = parseClockMinutes(seg.start)
  const end = parseClockMinutes(seg.end)
  if (start == null || end == null) return false
  return start === end || (start === 0 && end === 1440)
}

/**
 * 批量为多个命中地理围栏规则且无单次手动补录的充电记录计算峰谷电费（单条 SQL + SQL 层等步长降采样，避免大跨度拉爆内存）
 */
export async function computeBatchTariffCosts(
  items: Array<{
    id: number
    geofenceId: number | null
    energyKwh: number | null
    startDate: Date
  }>,
  rules: TariffRulesMap
): Promise<Map<number, number>> {
  const result = new Map<number, number>()
  const targets = items.filter(
    (item) => item.geofenceId != null && (rules[String(item.geofenceId)]?.length ?? 0) > 0
  )
  if (targets.length === 0 || process.env.SKIP_DB_CONNECTION === 'true') return result

  // 单一全天固定单价直接按总电量计算，免去扫 charges 明细表
  const touTargets: typeof targets = []
  for (const item of targets) {
    const segs = rules[String(item.geofenceId)] || []
    if (isFlatFullDayRule(segs) && item.energyKwh != null && item.energyKwh > 0) {
      const breakdown = computeTariffFromSamples([], segs, item.energyKwh, item.startDate)
      if (breakdown.hasCost && breakdown.total != null) {
        result.set(item.id, breakdown.total)
      }
    } else {
      touTargets.push(item)
    }
  }

  if (touTargets.length === 0) return result

  const ids = touTargets.map((item) => item.id)
  const queryResult = await pool.query(
    `
      WITH ordered AS (
        SELECT
          charging_process_id,
          date,
          charge_energy_added,
          ROW_NUMBER() OVER (PARTITION BY charging_process_id ORDER BY date ASC) AS rn,
          COUNT(*) OVER (PARTITION BY charging_process_id) AS total_rows
        FROM charges
        WHERE charging_process_id = ANY($1::int[])
      )
      SELECT charging_process_id, date, charge_energy_added
      FROM ordered
      WHERE total_rows <= $2
         OR rn = 1
         OR rn = total_rows
         OR ((rn - 1) % GREATEST(1, CEIL((total_rows - 1)::numeric / ($2 - 1))::bigint)) = 0
      ORDER BY charging_process_id ASC, rn ASC
    `,
    [ids, TARIFF_BATCH_SQL_MAX_ROWS_PER_CHARGE]
  )

  const grouped = new Map<number, EnergySampleRow[]>()
  for (const row of queryResult.rows) {
    const pid = Number(row.charging_process_id)
    const list = grouped.get(pid)
    const sample = { date: new Date(row.date), charge_energy_added: row.charge_energy_added }
    if (list) list.push(sample)
    else grouped.set(pid, [sample])
  }

  for (const item of touTargets) {
    const segs = rules[String(item.geofenceId)] || []
    const samples = grouped.get(item.id) || []
    const breakdown = computeTariffFromSamples(samples, segs, item.energyKwh, item.startDate)
    if (breakdown.hasCost && breakdown.total != null) {
      result.set(item.id, breakdown.total)
    }
  }
  return result
}

/**
 * 费用解析优先级：单次手动补录 > MateDrive 地理围栏峰谷规则 > TeslaMate 原库 cost
 * 原因：TeslaMate 原库仅支持单围栏固定均价，用户专门配置了更精细的峰谷规则时应覆盖原库均价并展示逐段明细。
 */
export async function resolveChargeCostBreakdown(params: {
  id: number
  dbCost: number | null
  geofenceId: number | null
  energyKwh: number | null
  startDate: Date
}): Promise<ChargeCostBreakdown> {
  const [manualCosts, rules] = await Promise.all([getManualChargeCosts(), getTariffRules()])
  const manual = manualCosts[String(params.id)]
  if (manual != null) {
    return {
      hasCost: true,
      source: 'manual',
      total: Number(manual.toFixed(2)),
      lines: [],
    }
  }

  const segs = params.geofenceId != null ? rules[String(params.geofenceId)] : undefined
  if (segs && segs.length > 0 && process.env.SKIP_DB_CONNECTION !== 'true') {
    if (isFlatFullDayRule(segs) && params.energyKwh != null && params.energyKwh > 0) {
      const breakdown = computeTariffFromSamples([], segs, params.energyKwh, params.startDate)
      if (breakdown.hasCost) {
        return breakdown
      }
    }
    const sampleRes = await pool.query(
      `
        WITH ordered AS (
          SELECT
            date,
            charge_energy_added,
            ROW_NUMBER() OVER (ORDER BY date ASC) AS rn,
            COUNT(*) OVER () AS total_rows
          FROM charges
          WHERE charging_process_id = $1
        )
        SELECT date, charge_energy_added
        FROM ordered
        WHERE total_rows <= $2
           OR rn = 1
           OR rn = total_rows
           OR ((rn - 1) % GREATEST(1, CEIL((total_rows - 1)::numeric / ($2 - 1))::bigint)) = 0
        ORDER BY rn ASC
      `,
      [params.id, TARIFF_SINGLE_SQL_MAX_ROWS]
    )
    const samples: EnergySampleRow[] = sampleRes.rows.map((row) => ({
      date: new Date(row.date),
      charge_energy_added: row.charge_energy_added,
    }))
    const breakdown = computeTariffFromSamples(samples, segs, params.energyKwh, params.startDate)
    if (breakdown.hasCost) {
      return breakdown
    }
  }

  if (params.dbCost != null && params.dbCost > 0) {
    return {
      hasCost: true,
      source: 'teslamate',
      total: Number(params.dbCost.toFixed(2)),
      lines: [],
    }
  }

  return { hasCost: false, source: null, total: null, lines: [] }
}
