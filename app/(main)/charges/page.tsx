'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import DateFilters from '@/components/DateFilters'
import { useSelectedCar } from '@/components/use-selected-car'
import { formatDuration } from '@/lib/utils'
import type { ChargeRecord } from '@/lib/vehicle-data'

const PRESETS = [
  { id: 'today', label: '今日' },
  { id: 'yesterday', label: '昨日' },
  { id: '7d', label: '近7日' },
  { id: 'month', label: '本月' },
  { id: 'lastMonth', label: '上月' },
  { id: 'all', label: '全部' },
  { id: 'custom', label: '自定义' },
]

function one(value: number | null) {
  if (value == null) return '—'
  return value.toFixed(1).replace(/\.0$/, '')
}

export default function ChargesPage() {
  const { carId } = useSelectedCar()
  const [preset, setPreset] = useState('all')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [records, setRecords] = useState<ChargeRecord[]>([])
  const [totalKwh, setTotalKwh] = useState(0)

  useEffect(() => {
    if (carId == null) return
    const params = new URLSearchParams({ carId: String(carId), preset, from, to })
    fetch(`/api/charges?${params}`)
      .then((response) => response.json())
      .then((data) => {
        setRecords(data.records || [])
        setTotalKwh(Number(data.totalKwh || 0))
      })
      .catch(() => {
        setRecords([])
        setTotalKwh(0)
      })
  }, [carId, preset, from, to])

  return (
    <div className="pt-6">
      <div className="text-5xl font-medium tracking-tight text-[#3b6ff5]">{one(totalKwh)}<span className="ml-2 text-2xl text-neutral-500">kWh</span></div>
      <p className="mt-2 text-sm text-neutral-400">所选时间充入电量</p>
      <div className="mt-6">
        <DateFilters
          presets={PRESETS}
          value={preset}
          from={from}
          to={to}
          onChange={(next, nextFrom, nextTo) => {
            setPreset(next)
            setFrom(nextFrom)
            setTo(nextTo)
          }}
        />
      </div>
      <div className="mt-6 divide-y divide-neutral-200">
        {records.length === 0 ? <p className="py-8 text-sm text-neutral-400">这段时间没有充电记录</p> : null}
        {records.map((record) => (
          <Link key={record.id} href={`/charges/${record.id}`} className="block py-4">
            <div className="flex items-baseline justify-between gap-4">
              <div>{record.place || '未知地点'}</div>
              <div className="text-[#3b6ff5]">
                {record.startBattery ?? '—'}% → {record.endBattery ?? '—'}%
              </div>
            </div>
            {record.address ? <div className="mt-1 text-sm text-neutral-500">{record.address}</div> : null}
            <div className="mt-1 text-sm text-neutral-400">
              {new Date(record.startDate).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false, month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
              {' · '}
              {formatDuration(record.durationMin)}
              {' · '}
              {one(record.powerKw)} kW
              {record.cost != null ? ` · ¥${one(record.cost)}` : ''}
            </div>
          </Link>
        ))}
      </div>
    </div>
  )
}
