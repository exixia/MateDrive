'use client'

import { FormEvent, Suspense, useEffect, useState } from 'react'
import Image from 'next/image'
import { useRouter, useSearchParams } from 'next/navigation'
import LanguageSwitch from '@/components/LanguageSwitch'
import { usePreferences } from '@/components/PreferencesProvider'
import type { MapProvider } from '@/lib/app-config'
import { withBasePath } from '@/lib/base-path'
import { clearClientCaches } from '@/lib/client-cache'

interface SetupStatusPayload {
  mustChangePassword: boolean
  dbConfigured: boolean
  usingEnvDb: boolean
  mapProvider?: MapProvider
  db: {
    configured: boolean
    source: 'config' | 'env' | null
    host: string
    port: number
    database: string
    user: string
    hasPassword: boolean
  }
  amap: {
    jsKeyMask: string | null
    securityConfigured: boolean
    webConfigured: boolean
  }
}

function EyeIcon({ open }: { open: boolean }) {
  if (open) {
    return (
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
    )
  }
  return (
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
  )
}

function SetupWizardInner() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { t, refreshPreferences } = usePreferences()
  const queryStep = searchParams.get('step')

  const [loading, setLoading] = useState(true)
  const [step, setStep] = useState<'password' | 'db'>(
    queryStep === 'db' ? 'db' : 'password'
  )

  // Step 1: 修改初始密码
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPwd, setShowPwd] = useState(false)

  // Step 2: 数据库与地图源（默认选中免 Key 的全球免费地图 OSM/CARTO）
  const [dbHost, setDbHost] = useState('database')
  const [dbPort, setDbPort] = useState('5432')
  const [dbName, setDbName] = useState('teslamate')
  const [dbUser, setDbUser] = useState('teslamate')
  const [dbPassword, setDbPassword] = useState('')
  const [showDbPwd, setShowDbPwd] = useState(false)

  const [mapProvider, setMapProvider] = useState<MapProvider>('osm')
  const [jsKey, setJsKey] = useState('')
  const [security, setSecurity] = useState('')
  const [webKey, setWebKey] = useState('')

  const [testing, setTesting] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [testSuccess, setTestSuccess] = useState('')

  useEffect(() => {
    let cancelled = false
    fetch(withBasePath('/api/setup/status'))
      .then((res) => (res.ok ? res.json() : null))
      .then((data: SetupStatusPayload | null) => {
        if (cancelled || !data) return
        if (!data.mustChangePassword && data.dbConfigured) {
          router.replace('/')
          return
        }
        setStep(data.mustChangePassword ? 'password' : 'db')
        if (data.mapProvider === 'amap' || data.mapProvider === 'osm') {
          setMapProvider(data.mapProvider)
        }
        if (data.db) {
          setDbHost(data.db.host || 'database')
          setDbPort(String(data.db.port || 5432))
          setDbName(data.db.database || 'teslamate')
          setDbUser(data.db.user || 'teslamate')
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [router])

  async function handleLogout() {
    clearClientCaches()
    await fetch(withBasePath('/api/auth/logout'), { method: 'POST' }).catch(() => undefined)
    router.replace('/login')
    router.refresh()
  }

  async function handleSubmitPassword(event: FormEvent) {
    event.preventDefault()
    setError('')
    if (newPassword.length < 6) {
      setError(t('setup.pwdTooShort'))
      return
    }
    if (newPassword !== confirmPassword) {
      setError(t('setup.pwdMismatch'))
      return
    }
    setSaving(true)
    try {
      const response = await fetch(withBasePath('/api/setup/password'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: newPassword }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        setError(typeof data.error === 'string' ? data.error : t('setup.pwdSaveFailed'))
        return
      }
      clearClientCaches()
      router.replace('/login?changed=1')
      router.refresh()
    } catch {
      setError(t('setup.pwdNetworkError'))
    } finally {
      setSaving(false)
    }
  }

  async function handleTestDb() {
    setError('')
    setTestSuccess('')
    setTesting(true)
    try {
      const response = await fetch(withBasePath('/api/setup/test-db'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          host: dbHost.trim(),
          port: Number(dbPort) || 5432,
          database: dbName.trim(),
          user: dbUser.trim(),
          password: dbPassword,
        }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok || !data.ok) {
        setError(typeof data.error === 'string' ? data.error : t('setup.testFailed'))
        return
      }
      setTestSuccess(t('setup.testSuccess', { count: data.carCount ?? 0 }))
    } catch {
      setError(t('setup.testNetworkError'))
    } finally {
      setTesting(false)
    }
  }

  async function handleSaveDb(event: FormEvent) {
    event.preventDefault()
    setError('')
    setTestSuccess('')
    setSaving(true)
    try {
      const response = await fetch(withBasePath('/api/setup/db'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          db: {
            host: dbHost.trim(),
            port: Number(dbPort) || 5432,
            database: dbName.trim(),
            user: dbUser.trim(),
            password: dbPassword,
          },
          mapProvider,
          amap:
            mapProvider === 'amap' && (jsKey.trim() || security.trim() || webKey.trim())
              ? {
                  jsKey: jsKey.trim(),
                  security: security.trim(),
                  webKey: webKey.trim(),
                }
              : undefined,
        }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        setError(typeof data.error === 'string' ? data.error : t('setup.dbSaveFailed'))
        return
      }
      clearClientCaches()
      await refreshPreferences()
      router.replace('/')
      router.refresh()
    } catch {
      setError(t('common.saveFailedNetwork'))
    } finally {
      setSaving(false)
    }
  }

  const inputWrapClass =
    'flex items-center rounded-lg border transition-[border-color] duration-150 focus-within:border-[var(--ink-primary)]'

  return (
    <main
      className="page-enter flex min-h-dvh flex-col px-6 pt-5 pb-[max(24px,env(safe-area-inset-bottom))]"
      style={{ background: 'var(--canvas-bg)', color: 'var(--ink-primary)' }}
    >
      {/* 顶部极简步骤栏 + 右上角语言切换 */}
      <header className="mx-auto flex w-full max-w-[440px] items-center justify-between py-2">
        <div className="flex items-center gap-2 text-[12px] tabular-nums ink-muted">
          <span className="inline-flex items-center gap-1.5 font-semibold ink-primary">
            <Image
              src={withBasePath('/logo.svg')}
              alt=""
              width={20}
              height={20}
              unoptimized
              className="h-5 w-5 shrink-0"
            />
            <span>MateDrive</span>
          </span>
          <span>·</span>
          <span>{step === 'password' ? t('setup.step1') : t('setup.step2')}</span>
        </div>
        <div className="flex items-center gap-2">
          <LanguageSwitch persistToServer />
          <button
            type="button"
            onClick={handleLogout}
            className="px-2 py-1 text-[12px] ink-muted active:opacity-60"
          >
            {t('setup.logout')}
          </button>
        </div>
      </header>

      <div className="my-auto mx-auto w-full max-w-[440px] py-6">
        {loading ? (
          <p className="py-12 text-center text-[14px] ink-muted">{t('setup.checking')}</p>
        ) : step === 'password' ? (
          <div>
            <h1 className="text-[22px] font-semibold ink-primary">{t('setup.pwdTitle')}</h1>
            <p className="mt-1.5 text-[12px] leading-relaxed ink-muted">{t('setup.pwdDesc')}</p>

            <form onSubmit={handleSubmitPassword} className="mt-7 space-y-4">
              <div>
                <label htmlFor="new-password" className="mb-1.5 block text-[12px] ink-secondary">
                  {t('setup.newPwdLabel')}
                </label>
                <div
                  className={inputWrapClass}
                  style={{ background: 'var(--panel-bg)', borderColor: 'var(--hairline)' }}
                >
                  <input
                    id="new-password"
                    type={showPwd ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(event) => {
                      setNewPassword(event.target.value)
                      if (error) setError('')
                    }}
                    placeholder={t('setup.newPwdPlaceholder')}
                    className="min-w-0 flex-1 bg-transparent py-3 pl-3.5 pr-1 text-[14px] outline-none focus-visible:outline-none ink-primary"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPwd((v) => !v)}
                    aria-label={showPwd ? t('login.hidePassword') : t('login.showPassword')}
                    className="flex h-11 w-11 shrink-0 items-center justify-center ink-muted active:opacity-60"
                  >
                    <EyeIcon open={showPwd} />
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="confirm-password" className="mb-1.5 block text-[12px] ink-secondary">
                  {t('setup.confirmPwdLabel')}
                </label>
                <div
                  className={inputWrapClass}
                  style={{ background: 'var(--panel-bg)', borderColor: 'var(--hairline)' }}
                >
                  <input
                    id="confirm-password"
                    type={showPwd ? 'text' : 'password'}
                    autoComplete="new-password"
                    enterKeyHint="done"
                    value={confirmPassword}
                    onChange={(event) => {
                      setConfirmPassword(event.target.value)
                      if (error) setError('')
                    }}
                    placeholder={t('setup.confirmPwdPlaceholder')}
                    className="min-w-0 flex-1 bg-transparent px-3.5 py-3 text-[14px] outline-none focus-visible:outline-none ink-primary"
                  />
                </div>
              </div>

              {error ? (
                <p role="alert" className="text-[12px]" style={{ color: 'var(--accent-red-text)' }}>
                  {error}
                </p>
              ) : null}

              <button
                type="submit"
                disabled={saving}
                className="btn-primary mt-2 flex h-[48px] w-full items-center justify-center rounded-full text-[14px] font-medium transition-opacity active:opacity-80"
              >
                {saving ? t('setup.pwdSaving') : t('setup.pwdSubmit')}
              </button>
            </form>
          </div>
        ) : (
          <div>
            <h1 className="text-[22px] font-semibold ink-primary">{t('setup.dbTitle')}</h1>
            <p className="mt-1.5 text-[12px] leading-relaxed ink-muted">{t('setup.dbDesc')}</p>

            <form onSubmit={handleSaveDb} className="mt-6 space-y-4">
              <div>
                <label htmlFor="db-host" className="mb-1.5 block text-[12px] ink-secondary">
                  {t('setup.dbHost')}
                </label>
                <div
                  className={inputWrapClass}
                  style={{ background: 'var(--panel-bg)', borderColor: 'var(--hairline)' }}
                >
                  <input
                    id="db-host"
                    type="text"
                    value={dbHost}
                    onChange={(event) => {
                      setDbHost(event.target.value)
                      setTestSuccess('')
                    }}
                    placeholder={t('setup.dbHostPlaceholder')}
                    className="min-w-0 flex-1 bg-transparent px-3.5 py-2.5 text-[14px] outline-none focus-visible:outline-none ink-primary"
                  />
                </div>
                <p className="mt-1.5 text-[12px] leading-relaxed ink-muted">
                  {t('setup.dbHostHint')}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="db-port" className="mb-1.5 block text-[12px] ink-secondary">
                    {t('setup.dbPort')}
                  </label>
                  <div
                    className={inputWrapClass}
                    style={{ background: 'var(--panel-bg)', borderColor: 'var(--hairline)' }}
                  >
                    <input
                      id="db-port"
                      type="number"
                      min="1"
                      max="65535"
                      value={dbPort}
                      onChange={(event) => {
                        setDbPort(event.target.value)
                        setTestSuccess('')
                      }}
                      className="min-w-0 flex-1 bg-transparent px-3.5 py-2.5 text-[14px] tabular-nums outline-none focus-visible:outline-none ink-primary"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="db-name" className="mb-1.5 block text-[12px] ink-secondary">
                    {t('setup.dbName')}
                  </label>
                  <div
                    className={inputWrapClass}
                    style={{ background: 'var(--panel-bg)', borderColor: 'var(--hairline)' }}
                  >
                    <input
                      id="db-name"
                      type="text"
                      value={dbName}
                      onChange={(event) => {
                        setDbName(event.target.value)
                        setTestSuccess('')
                      }}
                      className="min-w-0 flex-1 bg-transparent px-3.5 py-2.5 text-[14px] outline-none focus-visible:outline-none ink-primary"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="db-user" className="mb-1.5 block text-[12px] ink-secondary">
                    {t('setup.dbUser')}
                  </label>
                  <div
                    className={inputWrapClass}
                    style={{ background: 'var(--panel-bg)', borderColor: 'var(--hairline)' }}
                  >
                    <input
                      id="db-user"
                      type="text"
                      value={dbUser}
                      onChange={(event) => {
                        setDbUser(event.target.value)
                        setTestSuccess('')
                      }}
                      className="min-w-0 flex-1 bg-transparent px-3.5 py-2.5 text-[14px] outline-none focus-visible:outline-none ink-primary"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="db-pass" className="mb-1.5 block text-[12px] ink-secondary">
                    {t('setup.dbPassword')}
                  </label>
                  <div
                    className={inputWrapClass}
                    style={{ background: 'var(--panel-bg)', borderColor: 'var(--hairline)' }}
                  >
                    <input
                      id="db-pass"
                      type={showDbPwd ? 'text' : 'password'}
                      autoComplete="off"
                      value={dbPassword}
                      onChange={(event) => {
                        setDbPassword(event.target.value)
                        setTestSuccess('')
                      }}
                      placeholder={t('setup.dbPasswordPlaceholder')}
                      className="min-w-0 flex-1 bg-transparent py-2.5 pl-3.5 pr-1 text-[14px] outline-none focus-visible:outline-none ink-primary"
                    />
                    <button
                      type="button"
                      onClick={() => setShowDbPwd((v) => !v)}
                      aria-label={showDbPwd ? t('setup.hideDbPassword') : t('setup.showDbPassword')}
                      className="flex h-10 w-10 shrink-0 items-center justify-center ink-muted active:opacity-60"
                    >
                      <EyeIcon open={showDbPwd} />
                    </button>
                  </div>
                </div>
              </div>

              {/* 地图引擎配置：默认选中免 Key 全球地图，选择高德后再展开密钥输入框 */}
              <div className="pt-3 hairline-t">
                <div className="mb-2 text-[12px] font-medium ink-secondary">
                  {t('setup.mapSectionTitle')}
                </div>
                <div className="space-y-2">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={mapProvider === 'osm'}
                    onClick={() => setMapProvider('osm')}
                    className="flex w-full items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-left transition-colors"
                    style={{
                      background: 'var(--panel-bg)',
                      borderColor:
                        mapProvider === 'osm' ? 'var(--ink-primary)' : 'var(--hairline)',
                    }}
                  >
                    <span
                      className="mt-1 inline-block h-3.5 w-3.5 shrink-0 rounded-full border-2"
                      style={{
                        borderColor:
                          mapProvider === 'osm' ? 'var(--ink-primary)' : 'var(--ink-muted)',
                        background:
                          mapProvider === 'osm' ? 'var(--ink-primary)' : 'transparent',
                        boxShadow:
                          mapProvider === 'osm' ? 'inset 0 0 0 2.5px var(--panel-bg)' : 'none',
                      }}
                    />
                    <span className="min-w-0">
                      <span className="block text-[12px] font-medium ink-primary">
                        {t('setup.mapOsmTitle')}
                      </span>
                      <span className="mt-0.5 block text-[11px] leading-relaxed ink-muted">
                        {t('setup.mapOsmDesc')}
                      </span>
                    </span>
                  </button>

                  <button
                    type="button"
                    role="radio"
                    aria-checked={mapProvider === 'amap'}
                    onClick={() => setMapProvider('amap')}
                    className="flex w-full items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-left transition-colors"
                    style={{
                      background: 'var(--panel-bg)',
                      borderColor:
                        mapProvider === 'amap' ? 'var(--ink-primary)' : 'var(--hairline)',
                    }}
                  >
                    <span
                      className="mt-1 inline-block h-3.5 w-3.5 shrink-0 rounded-full border-2"
                      style={{
                        borderColor:
                          mapProvider === 'amap' ? 'var(--ink-primary)' : 'var(--ink-muted)',
                        background:
                          mapProvider === 'amap' ? 'var(--ink-primary)' : 'transparent',
                        boxShadow:
                          mapProvider === 'amap' ? 'inset 0 0 0 2.5px var(--panel-bg)' : 'none',
                      }}
                    />
                    <span className="min-w-0">
                      <span className="block text-[12px] font-medium ink-primary">
                        {t('setup.mapAmapTitle')}
                      </span>
                      <span className="mt-0.5 block text-[11px] leading-relaxed ink-muted">
                        {t('setup.mapAmapDesc')}
                      </span>
                    </span>
                  </button>
                </div>

                {mapProvider === 'amap' ? (
                  <div className="mt-3 space-y-2.5 text-[12px]">
                    <p className="text-[11px] ink-muted">{t('setup.amapHint')}</p>
                    <div>
                      <label htmlFor="setup-amap-js" className="mb-1 block text-[11px] ink-muted">
                        {t('setup.amapJsKey')}
                      </label>
                      <input
                        id="setup-amap-js"
                        aria-label={t('setup.amapJsKey')}
                        value={jsKey}
                        onChange={(event) => setJsKey(event.target.value)}
                        placeholder={t('setup.amapJsKeyPlaceholder')}
                        autoComplete="off"
                        className="w-full rounded-lg border px-3.5 py-2.5 text-[14px] outline-none ink-primary"
                        style={{ background: 'var(--panel-bg)', borderColor: 'var(--hairline)' }}
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="setup-amap-security"
                        className="mb-1 block text-[11px] ink-muted"
                      >
                        {t('setup.amapSecurity')}
                      </label>
                      <input
                        id="setup-amap-security"
                        aria-label={t('setup.amapSecurity')}
                        value={security}
                        onChange={(event) => setSecurity(event.target.value)}
                        placeholder={t('setup.amapSecurityPlaceholder')}
                        autoComplete="off"
                        className="w-full rounded-lg border px-3.5 py-2.5 text-[14px] outline-none ink-primary"
                        style={{ background: 'var(--panel-bg)', borderColor: 'var(--hairline)' }}
                      />
                    </div>
                    <div>
                      <label htmlFor="setup-amap-web" className="mb-1 block text-[11px] ink-muted">
                        {t('setup.amapWebKey')}
                      </label>
                      <input
                        id="setup-amap-web"
                        aria-label={t('setup.amapWebKey')}
                        value={webKey}
                        onChange={(event) => setWebKey(event.target.value)}
                        placeholder={t('setup.amapWebKeyPlaceholder')}
                        autoComplete="off"
                        className="w-full rounded-lg border px-3.5 py-2.5 text-[14px] outline-none ink-primary"
                        style={{ background: 'var(--panel-bg)', borderColor: 'var(--hairline)' }}
                      />
                    </div>
                  </div>
                ) : null}
              </div>

              {testSuccess ? (
                <p
                  role="status"
                  className="text-[12px] font-medium"
                  style={{ color: 'var(--accent-green-text)' }}
                >
                  {testSuccess}
                </p>
              ) : null}

              {error ? (
                <p role="alert" className="text-[12px]" style={{ color: 'var(--accent-red-text)' }}>
                  {error}
                </p>
              ) : null}

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  disabled={testing || saving}
                  onClick={handleTestDb}
                  className="btn-secondary inline-grid h-[46px] flex-1 place-items-center rounded-full px-3 text-[14px] font-medium transition-opacity duration-150 active:opacity-70"
                >
                  <span className={`col-start-1 row-start-1 whitespace-nowrap ${testing ? 'invisible' : ''}`}>
                    {t('setup.testBtn')}
                  </span>
                  <span
                    aria-hidden={!testing}
                    className={`col-start-1 row-start-1 inline-flex items-center gap-1.5 whitespace-nowrap ${testing ? '' : 'invisible'}`}
                  >
                    <span className="h-3.5 w-3.5 animate-spin rounded-full border-[1.5px] border-current border-t-transparent" />
                    <span>{t('setup.testing')}</span>
                  </span>
                </button>
                <button
                  type="submit"
                  disabled={saving || testing}
                  className="btn-primary inline-grid h-[46px] flex-[1.3] place-items-center rounded-full px-3 text-[14px] font-medium transition-opacity duration-150 active:opacity-80"
                >
                  <span className={`col-start-1 row-start-1 whitespace-nowrap ${saving ? 'invisible' : ''}`}>
                    {t('setup.saveEnter')}
                  </span>
                  <span
                    aria-hidden={!saving}
                    className={`col-start-1 row-start-1 inline-flex items-center gap-1.5 whitespace-nowrap ${saving ? '' : 'invisible'}`}
                  >
                    <span className="h-3.5 w-3.5 animate-spin rounded-full border-[1.5px] border-current border-t-transparent" />
                    <span>{t('common.saving')}</span>
                  </span>
                </button>
              </div>

              <div className="pt-2 text-center">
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
                  <span>{t('demo.enterFromSetup')}</span>
                  <span aria-hidden="true">→</span>
                </button>
              </div>
            </form>
          </div>
        )}
      </div>

      <footer className="mt-auto pt-4 text-center text-[12px] ink-muted">
        {t('setup.footer')}
      </footer>
    </main>
  )
}

export default function SetupPage() {
  return (
    <Suspense>
      <SetupWizardInner />
    </Suspense>
  )
}
