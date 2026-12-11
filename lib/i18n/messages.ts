import enMessages from '@/locales/en.json'
import {
  FALLBACK_LOCALE,
  INTENTIONALLY_EMPTY_LOCALE_KEYS,
  normalizeLocaleCode,
  type SupportedLocale,
} from './config'
import type { MessageDict } from './translator'

/**
 * 按需词典加载注册表：新增语种时在此补充对应 dynamic import，
 * TypeScript 的 Record<SupportedLocale, ...> 会在漏配时直接报错提醒。
 */
const LOADERS: Record<SupportedLocale, () => Promise<MessageDict>> = {
  zh: () => import('@/locales/zh.json').then((m) => m.default as MessageDict),
  en: () => Promise.resolve(enMessages as MessageDict),
}

export function getFallbackMessages(): MessageDict {
  return enMessages as MessageDict
}

/**
 * 按需加载指定语言词典，缺失或意外留空的键自动回退至英文默认词典，
 * 既避免把所有语言同时打入首屏包，也保证新增社区语种不出现裸 Key 或空白文案。
 */
export async function loadLocaleMessages(locale: string): Promise<MessageDict> {
  const code = normalizeLocaleCode(locale) ?? FALLBACK_LOCALE
  const loader = LOADERS[code] ?? LOADERS[FALLBACK_LOCALE]
  const loaded = await loader()
  if (code === FALLBACK_LOCALE) return loaded

  const merged: MessageDict = { ...(enMessages as MessageDict) }
  for (const [key, value] of Object.entries(loaded)) {
    if (typeof value !== 'string') continue
    if (value === '' && !INTENTIONALLY_EMPTY_LOCALE_KEYS.has(key)) continue
    merged[key] = value
  }
  return merged
}
