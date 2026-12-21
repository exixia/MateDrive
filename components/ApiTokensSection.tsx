'use client'

import { useEffect, useState } from 'react'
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
      '# MateDrive 只读数据 API 对接说明',
      '',
      `- 服务地址：${baseUrl}`,
      `- 鉴权请求头：Authorization: Bearer ${token}`,
      '- 权限边界：严格只读（仅允许 GET/HEAD），禁止修改配置或写入数据。',
      `- 坐标系说明：/api/trips/{id} 默认跟随当前地图源输出 ${defaultCoord.toUpperCase()}（可通过 ?coord=wgs84 或 ?coord=gcj02 显式覆盖，响应顶层会返回 coordSystem 字段）。`,
      '',
      '## 可用只读接口（全部返回 JSON，可选 ?carId=<id> 切换车辆）',
      `- GET ${baseUrl}/api/vehicles                # 车辆列表（id / 车型 / 车漆）`,
      `- GET ${baseUrl}/api/status                  # 实时状态（电量 / 续航 / 胎压 / 温度 / 驻车掉电）`,
      `- GET ${baseUrl}/api/charges?preset=all      # 充电汇总与记录（preset: month|3m|year|all 或 from/to）`,
      `- GET ${baseUrl}/api/charges/{id}            # 单次充电详情、功率/电量曲线与分时账单`,
      `- GET ${baseUrl}/api/trips?preset=month      # 行程列表`,
      `- GET ${baseUrl}/api/trips/{id}?maxPoints=160&coord=${defaultCoord} # 单次行程详情与逐点经纬度/速度/海拔/功率轨迹（maxPoints 最高 1000）`,
      `- GET ${baseUrl}/api/trips/{id}/score        # 单次行程驾驶效率评分`,
      `- GET ${baseUrl}/api/analytics?preset=month  # 周期能耗、温区分布与驾驶评分汇总`,
      `- GET ${baseUrl}/api/footprint?preset=all    # 城市足迹与跨城路线统计`,
      `- GET ${baseUrl}/api/battery-health          # 电池健康 SOH 与历史衰减样本`,
      `- GET ${baseUrl}/api/recap?period=last_12m   # 年度/阶段用车回顾（period: YYYY|last_12m|all）`,
      `- GET ${baseUrl}/api/geofences               # 地理围栏列表`,
      '',
      '## 快速验证示例',
      `curl -H "Authorization: Bearer ${token}" "${baseUrl}/api/status"`,
    ].join('\n')
  }

  return [
    '# MateDrive Read-Only API Guide',
    '',
    `- Base URL: ${baseUrl}`,
    `- Auth Header: Authorization: Bearer ${token}`,
    '- Scope: Strictly read-only (GET/HEAD only); config & write endpoints are blocked.',
    `- Coordinates: /api/trips/{id} defaults to ${defaultCoord.toUpperCase()} (following your map provider; override with ?coord=wgs84 or ?coord=gcj02; response includes coordSystem).`,
    '',
    '## Available Read-Only Endpoints (JSON, optional ?carId=<id>)',
    `- GET ${baseUrl}/api/vehicles                # Vehicle list (id / model / paint)`,
    `- GET ${baseUrl}/api/status                  # Live status (SoC / range / TPMS / temps / drain)`,
    `- GET ${baseUrl}/api/charges?preset=all      # Charging summary & sessions (preset: month|3m|year|all)`,
    `- GET ${baseUrl}/api/charges/{id}            # Single charge detail, power/SoC curve & tariff breakdown`,
    `- GET ${baseUrl}/api/trips?preset=month      # Trip list`,
    `- GET ${baseUrl}/api/trips/{id}?maxPoints=160&coord=${defaultCoord} # Trip detail & per-point lat/lng/speed/elevation/power samples (maxPoints up to 1000)`,
    `- GET ${baseUrl}/api/trips/{id}/score        # Driving efficiency score for a trip`,
    `- GET ${baseUrl}/api/analytics?preset=month  # Period efficiency, temp buckets & driving scores`,
    `- GET ${baseUrl}/api/footprint?preset=all    # City footprints & intercity routes`,
    `- GET ${baseUrl}/api/battery-health          # Battery health (SoH) & degradation curve`,
    `- GET ${baseUrl}/api/recap?period=last_12m   # Annual / period recap (period: YYYY|last_12m|all)`,
    `- GET ${baseUrl}/api/geofences               # Geofence list`,
    '',
    '## Quick Test',
    `curl -H "Authorization: Bearer ${token}" "${baseUrl}/api/status"`,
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
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [freshToken, setFreshToken] = useState<{ token: string; name: string } | null>(null)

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
      setFreshToken({ token: data.token, name: data.item?.name || trimmed })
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
      setConfirmDeleteId(null)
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
              {/* 单次明文展示区（仅刚生成时显示） */}
              {freshToken ? (
                <div
                  className="space-y-2.5 rounded-xl px-3.5 py-3"
                  style={{ background: 'var(--surface-tint)' }}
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
                      onClick={() => handleCopyToken(freshToken.token)}
                      className="btn-primary min-h-[34px] rounded-full px-3.5 py-1.5 text-[12.5px] font-medium active:opacity-80"
                    >
                      {t('settings.apiTokensCopyToken')}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopyGuide(freshToken.token)}
                      className="btn-secondary min-h-[34px] rounded-full px-3.5 py-1.5 text-[12.5px] font-medium active:opacity-70"
                    >
                      {t('settings.apiTokensCopyGuide')}
                    </button>
                  </div>
                </div>
              ) : null}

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
                    const isDeleting = confirmDeleteId === item.id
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

                          {isDeleting ? (
                            <div className="flex shrink-0 items-center gap-1.5">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setConfirmDeleteId(null)}
                                className="min-h-[32px] rounded-full px-2.5 text-[12px] ink-muted active:opacity-60"
                              >
                                {t('common.cancel')}
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleDelete(item.id)}
                                className="min-h-[32px] rounded-full px-3 text-[12px] font-medium active:opacity-70"
                                style={{
                                  background: 'var(--accent-red-soft)',
                                  color: 'var(--accent-red-text)',
                                }}
                              >
                                {t('settings.apiTokensConfirmDelete')}
                              </button>
                            </div>
                          ) : (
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
                                onClick={() => setConfirmDeleteId(item.id)}
                                className="min-h-[32px] px-1.5 text-[12.5px] transition-opacity duration-150 active:opacity-60 disabled:opacity-40"
                                style={{ color: 'var(--accent-red-text)' }}
                              >
                                {t('settings.apiTokensDeleteBtn')}
                              </button>
                            </div>
                          )}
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
    </section>
  )
}
