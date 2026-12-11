'use client'

import { FormEvent, Suspense, useEffect, useState } from 'react'
import Image from 'next/image'
import { useRouter, useSearchParams } from 'next/navigation'
import { clearClientCaches } from '@/lib/client-cache'

interface SetupStatusPayload {
  mustChangePassword: boolean
  dbConfigured: boolean
  usingEnvDb: boolean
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
  const queryStep = searchParams.get('step')

  const [loading, setLoading] = useState(true)
  const [step, setStep] = useState<'password' | 'db'>(
    queryStep === 'db' ? 'db' : 'password'
  )

  // Step 1: 修改初始密码
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPwd, setShowPwd] = useState(false)

  // Step 2: 数据库与可选高德密钥
  const [dbHost, setDbHost] = useState('database')
  const [dbPort, setDbPort] = useState('5432')
  const [dbName, setDbName] = useState('teslamate')
  const [dbUser, setDbUser] = useState('teslamate')
  const [dbPassword, setDbPassword] = useState('')
  const [showDbPwd, setShowDbPwd] = useState(false)

  const [amapOpen, setAmapOpen] = useState(false)
  const [jsKey, setJsKey] = useState('')
  const [security, setSecurity] = useState('')
  const [webKey, setWebKey] = useState('')

  const [testing, setTesting] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [testSuccess, setTestSuccess] = useState('')

  useEffect(() => {
    let cancelled = false
    fetch('/api/setup/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: SetupStatusPayload | null) => {
        if (cancelled || !data) return
        if (!data.mustChangePassword && data.dbConfigured) {
          router.replace('/')
          return
        }
        setStep(data.mustChangePassword ? 'password' : 'db')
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
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => undefined)
    router.replace('/login')
    router.refresh()
  }

  async function handleSubmitPassword(event: FormEvent) {
    event.preventDefault()
    setError('')
    if (newPassword.length < 6) {
      setError('新密码至少需要 6 位')
      return
    }
    if (newPassword !== confirmPassword) {
      setError('两次输入的密码不一致')
      return
    }
    setSaving(true)
    try {
      const response = await fetch('/api/setup/password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: newPassword }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        setError(typeof data.error === 'string' ? data.error : '修改密码失败')
        return
      }
      clearClientCaches()
      router.replace('/login?changed=1')
      router.refresh()
    } catch {
      setError('修改密码失败，请检查网络')
    } finally {
      setSaving(false)
    }
  }

  async function handleTestDb() {
    setError('')
    setTestSuccess('')
    setTesting(true)
    try {
      const response = await fetch('/api/setup/test-db', {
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
        setError(typeof data.error === 'string' ? data.error : '连接测试失败')
        return
      }
      setTestSuccess(`连接成功 · 已检测到 ${data.carCount ?? 0} 辆车`)
    } catch {
      setError('测试连接失败，请检查服务状态')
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
      const response = await fetch('/api/setup/db', {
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
          amap:
            jsKey.trim() || security.trim() || webKey.trim()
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
        setError(typeof data.error === 'string' ? data.error : '保存数据库配置失败')
        return
      }
      clearClientCaches()
      router.replace('/')
      router.refresh()
    } catch {
      setError('保存失败，请检查网络连接')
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
      {/* 顶部极简步骤栏 */}
      <header className="mx-auto flex w-full max-w-[440px] items-center justify-between py-2">
        <div className="flex items-center gap-2 text-[12px] tabular-nums ink-muted">
          <span className="inline-flex items-center gap-1.5 font-semibold ink-primary">
            <Image
              src="/logo.svg"
              alt=""
              width={20}
              height={20}
              unoptimized
              className="h-5 w-5 shrink-0"
            />
            <span>MateDrive</span>
          </span>
          <span>·</span>
          <span>{step === 'password' ? '步骤 1 / 2' : '步骤 2 / 2'}</span>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="px-2 py-1 text-[12px] ink-muted active:opacity-60"
        >
          退出
        </button>
      </header>

      <div className="my-auto mx-auto w-full max-w-[440px] py-6">
        {loading ? (
          <p className="py-12 text-center text-[14px] ink-muted">正在检查初始化状态…</p>
        ) : step === 'password' ? (
          <div>
            <h1 className="text-[22px] font-semibold ink-primary">
              修改初始访问密码
            </h1>
            <p className="mt-1.5 text-[12px] leading-relaxed ink-muted">
              首次使用内置密码登录后请设置个人密码；保存后将退出当前会话，请使用新密码重新登录。
            </p>

            <form onSubmit={handleSubmitPassword} className="mt-7 space-y-4">
              <div>
                <label htmlFor="new-password" className="mb-1.5 block text-[12px] ink-secondary">
                  新密码（至少 6 位）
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
                    placeholder="输入新密码"
                    className="min-w-0 flex-1 bg-transparent py-3 pl-3.5 pr-1 text-[14px] outline-none focus-visible:outline-none ink-primary"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPwd((v) => !v)}
                    aria-label={showPwd ? '隐藏密码' : '显示密码'}
                    className="flex h-11 w-11 shrink-0 items-center justify-center ink-muted active:opacity-60"
                  >
                    <EyeIcon open={showPwd} />
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="confirm-password" className="mb-1.5 block text-[12px] ink-secondary">
                  确认新密码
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
                    placeholder="再次输入新密码"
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
                {saving ? '正在保存…' : '保存新密码并重新登录'}
              </button>
            </form>
          </div>
        ) : (
          <div>
            <h1 className="text-[22px] font-semibold ink-primary">
              连接 TeslaMate 数据库
            </h1>
            <p className="mt-1.5 text-[12px] leading-relaxed ink-muted">
              填写 TeslaMate 的 PostgreSQL 连接信息，对 TeslaMate 原表零侵入；保存后立即生效，无需重启容器。
            </p>

            <form onSubmit={handleSaveDb} className="mt-6 space-y-4">
              <div>
                <label htmlFor="db-host" className="mb-1.5 block text-[12px] ink-secondary">
                  主机地址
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
                    placeholder="database 或 NAS 局域网 IP"
                    className="min-w-0 flex-1 bg-transparent px-3.5 py-2.5 text-[14px] outline-none focus-visible:outline-none ink-primary"
                  />
                </div>
                <p className="mt-1.5 text-[12px] leading-relaxed ink-muted">
                  与 TeslaMate 在同一 Compose 下填 <code className="ink-secondary">database</code>；若在 NAS 界面单独创建容器，请填 NAS 局域网 IP（需暴露 5432 端口）或加入同一 Docker 网络。
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="db-port" className="mb-1.5 block text-[12px] ink-secondary">
                    端口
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
                    数据库名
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
                    用户名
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
                    数据库密码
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
                      placeholder="输入密码"
                      className="min-w-0 flex-1 bg-transparent py-2.5 pl-3.5 pr-1 text-[14px] outline-none focus-visible:outline-none ink-primary"
                    />
                    <button
                      type="button"
                      onClick={() => setShowDbPwd((v) => !v)}
                      aria-label={showDbPwd ? '隐藏数据库密码' : '显示数据库密码'}
                      className="flex h-10 w-10 shrink-0 items-center justify-center ink-muted active:opacity-60"
                    >
                      <EyeIcon open={showDbPwd} />
                    </button>
                  </div>
                </div>
              </div>

              {/* 可折叠的高德地图密钥选填 */}
              <div className="pt-2 hairline-t">
                <button
                  type="button"
                  onClick={() => setAmapOpen((v) => !v)}
                  className="flex min-h-[36px] w-full items-center justify-between py-1.5 text-left text-[12px]"
                >
                  <span className="font-medium ink-secondary">高德地图密钥（选填）</span>
                  <span className="text-[12px] ink-muted">{amapOpen ? '收起 ▴' : '展开 ▾'}</span>
                </button>
                {amapOpen ? (
                  <div className="mt-2.5 space-y-2.5 text-[12px]">
                    <p className="text-[12px] ink-muted">
                      不填也能先看车况和充电曲线，后续随时可在设置页补充地图与地名解析密钥。
                    </p>
                    <div>
                      <label htmlFor="setup-amap-js" className="mb-1 block text-[11px] ink-muted">
                        JS API Key
                      </label>
                      <input
                        id="setup-amap-js"
                        aria-label="高德 JS API Key"
                        value={jsKey}
                        onChange={(event) => setJsKey(event.target.value)}
                        placeholder="输入 JS API Key"
                        autoComplete="off"
                        className="w-full rounded-lg border px-3.5 py-2.5 text-[14px] outline-none ink-primary"
                        style={{ background: 'var(--panel-bg)', borderColor: 'var(--hairline)' }}
                      />
                    </div>
                    <div>
                      <label htmlFor="setup-amap-security" className="mb-1 block text-[11px] ink-muted">
                        安全密钥 jscode
                      </label>
                      <input
                        id="setup-amap-security"
                        aria-label="高德安全密钥 jscode"
                        value={security}
                        onChange={(event) => setSecurity(event.target.value)}
                        placeholder="输入安全密钥 jscode"
                        autoComplete="off"
                        className="w-full rounded-lg border px-3.5 py-2.5 text-[14px] outline-none ink-primary"
                        style={{ background: 'var(--panel-bg)', borderColor: 'var(--hairline)' }}
                      />
                    </div>
                    <div>
                      <label htmlFor="setup-amap-web" className="mb-1 block text-[11px] ink-muted">
                        Web 服务 Key
                      </label>
                      <input
                        id="setup-amap-web"
                        aria-label="高德 Web 服务 Key"
                        value={webKey}
                        onChange={(event) => setWebKey(event.target.value)}
                        placeholder="输入 Web 服务 Key"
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
                  className="btn-secondary flex h-[46px] flex-1 items-center justify-center rounded-full text-[14px] font-medium transition-opacity active:opacity-70"
                >
                  {testing ? '测试中…' : '测试连接'}
                </button>
                <button
                  type="submit"
                  disabled={saving || testing}
                  className="btn-primary flex h-[46px] flex-[1.3] items-center justify-center rounded-full text-[14px] font-medium transition-opacity active:opacity-80"
                >
                  {saving ? '保存中…' : '保存并进入'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>

      <footer className="mt-auto pt-4 text-center text-[12px] ink-muted">
        MateDrive · 本地配置持久化于 /app/data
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
