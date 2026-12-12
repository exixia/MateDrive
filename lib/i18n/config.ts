export interface LocaleMeta {
  code: string
  bcp47: string
  nativeLabel: string
  shortLabel: string
  defaultCurrency: string
  /**
   * 浏览器语言标签匹配前缀（全小写，使用连字符，如 `zh-tw`、`zh-hant`、`ja`）。
   * 匹配时按前缀长度从长到短优先匹配，因此区域变体（如 `zh-tw`）会自动优先于泛用前缀（`zh`）。
   */
  matchPrefixes: readonly string[]
}

/**
 * 中央语言注册表（新增语种只需 3 步）：
 * 1. 在 `locales/` 下新增 `<code >.json`（以 `en.json` 为模板保持 key 与 `{var}` 占位符一致）；
 * 2. 在下方 `SUPPORTED_LOCALES` 追加一条元数据（含 `matchPrefixes`）；
 * 3. 在 `lib/i18n/messages.ts` 的 `LOADERS` 中注册按需加载器。
 * 设置页下拉列表、登录/引导页语言切换器、SSR Accept-Language 与客户端 navigator.languages 均自动联动。
 */
export const SUPPORTED_LOCALES: readonly LocaleMeta[] = [
  {
    code: 'zh',
    bcp47: 'zh-CN',
    nativeLabel: '简体中文',
    shortLabel: '中',
    defaultCurrency: '¥',
    matchPrefixes: ['zh-cn', 'zh-sg', 'zh-hans', 'zh'],
  },
  {
    code: 'zh-TW',
    bcp47: 'zh-TW',
    nativeLabel: '繁體中文',
    shortLabel: '繁',
    defaultCurrency: 'NT$',
    matchPrefixes: ['zh-tw', 'zh-hk', 'zh-mo', 'zh-hant'],
  },
  {
    code: 'en',
    bcp47: 'en-US',
    nativeLabel: 'English',
    shortLabel: 'EN',
    defaultCurrency: '$',
    matchPrefixes: ['en'],
  },
  {
    code: 'de',
    bcp47: 'de-DE',
    nativeLabel: 'Deutsch',
    shortLabel: 'DE',
    defaultCurrency: '€',
    matchPrefixes: ['de'],
  },
] as const

export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number]['code']

export const DEFAULT_LOCALE: SupportedLocale = 'en'
export const FALLBACK_LOCALE: SupportedLocale = 'en'
export const LOCALE_COOKIE_NAME = 'md_locale'

/**
 * 允许在特定语种中合法留空的词典键（例如英文中无需“次”量词后缀）；
 * 其余键若在新语种词典中缺失或意外留空，将自动回退到 FALLBACK_LOCALE，避免界面出现空白或裸 Key。
 */
export const INTENTIONALLY_EMPTY_LOCALE_KEYS = new Set<string>([
  'charges.sessionUnit',
  'analytics.tripUnit',
])

const LOCALE_MAP = new Map<string, LocaleMeta>(
  SUPPORTED_LOCALES.map((item) => [item.code.toLowerCase(), item])
)

const BCP47_MAP = new Map<string, LocaleMeta>(
  SUPPORTED_LOCALES.map((item) => [item.bcp47.toLowerCase(), item])
)

// 按前缀长度降序排列，确保更精确的区域标签（如 zh-hant / zh-tw）优先于主语言标签（zh）
const PREFIX_MATCHERS: ReadonlyArray<{ prefix: string; code: SupportedLocale }> = SUPPORTED_LOCALES
  .flatMap((item) =>
    item.matchPrefixes.map((prefix) => ({
      prefix: prefix.trim().toLowerCase().replace(/_/g, '-'),
      code: item.code as SupportedLocale,
    }))
  )
  .filter((entry) => entry.prefix.length > 0)
  .sort((a, b) => b.prefix.length - a.prefix.length)

export function isSupportedLocale(value: string | null | undefined): value is SupportedLocale {
  if (!value) return false
  return LOCALE_MAP.has(value.trim().toLowerCase())
}

export function normalizeLocaleCode(value: string | null | undefined): SupportedLocale | null {
  if (!value) return null
  const clean = value.trim().toLowerCase().replace(/_/g, '-')
  if (!clean) return null

  const byCode = LOCALE_MAP.get(clean)
  if (byCode) return byCode.code as SupportedLocale

  const byBcp47 = BCP47_MAP.get(clean)
  if (byBcp47) return byBcp47.code as SupportedLocale

  for (const matcher of PREFIX_MATCHERS) {
    if (clean === matcher.prefix || clean.startsWith(`${matcher.prefix}-`)) {
      return matcher.code
    }
  }

  const primary = clean.split('-')[0]
  if (primary) {
    const byPrimary = LOCALE_MAP.get(primary)
    if (byPrimary) return byPrimary.code as SupportedLocale
  }
  return null
}

export function getLocaleMeta(code: string | null | undefined): LocaleMeta {
  const normalized = normalizeLocaleCode(code) ?? DEFAULT_LOCALE
  return LOCALE_MAP.get(normalized) ?? SUPPORTED_LOCALES[0]
}

/**
 * 解析 HTTP Accept-Language 请求头，按权重 q 排序并匹配第一个受支持语言。
 */
export function parseAcceptLanguage(header: string | null | undefined): SupportedLocale | null {
  if (!header) return null
  const entries = header
    .split(',')
    .map((part) => {
      const [tagPart, ...params] = part.trim().split(';')
      let q = 1
      for (const p of params) {
        const [k, v] = p.trim().split('=')
        if (k === 'q' && v) {
          const parsed = Number(v)
          if (Number.isFinite(parsed)) q = parsed
        }
      }
      return { tag: tagPart.trim(), q }
    })
    .filter((entry) => entry.tag && entry.q > 0)
    .sort((a, b) => b.q - a.q)

  for (const entry of entries) {
    const matched = normalizeLocaleCode(entry.tag)
    if (matched) return matched
  }
  return null
}

export function resolveBrowserLocale(): SupportedLocale {
  if (typeof navigator === 'undefined') return DEFAULT_LOCALE
  const candidates =
    Array.isArray(navigator.languages) && navigator.languages.length > 0
      ? navigator.languages
      : navigator.language
        ? [navigator.language]
        : []
  for (const tag of candidates) {
    const matched = normalizeLocaleCode(tag)
    if (matched) return matched
  }
  return DEFAULT_LOCALE
}

export function resolveLocale(input: {
  storedPref?: string | null
  cookieLocale?: string | null
  acceptLanguage?: string | null
}): SupportedLocale {
  if (input.storedPref && input.storedPref !== 'auto') {
    const fromPref = normalizeLocaleCode(input.storedPref)
    if (fromPref) return fromPref
  }
  if (input.cookieLocale && input.cookieLocale !== 'auto') {
    const fromCookie = normalizeLocaleCode(input.cookieLocale)
    if (fromCookie) return fromCookie
  }
  const fromHeader = parseAcceptLanguage(input.acceptLanguage)
  if (fromHeader) return fromHeader
  return DEFAULT_LOCALE
}
