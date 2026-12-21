import { NextResponse } from 'next/server'
import { isDemoRequest } from '@/lib/demo-mode'
import { decryptSecret, getSetting } from '@/lib/settings'

const ALLOWED_PATH = /^v[345]\/[a-zA-Z0-9_./-]+$/
const MAX_BODY_BYTES = 64 * 1024

async function forward(request: Request, context: { params: Promise<{ path: string[] }> }) {
  if (isDemoRequest(request)) {
    return NextResponse.json(
      { error: '演示模式禁止访问地图密钥代理', code: 'DEMO_READ_ONLY' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    )
  }
  try {
    const { path } = await context.params
    const joined = path.join('/')
    if (!joined || joined.includes('..') || !ALLOWED_PATH.test(joined)) {
      return NextResponse.json({ error: '路径无效' }, { status: 400 })
    }

    const encrypted = await getSetting('amap_security')
    if (!encrypted) {
      return NextResponse.json({ error: '未配置安全密钥' }, { status: 404 })
    }

    let jscode = ''
    try {
      jscode = decryptSecret(encrypted)
    } catch {
      return NextResponse.json({ error: '安全密钥无法读取' }, { status: 500 })
    }

    let forwardBody: string | undefined
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      const contentLength = Number(request.headers.get('content-length') || '0')
      if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
        return NextResponse.json({ error: '请求体过大' }, { status: 413 })
      }
      const raw = await request.text()
      if (Buffer.byteLength(raw, 'utf8') > MAX_BODY_BYTES) {
        return NextResponse.json({ error: '请求体过大' }, { status: 413 })
      }
      forwardBody = raw
    }

    const incoming = new URL(request.url)
    const target = new URL(`https://restapi.amap.com/${joined}`)
    incoming.searchParams.forEach((value, key) => {
      if (key !== 'jscode') target.searchParams.append(key, value)
    })
    target.searchParams.set('jscode', jscode)

    const response = await fetch(target, {
      method: request.method,
      headers: { 'User-Agent': 'MateDrive/1.0' },
      body: forwardBody,
      cache: 'no-store',
      redirect: 'manual',
      signal: AbortSignal.timeout(8000),
    })
    const body = await response.arrayBuffer()
    return new NextResponse(body, {
      status: response.status,
      headers: {
        'content-type': response.headers.get('content-type') || 'application/octet-stream',
        'cache-control': 'no-store',
      },
    })
  } catch (error) {
    console.error('高德服务代理转发失败:', error)
    return NextResponse.json({ error: '高德地图服务暂时不可用' }, { status: 502 })
  }
}

export const GET = forward
export const POST = forward
