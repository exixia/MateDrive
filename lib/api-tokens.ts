import { createHash, randomBytes, timingSafeEqual } from 'crypto'
import {
  getStoredApiTokens,
  updateStoredApiTokens,
  type StoredApiToken,
} from './app-config'

export const API_TOKEN_PREFIX = 'md_ro_'
export const MAX_API_TOKENS = 10

const LAST_USED_THROTTLE_MS = 60_000

const EXACT_READ_ONLY_ROUTES = new Set([
  '/api/docs',
  '/api/vehicles',
  '/api/status',
  '/api/daily',
  '/api/charges',
  '/api/trips',
  '/api/parking',
  '/api/updates',
  '/api/analytics',
  '/api/footprint',
  '/api/battery-health',
  '/api/recap',
  '/api/geofences',
])

const PATTERN_READ_ONLY_ROUTES = [
  /^\/api\/charges\/\d+$/,
  /^\/api\/trips\/\d+$/,
  /^\/api\/trips\/\d+\/score$/,
]

export interface PublicApiToken {
  id: string
  name: string
  masked: string
  enabled: boolean
  createdAt: string
  lastUsedAt: string | null
}

export type VerifyApiTokenResult =
  | { status: 'valid'; token: PublicApiToken }
  | { status: 'paused'; token: PublicApiToken }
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

export function toPublicApiToken(item: StoredApiToken): PublicApiToken {
  const prefix = item.prefix || API_TOKEN_PREFIX
  const last4 = item.last4 || '••••'
  return {
    id: item.id,
    name: item.name,
    masked: `${prefix}••••${last4}`,
    enabled: item.enabled,
    createdAt: item.createdAt,
    lastUsedAt: item.lastUsedAt ?? null,
  }
}

/**
 * 严格只读车辆数据接口白名单（仅允许 GET / HEAD）。
 * 明确排除 /api/settings、/api/setup/*、/api/auth/*、/api/preferences、/api/api-tokens* 与所有写操作。
 */
export function isReadOnlyApiRoute(pathname: string): boolean {
  if (EXACT_READ_ONLY_ROUTES.has(pathname)) return true
  return PATTERN_READ_ONLY_ROUTES.some((pattern) => pattern.test(pathname))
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

export function listReadOnlyApiTokens(): PublicApiToken[] {
  return getStoredApiTokens().map(toPublicApiToken)
}

export function createReadOnlyApiToken(rawName: string): {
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
  }

  updateStoredApiTokens((list) => [record, ...list])
  return {
    token: plainToken,
    item: toPublicApiToken(record),
  }
}

export function setReadOnlyApiTokenEnabled(
  id: string,
  enabled: boolean
): PublicApiToken | null {
  let updatedItem: StoredApiToken | null = null
  updateStoredApiTokens((list) =>
    list.map((item) => {
      if (item.id !== id) return item
      updatedItem = { ...item, enabled }
      return updatedItem
    })
  )
  return updatedItem ? toPublicApiToken(updatedItem) : null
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
      if (!item.enabled) {
        return { status: 'paused', token: toPublicApiToken(item) }
      }
      touchApiTokenLastUsed(item.id)
      return { status: 'valid', token: toPublicApiToken(item) }
    }
  }
  return { status: 'invalid' }
}
