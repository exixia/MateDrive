import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

function parseTileInt(raw: string | null, min: number, max: number): number | null {
  if (!raw || !/^\d{1,7}$/.test(raw)) return null
  const n = Number(raw)
  if (!Number.isInteger(n) || n < min || n > max) return null
  return n
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const provider = searchParams.get('provider') === 'amap' ? 'amap' : 'osm'
  const z = parseTileInt(searchParams.get('z'), 1, 18)
  if (z == null) {
    return NextResponse.json({ error: 'Invalid zoom' }, { status: 400 })
  }
  const maxCoord = Math.pow(2, z) - 1
  const x = parseTileInt(searchParams.get('x'), 0, maxCoord)
  const y = parseTileInt(searchParams.get('y'), 0, maxCoord)
  if (x == null || y == null) {
    return NextResponse.json({ error: 'Invalid tile coordinates' }, { status: 400 })
  }

  const upstreamUrl =
    provider === 'amap'
      ? `https://webrd0${((x + y) % 4) + 1}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=2&style=8&x=${x}&y=${y}&z=${z}`
      : `https://tile.openstreetmap.org/${z}/${x}/${y}.png`

  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 5000)
    const upstream = await fetch(upstreamUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'MateDrive/1.2 (+https://github.com/exixia/MateDrive)',
        Accept: 'image/png,image/*;q=0.8',
      },
    })
    clearTimeout(timer)

    if (!upstream.ok) {
      return new NextResponse(null, { status: 502 })
    }

    const buffer = await upstream.arrayBuffer()
    const contentType = upstream.headers.get('content-type') || 'image/png'
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=86400, stale-while-revalidate=604800',
      },
    })
  } catch {
    return new NextResponse(null, { status: 504 })
  }
}
