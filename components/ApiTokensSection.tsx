'use client'

import { useEffect, useRef, useState } from 'react'
import { usePreferences } from '@/components/PreferencesProvider'
import { withBasePath } from '@/lib/base-path'

interface PublicApiToken {
  id: string
  name: string
  masked: string
  enabled: boolean
  createdAt: string
  lastUsedAt: string | null
}

interface ApiTokensSectionProps {
  onToast: (message: string) => void
}

async function copyText(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      // fallback below
    }
  }
  try {
    const textarea = document.createElement('textarea')
    textarea.value = text
    textarea.setAttribute('readonly', '')
    textarea.style.position = 'fixed'
    textarea.style.opacity = '0'
    document.body.appendChild(textarea)
    textarea.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(textarea)
    return ok
  } catch {
    return false
  }
}

function buildAgentGuide(
  origin: string,
  token: string,
  locale: string,
  defaultCoord: 'gcj02' | 'wgs84'
): string {
  const baseUrl = `${origin}${withBasePath('')}`.replace(/\/+$/, '')
  const isZh = locale === 'zh' || locale === 'zh-TW'
  if (isZh) {
    return [
      '请作为我的 MateDrive 车辆数据分析助手接入我的自托管 MateDrive 实例（严格只读）：',
      '',
      `- 鉴权请求头：Authorization: Bearer ${token}`,
      `- 参考入口：${baseUrl}（如你通过 Tailscale、反向代理或其他网络环境访问，请使用你实际可连通的 MateDrive 入口地址 <BASE_URL> 拼接路径）`,
      `- 默认坐标系：${defaultCoord.toUpperCase()}（可通过 ?coord=gcj02|wgs84 覆盖）`,
      '',
      '接入步骤：',
      '1. 请先请求 GET <BASE_URL>/api/docs 读取最新的完整只读接口文档（共 16 个只读接口，含日期范围 from/to、日汇总、驻车/哨兵掉电、软件更新、行程与充电坐标等全部参数与返回字段；传 ?format=json 可获取 JSON 版）；',
      '2. 阅读文档后，直接按我的需求调用对应的只读 GET 接口进行分析。',
    ].join('\n')
  }

  return [
    'Please connect to my self-hosted MateDrive instance as my read-only vehicle data analyst:',
    '',
    `- Auth Header: Authorization: Bearer ${token}`,
    `- Reference URL: ${baseUrl} (if you reach MateDrive via Tailscale, reverse proxy, or another network, substitute your actual reachable <BASE_URL> when building requests)`,
    `- Default Coordinates: ${defaultCoord.toUpperCase()} (override via ?coord=gcj02|wgs84)`,
    '',
    'Steps:',
    '1. First call GET <BASE_URL>/api/docs to read the live read-only API specification (16 GET endpoints including from/to date filtering, daily summaries, parking/sentry drain, OTA updates, trip & charge coordinates; append ?format=json for JSON).',
    '2. Then query the appropriate read-only endpoints to answer my questions.',
  ].join('\n')
}

export default function ApiTokensSection({ onToast }: ApiTokensSectionProps) {
  const { t, locale, units, formatDateTime } = usePreferences()
  const mapProvider = units.mapProvider
  const defaultCoord: 'gcj02' | 'wgs84' = mapProvider === 'amap' ? 'gcj02' : 'wgs84'
  const [expanded, setExpanded] = useState(false)
  const [tokens, setTokens] = useState<PublicApiToken[]>([])
  const [maxTokens, setMaxTokens] = useState(10)
  const [demoDisabled, setDemoDisabled] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [nameInput, setNameInput] = useState('')
  const [acknowledged, setAcknowledged] = useState(false)
  const [creating, setCreating] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<PublicApiToken | null>(null)
  const [freshToken, setFreshToken] = useState<{ id: string; token: string; name: string } | null>(null)
  const freshTokenRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!pendingDelete) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && busyId !== pendingDelete.id) {
        setPendingDelete(null)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [pendingDelete, busyId])

  useEffect(() => {
    if (!freshToken || !freshTokenRef.current) return
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    freshTokenRef.current.scrollIntoView({
      behavior: reducedMotion ? 'auto' : 'smooth',
      block: 'nearest',
    })
  }, [freshToken])

  useEffect(() => {
    let cancelled = false
    fetch(withBasePath('/api/api-tokens'), { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            tokens?: PublicApiToken[]
            maxTokens?: number
            demoDisabled?: boolean
          } | null
        ) => {
          if (cancelled || !data) return
          setTokens(Array.isArray(data.tokens) ? data.tokens : [])
          if (typeof data.maxTokens === 'number') setMaxTokens(data.maxTokens)
          setDemoDisabled(Boolean(data.demoDisabled))
          setLoaded(true)
        }
      )
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [])

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault()
    const trimmed = nameInput.trim()
    if (!trimmed) {
      onToast(t('settings.apiTokensNameRequired'))
      return
    }
    if (!acknowledged) {
      onToast(t('settings.apiTokensAckRequired'))
      return
    }
    setCreating(true)
    try {
      const res = await fetch(withBasePath('/api/api-tokens'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: trimmed }),
      })
      const data = (await res.json().catch(() => ({}))) as {
        token?: string
        item?: PublicApiToken
        tokens?: PublicApiToken[]
        error?: string
      }
      if (!res.ok || !data.token) {
        onToast(data.error || t('common.saveFailed'))
        return
      }
      if (Array.isArray(data.tokens)) setTokens(data.tokens)
      setFreshToken({
        id: data.item?.id || '',
        token: data.token,
        name: data.item?.name || trimmed,
      })
      setNameInput('')
      setAcknowledged(false)
      onToast(t('settings.apiTokensCreated'))
    } finally {
      setCreating(false)
    }
  }

  async function handleToggleEnabled(item: PublicApiToken) {
    setBusyId(item.id)
    try {
      const nextEnabled = !item.enabled
      const res = await fetch(withBasePath(`/api/api-tokens/${item.id}`), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: nextEnabled }),
      })
      const data = (await res.json().catch(() => ({}))) as {
        tokens?: PublicApiToken[]
        error?: string
      }
      if (!res.ok) {
        onToast(data.error || t('common.saveFailed'))
        return
      }
      if (Array.isArray(data.tokens)) setTokens(data.tokens)
      onToast(nextEnabled ? t('settings.apiTokensResumed') : t('settings.apiTokensPaused'))
    } finally {
      setBusyId(null)
    }
  }

  async function handleDelete(id: string) {
    setBusyId(id)
    try {
      const res = await fetch(withBasePath(`/api/api-tokens/${id}`), {
        method: 'DELETE',
      })
      const data = (await res.json().catch(() => ({}))) as {
        tokens?: PublicApiToken[]
        error?: string
      }
      if (!res.ok) {
        onToast(data.error || t('common.saveFailed'))
        return
      }
      if (Array.isArray(data.tokens)) setTokens(data.tokens)
      setFreshToken((prev) => (prev && prev.id === id ? null : prev))
      setPendingDelete(null)
      onToast(t('settings.apiTokensDeleted'))
    } finally {
      setBusyId(null)
    }
  }

  async function handleCopyToken(value: string) {
    const ok = await copyText(value)
    onToast(ok ? t('settings.apiTokensCopied') : t('settings.apiTokensCopyFailed'))
  }

  async function handleCopyGuide(tokenValue: string) {
    const origin = typeof window !== 'undefined' ? window.location.origin : ''
    const guide = buildAgentGuide(origin, tokenValue, locale, defaultCoord)
    const ok = await copyText(guide)
    onToast(ok ? t('settings.apiTokensGuideCopied') : t('settings.apiTokensCopyFailed'))
  }

  const activeCount = tokens.filter((item) => item.enabled).length
  const summaryLabel = expanded
    ? t('common.collapse')
    : !loaded
      ? t('settings.apiTokensManage')
      : activeCount > 0
        ? t('settings.apiTokensActiveCount', { count: activeCount })
        : tokens.length > 0
          ? t('settings.apiTokensAllPaused')
          : t('settings.apiTokensNone')

  return (
    <section className="py-4 text-[15px] hairline-b">
      <button
        type="button"
        onClick={() => setExpanded((open) => !open)}
        className="flex min-h-[44px] w-full items-center justify-between py-1.5 text-left"
      >
        <span className="font-medium ink-primary">{t('settings.apiTokensTitle')}</span>
        <span className="text-[13px] tabular-nums ink-muted">{summaryLabel}</span>
      </button>

      {expanded ? (
        <div className="space-y-4 pt-2.5 text-[13px]">
          <p className="leading-relaxed ink-muted">{t('settings.apiTokensDesc')}</p>

          {demoDisabled ? (
            <p className="rounded-xl px-3.5 py-2.5 leading-relaxed ink-secondary" style={{ background: 'var(--surface-tint)' }}>
              {t('settings.apiTokensDemoHint')}
            </p>
          ) : (
            <>
              {/* 坐标系规则与数据开放范围告知（生成前需确认） */}
              <div
                className="space-y-2 rounded-xl px-3.5 py-3 text-[12.5px] leading-relaxed"
                style={{ background: 'var(--surface-tint)' }}
              >
                <div className="font-medium ink-primary">{t('settings.apiTokensScopeTitle')}</div>
                <ul className="space-y-1 pl-4 list-disc ink-secondary">
                  <li>{t('settings.apiTokensScopeLive')}</li>
                  <li>{t('settings.apiTokensScopeTrips')}</li>
                  <li>{t('settings.apiTokensScopeCharges')}</li>
                </ul>
                <p className="ink-muted">
                  {mapProvider === 'amap'
                    ? t('settings.apiTokensCoordAmap')
                    : t('settings.apiTokensCoordOsm')}
                </p>
                <p className="ink-muted">{t('settings.apiTokensScopeBlocked')}</p>
              </div>

              {/* 新建命名令牌表单（需勾选知情确认后方可生成） */}
              <form className="space-y-2.5" onSubmit={handleCreate}>
                <label className="flex cursor-pointer items-start gap-2.5 select-none">
                  <input
                    type="checkbox"
                    checked={acknowledged}
                    disabled={creating || tokens.length >= maxTokens}
                    onChange={(event) => setAcknowledged(event.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded accent-[var(--accent-sky)]"
                  />
                  <span className="text-[12.5px] leading-snug ink-secondary">
                    {t('settings.apiTokensAckLabel')}
                  </span>
                </label>

                <div className="flex gap-2">
                  <input
                    type="text"
                    maxLength={32}
                    value={nameInput}
                    disabled={creating || tokens.length >= maxTokens}
                    onChange={(event) => setNameInput(event.target.value)}
                    placeholder={t('settings.apiTokensNamePlaceholder')}
                    aria-label={t('settings.apiTokensNameLabel')}
                    className="min-w-0 flex-1 rounded-lg px-3 py-2 text-[14px] outline-none ink-primary disabled:opacity-50"
                    style={{ background: 'var(--surface-tint)' }}
                  />
                  <button
                    type="submit"
                    disabled={creating || !acknowledged || !nameInput.trim() || tokens.length >= maxTokens}
                    className="btn-primary inline-grid min-h-[38px] shrink-0 place-items-center rounded-full px-4 py-2 text-[13px] font-medium transition-opacity duration-150 active:opacity-80 disabled:opacity-45"
                  >
                    <span className={`col-start-1 row-start-1 whitespace-nowrap ${creating ? 'invisible' : ''}`}>
                      {t('settings.apiTokensCreateBtn')}
                    </span>
                    <span
                      aria-hidden={!creating}
                      className={`col-start-1 row-start-1 inline-flex items-center gap-1.5 whitespace-nowrap ${creating ? '' : 'invisible'}`}
                    >
                      <span className="h-3 w-3 animate-spin rounded-full border-[1.5px] border-current border-t-transparent" />
                      <span>{t('settings.apiTokensCreating')}</span>
                    </span>
                  </button>
                </div>
              </form>

              {/* 单次明文展示区（紧贴生成表单下方并自动滚动可见，关闭或刷新前可随时复制） */}
              {freshToken ? (
                <div
                  ref={freshTokenRef}
                  className="space-y-2.5 rounded-xl px-3.5 py-3"
                  style={{
                    background: 'var(--surface-tint)',
                    border: '1px solid var(--accent-sky)',
                  }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-medium" style={{ color: 'var(--accent-amber-text)' }}>
                      {t('settings.apiTokensOnceWarning', { name: freshToken.name })}
                    </span>
                    <button
                      type="button"
                      onClick={() => setFreshToken(null)}
                      className="shrink-0 text-[12px] ink-muted active:opacity-60"
                    >
                      {t('common.close')}
                    </button>
                  </div>
                  <div className="select-all break-all rounded-lg px-2.5 py-2 font-mono text-[12px] ink-primary" style={{ background: 'var(--canvas-bg)' }}>
                    {freshToken.token}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopyGuide(freshToken.token)}
                      className="btn-primary min-h-[34px] rounded-full px-3.5 py-1.5 text-[12.5px] font-medium active:opacity-80"
                    >
                      {t('settings.apiTokensCopyGuide')}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopyToken(freshToken.token)}
                      className="btn-secondary min-h-[34px] rounded-full px-3.5 py-1.5 text-[12.5px] font-medium active:opacity-70"
                    >
                      {t('settings.apiTokensCopyToken')}
                    </button>
                  </div>
                </div>
              ) : null}

              {tokens.length >= maxTokens ? (
                <p className="text-[12px] ink-muted">
                  {t('settings.apiTokensLimitHint', { max: maxTokens })}
                </p>
              ) : null}

              {/* 令牌列表 */}
              {tokens.length === 0 ? (
                <p className="py-2 text-[13px] ink-muted">{t('settings.apiTokensEmpty')}</p>
              ) : (
                <div className="divide-y" style={{ borderColor: 'var(--hairline)' }}>
                  {tokens.map((item) => {
                    const isBusy = busyId === item.id
                    return (
                      <div key={item.id} className="py-3 first:pt-1 last:pb-1">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span
                                aria-hidden="true"
                                className="inline-block h-1.5 w-1.5 shrink-0 rounded-full"
                                style={{
                                  background: item.enabled
                                    ? 'var(--accent-green)'
                                    : 'var(--ink-muted)',
                                }}
                              />
                              <span className="truncate text-[14px] font-medium ink-primary">
                                {item.name}
                              </span>
                              <span className="shrink-0 font-mono text-[12px] tabular-nums ink-muted">
                                {item.masked}
                              </span>
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] tabular-nums ink-muted">
                              <span>
                                {item.enabled
                                  ? t('settings.apiTokensStatusActive')
                                  : t('settings.apiTokensStatusPaused')}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>
                                {item.lastUsedAt
                                  ? t('settings.apiTokensLastUsed', {
                                      time: formatDateTime(item.lastUsedAt, { includeYear: false }),
                                    })
                                  : t('settings.apiTokensNeverUsed')}
                              </span>
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-2">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleToggleEnabled(item)}
                              className="min-h-[32px] px-1.5 text-[12.5px] font-medium transition-opacity duration-150 active:opacity-60 disabled:opacity-40"
                              style={{
                                color: item.enabled
                                  ? 'var(--ink-secondary)'
                                  : 'var(--accent-green-text)',
                              }}
                            >
                              {item.enabled
                                ? t('settings.apiTokensPauseBtn')
                                : t('settings.apiTokensResumeBtn')}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setPendingDelete(item)}
                              className="min-h-[32px] px-1.5 text-[12.5px] transition-opacity duration-150 active:opacity-60 disabled:opacity-40"
                              style={{ color: 'var(--accent-red-text)' }}
                            >
                              {t('settings.apiTokensDeleteBtn')}
                            </button>
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}

              {/* 随时可复制的 Agent 接口速查（不含明文密钥） */}
              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-[12px] ink-muted">{t('settings.apiTokensEndpointsHint')}</span>
                <button
                  type="button"
                  onClick={() => handleCopyGuide('<YOUR_API_TOKEN>')}
                  className="shrink-0 text-[12.5px] font-medium transition-opacity duration-150 active:opacity-60"
                  style={{ color: 'var(--accent-sky)' }}
                >
                  {t('settings.apiTokensCopyDocsBtn')}
                </button>
              </div>
            </>
          )}
        </div>
      ) : null}

      {/* 删除接入令牌确认弹窗（防止移动端原位连点误删） */}
      {pendingDelete ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-api-token-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 px-6 backdrop-blur-[2px]"
          onClick={() => {
            if (busyId !== pendingDelete.id) setPendingDelete(null)
          }}
        >
          <div
            className="w-full max-w-[340px] rounded-2xl p-5"
            style={{
              background: 'var(--canvas-bg)',
              border: '1px solid var(--hairline)',
              boxShadow: 'var(--sheet-highlight), 0 20px 44px rgba(0, 0, 0, 0.24)',
            }}
            onClick={(event) => event.stopPropagation()}
          >
            <h3 id="delete-api-token-title" className="text-[16px] font-semibold ink-primary">
              {t('settings.apiTokensDeleteModalTitle')}
            </h3>
            <p className="mt-2 text-[13px] leading-relaxed ink-secondary">
              {t('settings.apiTokensDeleteModalDesc', { name: pendingDelete.name })}
            </p>
            <div
              className="mt-3 inline-flex items-center gap-2 rounded-lg px-2.5 py-1.5 font-mono text-[12px] tabular-nums ink-muted"
              style={{ background: 'var(--surface-tint)' }}
            >
              <span>{pendingDelete.name}</span>
              <span aria-hidden="true">·</span>
              <span>{pendingDelete.masked}</span>
            </div>
            <div className="mt-5 flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={busyId === pendingDelete.id}
                onClick={() => setPendingDelete(null)}
                className="btn-secondary min-h-[38px] rounded-full px-4 py-2 text-[13px] font-medium transition-opacity duration-150 active:opacity-70 disabled:opacity-45"
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                disabled={busyId === pendingDelete.id}
                onClick={() => handleDelete(pendingDelete.id)}
                className="inline-grid min-h-[38px] place-items-center rounded-full px-4 py-2 text-[13px] font-medium transition-opacity duration-150 active:opacity-75 disabled:opacity-45"
                style={{
                  background: 'var(--accent-red-soft)',
                  color: 'var(--accent-red-text)',
                }}
              >
                <span
                  className={`col-start-1 row-start-1 whitespace-nowrap ${
                    busyId === pendingDelete.id ? 'invisible' : ''
                  }`}
                >
                  {t('settings.apiTokensConfirmDelete')}
                </span>
                <span
                  aria-hidden={busyId !== pendingDelete.id}
                  className={`col-start-1 row-start-1 inline-flex items-center gap-1.5 whitespace-nowrap ${
                    busyId === pendingDelete.id ? '' : 'invisible'
                  }`}
                >
                  <span className="h-3 w-3 animate-spin rounded-full border-[1.5px] border-current border-t-transparent" />
                  <span>{t('settings.apiTokensDeleting')}</span>
                </span>
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  )
}
