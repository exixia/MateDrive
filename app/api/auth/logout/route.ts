import { NextResponse } from 'next/server'
import { COOKIE_NAME } from '@/lib/session'

export async function POST(request: Request) {
  const response = NextResponse.json({ ok: true })
  const forwarded = request.headers.get('x-forwarded-proto')
  const secure = forwarded ? forwarded.split(',')[0].trim() === 'https' : new URL(request.url).protocol === 'https:'
  response.cookies.set({
    name: COOKIE_NAME,
    value: '',
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge: 0,
  })
  return response
}
