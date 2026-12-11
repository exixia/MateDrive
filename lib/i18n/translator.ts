import { getLocaleMeta, INTENTIONALLY_EMPTY_LOCALE_KEYS } from './config'

export type MessageDict = Record<string, string>
export type TranslateVars = Record<string, string | number>

export interface Translator {
  locale: string
  bcp47: string
  t: (key: string, vars?: TranslateVars) => string
  tPlural: (key: string, count: number, vars?: TranslateVars) => string
}

function interpolate(template: string, vars?: TranslateVars): string {
  if (!vars) return template
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = vars[name]
    return value === undefined ? match : String(value)
  })
}

export function createTranslator(
  locale: string,
  messages: MessageDict,
  fallbackMessages?: MessageDict
): Translator {
  const meta = getLocaleMeta(locale)
  let pluralRules: Intl.PluralRules | null = null
  try {
    pluralRules = new Intl.PluralRules(meta.bcp47)
  } catch {
    pluralRules = null
  }

  const lookup = (key: string): string | undefined => {
    if (Object.prototype.hasOwnProperty.call(messages, key)) {
      const val = messages[key]
      if (typeof val === 'string' && (val !== '' || INTENTIONALLY_EMPTY_LOCALE_KEYS.has(key))) {
        return val
      }
    }
    if (fallbackMessages && Object.prototype.hasOwnProperty.call(fallbackMessages, key)) {
      return fallbackMessages[key]
    }
    return undefined
  }

  const t = (key: string, vars?: TranslateVars): string => {
    const raw = lookup(key)
    if (raw === undefined) return key
    return interpolate(raw, vars)
  }

  const tPlural = (key: string, count: number, vars?: TranslateVars): string => {
    const mergedVars: TranslateVars = { count, ...vars }
    const category = pluralRules ? pluralRules.select(count) : count === 1 ? 'one' : 'other'
    const candidate =
      (count === 0 ? lookup(`${key}_zero`) : undefined) ??
      lookup(`${key}_${category}`) ??
      lookup(`${key}_other`) ??
      lookup(key)
    if (candidate === undefined) return key
    return interpolate(candidate, mergedVars)
  }

  return {
    locale: meta.code,
    bcp47: meta.bcp47,
    t,
    tPlural,
  }
}
