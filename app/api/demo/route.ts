import { NextResponse } from 'next/server'
import { DEMO_COOKIE_NAME, isDemoRequest, isEnvDemoMode } from '@/lib/demo-mode'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  return NextResponse.json({
    active: isDemoRequest(request),
    envForced: isEnvDemoMode(),
  })
}

export async function POST(request: Request) {
  const envForced = isEnvDemoMode()
  if (envForced) {
    return NextResponse.json({ active: true, envForced: true })
  }

  const body = await request.json().catch(() => ({}))
  const enabled = Boolean((body as { enabled?: unknown })?.enabled)

  const response = NextResponse.json({
    active: enabled,
    envForced: false,
  })

  if (enabled) {
    response.cookies.set(DEMO_COOKIE_NAME, '1', {
      path: '/',
      maxAge: 60 * 60 * 24 * 30,
      sameSite: 'lax',
      httpOnly: false,
    })
  } else {
    response.cookies.set(DEMO_COOKIE_NAME, '', {
      path: '/',
      maxAge: 0,
      sameSite: 'lax',
      httpOnly: false,
    })
  }
  return response
}
