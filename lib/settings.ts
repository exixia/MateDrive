import { randomBytes } from 'crypto'
import {
  decryptConfigValue,
  encryptConfigValue,
  ensureBootstrappedLocalConfig,
  getLocalAmapConfig,
  getResolvedDbConfig,
  readLocalConfigFile,
  updateLocalConfig,
} from './app-config'
import { pool } from './database'
import { hashPasswordAsync } from './passwords'

const TABLE_SQL = `
  CREATE TABLE IF NOT EXISTS dashboard_settings (
    key text PRIMARY KEY,
    value text NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
  )
`

let tableReady: Promise<void> | null = null

export function resetSettingsTableState(): void {
  tableReady = null
}

export function ensureSettingsTable(): Promise<void> {
  if (process.env.SKIP_DB_CONNECTION === 'true' || !getResolvedDbConfig()) {
    return Promise.resolve()
  }
  if (!tableReady) {
    tableReady = pool.query(TABLE_SQL).then(() => undefined).catch((error) => {
      tableReady = null
      throw error
    })
  }
  return tableReady
}

export async function getSetting(key: string): Promise<string | null> {
  // 1. 优先读取本地 /app/data/config.json 中的认证与高德配置（不依赖数据库连接）
  if (key === 'password_hash') {
    const local = ensureBootstrappedLocalConfig()
    if (local?.passwordHash) return local.passwordHash
  } else if (key === 'amap_js_key') {
    const amap = getLocalAmapConfig()
    if (amap.jsKey) return amap.jsKey
  } else if (key === 'amap_security') {
    const amap = getLocalAmapConfig()
    if (amap.securityEncrypted) return amap.securityEncrypted
  } else if (key === 'amap_web_key') {
    const amap = getLocalAmapConfig()
    if (amap.webKeyEncrypted) return amap.webKeyEncrypted
  }

  // 2. 回退读取数据库 dashboard_settings（兼容老版本已存密钥/密码及峰谷电价等业务配置）
  if (process.env.SKIP_DB_CONNECTION === 'true' || !getResolvedDbConfig()) {
    return null
  }
  await ensureSettingsTable()
  const result = await pool.query('SELECT value FROM dashboard_settings WHERE key = $1', [key])
  return result.rows[0]?.value ?? null
}

export async function getJsonSetting<T>(key: string, fallback: T): Promise<T> {
  const raw = await getSetting(key)
  if (!raw) return fallback
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

export async function setJsonSetting(key: string, value: unknown): Promise<void> {
  await setSetting(key, JSON.stringify(value))
}

export async function setSetting(key: string, value: string): Promise<void> {
  if (process.env.SKIP_DB_CONNECTION === 'true' || !getResolvedDbConfig()) return
  await ensureSettingsTable()
  await pool.query(
    `INSERT INTO dashboard_settings (key, value, updated_at)
     VALUES ($1, $2, now())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [key, value]
  )
}

export async function ensureInitialPassword(): Promise<boolean> {
  const local = ensureBootstrappedLocalConfig()
  if (local?.passwordHash) return true

  const existing = await getSetting('password_hash')
  if (existing) return true

  const initial = process.env.MATEDRIVE_PASSWORD?.trim()
  if (!initial) return false
  const hashed = await hashPasswordAsync(initial)
  if (getResolvedDbConfig()) {
    await setSetting('password_hash', hashed)
  } else {
    updateLocalConfig((current) => ({ ...current, passwordHash: hashed }))
  }
  return true
}

const SESSION_VER_TTL_MS = 15_000
const globalForSessionVer = globalThis as typeof globalThis & {
  __matedriveSessionVer?: { value: string | null; expiresAt: number }
}

export async function getSessionVersion(): Promise<string | null> {
  if (process.env.SKIP_DB_CONNECTION === 'true') return null

  const localVer = readLocalConfigFile()?.sessionVersion
  if (localVer) return localVer

  if (!getResolvedDbConfig()) return null

  const now = Date.now()
  const cached = globalForSessionVer.__matedriveSessionVer
  if (cached && cached.expiresAt > now) {
    return cached.value
  }
  const value = await Promise.race<string | null>([
    getSetting('session_version').catch(() => null),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), 1_500)),
  ])
  globalForSessionVer.__matedriveSessionVer = {
    value: value || null,
    expiresAt: now + SESSION_VER_TTL_MS,
  }
  return value || null
}

export async function rotateSessionVersion(): Promise<string> {
  const next = randomBytes(12).toString('base64url')
  updateLocalConfig((current) => ({
    ...current,
    sessionVersion: next,
  }))
  if (getResolvedDbConfig()) {
    await setSetting('session_version', next).catch(() => undefined)
  }
  globalForSessionVer.__matedriveSessionVer = {
    value: next,
    expiresAt: Date.now() + SESSION_VER_TTL_MS,
  }
  return next
}

export function encryptSecret(plain: string): string {
  return encryptConfigValue(plain)
}

export function decryptSecret(stored: string): string {
  return decryptConfigValue(stored)
}
