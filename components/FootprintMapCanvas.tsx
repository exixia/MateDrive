'use client'

import { useEffect, useRef, useCallback } from 'react'
import { Position } from '@/lib/database'
import { wgs84ToGcj02 } from '@/lib/coordinate-transform'
import { loadAmap, mapStyle } from '@/lib/amap-client'

interface FootprintMapCanvasProps {
  positions: Position[]
  loaded?: boolean
}

// 声明全局AMap类型
declare global {
  interface Window {
    AMap: any
    _AMapSecurityConfig: any
    initFootprintMap?: () => void
    initFullscreenFootprintMap?: () => void
  }
}

// 全局变量用于跟踪地图API加载状态
let isMapApiLoaded = false
let mapApiLoadPromise: Promise<void> | null = null

export default function FootprintMapCanvas({ positions, loaded = false }: FootprintMapCanvasProps) {
  const mapRef = useRef<HTMLDivElement>(null)
  const mapInstance = useRef<any>(null)
  const polylinesRef = useRef<any[]>([]) // 保存轨迹线的引用
  
  // 保存已绘制的轨迹ID，避免重复绘制
  const drawnDriveIdsRef = useRef<Set<number>>(new Set())
  
  // 加载高德地图API的函数
  const loadMapApi = () => {
    if (isMapApiLoaded || window.AMap) {
      isMapApiLoaded = true
      return Promise.resolve()
    }
    if (mapApiLoadPromise) return mapApiLoadPromise
    mapApiLoadPromise = loadAmap()
      .then(() => {
        isMapApiLoaded = true
      })
      .catch((error) => {
        mapApiLoadPromise = null
        throw error
      })
    return mapApiLoadPromise
  }
  
  // 绘制轨迹线的函数
  const drawPolylines = useCallback((map: any, newPositions: Position[]) => {
    if (!map || newPositions.length === 0) return
    
    // 按drive_id分组轨迹
    const groupedPositions: Record<number, Position[]> = {}
    newPositions.forEach(pos => {
      if (!groupedPositions[pos.drive_id]) {
        groupedPositions[pos.drive_id] = []
      }
      groupedPositions[pos.drive_id].push(pos)
    })
    
    // 处理每条新轨迹
    Object.entries(groupedPositions).forEach(([driveId, tripPositions]) => {
      const driveIdNum = parseInt(driveId)
      
      // 如果已经绘制过这条轨迹，跳过
      if (drawnDriveIdsRef.current.has(driveIdNum)) {
        return
      }
      
      if (tripPositions.length > 0) {
        const path = tripPositions.map(pos => {
          const rawLng = typeof pos.longitude === 'number' ? pos.longitude : parseFloat(pos.longitude)
          const rawLat = typeof pos.latitude === 'number' ? pos.latitude : parseFloat(pos.latitude)
          // 转换坐标系：WGS84 -> GCJ-02
          const [gcjLng, gcjLat] = wgs84ToGcj02(rawLat, rawLng)
          return [gcjLng, gcjLat] as [number, number]
        })
        
        const polyline = new window.AMap.Polyline({
          path: path,
          borderWeight: 2,
          strokeColor: '#1890ff',
          strokeWeight: 3,
          strokeOpacity: 0.6,
          lineJoin: 'round',
          lineCap: 'round',
        })
        
        map.add(polyline)
        polylinesRef.current.push(polyline)
        drawnDriveIdsRef.current.add(driveIdNum)
      }
    })
  }, [])
  
  // 创建地图的通用函数
  const createMap = useCallback((container: HTMLDivElement, _isFullscreenMap = false) => {
    if (!container) return null

    // 获取所有轨迹点并计算中心点和边界
    let allPoints: [number, number][] = []
    
    // 处理所有轨迹点用于计算中心点
    positions.forEach(pos => {
      const rawLng = typeof pos.longitude === 'number' ? pos.longitude : parseFloat(pos.longitude)
      const rawLat = typeof pos.latitude === 'number' ? pos.latitude : parseFloat(pos.latitude)
      // 转换坐标系：WGS84 -> GCJ-02
      const [gcjLng, gcjLat] = wgs84ToGcj02(rawLat, rawLng)
      allPoints.push([gcjLng, gcjLat])
    })

    if (allPoints.length === 0) return null

    // 计算中心点 - 使用更安全的方法避免栈溢出
    let minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity
    for (const [lng, lat] of allPoints) {
      minLat = Math.min(minLat, lat)
      maxLat = Math.max(maxLat, lat)
      minLng = Math.min(minLng, lng)
      maxLng = Math.max(maxLng, lng)
    }
    const centerLat = (minLat + maxLat) / 2
    const centerLng = (minLng + maxLng) / 2

    const map = new window.AMap.Map(container, {
      zoom: 5, // 中国全图级别
      center: [centerLng, centerLat],
      mapStyle: mapStyle(),
      zoomEnable: true,
      dragEnable: true,
    })

    // 绘制所有轨迹线
    drawPolylines(map, positions)

    // 自适应显示所有轨迹
    if (allPoints.length > 0) {
      map.setFitView()
    }

    return map
  }, [positions, drawPolylines])
  
  // 更新地图上的轨迹线（增量更新）
  const updateMapPolylines = useCallback((newPositions: Position[]) => {
    if (mapInstance.current) drawPolylines(mapInstance.current, newPositions)
  }, [drawPolylines])

  useEffect(() => {
    // 只有在所有数据加载完成时才初始化地图
    if (!loaded || positions.length === 0) return;

    // 初始化地图API
    const initMap = async () => {
      try {
        await loadMapApi()

        // 初始化小地图
        window.initFootprintMap = () => {
          if (mapRef.current) {
            // 清空已绘制轨迹ID的记录
            drawnDriveIdsRef.current.clear()
            // 清空轨迹线引用
            polylinesRef.current = []
            mapInstance.current = createMap(mapRef.current, false)
          }
        }

        // 如果API已经加载完成，立即初始化地图
        if (typeof window.AMap !== 'undefined') {
          window.initFootprintMap()
        }
      } catch (error) {
        console.error('加载地图API失败:', error)
      }
    }

    initMap()

    return () => {
      // 清理
      if (mapInstance.current) {
        mapInstance.current.destroy()
      }
      delete window.initFootprintMap
    }
  }, [createMap, loaded, positions.length])
  
  // 当positions变化时，增量更新地图
  useEffect(() => {
    if (loaded && positions.length > 0) {
      // 只有在地图已经初始化后才更新
      if (mapInstance.current) updateMapPolylines(positions)
    }
  }, [positions, updateMapPolylines, loaded])

  // 如果没有位置数据，则显示占位符
  if (positions.length === 0) {
    return (
      <div className="h-full flex items-center justify-center bg-gray-100 rounded-lg">
        <p className="text-muted-foreground">暂无轨迹数据</p>
      </div>
    )
  }

  // 如果数据未完全加载，则显示加载中占位符
  if (!loaded) {
    return (
      <div className="h-full flex items-center justify-center bg-gray-100 rounded-lg">
        <p className="text-muted-foreground">正在加载轨迹点...</p>
      </div>
    )
  }

  return <div ref={mapRef} className="h-full w-full overflow-hidden" />
}