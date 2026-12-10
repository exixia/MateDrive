import { NextResponse } from 'next/server'
import { decryptSecret, getSetting } from '@/lib/settings'

const ALLOWED_PATH = /^[a-zA-Z0-9_./-]+$/

async function forward(request: Request, context: { params: Promise<{ path: string[] }> }) {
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

  const incoming = new URL(request.url)
  const target = new URL(`https://restapi.amap.com/${joined}`)
  incoming.searchParams.forEach((value, key) => {
    if (key !== 'jscode') target.searchParams.append(key, value)
  })
  target.searchParams.set('jscode', jscode)

  const response = await fetch(target, {
    method: request.method,
    headers: { 'User-Agent': 'MateDrive/1.0' },
    body: request.method === 'GET' || request.method === 'HEAD' ? undefined : await request.text(),
    cache: 'no-store',
  })
  const body = await response.arrayBuffer()
  return new NextResponse(body, {
    status: response.status,
    headers: {
      'content-type': response.headers.get('content-type') || 'application/octet-stream',
      'cache-control': 'no-store',
    },
  })
}

export const GET = forward
export const POST = forward
