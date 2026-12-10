'use client'

import { useCallback, useEffect, useRef } from 'react'
import { Position } from '@/lib/database'
import { wgs84ToGcj02 } from '@/lib/coordinate-transform'
import { loadAmap, mapStyle } from '@/components/load-amap'

interface TripMapProps {
  positions: Position[]
}

// 声明全局AMap类型
declare global {
  interface Window {
    AMap: any
    _AMapSecurityConfig: any
    initMap?: () => void
    initFullscreenMap?: () => void
  }
}

export default function TripMap({ positions }: TripMapProps) {
  const mapRef = useRef<HTMLDivElement>(null)
  const mapInstance = useRef<any>(null)

  const createMap = useCallback((container: HTMLDivElement) => {
    if (!container || positions.length === 0) return null

    // 获取第一个位置点用于设置地图中心
    const firstPos = positions[0];
    const rawCenterLng = typeof firstPos.longitude === 'number' ? firstPos.longitude : parseFloat(firstPos.longitude);
    const rawCenterLat = typeof firstPos.latitude === 'number' ? firstPos.latitude : parseFloat(firstPos.latitude);
    
    // 转换坐标系：WGS84 -> GCJ-02
    const [centerLng, centerLat] = wgs84ToGcj02(rawCenterLat, rawCenterLng);

    const map = new window.AMap.Map(container, {
      zoom: 13,
      center: [centerLng, centerLat],
      mapStyle: mapStyle(),
      zoomEnable: true,
      dragEnable: true,
    })

    // 创建轨迹点数组，直接使用原始值以保持精度，并转换坐标系
    const path = positions.map(pos => {
      const rawLng = typeof pos.longitude === 'number' ? pos.longitude : parseFloat(pos.longitude);
      const rawLat = typeof pos.latitude === 'number' ? pos.latitude : parseFloat(pos.latitude);
      // 转换坐标系：WGS84 -> GCJ-02
      const [gcjLng, gcjLat] = wgs84ToGcj02(rawLat, rawLng);
      return [gcjLng, gcjLat];
    });

    // 添加起点标记
    const rawStartLng = typeof firstPos.longitude === 'number' ? firstPos.longitude : parseFloat(firstPos.longitude);
    const rawStartLat = typeof firstPos.latitude === 'number' ? firstPos.latitude : parseFloat(firstPos.latitude);
    // 转换坐标系：WGS84 -> GCJ-02
    const [startLng, startLat] = wgs84ToGcj02(rawStartLat, rawStartLng);
    
    const startMarker = new window.AMap.Marker({
      position: [startLng, startLat],
      title: '起点',
      icon: new window.AMap.Icon({
        size: new window.AMap.Size(20, 26),
        image: '//a.amap.com/jsapi_demos/static/demo-center/icons/poi-marker-default.png',
        imageSize: new window.AMap.Size(20, 26),
      }),
      offset: new window.AMap.Pixel(-9, -23),
    })

    // 添加终点标记
    if (positions.length > 1) {
      const lastPos = positions[positions.length - 1];
      const rawEndLng = typeof lastPos.longitude === 'number' ? lastPos.longitude : parseFloat(lastPos.longitude);
      const rawEndLat = typeof lastPos.latitude === 'number' ? lastPos.latitude : parseFloat(lastPos.latitude);
      // 转换坐标系：WGS84 -> GCJ-02
      const [endLng, endLat] = wgs84ToGcj02(rawEndLat, rawEndLng);
      
      const endMarker = new window.AMap.Marker({
        position: [endLng, endLat],
        title: '终点',
        icon: new window.AMap.Icon({
          size: new window.AMap.Size(20, 26),
          image: '//a.amap.com/jsapi_demos/static/demo-center/icons/poi-marker-red.png',
          imageSize: new window.AMap.Size(20, 26),
        }),
        offset: new window.AMap.Pixel(-9, -23),
      })
      map.add(endMarker)
    }

    map.add(startMarker)

    // 绘制轨迹线
    const polyline = new window.AMap.Polyline({
      path: path,
      borderWeight: 5,
      strokeColor: '#1890ff',
      strokeWeight: 4,
      strokeOpacity: 0.8,
      lineJoin: 'round',
      lineCap: 'round',
    })

    map.add(polyline)

    // 自适应显示轨迹
    map.setFitView([startMarker, polyline])

    return map
  }, [positions])

  useEffect(() => {
    let cancelled = false
    loadAmap()
      .then(() => {
        if (cancelled || !mapRef.current) return
        mapInstance.current = createMap(mapRef.current)
      })
      .catch(() => undefined)

    return () => {
      cancelled = true
      if (mapInstance.current) {
        mapInstance.current.destroy()
        mapInstance.current = null
      }
    }
  }, [createMap])

  if (positions.length === 0) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-neutral-400">暂无轨迹</div>
    )
  }

  return <div ref={mapRef} className="h-full w-full overflow-hidden" />
}