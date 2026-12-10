import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto'
import { pool } from './database'
import { hashPassword } from './passwords'

const TABLE_SQL = `
  CREATE TABLE IF NOT EXISTS dashboard_settings (
    key text PRIMARY KEY,
    value text NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
  )
`

let tableReady: Promise<void> | null = null

export function ensureSettingsTable(): Promise<void> {
  if (process.env.SKIP_DB_CONNECTION === 'true') return Promise.resolve()
  if (!tableReady) {
    tableReady = pool.query(TABLE_SQL).then(() => undefined).catch((error) => {
      tableReady = null
      throw error
    })
  }
  return tableReady
}

export async function getSetting(key: string): Promise<string | null> {
  await ensureSettingsTable()
  if (process.env.SKIP_DB_CONNECTION === 'true') return null
  const result = await pool.query('SELECT value FROM dashboard_settings WHERE key = $1', [key])
  return result.rows[0]?.value ?? null
}

export async function setSetting(key: string, value: string): Promise<void> {
  await ensureSettingsTable()
  if (process.env.SKIP_DB_CONNECTION === 'true') return
  await pool.query(
    `INSERT INTO dashboard_settings (key, value, updated_at)
     VALUES ($1, $2, now())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [key, value]
  )
}

export async function ensureInitialPassword(): Promise<boolean> {
  const existing = await getSetting('password_hash')
  if (existing) return true
  const initial = process.env.MATEDRIVE_PASSWORD || process.env.DASHBOARD_PASSWORD
  if (!initial) return false
  await setSetting('password_hash', hashPassword(initial))
  return true
}

let warnedFallbackSecret = false

function encryptionKey(): Buffer | null {
  const primary = process.env.MATEDRIVE_SECRET || process.env.DASHBOARD_SECRET
  const secret = primary || process.env.MATEDRIVE_PASSWORD || process.env.DASHBOARD_PASSWORD || ''
  if (!secret) return null
  if (!primary && !warnedFallbackSecret) {
    warnedFallbackSecret = true
    console.warn('[MateDrive] 未配置 MATEDRIVE_SECRET，正回退使用登录密码环境变量作为加密密钥；请在环境变量中持久化 MATEDRIVE_SECRET。')
  }
  return createHash('sha256').update(secret).digest()
}

export function encryptSecret(plain: string): string {
  const key = encryptionKey()
  if (!key) throw new Error('未配置 MATEDRIVE_SECRET，无法保存密钥')
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`
}

export function decryptSecret(stored: string): string {
  const key = encryptionKey()
  if (!key) throw new Error('未配置 MATEDRIVE_SECRET，无法读取密钥')
  const [ivPart, tagPart, dataPart] = stored.split('.')
  if (!ivPart || !tagPart || !dataPart) throw new Error('密钥格式无效')
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivPart, 'base64url'))
  decipher.setAuthTag(Buffer.from(tagPart, 'base64url'))
  const plain = Buffer.concat([
    decipher.update(Buffer.from(dataPart, 'base64url')),
    decipher.final(),
  ])
  return plain.toString('utf8')
}
