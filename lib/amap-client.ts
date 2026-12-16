import { withBasePath } from './base-path'

export function mapStyle(): string {
  if (typeof window === 'undefined') return 'amap://styles/whitesmoke'
  const attr = document.documentElement.getAttribute('data-theme')
  if (attr === 'dark') return 'amap://styles/dark'
  if (attr === 'light') return 'amap://styles/whitesmoke'
  return window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'amap://styles/dark'
    : 'amap://styles/whitesmoke'
}

let loading: Promise<void> | null = null

export function loadAmap(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve()
  if (window.AMap) return Promise.resolve()
  if (loading) return loading

  loading = (async () => {
    try {
      const response = await fetch(withBasePath('/api/map-config'))
      if (!response.ok) throw new Error('地图未配置')
      const data = await response.json()
      const key = typeof data.key === 'string' ? data.key : ''
      if (!key) throw new Error('地图未配置')
      window._AMapSecurityConfig = {
        serviceHost: `${window.location.origin}${withBasePath('/_AMapService')}`,
      }
      await new Promise<void>((resolve, reject) => {
        const script = document.createElement('script')
        script.src = `https://webapi.amap.com/maps?v=2.0&key=${encodeURIComponent(key)}&plugin=AMap.HeatMap`
        script.async = true
        script.onload = () => resolve()
        script.onerror = () => reject(new Error('地图加载失败'))
        document.head.appendChild(script)
      })
    } catch (error) {
      loading = null
      throw error
    }
  })()

  return loading
}

export function ensureAmapPlugin(pluginName: string): Promise<void> {
  if (typeof window === 'undefined' || !window.AMap) return Promise.resolve()
  const shortName = pluginName.replace(/^AMap\./, '')
  if (window.AMap[shortName]) return Promise.resolve()
  return new Promise<void>((resolve) => {
    try {
      window.AMap.plugin([pluginName], () => resolve())
    } catch {
      resolve()
    }
  })
}
