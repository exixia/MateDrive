'use client'

import { useEffect, useState } from 'react'

export type GlobalDatePreset =
  | 'today'
  | 'yesterday'
  | '7d'
  | 'month'
  | 'lastMonth'
  | '3m'
  | 'year'
  | 'all'
  | 'custom'

export interface GlobalDateState {
  preset: GlobalDatePreset
  from: string
  to: string
}

export const GLOBAL_DATE_OPTIONS: Array<{ key: Exclude<GlobalDatePreset, 'custom'>; label: string }> = [
  { key: 'today', label: '今日' },
  { key: 'yesterday', label: '昨日' },
  { key: '7d', label: '近7日' },
  { key: 'month', label: '本月' },
  { key: 'lastMonth', label: '上月' },
  { key: '3m', label: '近3个月' },
  { key: 'year', label: '今年' },
  { key: 'all', label: '全部' },
]

const EVENT_NAME = 'matedrive-date-range-change'

export function getDefaultCustomBounds() {
  const now = new Date()
  const shanghaiNow = new Date(now.getTime() + 8 * 60 * 60 * 1000)
  const end = shanghaiNow.toISOString().slice(0, 10)
  const startDate = new Date(shanghaiNow.getTime() - 29 * 24 * 60 * 60 * 1000)
  const start = startDate.toISOString().slice(0, 10)
  return { from: start, to: end }
}

let sharedDateState: GlobalDateState = {
  preset: 'month',
  from: '',
  to: '',
}

export function formatGlobalDateLabel(state: GlobalDateState): string {
  if (state.preset === 'custom' && state.from && state.to) {
    const s = state.from.slice(5).replace('-', '.')
    const e = state.to.slice(5).replace('-', '.')
    return `${s}-${e}`
  }
  const found = GLOBAL_DATE_OPTIONS.find((item) => item.key === state.preset)
  return found ? found.label : '本月'
}

export function useGlobalDateRange() {
  const [dateState, setDateState] = useState<GlobalDateState>(sharedDateState)

  useEffect(() => {
    const onChange = (event: Event) => {
      const next = (event as CustomEvent<GlobalDateState>).detail
      if (next) setDateState(next)
    }
    window.addEventListener(EVENT_NAME, onChange)
    return () => window.removeEventListener(EVENT_NAME, onChange)
  }, [])

  const updateDateRange = (next: Partial<GlobalDateState>) => {
    const merged: GlobalDateState = {
      ...sharedDateState,
      ...next,
    }
    sharedDateState = merged
    setDateState(merged)
    window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: merged }))
  }

  return {
    ...dateState,
    label: formatGlobalDateLabel(dateState),
    setPreset: (preset: GlobalDatePreset) => updateDateRange({ preset }),
    setCustomRange: (from: string, to: string) =>
      updateDateRange({ preset: 'custom', from, to }),
    updateDateRange,
  }
}
