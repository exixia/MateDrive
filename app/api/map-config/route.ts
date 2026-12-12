import { NextResponse } from 'next/server'
import { getLocalPreferencesConfig } from '@/lib/app-config'
import { isDemoRequest } from '@/lib/demo-mode'
import { resolveEffectiveMapProvider } from '@/lib/preferences-server'
import { getSetting } from '@/lib/settings'

export async function GET(request: Request) {
  if (isDemoRequest(request)) {
    return NextResponse.json({ provider: 'osm', key: null })
  }
  try {
    const storedPrefs = getLocalPreferencesConfig()
    const [provider, key] = await Promise.all([
      resolveEffectiveMapProvider(storedPrefs),
      getSetting('amap_js_key'),
    ])
    if (provider === 'amap' && !key) {
      return NextResponse.json(
        { provider, key: null, error: '未配置地图 Key' },
        { status: 404 }
      )
    }
    return NextResponse.json({ provider, key: key || null })
  } catch (error) {
    console.error('读取地图配置失败:', error)
    return NextResponse.json({ error: '读取地图配置失败' }, { status: 500 })
  }
}
