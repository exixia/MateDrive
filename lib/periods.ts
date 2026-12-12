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
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const [year, month, day] = value.split('-').map(Number)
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

export function resolveHomeRange(preset: string, from?: string | null, to?: string | null): TimeRange {
  const now = new Date()
  const { year, month, day } = parts(now)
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
  if (preset === 'custom') {
    const startDay = parseDay(from)
    const endDay = parseDay(to)
    if (!startDay || !endDay) return { start: null, end: null }
    return {
      start: startOfDay(startDay.year, startDay.month, startDay.day),
      end: startOfDay(endDay.year, endDay.month, endDay.day + 1),
    }
  }
  return { start: startOfDay(year, month, day), end: now }
}

export function resolveFootprintRange(preset: string, from?: string | null, to?: string | null): TimeRange {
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
