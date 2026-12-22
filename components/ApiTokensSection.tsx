'use client'

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { usePreferences } from '@/components/PreferencesProvider'
import { withBasePath } from '@/lib/base-path'

export type ApiTokenScope = 'base' | 'charging_parking' | 'location_trips'
export type ApiTokenExpiryPreset = '24h' | '7d' | '30d' | '90d' | 'never'

interface PublicApiToken {
  id: string
  name: string
  masked: string
  enabled: boolean
  expired: boolean
  createdAt: string
  lastUsedAt: string | null
  expiresAt: string | null
  scopes: ApiTokenScope[]
  allowedCarIds: number[] | null
}

interface VehicleOption {
  id: number
  name: string | null
  model: string | null
}

interface ApiTokensSectionProps {
  cars?: VehicleOption[]
  onToast: (message: string) => void
}

const REQUEST_TIMEOUT_MS = 12_000
const EXPIRY_PRESETS: readonly ApiTokenExpiryPreset[] = ['24h', '7d', '30d', '90d', 'never']

type FetchJsonOutcome<T> =
  | { kind: 'http'; ok: boolean; status: number; data: T }
  | { kind: 'network'; timedOut: boolean }

async function fetchJsonWithTimeout<T>(
  url: string,
  init: RequestInit = {},
  timeoutMs = REQUEST_TIMEOUT_MS
): Promise<FetchJsonOutcome<T>> {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(url, { ...init, signal: controller.signal })
    const data = (await res.json().catch(() => ({}))) as T
    return { kind: 'http', ok: res.ok, status: res.status, data }
  } catch (error) {
    const timedOut = error instanceof DOMException && error.name === 'AbortError'
    return { kind: 'network', timedOut }
  } finally {
    window.clearTimeout(timer)
  }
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
      '1. 请先请求 GET <BASE_URL>/api/docs 读取该令牌实际被授予的只读接口与权限范围（文档会自动隐藏未授权接口；传 ?format=json 可获取 JSON 版）；',
      '2. 仅调用文档中已授权的只读 GET 接口，切勿反复试探未授权接口，按我的需求直接分析回答。',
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
    '1. First call GET <BASE_URL>/api/docs to read the live read-only API spec tailored to this token\'s granted scopes and allowed vehicles (append ?format=json for JSON).',
    '2. Only call granted GET endpoints (do not probe disabled routes), then answer my questions.',
  ].join('\n')
}

export default function ApiTokensSection({ cars = [], onToast }: ApiTokensSectionProps) {
  const { t, locale, units, formatDateTime } = usePreferences()
  const mapProvider = units.mapProvider
  const defaultCoord: 'gcj02' | 'wgs84' = mapProvider === 'amap' ? 'gcj02' : 'wgs84'

  const [expanded, setExpanded] = useState(false)
  const [tokens, setTokens] = useState<PublicApiToken[]>([])
  const [maxTokens, setMaxTokens] = useState(10)
  const [demoDisabled, setDemoDisabled] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [nowMs, setNowMs] = useState<number>(0)

  // 创建流程状态（默认最小权限：仅基础统计 + 默认 30 天 + 全部车辆）
  const [nameInput, setNameInput] = useState('')
  const [pendingCreateName, setPendingCreateName] = useState<string | null>(null)
  const [selectedScopes, setSelectedScopes] = useState<ApiTokenScope[]>(['base'])
  const [selectedExpiry, setSelectedExpiry] = useState<ApiTokenExpiryPreset>('30d')
  const [selectedCarIds, setSelectedCarIds] = useState<number[] | null>(null)
  const [acknowledged, setAcknowledged] = useState(false)
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)

  // 弱网结果未知恢复提示（区分：服务端已生成但明文未送达 vs 仍离线无法核对）
  const [undeliveredToken, setUndeliveredToken] = useState<PublicApiToken | null>(null)
  const [unknownPendingName, setUnknownPendingName] = useState<string | null>(null)
  const [reconciling, setReconciling] = useState(false)

  // 单把令牌操作状态（续期 / 暂停 / 删除）
  const [busyId, setBusyId] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<PublicApiToken | null>(null)
  const [pendingRenew, setPendingRenew] = useState<PublicApiToken | null>(null)
  const [renewPreset, setRenewPreset] = useState<ApiTokenExpiryPreset>('30d')
  const [renewError, setRenewError] = useState<string | null>(null)

  const [freshToken, setFreshToken] = useState<{ id: string; token: string; name: string } | null>(null)
  const freshTokenRef = useRef<HTMLDivElement | null>(null)

  const modalOpen = Boolean(pendingDelete || pendingCreateName || pendingRenew)

  useEffect(() => {
    if (!modalOpen) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (pendingDelete && busyId !== pendingDelete.id) {
        setPendingDelete(null)
      } else if (pendingRenew && busyId !== pendingRenew.id) {
        setPendingRenew(null)
        setRenewError(null)
      } else if (pendingCreateName && !creating) {
        setPendingCreateName(null)
        setAcknowledged(false)
        setCreateError(null)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [modalOpen, pendingDelete, pendingRenew, pendingCreateName, busyId, creating])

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
          setNowMs(Date.now())
          setLoaded(true)
        }
      )
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [])

  function formatCarName(car: VehicleOption): string {
    return car.name?.trim() || car.model?.trim() || `#${car.id}`
  }

  function expiryPresetLabel(preset: ApiTokenExpiryPreset): string {
    if (preset === '24h') return t('settings.apiTokensExpiry24h')
    if (preset === '7d') return t('settings.apiTokensExpiry7d')
    if (preset === '30d') return t('settings.apiTokensExpiry30d')
    if (preset === '90d') return t('settings.apiTokensExpiry90d')
    return t('settings.apiTokensExpiryNever')
  }

  function formatExpiryBadge(item: PublicApiToken): string {
    if (!item.expiresAt) return t('settings.apiTokensExpiryNever')
    if (item.expired) return t('settings.apiTokensStatusExpired')
    if (nowMs <= 0) return t('settings.apiTokensExpiry30d')
    const remainMs = Date.parse(item.expiresAt) - nowMs
    if (!Number.isFinite(remainMs) || remainMs <= 0) {
      return t('settings.apiTokensStatusExpired')
    }
    const remainHours = Math.ceil(remainMs / (60 * 60 * 1000))
    if (remainHours <= 24) {
      return t('settings.apiTokensExpiresHours', { hours: Math.max(1, remainHours) })
    }
    const remainDays = Math.ceil(remainMs / (24 * 60 * 60 * 1000))
    return t('settings.apiTokensExpiresDays', { days: remainDays })
  }

  function formatScopeSummary(item: PublicApiToken): string {
    const hasCharging = item.scopes.includes('charging_parking')
    const hasLocation = item.scopes.includes('location_trips')
    if (hasCharging && hasLocation) return t('settings.apiTokensScopeBadgeAll')
    if (!hasCharging && !hasLocation) return t('settings.apiTokensScopeBadgeBaseOnly')
    const parts = [t('settings.apiTokensScopeShortBase')]
    if (hasCharging) parts.push(t('settings.apiTokensScopeShortCharging'))
    if (hasLocation) parts.push(t('settings.apiTokensScopeShortLocation'))
    return parts.join(' · ')
  }

  function formatCarScopeSummary(item: PublicApiToken): string | null {
    if (!item.allowedCarIds || item.allowedCarIds.length === 0) return null
    if (item.allowedCarIds.length === 1) {
      const match = cars.find((c) => c.id === item.allowedCarIds![0])
      if (match) {
        return t('settings.apiTokensCarBadgeSingle', { car: formatCarName(match) })
      }
    }
    return t('settings.apiTokensCarBadgeCount', { count: item.allowedCarIds.length })
  }

  function toggleOptionalScope(scope: 'charging_parking' | 'location_trips') {
    setSelectedScopes((prev) => {
      const next = new Set<ApiTokenScope>(['base', ...prev])
      if (next.has(scope)) next.delete(scope)
      else next.add(scope)
      return (['base', 'charging_parking', 'location_trips'] as ApiTokenScope[]).filter((s) =>
        next.has(s)
      )
    })
  }

  function toggleCarSelection(carId: number) {
    setSelectedCarIds((prev) => {
      if (prev == null) {
        return [carId]
      }
      if (prev.includes(carId)) {
        const next = prev.filter((id) => id !== carId)
        return next.length === 0 ? null : next
      }
      const next = [...prev, carId].sort((a, b) => a - b)
      if (cars.length > 0 && next.length >= cars.length) {
        return null
      }
      return next
    })
  }

  function handleOpenCreateModal(event: React.FormEvent) {
    event.preventDefault()
    const trimmed = nameInput.trim()
    if (!trimmed) {
      onToast(t('settings.apiTokensNameRequired'))
      return
    }
    if (tokens.length >= maxTokens) {
      onToast(t('settings.apiTokensLimitHint', { max: maxTokens }))
      return
    }
    // 每次打开创建弹窗强制恢复最小隐私默认：仅基础统计、默认 30 天、全部车辆、未勾选确认
    setSelectedScopes(['base'])
    setSelectedExpiry('30d')
    setSelectedCarIds(null)
    setAcknowledged(false)
    setCreateError(null)
    setPendingCreateName(trimmed)
  }

  async function reconcileAfterUnknownCreate(
    expectedName: string,
    beforeIds: Set<string>
  ): Promise<void> {
    setReconciling(true)
    try {
      const res = await fetchJsonWithTimeout<{
        tokens?: PublicApiToken[]
        maxTokens?: number
      }>(withBasePath('/api/api-tokens'), { cache: 'no-store' })

      if (res.kind !== 'http' || !res.ok || !Array.isArray(res.data.tokens)) {
        setUnknownPendingName(expectedName)
        onToast(t('settings.apiTokensNetworkUnknownToast'))
        return
      }

      const latestTokens = res.data.tokens
      setTokens(latestTokens)
      if (typeof res.data.maxTokens === 'number') setMaxTokens(res.data.maxTokens)

      const newlyCreated = latestTokens.find(
        (item) => !beforeIds.has(item.id) && item.name === expectedName
      )
      if (newlyCreated) {
        setUndeliveredToken(newlyCreated)
        setUnknownPendingName(null)
        setNameInput('')
        onToast(t('settings.apiTokensUndeliveredToast'))
      } else {
        setUnknownPendingName(null)
        onToast(t('settings.apiTokensNotCreatedConfirmed'))
      }
    } finally {
      setReconciling(false)
    }
  }

  async function handleConfirmCreate() {
    const trimmed = pendingCreateName?.trim() || ''
    if (!trimmed) return
    if (!acknowledged) {
      setCreateError(t('settings.apiTokensAckRequired'))
      return
    }

    const beforeIds = new Set(tokens.map((item) => item.id))
    setCreating(true)
    setCreateError(null)
    try {
      const outcome = await fetchJsonWithTimeout<{
        token?: string
        item?: PublicApiToken
        tokens?: PublicApiToken[]
        error?: string
      }>(withBasePath('/api/api-tokens'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: trimmed,
          scopes: selectedScopes,
          expiryPreset: selectedExpiry,
          allowedCarIds: selectedCarIds,
        }),
      })

      if (outcome.kind === 'network') {
        // 网络中断或超时：结果未知，关闭弹窗并自动拉取列表核对是否已生成“明文未送达”令牌
        setPendingCreateName(null)
        setAcknowledged(false)
        setCreateError(null)
        await reconcileAfterUnknownCreate(trimmed, beforeIds)
        return
      }

      if (!outcome.ok || !outcome.data.token) {
        // 服务器明确拒绝：保留弹窗与输入，展示拒绝原因供修改重试
        const reason = outcome.data.error || t('settings.apiTokensServerRejected', { status: outcome.status })
        setCreateError(reason)
        onToast(reason)
        return
      }

      if (Array.isArray(outcome.data.tokens)) {
        setTokens(outcome.data.tokens)
        setNowMs(Date.now())
      }
      setUndeliveredToken(null)
      setUnknownPendingName(null)
      setFreshToken({
        id: outcome.data.item?.id || '',
        token: outcome.data.token,
        name: outcome.data.item?.name || trimmed,
      })
      setNameInput('')
      setPendingCreateName(null)
      setAcknowledged(false)
      setCreateError(null)
      onToast(t('settings.apiTokensCreated'))
    } finally {
      setCreating(false)
    }
  }

  async function handleManualRecheck() {
    const beforeIds = new Set(tokens.map((item) => item.id))
    const name = unknownPendingName || nameInput.trim()
    if (!name) {
      setUnknownPendingName(null)
      return
    }
    await reconcileAfterUnknownCreate(name, beforeIds)
  }

  async function handleToggleEnabled(item: PublicApiToken) {
    setBusyId(item.id)
    try {
      const nextEnabled = !item.enabled
      const outcome = await fetchJsonWithTimeout<{
        tokens?: PublicApiToken[]
        error?: string
      }>(withBasePath(`/api/api-tokens/${item.id}`), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: nextEnabled }),
      })
      if (outcome.kind === 'network') {
        onToast(t('settings.apiTokensNetworkError'))
        return
      }
      if (!outcome.ok) {
        onToast(outcome.data.error || t('common.saveFailed'))
        return
      }
      if (Array.isArray(outcome.data.tokens)) setTokens(outcome.data.tokens)
      onToast(nextEnabled ? t('settings.apiTokensResumed') : t('settings.apiTokensPaused'))
    } finally {
      setBusyId(null)
    }
  }

  async function handleConfirmRenew() {
    if (!pendingRenew) return
    const targetId = pendingRenew.id
    setBusyId(targetId)
    setRenewError(null)
    try {
      const outcome = await fetchJsonWithTimeout<{
        tokens?: PublicApiToken[]
        error?: string
      }>(withBasePath(`/api/api-tokens/${targetId}`), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ expiryPreset: renewPreset }),
      })
      if (outcome.kind === 'network') {
        const msg = t('settings.apiTokensNetworkError')
        setRenewError(msg)
        onToast(msg)
        return
      }
      if (!outcome.ok) {
        const msg = outcome.data.error || t('common.saveFailed')
        setRenewError(msg)
        onToast(msg)
        return
      }
      if (Array.isArray(outcome.data.tokens)) {
        setTokens(outcome.data.tokens)
        setNowMs(Date.now())
      }
      setPendingRenew(null)
      setRenewError(null)
      onToast(t('settings.apiTokensRenewed'))
    } finally {
      setBusyId(null)
    }
  }

  async function handleDelete(id: string) {
    setBusyId(id)
    try {
      const outcome = await fetchJsonWithTimeout<{
        tokens?: PublicApiToken[]
        error?: string
      }>(withBasePath(`/api/api-tokens/${id}`), {
        method: 'DELETE',
      })
      if (outcome.kind === 'network') {
        onToast(t('settings.apiTokensNetworkError'))
        return
      }
      if (!outcome.ok) {
        onToast(outcome.data.error || t('common.saveFailed'))
        return
      }
      if (Array.isArray(outcome.data.tokens)) setTokens(outcome.data.tokens)
      setFreshToken((prev) => (prev && prev.id === id ? null : prev))
      setUndeliveredToken((prev) => (prev && prev.id === id ? null : prev))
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

  const activeCount = tokens.filter((item) => item.enabled && !item.expired).length
  const summaryLabel = expanded
    ? t('common.collapse')
    : !loaded
      ? t('settings.apiTokensManage')
      : activeCount > 0
        ? t('settings.apiTokensActiveCount', { count: activeCount })
        : tokens.length > 0
          ? t('settings.apiTokensAllPaused')
          : t('settings.apiTokensNone')

  const hasLocationScope = selectedScopes.includes('location_trips')
  const hasCoordScope =
    hasLocationScope || selectedScopes.includes('charging_parking')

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
          {demoDisabled ? (
            <p className="rounded-xl px-3.5 py-2.5 leading-relaxed ink-secondary" style={{ background: 'var(--surface-tint)' }}>
              {t('settings.apiTokensDemoHint')}
            </p>
          ) : (
            <>
              {/* 极简新建表单：输入备注名后点击生成，在居中弹窗中选择有效期、权限分组与车辆范围 */}
              <form className="flex gap-2" onSubmit={handleOpenCreateModal}>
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
                  disabled={creating || !nameInput.trim() || tokens.length >= maxTokens}
                  className="btn-primary min-h-[38px] shrink-0 rounded-full px-4 py-2 text-[13px] font-medium transition-opacity duration-150 active:opacity-80 disabled:opacity-45"
                >
                  {t('settings.apiTokensCreateBtn')}
                </button>
              </form>

              {/* 网络中断但服务端已创建的“明文未送达”警示条：引导立即撤销后重新生成 */}
              {undeliveredToken ? (
                <div
                  className="space-y-2 rounded-xl px-3.5 py-3 text-[12.5px] leading-relaxed"
                  style={{
                    background: 'var(--surface-tint)',
                    border: '1px solid var(--accent-amber-text)',
                  }}
                >
                  <p className="font-medium" style={{ color: 'var(--accent-amber-text)' }}>
                    {t('settings.apiTokensUndeliveredTitle', { name: undeliveredToken.name })}
                  </p>
                  <p className="ink-secondary">{t('settings.apiTokensUndeliveredDesc')}</p>
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      disabled={busyId === undeliveredToken.id}
                      onClick={() => handleDelete(undeliveredToken.id)}
                      className="min-h-[34px] rounded-full px-3.5 py-1.5 text-[12.5px] font-medium active:opacity-75 disabled:opacity-45"
                      style={{
                        background: 'var(--accent-red-soft)',
                        color: 'var(--accent-red-text)',
                      }}
                    >
                      {t('settings.apiTokensRevokeAndRetry')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setUndeliveredToken(null)}
                      className="min-h-[34px] px-2 text-[12px] ink-muted active:opacity-60"
                    >
                      {t('common.close')}
                    </button>
                  </div>
                </div>
              ) : null}

              {/* 网络中断且核对列表仍失败时的“结果未知”警示条 */}
              {unknownPendingName ? (
                <div
                  className="space-y-2 rounded-xl px-3.5 py-3 text-[12.5px] leading-relaxed"
                  style={{
                    background: 'var(--surface-tint)',
                    border: '1px solid var(--accent-amber-text)',
                  }}
                >
                  <p className="font-medium" style={{ color: 'var(--accent-amber-text)' }}>
                    {t('settings.apiTokensUnknownResultTitle', { name: unknownPendingName })}
                  </p>
                  <p className="ink-secondary">{t('settings.apiTokensUnknownResultDesc')}</p>
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      disabled={reconciling}
                      onClick={handleManualRecheck}
                      className="btn-secondary min-h-[34px] rounded-full px-3.5 py-1.5 text-[12.5px] font-medium active:opacity-70 disabled:opacity-45"
                    >
                      {reconciling ? t('settings.apiTokensRechecking') : t('settings.apiTokensRecheckBtn')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setUnknownPendingName(null)}
                      className="min-h-[34px] px-2 text-[12px] ink-muted active:opacity-60"
                    >
                      {t('common.close')}
                    </button>
                  </div>
                </div>
              ) : null}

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
                    const carScopeText = formatCarScopeSummary(item)
                    const statusDotColor = item.expired
                      ? 'var(--accent-red-text)'
                      : item.enabled
                        ? 'var(--accent-green)'
                        : 'var(--ink-muted)'
                    const statusText = item.expired
                      ? t('settings.apiTokensStatusExpired')
                      : item.enabled
                        ? t('settings.apiTokensStatusActive')
                        : t('settings.apiTokensStatusPaused')
                    return (
                      <div key={item.id} className="py-3 first:pt-1 last:pb-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span
                                aria-hidden="true"
                                className="inline-block h-1.5 w-1.5 shrink-0 rounded-full"
                                style={{ background: statusDotColor }}
                              />
                              <span className="truncate text-[14px] font-medium ink-primary">
                                {item.name}
                              </span>
                              <span className="shrink-0 font-mono text-[12px] tabular-nums ink-muted">
                                {item.masked}
                              </span>
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] tabular-nums ink-muted">
                              <span style={item.expired ? { color: 'var(--accent-red-text)' } : undefined}>
                                {statusText}
                              </span>
                              {!item.expired ? (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>{formatExpiryBadge(item)}</span>
                                </>
                              ) : null}
                              <span aria-hidden="true">·</span>
                              <span>
                                {item.lastUsedAt
                                  ? t('settings.apiTokensLastUsed', {
                                      time: formatDateTime(item.lastUsedAt, { includeYear: false }),
                                    })
                                  : t('settings.apiTokensNeverUsed')}
                              </span>
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] ink-muted">
                              <span>{formatScopeSummary(item)}</span>
                              {carScopeText ? (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>{carScopeText}</span>
                                </>
                              ) : null}
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                setRenewPreset('30d')
                                setRenewError(null)
                                setPendingRenew(item)
                              }}
                              className="min-h-[32px] px-1.5 text-[12.5px] font-medium transition-opacity duration-150 active:opacity-60 disabled:opacity-40"
                              style={{ color: 'var(--accent-sky)' }}
                            >
                              {t('settings.apiTokensRenewBtn')}
                            </button>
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

              {/* 随时可复制的 Agent 指令模板（不含明文密钥） */}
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

      {/* 生成接入令牌确认弹窗（Portal 挂载至 body，默认仅勾选基础统计 + 30 天有效期） */}
      {pendingCreateName && typeof document !== 'undefined'
        ? createPortal(
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="create-api-token-title"
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 px-5 backdrop-blur-[2px]"
              onClick={() => {
                if (!creating) {
                  setPendingCreateName(null)
                  setAcknowledged(false)
                  setCreateError(null)
                }
              }}
            >
              <div
                className="max-h-[86dvh] w-full max-w-[400px] overflow-y-auto rounded-2xl p-5"
                style={{
                  background: 'var(--canvas-bg)',
                  border: '1px solid var(--hairline)',
                  boxShadow: 'var(--sheet-highlight), 0 20px 44px rgba(0, 0, 0, 0.24)',
                }}
                onClick={(event) => event.stopPropagation()}
              >
                <h3 id="create-api-token-title" className="text-[16px] font-semibold ink-primary">
                  {t('settings.apiTokensCreateModalTitle', { name: pendingCreateName })}
                </h3>

                {/* 1. 有效期选择（默认 30 天，含 24 小时当天档位） */}
                <div className="mt-4 space-y-2">
                  <div className="text-[12.5px] font-medium ink-secondary">
                    {t('settings.apiTokensExpiryLabel')}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {EXPIRY_PRESETS.map((preset) => {
                      const active = selectedExpiry === preset
                      return (
                        <button
                          key={preset}
                          type="button"
                          disabled={creating}
                          onClick={() => setSelectedExpiry(preset)}
                          className="min-h-[32px] rounded-full px-3 py-1 text-[12px] font-medium transition-colors duration-150"
                          style={
                            active
                              ? {
                                  background: 'var(--accent-sky)',
                                  color: '#ffffff',
                                }
                              : {
                                  background: 'var(--surface-tint)',
                                  color: 'var(--ink-secondary)',
                                }
                          }
                        >
                          {expiryPresetLabel(preset)}
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* 2. 多车权限选择（仅存在 2 辆及以上车辆时显示，单车完全隐藏） */}
                {cars.length >= 2 ? (
                  <div className="mt-4 space-y-2">
                    <div className="text-[12.5px] font-medium ink-secondary">
                      {t('settings.apiTokensVehiclesLabel')}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        disabled={creating}
                        onClick={() => setSelectedCarIds(null)}
                        className="min-h-[32px] rounded-full px-3 py-1 text-[12px] font-medium transition-colors duration-150"
                        style={
                          selectedCarIds === null
                            ? {
                                background: 'var(--accent-sky)',
                                color: '#ffffff',
                              }
                            : {
                                background: 'var(--surface-tint)',
                                color: 'var(--ink-secondary)',
                              }
                        }
                      >
                        {t('settings.apiTokensVehiclesAll')}
                      </button>
                      {cars.map((car) => {
                        const checked = selectedCarIds !== null && selectedCarIds.includes(car.id)
                        return (
                          <button
                            key={car.id}
                            type="button"
                            disabled={creating}
                            onClick={() => toggleCarSelection(car.id)}
                            className="min-h-[32px] rounded-full px-3 py-1 text-[12px] font-medium transition-colors duration-150"
                            style={
                              checked
                                ? {
                                    background: 'var(--accent-sky)',
                                    color: '#ffffff',
                                  }
                                : {
                                    background: 'var(--surface-tint)',
                                    color: 'var(--ink-secondary)',
                                  }
                            }
                          >
                            {formatCarName(car)}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                ) : null}

                {/* 3. 三组按隐私敏感度分级的数据权限（默认仅基础必选，充电驻车与位置轨迹默认关闭） */}
                <div className="mt-4 space-y-2">
                  <div className="text-[12.5px] font-medium ink-secondary">
                    {t('settings.apiTokensScopeTitle')}
                  </div>
                  <div
                    className="divide-y rounded-xl px-3.5 py-1 text-[12.5px]"
                    style={{
                      background: 'var(--surface-tint)',
                      borderColor: 'var(--hairline)',
                    }}
                  >
                    {/* 基础统计与健康（必选） */}
                    <div className="flex items-start gap-2.5 py-2.5">
                      <input
                        type="checkbox"
                        checked
                        disabled
                        aria-label={t('settings.apiTokensScopeGroupBase')}
                        className="mt-0.5 h-4 w-4 shrink-0 rounded accent-[var(--accent-sky)] opacity-75"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-medium ink-primary">
                            {t('settings.apiTokensScopeGroupBase')}
                          </span>
                          <span className="text-[11px] ink-muted">
                            {t('settings.apiTokensScopeRequiredTag')}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11.5px] leading-relaxed ink-muted">
                          {t('settings.apiTokensScopeGroupBaseDesc')}
                        </p>
                      </div>
                    </div>

                    {/* 充电与驻车记录（可选，默认关闭） */}
                    <label className="flex cursor-pointer items-start gap-2.5 py-2.5 select-none">
                      <input
                        type="checkbox"
                        checked={selectedScopes.includes('charging_parking')}
                        disabled={creating}
                        onChange={() => toggleOptionalScope('charging_parking')}
                        className="mt-0.5 h-4 w-4 shrink-0 rounded accent-[var(--accent-sky)]"
                      />
                      <div className="min-w-0">
                        <div className="font-medium ink-primary">
                          {t('settings.apiTokensScopeGroupCharging')}
                        </div>
                        <p className="mt-0.5 text-[11.5px] leading-relaxed ink-muted">
                          {t('settings.apiTokensScopeGroupChargingDesc')}
                        </p>
                      </div>
                    </label>

                    {/* 实时位置与行程轨迹（高敏可选，默认关闭） */}
                    <label className="flex cursor-pointer items-start gap-2.5 py-2.5 select-none">
                      <input
                        type="checkbox"
                        checked={hasLocationScope}
                        disabled={creating}
                        onChange={() => toggleOptionalScope('location_trips')}
                        className="mt-0.5 h-4 w-4 shrink-0 rounded accent-[var(--accent-sky)]"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-medium ink-primary">
                            {t('settings.apiTokensScopeGroupLocation')}
                          </span>
                          <span className="text-[11px]" style={{ color: 'var(--accent-amber-text)' }}>
                            {t('settings.apiTokensScopeSensitiveTag')}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11.5px] leading-relaxed ink-muted">
                          {t('settings.apiTokensScopeGroupLocationDesc')}
                        </p>
                      </div>
                    </label>
                  </div>

                  {hasCoordScope ? (
                    <p className="text-[11.5px] leading-relaxed ink-muted">
                      {mapProvider === 'amap'
                        ? t('settings.apiTokensCoordAmap')
                        : t('settings.apiTokensCoordOsm')}
                    </p>
                  ) : null}
                  <p className="text-[11.5px] leading-relaxed ink-muted">
                    {t('settings.apiTokensScopeBlocked')}
                  </p>
                </div>

                {/* 责任知情确认 */}
                <label className="mt-4 flex cursor-pointer items-start gap-2.5 select-none">
                  <input
                    type="checkbox"
                    checked={acknowledged}
                    disabled={creating}
                    onChange={(event) => {
                      setAcknowledged(event.target.checked)
                      if (event.target.checked) setCreateError(null)
                    }}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded accent-[var(--accent-sky)]"
                  />
                  <span className="text-[12.5px] leading-snug ink-primary">
                    {hasLocationScope
                      ? t('settings.apiTokensAckLabel')
                      : t('settings.apiTokensAckLabelBasic')}
                  </span>
                </label>

                {createError ? (
                  <p
                    className="mt-3 rounded-lg px-3 py-2 text-[12px] leading-relaxed"
                    style={{
                      background: 'var(--accent-red-soft)',
                      color: 'var(--accent-red-text)',
                    }}
                  >
                    {createError}
                  </p>
                ) : null}

                <div className="mt-5 flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    disabled={creating}
                    onClick={() => {
                      setPendingCreateName(null)
                      setAcknowledged(false)
                      setCreateError(null)
                    }}
                    className="btn-secondary min-h-[38px] rounded-full px-4 py-2 text-[13px] font-medium transition-opacity duration-150 active:opacity-70 disabled:opacity-45"
                  >
                    {t('common.cancel')}
                  </button>
                  <button
                    type="button"
                    disabled={creating || !acknowledged}
                    onClick={handleConfirmCreate}
                    className="btn-primary inline-grid min-h-[38px] place-items-center rounded-full px-4 py-2 text-[13px] font-medium transition-opacity duration-150 active:opacity-80 disabled:opacity-45"
                  >
                    <span
                      className={`col-start-1 row-start-1 whitespace-nowrap ${
                        creating ? 'invisible' : ''
                      }`}
                    >
                      {t('settings.apiTokensConfirmCreate')}
                    </span>
                    <span
                      aria-hidden={!creating}
                      className={`col-start-1 row-start-1 inline-flex items-center gap-1.5 whitespace-nowrap ${
                        creating ? '' : 'invisible'
                      }`}
                    >
                      <span className="h-3 w-3 animate-spin rounded-full border-[1.5px] border-current border-t-transparent" />
                      <span>{t('settings.apiTokensCreating')}</span>
                    </span>
                  </button>
                </div>
              </div>
            </div>,
            document.body
          )
        : null}

      {/* 原地续期 / 修改有效期弹窗（无需更换令牌，支持已过期令牌原地续期恢复） */}
      {pendingRenew && typeof document !== 'undefined'
        ? createPortal(
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="renew-api-token-title"
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 px-6 backdrop-blur-[2px]"
              onClick={() => {
                if (busyId !== pendingRenew.id) {
                  setPendingRenew(null)
                  setRenewError(null)
                }
              }}
            >
              <div
                className="w-full max-w-[350px] rounded-2xl p-5"
                style={{
                  background: 'var(--canvas-bg)',
                  border: '1px solid var(--hairline)',
                  boxShadow: 'var(--sheet-highlight), 0 20px 44px rgba(0, 0, 0, 0.24)',
                }}
                onClick={(event) => event.stopPropagation()}
              >
                <h3 id="renew-api-token-title" className="text-[16px] font-semibold ink-primary">
                  {t('settings.apiTokensRenewModalTitle')}
                </h3>
                <p className="mt-1.5 text-[12.5px] leading-relaxed ink-secondary">
                  {t('settings.apiTokensRenewModalDesc', { name: pendingRenew.name })}
                </p>
                <div className="mt-3.5 flex flex-wrap gap-1.5">
                  {EXPIRY_PRESETS.map((preset) => {
                    const active = renewPreset === preset
                    return (
                      <button
                        key={preset}
                        type="button"
                        disabled={busyId === pendingRenew.id}
                        onClick={() => setRenewPreset(preset)}
                        className="min-h-[32px] rounded-full px-3 py-1 text-[12px] font-medium transition-colors duration-150"
                        style={
                          active
                            ? {
                                background: 'var(--accent-sky)',
                                color: '#ffffff',
                              }
                            : {
                                background: 'var(--surface-tint)',
                                color: 'var(--ink-secondary)',
                              }
                        }
                      >
                        {expiryPresetLabel(preset)}
                      </button>
                    )
                  })}
                </div>
                {renewError ? (
                  <p
                    className="mt-3 rounded-lg px-3 py-2 text-[12px]"
                    style={{
                      background: 'var(--accent-red-soft)',
                      color: 'var(--accent-red-text)',
                    }}
                  >
                    {renewError}
                  </p>
                ) : null}
                <div className="mt-5 flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    disabled={busyId === pendingRenew.id}
                    onClick={() => {
                      setPendingRenew(null)
                      setRenewError(null)
                    }}
                    className="btn-secondary min-h-[38px] rounded-full px-4 py-2 text-[13px] font-medium transition-opacity duration-150 active:opacity-70 disabled:opacity-45"
                  >
                    {t('common.cancel')}
                  </button>
                  <button
                    type="button"
                    disabled={busyId === pendingRenew.id}
                    onClick={handleConfirmRenew}
                    className="btn-primary inline-grid min-h-[38px] place-items-center rounded-full px-4 py-2 text-[13px] font-medium transition-opacity duration-150 active:opacity-80 disabled:opacity-45"
                  >
                    <span
                      className={`col-start-1 row-start-1 whitespace-nowrap ${
                        busyId === pendingRenew.id ? 'invisible' : ''
                      }`}
                    >
                      {t('settings.apiTokensRenewConfirm')}
                    </span>
                    <span
                      aria-hidden={busyId !== pendingRenew.id}
                      className={`col-start-1 row-start-1 inline-flex items-center gap-1.5 whitespace-nowrap ${
                        busyId === pendingRenew.id ? '' : 'invisible'
                      }`}
                    >
                      <span className="h-3 w-3 animate-spin rounded-full border-[1.5px] border-current border-t-transparent" />
                      <span>{t('settings.apiTokensRenewing')}</span>
                    </span>
                  </button>
                </div>
              </div>
            </div>,
            document.body
          )
        : null}

      {/* 删除接入令牌确认弹窗（Portal 挂载至 body，始终居中锁定在当前视口） */}
      {pendingDelete && typeof document !== 'undefined'
        ? createPortal(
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
            </div>,
            document.body
          )
        : null}
    </section>
  )
}
