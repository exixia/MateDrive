import { createHash, randomBytes, timingSafeEqual } from 'crypto'
import {
  getStoredApiTokens,
  updateStoredApiTokens,
  type StoredApiToken,
  type StoredApiTokenScope,
} from './app-config'

export const API_TOKEN_PREFIX = 'md_ro_'
export const MAX_API_TOKENS = 10

const LAST_USED_THROTTLE_MS = 60_000

export type ApiTokenScope = StoredApiTokenScope

export const ALL_API_TOKEN_SCOPES: readonly ApiTokenScope[] = [
  'base',
  'charging_parking',
  'location_trips',
]

export const DEFAULT_NEW_TOKEN_SCOPES: readonly ApiTokenScope[] = ['base']

export type ApiTokenExpiryPreset = '24h' | '7d' | '30d' | '90d' | 'never'

const EXPIRY_PRESET_MS: Record<Exclude<ApiTokenExpiryPreset, 'never'>, number> = {
  '24h': 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000,
  '30d': 30 * 24 * 60 * 60 * 1000,
  '90d': 90 * 24 * 60 * 60 * 1000,
}

const VALID_SCOPES = new Set<string>(ALL_API_TOKEN_SCOPES)

const BASE_EXACT_ROUTES = new Set([
  '/api/docs',
  '/api/vehicles',
  '/api/status',
  '/api/daily',
  '/api/analytics',
  '/api/battery-health',
  '/api/recap',
  '/api/updates',
])

const CHARGING_PARKING_EXACT_ROUTES = new Set([
  '/api/charges',
  '/api/parking',
  '/api/geofences',
])

const LOCATION_TRIPS_EXACT_ROUTES = new Set([
  '/api/trips',
  '/api/footprint',
])

const CHARGING_DETAIL_PATTERN = /^\/api\/charges\/\d+$/
const TRIP_DETAIL_PATTERN = /^\/api\/trips\/\d+$/
const TRIP_SCORE_PATTERN = /^\/api\/trips\/\d+\/score$/

export interface PublicApiToken {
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

export type VerifyApiTokenResult =
  | { status: 'valid'; token: PublicApiToken }
  | { status: 'paused'; token: PublicApiToken }
  | { status: 'expired'; token: PublicApiToken }
  | { status: 'invalid' }

const globalForTokens = globalThis as typeof globalThis & {
  __matedriveTokenTouchAt?: Map<string, number>
}

function getTouchMap(): Map<string, number> {
  if (!globalForTokens.__matedriveTokenTouchAt) {
    globalForTokens.__matedriveTokenTouchAt = new Map()
  }
  return globalForTokens.__matedriveTokenTouchAt
}

function hashToken(rawToken: string): string {
  return createHash('sha256').update(rawToken, 'utf8').digest('hex')
}

function safeHexEqual(aHex: string, bHex: string): boolean {
  if (aHex.length !== bHex.length || aHex.length % 2 !== 0) return false
  try {
    const a = Buffer.from(aHex, 'hex')
    const b = Buffer.from(bHex, 'hex')
    if (a.length !== b.length || a.length === 0) return false
    return timingSafeEqual(a, b)
  } catch {
    return false
  }
}

export function normalizeTokenScopes(
  raw: unknown,
  fallbackAll = false
): ApiTokenScope[] {
  if (!Array.isArray(raw)) {
    return fallbackAll ? [...ALL_API_TOKEN_SCOPES] : [...DEFAULT_NEW_TOKEN_SCOPES]
  }
  const picked = new Set<ApiTokenScope>(['base'])
  for (const item of raw) {
    if (typeof item === 'string' && VALID_SCOPES.has(item)) {
      picked.add(item as ApiTokenScope)
    }
  }
  return ALL_API_TOKEN_SCOPES.filter((s) => picked.has(s))
}

export function normalizeAllowedCarIds(raw: unknown): number[] | null {
  if (raw == null) return null
  if (!Array.isArray(raw) || raw.length === 0) return null
  const unique = new Set<number>()
  for (const entry of raw) {
    const n = Number(entry)
    if (Number.isInteger(n) && n > 0 && n <= 2_147_483_647) {
      unique.add(n)
    }
  }
  if (unique.size === 0) return null
  return Array.from(unique).sort((a, b) => a - b)
}

export function isValidExpiryPreset(value: unknown): value is ApiTokenExpiryPreset {
  return (
    value === '24h' ||
    value === '7d' ||
    value === '30d' ||
    value === '90d' ||
    value === 'never'
  )
}

export function computeExpiresAtFromPreset(
  preset: ApiTokenExpiryPreset,
  nowMs = Date.now()
): string | null {
  if (preset === 'never') return null
  const durationMs = EXPIRY_PRESET_MS[preset]
  return new Date(nowMs + durationMs).toISOString()
}

export function isApiTokenExpired(
  item: { expiresAt?: string | null },
  nowMs = Date.now()
): boolean {
  if (!item.expiresAt) return false
  const ts = Date.parse(item.expiresAt)
  if (!Number.isFinite(ts)) return false
  return nowMs >= ts
}

export function toPublicApiToken(item: StoredApiToken): PublicApiToken {
  const prefix = item.prefix || API_TOKEN_PREFIX
  const last4 = item.last4 || '••••'
  const expiresAt = typeof item.expiresAt === 'string' && item.expiresAt ? item.expiresAt : null
  return {
    id: item.id,
    name: item.name,
    masked: `${prefix}••••${last4}`,
    enabled: item.enabled,
    expired: isApiTokenExpired({ expiresAt }),
    createdAt: item.createdAt,
    lastUsedAt: item.lastUsedAt ?? null,
    expiresAt,
    // 旧版令牌未存 scopes 字段时，向后兼容视为全部只读分组
    scopes: normalizeTokenScopes(item.scopes, true),
    allowedCarIds: normalizeAllowedCarIds(item.allowedCarIds),
  }
}

/**
 * 判断路径所需的只读权限分组；不在 16 个只读白名单内返回 null。
 */
export function getRequiredScopeForRoute(pathname: string): ApiTokenScope | null {
  if (BASE_EXACT_ROUTES.has(pathname)) return 'base'
  if (CHARGING_PARKING_EXACT_ROUTES.has(pathname) || CHARGING_DETAIL_PATTERN.test(pathname)) {
    return 'charging_parking'
  }
  if (
    LOCATION_TRIPS_EXACT_ROUTES.has(pathname) ||
    TRIP_DETAIL_PATTERN.test(pathname) ||
    TRIP_SCORE_PATTERN.test(pathname)
  ) {
    return 'location_trips'
  }
  return null
}

/**
 * 严格只读车辆数据接口白名单（仅允许 GET / HEAD）。
 * 明确排除 /api/settings、/api/setup/*、/api/auth/*、/api/preferences、/api/api-tokens*、/api/pro/* 与所有写操作。
 */
export function isReadOnlyApiRoute(pathname: string): boolean {
  return getRequiredScopeForRoute(pathname) !== null
}

export function tokenHasScope(
  token: Pick<PublicApiToken, 'scopes'>,
  scope: ApiTokenScope
): boolean {
  if (scope === 'base') return true
  return token.scopes.includes(scope)
}

export function scopeLabelEn(scope: ApiTokenScope): string {
  if (scope === 'charging_parking') return 'Charging & Parking Records'
  if (scope === 'location_trips') return 'Live Location & Trip Tracks'
  return 'Base Statistics & Health'
}

export function scopeLabelZh(scope: ApiTokenScope): string {
  if (scope === 'charging_parking') return '充电与驻车记录'
  if (scope === 'location_trips') return '实时位置与行程轨迹'
  return '基础统计与健康'
}

/**
 * 从请求头提取 API 令牌：优先 Authorization: Bearer <token>，其次 X-API-Key: <token>。
 */
export function extractApiToken(headers: Headers): string | null {
  const auth = headers.get('authorization')?.trim()
  if (auth) {
    const match = auth.match(/^Bearer\s+(.+)$/i)
    if (match?.[1]) {
      const candidate = match[1].trim()
      if (candidate.length >= 16 && candidate.length <= 200) {
        return candidate
      }
    }
  }
  const apiKey = headers.get('x-api-key')?.trim()
  if (apiKey && apiKey.length >= 16 && apiKey.length <= 200) {
    return apiKey
  }
  return null
}

/**
 * 在 API Route Handler 内部零开销解析当前请求使用的有效只读令牌（仅在确实携带令牌且有效时返回）。
 * 主账号 Cookie 访问返回 null。
 */
export function resolveActiveApiTokenFromRequest(request: Request): PublicApiToken | null {
  const rawToken = extractApiToken(request.headers)
  if (!rawToken) return null
  const candidateHash = hashToken(rawToken)
  const tokens = getStoredApiTokens()
  for (const item of tokens) {
    if (safeHexEqual(candidateHash, item.hash)) {
      if (!item.enabled || isApiTokenExpired(item)) return null
      return toPublicApiToken(item)
    }
  }
  return null
}

export function listReadOnlyApiTokens(): PublicApiToken[] {
  return getStoredApiTokens().map(toPublicApiToken)
}

export interface CreateApiTokenOptions {
  scopes?: unknown
  allowedCarIds?: unknown
  expiryPreset?: ApiTokenExpiryPreset
}

export function createReadOnlyApiToken(
  rawName: string,
  options?: CreateApiTokenOptions
): {
  token: string
  item: PublicApiToken
} {
  const name = rawName.trim().slice(0, 32)
  if (!name) {
    throw new Error('TOKEN_NAME_REQUIRED')
  }

  const current = getStoredApiTokens()
  if (current.length >= MAX_API_TOKENS) {
    throw new Error('TOKEN_LIMIT_REACHED')
  }

  const scopes = normalizeTokenScopes(options?.scopes, false)
  const allowedCarIds = normalizeAllowedCarIds(options?.allowedCarIds)
  const expiryPreset: ApiTokenExpiryPreset = isValidExpiryPreset(options?.expiryPreset)
    ? options.expiryPreset
    : '30d'
  const expiresAt = computeExpiresAtFromPreset(expiryPreset)

  const plainToken = `${API_TOKEN_PREFIX}${randomBytes(24).toString('base64url')}`
  const record: StoredApiToken = {
    id: randomBytes(8).toString('hex'),
    name,
    prefix: API_TOKEN_PREFIX,
    last4: plainToken.slice(-4),
    hash: hashToken(plainToken),
    enabled: true,
    createdAt: new Date().toISOString(),
    lastUsedAt: null,
    expiresAt,
    scopes,
    allowedCarIds,
  }

  updateStoredApiTokens((list) => [record, ...list])
  return {
    token: plainToken,
    item: toPublicApiToken(record),
  }
}

export interface UpdateApiTokenPatch {
  enabled?: boolean
  expiryPreset?: ApiTokenExpiryPreset
}

export function updateReadOnlyApiToken(
  id: string,
  patch: UpdateApiTokenPatch
): PublicApiToken | null {
  let updatedItem: StoredApiToken | null = null
  updateStoredApiTokens((list) =>
    list.map((item) => {
      if (item.id !== id) return item
      const next: StoredApiToken = { ...item }
      if (typeof patch.enabled === 'boolean') {
        next.enabled = patch.enabled
      }
      if (patch.expiryPreset !== undefined) {
        next.expiresAt = computeExpiresAtFromPreset(patch.expiryPreset)
      }
      updatedItem = next
      return next
    })
  )
  return updatedItem ? toPublicApiToken(updatedItem) : null
}

export function setReadOnlyApiTokenEnabled(
  id: string,
  enabled: boolean
): PublicApiToken | null {
  return updateReadOnlyApiToken(id, { enabled })
}

export function deleteReadOnlyApiToken(id: string): boolean {
  let removed = false
  updateStoredApiTokens((list) => {
    const next = list.filter((item) => item.id !== id)
    removed = next.length !== list.length
    return next
  })
  if (removed) {
    getTouchMap().delete(id)
  }
  return removed
}

function touchApiTokenLastUsed(id: string): void {
  const now = Date.now()
  const touchMap = getTouchMap()
  const prev = touchMap.get(id) ?? 0
  if (now - prev < LAST_USED_THROTTLE_MS) return
  touchMap.set(id, now)

  try {
    const iso = new Date(now).toISOString()
    updateStoredApiTokens((list) =>
      list.map((item) => (item.id === id ? { ...item, lastUsedAt: iso } : item))
    )
  } catch {
    // 最近调用时间写入失败不影响只读数据接口正常返回
  }
}

export function verifyReadOnlyApiToken(rawToken: string): VerifyApiTokenResult {
  const candidateHash = hashToken(rawToken)
  const tokens = getStoredApiTokens()
  for (const item of tokens) {
    if (safeHexEqual(candidateHash, item.hash)) {
      const pub = toPublicApiToken(item)
      if (!item.enabled) {
        return { status: 'paused', token: pub }
      }
      if (pub.expired) {
        return { status: 'expired', token: pub }
      }
      touchApiTokenLastUsed(item.id)
      return { status: 'valid', token: pub }
    }
  }
  return { status: 'invalid' }
}
