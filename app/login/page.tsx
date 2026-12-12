'use client'

import { FormEvent, Suspense, useRef, useState } from 'react'
import Image from 'next/image'
import { useRouter, useSearchParams } from 'next/navigation'
import CarIllustration from '@/components/CarIllustration'
import LanguageSwitch from '@/components/LanguageSwitch'
import { usePreferences } from '@/components/PreferencesProvider'
import { withBasePath } from '@/lib/base-path'
import { APP_VERSION } from '@/lib/version'

function LoginForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { t, translateApiError } = usePreferences()
  const passwordChanged = searchParams.get('changed') === '1'
  const inputRef = useRef<HTMLInputElement>(null)
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [focused, setFocused] = useState(false)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    const currentPassword = password || inputRef.current?.value || ''
    if (!currentPassword) {
      setError(t('login.enterPassword'))
      inputRef.current?.focus()
      return
    }
    setPending(true)
    setError('')
    try {
      const response = await fetch(withBasePath('/api/auth/login'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: currentPassword }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        setError(translateApiError(data.errorCode, data.error, 'login.failed'))
        return
      }
      if (data.setupStep === 'password') {
        router.replace('/setup?step=password')
        router.refresh()
        return
      }
      if (data.setupStep === 'db') {
        router.replace('/setup?step=db')
        router.refresh()
        return
      }
      const next = searchParams.get('next')
      const destination =
        next &&
        next.startsWith('/') &&
        !/^\/[\/\\]/.test(next) &&
        !next.startsWith('/login')
          ? next
          : '/'
      router.replace(destination)
      router.refresh()
    } catch {
      setError(t('login.networkError'))
    } finally {
      setPending(false)
    }
  }

  return (
    <main
      className="page-enter relative flex min-h-dvh flex-col px-6 pt-5 pb-[max(24px,env(safe-area-inset-bottom))]"
      style={{ background: 'var(--canvas-bg)', color: 'var(--ink-primary)' }}
    >
      {/* 右上角克制的中 / EN 切换开关 */}
      <div className="mx-auto flex w-full max-w-[440px] justify-end">
        <LanguageSwitch />
      </div>

      <div className="my-auto mx-auto w-full max-w-[340px] pb-10">
        {/* 轻视觉点缀：复用本地 2D 星空灰 Model Y 矢量车图 */}
        <div className="mb-3">
          <CarIllustration
            modelId="model-y"
            exteriorColor="StealthGrey"
            interactive={false}
            className="w-[74%] max-w-[240px]"
          />
        </div>

        {/* 极简品牌标题与副标题（28×28 Logo 与标题同行居中并排） */}
        <div className="text-center">
          <div className="inline-flex items-center justify-center gap-2">
            <Image
              src={withBasePath('/logo.svg')}
              alt=""
              width={28}
              height={28}
              unoptimized
              className="h-7 w-7 shrink-0"
            />
            <h1 className="text-[22px] font-semibold leading-none tracking-[-0.02em] ink-primary">
              MateDrive
            </h1>
          </div>
          <p className="mt-1.5 text-[12px] ink-muted">{t('login.subtitle')}</p>
        </div>

        {/* 无框登录表单 */}
        <form onSubmit={onSubmit} className="mt-9">
          {passwordChanged && !error ? (
            <p
              role="status"
              className="mb-3 text-center text-[12px] font-medium"
              style={{ color: 'var(--accent-green-text)' }}
            >
              {t('login.passwordChanged')}
            </p>
          ) : null}
          <label className="sr-only" htmlFor="password">
            {t('login.passwordLabel')}
          </label>
          <div
            className="flex items-center rounded-lg border transition-[border-color,box-shadow] duration-150"
            style={{
              background: 'var(--panel-bg)',
              borderColor: error
                ? 'var(--accent-red)'
                : focused
                  ? 'var(--ink-primary)'
                  : 'var(--hairline)',
              boxShadow: focused ? '0 0 0 3px var(--surface-tint)' : 'none',
            }}
          >
            <input
              ref={inputRef}
              id="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              enterKeyHint="go"
              placeholder={t('login.passwordPlaceholder')}
              value={password}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              onChange={(event) => {
                setPassword(event.target.value)
                if (error) setError('')
              }}
              className="min-w-0 flex-1 bg-transparent py-3.5 pl-4 pr-1 text-[16px] outline-none focus-visible:outline-none ink-primary placeholder:text-[var(--ink-muted)]"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? t('login.hidePassword') : t('login.showPassword')}
              aria-pressed={showPassword}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-r-lg ink-muted transition-colors hover:ink-primary active:opacity-60"
            >
              {showPassword ? (
                <svg
                  className="h-[18px] w-[18px]"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" />
                  <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" />
                  <path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" />
                  <line x1="2" x2="22" y1="2" y2="22" />
                </svg>
              ) : (
                <svg
                  className="h-[18px] w-[18px]"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
              )}
            </button>
          </div>

          {error ? (
            <p
              role="alert"
              className="mt-2.5 px-1 text-[12px]"
              style={{ color: 'var(--accent-red-text)' }}
            >
              {error}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={pending}
            className="btn-primary mt-4 flex h-[48px] w-full items-center justify-center rounded-full text-[14px] font-medium transition-opacity active:opacity-80"
          >
            {pending ? t('login.submitting') : t('login.submit')}
          </button>

          <div className="mt-4 text-center">
            <button
              type="button"
              onClick={async () => {
                await fetch(withBasePath('/api/demo'), {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ enabled: true }),
                }).catch(() => undefined)
                window.location.href = withBasePath('/')
              }}
              className="inline-flex min-h-[36px] items-center gap-1 px-3 text-[13px] font-medium ink-secondary transition-opacity hover:ink-primary active:opacity-60"
            >
              <span>{t('demo.enterBtn')}</span>
              <span aria-hidden="true">→</span>
            </button>
          </div>
        </form>
      </div>

      {/* 极轻底部说明 */}
      <footer className="mt-auto pt-4 text-center text-[12px] tabular-nums ink-muted">
        {t('login.footer', { version: APP_VERSION })}
      </footer>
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
