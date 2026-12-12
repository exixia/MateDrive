import { NextResponse } from 'next/server'
import { isEnvDemoMode } from '@/lib/demo-mode'
import { APP_VERSION } from '@/lib/version'

export const dynamic = 'force-dynamic'

export function GET() {
  return NextResponse.json(
    {
      status: 'ok',
      version: APP_VERSION,
      demoMode: isEnvDemoMode(),
    },
    {
      status: 200,
      headers: { 'Cache-Control': 'no-store' },
    }
  )
}
