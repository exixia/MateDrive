import { NextResponse } from 'next/server'
import { getSetting } from '@/lib/settings'

export async function GET() {
  const key = await getSetting('amap_js_key')
  if (!key) {
    return NextResponse.json({ error: '未配置地图 Key' }, { status: 404 })
  }
  return NextResponse.json({ key })
}
