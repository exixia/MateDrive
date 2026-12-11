'use client'

import dynamic from 'next/dynamic'
import { usePreferences } from '@/components/PreferencesProvider'
import type { TripMapProps } from './maps/types'

const AmapTripMap = dynamic(() => import('./maps/AmapTripMap'), {
  ssr: false,
  loading: () => <div className="h-full w-full" style={{ background: 'var(--surface-tint)' }} />,
})

const LeafletTripMap = dynamic(() => import('./maps/LeafletTripMap'), {
  ssr: false,
  loading: () => <div className="h-full w-full" style={{ background: 'var(--surface-tint)' }} />,
})

export default function TripMap(props: TripMapProps) {
  const { units } = usePreferences()
  if (units.mapProvider === 'amap') {
    return <AmapTripMap key="amap" {...props} />
  }
  return <LeafletTripMap key="osm" {...props} />
}
