export interface LocaleMeta {
  code: string
  bcp47: string
  nativeLabel: string
  shortLabel: string
  defaultCurrency: string
}

/**
 * 中央语言注册表：后期新增日语（ja）、韩语（ko）、西班牙语（es）等只需在此追加一项，
 * 并在 locales/ 下添加对应 JSON 文件与 lib/i18n/messages.ts 注册加载器即可。
 */
export const SUPPORTED_LOCALES: readonly LocaleMeta[] = [
  {
    code: 'zh',
    bcp47: 'zh-CN',
    nativeLabel: '简体中文',
    shortLabel: '中',
    defaultCurrency: '¥',
  },
  {
    code: 'en',
    bcp47: 'en-US',
    nativeLabel: 'English',
    shortLabel: 'EN',
    defaultCurrency: '$',
  },
] as const

export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number]['code']

export const DEFAULT_LOCALE: SupportedLocale = 'en'
export const FALLBACK_LOCALE: SupportedLocale = 'en'
export const LOCALE_COOKIE_NAME = 'md_locale'

const LOCALE_MAP = new Map<string, LocaleMeta>(
  SUPPORTED_LOCALES.map((item) => [item.code.toLowerCase(), item])
)

export function isSupportedLocale(value: string | null | undefined): value is SupportedLocale {
  if (!value) return false
  return LOCALE_MAP.has(value.trim().toLowerCase())
}

export function normalizeLocaleCode(value: string | null | undefined): SupportedLocale | null {
  if (!value) return null
  const clean = value.trim().toLowerCase()
  if (LOCALE_MAP.has(clean)) return clean as SupportedLocale
  const primary = clean.split(/[-_]/)[0]
  if (primary && LOCALE_MAP.has(primary)) return primary as SupportedLocale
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
