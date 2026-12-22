import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto'
import fs from 'fs'
import path from 'path'
import { hashPassword, hashPasswordAsync } from './passwords'

export const DEFAULT_INITIAL_PASSWORD = 'matedrive'

export interface StoredDbConfig {
  host: string
  port: number
  database: string
  user: string
  passwordEncrypted: string
}

export interface ResolvedDbConfig {
  host: string
  port: number
  database: string
  user: string
  password: string
  source: 'config' | 'env'
}

export interface StoredAmapConfig {
  jsKey?: string
  securityEncrypted?: string
  webKeyEncrypted?: string
}

export type MapProvider = 'osm' | 'amap'
export type LengthUnitPref = 'auto' | 'km' | 'mi'
export type TempUnitPref = 'auto' | 'C' | 'F'
export type TimeFormatPref = 'auto' | '24h' | '12h'

export interface StoredPreferencesConfig {
  locale?: string
  distanceUnit?: LengthUnitPref
  temperatureUnit?: TempUnitPref
  currency?: string
  timeFormat?: TimeFormatPref
  mapProvider?: MapProvider
}

export type StoredApiTokenScope = 'base' | 'charging_parking' | 'location_trips'

export interface StoredApiToken {
  id: string
  name: string
  prefix: string
  last4: string
  hash: string
  enabled: boolean
  createdAt: string
  lastUsedAt?: string | null
  /** 过期时间 ISO（null 或未设置表示永不过期） */
  expiresAt?: string | null
  /** 授权的数据分组（旧版未设置时默认全量兼容） */
  scopes?: StoredApiTokenScope[]
  /** 允许访问的车辆 car_id 列表（null 或未设置表示全部车辆） */
  allowedCarIds?: number[] | null
}

export interface LocalAppConfig {
  version: 1
  passwordHash?: string
  mustChangePassword: boolean
  sessionVersion?: string
  dbConfigured: boolean
  db?: StoredDbConfig
  amap?: StoredAmapConfig
  preferences?: StoredPreferencesConfig
  apiTokens?: StoredApiToken[]
  updatedAt: string
}

export interface SetupState {
  mustChangePassword: boolean
  dbConfigured: boolean
  usingEnvDb: boolean
  hasConfigFile: boolean
}

const globalForConfig = globalThis as typeof globalThis & {
  __matedriveMasterSecret?: string
  __matedriveConfigCache?: { mtimeMs: number; data: LocalAppConfig } | null
  __matedriveBootBannerPrinted?: boolean
}

export function getDataDir(): string {
  const explicit = process.env.MATEDRIVE_DATA_DIR?.trim()
  if (explicit) return path.resolve(explicit)
  if (process.env.NODE_ENV === 'production' && fs.existsSync('/app')) {
    return '/app/data'
  }
  return path.join(process.cwd(), 'data')
}

function getSecretPath(): string {
  return path.join(getDataDir(), '.secret')
}

function getConfigPath(): string {
  return path.join(getDataDir(), 'config.json')
}

function ensureDataDirWritable(): string {
  const dir = getDataDir()
  try {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
    return dir
  } catch (error: any) {
    if (error?.code === 'EACCES' || error?.code === 'EROFS') {
      throw new Error(
        `配置目录 ${dir} 无写入权限（${error.code}）。Docker 部署请使用命名卷（如 matedrive-data:/app/data）或将宿主机目录属主设为 UID 1001。`
      )
    }
    throw error
  }
}

function atomicWriteFile(filePath: string, content: string): void {
  const dir = ensureDataDirWritable()
  const tmpPath = path.join(
    dir,
    `.${path.basename(filePath)}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`
  )
  try {
    fs.writeFileSync(tmpPath, content, { encoding: 'utf8', mode: 0o600 })
    fs.renameSync(tmpPath, filePath)
  } catch (error: any) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath)
    } catch {
      // ignore cleanup errors
    }
    if (error?.code === 'EACCES' || error?.code === 'EROFS') {
      throw new Error(
        `无法写入配置文件 ${filePath}（${error.code}）。请检查 /app/data 挂载权限或改用 Docker 命名卷。`
      )
    }
    throw error
  }
}

/**
 * 获取主密钥（用于会话 HMAC 签发与配置字段 AES-256-GCM 加密）：
 * 1. 优先 MATEDRIVE_SECRET 环境变量
 * 2. 兼容老部署：若配置了 MATEDRIVE_PASSWORD 且尚无 .secret 文件，回退 MATEDRIVE_PASSWORD
 * 3. 零环境变量启动：自动生成 32 字节随机密钥并原子落盘至 <dataDir>/.secret
 */
export function getMasterSecret(): string {
  const envSecret = process.env.MATEDRIVE_SECRET?.trim()
  if (envSecret) return envSecret

  if (globalForConfig.__matedriveMasterSecret) {
    return globalForConfig.__matedriveMasterSecret
  }

  const secretPath = getSecretPath()
  if (fs.existsSync(secretPath)) {
    try {
      const existing = fs.readFileSync(secretPath, 'utf8').trim()
      if (existing) {
        globalForConfig.__matedriveMasterSecret = existing
        return existing
      }
    } catch (error) {
      console.error('[MateDrive] 读取本地主密钥失败:', error)
    }
  }

  const legacyEnvPassword = process.env.MATEDRIVE_PASSWORD?.trim()
  if (legacyEnvPassword) {
    return legacyEnvPassword
  }

  if (process.env.SKIP_DB_CONNECTION === 'true') {
    return ''
  }

  const generated = randomBytes(32).toString('hex')
  atomicWriteFile(secretPath, `${generated}\n`)
  globalForConfig.__matedriveMasterSecret = generated
  console.log(`[MateDrive] 已自动生成本地主密钥并持久化到 ${secretPath}`)
  return generated
}

function deriveAesKey(): Buffer {
  const secret = getMasterSecret()
  if (!secret) {
    throw new Error('未能读取或生成主密钥，无法加密配置')
  }
  return createHash('sha256').update(secret).digest()
}

export function encryptConfigValue(plain: string): string {
  const key = deriveAesKey()
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`
}

export function decryptConfigValue(stored: string): string {
  const key = deriveAesKey()
  const [ivPart, tagPart, dataPart] = stored.split('.')
  if (!ivPart || !tagPart || !dataPart) {
    throw new Error('加密配置格式无效')
  }
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivPart, 'base64url'))
  decipher.setAuthTag(Buffer.from(tagPart, 'base64url'))
  const plain = Buffer.concat([
    decipher.update(Buffer.from(dataPart, 'base64url')),
    decipher.final(),
  ])
  return plain.toString('utf8')
}

function parseEnvDatabaseUrl(): {
  host: string
  port: number
  database: string
  user: string
  password: string
} | null {
  const raw = process.env.DATABASE_URL?.trim()
  if (!raw) return null
  try {
    const parsed = new URL(raw)
    if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
      return null
    }
    const host = parsed.hostname.trim()
    if (!host) return null
    const port = parsed.port ? parseInt(parsed.port, 10) || 5432 : 5432
    const database = parsed.pathname.replace(/^\/+/, '').trim() || 'teslamate'
    const user = decodeURIComponent(parsed.username || 'teslamate')
    const password = decodeURIComponent(parsed.password || '')
    return { host, port, database, user, password }
  } catch {
    console.error('[MateDrive] DATABASE_URL 格式无效，请使用 postgresql://user:pass@host:5432/teslamate 格式')
    return null
  }
}

export function hasEnvDbConfig(): boolean {
  return Boolean(process.env.DB_HOST?.trim() || parseEnvDatabaseUrl())
}

export function readLocalConfigFile(): LocalAppConfig | null {
  const configPath = getConfigPath()
  if (!fs.existsSync(configPath)) {
    globalForConfig.__matedriveConfigCache = null
    return null
  }
  try {
    const stat = fs.statSync(configPath)
    const cached = globalForConfig.__matedriveConfigCache
    if (cached && cached.mtimeMs === stat.mtimeMs) {
      return cached.data
    }
    const raw = fs.readFileSync(configPath, 'utf8')
    const parsed = JSON.parse(raw) as Partial<LocalAppConfig>
    const normalized: LocalAppConfig = {
      version: 1,
      passwordHash: typeof parsed.passwordHash === 'string' ? parsed.passwordHash : undefined,
      mustChangePassword: Boolean(parsed.mustChangePassword),
      sessionVersion: typeof parsed.sessionVersion === 'string' ? parsed.sessionVersion : undefined,
      dbConfigured: Boolean(parsed.dbConfigured && parsed.db?.host),
      db: parsed.db,
      amap: parsed.amap,
      preferences: parsed.preferences,
      apiTokens: Array.isArray(parsed.apiTokens) ? parsed.apiTokens : undefined,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    }
    globalForConfig.__matedriveConfigCache = { mtimeMs: stat.mtimeMs, data: normalized }
    return normalized
  } catch (error) {
    console.error('[MateDrive] 读取本地配置文件失败:', error)
    return null
  }
}

export function writeLocalConfigFile(next: LocalAppConfig): void {
  const configPath = getConfigPath()
  const payload: LocalAppConfig = {
    ...next,
    version: 1,
    updatedAt: new Date().toISOString(),
  }
  atomicWriteFile(configPath, `${JSON.stringify(payload, null, 2)}\n`)
  try {
    const stat = fs.statSync(configPath)
    globalForConfig.__matedriveConfigCache = { mtimeMs: stat.mtimeMs, data: payload }
  } catch {
    globalForConfig.__matedriveConfigCache = null
  }
}

/**
 * 首次零环境变量启动时，自动初始化 /app/data/.secret 与 /app/data/config.json（内置默认密码 matedrive）。
 * 若已通过环境变量配置了 DB_HOST（老部署或本地开发），不强行创建 config.json，保持向后兼容。
 */
export function ensureBootstrappedLocalConfig(): LocalAppConfig | null {
  if (process.env.SKIP_DB_CONNECTION === 'true') return null

  const existing = readLocalConfigFile()
  if (existing) return existing

  // 已有环境变量数据库配置：兼容老用户直接启动，待网页端修改配置时再按需落盘
  if (hasEnvDbConfig()) {
    return null
  }

  // 零 .env 全新部署：自动生成主密钥 + 初始化默认密码
  getMasterSecret()
  const envPw = process.env.MATEDRIVE_PASSWORD?.trim()
  const initialPassword = envPw || DEFAULT_INITIAL_PASSWORD
  const mustChangePassword = !envPw

  const initialConfig: LocalAppConfig = {
    version: 1,
    passwordHash: hashPassword(initialPassword),
    mustChangePassword,
    dbConfigured: false,
    updatedAt: new Date().toISOString(),
  }
  writeLocalConfigFile(initialConfig)

  if (mustChangePassword && !globalForConfig.__matedriveBootBannerPrinted) {
    globalForConfig.__matedriveBootBannerPrinted = true
    console.log(
      [
        '',
        '================================================================',
        `[MateDrive] 首次启动，初始访问密码为: ${DEFAULT_INITIAL_PASSWORD}`,
        '[MateDrive] 请使用初始密码登录后按引导修改密码并配置 TeslaMate 数据库',
        '================================================================',
        '',
      ].join('\n')
    )
  }

  return initialConfig
}

export function getSetupState(): SetupState {
  if (process.env.SKIP_DB_CONNECTION === 'true') {
    return {
      mustChangePassword: false,
      dbConfigured: true,
      usingEnvDb: true,
      hasConfigFile: false,
    }
  }

  const config = ensureBootstrappedLocalConfig()
  const envDb = hasEnvDbConfig()

  if (!config) {
    return {
      mustChangePassword: false,
      dbConfigured: envDb,
      usingEnvDb: envDb,
      hasConfigFile: false,
    }
  }

  return {
    mustChangePassword: config.mustChangePassword,
    dbConfigured: Boolean((config.dbConfigured && config.db?.host) || envDb),
    usingEnvDb: !(config.dbConfigured && config.db?.host) && envDb,
    hasConfigFile: true,
  }
}

export function getResolvedDbConfig(): ResolvedDbConfig | null {
  if (process.env.SKIP_DB_CONNECTION === 'true') return null

  const config = ensureBootstrappedLocalConfig()
  if (config?.dbConfigured && config.db?.host) {
    try {
      const password = config.db.passwordEncrypted
        ? decryptConfigValue(config.db.passwordEncrypted)
        : ''
      return {
        host: config.db.host,
        port: Number(config.db.port) || 5432,
        database: config.db.database || 'teslamate',
        user: config.db.user || 'teslamate',
        password,
        source: 'config',
      }
    } catch (error) {
      console.error('[MateDrive] 解密本地数据库密码失败:', error)
      return null
    }
  }

  if (hasEnvDbConfig()) {
    const fromUrl = parseEnvDatabaseUrl()
    if (fromUrl && !process.env.DB_HOST?.trim()) {
      return {
        ...fromUrl,
        source: 'env',
      }
    }
    return {
      host: process.env.DB_HOST!.trim(),
      port: parseInt(process.env.DB_PORT || '5432', 10) || 5432,
      database: (process.env.DB_NAME || 'teslamate').trim(),
      user: (process.env.DB_USER || 'teslamate').trim(),
      password: process.env.DB_PASSWORD || '',
      source: 'env',
    }
  }

  return null
}

export function getPublicDbConfigInfo(): {
  configured: boolean
  source: 'config' | 'env' | null
  host: string
  port: number
  database: string
  user: string
  hasPassword: boolean
} {
  const resolved = getResolvedDbConfig()
  if (!resolved) {
    return {
      configured: false,
      source: null,
      host: 'database',
      port: 5432,
      database: 'teslamate',
      user: 'teslamate',
      hasPassword: false,
    }
  }
  return {
    configured: true,
    source: resolved.source,
    host: resolved.host,
    port: resolved.port,
    database: resolved.database,
    user: resolved.user,
    hasPassword: Boolean(resolved.password),
  }
}

export function updateLocalConfig(updater: (current: LocalAppConfig) => LocalAppConfig): LocalAppConfig {
  const existing = readLocalConfigFile()
  const base: LocalAppConfig = existing ?? {
    version: 1,
    mustChangePassword: false,
    dbConfigured: false,
    updatedAt: new Date().toISOString(),
  }
  const next = updater({
    ...base,
    db: base.db ? { ...base.db } : undefined,
    amap: base.amap ? { ...base.amap } : undefined,
    preferences: base.preferences ? { ...base.preferences } : undefined,
    apiTokens: base.apiTokens ? base.apiTokens.map((t) => ({ ...t })) : undefined,
  })
  writeLocalConfigFile(next)
  return next
}

export async function saveLocalPassword(
  nextPassword: string,
  options?: { clearMustChange?: boolean; rotateSession?: boolean }
): Promise<{ sessionVersion?: string }> {
  const passwordHash = await hashPasswordAsync(nextPassword)
  const nextSessionVersion = options?.rotateSession ? randomBytes(12).toString('base64url') : undefined

  updateLocalConfig((current) => ({
    ...current,
    passwordHash,
    mustChangePassword: options?.clearMustChange ? false : current.mustChangePassword,
    sessionVersion: nextSessionVersion ?? current.sessionVersion,
  }))

  return { sessionVersion: nextSessionVersion }
}

export function saveLocalDbConfig(input: {
  host: string
  port: number
  database: string
  user: string
  password?: string
  keepExistingPassword?: boolean
}): LocalAppConfig {
  const resolved = getResolvedDbConfig()
  const plainPassword =
    input.keepExistingPassword && (input.password === undefined || input.password === '')
      ? resolved?.password ?? ''
      : input.password ?? ''

  const passwordEncrypted = plainPassword ? encryptConfigValue(plainPassword) : ''
  return updateLocalConfig((current) => ({
    ...current,
    dbConfigured: true,
    db: {
      host: input.host.trim(),
      port: Number(input.port) || 5432,
      database: input.database.trim(),
      user: input.user.trim(),
      passwordEncrypted,
    },
  }))
}

export function saveLocalAmapConfig(input: {
  jsKey?: string
  security?: string
  webKey?: string
  clearJs?: boolean
  clearSecurity?: boolean
  clearWeb?: boolean
}): LocalAppConfig {
  return updateLocalConfig((current) => {
    const nextAmap: StoredAmapConfig = { ...(current.amap ?? {}) }
    if (input.clearJs) delete nextAmap.jsKey
    if (typeof input.jsKey === 'string' && input.jsKey.trim()) {
      nextAmap.jsKey = input.jsKey.trim()
    }
    if (input.clearSecurity) delete nextAmap.securityEncrypted
    if (typeof input.security === 'string' && input.security.trim()) {
      nextAmap.securityEncrypted = encryptConfigValue(input.security.trim())
    }
    if (input.clearWeb) delete nextAmap.webKeyEncrypted
    if (typeof input.webKey === 'string' && input.webKey.trim()) {
      nextAmap.webKeyEncrypted = encryptConfigValue(input.webKey.trim())
    }
    return {
      ...current,
      amap: nextAmap,
    }
  })
}

export function getLocalAmapConfig(): {
  jsKey: string | null
  securityEncrypted: string | null
  webKeyEncrypted: string | null
} {
  const config = readLocalConfigFile()
  return {
    jsKey: config?.amap?.jsKey?.trim() || null,
    securityEncrypted: config?.amap?.securityEncrypted?.trim() || null,
    webKeyEncrypted: config?.amap?.webKeyEncrypted?.trim() || null,
  }
}

export function getLocalPreferencesConfig(): StoredPreferencesConfig {
  const config = readLocalConfigFile()
  return config?.preferences ? { ...config.preferences } : {}
}

export function saveLocalPreferencesConfig(
  input: Partial<StoredPreferencesConfig>
): LocalAppConfig {
  return updateLocalConfig((current) => {
    const nextPrefs: StoredPreferencesConfig = { ...(current.preferences ?? {}) }
    if (typeof input.locale === 'string' && input.locale.trim()) {
      nextPrefs.locale = input.locale.trim()
    }
    if (input.distanceUnit === 'auto' || input.distanceUnit === 'km' || input.distanceUnit === 'mi') {
      nextPrefs.distanceUnit = input.distanceUnit
    }
    if (input.temperatureUnit === 'auto' || input.temperatureUnit === 'C' || input.temperatureUnit === 'F') {
      nextPrefs.temperatureUnit = input.temperatureUnit
    }
    if (typeof input.currency === 'string') {
      const trimmed = input.currency.trim()
      nextPrefs.currency = trimmed ? trimmed.slice(0, 8) : 'auto'
    }
    if (input.timeFormat === 'auto' || input.timeFormat === '24h' || input.timeFormat === '12h') {
      nextPrefs.timeFormat = input.timeFormat
    }
    if (input.mapProvider === 'osm' || input.mapProvider === 'amap') {
      nextPrefs.mapProvider = input.mapProvider
    }
    return {
      ...current,
      preferences: nextPrefs,
    }
  })
}

export function getStoredApiTokens(): StoredApiToken[] {
  const config = readLocalConfigFile()
  if (!Array.isArray(config?.apiTokens)) return []
  return config.apiTokens.filter(
    (item): item is StoredApiToken =>
      Boolean(item) &&
      typeof item.id === 'string' &&
      typeof item.name === 'string' &&
      typeof item.hash === 'string' &&
      typeof item.enabled === 'boolean'
  )
}

export function updateStoredApiTokens(
  updater: (current: StoredApiToken[]) => StoredApiToken[]
): StoredApiToken[] {
  const updated = updateLocalConfig((current) => ({
    ...current,
    apiTokens: updater(Array.isArray(current.apiTokens) ? current.apiTokens : []),
  }))
  return Array.isArray(updated.apiTokens) ? updated.apiTokens : []
}
