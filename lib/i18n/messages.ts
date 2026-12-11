import enMessages from '@/locales/en.json'
import { FALLBACK_LOCALE, normalizeLocaleCode, type SupportedLocale } from './config'
import type { MessageDict } from './translator'

const LOADERS: Record<SupportedLocale, () => Promise<MessageDict>> = {
  zh: () => import('@/locales/zh.json').then((m) => m.default as MessageDict),
  en: () => Promise.resolve(enMessages as MessageDict),
}

export function getFallbackMessages(): MessageDict {
  return enMessages as MessageDict
}

/**
 * 按需加载指定语言词典，未覆盖的键自动回退至英文词典，
 * 既避免把所有语言同时打入首屏包，也保证新增社区语种不出现裸 Key。
 */
export async function loadLocaleMessages(locale: string): Promise<MessageDict> {
  const code = normalizeLocaleCode(locale) ?? FALLBACK_LOCALE
  const loader = LOADERS[code] ?? LOADERS[FALLBACK_LOCALE]
  const loaded = await loader()
  if (code === FALLBACK_LOCALE) return loaded
  return { ...(enMessages as MessageDict), ...loaded }
}
