import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { withBasePath } from '@/lib/base-path'

export const dynamic = 'force-dynamic'

const THEME_BG: Record<'light' | 'dark', string> = {
  light: '#F7F8FA',
  dark: '#111318',
}

export async function GET() {
  const cookieStore = await cookies()
  const rawTheme = cookieStore.get('md_theme')?.value
  const theme: 'light' | 'dark' = rawTheme === 'light' ? 'light' : 'dark'
  const color = THEME_BG[theme]
  const rootScope = withBasePath('/')

  const manifest = {
    name: 'MateDrive',
    short_name: 'MateDrive',
    description: '轻量级本地化 TeslaMate 移动端面板',
    id: rootScope,
    start_url: rootScope,
    scope: rootScope,
    display: 'standalone',
    orientation: 'any',
    background_color: color,
    theme_color: color,
    lang: 'zh-CN',
    dir: 'ltr',
    icons: [
      {
        src: withBasePath('/icon-192.png'),
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: withBasePath('/icon-512.png'),
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: withBasePath('/apple-touch-icon.png'),
        sizes: '180x180',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  }

  return new NextResponse(JSON.stringify(manifest), {
    status: 200,
    headers: {
      'Content-Type': 'application/manifest+json; charset=utf-8',
      'Cache-Control': 'no-cache',
    },
  })
}
