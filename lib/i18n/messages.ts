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
  'zh-TW': () => import('@/locales/zh-TW.json').then((m) => m.default as MessageDict),
  en: () => Promise.resolve(enMessages as MessageDict),
  de: () => import('@/locales/de.json').then((m) => m.default as MessageDict),
}

export function getFallbackMessages(): MessageDict {
  return enMessages as MessageDict
}

/**
 * 港澳地区（zh-HK / zh-MO）高频界面用词轻量覆盖表；
 * 仅在当前语言为 zh-TW 且命中港澳地区信号时叠加，其余词条保持台湾繁体书面标准。
 */
export const HK_ZH_TW_MESSAGE_OVERRIDES: Readonly<MessageDict> = {
  'home.software': '軟件 {version}',
  'home.updating': '軟件更新中',
  'settings.tariffTitle': '分時段電價規則',
  'settings.tariffEmpty': '該圍欄尚未設定分時段電價，可點擊下方新增時段。',
  'settings.tariffSaved': '分時段電價規則已儲存，帳單已重算',
  'settings.tariffPeak': '高峰',
  'settings.tariffValley': '非高峰',
  'settings.tariffFlat': '平時段',
  'charges.acSlow': 'AC 中速充電',
  'charges.dcFast': 'DC 快速充電',
  'charges.csvTypeAc': '中速充電',
  'charges.csvTypeDc': '快速充電',
  'recap.fastChargerLabel': '常用快速充電站',
  'recap.acChargerLabel': '常用中速充電站',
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
