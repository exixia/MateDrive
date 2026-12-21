const SHANGHAI_OFFSET_MS = 8 * 60 * 60 * 1000

export type HomePreset = 'today' | 'yesterday' | '7d' | 'month' | 'lastMonth' | 'all' | 'custom'
export type ChargePreset = 'month' | '3m' | 'year' | 'all'
export type FootprintPreset = HomePreset | 'year' | '30d' | '3m'

export interface TimeRange {
  start: Date | null
  end: Date | null
}

function parts(date = new Date()) {
  const shifted = new Date(date.getTime() + SHANGHAI_OFFSET_MS)
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth(),
    day: shifted.getUTCDate(),
  }
}

function startOfDay(year: number, month: number, day: number) {
  return new Date(Date.UTC(year, month, day) - SHANGHAI_OFFSET_MS)
}

function parseDay(value: string | null | undefined): { year: number; month: number; day: number } | null {
  if (!value) return null
  const trimmed = value.trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null
  const [year, month, day] = trimmed.split('-').map(Number)
  if (!year || !month || !day || month < 1 || month > 12 || day < 1 || day > 31) return null
  // 校验真实日历日期，防止 2025-02-31 静默溢出
  const probe = new Date(Date.UTC(year, month - 1, day))
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return null
  }
  return { year, month: month - 1, day }
}

/**
 * 解析日期/时间边界：
 * - YYYY-MM-DD：按本地自然日整天（start=当天 00:00:00，end=次日 00:00:00 排他上界，覆盖 to 当天全天）
 * - ISO 8601 时间戳（支持带时区 Z / +08:00 或无时区默认东八区）：start=精确时刻，end=+1ms 实现闭区间语义
 */
export function parseRangeBound(value: string | null | undefined, edge: 'start' | 'end'): Date | null {
  if (!value) return null
  const trimmed = value.trim()
  if (!trimmed) return null

  const day = parseDay(trimmed)
  if (day) {
    return edge === 'start'
      ? startOfDay(day.year, day.month, day.day)
      : startOfDay(day.year, day.month, day.day + 1)
  }

  // 支持 ISO 8601 时间戳（如 2026-12-01T08:00:00Z / 2026-12-01T08:00:00+08:00 / 2026-12-01 08:00:00）
  const isoCandidate = trimmed.includes(' ') && !trimmed.includes('T')
    ? trimmed.replace(' ', 'T')
    : trimmed
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:?\d{2})?$/i.test(isoCandidate)) {
    return null
  }
  const hasOffset = /(Z|[+-]\d{2}:?\d{2})$/i.test(isoCandidate)
  const parsed = new Date(hasOffset ? isoCandidate : `${isoCandidate}+08:00`)
  if (Number.isNaN(parsed.getTime())) return null
  return edge === 'end' ? new Date(parsed.getTime() + 1) : parsed
}

export function hasExplicitDateBounds(from?: string | null, to?: string | null): boolean {
  return Boolean(from?.trim() || to?.trim())
}

export function resolveHomeRange(preset: string, from?: string | null, to?: string | null): TimeRange {
  const now = new Date()
  const { year, month, day } = parts(now)

  // 只要显式传入 from 或 to，即按自定义区间过滤（无需强行搭配 preset=custom，兼容单边过滤与 ISO 时间）
  if (hasExplicitDateBounds(from, to) || preset === 'custom') {
    const start = parseRangeBound(from, 'start')
    const end = parseRangeBound(to, 'end')
    return { start, end }
  }

  if (preset === 'all') return { start: null, end: null }
  if (preset === 'yesterday') {
    return { start: startOfDay(year, month, day - 1), end: startOfDay(year, month, day) }
  }
  if (preset === '7d') return { start: startOfDay(year, month, day - 6), end: now }
  if (preset === '30d') return { start: startOfDay(year, month, day - 29), end: now }
  if (preset === '3m') return { start: startOfDay(year, month, day - 89), end: now }
  if (preset === 'year') return { start: startOfDay(year, 0, 1), end: now }
  if (preset === 'month') return { start: startOfDay(year, month, 1), end: now }
  if (preset === 'lastMonth') {
    return { start: startOfDay(year, month - 1, 1), end: startOfDay(year, month, 1) }
  }
  return { start: startOfDay(year, month, day), end: now }
}

export function resolveFootprintRange(preset: string, from?: string | null, to?: string | null): TimeRange {
  if (hasExplicitDateBounds(from, to)) {
    return resolveHomeRange('custom', from, to)
  }
  const now = new Date()
  const { year, month, day } = parts(now)
  if (preset === 'year') return { start: startOfDay(year, 0, 1), end: now }
  if (preset === '30d') return { start: startOfDay(year, month, day - 29), end: now }
  return resolveHomeRange(preset, from, to)
}

export function appendTimeRange(query: string, params: unknown[], range: TimeRange, column: string) {
  let next = query
  if (range.start) {
    params.push(range.start)
    next += ` AND ${column} >= $${params.length}`
  }
  if (range.end) {
    params.push(range.end)
    next += ` AND ${column} < $${params.length}`
  }
  return next
}
