'use client'

import { FormEvent, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Suspense } from 'react'

function LoginForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setPending(true)
    setError('')
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        setError(typeof data.error === 'string' ? data.error : '登录失败')
        return
      }
      const next = searchParams.get('next')
      const destination = next && next.startsWith('/') && !next.startsWith('//') ? next : '/'
      router.replace(destination)
      router.refresh()
    } catch {
      setError('登录失败')
    } finally {
      setPending(false)
    }
  }

  return (
    <main className="min-h-screen bg-[#f4f5f7] text-neutral-900 flex items-center justify-center px-6">
      <form onSubmit={onSubmit} className="w-full max-w-sm">
        <p className="text-sm text-neutral-500">MateDrive</p>
        <h1 className="mt-2 text-3xl font-medium tracking-tight">登录</h1>
        <label className="mt-10 block text-sm text-neutral-500" htmlFor="password">
          密码
        </label>
        <input
          id="password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          className="mt-2 w-full border-0 border-b border-neutral-300 bg-transparent py-3 text-lg outline-none focus:border-[#3b6ff5]"
        />
        {error ? <p className="mt-4 text-sm text-red-600">{error}</p> : null}
        <button
          type="submit"
          disabled={pending || password.length === 0}
          className="mt-8 w-full rounded-full bg-[#3b6ff5] py-3 text-white disabled:opacity-50"
        >
          {pending ? '正在登录' : '进入'}
        </button>
      </form>
    </main>
  )
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  )
}
