import type { LengthUnitPref, MapProvider, TempUnitPref, TimeFormatPref } from './app-config'
import { getLocaleMeta } from './i18n/config'
import type { TeslaMateNativeUnits } from './teslamate-settings'

export type ResolvedLengthUnit = 'km' | 'mi'
export type ResolvedTempUnit = 'C' | 'F'
export type ResolvedPressureUnit = 'bar' | 'psi'
export type ResolvedTimeFormat = 'auto' | '24h' | '12h'

export interface ResolvedUnits {
  distanceUnit: ResolvedLengthUnit
  temperatureUnit: ResolvedTempUnit
  pressureUnit: ResolvedPressureUnit
  currency: string
  timeFormat: ResolvedTimeFormat
  mapProvider: MapProvider
}

export const KM_TO_MI = 0.621371192
export const WH_KM_TO_WH_MI = 1.609344
export const BAR_TO_PSI = 14.5037738
export const M_TO_FT = 3.2808399

export const PRESET_CURRENCIES = ['¥', '$', '€', '£', 'HK$'] as const

export function resolveUnits(input: {
  locale: string
  distanceUnitPref?: LengthUnitPref
  temperatureUnitPref?: TempUnitPref
  currencyPref?: string
  timeFormatPref?: TimeFormatPref
  mapProvider: MapProvider
  teslamateDefaults: TeslaMateNativeUnits
}): ResolvedUnits {
  const distanceUnit: ResolvedLengthUnit =
    input.distanceUnitPref === 'km' || input.distanceUnitPref === 'mi'
      ? input.distanceUnitPref
      : input.teslamateDefaults.unitOfLength

  const temperatureUnit: ResolvedTempUnit =
    input.temperatureUnitPref === 'C' || input.temperatureUnitPref === 'F'
      ? input.temperatureUnitPref
      : input.teslamateDefaults.unitOfTemperature

  // 胎压优先读取 TeslaMate 原库 settings.unit_of_pressure，读取不到时按 mi→psi / km→bar 兜底
  const pressureUnit: ResolvedPressureUnit =
    input.teslamateDefaults.unitOfPressure ?? (distanceUnit === 'mi' ? 'psi' : 'bar')

  const localeMeta = getLocaleMeta(input.locale)
  const currency =
    input.currencyPref && input.currencyPref !== 'auto'
      ? input.currencyPref
      : localeMeta.defaultCurrency

  const timeFormat: ResolvedTimeFormat =
    input.timeFormatPref === '24h' || input.timeFormatPref === '12h'
      ? input.timeFormatPref
      : 'auto'

  return {
    distanceUnit,
    temperatureUnit,
    pressureUnit,
    currency,
    timeFormat,
    mapProvider: input.mapProvider,
  }
}

export function convertDistance(km: number, unit: ResolvedLengthUnit): number {
  return unit === 'mi' ? km * KM_TO_MI : km
}

export function convertSpeed(kmh: number, unit: ResolvedLengthUnit): number {
  return unit === 'mi' ? kmh * KM_TO_MI : kmh
}

export function convertEfficiency(whPerKm: number, unit: ResolvedLengthUnit): number {
  return unit === 'mi' ? whPerKm * WH_KM_TO_WH_MI : whPerKm
}

export function convertTemp(celsius: number, unit: ResolvedTempUnit): number {
  return unit === 'F' ? (celsius * 9) / 5 + 32 : celsius
}

export function convertPressure(bar: number, unit: ResolvedPressureUnit): number {
  return unit === 'psi' ? bar * BAR_TO_PSI : bar
}

export function convertElevation(meters: number, unit: ResolvedLengthUnit): number {
  return unit === 'mi' ? meters * M_TO_FT : meters
}

export function distanceUnitLabel(unit: ResolvedLengthUnit): string {
  return unit === 'mi' ? 'mi' : 'km'
}

export function speedUnitLabel(unit: ResolvedLengthUnit): string {
  return unit === 'mi' ? 'mph' : 'km/h'
}

export function efficiencyUnitLabel(unit: ResolvedLengthUnit): string {
  return unit === 'mi' ? 'Wh/mi' : 'Wh/km'
}

export function tempUnitLabel(unit: ResolvedTempUnit): string {
  return unit === 'F' ? '°F' : '°C'
}

export function pressureUnitLabel(unit: ResolvedPressureUnit): string {
  return unit === 'psi' ? 'psi' : 'bar'
}

export function elevationUnitLabel(unit: ResolvedLengthUnit): string {
  return unit === 'mi' ? 'ft' : 'm'
}

export const MINUS_SIGN = '\u2212'

/** 将展示型数字字符串中的 ASCII 连字符负号替换为排版真减号 − (U+2212) */
export function toTypographicMinus(text: string): string {
  return text.replace(/^-/, MINUS_SIGN)
}

export function formatNumber(
  value: number,
  bcp47: string,
  options?: Intl.NumberFormatOptions
): string {
  try {
    return toTypographicMinus(new Intl.NumberFormat(bcp47, options).format(value))
  } catch {
    return toTypographicMinus(String(value))
  }
}

export function formatDistanceValue(
  km: number | null | undefined,
  unit: ResolvedLengthUnit,
  bcp47: string,
  fractionDigits = 1
): string {
  if (km == null || !Number.isFinite(km)) return '—'
  const converted = convertDistance(km, unit)
  return formatNumber(converted, bcp47, {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  })
}

export function formatTempValue(
  celsius: number | null | undefined,
  unit: ResolvedTempUnit,
  fractionDigits = 0
): string {
  if (celsius == null || !Number.isFinite(celsius)) return '—'
  const converted = convertTemp(celsius, unit)
  return `${toTypographicMinus(converted.toFixed(fractionDigits))}°${unit}`
}

export function formatPressureValue(
  bar: number | null | undefined,
  unit: ResolvedPressureUnit
): string {
  if (bar == null || !Number.isFinite(bar)) return '—'
  const converted = convertPressure(bar, unit)
  return unit === 'psi' ? converted.toFixed(0) : converted.toFixed(1)
}

export function formatTempBucketLabel(bucketId: string, unit: ResolvedTempUnit): string {
  if (unit === 'F') {
    switch (bucketId) {
      case 'lt_m10':
        return '<14°F'
      case 'm10_0':
        return '14~32°F'
      case '0_10':
        return '32~50°F'
      case '10_20':
        return '50~68°F'
      case '20_30':
        return '68~86°F'
      case 'gt30':
        return '>86°F'
      default:
        return bucketId
    }
  }
  switch (bucketId) {
    case 'lt_m10':
      return '<\u221210°'
    case 'm10_0':
      return '\u221210~0°'
    case '0_10':
      return '0~10°'
    case '10_20':
      return '10~20°'
    case '20_30':
      return '20~30°'
    case 'gt30':
      return '>30°'
    default:
      return bucketId
  }
}

export function formatCurrencyAmount(
  amount: number | null | undefined,
  currencySymbol: string,
  bcp47: string,
  fractionDigits = 2
): string {
  if (amount == null || !Number.isFinite(amount)) return '—'
  const formatted = formatNumber(amount, bcp47, {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  })
  return `${currencySymbol}${formatted}`
}

function resolveHour12(timeFormat: ResolvedTimeFormat): boolean | undefined {
  if (timeFormat === '24h') return false
  if (timeFormat === '12h') return true
  return undefined
}

export function formatTime(
  value: Date | string | number | null | undefined,
  bcp47: string,
  timeFormat: ResolvedTimeFormat,
  includeSeconds = false
): string {
  if (value == null) return '—'
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  try {
    return new Intl.DateTimeFormat(bcp47, {
      hour: '2-digit',
      minute: '2-digit',
      second: includeSeconds ? '2-digit' : undefined,
      hour12: resolveHour12(timeFormat),
    }).format(date)
  } catch {
    return date.toTimeString().slice(0, includeSeconds ? 8 : 5)
  }
}

export function formatDateTime(
  value: Date | string | number | null | undefined,
  bcp47: string,
  timeFormat: ResolvedTimeFormat,
  options?: { includeYear?: boolean }
): string {
  if (value == null) return '—'
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  try {
    return new Intl.DateTimeFormat(bcp47, {
      year: options?.includeYear ? 'numeric' : undefined,
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: resolveHour12(timeFormat),
    }).format(date)
  } catch {
    return date.toISOString().slice(0, 16).replace('T', ' ')
  }
}

export function formatDate(
  value: Date | string | number | null | undefined,
  bcp47: string,
  options?: { year?: 'numeric' | '2-digit'; month?: '2-digit' | 'short' | 'numeric'; day?: '2-digit' | 'numeric' }
): string {
  if (value == null) return '—'
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  try {
    return new Intl.DateTimeFormat(bcp47, {
      year: options?.year ?? 'numeric',
      month: options?.month ?? '2-digit',
      day: options?.day ?? '2-digit',
    }).format(date)
  } catch {
    return date.toISOString().slice(0, 10)
  }
}
