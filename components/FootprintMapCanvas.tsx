'use client'

import dynamic from 'next/dynamic'
import { usePreferences } from '@/components/PreferencesProvider'
import type { CityConnectionItem, CityPinItem, FootprintMapCanvasProps } from './maps/types'

export type { CityConnectionItem, CityPinItem, FootprintMapCanvasProps }

const AmapCanvas = dynamic(() => import('./maps/AmapCanvas'), {
  ssr: false,
  loading: () => <div className="h-full w-full" style={{ background: 'var(--canvas-bg)' }} />,
})

const LeafletCanvas = dynamic(() => import('./maps/LeafletCanvas'), {
  ssr: false,
  loading: () => <div className="h-full w-full" style={{ background: 'var(--canvas-bg)' }} />,
})

export default function FootprintMapCanvas(props: FootprintMapCanvasProps) {
  const { units } = usePreferences()
  if (units.mapProvider === 'amap') {
    return <AmapCanvas key="amap" {...props} />
  }
  return <LeafletCanvas key="osm" {...props} />
}
