const SHANGHAI_OFFSET_MS = 8 * 60 * 60 * 1000

const KNOWN_PRESETS = new Set([
  'today',
  'yesterday',
  '7d',
  '30d',
  '3m',
  'month',
  'lastMonth',
  'year',
  'all',
  'custom',
])

interface CacheEntry<V> {
  value: V
  expiresAt: number
}

export interface CacheResult<V> {
  value: V
  hit: boolean
}

export class TtlLruCache<V = unknown> {
  private readonly store = new Map<string, CacheEntry<V>>()
  private readonly inflight = new Map<string, Promise<V>>()
  private readonly inflightForce = new Map<string, Promise<V>>()
  private readonly maxEntries: number
  private generation = 0

  constructor(maxEntries: number) {
    this.maxEntries = Math.max(1, Math.floor(maxEntries))
  }

  get size(): number {
    return this.store.size
  }

  private pruneExpired(now = Date.now()): void {
    this.store.forEach((entry, key) => {
      if (entry.expiresAt <= now) {
        this.store.delete(key)
      }
    })
  }

  get(key: string): CacheResult<V> | null {
    const entry = this.store.get(key)
    if (!entry) return null
    if (entry.expiresAt <= Date.now()) {
      this.store.delete(key)
      return null
    }
    this.store.delete(key)
    this.store.set(key, entry)
    return { value: entry.value, hit: true }
  }

  set(key: string, value: V, ttlMs: number): void {
    if (ttlMs <= 0) return
    const now = Date.now()
    if (this.store.has(key)) {
      this.store.delete(key)
    }
    this.store.set(key, { value, expiresAt: now + ttlMs })
    if (this.store.size > this.maxEntries) {
      this.pruneExpired(now)
    }
    while (this.store.size > this.maxEntries) {
      const oldest = this.store.keys().next().value
      if (oldest === undefined) break
      this.store.delete(oldest)
    }
  }

  delete(key: string): void {
    this.store.delete(key)
  }

  async getOrLoad(
    key: string,
    ttlMs: number,
    loader: () => Promise<V>,
    options?: {
      shouldCache?: (value: V) => boolean
      forceRefresh?: boolean
    }
  ): Promise<CacheResult<V>> {
    const forceRefresh = Boolean(options?.forceRefresh)
    if (forceRefresh) {
      const pendingForce = this.inflightForce.get(key)
      if (pendingForce) {
        return { value: await pendingForce, hit: true }
      }
    } else {
      const cached = this.get(key)
      if (cached) return cached
      const pending = this.inflight.get(key) ?? this.inflightForce.get(key)
      if (pending) {
        return { value: await pending, hit: true }
      }
    }

    const gen = this.generation
    const targetMap = forceRefresh ? this.inflightForce : this.inflight
    const promise = loader()
      .then((value) => {
        // 若执行期间发生过 clear()，丢弃回填避免旧数据重新污染缓存
        if (gen === this.generation && (!options?.shouldCache || options.shouldCache(value))) {
          this.set(key, value, ttlMs)
        }
        return value
      })
      .finally(() => {
        if (targetMap.get(key) === promise) {
          targetMap.delete(key)
        }
      })

    targetMap.set(key, promise)

    return { value: await promise, hit: false }
  }

  clear(): void {
    this.generation += 1
    this.store.clear()
    this.inflight.clear()
    this.inflightForce.clear()
  }
}

interface ServerCacheRegistry {
  version: TtlLruCache<string>
  vehicles: TtlLruCache<unknown>
  status: TtlLruCache<unknown>
  query: TtlLruCache<unknown>
  detail: TtlLruCache<unknown>
}

const globalForCache = globalThis as typeof globalThis & {
  __matedriveServerCache?: ServerCacheRegistry
}

const registry: ServerCacheRegistry =
  globalForCache.__matedriveServerCache ??
  (globalForCache.__matedriveServerCache = {
    version: new TtlLruCache<string>(32),
    vehicles: new TtlLruCache<unknown>(16),
    status: new TtlLruCache<unknown>(32),
    query: new TtlLruCache<unknown>(200),
    detail: new TtlLruCache<unknown>(120),
  })

/**
 * 冷热分层缓存 TTL：
 * - 热数据（实时状态/水位）：3s–20s
 * - 温数据（近期/当期时间窗聚合）：5 分钟
 * - 冷数据（跨季/整年/全部/已结束历史区间聚合）：60 分钟
 * - 不可变详情（已完结行程、充电详情、采样轨迹、驾驶评分）：24 小时
 */
export const CACHE_TTL = {
  VERSION_MS: 20 * 1000,
  VEHICLES_MS: 5 * 60 * 1000,
  STATUS_MS: 3 * 1000,
  RECENT_QUERY_MS: 5 * 60 * 1000,
  HISTORICAL_QUERY_MS: 60 * 60 * 1000,
  QUERY_MS: 30 * 60 * 1000,
  IMMUTABLE_DETAIL_MS: 24 * 60 * 60 * 1000,
} as const

export const serverCaches = registry

export function shouldBypassCache(request: Request): boolean {
  const value = new URL(request.url).searchParams.get('refresh')
  return value === '1' || value === 'true'
}

export function parsePositiveInt32(raw: string | null | undefined): number | null {
  if (!raw || !/^\d{1,10}$/.test(raw.trim())) return null
  const num = Number(raw.trim())
  if (!Number.isInteger(num) || num <= 0 || num > 2147483647) return null
  return num
}

export function shanghaiDayKey(date = new Date()): string {
  const shifted = new Date(date.getTime() + SHANGHAI_OFFSET_MS)
  const y = shifted.getUTCFullYear()
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0')
  const d = String(shifted.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/**
 * 按查询周期冷热属性分配 TTL：
 * - 大跨度（all/year/3m）或已封账历史周期（yesterday/lastMonth/往年/结束日早于今天的 custom）使用 60m 长 TTL；
 * - 包含今日的近期动态窗口（today/7d/30d/month/last_12m 等）使用 5m 短 TTL。
 */
export function resolveRangeQueryTtl(preset?: string | null, to?: string | null): number {
  const trimmedTo = to?.trim() || ''
  if (trimmedTo && /^\d{4}-\d{2}-\d{2}/.test(trimmedTo)) {
    if (trimmedTo.slice(0, 10) < shanghaiDayKey()) {
      return CACHE_TTL.HISTORICAL_QUERY_MS
    }
    return CACHE_TTL.RECENT_QUERY_MS
  }
  const normalized = (preset || '').trim()
  if (
    normalized === 'all' ||
    normalized === 'year' ||
    normalized === '3m' ||
    normalized === 'yesterday' ||
    normalized === 'lastMonth'
  ) {
    return CACHE_TTL.HISTORICAL_QUERY_MS
  }
  if (/^\d{4}$/.test(normalized)) {
    const currentYear = Number(shanghaiDayKey().slice(0, 4))
    if (Number(normalized) < currentYear) {
      return CACHE_TTL.HISTORICAL_QUERY_MS
    }
    return CACHE_TTL.RECENT_QUERY_MS
  }
  return CACHE_TTL.RECENT_QUERY_MS
}

function sanitizeRangeToken(raw?: string | null): string {
  if (!raw) return ''
  const trimmed = raw.trim()
  if (!trimmed || trimmed.length > 35) return ''
  return /^[0-9T:.+\-Z ]+$/i.test(trimmed) ? trimmed : ''
}

export function rangeCacheKey(preset: string, from?: string | null, to?: string | null): string {
  const safeFrom = sanitizeRangeToken(from)
  const safeTo = sanitizeRangeToken(to)
  if (safeFrom || safeTo || preset === 'custom') {
    return `custom:${safeFrom}:${safeTo}`
  }
  const normalized = KNOWN_PRESETS.has(preset) ? preset : 'today'
  if (normalized === 'all') return 'all'
  return `${normalized}:${shanghaiDayKey()}`
}
